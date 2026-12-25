
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Configuration — Permissions
 */

import {
  ROLES,
  ROLE_IDS,
  isValidRole,
} from './roles-config.js';

// --------------------------------------------------
// Permission identifiers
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

  AREAS_MANAGE: 'areas.manage',
  FOOD_MANAGE: 'food-service.manage',
  FOOD_DELEGATE: 'food-service.delegate-orders',

  SECURITY_RESET_PASSWORD:
    'security.reset-password',

});

// --------------------------------------------------
// Permission groups
// --------------------------------------------------

export const PERMISSION_GROUPS = Object.freeze({

  COLLABORATORS: 'collaborators',

  SECURITY: 'security',
  FOOD: 'food-service',

});

// --------------------------------------------------
// Group definitions
// --------------------------------------------------

export const PERMISSION_GROUP_DEFINITIONS =
  Object.freeze([

    Object.freeze({
      id: PERMISSION_GROUPS.COLLABORATORS,

      label: 'Gestión de colaboradores',
    }),

    Object.freeze({ id: PERMISSION_GROUPS.FOOD, label: 'Alimentación' }),
    Object.freeze({
      id: PERMISSION_GROUPS.SECURITY,

      label: 'Seguridad',
    }),

  ]);

// --------------------------------------------------
// Permission definition helper
// --------------------------------------------------

function definePermission(definition) {

  return Object.freeze({
    ...definition,

    eligibleRoles: Object.freeze([
      ...definition.eligibleRoles,
    ]),
  });
}

// --------------------------------------------------
// Administrative roles
// --------------------------------------------------

const ADMINISTRATIVE_ROLES = Object.freeze([

  ROLES.OWNER,

  ROLES.WAREHOUSE_MANAGER,

]);

// --------------------------------------------------
// Permission definitions
// --------------------------------------------------

export const PERMISSION_DEFINITIONS =
  Object.freeze({

    [PERMISSIONS.COLLABORATORS_CREATE]:
      definePermission({

        id: PERMISSIONS.COLLABORATORS_CREATE,

        group: PERMISSION_GROUPS.COLLABORATORS,

        label: 'Crear colaboradores',

        description:
          'Permite registrar nuevas cuentas empresariales dentro del alcance autorizado.',

        eligibleRoles: ADMINISTRATIVE_ROLES,

      }),

    [PERMISSIONS.COLLABORATORS_READ]:
      definePermission({

        id: PERMISSIONS.COLLABORATORS_READ,

        group: PERMISSION_GROUPS.COLLABORATORS,

        label: 'Consultar colaboradores',

        description:
          'Permite consultar información de colaboradores autorizados.',

        eligibleRoles: ADMINISTRATIVE_ROLES,

      }),

    [PERMISSIONS.COLLABORATORS_UPDATE]:
      definePermission({

        id: PERMISSIONS.COLLABORATORS_UPDATE,

        group: PERMISSION_GROUPS.COLLABORATORS,

        label: 'Editar colaboradores',

        description:
          'Permite actualizar información empresarial de colaboradores autorizados.',

        eligibleRoles: ADMINISTRATIVE_ROLES,

      }),

    [PERMISSIONS.COLLABORATORS_ACTIVATE]:
      definePermission({

        id: PERMISSIONS.COLLABORATORS_ACTIVATE,

        group: PERMISSION_GROUPS.COLLABORATORS,

        label: 'Activar colaboradores',

        description:
          'Permite habilitar nuevamente cuentas empresariales desactivadas.',

        eligibleRoles: ADMINISTRATIVE_ROLES,

      }),

    [PERMISSIONS.COLLABORATORS_DEACTIVATE]:
      definePermission({

        id: PERMISSIONS.COLLABORATORS_DEACTIVATE,

        group: PERMISSION_GROUPS.COLLABORATORS,

        label: 'Desactivar colaboradores',

        description:
          'Permite suspender el acceso de colaboradores sin eliminar su historial empresarial.',

        eligibleRoles: ADMINISTRATIVE_ROLES,

      }),

    [PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS]:
      definePermission({

        id: PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS,

        group: PERMISSION_GROUPS.COLLABORATORS,

        label: 'Asignar permisos',

        description:
          'Permite administrar permisos compatibles con el rol y las restricciones del colaborador.',

        eligibleRoles: ADMINISTRATIVE_ROLES,

      }),

    [PERMISSIONS.FOOD_MANAGE]: definePermission({id:PERMISSIONS.FOOD_MANAGE,group:PERMISSION_GROUPS.FOOD,label:'Gestionar alimentación',description:'Configurar y supervisar almuerzos de la bodega.',eligibleRoles:ADMINISTRATIVE_ROLES}),
    [PERMISSIONS.FOOD_DELEGATE]: definePermission({id:PERMISSIONS.FOOD_DELEGATE,group:PERMISSION_GROUPS.FOOD,label:'Delegar pedidos',description:'Registrar pedidos en nombre de colaboradores de la bodega.',eligibleRoles:ADMINISTRATIVE_ROLES}),
    [PERMISSIONS.AREAS_MANAGE]: definePermission({
      id: PERMISSIONS.AREAS_MANAGE,
      group: PERMISSION_GROUPS.COLLABORATORS,
      label: 'Gestionar áreas',
      description: 'Permite administrar áreas dentro del alcance organizacional autorizado.',
      eligibleRoles: ADMINISTRATIVE_ROLES,
    }),

    [PERMISSIONS.SECURITY_RESET_PASSWORD]:
      definePermission({

        id: PERMISSIONS.SECURITY_RESET_PASSWORD,

        group: PERMISSION_GROUPS.SECURITY,

        label: 'Restablecer contraseñas',

        description:
          'Permite recuperar administrativamente el acceso de colaboradores autorizados mediante contraseñas temporales.',

        eligibleRoles: ADMINISTRATIVE_ROLES,

      }),

  });

