import { createMandatoryPasswordForm } from './modules/auth/mandatory-password-change.js';
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Application Entry Point
 */

// --------------------------------------------------
// External dependencies
// --------------------------------------------------

import '@fontsource-variable/manrope';

import '@fortawesome/fontawesome-svg-core/styles.css';

import {
  config,
  icon,
} from '@fortawesome/fontawesome-svg-core';

import {
  faRightFromBracket,
  faRotateRight,
  faShieldHalved,
} from '@fortawesome/free-solid-svg-icons';

// --------------------------------------------------
// Global application styles
// --------------------------------------------------

import './styles/main.scss';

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

import {
  appShellController,
} from './core/app-shell-controller.js';

// --------------------------------------------------
// Layouts
// --------------------------------------------------

import {
  renderAuthLayout,
} from './layouts/auth-layout.js';

import {
  renderAppLayout,
  getAppLayoutElements,
} from './layouts/app-layout.js';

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

import {
  sessionService,
  SESSION_STATES,
} from './services/session-service.js';

// --------------------------------------------------
// Font Awesome
// --------------------------------------------------

config.autoAddCss = false;

// --------------------------------------------------
// Application state
// --------------------------------------------------

const app = document.querySelector('#app');

let authLayout = null;
let appLayout = null;
let appElements = null;
let activeLayout = null;

let outlet = null;

let authOutletAnchor = null;
let appOutletAnchor = null;

let authOutletClass = '';

let restrictedPanel = null;
let restrictedLogoutPanel = null;
let retryButton = null;
let mandatoryPasswordForm = null;

let unsubscribeSession = null;
let unsubscribeAuth = null;
let unregisterAuthGuard = null;

let removeControlListeners = null;
let removeRouteListener = null;

let routerInitialized = false;
let navigationVersion = 0;

