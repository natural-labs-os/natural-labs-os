/** Natural Labs OS — individual collaborator editing, server only. */
import { FieldValue } from 'firebase-admin/firestore';
import { ROLES } from '../../src/config/roles-config.js';
import { PERMISSIONS } from '../../src/config/permissions-config.js';
import { normalizeUserProfile, validateUserProfile } from '../../src/config/user-profile-config.js';
import { collaboratorBulkVersion, INTERNAL_ROLES } from '../../src/config/collaborator-bulk-config.js';
import { AuthorizationError, requireActor, requirePermission } from './authorization-service.js';
import { getFirebaseAdminServices } from './firebase-admin-service.js';

const fail = (status, code) => { throw new AuthorizationError(status, code); };
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) && !/^__.*__$/.test(value);
const validRecord = value => value && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => validRecord(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

function normalizeRequest(input) {
  if (!validRecord(input)) fail(400, 'INVALID_REQUEST');
  const structural = Object.hasOwn(input, 'role');
  const keys = ['uid', 'displayName', 'expectedVersion', ...(structural ? ['role', 'warehouseId', 'areaIds'] : [])];
  if (!exact(input, keys) || !validId(input.uid) || typeof input.expectedVersion !== 'string' || !input.expectedVersion.length || input.expectedVersion.length > 8192) fail(400, 'INVALID_REQUEST');
  if (typeof input.displayName !== 'string' || input.displayName.length > 2000) fail(400, 'INVALID_NAME');
  const displayName = input.displayName.trim().replace(/\s+/g, ' ');
  if (displayName.length < 2 || displayName.length > 150) fail(400, 'INVALID_NAME');
  const result = { uid: input.uid, expectedVersion: input.expectedVersion, displayName };
  if (structural) {
    const { role, warehouseId, areaIds } = input;
    if (!INTERNAL_ROLES.includes(role) || !validId(warehouseId) || !Array.isArray(areaIds) || !areaIds.every(validId) || new Set(areaIds).size !== areaIds.length || (role === ROLES.WAREHOUSE_MANAGER ? areaIds.length !== 0 : areaIds.length < 1 || areaIds.length > 3)) fail(400, 'INVALID_ASSIGNMENT');
    Object.assign(result, { role, warehouseId, areaIds: [...areaIds] });
  }
  return result;
}

function assertScope(actor, target) {
  if (actor.uid === target.uid || ![...INTERNAL_ROLES, ROLES.EXTERNAL_PROVIDER].includes(target.role)) fail(403, 'FORBIDDEN');
  if (actor.role === ROLES.OWNER) return;
  if (actor.role !== ROLES.WAREHOUSE_MANAGER || ![ROLES.AREA_MANAGER, ROLES.OPERATOR].includes(target.role) || actor.warehouseId !== target.warehouseId) fail(403, 'FORBIDDEN');
}

export async function updateCollaborator(req, services = getFirebaseAdminServices()) {
  const input = normalizeRequest(req.body);
  const db = services.firestore;
  return db.runTransaction(async tx => {
    const actor = await requireActor(req, { ...services, transaction: tx });
    requirePermission(actor, PERMISSIONS.COLLABORATORS_READ);
    requirePermission(actor, PERMISSIONS.COLLABORATORS_UPDATE);
    const ref = db.collection('users').doc(input.uid);
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) fail(409, 'TARGET_CHANGED');
    const raw = snapshot.data();
    if (!validateUserProfile(raw)) fail(409, 'TARGET_INVALID');
    const current = normalizeUserProfile(input.uid, raw);
    assertScope(actor, current);
    if (collaboratorBulkVersion(current) !== input.expectedVersion) fail(409, 'TARGET_CHANGED');
    if (['pending', 'changing'].includes(raw.security?.passwordResetOperation?.state)) fail(409, 'SECURITY_OPERATION_PENDING');
    const patch = { displayName: input.displayName };
    if (Object.hasOwn(input, 'role')) {
      if (current.status !== 'active' || !INTERNAL_ROLES.includes(current.role)) fail(409, 'INVALID_ASSIGNMENT');
      Object.assign(patch, { role: input.role, warehouseId: input.warehouseId, areaIds: input.areaIds });
      if (current.role !== input.role) patch.permissions = [];
      assertScope(actor, { ...current, ...patch });
      // Read every destination in the same transaction as the profile update.
      // Organizational status transactions cannot silently invalidate these reads.
      const warehouse = await tx.get(db.collection('warehouses').doc(input.warehouseId));
      if (!warehouse.exists || warehouse.data().status !== 'active') fail(409, 'WAREHOUSE_UNAVAILABLE');
      for (const areaId of input.areaIds) {
        const area = await tx.get(db.collection('areas').doc(areaId));
        if (!area.exists || area.data().status !== 'active' || area.data().warehouseId !== input.warehouseId) fail(409, 'AREA_UNAVAILABLE');
      }
    }
    if (!validateUserProfile({ ...raw, ...patch })) fail(409, 'TARGET_INVALID');
    tx.update(ref, { ...patch, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    return { uid: input.uid };
  });
}
