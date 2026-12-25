let foodAccess = false;
export function setFoodNavigationAccess(value) { foodAccess = value === true; }

/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Configuration — Navigation
 */

import {
  ROLES,
  ROLE_IDS,
  isValidRole,
} from './roles-config.js';

import {
  PERMISSIONS,
} from './permissions-config.js';

import {
  authorizationService,
} from '../services/authorization-service.js';

// --------------------------------------------------
// Navigation types
// --------------------------------------------------

export const NAVIGATION_TYPES = Object.freeze({
  LINK: 'link',
  ACTION: 'action',
});

export const NAVIGATION_ACTIONS = Object.freeze({
  SIGN_OUT: 'sign-out',
});

export const NAVIGATION_IDS = Object.freeze({
  HOME: 'home',
  WAREHOUSES: 'warehouses',
  AREAS: 'areas',
  NEW_COLLABORATOR: 'new-collaborator',
  COLLABORATORS: 'collaborators',
  RESET_PASSWORD: 'reset-password',
  FOOD: 'food',
  SETTINGS: 'settings',
  SIGN_OUT: 'sign-out',
});

export const NAVIGATION_GROUPS = Object.freeze({
  GENERAL: 'general',
  ORGANIZATION: 'organization',
  OPERATIONS: 'operations',
  ADMINISTRATION: 'administration',
  ACCOUNT: 'account',
});

// --------------------------------------------------
// Group definitions
// --------------------------------------------------

const GROUP_DEFINITIONS = Object.freeze([

  Object.freeze({
    id: NAVIGATION_GROUPS.GENERAL,
    label: 'General',
  }),

  Object.freeze({
    id: NAVIGATION_GROUPS.ORGANIZATION,
    label: 'Organización',
  }),

  Object.freeze({
    id: NAVIGATION_GROUPS.OPERATIONS,
    label: 'Operaciones',
  }),

  Object.freeze({
    id: NAVIGATION_GROUPS.ADMINISTRATION,
    label: 'Administración',
  }),

  Object.freeze({
    id: NAVIGATION_GROUPS.ACCOUNT,
    label: 'Cuenta',
  }),

]);

// --------------------------------------------------
// Navigation definition helper
// --------------------------------------------------

function defineNavigationItem(item) {
  return Object.freeze({
    ...item,

    roles: Object.freeze([
      ...item.roles,
    ]),
  });
}

// --------------------------------------------------
// Navigation catalog
// --------------------------------------------------

export const NAVIGATION_ITEMS = Object.freeze([

  defineNavigationItem({
    id: NAVIGATION_IDS.HOME,
    group: NAVIGATION_GROUPS.GENERAL,
    label: 'Inicio',
    icon: 'dashboard',
    type: NAVIGATION_TYPES.LINK,
    path: '/home',
    enabled: true,
    roles: ROLE_IDS,
  }),

  defineNavigationItem({
    id: NAVIGATION_IDS.WAREHOUSES,
    group: NAVIGATION_GROUPS.ORGANIZATION,
    label: 'Bodegas',
    icon: 'warehouse',
    type: NAVIGATION_TYPES.LINK,
    path: '/warehouses',
    enabled: true,
    roles: [ROLES.OWNER],
  }),

  defineNavigationItem({
    id: NAVIGATION_IDS.AREAS,
    group: NAVIGATION_GROUPS.ORGANIZATION,
    label: 'Áreas',
    icon: 'layers',
    type: NAVIGATION_TYPES.LINK,
    path: '/areas',
    enabled: true,
    permission: PERMISSIONS.AREAS_MANAGE,
    roles: [ROLES.OWNER, ROLES.WAREHOUSE_MANAGER],
  }),

  defineNavigationItem({
    id: NAVIGATION_IDS.FOOD,
    group: NAVIGATION_GROUPS.OPERATIONS,
    label: 'Alimentación',
    icon: 'utensils',
    type: NAVIGATION_TYPES.LINK,
    path: '/food',
    enabled: true,
    roles: ROLE_IDS,
  }),

  // ------------------------------------------------
  // Administration
  // ------------------------------------------------

  defineNavigationItem({
    id: NAVIGATION_IDS.NEW_COLLABORATOR,
    group: NAVIGATION_GROUPS.ADMINISTRATION,
    label: 'Nuevo colaborador',
    icon: 'users',
    type: NAVIGATION_TYPES.LINK,
    path: '/collaborators/new',
    enabled: true,
    permission: PERMISSIONS.COLLABORATORS_CREATE,
    roles: [
      ROLES.OWNER,
      ROLES.WAREHOUSE_MANAGER,
    ],
  }),

  defineNavigationItem({
    id: NAVIGATION_IDS.COLLABORATORS,
    group: NAVIGATION_GROUPS.ADMINISTRATION,
    label: 'Colaboradores',
    icon: 'users',
    type: NAVIGATION_TYPES.LINK,
    path: '/collaborators',
    enabled: true,
    permission: PERMISSIONS.COLLABORATORS_READ,
    roles: [
      ROLES.OWNER,
      ROLES.WAREHOUSE_MANAGER,
    ],
  }),

  defineNavigationItem({
    id: NAVIGATION_IDS.RESET_PASSWORD,
    group: NAVIGATION_GROUPS.ADMINISTRATION,
    label: 'Restablecer contraseña',
    icon: 'key',
    type: NAVIGATION_TYPES.LINK,
    path: '/security/reset-password',
    enabled: false,
    permission: PERMISSIONS.SECURITY_RESET_PASSWORD,
    roles: [
      ROLES.OWNER,
      ROLES.WAREHOUSE_MANAGER,
    ],
  }),

  // ------------------------------------------------
  // Account
  // ------------------------------------------------

  defineNavigationItem({
    id: NAVIGATION_IDS.SIGN_OUT,
    group: NAVIGATION_GROUPS.ACCOUNT,
    label: 'Cerrar sesión',
    icon: 'logout',
    type: NAVIGATION_TYPES.ACTION,
    action: NAVIGATION_ACTIONS.SIGN_OUT,
    enabled: true,
    roles: ROLE_IDS,
  }),

  defineNavigationItem({
    id: NAVIGATION_IDS.SETTINGS,
    group: NAVIGATION_GROUPS.ACCOUNT,
    label: 'Configuración',
    icon: 'settings',
    type: NAVIGATION_TYPES.LINK,
    path: '/settings',
    enabled: true,
    roles: ROLE_IDS,
  }),

]);

