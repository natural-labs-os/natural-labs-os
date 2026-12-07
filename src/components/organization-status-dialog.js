import { createModal } from './modal.js';
import { organizationStatus } from '../services/organization-status-service.js';
const messages={DEPENDENCIES_EXIST:'Las dependencias cambiaron. Actualiza y resuelve los registros vinculados.',ENTITY_CHANGED:'El registro cambió. Actualiza el directorio.',ENTITY_NOT_FOUND:'El registro ya no existe.',ENTITY_INVALID:'El registro no es válido.',WAREHOUSE_INACTIVE:'Activa primero la bodega correspondiente.',FORBIDDEN:'No tienes autorización.',ACTOR_PERMISSION_MISSING:'No tienes el permiso requerido.',SESSION_CHANGED:'La sesión cambió.',BACKEND_UNAVAILABLE:'No se pudo confirmar la operación. Actualiza antes de reintentar.'};
export const organizationStatusError=e=>messages[e?.message]||'No se pudo gestionar el estado. Actualiza el directorio.';
export async function confirmOrganizationStatus(kind,entity,version,isCurrent,setModal=()=>{}) {
  const result=await organizationStatus({kind,id:entity.id,action:'inspect'},isCurrent);
  if(result.version!==version||result.status!==entity.status)throw new Error('ENTITY_CHANGED');
  const status=entity.status==='active'?'inactive':'active', d=result.dependencies;
  const blocked=status==='inactive'&&Boolean(d.activeAreas||d.activeUsers||d.pendingInvitations);
  const content=document.createElement('div');content.className='form';
  const p=text=>{const n=document.createElement('p');n.textContent=text;content.append(n);};
  if(kind==='warehouse')p(`Áreas activas: ${d.activeAreas}`);
  p(`Colaboradores activos: ${d.activeUsers}`);p(`Colaboradores inactivos: ${d.inactiveUsers}`);p(`Invitaciones pendientes: ${d.pendingInvitations}`);
  p(blocked?'Resuelve las dependencias desde Colaboradores, Invitaciones y Áreas antes de desactivar.':'No se modificarán automáticamente colaboradores, invitaciones ni otras entidades.');
  const modal=createModal({title:`${status==='active'?'Activar':'Desactivar'} ${kind==='warehouse'?'bodega':'área'}`,description:entity.name,content,variant:blocked?'warning':'confirmation',confirmLabel:blocked?'Entendido':'Confirmar',cancelLabel:blocked?null:'Cancelar'});
  setModal(modal);
  try {if(await modal.open()!=='confirmed'||blocked||!isCurrent())return false;}finally{modal.destroy();setModal(null);}
  await organizationStatus({kind,id:entity.id,action:'change',status,expectedVersion:version},isCurrent);
  return true;
}
