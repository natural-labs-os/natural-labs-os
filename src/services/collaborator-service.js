/**
 * Natural Labs OS — Collaborator directory
 */
import { collection, doc, query, where, getDocFromServer, getDocsFromServer, runTransaction } from 'firebase/firestore';
import { firebaseService } from './firebase-service.js';
import { authorizationService } from './authorization-service.js';
import { ROLES } from '../config/roles-config.js';
import { PERMISSIONS, getEligibleRolePermissions } from '../config/permissions-config.js';
import { normalizeUserProfile } from '../config/user-profile-config.js';

class CollaboratorService {
  requireReader() {
    const actor = authorizationService.getCurrentProfile();
    if (!actor || !authorizationService.hasPermission(PERMISSIONS.COLLABORATORS_READ)) {
      throw new Error('collaborator/unauthorized');
    }
    return actor;
  }

  assertActor(actor) {
    if (this.requireReader().uid !== actor.uid) {
      throw new Error('collaborator/session-changed');
    }
  }

  async listCollaborators() {
    const actor = this.requireReader();
    const db = firebaseService.getFirestore();
    const roles = authorizationService.getManageableRoles();
    if (!roles.length) throw new Error('collaborator/unauthorized');

    const constraints = [where('role', 'in', [...roles])];
    if (actor.role === ROLES.WAREHOUSE_MANAGER) {
      constraints.push(where('warehouseId', '==', actor.warehouseId));
    } else if (actor.role !== ROLES.OWNER) {
      throw new Error('collaborator/unauthorized');
    }

    const snapshot = await getDocsFromServer(query(collection(db, 'users'), ...constraints));
    this.assertActor(actor);
    const profiles = snapshot.docs.map(item => normalizeUserProfile(item.id, item.data()));
    if (!profiles.every(profile => authorizationService.canReadCollaborator(profile))) {
      throw new Error('collaborator/unauthorized');
    }
    return Object.freeze(profiles.sort((a, b) => a.displayName.localeCompare(b.displayName, 'es')));
  }

