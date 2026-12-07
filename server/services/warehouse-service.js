/** Natural Labs OS — Server-side warehouse creation and update. */
import { FieldValue } from 'firebase-admin/firestore';
import { ROLES } from '../../src/config/roles-config.js';
import { ORGANIZATION_COLLECTIONS, normalizeWarehouse } from '../../src/config/organization-config.js';
import { normalizeWarehouseCreation } from '../../src/config/warehouse-creation-config.js';
import { getWarehouseEditVersion, normalizeWarehouseUpdate } from '../../src/config/warehouse-editing-config.js';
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

/** Update only editable fields. Read the profile and target inside one transaction. */
export async function updateWarehouse(req, services = getFirebaseAdminServices()) {
  let input;
  try {
    input = normalizeWarehouseUpdate(req.body);
  } catch (error) {
    throw new AuthorizationError(400, error.message);
  }
  const { firestore } = services;
  const ref = firestore.collection(ORGANIZATION_COLLECTIONS.WAREHOUSES).doc(input.id);
  return firestore.runTransaction(async transaction => {
    const actor = await requireActor(req, { ...services, transaction });
    if (actor.role !== ROLES.OWNER) throw new AuthorizationError(403, 'FORBIDDEN');
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw new AuthorizationError(404, 'WAREHOUSE_NOT_FOUND');
    let current;
    try {
      current = normalizeWarehouse(snapshot.id, snapshot.data());
    } catch {
      throw new AuthorizationError(409, 'WAREHOUSE_INVALID');
    }
    let version;
    try {
      version = getWarehouseEditVersion(current);
    } catch {
      throw new AuthorizationError(409, 'WAREHOUSE_VERSION_UNAVAILABLE');
    }
    if (version !== input.expectedVersion) throw new AuthorizationError(409, 'WAREHOUSE_CHANGED');
    transaction.update(ref, {
      name: input.name,
      address: input.address,
      description: input.description,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });
    return { id: ref.id, code: current.code };
  });
}
