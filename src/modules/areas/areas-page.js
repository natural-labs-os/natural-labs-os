/** Natural Labs OS — Centralized area management. */
import { listAreas, saveArea } from '../../services/area-service.js';
import { areaVersion } from '../../config/area-management-config.js';
import { getOrganizationStatusLabel } from '../../config/organization-config.js';
import { authorizationService } from '../../services/authorization-service.js';
import { ROLES } from '../../config/roles-config.js';
import { createModal } from '../../components/modal.js';
const messages = {
  AREA_CODE_EXISTS:'El código ya existe. Utiliza otro.', AREA_CHANGED:'El área cambió. Actualiza el directorio e intenta nuevamente.',
  AREA_HAS_COLLABORATORS:'Hay colaboradores activos asignados. Reasígnalos o desactívalos antes.', AREA_HAS_INVITATIONS:'Hay invitaciones pendientes vinculadas. Resuélvelas antes.',
  WAREHOUSE_INACTIVE:'La bodega está inactiva.', WAREHOUSE_NOT_FOUND:'La bodega no existe.', AREA_NOT_FOUND:'El área no existe.',
  INVALID_AREA_NAME:'Introduce un nombre válido (máximo 120 caracteres).',INVALID_AREA_CODE:'Código inválido: usa de 2 a 30 letras, números o guiones.',INVALID_AREA_DESCRIPTION:'La descripción supera el límite.',
  AREA_VERSION_UNAVAILABLE:'No se dispone de una versión válida del área.', FORBIDDEN:'No tienes autorización.', 'permission-denied':'No tienes autorización.', SESSION_CHANGED:'La sesión cambió.', BACKEND_UNAVAILABLE:'No se pudo confirmar la operación. Actualiza antes de reintentar.',
};
const message = e => messages[e?.message] || 'No se pudo completar la operación.';
const el = (tag,text,cls) => {const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const searchable = v => String(v??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es');
export function renderAreasPage() {
  const page=el('section',undefined,'warehouses-page animate-fade-up');
  page.innerHTML=`<div class="form"><header class="warehouse-toolbar"><div class="form-field"><h1>Áreas</h1><p>Gestión de áreas por bodega.</p></div><button class="btn btn--primary" data-new type="button" disabled>Nueva área</button></header>
  <p data-success class="form-field__success" role="status" hidden></p>
  <section class="warehouse-metrics" aria-label="Resumen de áreas">${[['Total áreas','total'],['Activas','active'],['Inactivas','inactive']].map(([label,key])=>`<article class="card warehouse-metric"><div><p class="card__subtitle">${label}</p><strong data-metric="${key}">—</strong></div></article>`).join('')}</section>
  <section class="card"><header class="card__header"><h2 class="card__title">Directorio de áreas</h2></header><div class="card__body form"><div class="warehouse-filters">
  <div class="form-field"><label for="area-search" class="form-field__label">Buscar</label><input id="area-search" type="search" class="form-input" placeholder="Nombre o código"></div>
  <div class="form-field"><label for="area-filter-status" class="form-field__label">Estado</label><select id="area-filter-status" class="form-select"><option value="">Todos</option><option value="active">Activas</option><option value="inactive">Inactivas</option></select></div>
  <div class="form-field" data-warehouse-filter><label for="area-filter-warehouse" class="form-field__label">Bodega</label><select id="area-filter-warehouse" class="form-select"></select></div><button type="button" class="btn btn--secondary" data-refresh>Actualizar</button></div>
  <p data-error class="form-field__error" role="alert" hidden></p><div class="warehouse-table-wrap" role="region" aria-label="Directorio de áreas" tabindex="0"><table class="warehouse-table"><thead><tr><th>Área</th><th>Bodega</th><th>Descripción</th><th>Estado</th><th>Acciones</th></tr></thead><tbody data-list></tbody></table></div><p data-count role="status" class="form-field__hint"></p></div></section>
  <dialog class="modal warehouse-modal" data-dialog aria-labelledby="area-dialog-title"><div class="modal__panel"><header class="modal__header"><h2 id="area-dialog-title" class="modal__title"></h2></header><div class="modal__body"><form class="form" data-form>
  <div class="form-field"><label for="area-warehouse" class="form-field__label">Bodega</label><select id="area-warehouse" name="warehouseId" class="form-select" required></select></div>
  <div class="form-row form-row--two"><div class="form-field"><label for="area-name" class="form-field__label">Nombre</label><input id="area-name" name="name" class="form-input" maxlength="120" required></div><div class="form-field"><label for="area-code" class="form-field__label">Código</label><input id="area-code" name="code" class="form-input" maxlength="30" required><p class="form-field__hint">Único en la empresa. No se modifica después de crear.</p></div></div>
  <div class="form-field"><label for="area-description" class="form-field__label">Descripción</label><textarea id="area-description" name="description" class="form-textarea" maxlength="1000" rows="3"></textarea></div><p data-form-error class="form-field__error" role="alert" hidden></p><div class="form-actions"><button type="button" class="btn btn--secondary" data-cancel>Cancelar</button><button type="submit" class="btn btn--primary" data-save>Guardar</button></div></form></div></div></dialog></div>`;
  return page;
}
export function mountAreasPage(page) {
  const $=s=>page.querySelector(s), list=$('[data-list]'), dialog=$('[data-dialog]'), form=$('[data-form]'), fields=form.elements, filter=$('#area-filter-warehouse');
  const owner=authorizationService.getCurrentProfile()?.role===ROLES.OWNER;
  if(!owner) $('[data-warehouse-filter]').hidden=true;
  let areas=[],warehouses=[],editing=null,disposed=false,busy=false,ready=false,opener=null,invalidCount=0,confirmation=null;
  const current=()=>!disposed&&page.isConnected;
  function notice(selector,text=''){const n=$(selector);n.textContent=text;n.hidden=!text;}
  function options(select,items,all=false){select.replaceChildren();if(all)select.add(new Option('Todas',''));for(const w of items)select.add(new Option(w.name,w.id));}
  function controls(){ $('[data-new]').disabled=busy||!ready||!warehouses.some(w=>w.status==='active'); $('[data-refresh]').disabled=busy; $('[data-save]').disabled=busy; $('[data-cancel]').disabled=busy; for(const b of list.querySelectorAll('button'))b.disabled=busy||!ready; }
  function render(){
    const search=searchable($('#area-search').value),status=$('#area-filter-status').value;
    const visible=areas.filter(a=>(!filter.value||!owner||a.warehouseId===filter.value)&&(!status||a.status===status)&&searchable(a.name+' '+a.code).includes(search));
    list.replaceChildren();
    for(const a of visible){const tr=el('tr'), identity=el('td');identity.append(el('strong',a.name),el('p',a.code,'card__subtitle'));const state=el('td');state.append(el('span',getOrganizationStatusLabel(a.status),'badge '+(a.status==='active'?'badge--success':'badge--neutral')));const actions=el('td',undefined,'warehouse-actions');for(const [label,fn] of [['Editar',()=>open(a)], [a.status==='active'?'Desactivar':'Activar',()=>toggle(a)]]){const b=el('button',label,'btn btn--secondary');b.type='button';b.addEventListener('click',fn);actions.append(b);}tr.append(identity,el('td',warehouses.find(w=>w.id===a.warehouseId)?.name||a.warehouseId),el('td',a.description||'—'),state,actions);list.append(tr);}
    if(!visible.length){const tr=el('tr'),td=el('td',busy?'Cargando…':'No hay áreas para mostrar.','warehouse-empty');td.colSpan=5;tr.append(td);list.append(tr);}
    for(const k of ['total','active','inactive'])$(`[data-metric="${k}"]`).textContent=ready?String(k==='total'?areas.length:areas.filter(a=>a.status===k).length):'—';
    $('[data-count]').textContent=ready?`${visible.length} de ${areas.length} áreas${invalidCount?` · ${invalidCount} registros inválidos omitidos`:''}`:''; controls();
  }
  async function refresh(){if(busy||!current())return;busy=true;ready=false;areas=[];notice('[data-error]');render();try{const data=await listAreas(current);if(!current())return;({areas,warehouses,invalidCount}=data);const previous=filter.value;options(filter,warehouses,true);if([...filter.options].some(o=>o.value===previous))filter.value=previous;ready=true;}catch(e){if(current())notice('[data-error]',message(e));}finally{busy=false;if(current())render();}}
  function open(a=null){if(busy||!ready)return;editing=a;opener=document.activeElement;form.reset();notice('[data-form-error]');options(fields.warehouseId,a?warehouses.filter(w=>w.id===a.warehouseId):warehouses.filter(w=>w.status==='active'));fields.warehouseId.disabled=!!a||!owner;fields.code.disabled=!!a;if(a){if(!fields.warehouseId.options.length)fields.warehouseId.add(new Option(a.warehouseId,a.warehouseId));fields.warehouseId.value=a.warehouseId;fields.name.value=a.name;fields.code.value=a.code;fields.description.value=a.description;}$('#area-dialog-title').textContent=a?'Editar área':'Nueva área';dialog.showModal();fields.name.focus();}
  function close(){if(!busy&&dialog.open)dialog.close();}
  dialog.addEventListener('close',()=>{if(opener?.isConnected)opener.focus();});dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  async function persist(data,inForm=false){busy=true;controls();notice(inForm?'[data-form-error]':'[data-error]');notice('[data-success]');try{await saveArea(data,current);if(!current())return;busy=false;if(inForm)close();notice('[data-success]','Área guardada correctamente.');await refresh();}catch(e){if(current())notice(inForm?'[data-form-error]':'[data-error]',message(e));}finally{busy=false;if(current())controls();}}
  form.addEventListener('submit',e=>{e.preventDefault();if(busy||!ready)return;try{const data={name:fields.name.value,code:fields.code.value,description:fields.description.value,warehouseId:fields.warehouseId.value,status:editing?.status||'active'};if(editing)Object.assign(data,{id:editing.id,expectedVersion:areaVersion(editing)});void persist(data,true);}catch(err){notice('[data-form-error]',message(err));}});
  async function toggle(a){if(busy||!ready)return;const status=a.status==='active'?'inactive':'active';busy=true;controls();try{confirmation=createModal({title:status==='active'?'Activar área':'Desactivar área',description:`${a.name}: ${status==='active'?'se habilitará para asignaciones.':'se bloquearán nuevas asignaciones. Se comprobarán las dependencias.'}`,variant:'confirmation',confirmLabel:'Confirmar',cancelLabel:'Cancelar'});const answer=await confirmation.open();if(answer!=='confirmed'||!current())return;await persist({id:a.id,expectedVersion:areaVersion(a),name:a.name,code:a.code,description:a.description,warehouseId:a.warehouseId,status});}catch(e){if(current())notice('[data-error]',message(e));}finally{confirmation?.destroy();confirmation=null;busy=false;if(current())controls();}}
  $('[data-new]').addEventListener('click',()=>open());$('[data-refresh]').addEventListener('click',refresh);$('[data-cancel]').addEventListener('click',close);$('#area-search').addEventListener('input',render);$('#area-filter-status').addEventListener('change',render);filter.addEventListener('change',render);void refresh();
  return ()=>{disposed=true;confirmation?.destroy();if(dialog.open)dialog.close();};
}
