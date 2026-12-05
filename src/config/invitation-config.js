
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Configuration — Collaborator Invitations
 */

import {
  ROLES,
  isValidRole,
} from './roles-config.js';

import {
  normalizeIdentifier,
  IDENTIFIER_TYPES,
} from './auth-config.js';

import {
  validateUserProfile,
  validateUserPermissions,
} from './user-profile-config.js';

// --------------------------------------------------
// Invitation configuration
// --------------------------------------------------

export const invitationConfig = Object.freeze({
  collection: 'invitations',

  registrationPath: '/new-collaborator',

  tokenParameter: 'token',

  tokenBytes: 32,

  expirationHours: 72,

  maxDisplayNameLength: 150,

  maxEmployeeNumberLength: 20,
});

// --------------------------------------------------
// Invitation states
// --------------------------------------------------

export const INVITATION_STATUS = Object.freeze({
  PENDING: 'pending',

  ACCEPTED: 'accepted',

  REVOKED: 'revoked',

  EXPIRED: 'expired',
});

// --------------------------------------------------
// Invitation state definitions
// --------------------------------------------------

export const INVITATION_STATUS_DEFINITIONS =
  Object.freeze({

    [INVITATION_STATUS.PENDING]: Object.freeze({
      label: 'Pendiente',
      description: 'El colaborador aún no ha completado su registro.',
    }),

    [INVITATION_STATUS.ACCEPTED]: Object.freeze({
      label: 'Aceptada',
      description: 'El colaborador ha completado su registro.',
    }),

    [INVITATION_STATUS.REVOKED]: Object.freeze({
      label: 'Cancelada',
      description: 'La invitación ha sido cancelada por un administrador.',
    }),

    [INVITATION_STATUS.EXPIRED]: Object.freeze({
      label: 'Vencida',
      description: 'El período de registro ha finalizado.',
    }),

  });

// --------------------------------------------------
// Roles
// --------------------------------------------------

export const INVITATION_CREATOR_ROLES =
  Object.freeze([
    ROLES.OWNER,
    ROLES.WAREHOUSE_MANAGER,
  ]);

export const INVITABLE_ROLES =
  Object.freeze([
    ROLES.WAREHOUSE_MANAGER,
    ROLES.AREA_MANAGER,
    ROLES.OPERATOR,
    ROLES.EXTERNAL_PROVIDER,
  ]);

// --------------------------------------------------
// General validation
// --------------------------------------------------

function isRecord(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

function isValidIdentifier(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value === value.trim() &&
    !value.includes('/') &&
    value !== '.' &&
    value !== '..'
  );
}

// --------------------------------------------------
// Status validation
// --------------------------------------------------

export function isValidInvitationStatus(status) {
  return Object.values(
    INVITATION_STATUS
  ).includes(status);
}

export function getInvitationStatusLabel(status) {
  return (
    INVITATION_STATUS_DEFINITIONS[status]?.label ??
    'Estado desconocido'
  );
}

// --------------------------------------------------
// Role validation
// --------------------------------------------------

export function isInvitableRole(role) {
  return (
    isValidRole(role) &&
    INVITABLE_ROLES.includes(role)
  );
}

export function canRoleCreateInvitations(role) {
  return (
    isValidRole(role) &&
    INVITATION_CREATOR_ROLES.includes(role)
  );
}

// --------------------------------------------------
// Secure invitation token
// --------------------------------------------------

export function generateInvitationToken() {
  const bytes = new Uint8Array(
    invitationConfig.tokenBytes
  );

  globalThis.crypto.getRandomValues(bytes);

  return Array.from(
    bytes,
    (byte) =>
      byte.toString(16).padStart(2, '0')
  ).join('');
}

export function isValidInvitationToken(token) {
  return (
    typeof token === 'string' &&
    /^[a-f0-9]{64}$/.test(token)
  );
}

