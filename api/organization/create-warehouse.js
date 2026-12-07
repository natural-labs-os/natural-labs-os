/** Natural Labs OS — Owner-only warehouse creation endpoint. */
import { AuthorizationError } from '../../server/services/authorization-service.js';
import { createWarehouse } from '../../server/services/warehouse-service.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED' });
  }
  try {
    const warehouse = await createWarehouse(req);
    return res.status(201).json({ ok: true, warehouse });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return res.status(error.status).json({ ok: false, code: error.code });
    }
    // A competing transaction may fail at the create precondition rather than
    // retry. ALREADY_EXISTS is a definite conflict, not an unknown result.
    if (error?.code === 6 || error?.code === 'already-exists') {
      return res.status(409).json({ ok: false, code: 'WAREHOUSE_CODE_EXISTS' });
    }
    console.error('[Natural Labs OS] Warehouse creation request failed');
    return res.status(503).json({ ok: false, code: 'BACKEND_UNAVAILABLE' });
  }
}
