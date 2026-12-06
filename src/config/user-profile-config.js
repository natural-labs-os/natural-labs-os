
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Configuration — User Profiles
 */

import {
  ROLES,
  isValidRole,
} from './roles-config.js';

import {
  isValidPermission,
  isPermissionAllowedForRole,
} from './permissions-config.js';

// --------------------------------------------------
// Firestore configuration
// --------------------------------------------------

export const USER_PROFILE_COLLECTION = 'users';

// --------------------------------------------------
// Account status
// --------------------------------------------------

export const USER_STATUS = Object.freeze({
  ACTIVE: 'active',

  INACTIVE: 'inactive',

  SUSPENDED: 'suspended',
});

// --------------------------------------------------
// Profile loading states
// --------------------------------------------------

export const PROFILE_STATES = Object.freeze({
  IDLE: 'idle',

  LOADING: 'loading',

  READY: 'ready',

  NOT_FOUND: 'not-found',

  INACTIVE: 'inactive',

  INVALID: 'invalid',

  ERROR: 'error',
});

// --------------------------------------------------
// Profile status validation
// --------------------------------------------------

export function isValidUserStatus(status) {
  return Object.values(USER_STATUS).includes(
    status
  );
}

// --------------------------------------------------
// Internal validation helpers
// --------------------------------------------------

function isNonEmptyString(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0
  );
}

function isValidIdentifier(value) {
  return (
    isNonEmptyString(value) &&
    !value.includes('/')
  );
}

// --------------------------------------------------
// Organizational scope validation
// --------------------------------------------------

function validateOrganization(data) {
  if (!Array.isArray(data.areaIds)) {
    return false;
  }

  if (
    !data.areaIds.every(isValidIdentifier)
  ) {
    return false;
  }

  if (
    new Set(data.areaIds).size !==
    data.areaIds.length
  ) {
    return false;
  }

  switch (data.role) {
    case ROLES.OWNER:
      return (
        data.warehouseId === null &&
        data.areaIds.length === 0
      );

    case ROLES.WAREHOUSE_MANAGER:
      return (
        isValidIdentifier(data.warehouseId) &&
        data.areaIds.length === 0
      );

    case ROLES.AREA_MANAGER:
    case ROLES.OPERATOR:
      return (
        isValidIdentifier(data.warehouseId) &&
        data.areaIds.length > 0
      );

    case ROLES.EXTERNAL_PROVIDER:
      return (
        data.warehouseId === null &&
        data.areaIds.length === 0
      );

    default:
      return false;
  }
}

// --------------------------------------------------
// Individual permissions validation
// --------------------------------------------------

export function validateUserPermissions(
  role,
  permissions
) {
  if (!isValidRole(role)) {
    return false;
  }

  // Existing profiles without individual
  // permissions remain compatible.

  if (permissions === undefined) {
    return true;
  }

  // Explicit permissions must be an array.

  if (!Array.isArray(permissions)) {
    return false;
  }

  // Duplicate permissions are not allowed.

  if (
    new Set(permissions).size !==
    permissions.length
  ) {
    return false;
  }

  // Every permission must exist and be
  // structurally compatible with the role.

  for (const permission of permissions) {
    if (
      !isValidPermission(permission) ||
      !isPermissionAllowedForRole(
        role,
        permission
      )
    ) {
      return false;
    }
  }

  return true;
}

// --------------------------------------------------
// Individual permissions normalization
// --------------------------------------------------

function normalizeUserPermissions(
  role,
  permissions
) {
  if (
    !validateUserPermissions(
      role,
      permissions
    )
  ) {
    throw new Error(
      'profile/invalid-permissions'
    );
  }

  return Object.freeze([
    ...(permissions ?? []),
  ]);
}

// --------------------------------------------------
// Security validation
// --------------------------------------------------

function validateSecurity(security) {
  return Boolean(
    security &&
    typeof security === 'object' &&
    !Array.isArray(security) &&
    typeof security.mustChangePassword === 'boolean' &&
    (security.authTimeCutoff === undefined || (Number.isSafeInteger(security.authTimeCutoff) && security.authTimeCutoff >= 0))
  );
}

