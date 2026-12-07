import { firebaseService } from './firebase-service.js';
import { authorizationService } from './authorization-service.js';
export async function organizationStatus(input,isCurrent=()=>true) {
  const auth=firebaseService.getAuth(), user=auth.currentUser, profile=authorizationService.getCurrentProfile();
  function check(){if(!isCurrent()||!user||auth.currentUser!==user||profile?.uid!==user.uid||authorizationService.getCurrentProfile()?.uid!==user.uid)throw new Error('SESSION_CHANGED');}
  check();const token=await user.getIdToken();check();
  let response,data;
  try {response=await fetch('/api/organization/manage-status',{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(input)});data=await response.json();}catch{throw new Error('BACKEND_UNAVAILABLE');}
  check();if(!response.ok||data?.ok!==true||data.result?.id!==input.id)throw new Error(data?.code||'BACKEND_UNAVAILABLE');
  return data.result;
}
