
/**
 * Natural Labs OS
 * SERVICES — Authentication Service
 *
 * Centralized authentication and session management.
 */

import {
  browserLocalPersistence,
  setPersistence,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';

import {
  firebaseService,
} from './firebase-service.js';

import {
  AUTH_STATES,
  normalizeIdentifier,
} from '../config/auth-config.js';

// --------------------------------------------------
// Authentication Service
// --------------------------------------------------

class AuthService {
  #auth = null;
  #state = AUTH_STATES.INITIALIZING;
  #user = null;

  #initialized = false;
  #initializationPromise = null;
  #unsubscribeAuth = null;

  #subscribers = new Set();
  #busy = false;

  // ------------------------------------------------
  // Initialization
  // ------------------------------------------------

  /**
   * Initializes Authentication once.
   */

  init() {
    if (this.#initializationPromise) {
      return this.#initializationPromise;
    }

    this.#initializationPromise =
      this.#initialize();

    return this.#initializationPromise;
  }

  async #initialize() {
    try {
      this.#auth = firebaseService.getAuth();

      await setPersistence(
        this.#auth,
        browserLocalPersistence
      );

      await new Promise((resolve) => {
        this.#unsubscribeAuth =
          onAuthStateChanged(
            this.#auth,
            (user) => {
              this.#initialized = true;

              this.#updateUser(user);

              resolve();
            }
          );
      });

      console.info(
        '[Natural Labs OS] Authentication Service initialized.'
      );

      if (
        import.meta.env.VITE_APP_ENV === 'development' &&
        new URLSearchParams(window.location.search).get('backend-health-test') === '1' &&
        this.isAuthenticated()
      ) {
        void this.#runBackendHealthDiagnostic();
      }

      if (import.meta.env.VITE_APP_ENV === 'development' && this.isAuthenticated()) {
        const targetUid = new URLSearchParams(window.location.search).get('backend-reset-test');
        if (targetUid) void this.#runResetAuthorizationDiagnostic(targetUid);
        const pilotUid = new URLSearchParams(window.location.search).get('backend-reset-pilot');
        if (pilotUid) {
          const url = new URL(window.location.href);
          url.searchParams.delete('backend-reset-pilot');
          window.history.replaceState(window.history.state, '', url);
          void this.#runResetPilot(pilotUid);
        }
      }

      return this;

    } catch (error) {
      this.#initialized = false;

      this.#state = AUTH_STATES.ERROR;

      this.#notifySubscribers();

      throw error;
    }
  }

  // ------------------------------------------------
  // Sign in
  // ------------------------------------------------

  /**
   * Authenticates an existing Firebase account.
   */

  async signIn(identifier, password) {
    this.#assertInitialized();

    if (this.#busy) {
      throw new Error(
        'auth/operation-in-progress'
      );
    }

    if (this.#auth.currentUser) {
      throw new Error(
        'auth/already-authenticated'
      );
    }

    const normalized =
      normalizeIdentifier(identifier);

    if (
      typeof password !== 'string' ||
      password.length === 0
    ) {
      throw new Error(
        'auth/missing-password'
      );
    }

    this.#busy = true;
    this.#notifySubscribers();

    try {
      const credential =
        await signInWithEmailAndPassword(
          this.#auth,
          normalized.email,
          password
        );

      return credential.user.uid;

    } finally {
      this.#busy = false;
      this.#notifySubscribers();
    }
  }

  // ------------------------------------------------
  // Sign out
  // ------------------------------------------------

  /**
   * Terminates the current local session.
   */

  async signOut() {
    this.#assertInitialized();

    if (this.#busy) {
      throw new Error(
        'auth/operation-in-progress'
      );
    }

    this.#busy = true;
    this.#notifySubscribers();

    try {
      await firebaseSignOut(this.#auth);

    } finally {
      this.#busy = false;
      this.#notifySubscribers();
    }
  }

  // ------------------------------------------------
  // Authentication information
  // ------------------------------------------------

  isInitialized() {
    return this.#initialized;
  }

  isAuthenticated() {
    return (
      this.#state ===
      AUTH_STATES.AUTHENTICATED
    );
  }

  getState() {
    return this.#state;
  }

  getCurrentUser() {
    return this.#user;
  }

  /**
   * Returns a current Firebase ID token for authenticated API requests.
   * Never log or persist the returned token.
   */
  async getIdToken(forceRefresh = false) {
    this.#assertInitialized();

    const user = this.#auth.currentUser;

    if (!user || !this.isAuthenticated()) {
      throw new Error('auth/not-authenticated');
    }

    const token = await user.getIdToken(forceRefresh);

    if (this.#auth?.currentUser !== user || !this.isAuthenticated()) {
      throw new Error('auth/session-changed');
    }

    return token;
  }

  // Temporary Preview-only diagnostic. Remove after stage 015.11.1.3.
  async #runBackendHealthDiagnostic() {
    try {
      const token = await this.getIdToken(true);
      const response = await fetch('/api/security/health', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });

      const result = await response.json();
      const allowedCodes = [
        'UNAUTHENTICATED',
        'FORBIDDEN',
        'BACKEND_UNAVAILABLE',
        'METHOD_NOT_ALLOWED',
      ];

      console.info('[Natural Labs OS] Backend health HTTP:', response.status);
      console.info('[Natural Labs OS] Backend health result:', {
        ok: result.ok === true,
        code: allowedCodes.includes(result.code) ? result.code : undefined,
        authentication: result.authentication === true,
        firestore: result.firestore === true,
        authorized: result.authorized === true,
      });
    } catch {
      console.error('[Natural Labs OS] Backend health diagnostic failed.');
    }
  }

  // Temporary development-only diagnostic; never logs the ID token.
  async #runResetAuthorizationDiagnostic(targetUid) {
    try {
      const token = await this.getIdToken(true);
      const response = await fetch('/api/security/authorize-reset', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ targetUid }),
      });
      const result = await response.json();
      console.info('[Natural Labs OS] Reset authorization HTTP:', response.status);
      console.info('[Natural Labs OS] Reset authorization result:', {
        ok: result.ok === true,
        authorized: result.authorized === true,
        code: ['UNAUTHENTICATED', 'FORBIDDEN', 'INVALID_REQUEST', 'NOT_FOUND', 'BACKEND_UNAVAILABLE'].includes(result.code) ? result.code : undefined,
      });
    } catch {
      console.error('[Natural Labs OS] Reset authorization diagnostic failed.');
    }
  }

  // Temporary pilot only. No credentials are printed or persisted by this code.
  async #runResetPilot(targetUid) {
    if (window.prompt('Prueba destructiva: solo una cuenta ficticia. Escribe RESTABLECER para confirmar.') !== 'RESTABLECER') return;
    try {
      const token = await this.getIdToken(true);
      const response = await fetch('/api/security/reset-password', {
        method: 'POST', cache: 'no-store', credentials: 'same-origin', redirect: 'error',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ targetUid }),
      });
      const result = await response.json();
      console.info('[Natural Labs OS] Reset pilot HTTP:', response.status);
      if (response.ok && result.ok === true && typeof result.temporaryPassword === 'string') {
        window.prompt('Contraseña temporal: copia y guarda de forma segura antes de cerrar. No compartas capturas.', result.temporaryPassword);
      } else {
        const allowed = ['FORBIDDEN', 'UNAUTHENTICATED', 'RECENT_LOGIN_REQUIRED', 'NOT_FOUND', 'RESET_ALREADY_PENDING', 'RESET_RECOVERY_REQUIRED', 'INVALID_REQUEST', 'BACKEND_UNAVAILABLE'];
        console.info('[Natural Labs OS] Reset pilot result:', allowed.includes(result.code) ? result.code : 'UNKNOWN');
      }
    } catch {
      console.error('[Natural Labs OS] Reset pilot response unavailable; check profile before any retry.');
    }
  }

  getSnapshot() {
    return Object.freeze({
      initialized: this.#initialized,
      state: this.#state,

      authenticated:
        this.isAuthenticated(),

      busy: this.#busy,
      user: this.#user,
    });
  }

  // ------------------------------------------------
  // Authentication subscribers
  // ------------------------------------------------

  /**
   * Subscribes to authentication state changes.
   *
   * Returns an unsubscribe function.
   */

  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError(
        'Authentication listener must be a function.'
      );
    }

    this.#subscribers.add(listener);

    this.#notifyListener(
      listener,
      this.getSnapshot()
    );

    return () => {
      this.#subscribers.delete(listener);
    };
  }

  // ------------------------------------------------
  // Internal state
  // ------------------------------------------------

  #updateUser(user) {
    this.#user = user
      ? Object.freeze({
          uid: user.uid,
          email: user.email,
          emailVerified: user.emailVerified,
        })
      : null;

    this.#state = user
      ? AUTH_STATES.AUTHENTICATED
      : AUTH_STATES.UNAUTHENTICATED;

    this.#notifySubscribers();
  }

  #notifySubscribers() {
    const snapshot = this.getSnapshot();

    this.#subscribers.forEach((listener) => {
      this.#notifyListener(
        listener,
        snapshot
      );
    });
  }

  #notifyListener(listener, snapshot) {
    try {
      listener(snapshot);

    } catch (error) {
      console.error(
        '[Natural Labs OS] Authentication subscriber error:',
        error
      );
    }
  }

  #assertInitialized() {
    if (!this.#initialized) {
      throw new Error(
        'auth/service-not-ready'
      );
    }
  }

  // ------------------------------------------------
  // Development cleanup
  // ------------------------------------------------

  destroy() {
    if (this.#unsubscribeAuth) {
      this.#unsubscribeAuth();
    }

    this.#subscribers.clear();

    this.#unsubscribeAuth = null;
    this.#initializationPromise = null;

    this.#auth = null;
    this.#user = null;
    this.#busy = false;
    this.#initialized = false;

    this.#state =
      AUTH_STATES.INITIALIZING;
  }
}

// --------------------------------------------------
// Shared service instance
// --------------------------------------------------

export const authService =
  new AuthService();
