/** Natural Labs OS — Read-only, Owner-only backend diagnostic. */
import { getFirebaseAdminServices } from '../../server/services/firebase-admin-service.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED' });
  }
  const authorization = req.headers.authorization;
  const match = typeof authorization === 'string' && /^Bearer ([^\s]+)$/i.exec(authorization);
  if (!match || match[1].length > 16384) return res.status(401).json({ ok: false, code: 'UNAUTHENTICATED' });
  try {
    const { auth, firestore } = getFirebaseAdminServices();
    let token;
    try {
      token = await auth.verifyIdToken(match[1], true);
    } catch (error) {
      if (['auth/argument-error','auth/invalid-id-token','auth/id-token-expired','auth/id-token-revoked','auth/user-disabled','auth/user-not-found'].includes(error?.code)) {
        return res.status(401).json({ ok: false, code: 'UNAUTHENTICATED' });
      }
      throw error;
    }
    const snapshot = await firestore.collection('users').doc(token.uid).get();
    const profile = snapshot.data();
    if (!profile || profile.status !== 'active' || profile.role !== 'owner' ||
        profile.security?.mustChangePassword !== false || token.auth_time <= (profile.security?.authTimeCutoff ?? 0) || typeof token.email !== 'string' ||
        profile.email !== token.email || profile.warehouseId !== null ||
        !Array.isArray(profile.areaIds) || profile.areaIds.length !== 0) {
      return res.status(403).json({ ok: false, code: 'FORBIDDEN' });
    }
    return res.status(200).json({ ok: true, authentication: true, firestore: true, authorized: true });
  } catch {
    // Never log credentials, tokens, or raw SDK errors.
    console.error('[Natural Labs OS] Backend health check failed');
    return res.status(503).json({ ok: false, code: 'BACKEND_UNAVAILABLE' });
  }
}
