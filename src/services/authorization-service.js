
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Service — Authorization
 */

import {
  ROLES,
  isValidRole,
} from '../config/roles-config.js';

import {
  PERMISSIONS,
  isValidPermission,
  isPermissionAllowedForRole,
  getDefaultRolePermissions,
} from '../config/permissions-config.js';

import {
  USER_STATUS,
  validateUserProfile,
  validateUserPermissions,
} from '../config/user-profile-config.js';

import {
  sessionService,
} from './session-service.js';

// --------------------------------------------------
// Constants
// --------------------------------------------------

const EMPTY_PERMISSIONS = Object.freeze([]);

const MANAGEABLE_ROLES = Object.freeze({

  [ROLES.OWNER]: Object.freeze([
    ROLES.WAREHOUSE_MANAGER,
    ROLES.AREA_MANAGER,
    ROLES.OPERATOR,
    ROLES.EXTERNAL_PROVIDER,
  ]),

  [ROLES.WAREHOUSE_MANAGER]: Object.freeze([
    ROLES.AREA_MANAGER,
    ROLES.OPERATOR,
  ]),

  [ROLES.AREA_MANAGER]: Object.freeze([]),

  [ROLES.OPERATOR]: Object.freeze([]),

  [ROLES.EXTERNAL_PROVIDER]: Object.freeze([]),

});

const TARGET_PERMISSIONS = Object.freeze([
  PERMISSIONS.COLLABORATORS_READ,
  PERMISSIONS.COLLABORATORS_UPDATE,
  PERMISSIONS.COLLABORATORS_ACTIVATE,
  PERMISSIONS.COLLABORATORS_DEACTIVATE,
  PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS,
  PERMISSIONS.SECURITY_RESET_PASSWORD,
]);

// --------------------------------------------------
// Internal validation helpers
// --------------------------------------------------

function isValidIdentifier(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('/')
  );
}

function isValidPermissionList(permissions) {
  return (
    Array.isArray(permissions) &&
    permissions.length > 0 &&
    permissions.every(isValidPermission)
  );
}

// --------------------------------------------------
// Actor validation
// --------------------------------------------------

function isValidActor(profile) {
  return Boolean(
    profile &&
    isValidIdentifier(profile.uid) &&
    validateUserProfile(profile) &&
    profile.status === USER_STATUS.ACTIVE &&
    profile.security.mustChangePassword === false
  );
}

// --------------------------------------------------
// Effective permissions
//
// Pure function for authorization policy evaluation.
// Does not validate an actual Firebase session.
// --------------------------------------------------

export function resolveEffectivePermissions(profile) {
  if (!isValidActor(profile)) {
    return EMPTY_PERMISSIONS;
  }

  // Owner permissions originate from the role.

  if (profile.role === ROLES.OWNER) {
    return getDefaultRolePermissions(
      ROLES.OWNER
    );
  }

  // Other roles require explicit permissions.

  if (!Array.isArray(profile.permissions)) {
    return EMPTY_PERMISSIONS;
  }

  if (
    !validateUserPermissions(
      profile.role,
      profile.permissions
    )
  ) {
    return EMPTY_PERMISSIONS;
  }

  return Object.freeze([

    ...profile.permissions.filter(
      (permission) =>
        isPermissionAllowedForRole(
          profile.role,
          permission
        )
    ),

  ]);
}

// --------------------------------------------------
// Permission policy
// --------------------------------------------------

function actorHasPermission(actor, permission) {
  if (!isValidPermission(permission)) {
    return false;
  }

  return resolveEffectivePermissions(actor)
    .includes(permission);
}

// --------------------------------------------------
// Role hierarchy
// --------------------------------------------------

export function resolveManageableRoles(role) {
  if (!isValidRole(role)) {
    return EMPTY_PERMISSIONS;
  }

  return (
    MANAGEABLE_ROLES[role] ??
    EMPTY_PERMISSIONS
  );
}

function actorCanManageRole(actor, targetRole) {
  if (
    !isValidActor(actor) ||
    !isValidRole(targetRole)
  ) {
    return false;
  }

  return resolveManageableRoles(actor.role)
    .includes(targetRole);
}

// --------------------------------------------------
// Organizational scope
// --------------------------------------------------

