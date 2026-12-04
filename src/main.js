
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Application Entry Point
 */

// --------------------------------------------------
// Visual dependencies
// --------------------------------------------------

import '@fontsource-variable/manrope';
import './styles/main.scss';

import '@fortawesome/fontawesome-svg-core/styles.css';

import {
  config,
  icon,
} from '@fortawesome/fontawesome-svg-core';

import {
  faRightFromBracket,
} from '@fortawesome/free-solid-svg-icons';

// --------------------------------------------------
// Core
// --------------------------------------------------

import {
  themeManager,
} from './core/theme-manager.js';

import {
  router,
} from './core/router.js';

import {
  authGuard,
} from './core/auth-guard.js';

// --------------------------------------------------
// Layouts
// --------------------------------------------------

import {
  AUTH_LAYOUT_MODES,
  renderAuthLayout,
  setAuthLayoutMode,
} from './layouts/auth-layout.js';

// --------------------------------------------------
// Configuration
// --------------------------------------------------

import {
  routes,
  fallbackRoute,
} from './config/routes.js';

import {
  getAuthErrorMessage,
} from './config/auth-config.js';

// --------------------------------------------------
// Services
// --------------------------------------------------

import {
  firebaseService,
} from './services/firebase-service.js';

import {
  authService,
} from './services/auth-service.js';

// --------------------------------------------------
// Application state
// --------------------------------------------------

config.autoAddCss = false;

const app = document.querySelector('#app');

let layout = null;

let unsubscribeAuth = null;
let unregisterAuthGuard = null;

let removeSessionListeners = null;
let removeRouteListener = null;

let previousUid = null;
let disposed = false;

// --------------------------------------------------
// Application bootstrap
// --------------------------------------------------

async function bootstrap() {
  try {
    themeManager.init();

    renderInitialization();

    firebaseService.init();

    await authService.init();

    if (disposed) {
      return;
    }

    renderApplication();

    unregisterAuthGuard =
      router.beforeEach(authGuard);

    previousUid =
      authService.getCurrentUser()?.uid || null;

    registerRouteListener();

    const initialNavigation = router.init({
      outlet: layout.querySelector('#router-outlet'),
      routes,
      fallback: fallbackRoute,
    });

    registerSessionControls();

    await initialNavigation;

    if (disposed) {
      return;
    }

    console.info(
      '[Natural Labs OS] Application initialized.'
    );

  } catch (error) {
    if (disposed) {
      return;
    }

    console.error(
      '[Natural Labs OS] Initialization error:',
      error
    );

    cleanup();

    renderInitializationError();
  }
}

// --------------------------------------------------
// Initialization screen
// --------------------------------------------------

function renderInitialization() {
  app.innerHTML = `
    <main class="app-initialization">

      <div
        class="app-initialization__content"
        role="status"
        aria-live="polite"
      >

        <h1>Natural Labs OS</h1>

        <p class="app-initialization__message">
          Inicializando aplicación...
        </p>

      </div>

    </main>
  `;
}

// --------------------------------------------------
// Application rendering
// --------------------------------------------------

function renderApplication() {
  layout = renderAuthLayout();

  app.replaceChildren(layout);

  renderSessionControls();

  updateLayoutMode();
}

// --------------------------------------------------
// Temporary private controls
// --------------------------------------------------

function renderSessionControls() {
  const container = layout.querySelector(
    '.auth-layout__container'
  );

  const outlet = layout.querySelector(
    '#router-outlet'
  );

  const navigation = document.createElement('nav');

  navigation.id = 'session-controls';

  navigation.className =
    'app-session__navigation';

  navigation.hidden = true;

  navigation.setAttribute(
    'aria-label',
    'Navegación de prueba'
  );

  navigation.innerHTML = `
    <a
      href="/home"
      class="btn btn--secondary"
      data-link
    >
      Inicio
    </a>

    <a
      href="/demo"
      class="btn btn--secondary"
      data-link
    >
      Ruta privada
    </a>

    <a
      href="/demo/123"
      class="btn btn--secondary"
      data-link
    >
      Ruta dinámica
    </a>
  `;

  container.insertBefore(
    navigation,
    outlet
  );

  const logoutPanel =
    document.createElement('section');

  logoutPanel.id = 'logout-panel';

  logoutPanel.className =
    'app-session__logout';

  logoutPanel.hidden = true;

  logoutPanel.innerHTML = `
    <button
      id="logout-button"
      class="btn btn--outline btn--block"
      type="button"
    >

      <span
        class="btn__icon"
        aria-hidden="true"
      >
        ${icon(faRightFromBracket).html.join('')}
      </span>

      Cerrar sesión

    </button>

    <p
      id="session-error"
      class="form-field__error"
      role="alert"
      hidden
    ></p>
  `;

  outlet.after(logoutPanel);
}

