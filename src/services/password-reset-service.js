/** Natural Labs OS — client for the administrative password reset. */
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { firebaseService } from './firebase-service.js';
import { authService } from './auth-service.js';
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
    try {
      await reauthenticateWithCredential(
        user,
        EmailAuthProvider.credential(user.email, currentPassword)
      );
    } catch (error) {
      // Only known error codes are handled; never log credentials or SDK payloads.
      if (isResetCredentialError(error)) {
        throw new Error('reset/invalid-admin-password');
      }
      throw error;
    } finally {
      currentPassword = '';
    }
    assertCurrent();
    const token = await authService.getIdToken(true);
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
