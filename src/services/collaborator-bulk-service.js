/** Natural Labs OS — bulk staff client. */
import { firebaseService } from './firebase-service.js';
import { authorizationService } from './authorization-service.js';
import { normalizeBulkRequest, BULK_ERRORS, INTERNAL_ROLES } from '../config/collaborator-bulk-config.js';
export function canBulkManage(profile,action) {
  if (action === 'activate') return authorizationService.canActivateCollaborator(profile);
  if (action === 'deactivate') return authorizationService.canDeactivateCollaborator(profile);
  return action === 'transfer' && (['owner','warehouse-manager'].includes(authorizationService.getCurrentProfile()?.role)) && profile.status === 'active' && INTERNAL_ROLES.includes(profile.role) && authorizationService.canUpdateCollaborator(profile);
}
export async function bulkManageCollaborators(input, actorUid, isCurrent = () => true) {
  const data = normalizeBulkRequest(input);
  const auth = firebaseService.getAuth();
  const user = auth.currentUser;
  const check = () => {
    if (!isCurrent() || !user || auth.currentUser !== user || user.uid !== actorUid || authorizationService.getCurrentProfile()?.uid !== actorUid) throw new Error('SESSION_CHANGED');
  };
  check();
  const token = await user.getIdToken();
  check();
  let response,result;
  try {
    response = await fetch('/api/collaborators/bulk-manage',{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)});
    result = await response.json();
  } catch {throw new Error('BACKEND_UNAVAILABLE');}
  check();
  if (!response.ok || result?.ok !== true) throw new Error(Object.hasOwn(BULK_ERRORS,result?.code) ? result.code : 'BACKEND_UNAVAILABLE');
  if (result.count !== data.targets.length || typeof result.operationId !== 'string' || !result.operationId) throw new Error('BACKEND_UNAVAILABLE');
  return {count:result.count,operationId:result.operationId};
}
