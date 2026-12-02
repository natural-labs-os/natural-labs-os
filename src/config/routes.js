
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Application Routes
 */

// --------------------------------------------------
// Authentication modules
// --------------------------------------------------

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
  renderPhoneVerificationPage,
  mountPhoneVerificationPage,
} from '../modules/auth/phone-verification-page.js';

// --------------------------------------------------
// Services
// --------------------------------------------------

import { authService } from '../services/auth-service.js';

// --------------------------------------------------
// Home page
// --------------------------------------------------

function renderHomePage() {
  const page = document.createElement('section');

  page.className = 'home-page';

  page.innerHTML = `
    <h1>Natural Labs OS</h1>

    <p>Bienvenido al sistema.</p>

    <div class="session-information">
      <p>
        <strong>UID:</strong>
        <span id="session-uid"></span>
      </p>

      <p>
        <strong>Usuario:</strong>
        <span id="session-email"></span>
      </p>
    </div>

    <p>
      La gestión de roles y permisos se implementará
      en la siguiente etapa.
    </p>

    <div class="home-actions">

      <a
        class="button button--primary"
        href="/change-password"
        data-link
      >
        Cambiar contraseña
      </a>

      <a
        class="button button--secondary"
        href="/verify-phone"
        data-link
      >
        Verificar teléfono
      </a>

    </div>
  `;

  const user = authService.getCurrentUser();

  page.querySelector('#session-uid').textContent =
    user?.uid ?? 'No disponible';

  page.querySelector('#session-email').textContent =
    user?.email ?? 'No disponible';

  return page;
}

// --------------------------------------------------
// Demo page
// --------------------------------------------------

function renderDemoPage(context) {
  const page = document.createElement('section');

  page.className = 'demo-page';

  page.innerHTML = `
    <h1>Página de demostración</h1>

    <p id="demo-information"></p>

    <a href="/home" data-link>
      Volver al inicio
    </a>
  `;

  const information =
    page.querySelector('#demo-information');

  const id = context?.params?.id;

  information.textContent = id
    ? `Identificador: ${id}`
    : 'Ruta de demostración del sistema.';

  return page;
}

// --------------------------------------------------
// Not found page
// --------------------------------------------------

function renderNotFoundPage() {
  const page = document.createElement('section');

  page.className = 'not-found-page';

  page.innerHTML = `
    <h1>404</h1>

    <h2>Página no encontrada</h2>

    <p>
      La página solicitada no existe
      o no está disponible.
    </p>

    <a
      class="button button--primary"
      href="/home"
      data-link
    >
      Volver al inicio
    </a>
  `;

  return page;
}

// --------------------------------------------------
// Application routes
// --------------------------------------------------

export const routes = [

  // Login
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

  // Password recovery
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

  // Home
  {
    name: 'home',

    path: '/home',

    title: 'Inicio',

    meta: {
      requiresAuth: true,
    },

    render: renderHomePage,
  },

  // Change password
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

  // Phone verification
  {
    name: 'phone-verification',

    path: '/verify-phone',

    title: 'Verificar teléfono',

    meta: {
      requiresAuth: true,
    },

    render: renderPhoneVerificationPage,

    mount: mountPhoneVerificationPage,
  },

  // Demo
  {
    name: 'demo',

    path: '/demo',

    title: 'Demostración',

    meta: {
      requiresAuth: true,
    },

    render: renderDemoPage,
  },

  // Demo with dynamic parameters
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
// Fallback route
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
