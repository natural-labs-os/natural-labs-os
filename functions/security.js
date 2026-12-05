
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Backend — Administrative Security
 */

import {
  getAuth,
} from 'firebase-admin/auth';

import {
  getFirestore,
} from 'firebase-admin/firestore';

import {
  HttpsError,
} from 'firebase-functions/v2/https';

// --------------------------------------------------
// Roles
// --------------------------------------------------

export const ROLES = Object.freeze({
  OWNER: 'owner',

  WAREHOUSE_MANAGER: 'warehouse-manager',

  AREA_MANAGER: 'area-manager',

  OPERATOR: 'operator',

  EXTERNAL_PROVIDER: 'external-provider',
});

// --------------------------------------------------
// Permissions
// --------------------------------------------------

export const PERMISSIONS = Object.freeze({
  COLLABORATORS_CREATE:
    'collaborators.create',

  COLLABORATORS_READ:
    'collaborators.read',

  COLLABORATORS_UPDATE:
    'collaborators.update',

  COLLABORATORS_ACTIVATE:
    'collaborators.activate',

  COLLABORATORS_DEACTIVATE:
    'collaborators.deactivate',

  COLLABORATORS_ASSIGN_PERMISSIONS:
    'collaborators.assign-permissions',

  SECURITY_RESET_PASSWORD:
    'security.reset-password',
});

const PERMISSION_IDS = Object.freeze(
  Object.values(PERMISSIONS)
);

const ROLE_IDS = Object.freeze(
  Object.values(ROLES)
);

const EMPTY_LIST = Object.freeze([]);

// --------------------------------------------------
// Account status
// --------------------------------------------------

export const USER_STATUS = Object.freeze({
  ACTIVE: 'active',

  INACTIVE: 'inactive',

  SUSPENDED: 'suspended',
});

// --------------------------------------------------
// Collections
// --------------------------------------------------

export const COLLECTIONS = Object.freeze({
  USERS: 'users',

  WAREHOUSES: 'warehouses',

  AREAS: 'areas',

  AUDIT_LOGS: 'audit-logs',
});

// --------------------------------------------------
// Role hierarchy
// --------------------------------------------------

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

  [ROLES.AREA_MANAGER]: EMPTY_LIST,

  [ROLES.OPERATOR]: EMPTY_LIST,

  [ROLES.EXTERNAL_PROVIDER]: EMPTY_LIST,

});

// --------------------------------------------------
// Internal validation
// --------------------------------------------------

function isRecord(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

function isNonEmptyString(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0
  );
}

export function isValidIdentifier(value) {
  return (
    isNonEmptyString(value) &&

    value === value.trim() &&

    !value.includes('/') &&

    value !== '.' &&

    value !== '..' &&

    !/^__.*__$/.test(value) &&

    Buffer.byteLength(value, 'utf8') <= 1500
  );
}

export function isValidRole(role) {
  return ROLE_IDS.includes(role);
}

export function isValidPermission(permission) {
  return PERMISSION_IDS.includes(permission);
}

// --------------------------------------------------
// Role permission compatibility
// --------------------------------------------------

export function isPermissionAllowedForRole(
  role,
  permission
) {
  if (
    !isValidRole(role) ||

    !isValidPermission(permission)
  ) {
    return false;
  }

  return (
    role === ROLES.OWNER ||

    role === ROLES.WAREHOUSE_MANAGER
  );
}

// --------------------------------------------------
// Individual permission validation
// --------------------------------------------------

export function validatePermissions(
  role,
  permissions
) {
  if (
    !isValidRole(role) ||

    !Array.isArray(permissions)
  ) {
    return false;
  }

  if (
    new Set(permissions).size !==
    permissions.length
  ) {
    return false;
  }

  return permissions.every(
    (permission) =>
      isPermissionAllowedForRole(
        role,
        permission
      )
  );
}

// --------------------------------------------------
// Organizational scope validation
// --------------------------------------------------

export function validateOrganization(profile) {
  if (
    !isRecord(profile) ||

    !Array.isArray(profile.areaIds)
  ) {
    return false;
  }

  if (
    !profile.areaIds.every(isValidIdentifier) ||

    new Set(profile.areaIds).size !==
      profile.areaIds.length
  ) {
    return false;
  }

  switch (profile.role) {
    case ROLES.OWNER:
    case ROLES.EXTERNAL_PROVIDER:
      return (
        profile.warehouseId === null &&

        profile.areaIds.length === 0
      );

    case ROLES.WAREHOUSE_MANAGER:
      return (
        isValidIdentifier(
          profile.warehouseId
        ) &&

        profile.areaIds.length === 0
      );

    case ROLES.AREA_MANAGER:
    case ROLES.OPERATOR:
      return (
        isValidIdentifier(
          profile.warehouseId
        ) &&

        profile.areaIds.length > 0
      );

    default:
      return false;
  }
}

