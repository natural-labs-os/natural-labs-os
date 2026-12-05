/**
 * Natural Labs OS — Collaborator directory
 */
import { collection, doc, query, where, getDocFromServer, getDocsFromServer } from 'firebase/firestore';
import { firebaseService } from './firebase-service.js';
import { authorizationService } from './authorization-service.js';
import { ROLES } from '../config/roles-config.js';
import { PERMISSIONS } from '../config/permissions-config.js';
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
      id: item.id, name: item.data().name, warehouseId: item.data().warehouseId ?? null,
    })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
    return Object.freeze({ warehouses: Object.freeze(map(warehouses)), areas: Object.freeze(map(areas)) });
  }
}

export const collaboratorService = new CollaboratorService();
