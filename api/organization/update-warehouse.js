/** Natural Labs OS — Owner-only warehouse update endpoint. */
import { AuthorizationError } from '../../server/services/authorization-service.js';
import { updateWarehouse } from '../../server/services/warehouse-service.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED' });
  }
  try {
    const warehouse = await updateWarehouse(req);
    return res.status(200).json({ ok: true, warehouse });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return res.status(error.status).json({ ok: false, code: error.code });
    }
    // Firestore may exhaust transaction retries under contention. Do not retry blindly.
    if (error?.code === 10 || error?.code === 'aborted') {
      return res.status(409).json({ ok: false, code: 'WAREHOUSE_CHANGED' });
    }
    console.error('[Natural Labs OS] Warehouse update request failed');
    return res.status(503).json({ ok: false, code: 'BACKEND_UNAVAILABLE' });
  }
}