// --------------------------------------------------
// Profile validation
// --------------------------------------------------

export function validateProfile(profile) {
  if (!isRecord(profile)) {
    return false;
  }

  if (
    !isValidIdentifier(profile.uid) ||

    !isNonEmptyString(profile.displayName) ||

    !isNonEmptyString(profile.email) ||

    !isValidRole(profile.role) ||

    !Object.values(USER_STATUS)
      .includes(profile.status)
  ) {
    return false;
  }

  // Employee identity

  if (
    profile.role === ROLES.EXTERNAL_PROVIDER
  ) {
    if (profile.employeeNumber !== null) {
      return false;
    }

  } else {

    if (
      typeof profile.employeeNumber !== 'string' ||

      !/^\d+$/.test(profile.employeeNumber)
    ) {
      return false;
    }
  }

  // Organizational assignment

  if (!validateOrganization(profile)) {
    return false;
  }

  // Individual permissions

  const permissions =
    profile.permissions === undefined
      ? EMPTY_LIST
      : profile.permissions;

  if (
    !validatePermissions(
      profile.role,
      permissions
    )
  ) {
    return false;
  }

  // Account security

  if (
    !isRecord(profile.security) ||

    typeof profile.security.mustChangePassword
      !== 'boolean'
  ) {
    return false;
  }

  return true;
}

// --------------------------------------------------
// Actor validation
// --------------------------------------------------

function isValidActor(actor) {
  return (
    validateProfile(actor) &&

    actor.status === USER_STATUS.ACTIVE &&

    actor.security.mustChangePassword === false
  );
}

// --------------------------------------------------
// Effective permissions
// --------------------------------------------------

export function getEffectivePermissions(actor) {
  if (!isValidActor(actor)) {
    return EMPTY_LIST;
  }

  // Owners receive administrative permissions
  // from their structural role.

  if (actor.role === ROLES.OWNER) {
    return PERMISSION_IDS;
  }

  // Other roles require explicit grants.

  if (!Array.isArray(actor.permissions)) {
    return EMPTY_LIST;
  }

  return Object.freeze([
    ...actor.permissions,
  ]);
}

// --------------------------------------------------
// Permission evaluation
// --------------------------------------------------

export function hasPermission(
  actor,
  permission
) {
  if (!isValidPermission(permission)) {
    return false;
  }

  return getEffectivePermissions(actor)
    .includes(permission);
}

// --------------------------------------------------
// Permission enforcement
// --------------------------------------------------

export function requirePermission(
  actor,
  permission
) {
  if (
    !hasPermission(
      actor,
      permission
    )
  ) {
    throw new HttpsError(
      'permission-denied',

      'No tienes autorización para realizar esta operación.'
    );
  }

  return true;
}

// --------------------------------------------------
// Role hierarchy evaluation
// --------------------------------------------------

export function canManageRole(
  actor,
  targetRole
) {
  if (
    !isValidActor(actor) ||

    !isValidRole(targetRole)
  ) {
    return false;
  }

  return (
    MANAGEABLE_ROLES[actor.role] ??
    EMPTY_LIST
  ).includes(targetRole);
}

// --------------------------------------------------
// Organizational scope evaluation
// --------------------------------------------------

