
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Service — User Profile
 */

import {
  doc,
  getDocFromServer,
} from 'firebase/firestore';

import {
  firebaseService,
} from './firebase-service.js';

import {
  authService,
} from './auth-service.js';

import {
  USER_PROFILE_COLLECTION,
  USER_STATUS,
  PROFILE_STATES,
  normalizeUserProfile,
  getProfileErrorMessage,
} from '../config/user-profile-config.js';

// --------------------------------------------------
// User Profile Service
// --------------------------------------------------

class UserProfileService {

  #profile = null;

  #state = PROFILE_STATES.IDLE;

  #error = null;

  #subscribers = new Set();

  #pendingRequest = null;

  #pendingUid = null;

  #requestVersion = 0;

  #unsubscribeAuth = null;

  // ------------------------------------------------
  // Initialization
  // ------------------------------------------------

  init() {
    if (this.#unsubscribeAuth) {
      return;
    }

    let previousUid =
      authService.getCurrentUser()?.uid ?? null;

    this.#unsubscribeAuth =
      authService.subscribe((snapshot) => {
        const currentUid =
          snapshot.user?.uid ?? null;

        if (previousUid !== currentUid) {
          previousUid = currentUid;

          this.clear();
        }
      });
  }

  // ------------------------------------------------
  // Read current profile
  // ------------------------------------------------

  async loadCurrentProfile() {
    this.init();

    const user =
      authService.getCurrentUser();

    if (!user?.uid) {
      this.clear();

      throw new Error(
        'profile/not-authenticated'
      );
    }

    const uid = user.uid;

    const email = user.email;

    if (
      this.#pendingRequest &&
      this.#pendingUid === uid
    ) {
      return this.#pendingRequest;
    }

    const version =
      ++this.#requestVersion;

    this.#pendingUid = uid;

    this.#profile = null;

    this.#error = null;

    this.#state = PROFILE_STATES.LOADING;

    this.#pendingRequest = this.#fetchProfile(
      uid,
      email,
      version
    );

    this.#notify();

    return this.#pendingRequest;
  }

  // ------------------------------------------------
  // Fetch Firestore document
  // ------------------------------------------------

  async #fetchProfile(uid, email, version) {
    try {
      const firestore =
        firebaseService.getFirestore();

      const reference = doc(
        firestore,
        USER_PROFILE_COLLECTION,
        uid
      );

      const snapshot =
        await getDocFromServer(reference);

      this.#assertSession(uid, version);

      if (!snapshot.exists()) {
        throw new Error(
          'profile/not-found'
        );
      }

      const profile = normalizeUserProfile(
        uid,
        snapshot.data()
      );

      if (
        profile.email !==
        email?.trim().toLowerCase()
      ) {
        throw new Error(
          'profile/identity-mismatch'
        );
      }

      if (
        profile.status !== USER_STATUS.ACTIVE
      ) {
        throw new Error(
          'profile/inactive'
        );
      }

      this.#assertSession(uid, version);

      this.#profile = profile;

      this.#state = PROFILE_STATES.READY;

      this.#error = null;

      this.#notify();

      return profile;

    } catch (error) {
      if (
        version !== this.#requestVersion ||
        authService.getCurrentUser()?.uid !== uid
      ) {
        throw new Error(
          'profile/session-changed'
        );
      }

      this.#profile = null;

      const code =
        error?.code ||
        error?.message;

      this.#state =
        this.#resolveErrorState(code);

      this.#error = Object.freeze({
        code,

        message:
          getProfileErrorMessage(error),
      });

      this.#notify();

      throw error;

    } finally {
      if (
        version === this.#requestVersion
      ) {
        this.#pendingRequest = null;

        this.#pendingUid = null;
      }
    }
  }

  // ------------------------------------------------
  // Session validation
  // ------------------------------------------------

  #assertSession(uid, version) {
    if (
      version !== this.#requestVersion ||
      authService.getCurrentUser()?.uid !== uid
    ) {
      throw new Error(
        'profile/session-changed'
      );
    }
  }

  // ------------------------------------------------
  // Error state resolution
  // ------------------------------------------------

  #resolveErrorState(code) {
    switch (code) {
      case 'profile/not-found':
        return PROFILE_STATES.NOT_FOUND;

      case 'profile/inactive':
        return PROFILE_STATES.INACTIVE;

      case 'profile/invalid-data':
      case 'profile/invalid-uid':
      case 'profile/identity-mismatch':
        return PROFILE_STATES.INVALID;

      default:
        return PROFILE_STATES.ERROR;
    }
  }

  // ------------------------------------------------
  // Current profile
  // ------------------------------------------------

  getCurrentProfile() {
    const currentUid =
      authService.getCurrentUser()?.uid;

    if (
      this.#state !== PROFILE_STATES.READY ||
      !this.#profile ||
      this.#profile.uid !== currentUid
    ) {
      return null;
    }

    return this.#profile;
  }

  // ------------------------------------------------
  // Profile state
  // ------------------------------------------------

  getState() {
    return this.#state;
  }

  isReady() {
    return (
      this.getCurrentProfile() !== null
    );
  }

  // ------------------------------------------------
  // Password security
  // ------------------------------------------------

  requiresPasswordChange() {
    const profile =
      this.getCurrentProfile();

    if (!profile) {
      return null;
    }

    return profile.security.mustChangePassword;
  }

  // ------------------------------------------------
  // Service snapshot
  // ------------------------------------------------

  getSnapshot() {
    const profile =
      this.getCurrentProfile();

    return Object.freeze({
      state: this.#state,

      ready: profile !== null,

      loading:
        this.#state === PROFILE_STATES.LOADING,

      profile,

      error: this.#error,

      requiresPasswordChange:
        profile?.security.mustChangePassword ?? null,
    });
  }

  // ------------------------------------------------
  // Subscribers
  // ------------------------------------------------

  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError(
        '[Natural Labs OS] Invalid profile subscriber.'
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
          '[Natural Labs OS] Profile subscriber error:',
          error
        );
      }
    }
  }

  // ------------------------------------------------
  // Clear profile
  // ------------------------------------------------

  clear() {
    this.#requestVersion += 1;

    this.#profile = null;

    this.#state = PROFILE_STATES.IDLE;

    this.#error = null;

    this.#pendingRequest = null;

    this.#pendingUid = null;

    this.#notify();
  }

  // ------------------------------------------------
  // Service cleanup
  // ------------------------------------------------

  destroy() {
    this.#unsubscribeAuth?.();

    this.#unsubscribeAuth = null;

    this.#subscribers.clear();

    this.clear();
  }

}

// --------------------------------------------------
// Singleton
// --------------------------------------------------

export const userProfileService =
  new UserProfileService();