// --------------------------------------------------
// Invitation URL
// --------------------------------------------------

export function createInvitationUrl(
  token,
  origin = globalThis.location?.origin
) {
  if (!isValidInvitationToken(token)) {
    throw new Error(
      'invitation/invalid-token'
    );
  }

  if (typeof origin !== 'string' || !origin) {
    throw new Error(
      'invitation/invalid-origin'
    );
  }

  const url = new URL(
    invitationConfig.registrationPath,
    origin
  );

  const isLocalDevelopment = [
    'localhost',
    '127.0.0.1',
    '[::1]',
  ].includes(url.hostname);

  if (
    url.protocol !== 'https:' &&
    !(
      url.protocol === 'http:' &&
      isLocalDevelopment
    )
  ) {
    throw new Error(
      'invitation/invalid-origin'
    );
  }

  url.searchParams.set(
    invitationConfig.tokenParameter,
    token
  );

  return url.toString();
}

// --------------------------------------------------
// Token extraction
// --------------------------------------------------

export function getInvitationTokenFromUrl(
  url = globalThis.location?.href
) {
  try {
    const parsedUrl = new URL(url);

    if (
      parsedUrl.pathname !==
      invitationConfig.registrationPath
    ) {
      return null;
    }

    const tokens =
      parsedUrl.searchParams.getAll(
        invitationConfig.tokenParameter
      );

    if (tokens.length !== 1) {
      return null;
    }

    const token = tokens[0];

    return isValidInvitationToken(token)
      ? token
      : null;

  } catch {
    return null;
  }
}

// --------------------------------------------------
// Timestamp normalization
// --------------------------------------------------

export function getTimestampMillis(value) {
  if (value instanceof Date) {
    const milliseconds = value.getTime();

    return Number.isFinite(milliseconds)
      ? milliseconds
      : null;
  }

  if (
    value &&
    typeof value.toMillis === 'function'
  ) {
    const milliseconds = value.toMillis();

    return Number.isFinite(milliseconds)
      ? milliseconds
      : null;
  }

  return null;
}

// --------------------------------------------------
// Invitation expiration
// --------------------------------------------------

export function createInvitationExpiration(
  now = new Date()
) {
  const milliseconds =
    getTimestampMillis(now);

  if (milliseconds === null) {
    throw new Error(
      'invitation/invalid-date'
    );
  }

  const duration =
    invitationConfig.expirationHours *
    60 *
    60 *
    1000;

  return new Date(
    milliseconds + duration
  );
}

// --------------------------------------------------
// Effective invitation state
// --------------------------------------------------

export function getEffectiveInvitationStatus(
  invitation,
  now = new Date()
) {
  if (
    !isRecord(invitation) ||
    !isValidInvitationStatus(invitation.status)
  ) {
    return null;
  }

  if (
    invitation.status !==
    INVITATION_STATUS.PENDING
  ) {
    return invitation.status;
  }

  const expiresAt =
    getTimestampMillis(
      invitation.expiresAt
    );

  const currentTime =
    getTimestampMillis(now);

  if (
    expiresAt === null ||
    currentTime === null
  ) {
    return null;
  }

  if (currentTime >= expiresAt) {
    return INVITATION_STATUS.EXPIRED;
  }

  return INVITATION_STATUS.PENDING;
}

export function isInvitationAvailable(
  invitation,
  now = new Date()
) {
  return (
    getEffectiveInvitationStatus(
      invitation,
      now
    ) === INVITATION_STATUS.PENDING
  );
}

// --------------------------------------------------
// Collaborator identity
// --------------------------------------------------