function hasValidTargetOrganization(target) {
  if (
    !target ||
    !isValidRole(target.role) ||
    !Array.isArray(target.areaIds)
  ) {
    return false;
  }

  if (
    !target.areaIds.every(isValidIdentifier) ||
    new Set(target.areaIds).size !==
      target.areaIds.length
  ) {
    return false;
  }

  switch (target.role) {

    case ROLES.WAREHOUSE_MANAGER:

      return (
        isValidIdentifier(target.warehouseId) &&
        target.areaIds.length === 0
      );

    case ROLES.AREA_MANAGER:

    case ROLES.OPERATOR:

      return (
        isValidIdentifier(target.warehouseId) &&
        target.areaIds.length > 0
      );

    case ROLES.EXTERNAL_PROVIDER:

      return (
        target.warehouseId === null &&
        target.areaIds.length === 0
      );

    default:

      return false;
  }
}

// --------------------------------------------------
// Scope policy
//
// Checks role hierarchy and organizational identifiers.
// Actual warehouse and area existence must be validated
// by the administrative backend.
// --------------------------------------------------

export function evaluateCollaboratorScope(
  actor,
  target
) {
  if (
    !isValidActor(actor) ||
    !hasValidTargetOrganization(target)
  ) {
    return false;
  }

  if (
    target.uid !== undefined &&
    !isValidIdentifier(target.uid)
  ) {
    return false;
  }

  if (target.uid === actor.uid) {
    return false;
  }

  if (
    !actorCanManageRole(
      actor,
      target.role
    )
  ) {
    return false;
  }

  // Owners have company-wide scope.

  if (actor.role === ROLES.OWNER) {
    return true;
  }

  // Warehouse managers are restricted
  // to their own warehouse.

  if (actor.role === ROLES.WAREHOUSE_MANAGER) {
    return (
      isValidIdentifier(actor.warehouseId) &&

      actor.warehouseId ===
        target.warehouseId
    );
  }

  return false;
}

// --------------------------------------------------
// Existing collaborator policy
// --------------------------------------------------

export function evaluateCollaboratorPermission(
  actor,
  target,
  permission
) {
  if (
    !TARGET_PERMISSIONS.includes(permission)
  ) {
    return false;
  }

  if (
    !target ||
    !isValidIdentifier(target.uid) ||
    !validateUserProfile(target)
  ) {
    return false;
  }

  if (
    !actorHasPermission(
      actor,
      permission
    )
  ) {
    return false;
  }

  return evaluateCollaboratorScope(
    actor,
    target
  );
}

// --------------------------------------------------
// Permission delegation policy
// --------------------------------------------------

export function evaluatePermissionAssignment(
  actor,
  target,
  permissions
) {
  if (
    !actorHasPermission(
      actor,
      PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS
    )
  ) {
    return false;
  }

  if (
    !evaluateCollaboratorScope(
      actor,
      target
    )
  ) {
    return false;
  }

  if (
    !Array.isArray(permissions) ||

    !validateUserPermissions(
      target.role,
      permissions
    )
  ) {
    return false;
  }

  const actorPermissions =
    resolveEffectivePermissions(actor);

  // An administrator cannot delegate permissions
  // that they do not possess.

  return permissions.every(
    (permission) =>
      actorPermissions.includes(permission)
  );
}

// --------------------------------------------------
// Collaborator creation policy
// --------------------------------------------------

export function evaluateCollaboratorCreation(
  actor,
  target
) {
  if (
    !actorHasPermission(
      actor,
      PERMISSIONS.COLLABORATORS_CREATE
    )
  ) {
    return false;
  }

  if (
    !target ||
    target.uid !== undefined
  ) {
    return false;
  }

  if (
    !evaluateCollaboratorScope(
      actor,
      target
    )
  ) {
    return false;
  }

  const permissions =
    target.permissions === undefined
      ? EMPTY_PERMISSIONS
      : target.permissions;

  if (
    !Array.isArray(permissions) ||

    !validateUserPermissions(
      target.role,
      permissions
    )
  ) {
    return false;
  }

  // Explicit permission grants require
  // additional delegation authorization.

  if (permissions.length > 0) {
    return evaluatePermissionAssignment(
      actor,
      target,
      permissions
    );
  }

  return true;
}

// --------------------------------------------------
// Authorization Service
// --------------------------------------------------

class AuthorizationService {

  // ------------------------------------------------
  // Current authorized profile
  // ------------------------------------------------

  getCurrentProfile() {
    if (!sessionService.isAuthorized()) {
      return null;
    }

    const profile =
      sessionService.getCurrentProfile();

    if (!isValidActor(profile)) {
      return null;
    }

    return profile;
  }

  // ------------------------------------------------
  // Session authorization
  // ------------------------------------------------

  isAuthorized() {
    return Boolean(
      this.getCurrentProfile()
    );
  }

  // ------------------------------------------------
  // Effective permissions
  // ------------------------------------------------

  getEffectivePermissions() {
    return resolveEffectivePermissions(
      this.getCurrentProfile()
    );
  }

