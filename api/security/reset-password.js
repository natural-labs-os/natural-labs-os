/** Natural Labs OS — Preview-only password reset pilot. */
import { AuthorizationError } from '../../server/services/authorization-service.js';
import { resetPassword } from '../../server/services/password-service.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED' });
  }
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || typeof body.targetUid !== 'string' ||
      body.targetUid.length < 1 || body.targetUid.length > 128 ||
      body.targetUid.includes('/') || body.targetUid === '.' || body.targetUid === '..' ||
      /^__.*__$/.test(body.targetUid) || body.targetUid.trim() !== body.targetUid) {
    return res.status(400).json({ ok: false, code: 'INVALID_REQUEST' });
  }
  try {
    const temporaryPassword = await resetPassword(req, body.targetUid);
    return res.status(200).json({ ok: true, temporaryPassword });
  } catch (error) {
    if (error instanceof AuthorizationError) return res.status(error.status).json({ ok: false, code: error.code });
    console.error('[Natural Labs OS] Password reset request failed');
    return res.status(503).json({ ok: false, code: 'BACKEND_UNAVAILABLE' });
  }
}
