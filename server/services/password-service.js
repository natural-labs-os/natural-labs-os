/** Natural Labs OS — administrative password recovery. Server only. */
import { randomBytes, randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirebaseAdminServices } from './firebase-admin-service.js';
import { AuthorizationError, requirePasswordResetAuthorization } from './authorization-service.js';

export async function resetPassword(req, targetUid) {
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
    const operation = target.security.passwordResetOperation;
    if (operation && !['ready', 'failed'].includes(operation.state)) {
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
    if (actor.uid !== actorUid ||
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

/** Complete a mandatory change using a fresh proof of the current password.
 * The caller cannot choose a target UID. Neither password is persisted.
 */
export async function completePasswordChange(req, currentPassword, newPassword) {
  const { auth, firestore } = getFirebaseAdminServices();
  const header = req.headers.authorization;
  const match = typeof header === 'string' && /^Bearer ([^\s]+)$/i.exec(header);
  if (!match || match[1].length > 16384) throw new AuthorizationError(401, 'UNAUTHENTICATED');
  let token;
  try { token = await auth.verifyIdToken(match[1], true); }
  catch (e) {
    if (['auth/argument-error','auth/invalid-id-token','auth/id-token-expired','auth/id-token-revoked','auth/user-disabled','auth/user-not-found'].includes(e?.code)) throw new AuthorizationError(401, 'UNAUTHENTICATED');
    throw e;
  }
  const ref = firestore.collection('users').doc(token.uid);
  const account = await auth.getUser(token.uid);
  if (account.disabled || !account.email || account.email !== token.email) throw new AuthorizationError(403, 'FORBIDDEN');
  // Prove knowledge of the current password through Firebase, not a client flag.
  const apiKey = process.env.VITE_FIREBASE_API_KEY;
  if (!apiKey) throw new Error('Missing Firebase API configuration');
  const profile = (await ref.get()).data();
  const original = profile?.security?.passwordResetOperation;
  if (profile?.status !== 'active' || profile.email !== account.email || profile.security?.mustChangePassword !== true || original?.state !== 'ready') throw new AuthorizationError(409, 'CHANGE_NOT_READY');
  const proof = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: account.email, password: currentPassword, returnSecureToken: true }),
    signal: AbortSignal.timeout(10000), redirect: 'error', cache: 'no-store',
  });
  const verified = await proof.json();
  if (!proof.ok) {
    if (['INVALID_PASSWORD','INVALID_LOGIN_CREDENTIALS','EMAIL_NOT_FOUND','USER_DISABLED'].includes(verified?.error?.message)) throw new AuthorizationError(400, 'INVALID_CURRENT_PASSWORD');
    if (proof.status === 429 || verified?.error?.message === 'TOO_MANY_ATTEMPTS_TRY_LATER') throw new AuthorizationError(429, 'TOO_MANY_ATTEMPTS');
    throw new Error('Password verification unavailable');
  }
  const proofToken = await auth.verifyIdToken(verified.idToken, true);
  if (proofToken.uid !== token.uid || proofToken.email !== account.email || proofToken.firebase?.sign_in_provider !== 'password') throw new AuthorizationError(403, 'FORBIDDEN');
  const id = original.id;
  await firestore.runTransaction(async tx => {
    const data = (await tx.get(ref)).data();
    if (data?.status !== 'active' || data.email !== account.email || data.security?.mustChangePassword !== true || data.security.passwordResetOperation?.state !== 'ready' || data.security.passwordResetOperation.id !== id) throw new AuthorizationError(409, 'CHANGE_NOT_READY');
    tx.update(ref, { 'security.passwordResetOperation.state': 'changing', 'security.passwordResetOperation.changeStartedAt': FieldValue.serverTimestamp() });
  });
  try {
    await auth.updateUser(token.uid, { password: newPassword });
    await auth.revokeRefreshTokens(token.uid);
    const updated = await auth.getUser(token.uid);
    // Reject all tokens authenticated on or before the completion second.
    const cutoff = Math.max(Math.floor(Date.now() / 1000), Math.floor(Date.parse(updated.tokensValidAfterTime) / 1000) || 0);
    await firestore.runTransaction(async tx => {
      const data = (await tx.get(ref)).data();
      if (data?.status !== 'active' || data.email !== account.email || data.security?.mustChangePassword !== true || data.security.passwordResetOperation?.id !== id || data.security.passwordResetOperation.state !== 'changing') throw new Error('Change lock changed');
      tx.update(ref, { 'security.mustChangePassword': false, 'security.passwordChangedAt': FieldValue.serverTimestamp(), 'security.authTimeCutoff': cutoff, 'security.passwordResetOperation': FieldValue.delete() });
    });
  } catch {
    try { await firestore.runTransaction(async tx => {
      const security = (await tx.get(ref)).data()?.security;
      if (security?.passwordResetOperation?.id === id && security.passwordResetOperation.state === 'changing') tx.update(ref, { 'security.passwordResetOperation.state': 'failed', 'security.passwordResetOperation.failedAt': FieldValue.serverTimestamp() });
    }); } catch { /* lock remains closed */ }
    throw new AuthorizationError(503, 'RESET_RECOVERY_REQUIRED');
  }
}
