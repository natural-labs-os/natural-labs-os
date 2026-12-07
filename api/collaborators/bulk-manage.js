/** Natural Labs OS — authenticated atomic staff operations. */
import { AuthorizationError } from '../../server/services/authorization-service.js';
import { bulkManageCollaborators } from '../../server/services/collaborator-bulk-service.js';
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.method !== 'POST') {res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
  try {return res.status(200).json({ok:true,...await bulkManageCollaborators(req)});}
  catch(error) {
    if (error instanceof AuthorizationError) return res.status(error.status).json({ok:false,code:error.code});
    if (error?.code === 10 || error?.code === 'aborted') return res.status(409).json({ok:false,code:'TARGET_CHANGED'});
    console.error('[Natural Labs OS] Bulk collaborator request failed');
    return res.status(503).json({ok:false,code:'BACKEND_UNAVAILABLE'});
  }
}
