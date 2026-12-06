
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Service — Collaborator Invitations
 */

import { validatePassword } from '../config/auth-config.js';

import {
  collection,
  doc,
  query,
  where,
  getDocFromServer,
  getDocsFromServer,
  writeBatch,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';

import {
  firebaseService,
} from './firebase-service.js';

import {
  authorizationService,
  evaluateCollaboratorScope,
} from './authorization-service.js';

import {
  ROLES,
} from '../config/roles-config.js';

import {
  PERMISSIONS,
} from '../config/permissions-config.js';

import {
  invitationConfig,
  INVITATION_STATUS,
  INVITABLE_ROLES,
  generateInvitationToken,
  isValidInvitationToken,
  createInvitationUrl,
  createInvitationExpiration,
  normalizeInvitationCollaborator,
  normalizeInvitation,
  getTimestampMillis,
} from '../config/invitation-config.js';

// --------------------------------------------------
// Service configuration
// --------------------------------------------------

const IDENTITY_COLLECTION =
  'collaborator-identities';

const MAX_ASSIGNED_AREAS = 3;

const EXPIRATION_TOLERANCE_MS =
  5 * 60 * 1000;

// --------------------------------------------------
// Invitation Service
// --------------------------------------------------

class InvitationService {

  // ------------------------------------------------
  // Firestore
  // ------------------------------------------------

  getFirestore() {
    return firebaseService.getFirestore();
  }

  getInvitationCollection() {
    return collection(
      this.getFirestore(),
      invitationConfig.collection
    );
  }

  getInvitationReference(token) {
    if (!isValidInvitationToken(token)) {
      throw new Error(
        'invitation/invalid-token'
      );
    }

    return doc(
      this.getInvitationCollection(),
      token
    );
  }

  getIdentityReference(email) {
    if (
      typeof email !== 'string' ||
      !email ||
      email.includes('/')
    ) {
      throw new Error(
        'invitation/invalid-identifier'
      );
    }

    return doc(
      this.getFirestore(),
      IDENTITY_COLLECTION,
      email
    );
  }

  // ------------------------------------------------
  // Administrative authorization
  // ------------------------------------------------

  requireAdministrator(permission) {
    const profile =
      authorizationService.getCurrentProfile();

    if (
      !profile ||

      !authorizationService.hasPermission(
        permission
      )
    ) {
      throw new Error(
        'invitation/unauthorized'
      );
    }

    return profile;
  }

  requireInvitationReader() {
    const profile =
      authorizationService.getCurrentProfile();

    if (!profile) {
      throw new Error(
        'invitation/unauthorized'
      );
    }

    if (!authorizationService.hasPermission(PERMISSIONS.COLLABORATORS_CREATE)) {
      throw new Error('invitation/unauthorized');
    }

    return profile;
  }

  // ------------------------------------------------
  // Create invitation
  // ------------------------------------------------

  async createInvitation(data) {

    const administrator =
      this.requireAdministrator(
        PERMISSIONS.COLLABORATORS_CREATE
      );

    const collaborator =
      normalizeInvitationCollaborator(data);

    // Validate administrative hierarchy,
    // organization and permission assignment.

    if (
      !authorizationService.canCreateCollaborator(
        collaborator
      )
    ) {
      throw new Error(
        'invitation/unauthorized'
      );
    }

    if (
      collaborator.areaIds.length >
        MAX_ASSIGNED_AREAS
    ) {
      throw new Error(
        'invitation/invalid-organization'
      );
    }

    // ----------------------------------------------
    // Generate invitation token
    // ----------------------------------------------

    const token =
      generateInvitationToken();

    const url =
      createInvitationUrl(token);

    const invitationRef =
      this.getInvitationReference(token);

    const identityRef =
      this.getIdentityReference(
        collaborator.email
      );

    // ----------------------------------------------
    // Invitation expiration
    // ----------------------------------------------

    const expiration =
      createInvitationExpiration();

    const expiresAt = Timestamp.fromMillis(
      expiration.getTime() -
        EXPIRATION_TOLERANCE_MS
    );

    // ----------------------------------------------
    // Invitation document
    // ----------------------------------------------

    const invitationData = {

      displayName:
        collaborator.displayName,

      employeeNumber:
        collaborator.employeeNumber,

      email:
        collaborator.email,

      role:
        collaborator.role,

      warehouseId:
        collaborator.warehouseId,

      areaIds: [
        ...collaborator.areaIds,
      ],

      permissions: [
        ...collaborator.permissions,
      ],

      status:
        INVITATION_STATUS.PENDING,

      createdAt:
        serverTimestamp(),

      createdBy:
        administrator.uid,

      expiresAt,

      acceptedAt: null,

      acceptedBy: null,

      revokedAt: null,

      revokedBy: null,
    };

    // ----------------------------------------------
    // Unique identity reservation
    // ----------------------------------------------

    const identityData = {

      email:
        collaborator.email,

      invitationId:
        token,

      status:
        'pending',

      uid: null,
    };

    // ----------------------------------------------
    // Atomic operation
    //
    // Firestore rules enforce whether a reservation
    // can be created or replaced.
    // ----------------------------------------------

    const batch = writeBatch(
      this.getFirestore()
    );

    batch.set(
      invitationRef,
      invitationData
    );

    batch.set(
      identityRef,
      identityData
    );

    await batch.commit();

    // ----------------------------------------------
    // Creation result
    // ----------------------------------------------

    return Object.freeze({

      success: true,

      token,

      url,

      collaborator,

      expiresAt,

      status:
        INVITATION_STATUS.PENDING,
    });
  }

  // ------------------------------------------------
  // Get individual invitation
  // ------------------------------------------------

  async getInvitation(token) {

    const invitationRef =
      this.getInvitationReference(token);

    const snapshot =
      await getDocFromServer(
        invitationRef
      );

    if (!snapshot.exists()) {
      throw new Error(
        'invitation/not-found'
      );
    }

    return normalizeInvitation(
      snapshot.id,
      snapshot.data()
    );
  }

  // ------------------------------------------------
  // Get available invitation
  // ------------------------------------------------

  async getAvailableInvitation(token) {

    const invitation =
      await this.getInvitation(token);

    switch (invitation.effectiveStatus) {

      case INVITATION_STATUS.PENDING:
        return invitation;

      case INVITATION_STATUS.EXPIRED:
        throw new Error(
          'invitation/expired'
        );

      case INVITATION_STATUS.REVOKED:
        throw new Error(
          'invitation/revoked'
        );

      case INVITATION_STATUS.ACCEPTED:
        throw new Error(
          'invitation/already-accepted'
        );

      default:
        throw new Error(
          'invitation/invalid-data'
        );
    }
  }

  // ------------------------------------------------
  // Build authorized invitation query
  // ------------------------------------------------

  buildInvitationQuery(administrator) {

    const invitations =
      this.getInvitationCollection();

    // Owners can consult invitations for
    // all administrable roles.

    if (administrator.role === ROLES.OWNER) {

      return query(
        invitations,

        where(
          'role',
          'in',
          [...INVITABLE_ROLES]
        )
      );
    }

    // Warehouse managers are restricted
    // to their assigned warehouse.

    if (
      administrator.role ===
        ROLES.WAREHOUSE_MANAGER
    ) {

      return query(
        invitations,

        where(
          'warehouseId',
          '==',
          administrator.warehouseId
        ),

        where(
          'role',
          'in',
          [
            ROLES.AREA_MANAGER,
            ROLES.OPERATOR,
          ]
        )
      );
    }

    throw new Error(
      'invitation/unauthorized'
    );
  }

  // ------------------------------------------------
  // List authorized invitations
  // ------------------------------------------------

  async listInvitations({
    status = null,
  } = {}) {

    const administrator =
      this.requireInvitationReader();

    if (
      status !== null &&

      !Object.values(
        INVITATION_STATUS
      ).includes(status)
    ) {
      throw new Error(
        'invitation/invalid-data'
      );
    }

    const invitationsQuery =
      this.buildInvitationQuery(
        administrator
      );

    const snapshot =
      await getDocsFromServer(
        invitationsQuery
      );

    const invitations =
      snapshot.docs.map(
        (document) =>
          normalizeInvitation(
            document.id,
            document.data()
          )
      );

    // ----------------------------------------------
    // Sort invitations
    // ----------------------------------------------

    invitations.sort(
      (first, second) => {

        const firstTime =
          getTimestampMillis(
            first.createdAt
          ) ?? 0;

        const secondTime =
          getTimestampMillis(
            second.createdAt
          ) ?? 0;

        return secondTime - firstTime;
      }
    );

    // ----------------------------------------------
    // Filter by effective status
    // ----------------------------------------------

    const result =
      status === null
        ? invitations
        : invitations.filter(
          (invitation) =>
            invitation.effectiveStatus ===
              status
        );

    return Object.freeze(result);
  }

  // ------------------------------------------------
  // Revoke invitation
  // ------------------------------------------------

  async revokeInvitation(token) {
    const administrator = this.requireAdministrator(PERMISSIONS.COLLABORATORS_CREATE);
    const invitation = await this.getInvitation(token);
    if (!evaluateCollaboratorScope(administrator, invitation)) {
      throw new Error('invitation/unauthorized');
    }
    if (invitation.status !== INVITATION_STATUS.PENDING) {
      throw new Error('invitation/invalid-data');
    }
    await this.removeInvitation(invitation);
    return Object.freeze({ success: true });
  }

  // First try deleting only the invitation. Rules deny this when a
  // matching pending reservation exists. Then delete both atomically.
  // A newer or registered reservation can never be deleted by this flow.
  async removeInvitation(invitation) {
    const actor = this.requireAdministrator(PERMISSIONS.COLLABORATORS_CREATE);
    if (!evaluateCollaboratorScope(actor, invitation)) {
      throw new Error('invitation/unauthorized');
    }
    const ref = this.getInvitationReference(invitation.token);
    const db = this.getFirestore();
    if (invitation.status === INVITATION_STATUS.ACCEPTED) {
      if (actor.role !== ROLES.OWNER) throw new Error('invitation/unauthorized');
      await runTransaction(db, async transaction => {
        const fresh = await transaction.get(ref);
        if (!fresh.exists()) return;
        const data = fresh.data();
        if (data.status !== INVITATION_STATUS.ACCEPTED || data.email !== invitation.email || !data.acceptedBy) {
          throw new Error('invitation/invalid-data');
        }
        const profileRef = doc(db, 'users', data.acceptedBy);
        const identityRef = this.getIdentityReference(data.email);
        const profile = await transaction.get(profileRef);
        const identity = await transaction.get(identityRef);
        if (authorizationService.getCurrentProfile()?.uid !== actor.uid) throw new Error('invitation/unauthorized');
        if (profile.exists() && profile.data().invitationId === invitation.token) {
          transaction.update(profileRef, { invitationId: null });
        }
        if (identity.exists() && identity.data().invitationId === invitation.token) {
          if (identity.data().status !== 'registered' || identity.data().uid !== data.acceptedBy) throw new Error('invitation/invalid-data');
          transaction.update(identityRef, { invitationId: null });
        }
        transaction.delete(ref);
      });
      return;
    }
    const single = writeBatch(db);
    single.delete(ref);
    try {
      await single.commit();
      return;
    } catch (error) {
      if (error?.code !== 'permission-denied' || invitation.status === INVITATION_STATUS.ACCEPTED) throw error;
    }
    if (authorizationService.getCurrentProfile()?.uid !== actor.uid) {
      throw new Error('invitation/unauthorized');
    }
    const batch = writeBatch(db);
    batch.delete(ref);
    batch.delete(this.getIdentityReference(invitation.email));
    await batch.commit();
  }

  async purgeClosedInvitations(invitations) {
    const actor = this.requireInvitationReader();
    let removed = 0;
    let failed = 0;
    // A grace interval reduces accidental deletion from small clock skew.
    // Explicit cancellation and cleanup share the same admin permission.
    for (const invitation of invitations) {
      if (authorizationService.getCurrentProfile()?.uid !== actor.uid) break;
      const expired = invitation.status === INVITATION_STATUS.PENDING
        && getTimestampMillis(invitation.expiresAt) != null
        && getTimestampMillis(invitation.expiresAt) <= Date.now() - 5 * 60 * 1000;
      if (invitation.status === INVITATION_STATUS.ACCEPTED && actor.role !== ROLES.OWNER) continue;
      if (!expired && ![INVITATION_STATUS.ACCEPTED, INVITATION_STATUS.REVOKED].includes(invitation.status)) continue;
      try {
        await this.removeInvitation(invitation);
        removed += 1;
      } catch {
        failed += 1;
      }
    }
    return Object.freeze({ removed, failed });
  }

  // ------------------------------------------------
  // Register through the server; no client-side account or profile creation.
  // ------------------------------------------------

  async registerCollaborator(token, password) {
    validatePassword(password);
    if (firebaseService.getAuth().currentUser) throw new Error('auth/already-authenticated');
    if (!isValidInvitationToken(token)) throw new Error('invitation/invalid-token');
    const invitation = await this.getAvailableInvitation(token);
    let response, result;
    try {
      response = await fetch('/api/auth/register-collaborator', {
        method: 'POST', cache: 'no-store', credentials: 'same-origin', redirect: 'error',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      result = await response.json();
    } catch {
      throw new Error('invitation/registration-incomplete');
    } finally { password = ''; }
    if (!response.ok || result?.ok !== true) {
      const allowed = new Set(['permission-denied', 'invitation/invalid-token', 'invitation/invalid-data',
        'invitation/identity-unavailable', 'invitation/registration-incomplete', 'auth/missing-password',
        'auth/weak-password', 'auth/password-too-long']);
      throw new Error(allowed.has(result?.code) ? result.code : 'invitation/registration-incomplete');
    }
    if (result.registered !== true || typeof result.uid !== 'string' || !result.uid ||
        result.identifier !== (invitation.employeeNumber ?? invitation.email)) {
      throw new Error('invitation/registration-incomplete');
    }
    return Object.freeze({ uid: result.uid, identifier: result.identifier, registered: true });
  }

  // ------------------------------------------------
  // Generate shareable URL
  // ------------------------------------------------

  getInvitationUrl(token) {
    return createInvitationUrl(token);
  }

}

// --------------------------------------------------
// Singleton
// --------------------------------------------------

export const invitationService =
  new InvitationService();
