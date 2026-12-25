import { firebaseService } from './firebase-service.js';
export async function foodRequest(action,payload={}){
  const auth=firebaseService.getAuth(),user=auth.currentUser;
  if(!user)throw new Error('UNAUTHENTICATED');
  const token=await user.getIdToken();
  if(auth.currentUser!==user)throw new Error('SESSION_CHANGED');
  const response=await fetch('/api/food-service',{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action,...payload})});
  const result=await response.json();
  if(auth.currentUser!==user)throw new Error('SESSION_CHANGED');
  if(!response.ok||!result.ok)throw new Error(result.code??'BACKEND_UNAVAILABLE');
  return result.data;
}
const messages={FORBIDDEN:'No tienes autorización.',FOOD_DISABLED:'Alimentación deshabilitada.',SESSION_CHANGED:'La jornada cambió. Actualiza e inténtalo nuevamente.',ORDERS_CLOSED:'La recepción de pedidos está cerrada.',INVALID_SCHEDULE:'Revisa los horarios, días y excepciones.',INVALID_REQUEST:'Revisa los datos ingresados.',PROVIDER_INVALID:'La proveedora debe tener un perfil externo activo.',ACTIVE_ORDERS_EXIST:'Hay menús o pedidos vigentes. Resuelve la jornada antes de retirar el servicio o una proveedora.',CONFIRM_CANCELLATION:'Confirma expresamente la suspensión o el cierre de la jornada.',MENU_HAS_ORDERS:'Ya existen pedidos para este menú; no puede modificarse.',MENU_UNAVAILABLE:'El platillo ya no está disponible.',ORDER_OTHER_WAREHOUSE:'Ya existe una respuesta para esta fecha en otra bodega. Comunícate con el encargado.',CAPACITY_REACHED:'Se alcanzó el límite temporal de pedidos de esta bodega.',RESET_NOT_ALLOWED:'Solo se pueden descartar jornadas de días anteriores.',BACKEND_UNAVAILABLE:'No se pudo confirmar la operación. Actualiza antes de reintentar.',WAREHOUSE_INACTIVE:'Bodega inactiva.'};
export const foodError=e=>messages[e?.message]??'No se pudo completar la operación.';