// --------------------------------------------------
// Permission identifiers
// --------------------------------------------------

export const PERMISSION_IDS = Object.freeze(
  Object.values(PERMISSIONS)
);

const EMPTY_PERMISSIONS = Object.freeze([]);

// --------------------------------------------------
// Default role permissions
// --------------------------------------------------

export const DEFAULT_ROLE_PERMISSIONS =
  Object.freeze({

    [ROLES.OWNER]: Object.freeze([

      PERMISSIONS.COLLABORATORS_CREATE,

      PERMISSIONS.COLLABORATORS_READ,

      PERMISSIONS.COLLABORATORS_UPDATE,

      PERMISSIONS.COLLABORATORS_ACTIVATE,

      PERMISSIONS.COLLABORATORS_DEACTIVATE,

      PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS,

      PERMISSIONS.AREAS_MANAGE,
      PERMISSIONS.FOOD_MANAGE,
      PERMISSIONS.FOOD_DELEGATE,

      PERMISSIONS.SECURITY_RESET_PASSWORD,

    ]),

    [ROLES.WAREHOUSE_MANAGER]: Object.freeze([

      PERMISSIONS.COLLABORATORS_CREATE,

      PERMISSIONS.COLLABORATORS_READ,

      PERMISSIONS.COLLABORATORS_UPDATE,

      PERMISSIONS.COLLABORATORS_ACTIVATE,

      PERMISSIONS.COLLABORATORS_DEACTIVATE,

      PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS,

      PERMISSIONS.SECURITY_RESET_PASSWORD,

    ]),

    [ROLES.AREA_MANAGER]:
      EMPTY_PERMISSIONS,

    [ROLES.OPERATOR]:
      EMPTY_PERMISSIONS,

    [ROLES.EXTERNAL_PROVIDER]:
      EMPTY_PERMISSIONS,

  });

// --------------------------------------------------
// Permission validation
// --------------------------------------------------

export function isValidPermission(permission) {

  return (
    typeof permission === 'string' &&

    Object.hasOwn(
      PERMISSION_DEFINITIONS,
      permission
    )
  );
}

// --------------------------------------------------
// Permission definition
// --------------------------------------------------

export function getPermissionDefinition(permission) {

  if (!isValidPermission(permission)) {

    return null;
  }

  return PERMISSION_DEFINITIONS[permission];
}

// --------------------------------------------------
// Permission label
// --------------------------------------------------

export function getPermissionLabel(permission) {

  return (
    getPermissionDefinition(permission)?.label ??

    'Permiso no definido'
  );
}

