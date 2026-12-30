import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {connectFreshIsolatedPlan} from '../src/plan-fresh-entry.mjs';
import {scheduleData} from '../src/travel-store.mjs';
import {domainItems} from '../src/plan-vnext-domains.mjs';
import {EMPTY_SLOT_MASK,markSlot} from '../src/plan-vnext-stay.mjs';
const projectId='demo-tripoh-g2-003',group='1'.repeat(48),other='2'.repeat(48);
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787')throw Error('emulator only');
let env;
const ref=(f,...p)=>db.doc(f,...p),item=(f,t,k)=>ref(f,'planVNextTrips',t,'items',k);
const trip={groupId:group,name:'fresh',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-02-01',people:2,status:'계획중',plan:{schema:1,destinations:[{id:'kr',countryCode:'KR',zone:'Asia/Seoul',city:'서울'}],visits:[{id:'v',destinationId:'kr',order:0,state:'planned',start:'2027-01-01',end:'2027-02-01'}]}};
const sched={day:3,time:'09:00',place:'일정',category:'관광',budgetCategory:'기타',budget:0,visitId:'v',destinationId:'kr',manualMins:15,manualKm:10};
const plan={morning:'09:00',evening:'20:00',locked:EMPTY_SLOT_MASK,completed:EMPTY_SLOT_MASK};
const stay={id:'hotel',segmentId:'v',kind:'stay',archived:false,type:'hotel',name:'숙소',checkin:'2027-01-02',checkout:'2027-01-16',checkinTime:'15:00',checkoutTime:'11:00',people:2,rooms:1,amount:100,currency:'KRW',memo:'SECRET HOTEL',room:'SECRET ROOM',stayPlan:plan};
const booking={id:'book',segmentId:'v',kind:'reservation',archived:false,type:'transport',state:'booked',payment:'partial',amount:0,currency:'KRW',reference:'PUBLIC123',memo:'SECRET BOOK',cancelDate:'2027-01-01',cancelTime:'13:00',cancelZone:'Asia/Seoul'};
const transport={id:'train',segmentId:'v',kind:'transport',archived:false,type:'train',departure:{destinationId:'kr',date:'2027-01-02',time:'11:00'},arrival:{destinationId:'kr',date:'2027-01-02',time:'14:00'},reservationId:'book',operator:'Private',serviceNumber:'SECRET TRAIN',details:{},memo:'SECRET MOVE'};
const waypoint={id:'stop',segmentId:'v',kind:'waypoint',waypointKind:'visit',archived:false,name:'경유',address:'',lat:null,lng:null,date:'2027-01-03',time:'09:00',scheduleId:'n_one',memo:'SECRET WAY'};
const client=(t,uid='master')=>{const email=uid+'@example.test',f=env.authenticatedContext(uid,{email,email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore();const session=async()=>({uid,role:uid==='master'?'master':'member',email,groupId:uid==='out'?other:group,memberId:(uid==='out'?'4':'3').repeat(48)});const store=connectFreshIsolatedPlan({db,f,session,randomId:()=>t});return {f,store,api:store.planVNext};};
const admin=async fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
const create=async t=>{let a=client(t);assert.equal(await a.store.createTrip(trip),t);return a;};
const save=(a,t,records,rev,op='op'+rev)=>a.api.saveDomains(t,{records,expectedRevision:rev,opId:op});
before(async()=>{env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh.rules','utf8')}});await env.clearFirestore();await admin(async f=>{await db.setDoc(ref(f,'system','master'),{uid:'master'});for(const g of [group,other])await db.setDoc(ref(f,'groups',g),{name:'fixture'});for(const [u,g,n] of [['member',group,'3'],['out',other,'4']])await db.setDoc(ref(f,'members',u+'@example.test'),{email:u+'@example.test',uid:u,groupId:g,memberId:n.repeat(48),active:true,name:u});});});
after(async()=>env?.cleanup());
test('G3-005-01 fresh atomic creation, no marker or migration, member create and duplicate denied',async()=>{const t='fresh1',a=await create(t),m=client('illegal','member');await assert.rejects(()=>m.store.createTrip(trip));await assert.rejects(()=>a.store.createTrip(trip));assert.equal((await a.store.listTrips()).find(r=>r.id===t).name,'fresh');assert.equal((await m.store.listTrips()).find(r=>r.id===t).name,'fresh');assert.equal((await client('none','out').store.listTrips()).length,0);await admin(async f=>{assert.equal((await db.getDoc(ref(f,'planAuthorities',t))).exists(),false);assert.equal((await db.getDoc(ref(f,'planVNextTrips',t))).data().rev,0);});await assertFails(db.setDoc(ref(a.f,'planVNextTrips','orphan'),{schema:'tripoh-plan-v2',rev:0,op:'fresh',closed:false}));await assertFails(db.setDoc(ref(a.f,'trips','orphan'),(({plan,...x})=>x)(trip)));});
test('G3-005-02 no fallback/direct old schedule writes, negative buffer and date validation',async()=>{const t='fresh2',a=await create(t);await admin(f=>db.setDoc(ref(f,'trips',t,'schedules','old'),scheduleData(sched)));await assertFails(db.getDoc(ref(a.f,'trips',t,'schedules','old')));await assertFails(db.setDoc(ref(a.f,'trips',t,'schedules','bad'),scheduleData(sched)));for(const k of ['durationMinutes','bufferMinutes']){await assert.rejects(()=>a.api.saveSchedule(t,{expectedRevision:0,opId:'bad'+k,scheduleId:'n_one',input:{...sched,[k]:5}}));await assert.rejects(()=>a.api.commit(t,{expectedRevision:0,opId:'raw'+k,items:{n_one:{kind:'single',row:{...scheduleData(sched),[k]:5}}}}));}await assert.rejects(()=>a.api.saveSchedule(t,{expectedRevision:0,opId:'bad-date',scheduleId:'n_one',input:{...sched,day:33}}));assert.equal((await a.api.readPlan(t)).revision,0);});
test('G3-005-03 14 nights, generated slots, resize and locked/complete protection, 15 nights denied',async()=>{const t='fresh3',a=await create(t);await save(a,t,[stay],0);let r=await a.api.readDomains(t,{includePrivate:true});assert.equal(r.rows.length,28);const short={...stay,checkout:'2027-01-10'};await save(a,t,[short],1);assert.equal((await a.api.readDomains(t)).rows.length,16);await save(a,t,[stay],2);const locked={...stay,stayPlan:{...plan,locked:markSlot(plan.locked,'d1m'),completed:markSlot(plan.completed,'d1e')}};await save(a,t,[locked],3);await assert.rejects(()=>save(a,t,[short],4));await assert.rejects(()=>save(a,t,[stay],4));const long={...stay,id:'over',checkout:'2027-01-17'};await assert.rejects(()=>save(a,t,[long],4));const normal=(await a.api.readDomains(t,{includePrivate:true})).privateRecords[0];await assert.rejects(()=>a.api.commit(t,{expectedRevision:4,opId:'raw-long',items:domainItems([{...normal,id:'over',checkout:'2027-01-17',stayPlan:undefined}].map(({stayPlan,...x})=>x))}));assert.equal((await a.api.readPlan(t)).revision,4);});
test('G3-005-04 schedule, transport, reservation and linked waypoint all use common items and replay',async()=>{const t='fresh4',a=await create(t);await a.api.saveSchedule(t,{expectedRevision:0,opId:'sched',scheduleId:'n_one',input:sched});const req={records:[booking,transport,waypoint],expectedRevision:1,opId:'shared'};await a.api.saveFromRoute(t,req);assert.equal((await a.api.saveFromSchedule(t,req)).replayed,true);assert.equal((await a.api.saveFromService(t,req)).replayed,true);const r=await a.api.readWorkspace(t);assert.equal(r.schedules.length,3);assert.equal(r.rows.length,2);assert.equal(r.revision,2);assert.equal(r.schedules.find(x=>x.id==='n_one').manualMins,15);await admin(async f=>{assert.equal((await db.getDocs(db.collection(f,'trips',t,'schedules'))).size,0);assert.equal((await db.getDocs(db.collection(f,'planVNextTrips',t,'items'))).size,7);});});
test('G3-005-05 permissions and public projection: no private data or unauthorized write',async()=>{const t='fresh5',a=await create(t),m=client(t,'member'),o=client(t,'out');await save(a,t,[stay],0);await save(a,t,[booking],1);await save(a,t,[transport],2);const r=await m.api.readWorkspace(t);assert.ok(!JSON.stringify(r).includes('SECRET'));await assertFails(db.getDoc(item(m.f,t,'d_hotel')));await assert.rejects(()=>m.api.readDomains(t,{includePrivate:true}));await assert.rejects(()=>o.api.readWorkspace(t));await assert.rejects(()=>m.api.saveSchedule(t,{expectedRevision:1,opId:'member',scheduleId:'n_one',input:sched}));});
test('G3-005-06 no production connector, concurrency and locked ordinary schedule',async()=>{const t='fresh6',a=await create(t);assert.throws(()=>connectFreshIsolatedPlan({db,f:{},session:async()=>({}),randomId:()=>t}));await a.api.saveSchedule(t,{expectedRevision:0,opId:'fixed',scheduleId:'n_one',input:{...sched,timeFixed:true,done:true}});await assert.rejects(()=>a.api.applySchedulePatches(t,{expectedRevision:1,opId:'patch',patches:[{id:'n_one',fields:{time:'10:00'}}]}));const r=await Promise.allSettled(['a','b'].map(k=>a.api.saveSchedule(t,{expectedRevision:1,opId:k,scheduleId:'n_'+k,input:sched})));assert.equal(r.filter(x=>x.status==='fulfilled').length,1);});

test('G3-005-07 direct SDK transaction cannot bypass removed fields, date and link constraints',async()=>{
 const t='fresh7',a=await create(t);
 for(const override of [{durationMinutes:0},{bufferMinutes:null},{day:33},{visitId:'missing'}]){
  const op='forged',row={...scheduleData(sched),...override},data={kind:'single',row,rev:1,op};
  const batch=db.writeBatch(a.f);batch.update(ref(a.f,'planVNextTrips',t),{rev:1,op});batch.set(ref(a.f,'planVNextTrips',t,'ops',op),{actor:'master',expected:0,rev:1,ids:['n_raw'],items:{n_raw:data},edits:{},mode:'write',original:'',before:{}});batch.set(item(a.f,t,'n_raw'),data);await assertFails(batch.commit());
 }
 assert.equal((await a.api.readPlan(t)).revision,0);
});
test('G3-005-09 fresh eight schedule changes, atomic replay and no duplicate rows',async()=>{
 const t='fresh9',a=await create(t);
 const items=Object.fromEntries(Array.from({length:8},(_,i)=>['n_'+i,{kind:'single',row:scheduleData({...sched,time:'09:0'+i})}]));
 assert.equal((await a.api.commit(t,{items,expectedRevision:0,opId:'eight'})).revision,1);
 const patches=Object.keys(items).map((id,i)=>({id,fields:{time:'10:0'+i}}));
 const req={patches,expectedRevision:1,opId:'patch8'};
 assert.equal((await a.api.applySchedulePatches(t,req)).revision,2);
 assert.equal((await a.api.applySchedulePatches(t,req)).replayed,true);
 assert.equal((await a.api.readPlan(t)).schedules.length,8);
});
