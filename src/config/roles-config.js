
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Configuration — Roles
 */

// --------------------------------------------------
// Role identifiers
// --------------------------------------------------

export const ROLES = Object.freeze({
  OWNER: 'owner',

  WAREHOUSE_MANAGER: 'warehouse-manager',

  AREA_MANAGER: 'area-manager',

  OPERATOR: 'operator',

  EXTERNAL_PROVIDER: 'external-provider',
});

// --------------------------------------------------
// Organizational scopes
// --------------------------------------------------

export const ROLE_SCOPES = Object.freeze({
  COMPANY: 'company',

  WAREHOUSE: 'warehouse',

  AREA: 'area',

  ASSIGNED: 'assigned',

  EXTERNAL: 'external',
});

// --------------------------------------------------
// Role definitions
// --------------------------------------------------

export const ROLE_DEFINITIONS = Object.freeze({

  [ROLES.OWNER]: Object.freeze({
    id: ROLES.OWNER,

    label: 'Dueño',

    description:
      'Responsable de la administración global de la empresa.',

    scope: ROLE_SCOPES.COMPANY,

    internal: true,

    administrates: Object.freeze([
      ROLES.WAREHOUSE_MANAGER,
      ROLES.AREA_MANAGER,
      ROLES.OPERATOR,
      ROLES.EXTERNAL_PROVIDER,
    ]),
  }),

  [ROLES.WAREHOUSE_MANAGER]: Object.freeze({
    id: ROLES.WAREHOUSE_MANAGER,

    label: 'Encargado de bodega',

    description:
      'Responsable de la gestión de una bodega y sus colaboradores.',

    scope: ROLE_SCOPES.WAREHOUSE,

    internal: true,

    administrates: Object.freeze([
      ROLES.AREA_MANAGER,
      ROLES.OPERATOR,
    ]),
  }),

  [ROLES.AREA_MANAGER]: Object.freeze({
    id: ROLES.AREA_MANAGER,

    label: 'Encargado de área',

    description:
      'Responsable de la supervisión de las áreas asignadas.',

    scope: ROLE_SCOPES.AREA,

    internal: true,

    administrates: Object.freeze([]),
  }),

  [ROLES.OPERATOR]: Object.freeze({
    id: ROLES.OPERATOR,

    label: 'Operativo',

    description:
      'Colaborador responsable de las funciones operativas asignadas.',

    scope: ROLE_SCOPES.ASSIGNED,

    internal: true,

    administrates: Object.freeze([]),
  }),

  [ROLES.EXTERNAL_PROVIDER]: Object.freeze({
    id: ROLES.EXTERNAL_PROVIDER,

    label: 'Proveedor externo',

    description:
      'Usuario externo con acceso limitado a los servicios autorizados.',

    scope: ROLE_SCOPES.EXTERNAL,

    internal: false,

    administrates: Object.freeze([]),
  }),

});

// --------------------------------------------------
// Role collections
// --------------------------------------------------

export const ROLE_IDS = Object.freeze(
  Object.values(ROLES)
);

export const INTERNAL_ROLES = Object.freeze(
  ROLE_IDS.filter((role) => {
    return ROLE_DEFINITIONS[role].internal;
  })
);

export const EXTERNAL_ROLES = Object.freeze(
  ROLE_IDS.filter((role) => {
    return !ROLE_DEFINITIONS[role].internal;
  })
);

// --------------------------------------------------
// Role validation
// --------------------------------------------------

export function isValidRole(role) {
  return (
    typeof role === 'string' &&
    Object.hasOwn(ROLE_DEFINITIONS, role)
  );
}

// --------------------------------------------------
// Role definition
// --------------------------------------------------

export function getRoleDefinition(role) {
  if (!isValidRole(role)) {
    return null;
  }

  return ROLE_DEFINITIONS[role];
}

// --------------------------------------------------
// Role label
// --------------------------------------------------

export function getRoleLabel(role) {
  return (
    getRoleDefinition(role)?.label ??
    'Rol no definido'
  );
}

// --------------------------------------------------
// Role description
// --------------------------------------------------

export function getRoleDescription(role) {
  return (
    getRoleDefinition(role)?.description ??
    ''
  );
}

// --------------------------------------------------
// Role scope
// --------------------------------------------------

export function getRoleScope(role) {
  return (
    getRoleDefinition(role)?.scope ??
    null
  );
}

// --------------------------------------------------
// Internal role validation
// --------------------------------------------------

export function isInternalRole(role) {
  return (
    getRoleDefinition(role)?.internal === true
  );
}

// --------------------------------------------------
// External role validation
// --------------------------------------------------

export function isExternalRole(role) {
  return (
    getRoleDefinition(role)?.internal === false
  );
}

// --------------------------------------------------
// Administrative role compatibility
// --------------------------------------------------

export function getAdministrableRoles(role) {
  return (
    getRoleDefinition(role)?.administrates ??
    Object.freeze([])
  );
}

export function canAdministerRole(
  actorRole,
  targetRole
) {
  if (
    !isValidRole(actorRole) ||
    !isValidRole(targetRole)
  ) {
    return false;
  }

  return getAdministrableRoles(
    actorRole
  ).includes(targetRole);
}

// --------------------------------------------------
// Role options
// --------------------------------------------------

export function getRoleOptions(
  roles = ROLE_IDS
) {
  if (!Array.isArray(roles)) {
    return [];
  }

  return roles
    .filter(isValidRole)
    .map((role) => ({
      value: role,

      label: getRoleLabel(role),
    }));
}

// --------------------------------------------------
// Administrable role options
// --------------------------------------------------

export function getAdministrableRoleOptions(
  actorRole
) {
  return getRoleOptions(
    getAdministrableRoles(actorRole)
  );
}