export function normalizeInvitationIdentity(
  role,
  identifier
) {
  if (!isInvitableRole(role)) {
    throw new Error(
      'invitation/invalid-role'
    );
  }

  const identity =
    normalizeIdentifier(identifier);

  if (role === ROLES.EXTERNAL_PROVIDER) {
    if (
      identity.type !==
      IDENTIFIER_TYPES.EMAIL
    ) {
      throw new Error(
        'invitation/invalid-identifier'
      );
    }

    return Object.freeze({
      employeeNumber: null,
      email: identity.email,
    });
  }

  if (
    identity.type !==
      IDENTIFIER_TYPES.EMPLOYEE_NUMBER ||

    identity.value.length >
      invitationConfig.maxEmployeeNumberLength
  ) {
    throw new Error(
      'invitation/invalid-identifier'
    );
  }

  return Object.freeze({
    employeeNumber: identity.value,
    email: identity.email,
  });
}

// --------------------------------------------------
// Collaborator data normalization
// --------------------------------------------------

export function normalizeInvitationCollaborator(
  data
) {
  if (!isRecord(data)) {
    throw new Error(
      'invitation/invalid-data'
    );
  }

  if (!isInvitableRole(data.role)) {
    throw new Error(
      'invitation/invalid-role'
    );
  }

  if (
    typeof data.displayName !== 'string'
  ) {
    throw new Error(
      'invitation/invalid-display-name'
    );
  }

  const displayName = data.displayName
    .trim()
    .replace(/\s+/g, ' ');

  if (
    displayName.length < 2 ||

    displayName.length >
      invitationConfig.maxDisplayNameLength
  ) {
    throw new Error(
      'invitation/invalid-display-name'
    );
  }

  const identifier =
    data.role === ROLES.EXTERNAL_PROVIDER
      ? data.email
      : data.employeeNumber;

  const identity =
    normalizeInvitationIdentity(
      data.role,
      identifier
    );

  const permissions =
    data.permissions === undefined
      ? []
      : data.permissions;

  if (
    !Array.isArray(permissions) ||

    !validateUserPermissions(
      data.role,
      permissions
    )
  ) {
    throw new Error(
      'invitation/invalid-permissions'
    );
  }

  const warehouseId =
    data.warehouseId === undefined
      ? null
      : data.warehouseId;

  const areaIds =
    data.areaIds === undefined
      ? []
      : data.areaIds;

  if (!Array.isArray(areaIds)) {
    throw new Error(
      'invitation/invalid-organization'
    );
  }

  if (
    !areaIds.every(isValidIdentifier) ||

    new Set(areaIds).size !== areaIds.length
  ) {
    throw new Error(
      'invitation/invalid-organization'
    );
  }

  const collaborator = {
    displayName,

    employeeNumber:
      identity.employeeNumber,

    email:
      identity.email,

    role:
      data.role,

    warehouseId,

    areaIds: [...areaIds],

    permissions: [...permissions],
  };

  // Reuse existing enterprise profile validation.

  const profile = {
    ...collaborator,

    status: 'active',

    security: {
      mustChangePassword: false,
    },
  };

  if (!validateUserProfile(profile)) {
    throw new Error(
      'invitation/invalid-data'
    );
  }

  return Object.freeze({
    ...collaborator,

    areaIds: Object.freeze(
      collaborator.areaIds
    ),

    permissions: Object.freeze(
      collaborator.permissions
    ),
  });
}

// --------------------------------------------------
// Invitation document validation
// --------------------------------------------------

