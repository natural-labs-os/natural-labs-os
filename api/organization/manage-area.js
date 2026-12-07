import { AuthorizationError } from '../../server/services/authorization-service.js';
import { manageArea } from '../../server/services/area-service.js';
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method !== 'POST') { res.setHeader('Allow','POST'); return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'}); }
  try { return res.status(200).json({ok:true,area:await manageArea(req)}); }
  catch(error) {
    if(error instanceof AuthorizationError) return res.status(error.status).json({ok:false,code:error.code});
    if(error?.code === 6 || error?.code === 'already-exists') return res.status(409).json({ok:false,code:'AREA_CODE_EXISTS'});
    if(error?.code === 10 || error?.code === 'aborted') return res.status(409).json({ok:false,code:'AREA_CHANGED'});
    return res.status(503).json({ok:false,code:'BACKEND_UNAVAILABLE'});
  }
}
