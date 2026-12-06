/** Natural Labs OS — public registration using a confidential invitation token. */
import { RegistrationError, registerCollaborator } from '../../server/services/registration-service.js';
import { isValidInvitationToken } from '../../src/config/invitation-config.js';
import { authConfig } from '../../src/config/auth-config.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED' });
  }
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 2 ||
      !isValidInvitationToken(body.token) || typeof body.password !== 'string' ||
      body.password.length > authConfig.password.maxLength) {
    return res.status(400).json({ ok: false, code: 'invitation/invalid-data' });
  }
  try {
    const result = await registerCollaborator(body.token, body.password);
    return res.status(200).json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof RegistrationError) return res.status(error.status).json({ ok: false, code: error.code });
    console.error('[Natural Labs OS] Registration outcome unavailable.');
    return res.status(503).json({ ok: false, code: 'invitation/registration-incomplete' });
  }
}
