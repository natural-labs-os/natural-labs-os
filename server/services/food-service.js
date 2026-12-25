/** Natural Labs OS — temporary lunch operations. Server only. */
import { createHash } from 'node:crypto';
import { requireActor, AuthorizationError } from './authorization-service.js';
import { getFirebaseAdminServices } from './firebase-admin-service.js';
import { ROLES } from '../../src/config/roles-config.js';
const fail=(status,code)=>{throw new AuthorizationError(status,code);};
const assert=(condition,code='INVALID_REQUEST',status=400)=>{if(!condition)fail(status,code);};
const id=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\/\x00-\x1f]/.test(v)&&v!=='.'&&v!=='..'&&!/^__.*__$/.test(v);
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const time=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const internal=r=>[ROLES.WAREHOUSE_MANAGER,ROLES.AREA_MANAGER,ROLES.OPERATOR].includes(r);
const owner=a=>a.role===ROLES.OWNER;
const provider=a=>a.role===ROLES.EXTERNAL_PROVIDER;
const permitted=(a,p)=>a.role===ROLES.WAREHOUSE_MANAGER&&a.permissions?.includes(p);
const manage=a=>owner(a)||permitted(a,'food-service.manage');
const delegate=a=>permitted(a,'food-service.delegate-orders');
const LOCK='foodOrderLocks', SETTINGS='foodSettings', SESSIONS='foodSessions';
export const MAX_ORDERS=220, MAX_PROVIDERS=20, MAX_DISHES=12;
export const defaults=()=>({enabled:false,providerIds:[],opensAt:'16:00',closesAt:'18:00',serviceDays:[1,2,3,4,5],exceptions:[]});
const data=s=>s.exists?s.data():null;
export function localDate(now){return new Date(now-6*3600000).toISOString().slice(0,10);}
export function tomorrow(now){return new Date(Date.parse(localDate(now)+'T00:00:00Z')+86400000).toISOString().slice(0,10);}
export function windowFor(s,now){
  const day=localDate(now), serviceDate=tomorrow(now);
  const exception=s.exceptions.find(e=>e.date===serviceDate);
  const weekday=new Date(serviceDate+'T00:00:00Z').getUTCDay();
  const enabled=exception?.enabled??s.serviceDays.includes(weekday);
  const opensAt=Date.parse(day+'T'+(exception?.opensAt??s.opensAt)+':00-06:00');
  const closesAt=Date.parse(day+'T'+(exception?.closesAt??s.closesAt)+':00-06:00');
  return {serviceDate,enabled,reason:exception?.reason??'',opensAt,closesAt};
}
export function normalizeSettings(input,previous,actor,now){
  assert(input&&typeof input==='object'&&!Array.isArray(input));
  const out={...previous};
  if(owner(actor)){
    assert(typeof input.enabled==='boolean'&&Array.isArray(input.providerIds)&&input.providerIds.length<=MAX_PROVIDERS&&input.providerIds.every(id)&&new Set(input.providerIds).size===input.providerIds.length);
    out.enabled=input.enabled;out.providerIds=input.providerIds;
  }
  assert(time(input.opensAt)&&time(input.closesAt)&&input.opensAt<input.closesAt,'INVALID_SCHEDULE');
  assert(Array.isArray(input.serviceDays)&&input.serviceDays.length<=7&&input.serviceDays.every(x=>Number.isInteger(x)&&x>=0&&x<=6)&&new Set(input.serviceDays).size===input.serviceDays.length,'INVALID_SCHEDULE');
  assert(Array.isArray(input.exceptions)&&input.exceptions.length<=60,'INVALID_SCHEDULE');
  const dates=new Set();
  out.exceptions=input.exceptions.map(e=>{
    assert(e&&date(e.date)&&!dates.has(e.date)&&typeof e.enabled==='boolean'&&typeof e.reason==='string'&&e.reason.length<=160,'INVALID_SCHEDULE');dates.add(e.date);
    assert((e.opensAt==null&&e.closesAt==null)||(time(e.opensAt)&&time(e.closesAt)&&e.opensAt<e.closesAt),'INVALID_SCHEDULE');
    return {date:e.date,enabled:e.enabled,reason:e.reason.trim(),...(e.opensAt!=null?{opensAt:e.opensAt,closesAt:e.closesAt}:{})};
  }).filter(e=>e.date>=localDate(now));
  out.opensAt=input.opensAt;out.closesAt=input.closesAt;out.serviceDays=input.serviceDays;
  return out;
}
const lockId=(uid,day)=>createHash('sha256').update(JSON.stringify([uid,day])).digest('hex');
function effective(session,now){return session.cancelled?'cancelled':now<session.opensAt?'scheduled':now>=session.closesAt?'closed':'open';}
function safeMenu(m){return {providerId:m.providerId,providerName:m.providerName,dishes:m.dishes};}
function summary(m,orders){return {...safeMenu(m),dishes:m.dishes.map(d=>({...d,count:orders.filter(o=>o.status==='confirmed'&&o.providerId===m.providerId&&o.dishId===d.id).length}))};}
const cleanPerson=(uid,p)=>({uid,name:p.displayName,areaIds:p.areaIds??[]});
function ensureOpen(s,now){assert(s&&effective(s,now)==='open','ORDERS_CLOSED',409);}
function sameSession(input,s){assert(s&&input.sessionId===s.sessionId,'SESSION_CHANGED',409);}
function assertWarehouse(a,w,s){assert(w?.status==='active','WAREHOUSE_INACTIVE',409);assert(owner(a)||(provider(a)?s.enabled&&s.providerIds.includes(a.uid):a.warehouseId===w.id),'FORBIDDEN',403);}
function sessionFor(w,win){return {warehouseId:w,sessionId:`${w}:${win.serviceDate}`,serviceDate:win.serviceDate,opensAt:win.opensAt,closesAt:win.closesAt,cancelled:false};}
export async function foodOperation(req,services=getFirebaseAdminServices()){
  const input=req.body;assert(input&&typeof input==='object'&&!Array.isArray(input));
  const action=input.action;assert(['access','context','settings','publish','order','close','reset'].includes(action));
  const db=services.firestore;
  return db.runTransaction(async tx=>{
    const a=await requireActor(req,{...services,transaction:tx}); const now=Date.now();
    const settingRef=w=>db.collection(SETTINGS).doc(w);
    const sessionRef=w=>db.collection(SESSIONS).doc(w);
    if(action==='access'){
      let warehouses=[];
      if(owner(a)){const q=await tx.get(db.collection('warehouses'));warehouses=q.docs.map(d=>({id:d.id,name:d.data().name,status:d.data().status})).filter(w=>w.status==='active');}
      else if(provider(a)){
        const q=await tx.get(db.collection(SETTINGS).where('providerIds','array-contains',a.uid));
        for(const d of q.docs){if(!d.data().enabled)continue;const w=data(await tx.get(db.collection('warehouses').doc(d.id)));if(w?.status==='active')warehouses.push({id:d.id,name:w.name});}
      }else if(internal(a.role)){
        const s=data(await tx.get(settingRef(a.warehouseId)));if(s?.enabled){const w=data(await tx.get(db.collection('warehouses').doc(a.warehouseId)));if(w?.status==='active')warehouses=[{id:a.warehouseId,name:w.name}];}
      }
      return {role:a.role,uid:a.uid,canManage:manage(a),canDelegate:delegate(a),warehouses};
    }
    const wid=input.warehouseId;assert(id(wid));
    const w=data(await tx.get(db.collection('warehouses').doc(wid)));
    const sr=settingRef(wid), rr=sessionRef(wid);
    const s=data(await tx.get(sr))??defaults();
    assertWarehouse(a,w?{...w,id:wid}:null,s);
    const old=data(await tx.get(rr));
    const menuCol=rr.collection('menus'),orderCol=rr.collection('orders');
    const [menuSnap,orderSnap]=await Promise.all([tx.get(menuCol),tx.get(orderCol)]);
    const menus=menuSnap.docs.map(d=>d.data()), orders=orderSnap.docs.map(d=>d.data());
    const win=windowFor(s,now);
    // A previous lunch remains available until the next eligible order window.
    const rollover=!!old&&old.serviceDate<win.serviceDate&&(old.serviceDate<localDate(now)||(old.serviceDate===localDate(now)&&s.enabled&&win.enabled&&now>=win.opensAt));
    const active=rollover?null:old;
    const current=active??(s.enabled&&win.enabled?sessionFor(wid,win):null);
    const cm=rollover?[]:menus, co=rollover?[]:orders;
    async function purge(){
      const locks=await Promise.all(orderSnap.docs.map(d=>tx.get(db.collection(LOCK).doc(lockId(d.id,old.serviceDate)))));
      for(const d of menuSnap.docs)tx.delete(d.ref);
      for(const d of orderSnap.docs)tx.delete(d.ref);
      for(const l of locks)if(l.exists&&l.data().sessionId===old.sessionId)tx.delete(l.ref);
    }
    if(action==='settings'){
      assert(manage(a),'FORBIDDEN',403);
      const next=normalizeSettings(input.settings,s,a,now);
      for(const uid of next.providerIds.filter(uid=>!s.providerIds.includes(uid))){const p=data(await tx.get(db.collection('users').doc(uid)));assert(p?.role===ROLES.EXTERNAL_PROVIDER&&p.status==='active','PROVIDER_INVALID',409);}
      const hasCurrent=old&&old.serviceDate>=localDate(now)&&(menus.length||orders.length);
      if(hasCurrent){assert(next.enabled&&s.providerIds.every(uid=>next.providerIds.includes(uid)),'ACTIVE_ORDERS_EXIST',409);}
      // The configured window for tomorrow can change only while orders are still open.
      const nextWin=windowFor(next,now);
      if(old&&old.serviceDate===nextWin.serviceDate&&!rollover){
        if(!nextWin.enabled){assert(input.confirmCancellation===true||(!menus.length&&!orders.length),'CONFIRM_CANCELLATION',409);tx.set(rr,{...old,cancelled:true,closesAt:Math.min(old.closesAt,now)});}
        else if(!old.cancelled&&effective(old,now)!=='closed'){
          assert(nextWin.closesAt>now||input.confirmCancellation===true,'CONFIRM_CANCELLATION',409);
          tx.set(rr,{...old,opensAt:nextWin.opensAt,closesAt:nextWin.closesAt});
        }else if(nextWin.closesAt>now&&(nextWin.closesAt!==win.closesAt||nextWin.opensAt!==win.opensAt||!win.enabled)){
          assert(input.confirmCancellation===true,'CONFIRM_CANCELLATION',409);
          tx.set(rr,{...old,cancelled:false,opensAt:nextWin.opensAt,closesAt:nextWin.closesAt});
        }
      }
      tx.set(sr,{...next,updatedBy:a.uid,updatedAt:now});return {saved:true};
    }
    assert(s.enabled||owner(a),'FOOD_DISABLED',403);
    if(action==='context'){
      let staff=[],availableProviders=[],areaNames={};
      if(manage(a)||delegate(a)){
        const users=await tx.get(db.collection('users').where('warehouseId','==',wid));
        staff=users.docs.filter(d=>internal(d.data().role)&&d.data().status==='active').map(d=>cleanPerson(d.id,d.data()));
        const areas=await tx.get(db.collection('areas').where('warehouseId','==',wid));areaNames=Object.fromEntries(areas.docs.map(d=>[d.id,d.data().name]));
        // Include outstanding orders belonging to transferred/inactive staff in totals, not as new eligible targets.
      }
      if(owner(a)){
        const ps=await tx.get(db.collection('users').where('role','==',ROLES.EXTERNAL_PROVIDER));availableProviders=ps.docs.filter(d=>d.data().status==='active').map(d=>({uid:d.id,name:d.data().displayName}));
      }
      const pids=new Set();
      for(const uid of s.providerIds){const p=data(await tx.get(db.collection('users').doc(uid)));if(p?.status==='active'&&p.role===ROLES.EXTERNAL_PROVIDER)pids.add(uid);}
      if(rollover){await purge();if(current&&now>=current.opensAt)tx.set(rr,current);else tx.delete(rr);}
      else if(!old&&current&&now>=current.opensAt)tx.set(rr,current);
      const session=current?{...current,status:effective(current,now)}:null;
      return {now,warehouseId:wid,role:a.role,uid:a.uid,canManage:manage(a),canDelegate:delegate(a),session,settings:manage(a)?s:undefined,availableProviders,window:win,
        menus:provider(a)?cm.filter(m=>m.providerId===a.uid).map(m=>summary(m,co)):cm.filter(m=>pids.has(m.providerId)||manage(a)||delegate(a)).map(m=>({...((manage(a)||delegate(a))?summary(m,co):safeMenu(m)),orderable:pids.has(m.providerId)})),
        ownOrder:internal(a.role)?co.find(o=>o.employeeId===a.uid)??null:null,
        staff,areaNames,orders:manage(a)||delegate(a)?co:[],
      };
    }
    assert(s.enabled,'FOOD_DISABLED',403);
    // Mutations must match the displayed generation; context refresh performs rollover.
    assert(!rollover,'SESSION_CHANGED',409);sameSession(input,current);
    if(action==='close'){
      assert(manage(a),'FORBIDDEN',403);ensureOpen(current,now);assert(input.confirm===true);tx.set(rr,{...current,closesAt:now});return {saved:true};
    }
    if(action==='reset'){
      assert(manage(a),'FORBIDDEN',403);assert(old&&old.serviceDate<localDate(now)&&effective(old,now)!=='open'&&input.confirm===true,'RESET_NOT_ALLOWED',409);
      await purge();tx.delete(rr);return {saved:true};
    }
    ensureOpen(current,now);assert(win.enabled&&current.serviceDate===win.serviceDate,'ORDERS_CLOSED',409);
    if(action==='publish'){
      assert(provider(a)&&s.providerIds.includes(a.uid),'FORBIDDEN',403);
      assert(Array.isArray(input.dishes)&&input.dishes.length>=1&&input.dishes.length<=MAX_DISHES&&input.dishes.every(x=>text(x,100)));
      const names=input.dishes.map(x=>x.trim());assert(new Set(names.map(x=>x.toLowerCase())).size===names.length);
      assert(!co.some(o=>o.status==='confirmed'&&o.providerId===a.uid),'MENU_HAS_ORDERS',409);
      const dishes=names.map((name,i)=>({id:`dish-${i+1}`,name}));
      tx.set(rr,current);tx.set(menuCol.doc(a.uid),{sessionId:current.sessionId,providerId:a.uid,providerName:a.displayName,dishes,publishedAt:now});return {saved:true};
    }
    if(action==='order'){
      assert(internal(a.role),'FORBIDDEN',403);
      const uid=input.employeeId??a.uid;assert(id(uid));assert(uid===a.uid||delegate(a),'FORBIDDEN',403);
      const p=uid===a.uid?a:data(await tx.get(db.collection('users').doc(uid)));
      assert(p?.status==='active'&&internal(p.role)&&p.warehouseId===wid,'FORBIDDEN',403);
      for(const aid of p.areaIds??[]){const area=data(await tx.get(db.collection('areas').doc(aid)));assert(area?.status==='active'&&area.warehouseId===wid,'FORBIDDEN',403);}
      assert(['confirmed','declined'].includes(input.status));
      const ref=orderCol.doc(uid), lr=db.collection(LOCK).doc(lockId(uid,current.serviceDate));
      const lock=data(await tx.get(lr));
      assert(!lock||lock.sessionId===current.sessionId,'ORDER_OTHER_WAREHOUSE',409);
      const existing=co.find(o=>o.employeeId===uid);
      assert(existing||co.length<MAX_ORDERS,'CAPACITY_REACHED',409);
      let m=null,d=null;
      if(input.status==='confirmed'){
        assert(id(input.providerId)&&id(input.dishId));m=cm.find(x=>x.providerId===input.providerId);d=m?.dishes.find(x=>x.id===input.dishId);
        assert(m&&d&&s.providerIds.includes(m.providerId),'MENU_UNAVAILABLE',409);
        const pr=data(await tx.get(db.collection('users').doc(m.providerId)));assert(pr?.status==='active'&&pr.role===ROLES.EXTERNAL_PROVIDER,'MENU_UNAVAILABLE',409);
      }
      tx.set(rr,current);tx.set(lr,{sessionId:current.sessionId,warehouseId:wid});
      tx.set(ref,{sessionId:current.sessionId,employeeId:uid,employeeName:p.displayName,warehouseId:wid,providerId:m?.providerId??null,dishId:d?.id??null,dishName:d?.name??null,status:input.status,createdBy:existing?.createdBy??a.uid,updatedBy:a.uid,createdAt:existing?.createdAt??now,updatedAt:now});return {saved:true};
    }
    fail(400,'INVALID_REQUEST');
  });
}