// --------------------------------------------------
// Navigation lookup
// --------------------------------------------------

export function getNavigationItem(id) {
  return NAVIGATION_ITEMS.find(
    (item) => item.id === id
  ) ?? null;
}

// --------------------------------------------------
// Navigation authorization
// --------------------------------------------------

export function isNavigationItemVisible(
  item,
  role
) {
  if (
    !isValidRole(role) ||

    !item ||

    item.enabled !== true ||

    !Array.isArray(item.roles)
  ) {
    return false;
  }

  if (item.id === NAVIGATION_IDS.FOOD && role !== ROLES.OWNER && !foodAccess) return false;

  if (!item.roles.includes(role)) {
    return false;
  }

  if (item.permission !== undefined) {
    const profile =
      authorizationService.getCurrentProfile();

    return (
      profile?.role === role &&

      authorizationService.hasPermission(
        item.permission
      )
    );
  }

  return true;
}

// --------------------------------------------------
// Available navigation items
// --------------------------------------------------

export function getNavigationItems(role) {
  if (!isValidRole(role)) {
    return Object.freeze([]);
  }

  return Object.freeze(
    NAVIGATION_ITEMS.filter(
      (item) =>
        isNavigationItemVisible(
          item,
          role
        )
    )
  );
}

// --------------------------------------------------
// Navigation groups
// --------------------------------------------------

export function getNavigationGroups(role) {
  const items =
    getNavigationItems(role);

  return Object.freeze(
    GROUP_DEFINITIONS

      .map((group) =>
        Object.freeze({
          ...group,

          items: Object.freeze(
            items.filter(
              (item) =>
                item.group === group.id
            )
          ),
        })
      )

      .filter(
        (group) =>
          group.items.length > 0
      )
  );
}

// --------------------------------------------------
// Active navigation
// --------------------------------------------------

function normalizePath(path) {
  if (
    typeof path !== 'string' ||

    !path.startsWith('/')
  ) {
    return null;
  }

  return path
    .split(/[?#]/)[0]
    .replace(/\/+$/, '') || '/';
}

export function isNavigationItemActive(
  item,
  currentPath
) {
  if (
    !item ||

    item.type !== NAVIGATION_TYPES.LINK
  ) {
    return false;
  }

  const itemPath =
    normalizePath(item.path);

  const routePath =
    normalizePath(currentPath);

  if (!itemPath || !routePath) {
    return false;
  }

  // Personal password management.

  if (
    item.id === NAVIGATION_IDS.SETTINGS &&

    routePath === '/change-password'
  ) {
    return true;
  }

  if (itemPath === routePath) {
    return true;
  }

  if (itemPath === '/') {
    return false;
  }

  return routePath.startsWith(
    `${itemPath}/`
  );
}

// --------------------------------------------------
// Resolve active navigation item
// --------------------------------------------------

export function getActiveNavigationItem(
  role,
  currentPath
) {
  const matches =
    getNavigationItems(role)

      .filter(
        (item) =>
          isNavigationItemActive(
            item,
            currentPath
          )
      )

      .sort(
        (first, second) =>
          second.path.length -
          first.path.length
      );

  return matches[0] ?? null;
}
