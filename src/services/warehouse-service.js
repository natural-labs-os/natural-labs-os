/** Natural Labs OS — Owner warehouse directory and creation client. */
import { collection, getDocsFromServer } from 'firebase/firestore';
import { firebaseService } from './firebase-service.js';
import { authorizationService } from './authorization-service.js';
import { ROLES } from '../config/roles-config.js';
import { ORGANIZATION_COLLECTIONS, normalizeWarehouse } from '../config/organization-config.js';
import {
  normalizeWarehouseCreation,
  WAREHOUSE_CREATION_ERROR_MESSAGES,
} from '../config/warehouse-creation-config.js';

function ownerContext() {
  const auth = firebaseService.getAuth();
  const user = auth.currentUser;
  if (!user) throw new Error('UNAUTHENTICATED');
  const profile = authorizationService.getCurrentProfile();
  if (!profile || profile.role !== ROLES.OWNER || profile.uid !== user.uid) {
    throw new Error('FORBIDDEN');
  }
  return { auth, user };
}

function assertCurrent({ auth, user }, isCurrent) {
  const profile = authorizationService.getCurrentProfile();
  if (!isCurrent() || auth.currentUser !== user ||
      profile?.uid !== user.uid || profile?.role !== ROLES.OWNER) {
    throw new Error('SESSION_CHANGED');
  }
}

export async function listWarehouses(isCurrent = () => true) {
  const context = ownerContext();
  assertCurrent(context, isCurrent);
  const snapshot = await getDocsFromServer(collection(
    firebaseService.getFirestore(), ORGANIZATION_COLLECTIONS.WAREHOUSES
  ));
  assertCurrent(context, isCurrent);
  const warehouses = [];
  let invalidCount = 0;
  for (const item of snapshot.docs) {
    try {
      warehouses.push(normalizeWarehouse(item.id, item.data()));
    } catch {
      // A malformed legacy record should not prevent the directory from loading.
      invalidCount += 1;
    }
  }
  warehouses.sort((a, b) => a.name.localeCompare(b.name, 'es') || a.code.localeCompare(b.code));
  return { warehouses, invalidCount };
}

export async function createWarehouse(input, isCurrent = () => true) {
  const data = normalizeWarehouseCreation(input);
  const context = ownerContext();
  assertCurrent(context, isCurrent);
  const token = await context.user.getIdToken();
  assertCurrent(context, isCurrent);
  let response, result;
  try {
    response = await fetch('/api/organization/create-warehouse', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ name: data.name, code: data.code, address: data.address, description: data.description }),
    });
    result = await response.json();
  } catch {
    throw new Error('BACKEND_UNAVAILABLE');
  }
  assertCurrent(context, isCurrent);
  if (!response.ok || result?.ok !== true) {
    const code = result?.code;
    throw new Error(Object.hasOwn(WAREHOUSE_CREATION_ERROR_MESSAGES, code) ? code : 'BACKEND_UNAVAILABLE');
  }
  if (result.warehouse?.id !== data.code || result.warehouse?.code !== data.code) {
    throw new Error('BACKEND_UNAVAILABLE');
  }
  return result.warehouse;
}
