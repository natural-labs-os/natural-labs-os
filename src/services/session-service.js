
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Service — Enterprise Session
 */

import {
  authService,
} from './auth-service.js';

import {
  userProfileService,
} from './user-profile-service.js';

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

  // ------------------------------------------------
  // Internal state
  // ------------------------------------------------

  #initialized = false;

  #initializationPromise = null;

  #state = SESSION_STATES.INITIALIZING;

  #profile = null;

  #error = null;

  #currentUid = null;

  #requestVersion = 0;

  #pendingPromise = null;

  #unsubscribeAuth = null;
  #unsubscribeProfile = null;

  #listeners = new Set();

  // ------------------------------------------------
  // Initialization
  // ------------------------------------------------

  async init() {
    if (this.#initialized) {
      return this.getSnapshot();
    }

    if (this.#initializationPromise) {
      return this.#initializationPromise;
    }

    this.#initializationPromise =
      this.#initialize();

    try {
      return await this.#initializationPromise;

    } finally {
      this.#initializationPromise = null;
    }
  }

  async #initialize() {
    this.#state =
      SESSION_STATES.INITIALIZING;

    this.#error = null;

    try {
      await authService.init();

      await userProfileService.init();

      this.#initialized = true;

      this.#unsubscribeProfile = userProfileService.subscribe((snapshot) => {
        const uid = authService.getCurrentUser()?.uid;
        if (!uid || uid !== this.#currentUid || this.#pendingPromise) return;
        if (snapshot.ready && snapshot.profile?.uid === uid) {
          this.#profile = snapshot.profile;
          this.#error = null;
          this.#state = snapshot.profile.security.mustChangePassword
            ? SESSION_STATES.PASSWORD_CHANGE_REQUIRED : SESSION_STATES.READY;
          this.#notify();
        } else if (snapshot.error) {
          this.#profile = null;
          this.#error = snapshot.error;
          this.#state = SESSION_STATES.ERROR;
          this.#notify();
        }
      });

      this.#unsubscribeAuth =
        authService.subscribe(
          () => {

            const user =
              authService.getCurrentUser();

            const uid =
              user?.uid ?? null;

            if (
              uid === this.#currentUid &&

              this.#state !==
                SESSION_STATES.INITIALIZING
            ) {
              return;
            }

            void this.#synchronizeSession();
          }
        );

      if (
        this.#state ===
          SESSION_STATES.INITIALIZING
      ) {
        await this.#synchronizeSession();
      }

      return await this.waitUntilSettled();

    } catch (error) {
      this.#initialized = false;

      this.#unsubscribeAuth?.();
      this.#unsubscribeProfile?.();
      this.#unsubscribeProfile = null;

      this.#unsubscribeAuth = null;

      this.#profile = null;

      this.#error = error;

      this.#state =
        SESSION_STATES.ERROR;

      this.#notify();

      throw error;
    }
  }

  // ------------------------------------------------
  // Session synchronization
  // ------------------------------------------------

  #synchronizeSession() {
    const version =
      ++this.#requestVersion;

    const user =
      authService.getCurrentUser();

    const uid =
      user?.uid ?? null;

    this.#currentUid = uid;

    this.#profile = null;

    this.#error = null;

    // ----------------------------------------------
    // Unauthenticated session
    // ----------------------------------------------

    if (!uid) {
      this.#pendingPromise = null;

      userProfileService.clear();

      this.#state =
        SESSION_STATES.UNAUTHENTICATED;

      this.#notify();

      return Promise.resolve(
        this.getSnapshot()
      );
    }

    // ----------------------------------------------
    // Authenticated session
    // ----------------------------------------------

    this.#state =
      SESSION_STATES.LOADING_PROFILE;

    const pending = Promise.resolve()
      .then(
        () => this.#loadProfile(
          uid,
          version
        )
      );

    this.#pendingPromise = pending;

    this.#notify();

    return pending;
  }

  // ------------------------------------------------
  // Request validation
  // ------------------------------------------------

  #isCurrentRequest(uid, version) {
    const user =
      authService.getCurrentUser();

    return (
      version === this.#requestVersion &&

      this.#currentUid === uid &&

      user?.uid === uid
    );
  }

  // ------------------------------------------------
  // Enterprise profile loading
  // ------------------------------------------------

  async #loadProfile(uid, version) {
    try {
      if (
        !this.#isCurrentRequest(
          uid,
          version
        )
      ) {
        return this.getSnapshot();
      }

      await userProfileService
        .loadCurrentProfile();

      if (
        !this.#isCurrentRequest(
          uid,
          version
        )
      ) {
        return this.getSnapshot();
      }

      const profile =
        userProfileService.getCurrentProfile();

      // --------------------------------------------
      // Validate enterprise profile
      // --------------------------------------------

      if (!profile) {
        throw new Error(
          'profile/not-found'
        );
      }

      if (profile.uid !== uid) {
        throw new Error(
          'profile/identity-mismatch'
        );
      }

      if (profile.status !== 'active') {
        throw new Error(
          'profile/inactive'
        );
      }

      if (
        typeof profile.security
          ?.mustChangePassword !== 'boolean'
      ) {
        throw new Error(
          'profile/invalid-data'
        );
      }

      this.#profile = profile;

      this.#error = null;

      // --------------------------------------------
      // Mandatory password change
      // --------------------------------------------

      if (
        profile.security.mustChangePassword
      ) {
        this.#state =
          SESSION_STATES.PASSWORD_CHANGE_REQUIRED;

      } else {

        // ------------------------------------------
        // Authorized enterprise session
        // ------------------------------------------

        this.#state =
          SESSION_STATES.READY;
      }

      this.#notify();

    } catch (error) {
      if (
        !this.#isCurrentRequest(
          uid,
          version
        )
      ) {
        return this.getSnapshot();
      }

      this.#profile = null;

      this.#error = userProfileService.getSnapshot().error ?? error;

      this.#state =
        SESSION_STATES.ERROR;

      this.#notify();

    } finally {
      if (
        this.#isCurrentRequest(
          uid,
          version
        )
      ) {
        this.#pendingPromise = null;
      }
    }

    return this.getSnapshot();
  }

  // ------------------------------------------------
  // Wait for session initialization
  // ------------------------------------------------

  async waitUntilSettled() {
    if (
      !this.#initialized &&

      this.#initializationPromise
    ) {
      await this.#initializationPromise;
    }

    while (this.#pendingPromise) {
      await this.#pendingPromise;
    }

    return this.getSnapshot();
  }

  // ------------------------------------------------
  // Refresh enterprise session
  // ------------------------------------------------

  async refresh() {
    if (!this.#initialized) {
      return this.init();
    }

    // If a profile request is already active,
    // allow it to settle before refreshing.

    await this.waitUntilSettled();

    await this.#synchronizeSession();

    return this.waitUntilSettled();
  }

  // ------------------------------------------------
  // Initialization state
  // ------------------------------------------------

  isInitialized() {
    return this.#initialized;
  }

  // ------------------------------------------------
  // Current session state
  // ------------------------------------------------

  getState() {
    return this.#state;
  }

  // ------------------------------------------------
  // Current enterprise profile
  // ------------------------------------------------

  getCurrentProfile() {
    const user =
      authService.getCurrentUser();

    if (
      !user?.uid ||

      !this.#profile ||

      this.#profile.uid !== user.uid
    ) {
      return null;
    }

    return this.#profile;
  }

  // ------------------------------------------------
  // Authentication state
  // ------------------------------------------------

  isAuthenticated() {
    return Boolean(
      authService.getCurrentUser()?.uid
    );
  }

  // ------------------------------------------------
  // Session loading state
  // ------------------------------------------------

  isLoading() {
    return (
      this.#state ===
        SESSION_STATES.INITIALIZING ||

      this.#state ===
        SESSION_STATES.LOADING_PROFILE
    );
  }

  // ------------------------------------------------
  // Mandatory password change
  // ------------------------------------------------

  requiresPasswordChange() {
    const profile =
      this.getCurrentProfile();

    return (
      this.#state ===
        SESSION_STATES.PASSWORD_CHANGE_REQUIRED &&

      profile?.security
        ?.mustChangePassword === true
    );
  }

  // ------------------------------------------------
  // Enterprise authorization
  // ------------------------------------------------

  isAuthorized() {
    const profile =
      this.getCurrentProfile();

    return (
      this.isAuthenticated() &&

      this.#state ===
        SESSION_STATES.READY &&

      profile !== null &&

      profile.status === 'active' &&

      profile.security
        ?.mustChangePassword === false
    );
  }

  // ------------------------------------------------
  // Ready state
  // ------------------------------------------------

  isReady() {
    return this.isAuthorized();
  }

  // ------------------------------------------------
  // Current session error
  // ------------------------------------------------

  getError() {
    return this.#error;
  }

  // ------------------------------------------------
  // Session snapshot
  // ------------------------------------------------

  getSnapshot() {
    return Object.freeze({

      initialized:
        this.#initialized,

      state:
        this.#state,

      authenticated:
        this.isAuthenticated(),

      authorized:
        this.isAuthorized(),

      loading:
        this.isLoading(),

      requiresPasswordChange:
        this.requiresPasswordChange(),

      profile:
        this.getCurrentProfile(),

      error:
        this.#error,

    });
  }

  // ------------------------------------------------
  // Session subscriptions
  // ------------------------------------------------

  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError(
        'session/invalid-listener'
      );
    }

    this.#listeners.add(listener);

    listener(
      this.getSnapshot()
    );

    return () => {
      this.#listeners.delete(
        listener
      );
    };
  }

  // ------------------------------------------------
  // Notify session subscribers
  // ------------------------------------------------

  #notify() {
    const snapshot =
      this.getSnapshot();

    for (
      const listener of
      [...this.#listeners]
    ) {
      try {
        listener(snapshot);

      } catch (error) {
        console.error(
          '[Natural Labs OS] Session listener failed:',
          error
        );
      }
    }
  }

  // ------------------------------------------------
  // Service cleanup
  // ------------------------------------------------

  destroy() {
    // Invalidate pending profile requests.

    this.#requestVersion += 1;

    // Remove authentication subscription.

    this.#unsubscribeAuth?.();
    this.#unsubscribeProfile?.();
    this.#unsubscribeProfile = null;

    this.#unsubscribeAuth = null;

    // Reset internal state.

    this.#initialized = false;

    this.#initializationPromise = null;

    this.#pendingPromise = null;

    this.#currentUid = null;

    this.#profile = null;

    this.#error = null;

    this.#state =
      SESSION_STATES.INITIALIZING;

    // Remove enterprise profile information.

    userProfileService.destroy();

    // Remove session subscribers.

    this.#listeners.clear();
  }
}

// --------------------------------------------------
// Singleton
// --------------------------------------------------

export const sessionService =
  new SessionService();
