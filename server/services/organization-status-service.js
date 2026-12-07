/** Natural Labs OS — scoped organizational status operations. */
import { FieldValue } from 'firebase-admin/firestore';
import { ROLES } from '../../src/config/roles-config.js';
import { PERMISSIONS } from '../../src/config/permissions-config.js';
import { normalizeArea, normalizeWarehouse, isValidOrganizationIdentifier } from '../../src/config/organization-config.js';
import { areaVersion } from '../../src/config/area-management-config.js';
import { getWarehouseEditVersion } from '../../src/config/warehouse-editing-config.js';
import { AuthorizationError, requireActor, requirePermission } from './authorization-service.js';
import { getFirebaseAdminServices } from './firebase-admin-service.js';
const fail = (status, code) => { throw new AuthorizationError(status, code); };
export async function readDependencies(db, tx, kind, id) {
  const field = kind === 'warehouse' ? 'warehouseId' : 'areaIds';
  const op = kind === 'warehouse' ? '==' : 'array-contains';
  const users = await tx.get(db.collection('users').where(field, op, id));
  const invitations = await tx.get(db.collection('invitations').where(field, op, id));
  const areas = kind === 'warehouse' ? await tx.get(db.collection('areas').where('warehouseId', '==', id)) : null;
  return {
    activeUsers: users.docs.filter(d => d.data().status !== 'inactive').length,
    inactiveUsers: users.docs.filter(d => d.data().status === 'inactive').length,
    pendingInvitations: invitations.docs.filter(d => d.data().status === 'pending').length,
    activeAreas: areas ? areas.docs.filter(d => d.data().status !== 'inactive').length : 0,
  };
}
export const hasBlockingDependencies = d => Boolean(d.activeUsers || d.pendingInvitations || d.activeAreas);
export async function manageOrganizationStatus(req, services = getFirebaseAdminServices()) {
  const input = req.body;
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400,'INVALID_REQUEST');
  const { kind, id, action, expectedVersion, status } = input;
  const keys = action === 'inspect' ? ['kind','id','action'] : ['kind','id','action','expectedVersion','status'];
  if (Object.keys(input).length !== keys.length || !keys.every(k => Object.hasOwn(input,k)) || !['warehouse','area'].includes(kind) || !['inspect','change'].includes(action) || !isValidOrganizationIdentifier(id) || id.length > 128 || /^__.*__$/.test(id) || /[\u0000-\u001f\u007f]/u.test(id)) fail(400,'INVALID_REQUEST');
  if (action === 'change' && (!['active','inactive'].includes(status) || typeof expectedVersion !== 'string' || !expectedVersion || expectedVersion.length > 32768)) fail(400,'INVALID_REQUEST');
  const db = services.firestore;
  return db.runTransaction(async tx => {
    const actor = await requireActor(req,{...services,transaction:tx});
    if (kind === 'warehouse' && actor.role !== ROLES.OWNER) fail(403,'FORBIDDEN');
    if (kind === 'area') requirePermission(actor,PERMISSIONS.AREAS_MANAGE);
    const ref = db.collection(kind === 'warehouse' ? 'warehouses' : 'areas').doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists) fail(404,'ENTITY_NOT_FOUND');
    let entity,version;
    try { entity = kind === 'warehouse' ? normalizeWarehouse(id,snap.data()) : normalizeArea(id,snap.data()); version = kind === 'warehouse' ? getWarehouseEditVersion(entity) : areaVersion(entity); } catch { fail(409,'ENTITY_INVALID'); }
    if (kind === 'area' && actor.role !== ROLES.OWNER && !(actor.role === ROLES.WAREHOUSE_MANAGER && actor.warehouseId === entity.warehouseId)) fail(403,'FORBIDDEN');
    if (action === 'change' && (expectedVersion !== version || status === entity.status)) fail(409,'ENTITY_CHANGED');
    if (kind === 'area' && action === 'change' && status === 'active') {
      const parent = await tx.get(db.collection('warehouses').doc(entity.warehouseId));
      if (!parent.exists || parent.data().status !== 'active') fail(409,'WAREHOUSE_INACTIVE');
    }
    const dependencies = await readDependencies(db,tx,kind,id);
    if (action === 'inspect') return {id,status:entity.status,version,dependencies};
    if (status === 'inactive' && hasBlockingDependencies(dependencies)) fail(409,'DEPENDENCIES_EXIST');
    tx.update(ref,{status,updatedAt:FieldValue.serverTimestamp(),updatedBy:actor.uid});
    return {id,status,dependencies};
  });
}