// --------------------------------------------------
// Permission description
// --------------------------------------------------

export function getPermissionDescription(permission) {

  return (
    getPermissionDefinition(permission)?.description ??

    ''
  );
}

// --------------------------------------------------
// Role eligibility
//
// This function only checks structural compatibility.
// It does not authorize a real operation.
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

  const definition =
    getPermissionDefinition(permission);

  return definition.eligibleRoles.includes(role);
}

// --------------------------------------------------
// Default permissions
// --------------------------------------------------

export function getDefaultRolePermissions(role) {

  if (!isValidRole(role)) {

    return EMPTY_PERMISSIONS;
  }

  return (
    DEFAULT_ROLE_PERMISSIONS[role] ??

    EMPTY_PERMISSIONS
  );
}

// --------------------------------------------------
// Default permission validation
// --------------------------------------------------

export function roleHasDefaultPermission(
  role,
  permission
) {

  if (
    !isPermissionAllowedForRole(
      role,
      permission
    )
  ) {

    return false;
  }

  return getDefaultRolePermissions(role)
    .includes(permission);
}

// --------------------------------------------------
// Eligible permissions
// --------------------------------------------------

export function getEligibleRolePermissions(role) {

  if (!isValidRole(role)) {

    return EMPTY_PERMISSIONS;
  }

  return Object.freeze(

    PERMISSION_IDS.filter((permission) =>

      isPermissionAllowedForRole(
        role,
        permission
      )

    )

  );
}

// --------------------------------------------------
// Permission options
// --------------------------------------------------

export function getPermissionOptions(
  permissions = PERMISSION_IDS
) {

  if (!Array.isArray(permissions)) {

    return Object.freeze([]);
  }

  const uniquePermissions = [
    ...new Set(permissions),
  ];

  return Object.freeze(

    uniquePermissions

      .filter(isValidPermission)

      .map((permission) => {

        const definition =
          getPermissionDefinition(permission);

        return Object.freeze({

          value: definition.id,

          label: definition.label,

          description: definition.description,

          group: definition.group,

        });
      })

  );
}

// --------------------------------------------------
// Grouped permissions
// --------------------------------------------------

export function getPermissionGroups(
  permissions = PERMISSION_IDS
) {

  const options =
    getPermissionOptions(permissions);

  return Object.freeze(

    PERMISSION_GROUP_DEFINITIONS

      .map((group) => {

        const items = options.filter(

          (permission) =>
            permission.group === group.id

        );

        return Object.freeze({

          ...group,

          items: Object.freeze(items),

        });

      })

      .filter(

        (group) => group.items.length > 0

      )

  );
}

// --------------------------------------------------
// Eligible permission groups by role
// --------------------------------------------------

export function getRolePermissionGroups(role) {

  return getPermissionGroups(
    getEligibleRolePermissions(role)
  );
}

// --------------------------------------------------
// Configuration validation
// --------------------------------------------------

export function validatePermissionsConfiguration() {

  for (const permission of PERMISSION_IDS) {

    const definition =
      getPermissionDefinition(permission);

    if (
      !definition ||

      definition.id !== permission ||

      !Object.values(PERMISSION_GROUPS)
        .includes(definition.group) ||

      !definition.eligibleRoles.every(isValidRole)
    ) {

      throw new Error(
        `permissions/invalid-definition: ${permission}`
      );
    }
  }

  for (const role of ROLE_IDS) {

    if (
      !Object.hasOwn(
        DEFAULT_ROLE_PERMISSIONS,
        role
      )
    ) {

      throw new Error(
        `permissions/missing-role: ${role}`
      );
    }

    const permissions =
      getDefaultRolePermissions(role);

    if (
      new Set(permissions).size !== permissions.length
    ) {

      throw new Error(
        `permissions/duplicate-permissions: ${role}`
      );
    }

    for (const permission of permissions) {

      if (
        !isPermissionAllowedForRole(
          role,
          permission
        )
      ) {

        throw new Error(
          `permissions/invalid-role-permission: ${role}:${permission}`
        );
      }
    }
  }

  return true;
}

// --------------------------------------------------
// Validate static configuration
// --------------------------------------------------

validatePermissionsConfiguration();