// --------------------------------------------------
// User profile validation
// --------------------------------------------------

export function validateUserProfile(data) {
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data)
  ) {
    return false;
  }

  if (!isNonEmptyString(data.displayName)) {
    return false;
  }

  if (!isValidRole(data.role)) {
    return false;
  }

  if (!isValidUserStatus(data.status)) {
    return false;
  }

  if (!isNonEmptyString(data.email)) {
    return false;
  }

  // ------------------------------------------------
  // Employee identity
  // ------------------------------------------------

  if (data.role !== ROLES.EXTERNAL_PROVIDER) {
    if (
      typeof data.employeeNumber !== 'string' ||
      !/^\d+$/.test(data.employeeNumber)
    ) {
      return false;
    }

  } else {
    if (data.employeeNumber !== null) {
      return false;
    }
  }

  // ------------------------------------------------
  // Organizational scope
  // ------------------------------------------------

  if (!validateOrganization(data)) {
    return false;
  }

  // ------------------------------------------------
  // Individual permissions
  // ------------------------------------------------

  if (
    !validateUserPermissions(
      data.role,
      data.permissions
    )
  ) {
    return false;
  }

  // ------------------------------------------------
  // Account security
  // ------------------------------------------------

  if (!validateSecurity(data.security)) {
    return false;
  }

  return true;
}

// --------------------------------------------------
// Profile normalization
// --------------------------------------------------

export function normalizeUserProfile(uid, data) {
  if (!isValidIdentifier(uid)) {
    throw new Error(
      'profile/invalid-uid'
    );
  }

  if (!validateUserProfile(data)) {
    throw new Error(
      'profile/invalid-data'
    );
  }

  return Object.freeze({
    uid,

    displayName: data.displayName.trim(),

    employeeNumber: data.employeeNumber,

    email: data.email.trim().toLowerCase(),

    role: data.role,

    status: data.status,

    warehouseId: data.warehouseId,

    areaIds: Object.freeze([
      ...data.areaIds,
    ]),

    permissions: normalizeUserPermissions(
      data.role,
      data.permissions
    ),

    security: Object.freeze({
      mustChangePassword:
        data.security.mustChangePassword,

      passwordChangedAt:
        data.security.passwordChangedAt ?? null,

      passwordResetAt:
        data.security.passwordResetAt ?? null,

      passwordResetBy:
        data.security.passwordResetBy ?? null,

      passwordResetOperation: data.security.passwordResetOperation
        ? Object.freeze({ state: data.security.passwordResetOperation.state }) : null,

      authTimeCutoff: data.security.authTimeCutoff ?? 0,
    }),

    createdAt:
      data.createdAt ?? null,

    createdBy:
      data.createdBy ?? null,
  });
}

// --------------------------------------------------
// Profile error messages
// --------------------------------------------------

export function getProfileErrorMessage(error) {
  const code =
    error?.code ||
    error?.message ||
    error;

  switch (code) {
    case 'profile/not-authenticated':
      return 'No existe una sesión activa.';

    case 'profile/not-found':
      return 'Tu cuenta no tiene un perfil empresarial asignado.';

    case 'profile/inactive':
      return 'Tu cuenta no está habilitada. Comunícate con tu administrador.';

    case 'profile/invalid-data':
    case 'profile/invalid-uid':
    case 'profile/identity-mismatch':
    case 'profile/invalid-permissions':
      return 'La información de tu cuenta no es válida. Comunícate con tu administrador.';

    case 'profile/reauth-required':
      return 'Tu sesión anterior ha finalizado. Inicia sesión nuevamente.';

    case 'profile/session-changed':
      return 'La sesión ha cambiado. Inicia sesión nuevamente.';

    case 'permission-denied':
      return 'No tienes autorización para consultar este perfil.';

    case 'unavailable':
    case 'deadline-exceeded':
      return 'No se pudo conectar con el servicio de perfiles. Intenta nuevamente.';

    default:
      return 'No se pudo obtener la información de tu cuenta.';
  }
}
