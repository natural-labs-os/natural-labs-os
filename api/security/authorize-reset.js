/** Natural Labs OS — temporary read-only authorization diagnostic. */
import { AuthorizationError, requirePasswordResetAuthorization } from '../../server/services/authorization-service.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED' });
  }
  try {
    // Only the development deployment exposes this diagnostic.
    if (process.env.VITE_APP_ENV !== 'development') return res.status(404).json({ ok: false, code: 'NOT_FOUND' });
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || typeof body.targetUid !== 'string') return res.status(400).json({ ok: false, code: 'INVALID_REQUEST' });
    await requirePasswordResetAuthorization(req, body.targetUid);
    return res.status(200).json({ ok: true, authorized: true });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      if (process.env.VITE_APP_ENV === 'development' && error.status === 403) {
        console.warn('[Natural Labs OS] Reset authorization denied:', error.diagnosticReason ?? 'UNKNOWN');
      }
      return res.status(error.status).json({ ok: false, code: error.code });
    }
    console.error('[Natural Labs OS] Authorization diagnostic failed');
    return res.status(503).json({ ok: false, code: 'BACKEND_UNAVAILABLE' });
  }
}
