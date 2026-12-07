/** Natural Labs OS — Authorized area directory and mutations. */
import { collection, doc, getDocFromServer, getDocsFromServer, query, where } from 'firebase/firestore';
import { firebaseService } from './firebase-service.js';
import { authorizationService } from './authorization-service.js';
import { ROLES } from '../config/roles-config.js';
import { PERMISSIONS } from '../config/permissions-config.js';
import { normalizeArea, normalizeWarehouse } from '../config/organization-config.js';
import { normalizeAreaInput } from '../config/area-management-config.js';
function context() {
  const user = firebaseService.getAuth().currentUser;
  const profile = authorizationService.getCurrentProfile();
  if (!user || profile?.uid !== user.uid || !authorizationService.hasPermission(PERMISSIONS.AREAS_MANAGE)) throw new Error('FORBIDDEN');
  return {user, role: profile.role, warehouseId: profile.warehouseId};
}
function assertCurrent(before, isCurrent) {
  const now = context();
  if (!isCurrent() || now.user !== before.user || now.role !== before.role || now.warehouseId !== before.warehouseId) throw new Error('SESSION_CHANGED');
}
export async function listAreas(isCurrent = () => true) {
  const ctx = context();
  const db = firebaseService.getFirestore();
  const owner = ctx.role === ROLES.OWNER;
  const [areas, warehouses] = await Promise.all([
    getDocsFromServer(owner ? collection(db,'areas') : query(collection(db,'areas'),where('warehouseId','==',ctx.warehouseId))),
    owner ? getDocsFromServer(collection(db,'warehouses')) : getDocFromServer(doc(db,'warehouses',ctx.warehouseId)),
  ]);
  assertCurrent(ctx,isCurrent);
  let invalidCount = 0;
  function normalize(items, fn) {
    return items.flatMap(item => {try {return [fn(item.id,item.data())];} catch {invalidCount++; return [];}}).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  }
  return {areas:normalize(areas.docs,normalizeArea), warehouses:normalize(owner ? warehouses.docs : warehouses.exists() ? [warehouses] : [],normalizeWarehouse),invalidCount};
}
export async function saveArea(input,isCurrent = () => true) {
  const ctx = context();
  const data = normalizeAreaInput(input);
  const token = await ctx.user.getIdToken();
  assertCurrent(ctx,isCurrent);
  let response,result;
  try {
    response = await fetch('/api/organization/manage-area',{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)});
    result = await response.json();
  } catch {throw new Error('BACKEND_UNAVAILABLE');}
  assertCurrent(ctx,isCurrent);
  if (!response.ok || result?.ok !== true) throw new Error(result?.code || 'BACKEND_UNAVAILABLE');
  if (typeof result.area?.id !== 'string' || result.area.code !== data.code || (data.id && result.area.id !== data.id)) throw new Error('BACKEND_UNAVAILABLE');
  return result.area;
}
