
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Service — User Profile
 */

import {
  doc,
  onSnapshot,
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
  #unsubscribeProfile = null;
  #cancelInitial = null;
  #profileKey = null;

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

    this.#stopProfileListener();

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

  #fetchProfile(uid, email, version) {
    return new Promise((resolve, reject) => {
      let initial = true;
      let snapshotVersion = 0;
      const current = () => version === this.#requestVersion &&
        authService.getCurrentUser()?.uid === uid;
      const settle = (error, profile) => {
        if (!initial) return;
        initial = false;
        clearTimeout(timeout);
        this.#cancelInitial = null;
        this.#pendingRequest = null;
        this.#pendingUid = null;
        if (error) reject(error);
        else resolve(profile);
      };
      const fail = (error) => {
        if (!current()) return;
        const code = error?.code || error?.message;
        const changed = this.#profile !== null || this.#error?.code !== code;
        this.#profile = null;
        this.#profileKey = null;
        this.#state = this.#resolveErrorState(code);
        this.#error = Object.freeze({ code, message: getProfileErrorMessage(error) });
        if (changed) this.#notify();
        settle(error);
      };
      const timeout = setTimeout(() => fail(new Error('unavailable')), 12000);
      this.#cancelInitial = () => settle(new Error('profile/session-changed'));
      try {
        const reference = doc(firebaseService.getFirestore(), USER_PROFILE_COLLECTION, uid);
        this.#unsubscribeProfile = onSnapshot(reference, { includeMetadataChanges: true }, async (snapshot) => {
          const sequence = ++snapshotVersion;
          if (!current()) return;
          // Never grant enterprise access from cached or uncommitted data.
          if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
            if (!initial) fail(new Error('unavailable'));
            return;
          }
          try {
            if (!snapshot.exists()) throw new Error('profile/not-found');
            const profile = normalizeUserProfile(uid, snapshot.data());
            if (profile.email !== email?.trim().toLowerCase()) {
              throw new Error('profile/identity-mismatch');
            }
            if (profile.status !== USER_STATUS.ACTIVE) throw new Error('profile/inactive');
            if (!profile.security.mustChangePassword && profile.security.authTimeCutoff > 0) {
              const user = firebaseService.getAuth().currentUser;
              const result = await user?.getIdTokenResult();
              if (!current() || sequence !== snapshotVersion) return;
              if (!result || Number(result.claims.auth_time) <= profile.security.authTimeCutoff) throw new Error('profile/reauth-required');
            }
            const key = JSON.stringify(profile);
            if (this.#profileKey !== key || this.#state !== PROFILE_STATES.READY) {
              this.#profile = profile;
              this.#profileKey = key;
              this.#state = PROFILE_STATES.READY;
              this.#error = null;
              this.#notify();
            }
            settle(null, this.#profile);
          } catch (error) { if (sequence === snapshotVersion) fail(error); }
        }, error => { snapshotVersion++; fail(error); });
      } catch (error) {
        // Defer synchronous setup failures until pendingRequest is assigned.
        queueMicrotask(() => fail(error));
      }
    });
  }

  #stopProfileListener() {
    this.#unsubscribeProfile?.();
    this.#unsubscribeProfile = null;
    this.#cancelInitial?.();
    this.#cancelInitial = null;
    this.#profileKey = null;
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
    this.#stopProfileListener();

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
