/** Natural Labs OS — atomic bulk staff administration. */
import { FieldValue } from 'firebase-admin/firestore';
import { ROLES } from '../../src/config/roles-config.js';
import { PERMISSIONS } from '../../src/config/permissions-config.js';
import { normalizeUserProfile, validateUserProfile } from '../../src/config/user-profile-config.js';
import { normalizeBulkRequest, collaboratorBulkVersion, BULK_ACTIONS, INTERNAL_ROLES } from '../../src/config/collaborator-bulk-config.js';
import { AuthorizationError, requireActor, requirePermission } from './authorization-service.js';
import { getFirebaseAdminServices } from './firebase-admin-service.js';
const fail = (status, code) => { throw new AuthorizationError(status,code); };
const forbidden = () => fail(403,'FORBIDDEN');
const invalidAssignment = () => fail(409,'INVALID_ASSIGNMENT');
function checkScope(actor,target) {
  if (actor.uid === target.uid || ![...INTERNAL_ROLES,ROLES.EXTERNAL_PROVIDER].includes(target.role)) forbidden();
  if (actor.role === ROLES.OWNER) return;
  if (actor.role !== ROLES.WAREHOUSE_MANAGER || ![ROLES.AREA_MANAGER,ROLES.OPERATOR].includes(target.role) || actor.warehouseId !== target.warehouseId) forbidden();
}
export async function bulkManageCollaborators(req, services = getFirebaseAdminServices()) {
  let input;
  try { input = normalizeBulkRequest(req.body); } catch { fail(400,'INVALID_REQUEST'); }
  const db = services.firestore;
  const auditRef = db.collection('collaborator-bulk-operations').doc();
  return db.runTransaction(async tx => {
    const actor = await requireActor(req,{...services,transaction:tx});
    requirePermission(actor, PERMISSIONS.COLLABORATORS_READ);
    requirePermission(actor, BULK_ACTIONS[input.action]);
    if (input.action === 'transfer' && actor.role !== ROLES.OWNER && (actor.role !== ROLES.WAREHOUSE_MANAGER || input.warehouseId !== actor.warehouseId)) forbidden();
    // All reads are completed before any writes. Cache repeated organization reads.
    const documents = new Map();
    async function read(collection,id) {
      const key = `${collection}/${id}`;
      if (!documents.has(key)) documents.set(key,await tx.get(db.collection(collection).doc(id)));
      return documents.get(key);
    }
    async function checkAssignment(profile) {
      if (profile.role === ROLES.EXTERNAL_PROVIDER) {
        if (profile.warehouseId !== null || profile.areaIds.length !== 0) invalidAssignment();
        return;
      }
      if (!INTERNAL_ROLES.includes(profile.role) || typeof profile.warehouseId !== 'string' || !profile.warehouseId || profile.warehouseId.includes('/')) invalidAssignment();
      if (profile.role === ROLES.WAREHOUSE_MANAGER ? profile.areaIds.length !== 0 : profile.areaIds.length < 1 || profile.areaIds.length > 3) invalidAssignment();
      const warehouse = await read('warehouses',profile.warehouseId);
      if (!warehouse.exists || warehouse.data().status !== 'active') invalidAssignment();
      for (const areaId of profile.areaIds) {
        const area = await read('areas',areaId);
        if (!area.exists || area.data().status !== 'active' || area.data().warehouseId !== profile.warehouseId) invalidAssignment();
      }
    }
    const changes = [];
    for (const item of input.targets) {
      const ref = db.collection('users').doc(item.uid);
      const snap = await read('users',item.uid);
      if (!snap.exists) fail(409,'TARGET_CHANGED');
      const raw = snap.data();
      if (!validateUserProfile(raw)) fail(409,'TARGET_INVALID');
      const current = normalizeUserProfile(item.uid,raw);
      checkScope(actor,current);
      if (collaboratorBulkVersion(current) !== item.expectedVersion) fail(409,'TARGET_CHANGED');
      if (['pending','changing'].includes(raw.security?.passwordResetOperation?.state)) fail(409,'SECURITY_OPERATION_PENDING');
      let patch;
      if (input.action === 'transfer') {
        if (!INTERNAL_ROLES.includes(current.role) || current.status !== 'active' || (current.role === ROLES.WAREHOUSE_MANAGER && current.warehouseId === input.warehouseId)) invalidAssignment();
        patch = {warehouseId:input.warehouseId,areaIds:current.role === ROLES.WAREHOUSE_MANAGER ? [] : [...input.areaIds]};
        await checkAssignment({...current,...patch});
      } else {
        const activate = input.action === 'activate';
        if (current.status !== (activate ? 'inactive' : 'active')) fail(409,'TARGET_CHANGED');
        patch = {status:activate ? 'active' : 'inactive'};
        if (activate) await checkAssignment(current);
      }
      changes.push({ref,patch,current});
    }
    if (input.action === 'transfer' && input.areaIds.length && changes.every(c=>c.current.role === ROLES.WAREHOUSE_MANAGER)) invalidAssignment();
    const state = p => ({role:p.role,status:p.status,warehouseId:p.warehouseId,areaIds:[...p.areaIds]});
    for (const {ref,patch} of changes) tx.update(ref,{...patch,updatedAt:FieldValue.serverTimestamp(),updatedBy:actor.uid});
    tx.create(auditRef,{action:input.action,actorUid:actor.uid,createdAt:FieldValue.serverTimestamp(),count:changes.length,targets:changes.map(({current,patch})=>({uid:current.uid,before:state(current),after:state({...current,...patch})}))});
    return {count:changes.length,operationId:auditRef.id};
  });
}
