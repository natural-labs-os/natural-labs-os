/** Natural Labs OS — Transactional area management (server only). */
import { FieldValue } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { PERMISSIONS } from '../../src/config/permissions-config.js';
import { ROLES } from '../../src/config/roles-config.js';
import { normalizeArea, normalizeWarehouse } from '../../src/config/organization-config.js';
import { normalizeAreaInput, areaVersion } from '../../src/config/area-management-config.js';
import { AuthorizationError, requireActor, requirePermission } from './authorization-service.js';
import { getFirebaseAdminServices } from './firebase-admin-service.js';
const fail = (status, code) => { throw new AuthorizationError(status, code); };
// Existing roles only: no implicit grant to area managers or operators.
function assertScope(actor, warehouseId) {
  if (actor.role !== ROLES.OWNER && !(actor.role === ROLES.WAREHOUSE_MANAGER && actor.warehouseId === warehouseId)) fail(403, 'FORBIDDEN');
}
export async function manageArea(req, services = getFirebaseAdminServices()) {
  let input;
  try { input = normalizeAreaInput(req.body); } catch (e) { fail(400, e.message); }
  const { firestore } = services;
  const areas = firestore.collection('areas');
  const ref = areas.doc(input.id ?? `area-${createHash('sha256').update(JSON.stringify(input.code)).digest('hex')}`);
  return firestore.runTransaction(async tx => {
    const actor = await requireActor(req, {...services, transaction: tx});
    requirePermission(actor, PERMISSIONS.AREAS_MANAGE);
    assertScope(actor, input.warehouseId);
    const warehouse = await tx.get(firestore.collection('warehouses').doc(input.warehouseId));
    if (!warehouse.exists) fail(404, 'WAREHOUSE_NOT_FOUND');
    let parent;
    try { parent = normalizeWarehouse(warehouse.id, warehouse.data()); } catch { fail(409,'WAREHOUSE_INVALID'); }
    if (parent.status !== 'active') fail(409,'WAREHOUSE_INACTIVE');
    const snapshot = await tx.get(ref);
    const { id, expectedVersion, ...data } = input;
    const audit = { updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid };
    if (id === undefined) {
      const peers = await tx.get(areas.where('code','==',input.code).limit(1));
      if (snapshot.exists || peers.docs.some(doc => doc.data().code === input.code)) fail(409,'AREA_CODE_EXISTS');
      if (data.status !== 'active') fail(400,'INVALID_AREA_STATUS');
      tx.create(ref,{...data,...audit,createdAt:FieldValue.serverTimestamp(),createdBy:actor.uid});
    } else {
      if (!snapshot.exists) fail(404,'AREA_NOT_FOUND');
      let current, version;
      try { current = normalizeArea(snapshot.id,snapshot.data()); version = areaVersion(current); } catch { fail(409,'AREA_INVALID'); }
      assertScope(actor,current.warehouseId);
      if (current.warehouseId !== data.warehouseId || current.code !== data.code) fail(400,'AREA_IDENTITY_IMMUTABLE');
      if (version !== expectedVersion) fail(409,'AREA_CHANGED');
      if (current.status === 'active' && data.status === 'inactive') {
        const users = await tx.get(firestore.collection('users').where('areaIds','array-contains',ref.id));
        const invitations = await tx.get(firestore.collection('invitations').where('areaIds','array-contains',ref.id));
        if (users.docs.some(doc => doc.data().status === 'active')) fail(409,'AREA_HAS_COLLABORATORS');
        if (invitations.docs.some(doc => doc.data().status === 'pending')) fail(409,'AREA_HAS_INVITATIONS');
      }
      tx.update(ref,{name:data.name,description:data.description,status:data.status,...audit});
    }
    return {id:ref.id,code:data.code};
  });
}
