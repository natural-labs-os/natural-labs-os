
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Phone Authentication Service
 */

import {
  RecaptchaVerifier,
  linkWithPhoneNumber,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from 'firebase/auth';

import { firebaseService } from './firebase-service.js';

// --------------------------------------------------
// Phone normalization
// --------------------------------------------------

export function normalizePhoneNumber(value) {
  if (typeof value !== 'string') {
    throw new Error('auth/invalid-phone-number');
  }

  let phone = value.trim().replace(/[\s()-]/g, '');

  if (/^\d{8}$/.test(phone)) {
    phone = `+502${phone}`;
  }

  if (!/^\+502\d{8}$/.test(phone)) {
    throw new Error('auth/invalid-phone-number');
  }

  return phone;
}

// --------------------------------------------------
// Verification code validation
// --------------------------------------------------

function validateVerificationCode(value) {
  const code = String(value ?? '').trim();

  if (!/^\d{6}$/.test(code)) {
    throw new Error('auth/invalid-verification-code');
  }

  return code;
}

// --------------------------------------------------
// Phone Authentication Service
// --------------------------------------------------

class PhoneService {
  #verifier = null;
  #confirmation = null;
  #expectedUid = null;
  #busy = false;

  // ------------------------------------------------
  // State
  // ------------------------------------------------

  isBusy() {
    return this.#busy;
  }

  hasPendingVerification() {
    return this.#confirmation !== null;
  }

  getLinkedPhoneNumber() {
    const auth = firebaseService.getAuth();

    return auth.currentUser?.phoneNumber ?? null;
  }

  // ------------------------------------------------
  // reCAPTCHA
  // ------------------------------------------------

  async #createVerifier(container) {
    this.#clearVerifier();

    const auth = firebaseService.getAuth();

    this.#verifier = new RecaptchaVerifier(
      auth,
      container,
      {
        size: 'normal',
      }
    );

    await this.#verifier.render();

    return this.#verifier;
  }

  #clearVerifier() {
    if (this.#verifier) {
      this.#verifier.clear();
      this.#verifier = null;
    }
  }

  // ------------------------------------------------
  // Request phone verification
  // ------------------------------------------------

  async requestLinkCode({
    phoneNumber,
    currentPassword,
    container,
  }) {
    if (this.#busy) {
      throw new Error('auth/operation-in-progress');
    }

    const auth = firebaseService.getAuth();
    const user = auth.currentUser;

    if (!user || !user.email) {
      throw new Error('auth/no-current-user');
    }

    if (user.phoneNumber) {
      throw new Error('auth/provider-already-linked');
    }

    const normalizedPhone =
      normalizePhoneNumber(phoneNumber);

    this.#busy = true;
    this.#confirmation = null;
    this.#expectedUid = null;

    try {
      const credential =
        EmailAuthProvider.credential(
          user.email,
          currentPassword
        );

      await reauthenticateWithCredential(
        user,
        credential
      );

      if (auth.currentUser?.uid !== user.uid) {
        throw new Error('auth/session-changed');
      }

      const verifier =
        await this.#createVerifier(container);

      if (auth.currentUser?.uid !== user.uid) {
        throw new Error('auth/session-changed');
      }

      this.#confirmation =
        await linkWithPhoneNumber(
          user,
          normalizedPhone,
          verifier
        );

      this.#expectedUid = user.uid;

      return Object.freeze({
        accepted: true,
        phoneNumber: normalizedPhone,
      });

    } catch (error) {
      this.#confirmation = null;
      this.#expectedUid = null;

      throw error;

    } finally {
      this.#clearVerifier();
      this.#busy = false;
    }
  }

  // ------------------------------------------------
  // Confirm phone verification
  // ------------------------------------------------

  async confirmLinkCode(verificationCode) {
    if (this.#busy) {
      throw new Error('auth/operation-in-progress');
    }

    if (!this.#confirmation) {
      throw new Error('auth/no-pending-verification');
    }

    const code =
      validateVerificationCode(verificationCode);

    const auth = firebaseService.getAuth();

    if (
      auth.currentUser?.uid !== this.#expectedUid
    ) {
      this.cancelVerification();

      throw new Error('auth/session-changed');
    }

    this.#busy = true;

    try {
      const result =
        await this.#confirmation.confirm(code);

      if (
        result.user.uid !== this.#expectedUid ||
        auth.currentUser?.uid !== this.#expectedUid
      ) {
        throw new Error('auth/session-changed');
      }

      await result.user.reload();

      const response = Object.freeze({
        verified: true,
        uid: result.user.uid,
        phoneNumber: result.user.phoneNumber,
      });

      this.#confirmation = null;
      this.#expectedUid = null;

      return response;

    } finally {
      this.#busy = false;
    }
  }

  // ------------------------------------------------
  // Cancel verification
  // ------------------------------------------------

  cancelVerification() {
    if (this.#busy) {
      return false;
    }

    this.#confirmation = null;
    this.#expectedUid = null;
    this.#clearVerifier();

    return true;
  }
}

// --------------------------------------------------
// Singleton
// --------------------------------------------------

export const phoneService = new PhoneService();