export function canManageCollaborator(
  actor,
  target
) {
  if (
    !isValidActor(actor) ||

    !validateOrganization(target)
  ) {
    return false;
  }

  if (
    target.uid !== undefined &&

    !isValidIdentifier(target.uid)
  ) {
    return false;
  }

  // Administrators cannot manage themselves.

  if (target.uid === actor.uid) {
    return false;
  }

  // Validate administrative hierarchy.

  if (
    !canManageRole(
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
  // to their assigned warehouse.

  if (actor.role === ROLES.WAREHOUSE_MANAGER) {
    return (
      actor.warehouseId ===
        target.warehouseId
    );
  }

  return false;
}

// --------------------------------------------------
// Scope enforcement
// --------------------------------------------------

export function requireCollaboratorScope(
  actor,
  target
) {
  if (
    !canManageCollaborator(
      actor,
      target
    )
  ) {
    throw new HttpsError(
      'permission-denied',

      'El colaborador está fuera de tu alcance administrativo.'
    );
  }

  return true;
}

// --------------------------------------------------
// Permission delegation
// --------------------------------------------------

export function canAssignPermissions(
  actor,
  target,
  permissions
) {
  if (
    !hasPermission(
      actor,
      PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS
    )
  ) {
    return false;
  }

  if (
    !canManageCollaborator(
      actor,
      target
    )
  ) {
    return false;
  }

  if (
    !validatePermissions(
      target.role,
      permissions
    )
  ) {
    return false;
  }

  const actorPermissions =
    getEffectivePermissions(actor);

  return permissions.every(
    (permission) =>
      actorPermissions.includes(permission)
  );
}

// --------------------------------------------------
// Permission delegation enforcement
// --------------------------------------------------

export function requirePermissionAssignment(
  actor,
  target,
  permissions
) {
  if (
    !canAssignPermissions(
      actor,
      target,
      permissions
    )
  ) {
    throw new HttpsError(
      'permission-denied',

      'No tienes autorización para conceder estos permisos.'
    );
  }

  return true;
}

// --------------------------------------------------
// Firebase authentication
// --------------------------------------------------

export async function requireAuthenticatedUser(
  request
) {
  if (!request?.auth?.uid) {
    throw new HttpsError(
      'unauthenticated',

      'Debes iniciar sesión.'
    );
  }

  const authorization =
    request.rawRequest?.headers?.authorization;

  if (typeof authorization !== 'string') {
    throw new HttpsError(
      'unauthenticated',

      'No se encontraron credenciales válidas.'
    );
  }

  const match = authorization.match(
    /^Bearer\s+(\S+)$/i
  );

  if (!match) {
    throw new HttpsError(
      'unauthenticated',

      'Las credenciales no son válidas.'
    );
  }

  const idToken = match[1];

  let decodedToken;

  try {
    decodedToken = await getAuth()
      .verifyIdToken(idToken, true);

  } catch {
    throw new HttpsError(
      'unauthenticated',

      'Tu sesión no es válida o ha expirado.'
    );
  }

  if (
    decodedToken.uid !== request.auth.uid
  ) {
    throw new HttpsError(
      'unauthenticated',

      'No se pudo verificar tu identidad.'
    );
  }

  return Object.freeze({
    uid: decodedToken.uid,

    email: decodedToken.email ?? null,

    authTime: decodedToken.auth_time,
  });
}

// --------------------------------------------------
// Load trusted user profile
// --------------------------------------------------

export async function loadUserProfile(uid) {
  if (!isValidIdentifier(uid)) {
    throw new HttpsError(
      'invalid-argument',

      'El identificador del usuario no es válido.'
    );
  }

  const snapshot = await getFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(uid)
    .get();

  if (!snapshot.exists) {
    throw new HttpsError(
      'not-found',

      'No existe un perfil empresarial.'
    );
  }

  const profile = {
    ...snapshot.data(),

    // Always use the actual Firestore document ID.

    uid: snapshot.id,
  };

  if (!validateProfile(profile)) {
    throw new HttpsError(
      'failed-precondition',

      'La información del perfil empresarial no es válida.'
    );
  }

  return Object.freeze({
    ...profile,

    areaIds: Object.freeze([
      ...profile.areaIds,
    ]),

    permissions: Object.freeze([
      ...(profile.permissions ?? []),
    ]),

    security: Object.freeze({
      ...profile.security,
    }),
  });
}

// --------------------------------------------------
// Require active enterprise session
// --------------------------------------------------

export async function requireActiveSession(
  request
) {
  const identity =
    await requireAuthenticatedUser(
      request
    );

  const profile =
    await loadUserProfile(
      identity.uid
    );

  if (
    !isNonEmptyString(identity.email) ||

    identity.email.trim().toLowerCase() !==

      profile.email.trim().toLowerCase()
  ) {
    throw new HttpsError(
      'permission-denied',

      'La identidad no coincide con el perfil empresarial.'
    );
  }

  if (
    profile.status !== USER_STATUS.ACTIVE
  ) {
    throw new HttpsError(
      'permission-denied',

      'Tu cuenta no está habilitada.'
    );
  }

  if (
    profile.security.mustChangePassword
  ) {
    throw new HttpsError(
      'failed-precondition',

      'Debes cambiar tu contraseña antes de continuar.'
    );
  }

  return profile;
}

// --------------------------------------------------
// Require administrative authorization
// --------------------------------------------------

export async function requireAdministrator(
  request,
  permission
) {
  const actor =
    await requireActiveSession(
      request
    );

  requirePermission(
    actor,
    permission
  );

  // Verify the administrator's assigned warehouse.

  if (actor.role === ROLES.WAREHOUSE_MANAGER) {
    const warehouse = await getFirestore()
      .collection(COLLECTIONS.WAREHOUSES)
      .doc(actor.warehouseId)
      .get();

    if (
      !warehouse.exists ||

      warehouse.data().status !== 'active' ||

      warehouse.data().managerUid !== actor.uid
    ) {
      throw new HttpsError(
        'permission-denied',

        'Tu asignación administrativa de bodega no es válida.'
      );
    }
  }

  return actor;
}
