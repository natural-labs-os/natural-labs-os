
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Service — Session
 */

import {
  authService,
} from './auth-service.js';

import {
  userProfileService,
} from './user-profile-service.js';

import {
  getProfileErrorMessage,
} from '../config/user-profile-config.js';

// --------------------------------------------------
// Session states
// --------------------------------------------------

export const SESSION_STATES = Object.freeze({
  INITIALIZING: 'initializing',

  UNAUTHENTICATED: 'unauthenticated',

  LOADING_PROFILE: 'loading-profile',

  PASSWORD_CHANGE_REQUIRED: 'password-change-required',

  READY: 'ready',

  ERROR: 'error',
});

// --------------------------------------------------
// Session Service
// --------------------------------------------------

class SessionService {

  #state = SESSION_STATES.INITIALIZING;

  #profile = null;

  #error = null;

  #uid = null;

  #initialized = false;

  #initializationPromise = null;

  #pendingRequest = null;

  #requestVersion = 0;

  #unsubscribeAuth = null;

  #subscribers = new Set();

  // ------------------------------------------------
  // Initialization
  // ------------------------------------------------

  async init() {
    if (this.#initializationPromise) {
      return this.#initializationPromise;
    }

    this.#initializationPromise =
      this.#initialize();

    try {
      await this.#initializationPromise;

    } finally {
      this.#initializationPromise = null;
    }
  }

  async #initialize() {
    if (this.#initialized) {
      return;
    }

    await authService.init();

    userProfileService.init();

    this.#initialized = true;

    this.#unsubscribeAuth =
      authService.subscribe((snapshot) => {
        const uid =
          snapshot.user?.uid ?? null;

        if (
          uid !== this.#uid ||
          this.#state ===
            SESSION_STATES.INITIALIZING
        ) {
          void this.#synchronize(uid);
        }
      });

    if (this.#pendingRequest) {
      await this.#pendingRequest;
    }
  }

  // ------------------------------------------------
  // Session synchronization
  // ------------------------------------------------

  #synchronize(uid) {
    const version =
      ++this.#requestVersion;

    this.#uid = uid;

    this.#profile = null;

    this.#error = null;

    this.#pendingRequest = null;

    if (!uid) {
      this.#state =
        SESSION_STATES.UNAUTHENTICATED;

      userProfileService.clear();

      this.#notify();

      return Promise.resolve(null);
    }

    this.#state =
      SESSION_STATES.LOADING_PROFILE;

    const request = Promise.resolve().then(
      () => this.#loadProfile(uid, version)
    );

    this.#pendingRequest = request;

    this.#notify();

    return request;
  }

  // ------------------------------------------------
  // Profile loading
  // ------------------------------------------------

  async #loadProfile(uid, version) {
    try {
      if (!this.#isCurrentRequest(uid, version)) {
        return null;
      }

      const profile =
        await userProfileService.loadCurrentProfile();

      if (!this.#isCurrentRequest(uid, version)) {
        return null;
      }

      this.#profile = profile;

      this.#error = null;

      this.#state =
        profile.security.mustChangePassword
          ? SESSION_STATES.PASSWORD_CHANGE_REQUIRED
          : SESSION_STATES.READY;

      this.#notify();

      return profile;

    } catch (error) {
      if (!this.#isCurrentRequest(uid, version)) {
        return null;
      }

      this.#profile = null;

      this.#state = SESSION_STATES.ERROR;

      this.#error = Object.freeze({
        code:
          error?.code ??
          error?.message ??
          'session/unknown-error',

        message:
          getProfileErrorMessage(error),
      });

      this.#notify();

      return null;

    } finally {
      if (version === this.#requestVersion) {
        this.#pendingRequest = null;
      }
    }
  }

  // ------------------------------------------------
  // Request validation
  // ------------------------------------------------

  #isCurrentRequest(uid, version) {
    return (
      this.#initialized &&

      version === this.#requestVersion &&

      this.#uid === uid &&

      authService.getCurrentUser()?.uid === uid
    );
  }

  // ------------------------------------------------
  // Wait for session readiness
  // ------------------------------------------------

  async waitUntilSettled() {
    await this.init();

    while (this.#pendingRequest) {
      await this.#pendingRequest;
    }

    return this.getSnapshot();
  }

  // ------------------------------------------------
  // Refresh session
  // ------------------------------------------------

  async refresh() {
    await this.init();

    const uid =
      authService.getCurrentUser()?.uid ?? null;

    if (
      this.#pendingRequest &&
      uid === this.#uid
    ) {
      return this.#pendingRequest;
    }

    return this.#synchronize(uid);
  }

  // ------------------------------------------------
  // Current profile
  // ------------------------------------------------

  getCurrentProfile() {
    const uid =
      authService.getCurrentUser()?.uid;

    if (
      !uid ||
      this.#profile?.uid !== uid
    ) {
      return null;
    }

    return this.#profile;
  }

  // ------------------------------------------------
  // Session state
  // ------------------------------------------------

  getState() {
    return this.#state;
  }

  isAuthenticated() {
    return Boolean(
      authService.getCurrentUser()?.uid
    );
  }

  isAuthorized() {
    return (
      this.#state === SESSION_STATES.READY &&

      this.getCurrentProfile() !== null
    );
  }

  requiresPasswordChange() {
    return (
      this.#state ===
        SESSION_STATES.PASSWORD_CHANGE_REQUIRED &&

      this.getCurrentProfile() !== null
    );
  }

  // ------------------------------------------------
  // Session snapshot
  // ------------------------------------------------

  getSnapshot() {
    const profile =
      this.getCurrentProfile();

    return Object.freeze({
      initialized: this.#initialized,

      state: this.#state,

      authenticated: this.isAuthenticated(),

      authorized: this.isAuthorized(),

      loading:
        this.#state === SESSION_STATES.INITIALIZING ||
        this.#state === SESSION_STATES.LOADING_PROFILE,

      requiresPasswordChange:
        this.requiresPasswordChange(),

      profile,

      error: this.#error,
    });
  }

  // ------------------------------------------------
  // Subscribers
  // ------------------------------------------------

  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError(
        '[Natural Labs OS] Invalid session subscriber.'
      );
    }

    this.#subscribers.add(listener);

    try {
      listener(this.getSnapshot());

    } catch (error) {
      this.#subscribers.delete(listener);

      throw error;
    }

    return () => {
      this.#subscribers.delete(listener);
    };
  }

  // ------------------------------------------------
  // State notifications
  // ------------------------------------------------

  #notify() {
    const snapshot =
      this.getSnapshot();

    for (const listener of this.#subscribers) {
      try {
        listener(snapshot);

      } catch (error) {
        console.error(
          '[Natural Labs OS] Session subscriber error:',
          error
        );
      }
    }
  }

  // ------------------------------------------------
  // Cleanup
  // ------------------------------------------------

  destroy() {
    this.#requestVersion += 1;

    this.#unsubscribeAuth?.();

    this.#unsubscribeAuth = null;

    this.#subscribers.clear();

    this.#initialized = false;

    this.#initializationPromise = null;

    this.#pendingRequest = null;

    this.#profile = null;

    this.#uid = null;

    this.#error = null;

    this.#state =
      SESSION_STATES.INITIALIZING;

    userProfileService.destroy();
  }

}

// --------------------------------------------------
// Singleton
// --------------------------------------------------

export const sessionService =
  new SessionService();
