/** Natural Labs OS — client for the administrative password reset. */
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { firebaseService } from './firebase-service.js';
import { authorizationService } from './authorization-service.js';

const allowedCodes = new Set(['UNAUTHENTICATED', 'RECENT_LOGIN_REQUIRED', 'FORBIDDEN', 'NOT_FOUND', 'INVALID_REQUEST', 'RESET_ALREADY_PENDING', 'RESET_RECOVERY_REQUIRED', 'BACKEND_UNAVAILABLE', 'METHOD_NOT_ALLOWED']);
let busy = false;

const credentialErrorCodes = new Set([
  'auth/invalid-credential',
  'auth/wrong-password',
  'auth/invalid-login-credentials',
  'auth/invalid-password',
]);

export function isResetCredentialError(error) {
  return credentialErrorCodes.has(error?.code ?? error?.message) ||
    error?.message === 'reset/invalid-admin-password';
}

export function canResetTarget(target) {
  return target?.status === 'active' &&
    !['pending', 'changing'].includes(target.security?.passwordResetOperation?.state) &&
    authorizationService.canResetPassword(target);
}

export async function resetCollaboratorPassword(target, currentPassword, expectedActorUid, isCurrent = () => true) {
  if (busy) throw new Error('reset/busy');
  if (!canResetTarget(target)) throw new Error('FORBIDDEN');
  if (typeof currentPassword !== 'string' || !currentPassword.length) throw new Error('auth/missing-password');
  const auth = firebaseService.getAuth();
  const user = auth.currentUser;
  const assertCurrent = () => {
    if (!isCurrent() || !user?.email || auth.currentUser !== user || user.uid !== expectedActorUid ||
        authorizationService.getCurrentProfile()?.uid !== expectedActorUid || !canResetTarget(target)) {
      throw new Error('reset/session-changed');
    }
  };
  busy = true;
  try {
    assertCurrent();
    // Verify the same administrator in an isolated, non-persistent Auth instance.
    // Reauthenticating the primary Auth changes its token and can restart the
    // enterprise Firestore listener while the directory operation is in progress.
    let proofApp = null;
    let proofAuth = null;
    let token;
    try {
      proofApp = initializeApp(
        firebaseService.getApp().options,
        `nlos-admin-proof-${crypto.randomUUID()}`
      );
      proofAuth = initializeAuth(proofApp, { persistence: inMemoryPersistence });
      const credential = await signInWithEmailAndPassword(proofAuth, user.email, currentPassword);
      currentPassword = '';
      assertCurrent();
      if (credential.user.uid !== expectedActorUid || credential.user.email !== user.email) {
        throw new Error('auth/user-mismatch');
      }
      token = await credential.user.getIdToken();
      assertCurrent();
    } catch (error) {
      if (isResetCredentialError(error)) throw new Error('reset/invalid-admin-password');
      throw error;
    } finally {
      currentPassword = '';
      if (proofAuth) {
        try { await signOut(proofAuth); } catch { /* local in-memory session only */ }
      }
      if (proofApp) {
        try { await deleteApp(proofApp); } catch { /* do not mask original result */ }
      }
    }
    assertCurrent();
    let response, result;
    try {
      response = await fetch('/api/security/reset-password', {
        method: 'POST', cache: 'no-store', credentials: 'same-origin', redirect: 'error',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ targetUid: target.uid }),
      });
      result = await response.json();
    } catch {
      throw new Error('reset/uncertain');
    }
    if (!response.ok || result?.ok !== true) {
      throw new Error(allowedCodes.has(result?.code) ? result.code : 'reset/uncertain');
    }
    if (typeof result.temporaryPassword !== 'string' || !/^[A-Za-z0-9_-]{16}$/.test(result.temporaryPassword)) {
      throw new Error('reset/uncertain');
    }
    if (!isCurrent() || auth.currentUser !== user || authorizationService.getCurrentProfile()?.uid !== expectedActorUid || !authorizationService.canResetPassword(target)) {
      throw new Error('reset/result-unavailable');
    }
    return result.temporaryPassword;
  } finally {
    currentPassword = '';
    busy = false;
  }
}
console.log("ready")