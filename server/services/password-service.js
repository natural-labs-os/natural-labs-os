/** Natural Labs OS — controlled password reset pilot. Server only. */
import { randomBytes, randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirebaseAdminServices } from './firebase-admin-service.js';
import { AuthorizationError, requirePasswordResetAuthorization } from './authorization-service.js';

export function assertResetPilot(targetUid) {
  if (process.env.VITE_APP_ENV !== 'development' ||
      process.env.VERCEL_ENV !== 'preview' ||
      process.env.VERCEL_GIT_COMMIT_REF !== 'feature' ||
      !process.env.PASSWORD_RESET_TEST_UID) {
    throw new AuthorizationError(404, 'NOT_FOUND');
  }
  if (targetUid !== process.env.PASSWORD_RESET_TEST_UID) {
    throw new AuthorizationError(403, 'FORBIDDEN');
  }
}

export async function resetPassword(req, targetUid) {
  assertResetPilot(targetUid);
  const services = getFirebaseAdminServices();
  const { auth, firestore } = services;
  const ref = firestore.collection('users').doc(targetUid);
  const operationId = randomUUID();
  // 96 bits of entropy, exactly 16 base64url characters; no persisted plaintext.
  const password = randomBytes(12).toString('base64url');
  // All Firestore authorization reads are transactionally consistent with the lock.
  // No Authentication mutation occurs inside a retryable transaction.
  const actorUid = await firestore.runTransaction(async transaction => {
    const { actor, target } = await requirePasswordResetAuthorization(req, targetUid, {
      ...services, transaction, requireRecentAuth: true,
    });
    // This pilot is deliberately restricted to disposable operational accounts.
    if (target.role !== 'operator') throw new AuthorizationError(403, 'FORBIDDEN');
    if (target.security.mustChangePassword !== false || target.security.passwordResetOperation) {
      throw new AuthorizationError(409, 'RESET_ALREADY_PENDING');
    }
    transaction.update(ref, {
      'security.mustChangePassword': true,
      'security.passwordResetOperation': { id: operationId, state: 'pending', actorUid: actor.uid, startedAt: FieldValue.serverTimestamp() },
    });
    return actor.uid;
  });
  // Never unlock automatically on failure: Auth and Firestore are not atomic.
  try {
    // Recheck authorization after taking the lock, before the irreversible write.
    const { actor, target } = await requirePasswordResetAuthorization(req, targetUid, {
      ...services, requireRecentAuth: true,
    });
    if (actor.uid !== actorUid || target.role !== 'operator' ||
        target.security.mustChangePassword !== true ||
        target.security.passwordResetOperation?.id !== operationId ||
        target.security.passwordResetOperation?.state !== 'pending') {
      throw new Error('Reset lock changed');
    }
    await auth.updateUser(targetUid, { password });
    await auth.revokeRefreshTokens(targetUid);
    await firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      const security = snapshot.data()?.security;
      if (security?.passwordResetOperation?.id !== operationId || security.passwordResetOperation.state !== 'pending' || security.mustChangePassword !== true) throw new Error('Reset lock changed');
      transaction.update(ref, {
        'security.passwordResetAt': FieldValue.serverTimestamp(),
        'security.passwordResetBy': actorUid,
        'security.passwordResetOperation.state': 'ready',
        'security.passwordResetOperation.completedAt': FieldValue.serverTimestamp(),
      });
    });
    return password;
  } catch {
    // A failed final commit may be ambiguous. Preserve the lock in all cases.
    try {
      await firestore.runTransaction(async transaction => {
        const security = (await transaction.get(ref)).data()?.security;
        if (security?.passwordResetOperation?.id === operationId && security.passwordResetOperation.state === 'pending') {
          transaction.update(ref, { 'security.passwordResetOperation.state': 'failed', 'security.passwordResetOperation.failedAt': FieldValue.serverTimestamp() });
        }
      });
    } catch { /* pending remains blocked */ }
    console.error('[Natural Labs OS] Reset incomplete; administrative recovery required.');
    throw new AuthorizationError(503, 'RESET_RECOVERY_REQUIRED');
  }
}