export function validateInvitation(data) {
  if (!isRecord(data)) {
    return false;
  }

  if (
    !isValidInvitationStatus(data.status) ||

    !isValidIdentifier(data.createdBy)
  ) {
    return false;
  }

  const createdAt =
    getTimestampMillis(data.createdAt);

  const expiresAt =
    getTimestampMillis(data.expiresAt);

  const maxDuration =
    invitationConfig.expirationHours *
    60 *
    60 *
    1000;

  if (
    createdAt === null ||

    expiresAt === null ||

    expiresAt <= createdAt ||

    expiresAt - createdAt > maxDuration
  ) {
    return false;
  }

  try {
    const collaborator =
      normalizeInvitationCollaborator(data);

    if (
      collaborator.email !== data.email ||

      collaborator.employeeNumber !==
        data.employeeNumber
    ) {
      return false;
    }

  } catch {
    return false;
  }

  const accepted =
    data.status === INVITATION_STATUS.ACCEPTED;

  const revoked =
    data.status === INVITATION_STATUS.REVOKED;

  if (accepted) {
    const acceptedAt =
      getTimestampMillis(data.acceptedAt);

    if (
      acceptedAt === null ||

      acceptedAt < createdAt ||

      acceptedAt >= expiresAt ||

      !isValidIdentifier(data.acceptedBy)
    ) {
      return false;
    }

  } else if (
    data.acceptedAt !== null ||
    data.acceptedBy !== null
  ) {
    return false;
  }

  if (revoked) {
    const revokedAt =
      getTimestampMillis(data.revokedAt);

    if (
      revokedAt === null ||

      revokedAt < createdAt ||

      !isValidIdentifier(data.revokedBy)
    ) {
      return false;
    }

  } else if (
    data.revokedAt !== null ||
    data.revokedBy !== null
  ) {
    return false;
  }

  return true;
}

// --------------------------------------------------
// Invitation normalization
// --------------------------------------------------

export function normalizeInvitation(
  token,
  data
) {
  if (!isValidInvitationToken(token)) {
    throw new Error(
      'invitation/invalid-token'
    );
  }

  if (!validateInvitation(data)) {
    throw new Error(
      'invitation/invalid-data'
    );
  }

  const collaborator =
    normalizeInvitationCollaborator(data);

  return Object.freeze({
    token,

    ...collaborator,

    status: data.status,

    effectiveStatus:
      getEffectiveInvitationStatus(data),

    createdAt: data.createdAt,

    createdBy: data.createdBy,

    expiresAt: data.expiresAt,

    acceptedAt: data.acceptedAt,

    acceptedBy: data.acceptedBy,

    revokedAt: data.revokedAt,

    revokedBy: data.revokedBy,
  });
}

// --------------------------------------------------
// Invitation error messages
// --------------------------------------------------

const INVITATION_ERROR_MESSAGES =
  Object.freeze({

    'invitation/invalid-token':
      'El enlace de invitación no es válido.',

    'invitation/not-found':
      'La invitación no existe o no está disponible.',

    'invitation/invalid-data':
      'La información de la invitación no es válida.',

    'invitation/expired':
      'La invitación ha vencido. Solicita una nueva a tu administrador.',

    'invitation/revoked':
      'La invitación ha sido cancelada.',

    'invitation/already-accepted':
      'Esta invitación ya fue utilizada.',

    'invitation/invalid-role':
      'El rol seleccionado no está disponible.',

    'invitation/invalid-identifier':
      'El número de nómina o correo no es válido.',

    'invitation/invalid-display-name':
      'Introduce un nombre válido.',

    'invitation/invalid-organization':
      'La asignación de bodega o áreas no es válida.',

    'invitation/invalid-permissions':
      'Los permisos seleccionados no son válidos.',

    'invitation/invalid-origin':
      'No se pudo generar el enlace de registro.',

    'invitation/invalid-date':
      'La fecha de la invitación no es válida.',

    'invitation/duplicate-employee':
      'El número de nómina ya está registrado.',

    'invitation/duplicate-pending':
      'Ya existe una invitación pendiente para este colaborador.',

    'invitation/unauthorized':
      'No tienes autorización para realizar esta operación.',

    'permission-denied':
      'No tienes autorización para acceder a esta información.',

    'unavailable':
      'El servicio no está disponible. Intenta nuevamente.',

  });

export function getInvitationErrorMessage(error) {
  const code =
    error?.code ||
    error?.message ||
    error;

  return (
    INVITATION_ERROR_MESSAGES[code] ||

    'No se pudo completar la operación. Intenta nuevamente.'
  );
}