  async updateCollaborator(uid, changes) {
    const actor = this.requireReader();
    const db = firebaseService.getFirestore();
    const ref = doc(db, 'users', uid);
    const internal = [ROLES.OPERATOR, ROLES.AREA_MANAGER, ROLES.WAREHOUSE_MANAGER];
    const displayName = String(changes.displayName ?? '').trim().replace(/\s+/g, ' ');
    if (displayName.length < 2 || displayName.length > 150) throw new Error('collaborator/invalid-name');
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref);
      this.assertActor(actor);
      if (!snapshot.exists()) throw new Error('collaborator/not-found');
      const current = normalizeUserProfile(uid, snapshot.data());
      if (!authorizationService.canUpdateCollaborator(current)) throw new Error('collaborator/unauthorized');
      if (changes.expectedRole !== current.role || changes.expectedWarehouseId !== current.warehouseId || JSON.stringify(changes.expectedAreaIds) !== JSON.stringify(current.areaIds)) throw new Error('collaborator/stale');
      const patch = { displayName };
      const structural = changes.role !== undefined;
      if (structural) {
        const { role, warehouseId, areaIds } = changes;
        if (current.status !== 'active' || !internal.includes(current.role) || !internal.includes(role) || !authorizationService.canManageRole(role) || !warehouseId || !Array.isArray(areaIds) || new Set(areaIds).size !== areaIds.length || (role === ROLES.WAREHOUSE_MANAGER ? areaIds.length !== 0 : areaIds.length < 1 || areaIds.length > 3) || (actor.role !== ROLES.OWNER && warehouseId !== actor.warehouseId)) throw new Error('collaborator/invalid-assignment');
        Object.assign(patch, {role, warehouseId, areaIds: [...areaIds]});
        if (role !== current.role) patch.permissions = [];
        // Assignment is stored exclusively on the collaborator profile.
        const target = await transaction.get(doc(db, 'warehouses', warehouseId));
        if (!target.exists() || target.data().status !== 'active') {
          throw new Error('collaborator/warehouse-unavailable');
        }
      }
      this.assertActor(actor);
      transaction.update(ref, patch);
    });
  }

  async updatePermissions(uid, permissions, expectedPermissions, expectedWarehouseId) {
    const actor = this.requireReader();
    if (actor.role !== ROLES.OWNER || actor.uid === uid ||
        !authorizationService.hasPermission(PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS)) {
      throw new Error('collaborator/unauthorized');
    }
    const eligible = getEligibleRolePermissions(ROLES.WAREHOUSE_MANAGER);
    if (!Array.isArray(permissions) || new Set(permissions).size !== permissions.length ||
        !permissions.every(permission => eligible.includes(permission))) {
      throw new Error('collaborator/invalid-permissions');
    }
    if (!Array.isArray(expectedPermissions)) throw new Error('collaborator/stale');
    const next = eligible.filter(permission => permissions.includes(permission));
    const expected = [...expectedPermissions].sort();
    const db = firebaseService.getFirestore();
    const ref = doc(db, 'users', uid);
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref);
      this.assertActor(actor);
      if (!snapshot.exists()) throw new Error('collaborator/not-found');
      const current = normalizeUserProfile(uid, snapshot.data());
      if (current.role !== ROLES.WAREHOUSE_MANAGER ||
          authorizationService.getCurrentProfile()?.role !== ROLES.OWNER ||
          !authorizationService.canAssignPermissions(current, next)) {
        throw new Error('collaborator/unauthorized');
      }
      if (current.warehouseId !== expectedWarehouseId ||
          JSON.stringify([...current.permissions].sort()) !== JSON.stringify(expected)) {
        throw new Error('collaborator/stale');
      }
      transaction.update(ref, { permissions: next });
    });
  }

  async updateStatus(uid, expectedStatus, expectedRole, expectedWarehouseId) {
    const actor = this.requireReader();
    const db = firebaseService.getFirestore();
    const ref = doc(db, 'users', uid);
    if (!['active', 'inactive'].includes(expectedStatus)) throw new Error('collaborator/stale');
    const next = expectedStatus === 'active' ? 'inactive' : 'active';
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref);
      this.assertActor(actor);
      if (!snapshot.exists()) throw new Error('collaborator/not-found');
      const current = normalizeUserProfile(uid, snapshot.data());
      if (current.status !== expectedStatus || current.role !== expectedRole ||
          current.warehouseId !== expectedWarehouseId) throw new Error('collaborator/stale');
      const allowed = next === 'active' ? authorizationService.canActivateCollaborator(current) :
        authorizationService.canDeactivateCollaborator(current);
      if (!allowed) throw new Error('collaborator/unauthorized');
      if (next === 'active' && current.role === ROLES.WAREHOUSE_MANAGER) {
        const warehouse = await transaction.get(doc(db, 'warehouses', current.warehouseId));
        if (!warehouse.exists() || warehouse.data().status !== 'active') {
          throw new Error('collaborator/warehouse-unavailable');
        }
      }
      this.assertActor(actor);
      // Activating or deactivating one manager never changes other profiles.
      transaction.update(ref, { status: next });
    });
  }

  async listOrganization() {
    const actor = this.requireReader();
    const db = firebaseService.getFirestore();
    let warehouses, areas;
    if (actor.role === ROLES.OWNER) {
      const results = await Promise.all([
        getDocsFromServer(collection(db, 'warehouses')),
        getDocsFromServer(collection(db, 'areas')),
      ]);
      warehouses = results[0].docs;
      areas = results[1].docs;
    } else if (actor.role === ROLES.WAREHOUSE_MANAGER) {
      const [warehouse, result] = await Promise.all([
        getDocFromServer(doc(db, 'warehouses', actor.warehouseId)),
        getDocsFromServer(query(collection(db, 'areas'), where('warehouseId', '==', actor.warehouseId))),
      ]);
      warehouses = warehouse.exists() ? [warehouse] : [];
      areas = result.docs;
    } else {
      throw new Error('collaborator/unauthorized');
    }
    this.assertActor(actor);
    const map = items => items.map(item => Object.freeze({
      id: item.id, name: item.data().name, status: item.data().status, warehouseId: item.data().warehouseId ?? null,
    })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
    return Object.freeze({ warehouses: Object.freeze(map(warehouses)), areas: Object.freeze(map(areas)) });
  }
}

export const collaboratorService = new CollaboratorService();
