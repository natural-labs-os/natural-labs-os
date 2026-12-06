/** Natural Labs OS — complete mandatory password change for the current user. */
import { AuthorizationError } from '../../server/services/authorization-service.js';
import { completePasswordChange } from '../../server/services/password-service.js';
import { authConfig } from '../../src/config/auth-config.js';
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED' }); }
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 2 || typeof body.currentPassword !== 'string' || !body.currentPassword.length || body.currentPassword.length > authConfig.password.maxLength || typeof body.newPassword !== 'string' || body.newPassword.length < authConfig.password.minLength || body.newPassword.length > authConfig.password.maxLength || body.currentPassword === body.newPassword) return res.status(400).json({ ok: false, code: 'INVALID_REQUEST' });
  try {
    await completePasswordChange(req, body.currentPassword, body.newPassword);
    return res.status(200).json({ ok: true });
  } catch (error) {
    if (error instanceof AuthorizationError) return res.status(error.status).json({ ok: false, code: error.code });
    console.error('[Natural Labs OS] Mandatory password change failed');
    return res.status(503).json({ ok: false, code: 'BACKEND_UNAVAILABLE' });
  }
}
