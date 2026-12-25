import { renderFoodPage, mountFoodPage } from '../modules/food-service/food-service-page.js';

/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Configuration — Routes
 */

import {
  renderLoginPage,
  mountLoginPage,
} from '../modules/auth/login-page.js';

import {
  renderRecoverPasswordPage,
  mountRecoverPasswordPage,
} from '../modules/auth/recover-password-page.js';

import {
  renderChangePasswordPage,
  mountChangePasswordPage,
} from '../modules/auth/change-password-page.js';

import {
  renderRegisterPage,
  mountRegisterPage,
} from '../modules/auth/register-page.js';

import {
  renderSettingsPage,
  mountSettingsPage,
} from '../modules/settings/settings-page.js';

import {
  renderNewCollaboratorPage,
  mountNewCollaboratorPage,
} from '../modules/collaborators/new-collaborator-page.js';

import {
  renderCollaboratorsPage,
  mountCollaboratorsPage,
} from '../modules/collaborators/collaborators-page.js';

import {
  renderWarehousesPage,
  mountWarehousesPage,
} from '../modules/warehouses/warehouses-page.js';

import { renderAreasPage, mountAreasPage } from '../modules/areas/areas-page.js';

import { ROLES } from './roles-config.js';

import {
  sessionService,
} from '../services/session-service.js';

import {
  PERMISSIONS,
} from './permissions-config.js';

// --------------------------------------------------
// Temporary home page
// --------------------------------------------------

function renderHomePage() {
  const page = document.createElement('section');

  page.className =
    'home-page animate-fade-up';

  const heading =
    document.createElement('h1');

  heading.textContent = 'Inicio';

  const message =
    document.createElement('p');

  const profile =
    sessionService.getCurrentProfile();

  message.textContent = profile
    ? `Bienvenido, ${profile.displayName}.`
    : 'Bienvenido a Natural Labs OS.';

  page.append(
    heading,
    message
  );

  return page;
}

// --------------------------------------------------
// Temporary demonstration page
// --------------------------------------------------

function renderDemoPage(context) {
  const page = document.createElement('section');

  page.className = 'demo-page';

  const heading =
    document.createElement('h1');

  heading.textContent =
    'Página de demostración';

  const information =
    document.createElement('p');

  information.textContent =
    context?.params?.id
      ? `Identificador: ${context.params.id}`
      : 'Ruta privada de demostración.';

  const back =
    document.createElement('a');

  back.href = '/home';

  back.dataset.link = '';

  back.className =
    'btn btn--secondary';

  back.textContent =
    'Volver al inicio';

  page.append(
    heading,
    information,
    back
  );

  return page;
}

// --------------------------------------------------
// Not found page
// --------------------------------------------------

function renderNotFoundPage() {
  const page = document.createElement('section');

  page.className = 'not-found-page';

  page.innerHTML = `
    <div class="form">

      <h1>404</h1>

      <h2>Página no encontrada</h2>

      <p>
        La página solicitada no está disponible.
      </p>

      <a
        href="/home"
        class="btn btn--secondary"
        data-link
      >
        Volver al inicio
      </a>

    </div>
  `;

  return page;
}

// --------------------------------------------------
// Routes
// --------------------------------------------------

export const routes = [
  {name: 'food', path: '/food', title: 'Alimentación', meta: {requiresAuth:true}, render:renderFoodPage, mount:mountFoodPage},

  // ------------------------------------------------
  // Public authentication routes
  // ------------------------------------------------

  {
    name: 'login',

    path: '/',

    title: 'Iniciar sesión',

    meta: {
      requiresAuth: false,
      guestOnly: true,
    },

    render: renderLoginPage,

    mount: mountLoginPage,
  },

  {
    name: 'recover-password',

    path: '/recover-password',

    title: 'Recuperar contraseña',

    meta: {
      requiresAuth: false,
      guestOnly: true,
    },

    render: renderRecoverPasswordPage,

    mount: mountRecoverPasswordPage,
  },

  {
    name: 'register',

    path: '/new-collaborator',

    title: 'Completa tu registro',

    meta: {
      requiresAuth: false,
      guestOnly: true,
    },

    render: renderRegisterPage,

    mount: mountRegisterPage,
  },

  // ------------------------------------------------
  // Private enterprise routes
  // ------------------------------------------------

  {
    name: 'home',

    path: '/home',

    title: 'Inicio',

    meta: {
      requiresAuth: true,
    },

    render: renderHomePage,
  },

  {
    name: 'warehouses',

    path: '/warehouses',

    title: 'Bodegas',

    meta: {
      requiresAuth: true,
    },

    guards: [
      () => sessionService.getCurrentProfile()?.role === ROLES.OWNER
        ? true
        : '/home',
    ],

    render: renderWarehousesPage,

    mount: mountWarehousesPage,
  },

  {
    name: 'areas',
    path: '/areas',
    title: 'Áreas',
    meta: { requiresAuth: true, permission: PERMISSIONS.AREAS_MANAGE },
    render: renderAreasPage,
    mount: mountAreasPage,
  },

  {
    name: 'new-collaborator',

    path: '/collaborators/new',

    title: 'Nuevo colaborador',

    meta: {
      requiresAuth: true,

      permission:
        PERMISSIONS.COLLABORATORS_CREATE,
    },

    render: renderNewCollaboratorPage,

    mount: mountNewCollaboratorPage,
  },

  {
    name: 'collaborators',
    path: '/collaborators',
    title: 'Colaboradores',
    meta: {
      requiresAuth: true,
      permission: PERMISSIONS.COLLABORATORS_READ,
    },
    render: renderCollaboratorsPage,
    mount: mountCollaboratorsPage,
  },

  {
    name: 'settings',

    path: '/settings',

    title: 'Configuración',

    meta: {
      requiresAuth: true,
    },

    render: renderSettingsPage,

    mount: mountSettingsPage,
  },

  {
    name: 'change-password',

    path: '/change-password',

    title: 'Cambiar contraseña',

    meta: {
      requiresAuth: true,
    },

    render: renderChangePasswordPage,

    mount: mountChangePasswordPage,
  },

  // ------------------------------------------------
  // Temporary development routes
  // ------------------------------------------------

  {
    name: 'demo',

    path: '/demo',

    title: 'Demostración',

    meta: {
      requiresAuth: true,
    },

    render: renderDemoPage,
  },

  {
    name: 'demo-detail',

    path: '/demo/:id',

    title: 'Detalle de demostración',

    meta: {
      requiresAuth: true,
    },

    render: renderDemoPage,
  },

];

// --------------------------------------------------
// Fallback
// --------------------------------------------------

export const fallbackRoute = {

  name: 'not-found',

  path: '*',

  title: 'Página no encontrada',

  meta: {
    requiresAuth: true,
  },

  render: renderNotFoundPage,
};