// --------------------------------------------------
// Layout synchronization
// --------------------------------------------------

function updateLayoutMode() {
  if (!layout) {
    return;
  }

  const authenticated =
    Boolean(authService.getCurrentUser());

  setAuthLayoutMode(
    layout,

    authenticated
      ? AUTH_LAYOUT_MODES.APPLICATION
      : AUTH_LAYOUT_MODES.AUTHENTICATION
  );

  const navigation =
    layout.querySelector('#session-controls');

  const logoutPanel =
    layout.querySelector('#logout-panel');

  if (navigation) {
    navigation.hidden = !authenticated;
  }

  if (logoutPanel) {
    logoutPanel.hidden = !authenticated;
  }
}

// --------------------------------------------------
// Route synchronization
// --------------------------------------------------

function registerRouteListener() {
  function handleRouteChange() {
    if (!disposed) {
      updateLayoutMode();
    }
  }

  window.addEventListener(
    'nlos:route-change',
    handleRouteChange
  );

  removeRouteListener = () => {
    window.removeEventListener(
      'nlos:route-change',
      handleRouteChange
    );
  };
}

// --------------------------------------------------
// Session synchronization
// --------------------------------------------------

function registerSessionControls() {
  const logoutButton = layout.querySelector(
    '#logout-button'
  );

  const errorElement = layout.querySelector(
    '#session-error'
  );

  function clearError() {
    errorElement.textContent = '';
    errorElement.hidden = true;
  }

  function showError(message) {
    errorElement.textContent = message;
    errorElement.hidden = false;
  }

  function updateSession(snapshot) {
    if (disposed) {
      return;
    }

    const authenticated =
      snapshot.authenticated;

    const currentUid =
      snapshot.user?.uid || null;

    const identityChanged =
      previousUid !== currentUid;

    previousUid = currentUid;

    logoutButton.disabled = snapshot.busy;

    updateLayoutMode();

    if (identityChanged) {
      clearError();

      void router.replace(
        authenticated ? '/home' : '/'
      );
    }
  }

  async function handleLogout() {
    if (disposed) {
      return;
    }

    clearError();

    try {
      await authService.signOut();

    } catch (error) {
      if (!disposed) {
        showError(
          getAuthErrorMessage(error)
        );
      }
    }
  }

  logoutButton.addEventListener(
    'click',
    handleLogout
  );

  removeSessionListeners = () => {
    logoutButton.removeEventListener(
      'click',
      handleLogout
    );
  };

  unsubscribeAuth =
    authService.subscribe(updateSession);
}

// --------------------------------------------------
// Initialization error
// --------------------------------------------------

function renderInitializationError() {
  app.innerHTML = `
    <main class="app-initialization">

      <div class="app-initialization__content">

        <h1 class="app-initialization__error">
          Error de inicialización
        </h1>

        <p class="app-initialization__message">
          No se pudo iniciar Natural Labs OS.
        </p>

        <button
          id="retry-initialization"
          class="btn btn--primary"
          type="button"
        >
          Reintentar
        </button>

      </div>

    </main>
  `;

  app.querySelector('#retry-initialization')
    .addEventListener('click', () => {
      window.location.reload();
    });
}

// --------------------------------------------------
// Application cleanup
// --------------------------------------------------

function cleanup() {
  unsubscribeAuth?.();
  unregisterAuthGuard?.();

  removeSessionListeners?.();
  removeRouteListener?.();

  unsubscribeAuth = null;
  unregisterAuthGuard = null;

  removeSessionListeners = null;
  removeRouteListener = null;

  router.destroy();
  authService.destroy();
  themeManager.destroy();

  layout = null;
}

// --------------------------------------------------
// Development cleanup
// --------------------------------------------------

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disposed = true;

    cleanup();
  });
}

// --------------------------------------------------
// Start application
// --------------------------------------------------

void bootstrap();
