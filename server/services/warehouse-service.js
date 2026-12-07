/** Natural Labs OS — Server-side warehouse creation. */
import { FieldValue } from 'firebase-admin/firestore';
import { ROLES } from '../../src/config/roles-config.js';
import { ORGANIZATION_COLLECTIONS } from '../../src/config/organization-config.js';
import { normalizeWarehouseCreation } from '../../src/config/warehouse-creation-config.js';
import { AuthorizationError, requireActor } from './authorization-service.js';
import { getFirebaseAdminServices } from './firebase-admin-service.js';

export async function createWarehouse(req, services = getFirebaseAdminServices()) {
  let data;
  try {
    data = normalizeWarehouseCreation(req.body);
  } catch (error) {
    throw new AuthorizationError(400, error.message);
  }

  const { firestore } = services;
  const warehouses = firestore.collection(ORGANIZATION_COLLECTIONS.WAREHOUSES);
  // Stable identity for new records. Old warehouses may have arbitrary IDs.
  const warehouseRef = warehouses.doc(data.code);
  const duplicateQuery = warehouses.where('code', '==', data.code).limit(1);

  return firestore.runTransaction(async transaction => {
    // Verify token, current profile and owner role inside the transaction.
    // The profile read participates in the same consistency boundary as the write.
    const actor = await requireActor(req, { ...services, transaction });
    if (actor.role !== ROLES.OWNER) {
      throw new AuthorizationError(403, 'FORBIDDEN');
    }

    // All reads precede writes. The query covers existing legacy IDs; the
    // deterministic document and create precondition prevent same-code races.
    const existingId = await transaction.get(warehouseRef);
    const existingCode = await transaction.get(duplicateQuery);
    if (existingId.exists || !existingCode.empty) {
      throw new AuthorizationError(409, 'WAREHOUSE_CODE_EXISTS');
    }

    transaction.create(warehouseRef, {
      ...data,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });
    return { id: warehouseRef.id, code: data.code };
  });
}
