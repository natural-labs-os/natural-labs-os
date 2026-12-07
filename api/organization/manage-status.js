import { AuthorizationError } from '../../server/services/authorization-service.js';
import { manageOrganizationStatus } from '../../server/services/organization-status-service.js';
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.method !== 'POST') {res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
  try {return res.status(200).json({ok:true,result:await manageOrganizationStatus(req)});}
  catch(e) {
    if (e instanceof AuthorizationError) return res.status(e.status).json({ok:false,code:e.code});
    if (e?.code === 10 || e?.code === 'aborted') return res.status(409).json({ok:false,code:'ENTITY_CHANGED'});
    return res.status(503).json({ok:false,code:'BACKEND_UNAVAILABLE'});
  }
}
