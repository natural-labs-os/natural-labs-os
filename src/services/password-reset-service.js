/** Natural Labs OS — client for the restricted administrative reset pilot. */
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { firebaseService } from './firebase-service.js';
import { authService } from './auth-service.js';
import { authorizationService } from './authorization-service.js';

const pilotUid = import.meta.env.VITE_PASSWORD_RESET_TEST_UID;
const allowedCodes = new Set(['UNAUTHENTICATED', 'RECENT_LOGIN_REQUIRED', 'FORBIDDEN', 'NOT_FOUND', 'INVALID_REQUEST', 'RESET_ALREADY_PENDING', 'RESET_RECOVERY_REQUIRED', 'BACKEND_UNAVAILABLE', 'METHOD_NOT_ALLOWED']);
let busy = false;

export function isResetPilotTarget(target) {
  return import.meta.env.VITE_APP_ENV === 'development' &&
    typeof pilotUid === 'string' && pilotUid.length > 0 &&
    target?.uid === pilotUid && target.role === 'operator' &&
    target.status === 'active' && target.security?.mustChangePassword === false &&
    authorizationService.canResetPassword(target);
}

export async function resetCollaboratorPassword(target, currentPassword, expectedActorUid, isCurrent = () => true) {
  if (busy) throw new Error('reset/busy');
  if (!isResetPilotTarget(target)) throw new Error('FORBIDDEN');
  if (typeof currentPassword !== 'string' || !currentPassword.length) throw new Error('auth/missing-password');
  const auth = firebaseService.getAuth();
  const user = auth.currentUser;
  const assertCurrent = () => {
    if (!isCurrent() || !user?.email || auth.currentUser !== user || user.uid !== expectedActorUid ||
        authorizationService.getCurrentProfile()?.uid !== expectedActorUid || !isResetPilotTarget(target)) {
      throw new Error('reset/session-changed');
    }
  };
  busy = true;
  try {
    assertCurrent();
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
    currentPassword = '';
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
