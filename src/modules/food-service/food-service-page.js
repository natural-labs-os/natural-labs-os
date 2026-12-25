import { foodRequest,foodError } from '../../services/food-service.js';
import { downloadSummary } from './food-summary.js';
import '../../styles/pages/food-service-page.scss';
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;};
const button=(txt,cb,primary=false)=>{const n=el('button',txt,`btn btn--${primary?'primary':'secondary'}`);n.type='button';n.addEventListener('click',cb);return n;};
const panel=(title,...children)=>{const n=el('section',null,'card food-panel');n.append(el('h2',title,'card__title'),...children);return n;};
const label=(txt,input)=>{const n=el('label',null,'food-field');n.append(el('span',txt),input);return n;};
const input=(type,value='')=>{const n=el('input',null,'form-input');n.type=type;n.value=value;return n;};
const option=(v,t)=>{const n=el('option',t);n.value=v;return n;};
const select=()=>el('select',null,'form-select');
const fmtDate=d=>d?new Date(d+'T12:00:00-06:00').toLocaleDateString('es-GT',{timeZone:'America/Guatemala',dateStyle:'full'}):'—';
const fmtTime=n=>new Date(n).toLocaleTimeString('es-GT',{timeZone:'America/Guatemala',hour:'numeric',minute:'2-digit'});
const statusName={scheduled:'Programado',open:'Pedidos abiertos',closed:'Pedidos cerrados',cancelled:'Servicio suspendido'};
const orderText=o=>o?.status==='confirmed'?o.dishName:o?.status==='declined'?'No desea almuerzo':'Pendiente';
export function renderFoodPage(){const page=el('section',null,'food-page animate-fade-up');page.append(el('h1','Alimentación'),el('p','Cargando servicio…'));return page;}
export function mountFoodPage(page){
  const drafts=new Map();let searchText='',filterValue='all';
  let stopped=false,busy=false,access=null,wid=new URLSearchParams(window.location.search).get('warehouse')??'',ctx=null,last='',timer=null,modal=null,editing=false,sequence=0;
  const notice=el('p',null,'food-notice');notice.setAttribute('role','status');
  const main=el('div',null,'food-content');const header=el('header',null,'food-toolbar');const warehouse=select();warehouse.setAttribute('aria-label','Bodega');
  const refreshButton=button('Actualizar',()=>void refresh(true));header.append(el('h1','Alimentación'),warehouse,refreshButton);page.replaceChildren(header,notice,main);
  function message(t,error=false){notice.textContent=t;notice.classList.toggle('form-field__error',error);const alert=modal?.querySelector('[data-food-dialog-error]');if(alert)alert.textContent=error?t:'';}
  function closeModal(){if(modal){modal.close();modal.remove();modal=null;editing=false;}}
  function dialog(title,content){closeModal();const d=el('dialog',null,'modal food-dialog');const body=el('div',null,'modal__panel');const h=el('header',null,'modal__header');const titleNode=el('h2',title,'modal__title');titleNode.id='food-dialog-title';d.setAttribute('aria-labelledby',titleNode.id);h.append(titleNode,button('Cerrar',closeModal));const b=el('div',null,'modal__body food-dialog-body');const error=el('p',null,'form-field__error');error.dataset.foodDialogError='';error.setAttribute('role','alert');b.append(error,content);body.append(h,b);d.append(body);page.append(d);modal=d;editing=true;d.addEventListener('cancel',e=>{e.preventDefault();closeModal();});d.showModal();return d;}
  async function refresh(force=false){
    if(stopped||busy||editing)return;const seq=++sequence;
    try{
      if(!access||force){access=await foodRequest('access');if(stopped||seq!==sequence)return;const ids=access.warehouses.map(w=>w.id);if(!ids.includes(wid)){wid=ids[0]??'';last='';ctx=null;}warehouse.replaceChildren(...access.warehouses.map(w=>option(w.id,w.name)));warehouse.value=wid;warehouse.hidden=ids.length<=1;}
      if(!wid){main.replaceChildren(panel('Sin servicio de alimentación',el('p','No tienes una bodega con alimentación autorizada.')));return;}
      const target=wid;const data=await foodRequest('context',{warehouseId:target});if(stopped||seq!==sequence||target!==wid||busy)return;ctx=data;
      const key=JSON.stringify({...data,now:0});if(force||key!==last){last=key;render();}
    }catch(e){if(!stopped&&seq===sequence){ctx=null;last='';main.replaceChildren(panel('Servicio no disponible',el('p',foodError(e))));message(foodError(e),true);}}
  }
  async function mutate(action,payload){if(busy||!ctx)return;busy=true;++sequence;refreshButton.disabled=true;warehouse.disabled=true;page.setAttribute('aria-busy','true');message('Procesando…');
    try{await foodRequest(action,{warehouseId:wid,sessionId:ctx.session?.sessionId,...payload});if(stopped)return;closeModal();editing=false;message('Cambios guardados.');last='';}
    catch(e){if(!stopped)message(foodError(e),true);}
    finally{busy=false;refreshButton.disabled=false;warehouse.disabled=false;page.removeAttribute('aria-busy');if(!stopped&&!editing)await refresh(true);}
  }
  warehouse.addEventListener('change',()=>{closeModal();editing=false;wid=warehouse.value;ctx=null;last='';main.replaceChildren(el('p','Cargando…'));void refresh(true);});
  function orderPicker(person,existing){
    const box=el('div',null,'food-stack'),group=select();group.append(option('','Seleccionar platillo'));
    const choices=new Map();for(const m of ctx.menus.filter(m=>m.orderable!==false)){for(const d of m.dishes){const k=`${m.providerId}:${d.id}`;choices.set(k,{providerId:m.providerId,dishId:d.id});group.append(option(k,`${d.name} — ${m.providerName}`));}}
    group.append(option('declined','No deseo almuerzo'));if(existing)group.value=existing.status==='declined'?'declined':`${existing.providerId}:${existing.dishId}`;
    box.append(el('p',`Pedido de ${person.name}`),label('Selección',group),button('Confirmar pedido',()=>{if(!group.value){message('Selecciona un platillo o indica que no deseas almuerzo.',true);return;}void mutate('order',{employeeId:person.uid,status:group.value==='declined'?'declined':'confirmed',...(choices.get(group.value)??{})});},true));dialog('Registrar almuerzo',box);
  }
  function summary(m){const box=el('div',null,'food-stack');const total=m.dishes.reduce((n,d)=>n+(d.count??0),0);box.append(el('p',`${m.providerName} · ${fmtDate(ctx.session.serviceDate)}`));for(const d of m.dishes){const r=el('div',null,'food-line');r.append(el('span',d.name),el('strong',String(d.count??0)));box.append(r);}box.append(el('strong',`Total: ${total} almuerzos`),button('Descargar imagen PNG',()=>downloadSummary(m,ctx.session.serviceDate,access.warehouses.find(w=>w.id===wid)?.name??wid),true));dialog('Resumen de pedidos',box);}
  function menuEditor(existing, inline=false){
    const box=el('div',null,'food-stack');const rows=el('div',null,'food-stack food-dish-editor');
    const key=`${wid}:${ctx.session.sessionId}`;
    const remember=()=>{if(inline)drafts.set(key,[...rows.querySelectorAll('input')].map(n=>n.value));};
    function add(name=''){if(rows.children.length>=12)return;const r=el('div',null,'food-dish-row');const f=input('text',name);f.maxLength=100;f.placeholder='Nombre del platillo';f.setAttribute('aria-label','Nombre del platillo');f.addEventListener('input',remember);r.append(f,button('Quitar',()=>{if(rows.children.length>1){r.remove();remember();}}));rows.append(r);}
    for(const name of existing?.dishes.map(d=>d.name)??drafts.get(key)??['',''])add(name);
    const actions=el('div',null,'food-actions');const publish=button('Publicar menú',()=>{const dishes=[...rows.querySelectorAll('input')].map(n=>n.value.trim());if(!dishes.every(Boolean)){message('Completa todos los platillos.',true);return;}void mutate('publish',{dishes});},true);
    publish.disabled=ctx.session.status!=='open';actions.append(button('+ Agregar platillo',()=>{add();remember();}),publish);
    box.append(el('p','Agrega las opciones de almuerzo disponibles.','food-muted'),rows,actions);
    if(publish.disabled)box.append(el('p',`Podrás publicar a partir de las ${fmtTime(ctx.session.opensAt)}. El borrador se conserva mientras permanezcas en esta pantalla.`,'food-muted'));
    if(inline)return box;dialog(existing?'Editar menú':'Crear menú',box);
  }
  function settings(){
    const s=ctx.settings,box=el('div',null,'food-stack');const enabled=input('checkbox');enabled.checked=s.enabled;const pids=[];
    if(ctx.role==='owner'){
      box.append(label('Habilitar alimentación',enabled),el('h3','Proveedoras autorizadas'));const providerGrid=el('div',null,'food-provider-grid');box.append(providerGrid);
      const all=new Map(ctx.availableProviders.map(p=>[p.uid,p.name]));for(const uid of s.providerIds)if(!all.has(uid))all.set(uid,`Cuenta no activa (${uid})`);
      for(const [uid,name] of all){const c=input('checkbox');c.checked=s.providerIds.includes(uid);pids.push([uid,c]);providerGrid.append(label(name,c));}
    }
    const opens=input('time',s.opensAt),closes=input('time',s.closesAt);const times=el('div',null,'food-two food-times');times.append(label('Apertura de pedidos',opens),label('Cierre de pedidos',closes));box.append(el('h3','Horario de recepción'),times,el('h3','Días de entrega de almuerzos'));const dayGrid=el('div',null,'food-days');box.append(dayGrid);
    const days=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'].map((day,i)=>{const c=input('checkbox');c.checked=s.serviceDays.includes(i);dayGrid.append(label(day,c));return c;});
    const exceptions=el('div',null,'food-stack');box.append(el('h3','Excepciones de entrega'),exceptions);
    function add(e={date:'',enabled:false,reason:''}){if(exceptions.children.length>=60)return;const r=el('div',null,'food-exception');const dt=input('date',e.date),en=input('checkbox');en.checked=e.enabled;const reason=input('text',e.reason);reason.maxLength=160;const op=input('time',e.opensAt??''),cl=input('time',e.closesAt??'');r.append(label('Fecha de almuerzo',dt),label('Habilitar excepcionalmente',en),label('Motivo',reason),label('Apertura excepcional (opcional)',op),label('Cierre excepcional (opcional)',cl),button('Quitar excepción',()=>r.remove()));r.read=()=>({date:dt.value,enabled:en.checked,reason:reason.value,...(op.value||cl.value?{opensAt:op.value,closesAt:cl.value}:{})});exceptions.append(r);}
    for(const e of s.exceptions)add(e);box.append(button('Agregar excepción',()=>add()));
    const confirm=input('checkbox');box.append(label('Confirmo si estos cambios suspenden, cierran o reabren una jornada vigente',confirm));
    box.append(button('Guardar configuración',()=>void mutate('settings',{settings:{enabled:enabled.checked,providerIds:ctx.role==='owner'?pids.filter(([,c])=>c.checked).map(([uid])=>uid):s.providerIds,opensAt:opens.value,closesAt:closes.value,serviceDays:days.map((c,i)=>c.checked?i:-1).filter(i=>i>=0),exceptions:[...exceptions.children].map(r=>r.read())},confirmCancellation:confirm.checked}),true));dialog('Configuración de alimentación',box);
  }
  function render(){
    if(!ctx)return;const blocks=[],s=ctx.session,open=s?.status==='open';const heading=el('div',null,'food-service-header');
    heading.append(el('p',s?`Almuerzos para ${fmtDate(s.serviceDate)}`:'No hay almuerzos programados'),el('strong',s?statusName[s.status]:'Servicio sin jornada vigente',`food-status food-status--${s?.status??'scheduled'}`));
    if(s)heading.append(el('p',`Recepción: ${fmtTime(s.opensAt)} – ${fmtTime(s.closesAt)}`));else if(ctx.window.reason)heading.append(el('p',ctx.window.reason));
    if(ctx.canManage)heading.append(button('Configuración',settings));
    if(ctx.canManage&&open)heading.append(button('Cerrar pedidos',()=>{const b=el('div',null,'food-stack');b.append(el('p','Se bloquearán las nuevas solicitudes y modificaciones.'),button('Confirmar cierre',()=>void mutate('close',{confirm:true}),true));dialog('Cerrar pedidos',b);}));
    if(ctx.canManage&&s&&s.serviceDate<new Date(ctx.now-21600000).toISOString().slice(0,10)&&!open)heading.append(button('Descartar jornada anterior',()=>{const b=el('div',null,'food-stack');b.append(el('p','Los datos temporales se eliminarán definitivamente de la operación activa.'),button('Confirmar eliminación',()=>void mutate('reset',{confirm:true}),true));dialog('Descartar jornada',b);}));
    blocks.push(panel('Servicio de almuerzos',heading));
    if(ctx.role==='external-provider'){
      const m=ctx.menus[0];if(!m){blocks.push(panel('Preparar menú',...(s&&['scheduled','open'].includes(s.status)?[menuEditor(null,true)]:[el('p','No hay una jornada disponible para publicar.','food-muted')])));}
      else {const items=m.dishes.map(d=>{const r=el('div',null,'food-line');r.append(el('span',d.name),el('strong',`${d.count??0} pedidos`));return r;});const total=m.dishes.reduce((n,d)=>n+(d.count??0),0);blocks.push(panel('Pedidos recibidos',el('strong',`${total} almuerzos`,'food-total'),...items,button('Ver resumen',()=>summary(m),true),...(open&&total===0?[button('Editar menú',()=>menuEditor(m))]:[])));}
    }else if(ctx.role!=='owner'){
      const b=el('div',null,'food-stack');b.append(el('p',`Mi pedido: ${orderText(ctx.ownOrder)}`));
      if(open){for(const m of ctx.menus.filter(m=>m.orderable!==false)){const sub=el('div',null,'food-menu-options');sub.append(el('h3',m.providerName));for(const d of m.dishes){sub.append(button(d.name,()=>orderPicker({uid:ctx.uid,name:'Mi almuerzo'},{status:'confirmed',providerId:m.providerId,dishId:d.id})));}b.append(sub);}b.append(button('Seleccionar o modificar pedido',()=>orderPicker({uid:ctx.uid,name:'Mi almuerzo'},ctx.ownOrder),true));}
      blocks.push(panel('Mi almuerzo',b));
    }
    if(ctx.canManage||ctx.canDelegate){
      const orders=ctx.orders, confirmed=orders.filter(o=>o.status==='confirmed').length, declined=orders.filter(o=>o.status==='declined').length;const pending=ctx.staff.filter(p=>!orders.some(o=>o.employeeId===p.uid)).length;
      const metrics=el('div',null,'food-metrics');for(const [name,n] of [['Confirmados',confirmed],['Pendientes',pending],['Sin almuerzo',declined],['Personal activo',ctx.staff.length]]){const m=el('div',null,'food-metric');m.dataset.metric=name;m.append(el('span',name),el('strong',String(n)));metrics.append(m);}blocks.push(panel('Supervisión de bodega',metrics));
      const prov=el('div',null,'food-stack');for(const m of ctx.menus){const r=el('div',null,'food-line');r.append(el('span',`${m.providerName} — ${m.dishes.reduce((n,d)=>n+(d.count??0),0)} almuerzos`),button('Resumen',()=>summary(m)));prov.append(r);}if(!ctx.menus.length)prov.append(el('p','No hay menús publicados.'));const secondary=el('div',null,'food-two');secondary.append(panel('Proveedoras',prov));blocks.push(secondary);
      const areas=new Map();for(const p of ctx.staff){const keys=p.areaIds.length?p.areaIds:['Sin área'];for(const k of keys){const v=areas.get(k)??{total:0,answered:0};v.total++;if(orders.some(o=>o.employeeId===p.uid))v.answered++;areas.set(k,v);}}const areaBox=el('div',null,'food-stack');for(const [k,v] of areas){const r=el('div',null,'food-line');r.append(el('span',ctx.areaNames?.[k]??k),el('strong',`${v.answered}/${v.total}`));const progress=el('progress',null,'food-progress');progress.max=v.total;progress.value=v.answered;progress.setAttribute('aria-label',`Participación ${k}`);areaBox.append(r,progress);}secondary.append(panel('Participación por área',areaBox));
      const list=el('div',null,'food-stack'),search=input('search');search.placeholder='Buscar colaborador';const filter=select();filter.append(option('all','Todos'),option('pending','Pendientes'),option('answered','Respondidos'));const listRows=el('div',null,'food-people');search.value=searchText;filter.value=filterValue;
      function populate(){listRows.replaceChildren();for(const p of ctx.staff){const o=orders.find(x=>x.employeeId===p.uid);if(!p.name.toLowerCase().includes(search.value.toLowerCase())||(filter.value==='pending'&&o)||(filter.value==='answered'&&!o))continue;const r=el('div',null,'food-line');r.classList.add('food-person');r.append(el('strong',p.name),el('span',orderText(o),`food-order-status food-order-status--${o?.status??'pending'}`));if(open&&ctx.canDelegate)r.append(button(o?'Editar':'Pedir',()=>orderPicker(p,o)));listRows.append(r);}for(const o of orders.filter(x=>!ctx.staff.some(p=>p.uid===x.employeeId))){if(!o.employeeName.toLowerCase().includes(search.value.toLowerCase())||filter.value==='pending')continue;listRows.append(el('p',`${o.employeeName} — ${orderText(o)} (asignación modificada)`));}}
      search.addEventListener('input',()=>{searchText=search.value;populate();});filter.addEventListener('change',()=>{filterValue=filter.value;populate();});const filters=el('div',null,'food-filters');filters.append(search,filter);list.append(filters,listRows);populate();blocks.push(panel('Colaboradores',list));
    }
    main.replaceChildren(...blocks);
  }
  void refresh(true);timer=setInterval(()=>void refresh(false),15000);
  return ()=>{stopped=true;++sequence;clearInterval(timer);closeModal();};
}
