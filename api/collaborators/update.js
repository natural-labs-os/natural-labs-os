/** Natural Labs OS — authenticated individual collaborator update. */
import { AuthorizationError } from '../../server/services/authorization-service.js';
import { updateCollaborator } from '../../server/services/collaborator-update-service.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED' });
  }
  try {
    return res.status(200).json({ ok: true, ...await updateCollaborator(req) });
  } catch (error) {
    if (error instanceof AuthorizationError) return res.status(error.status).json({ ok: false, code: error.code });
    if (error?.code === 10 || error?.code === 'aborted') return res.status(409).json({ ok: false, code: 'TARGET_CHANGED' });
    console.error('[Natural Labs OS] Individual collaborator update failed');
    return res.status(503).json({ ok: false, code: 'BACKEND_UNAVAILABLE' });
  }
}