  // ------------------------------------------------
  // Single permission
  // ------------------------------------------------

  hasPermission(permission) {
    return actorHasPermission(
      this.getCurrentProfile(),
      permission
    );
  }

  // ------------------------------------------------
  // All permissions
  // ------------------------------------------------

  hasAllPermissions(permissions) {
    if (
      !isValidPermissionList(permissions)
    ) {
      return false;
    }

    const effectivePermissions =
      this.getEffectivePermissions();

    return permissions.every(
      (permission) =>
        effectivePermissions.includes(permission)
    );
  }

  // ------------------------------------------------
  // Any permission
  // ------------------------------------------------

  hasAnyPermission(permissions) {
    if (
      !isValidPermissionList(permissions)
    ) {
      return false;
    }

    const effectivePermissions =
      this.getEffectivePermissions();

    return permissions.some(
      (permission) =>
        effectivePermissions.includes(permission)
    );
  }

  // ------------------------------------------------
  // Manageable roles
  //
  // Returns structural role compatibility.
  // Does not grant any particular operation.
  // ------------------------------------------------

  getManageableRoles() {
    const profile =
      this.getCurrentProfile();

    if (!profile) {
      return EMPTY_PERMISSIONS;
    }

    return resolveManageableRoles(
      profile.role
    );
  }

  // ------------------------------------------------
  // Role hierarchy
  // ------------------------------------------------

  canManageRole(role) {
    return actorCanManageRole(
      this.getCurrentProfile(),
      role
    );
  }

  // ------------------------------------------------
  // Existing collaborator authorization
  // ------------------------------------------------

  canManageCollaborator(
    target,
    permission
  ) {
    return evaluateCollaboratorPermission(
      this.getCurrentProfile(),
      target,
      permission
    );
  }

  // ------------------------------------------------
  // Create collaborator
  // ------------------------------------------------

  canCreateCollaborator(target) {
    return evaluateCollaboratorCreation(
      this.getCurrentProfile(),
      target
    );
  }

  // ------------------------------------------------
  // Read collaborator
  // ------------------------------------------------

  canReadCollaborator(target) {
    return this.canManageCollaborator(
      target,
      PERMISSIONS.COLLABORATORS_READ
    );
  }

  // ------------------------------------------------
  // Update collaborator
  //
  // Validates access to the existing account.
  // Field-level updates require backend validation.
  // ------------------------------------------------

  canUpdateCollaborator(target) {
    return this.canManageCollaborator(
      target,
      PERMISSIONS.COLLABORATORS_UPDATE
    );
  }

  // ------------------------------------------------
  // Activate collaborator
  // ------------------------------------------------

  canActivateCollaborator(target) {
    if (
      target?.status !== USER_STATUS.INACTIVE
    ) {
      return false;
    }

    return this.canManageCollaborator(
      target,
      PERMISSIONS.COLLABORATORS_ACTIVATE
    );
  }

  // ------------------------------------------------
  // Deactivate collaborator
  // ------------------------------------------------

  canDeactivateCollaborator(target) {
    if (
      target?.status !== USER_STATUS.ACTIVE
    ) {
      return false;
    }

    return this.canManageCollaborator(
      target,
      PERMISSIONS.COLLABORATORS_DEACTIVATE
    );
  }

  // ------------------------------------------------
  // Administrative password reset
  // ------------------------------------------------

  canResetPassword(target) {
    if (
      target?.status !== USER_STATUS.ACTIVE
    ) {
      return false;
    }

    return this.canManageCollaborator(
      target,
      PERMISSIONS.SECURITY_RESET_PASSWORD
    );
  }

  // ------------------------------------------------
  // Assign permissions
  // ------------------------------------------------

  canAssignPermissions(
    target,
    permissions
  ) {
    const actor =
      this.getCurrentProfile();

    if (
      !evaluateCollaboratorPermission(
        actor,
        target,
        PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS
      )
    ) {
      return false;
    }

    return evaluatePermissionAssignment(
      actor,
      target,
      permissions
    );
  }

  // ------------------------------------------------
  // Authorization snapshot
  // ------------------------------------------------

  getSnapshot() {
    const profile =
      this.getCurrentProfile();

    return Object.freeze({

      authorized: Boolean(profile),

      uid: profile?.uid ?? null,

      role: profile?.role ?? null,

      warehouseId:
        profile?.warehouseId ?? null,

      permissions:
        resolveEffectivePermissions(profile),

      manageableRoles:
        profile
          ? resolveManageableRoles(profile.role)
          : EMPTY_PERMISSIONS,

    });
  }
}

// --------------------------------------------------
// Singleton
// --------------------------------------------------

export const authorizationService =
  new AuthorizationService();