let previousSessionState = null;
let previousUid = null;
let previousProfile = null;
let interruptedRouteUid = null;
let inactiveNotice = null;
let endingInactiveSession = false;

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

    await sessionService.init();

    await sessionService.waitUntilSettled();

    if (disposed) {
      return;
    }

    prepareLayouts();

    appShellController.init({
      layout: appLayout,
    });

    registerSessionControls();
    registerRouteListener();

    unregisterAuthGuard =
      router.beforeEach(authGuard);

    const initialSession =
      sessionService.getSnapshot();

    previousSessionState =
      initialSession.state;

    previousUid =
      initialSession.profile?.uid ?? null;
    previousProfile = initialSession.profile;

    applySessionState(initialSession, {
      pendingNavigation: true,
    });

    const initialVersion = navigationVersion;

    const initialNavigation = router.init({
      outlet,
      routes,
      fallback: fallbackRoute,
    });

    routerInitialized = true;

    registerSessionObserver();

    await initialNavigation;

    if (
      !disposed &&
      initialVersion === navigationVersion
    ) {
      const session =
        sessionService.getSnapshot();

      if (
        (session.authorized ||
          session.state === SESSION_STATES.UNAUTHENTICATED) &&
        !router.getCurrentRoute()
      ) {
        throw new Error(
          'app/initial-navigation-failed'
        );
      }

      synchronizeRoute();

      applySessionState(session);
    }

    console.info(
      '[Natural Labs OS] Application initialized.'
    );

  } catch (error) {
    if (disposed) {
      return;
    }

    console.error(
      '[Natural Labs OS] Initialization failed:',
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
  const container = document.createElement('main');

  container.className = 'app-initialization';

  container.innerHTML = `
    <div class="app-initialization__content">

      <h1>Natural Labs OS</h1>

      <p role="status">
        Inicializando aplicación...
      </p>

    </div>
  `;

  app.replaceChildren(container);
}

// --------------------------------------------------
// Prepare layouts
// --------------------------------------------------

function prepareLayouts() {
  authLayout = renderAuthLayout();

  appLayout = renderAppLayout();

  appElements = getAppLayoutElements(appLayout);

  outlet = authLayout.querySelector(
    '#router-outlet'
  );

  if (!outlet) {
    throw new Error(
      'app/router-outlet-not-found'
    );
  }

  authOutletClass = outlet.className;

  authOutletAnchor = document.createComment(
    'auth-outlet'
  );

  appOutletAnchor = document.createComment(
    'app-outlet'
  );

  outlet.before(authOutletAnchor);

  appElements.outlet.replaceWith(
    appOutletAnchor
  );

  renderRestrictedPanel();
  renderRestrictedLogout();
  inactiveNotice = document.createElement('p');
  inactiveNotice.className = 'form-field__error';
  inactiveNotice.setAttribute('role', 'status');
  inactiveNotice.textContent = 'Tu cuenta ha sido desactivada. Comunícate con tu administrador.';
  authOutletAnchor.before(inactiveNotice);
  setElementHidden(inactiveNotice, true);
}

// --------------------------------------------------
// Shared Router Outlet
// --------------------------------------------------

function mountAuthLayout() {
  if (activeLayout === authLayout) {
    return;
  }

  outlet.className = authOutletClass;

  outlet.removeAttribute('role');
  outlet.removeAttribute('data-app-outlet');

  authOutletAnchor.after(outlet);

  app.replaceChildren(authLayout);

  activeLayout = authLayout;
}

function mountAppLayout() {
  if (activeLayout === appLayout) {
    return;
  }

  outlet.className = 'app-layout__content';

  outlet.setAttribute('role', 'main');
  outlet.setAttribute('data-app-outlet', '');
  outlet.setAttribute('tabindex', '-1');

  appOutletAnchor.after(outlet);

  app.replaceChildren(appLayout);

  activeLayout = appLayout;
}

// --------------------------------------------------
// Element visibility
// --------------------------------------------------

function setElementHidden(element, hidden) {
  if (!element) {
    return;
  }

  element.hidden = Boolean(hidden);
  element.inert = Boolean(hidden);

  if (hidden) {
    element.style.setProperty(
      'display',
      'none',
      'important'
    );

  } else {
    element.style.removeProperty('display');
  }
}

// --------------------------------------------------
// Restricted access panel
// --------------------------------------------------

function renderRestrictedPanel() {
  restrictedPanel =
    document.createElement('section');

  restrictedPanel.className = 'form';

  restrictedPanel.setAttribute(
    'aria-labelledby',
    'restricted-title'
  );

  restrictedPanel.innerHTML = `
    <div class="form-field">

      <span aria-hidden="true">
        ${icon(faShieldHalved).html.join('')}
      </span>

      <h1 id="restricted-title">
        Acceso restringido
      </h1>

      <p
        id="restricted-message"
        role="status"
      ></p>

    </div>

    <button
      id="retry-session-button"
      class="btn btn--secondary btn--block"
      type="button"
    >
      <span class="btn__icon" aria-hidden="true">
        ${icon(faRotateRight).html.join('')}
      </span>

      <span>Reintentar</span>
    </button>
  `;

  mandatoryPasswordForm = createMandatoryPasswordForm();
  restrictedPanel.append(mandatoryPasswordForm.element);
  outlet.after(restrictedPanel);

  retryButton = restrictedPanel.querySelector(
    '#retry-session-button'
  );

  setElementHidden(
    restrictedPanel,
    true
  );
}

// --------------------------------------------------
// Restricted logout
// --------------------------------------------------

function renderRestrictedLogout() {
  restrictedLogoutPanel =
    document.createElement('section');

  restrictedLogoutPanel.className =
    'app-session__logout';

  restrictedLogoutPanel.innerHTML = `
    <button
      class="btn btn--outline btn--block"
      type="button"
      data-session-logout
    >
      <span class="btn__icon" aria-hidden="true">
        ${icon(faRightFromBracket).html.join('')}
      </span>

      <span>Cerrar sesión</span>
    </button>

    <p
      class="form-field__error"
      data-session-error
      role="alert"
      hidden
    ></p>
  `;

  restrictedPanel.after(
    restrictedLogoutPanel
  );

  setElementHidden(
    restrictedLogoutPanel,
    true
  );
}

// --------------------------------------------------
// Session presentation
// --------------------------------------------------

function applySessionState(
  session,
  { pendingNavigation = false } = {}
) {
  if (disposed || !outlet) {
    return;
  }

  const authorized = session.authorized;

  const unauthenticated =
    session.state === SESSION_STATES.UNAUTHENTICATED;

  const restricted =
    !authorized && !unauthenticated;
  const mandatory = session.state === SESSION_STATES.PASSWORD_CHANGE_REQUIRED;
  mandatoryPasswordForm?.setVisible(mandatory);

  // Prevent previous content from being
  // displayed during session transitions.

  setElementHidden(outlet, true);

  setElementHidden(
    appElements.navigation,
    true
  );

  if (authorized) {
    mountAppLayout();

    appShellController.setProfile(
      session.profile
    );

  } else {
    appShellController.clear();

    mountAuthLayout();
  }

  setElementHidden(
    restrictedPanel,
    !restricted
  );

  setElementHidden(
    restrictedLogoutPanel,
    !restricted || !session.authenticated
  );

  setElementHidden(
    retryButton,
    session.loading || mandatory
  );

  retryButton.disabled = session.loading || mandatory;

  if (
    (authorized || unauthenticated) &&
    !pendingNavigation
  ) {
    setElementHidden(
      outlet,
      false
    );
  }

  setElementHidden(
    appElements.navigation,
    !authorized || pendingNavigation
  );

  if (authorized && !pendingNavigation) {
    appShellController.closeMobileSidebar({
      restoreFocus: false,
    });
  }

  updateLogoutButtons();

  if (restricted) {
    updateRestrictedMessage(session);
  }
}

// --------------------------------------------------
// Restricted session messages
// --------------------------------------------------

function updateRestrictedMessage(session) {
  const title = restrictedPanel.querySelector(
    '#restricted-title'
  );

  const message = restrictedPanel.querySelector(
    '#restricted-message'
  );

  switch (session.state) {

    case SESSION_STATES.INITIALIZING:
    case SESSION_STATES.LOADING_PROFILE:

      title.textContent = 'Validando sesión';

      message.textContent =
        'Estamos verificando tu perfil empresarial.';

      break;

    case SESSION_STATES.PASSWORD_CHANGE_REQUIRED:

      title.textContent =
        'Actualización de contraseña requerida';

      message.textContent =
        'Establece una nueva contraseña personal para recuperar tu acceso. Después deberás iniciar sesión nuevamente.';

      break;

    case SESSION_STATES.ERROR:

      title.textContent =
        'Acceso restringido';

      message.textContent =
        session.error?.message ??
        'No se pudo validar tu perfil empresarial.';

      break;

    default:

      title.textContent =
        'Acceso restringido';

      message.textContent =
        'No se pudo autorizar tu sesión.';

      break;
  }
}

// --------------------------------------------------
// Session lifecycle observer
// --------------------------------------------------

function endInactiveSession() {
  const session = sessionService.getSnapshot();
  if (disposed || endingInactiveSession || !session.authenticated ||
      !['profile/inactive', 'profile/reauth-required'].includes(session.error?.code) || authService.getSnapshot().busy) return;
  endingInactiveSession = true;
  inactiveNotice.textContent = session.error?.code === 'profile/inactive' ? 'Tu cuenta ha sido desactivada. Comunícate con tu administrador.' : 'Tu sesión anterior ha finalizado. Ingresa con tu contraseña actual.';
  setElementHidden(inactiveNotice, false);
  // Leave the restricted panel available if local sign-out fails.
  void authService.signOut().catch(() => {
    if (!disposed) showSessionError('No se pudo cerrar la sesión. Inténtalo nuevamente.');
  }).finally(() => { endingInactiveSession = false; });
}

function scopeKey(profile) {
  return JSON.stringify([profile?.role, profile?.warehouseId,
    [...(profile?.areaIds ?? [])].sort(), [...(profile?.permissions ?? [])].sort()]);
}

function registerSessionObserver() {
  unsubscribeSession = sessionService.subscribe((session) => {
    if (disposed) return;
    const currentUid = session.profile?.uid ?? null;
    const stateChanged = previousSessionState !== session.state;
    const identityChanged = previousUid !== currentUid;
    const oldProfile = previousProfile;
    const authenticatedUid = authService.getCurrentUser()?.uid ?? null;
    // Keep the URL (not the mounted sensitive content) during a transient outage.
    // Never resume a route for a different user or after a security restriction.
    if (session.state === SESSION_STATES.ERROR &&
        session.error?.code === 'unavailable' &&
        previousSessionState === SESSION_STATES.READY &&
        previousUid === authenticatedUid && authenticatedUid) {
      interruptedRouteUid = authenticatedUid;
    } else if (!authenticatedUid || interruptedRouteUid !== authenticatedUid ||
        (session.state === SESSION_STATES.ERROR && session.error?.code !== 'unavailable') ||
        session.state === SESSION_STATES.PASSWORD_CHANGE_REQUIRED) {
      interruptedRouteUid = null;
    }
    previousProfile = session.profile;
    if (!stateChanged && !identityChanged) {
      if (session.authorized) {
        appShellController.setProfile(session.profile);
        const scopeChanged = scopeKey(oldProfile) !== scopeKey(session.profile);
        const nameChanged = oldProfile?.displayName !== session.profile.displayName;
        if (routerInitialized && (scopeChanged || (nameChanged && router.getCurrentRoute()?.path === '/home'))) {
          void refreshAuthorizedRoute();
        }
      } else if (session.state === SESSION_STATES.ERROR) {
        updateRestrictedMessage(session);
      }
      endInactiveSession();
      return;
    }
    previousSessionState = session.state;
    previousUid = currentUid;
    navigationVersion += 1;
    clearSessionError();
    if (session.authorized) setElementHidden(inactiveNotice, true);
    const canNavigate = session.authorized || session.state === SESSION_STATES.UNAUTHENTICATED;
    applySessionState(session, { pendingNavigation: canNavigate });
    if (routerInitialized && !canNavigate) router.suspend();
    if (routerInitialized && canNavigate) {
      const resume = session.authorized && interruptedRouteUid === currentUid;
      interruptedRouteUid = null;
      if (resume) {
        // Resolve the existing URL through the guards; never reuse stale content.
        void refreshAuthorizedRoute();
      } else {
        void navigateSafely(session.authorized ? '/home' : '/');
      }
    }
    endInactiveSession();
  });
}

async function refreshAuthorizedRoute() {
  const version = ++navigationVersion;
  setElementHidden(outlet, true);
  try {
    // Runs all guards again, discards stale mounted pages and reloads their data.
    await router.refresh();
    if (disposed || version !== navigationVersion || !sessionService.isAuthorized()) return;
    synchronizeRoute();
    applySessionState(sessionService.getSnapshot());
  } catch (error) {
    if (!disposed && version === navigationVersion) {
      console.error('[Natural Labs OS] Route synchronization failed:', error);
      void navigateSafely('/home');
    }
  }
}

// --------------------------------------------------
// Session navigation
// --------------------------------------------------

async function navigateSafely(path) {
  const version = ++navigationVersion;

  try {
    await router.replace(path);

    if (
      disposed ||
      version !== navigationVersion
    ) {
      return;
    }

    const currentRoute =
      router.getCurrentRoute();

    const session =
      sessionService.getSnapshot();

    if (
      currentRoute?.path !== path ||
      (
        path === '/home' &&
        !session.authorized
      ) ||
      (
        path === '/' &&
        session.state !==
          SESSION_STATES.UNAUTHENTICATED
      )
    ) {
      throw new Error(
        'app/session-navigation-failed'
      );
    }

    synchronizeRoute();

    applySessionState(session);

  } catch (error) {
    if (
      disposed ||
      version !== navigationVersion
    ) {
      return;
    }

    console.error(
      '[Natural Labs OS] Navigation failed:',
      error
    );

    setElementHidden(outlet, true);

    appShellController.clear();

    cleanup();

    renderInitializationError();
  }
}

// --------------------------------------------------
// Route synchronization
// --------------------------------------------------

function synchronizeRoute() {
  if (
    disposed ||
    !sessionService.isAuthorized()
  ) {
    return;
  }

  const currentRoute =
    router.getCurrentRoute();

  if (!currentRoute?.path) {
    return;
  }

  appShellController.closeMobileSidebar({
    restoreFocus: false,
  });

  appShellController.setActivePath(
    currentRoute.path
  );
}

function registerRouteListener() {
  const handleRouteChange = () => {
    synchronizeRoute();
  };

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
// Session controls
// --------------------------------------------------

function registerSessionControls() {
  const handleLogout = async () => {
    clearSessionError();

    try {
      await authService.signOut();

    } catch (error) {
      if (!disposed) {
        showSessionError(
          getAuthErrorMessage(error)
        );
      }

    } finally {
      if (!disposed) {
        updateLogoutButtons();
      }
    }
  };

  const handleRetry = async () => {
    clearSessionError();

    retryButton.disabled = true;

    try {
      await sessionService.refresh();

    } catch (error) {
      console.error(
        '[Natural Labs OS] Session refresh failed:',
        error
      );

      if (!disposed) {
        showSessionError(
          'No se pudo validar la sesión.'
        );
      }

    } finally {
      if (!disposed && retryButton) {
        retryButton.disabled =
          sessionService.getSnapshot().loading;
      }
    }
  };

  const handleClick = (event) => {
    const target =
      event.target instanceof Element
        ? event.target
        : null;

    const logoutControl =
      target?.closest('[data-session-logout]');

    if (
      logoutControl &&
      !logoutControl.disabled &&
      !authService.getSnapshot().busy
    ) {
      void handleLogout();
    }
  };

  app.addEventListener(
    'click',
    handleClick
  );

  retryButton.addEventListener(
    'click',
    handleRetry
  );

  unsubscribeAuth = authService.subscribe(() => {
    if (!disposed) {
      updateLogoutButtons();
      endInactiveSession();
    }
  });

  removeControlListeners = () => {
    app.removeEventListener(
      'click',
      handleClick
    );

    retryButton?.removeEventListener(
      'click',
      handleRetry
    );
  };
}

// --------------------------------------------------
// Logout state
// --------------------------------------------------

function updateLogoutButtons() {
  const busy = authService.getSnapshot().busy;

  appShellController.setBusy(busy);

  for (const layout of [authLayout, appLayout]) {
    layout
      ?.querySelectorAll('[data-session-logout]')
      .forEach((button) => {
        button.disabled = busy;
      });
  }
}

// --------------------------------------------------
// Session feedback
// --------------------------------------------------

function clearSessionError() {
  for (const layout of [authLayout, appLayout]) {
    layout
      ?.querySelectorAll('[data-session-error]')
      .forEach((element) => {
        element.textContent = '';

        setElementHidden(
          element,
          true
        );
      });
  }
}

function showSessionError(message) {
  const error = activeLayout?.querySelector(
    '[data-session-error]'
  );

  if (!error) {
    return;
  }

  error.textContent = message;

  setElementHidden(
    error,
    false
  );
}

// --------------------------------------------------
// Initialization failure
// --------------------------------------------------

function renderInitializationError() {
  const container = document.createElement('main');

  container.className = 'app-initialization';

  container.innerHTML = `
    <div class="app-initialization__content">

      <h1>Natural Labs OS</h1>

      <p role="alert">
        No se pudo cargar la aplicación.
      </p>

      <button
        class="btn btn--accent btn--block"
        type="button"
      >
        Reintentar
      </button>

    </div>
  `;

  container
    .querySelector('button')
    .addEventListener('click', () => {
      window.location.reload();
    });

  app.replaceChildren(container);

  activeLayout = null;
}

// --------------------------------------------------
// Application cleanup
// --------------------------------------------------

function cleanup() {
  navigationVersion += 1;

  unsubscribeSession?.();
  unsubscribeAuth?.();
  unregisterAuthGuard?.();

  removeControlListeners?.();
  removeRouteListener?.();

  unsubscribeSession = null;
  unsubscribeAuth = null;
  unregisterAuthGuard = null;

  removeControlListeners = null;
  removeRouteListener = null;

  routerInitialized = false;

  router.destroy();

  appShellController.destroy();

  sessionService.destroy();
  authService.destroy();
  themeManager.destroy();

  previousSessionState = null;
  previousUid = null;
  previousProfile = null;
  inactiveNotice = null;
  endingInactiveSession = false;

  authLayout = null;
  appLayout = null;
  appElements = null;
  activeLayout = null;

  outlet = null;

  authOutletAnchor = null;
  appOutletAnchor = null;

  mandatoryPasswordForm?.setVisible(false);
  mandatoryPasswordForm = null;
  restrictedPanel = null;
  restrictedLogoutPanel = null;
  retryButton = null;
}

// --------------------------------------------------
// Vite Hot Module Replacement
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