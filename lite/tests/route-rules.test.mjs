import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTravelStore} from '../src/travel-store.mjs';
import {createBackupStore,validateArchive} from '../src/backup-store.mjs';
import {createFullRestoreStore} from '../src/restore-store.mjs';
const env=await initializeTestEnvironment({projectId:'demo-tripoh-lite',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}});
const auth=(uid)=>env.authenticatedContext(uid,{email:uid+'@example.com',email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore();
const f=auth('master-uid'),member=auth('route-member'),guest=env.unauthenticatedContext().firestore();
const groupId='e'.repeat(48),session=async()=>({role:'master',uid:'master-uid'});
const opts={db,f,session,randomId:()=>crypto.randomUUID()},store=createTravelStore(opts);
const trip={name:'가상 유럽',start:'2027-06-01',end:'2027-06-08',scope:'overseas',people:2,status:'계획중',groupId};
const destinations=[['rome','IT','로마','Europe/Rome','EUR'],['zurich','CH','취리히','Europe/Zurich','CHF'],['paris','FR','파리','Europe/Paris','EUR']].map(([id,countryCode,city,zone,currency])=>({id,countryCode,city,zone,currency}));
const plan={schema:1,destinations,visits:['rome','zurich','paris','rome'].map((destinationId,order)=>({id:'v'+order,destinationId,order,state:'planned'}))};
const create=()=>store.createTrip({...trip,plan});
const {doc,getDoc,updateDoc,setDoc,deleteDoc,writeBatch}=db;
const ref=(t,...path)=>doc(f,'trips',t,...path);
const sc={day:1,time:'10:00',place:'시장',budget:5000,budgetCategory:'식당',destinationId:'rome',visitId:'v0'};
const expense={stage:'여행중',cat:'식당',place:'시장',amount:7000,destinationId:'rome',visitId:'v0',recordRevision:1,routeRevision:1};
try{
 await env.withSecurityRulesDisabled(async c=>{
  const sys=c.firestore();
  await setDoc(doc(sys,'system','master'),{uid:'master-uid'});
  await setDoc(doc(sys,'groups',groupId),{name:'시험'});
  await setDoc(doc(sys,'members','route-member@example.com'),{active:true,email:'route-member@example.com',uid:'route-member',memberId:'f'.repeat(48),groupId,name:'회원'});
 });
 await test('T01 T06 T09 T15 T17 T24 basic create, revisit, stale route and stale RC4 edits',async()=>{
  const legacy=await store.createTrip(trip);
  assert.equal((await store.getTrip(legacy)).plan,undefined);
  const t=await create(),a=await store.getTrip(t);
  const sid=await store.saveSchedule(t,sc,null,a.trip);
  const eid=await store.saveExpense(t,{...expense,scheduleId:sid});
  const b=await store.getTrip(t);
  const next={...b.trip,plan:{...plan,visits:plan.visits.map(v=>({...v,order:3-v.order}))}};
  await assert.rejects(store.updateTrip(t,next,a.trip),/변경/);
  await store.updateTrip(t,next,b.trip);
  await assert.rejects(store.saveSchedule(t,sc,sid,b.trip),/변경/);
  const after=await store.getTrip(t);
  assert.equal(after.plan.visits[0].id,'v3');
  assert.deepEqual(after.expenses,b.expenses);assert.deepEqual(after.schedules,b.schedules);
  await assertFails(updateDoc(ref(t),{name:'오래된 화면'}));
  await assertFails(updateDoc(ref(t,'expenses',eid),{amount:1}));
  const old=writeBatch(f);old.update(ref(t),{scheduleRevision:2});old.update(ref(t,'schedules',sid),{time:'12:00'});await assertFails(old.commit());
 });
 await test('T16 T18 T19 no cross-trip links, no deletion, group and lifecycle restrictions',async()=>{
  const t=await create(),a=await store.getTrip(t);
  const other=await store.createTrip({...trip,plan:{schema:1,destinations:[{id:'osaka',countryCode:'JP'}],visits:[]}});
  assert.ok(other);
  await assertSucceeds(getDoc(doc(member,'trips',t,'visits','v1')));
  for(const bad of [guest,auth('other-user')])await assertFails(getDoc(doc(bad,'trips',t,'destinations','rome')));
  await assertFails(updateDoc(doc(member,'trips',t,'destinations','rome'),{archived:true}));
  await assertFails(deleteDoc(ref(t,'destinations','rome')));
  await assertFails(deleteDoc(ref(t,'visits','v1')));
  await assertFails(updateDoc(ref(t,'visits','v0'),{destinationId:'zurich'}));
  await assert.rejects(store.saveSchedule(t,{...sc,destinationId:'osaka',visitId:null},null,a.trip),/여행지 목록 연결/);
  await assert.rejects(store.saveSchedule(t,{...sc,visitId:'v1'},null,a.trip),/방문 구간 연결/);
  // The repository now rejects before sending. Independently test direct Rules bypass.
  const {scheduleData}=await import('../src/travel-store.mjs');
  for(const [key,row] of [['cross-trip',{...sc,destinationId:'osaka',visitId:null}],['wrong-visit',{...sc,visitId:'v1'}]]){
   const raw=writeBatch(f);raw.update(ref(t),{scheduleRevision:1,routeWrite:2});
   raw.set(ref(t,'schedules',key),scheduleData(row));await assertFails(raw.commit());
  }
  await assertFails(store.saveExpense(t,{...expense,destinationId:'osaka'}));
  await store.setCompleted(t,true);
  await assertFails(updateDoc(ref(t,'visits','v1'),{state:'undecided'}));
  await store.setCompleted(t,false);await store.archiveTrip(t,true);
  await assertFails(updateDoc(ref(t,'destinations','rome'),{archived:true}));
 });
 await test('T20 schema 6, damaged archive, interruption, resume and complete references',async()=>{
  const t=await create(),a=await store.getTrip(t);
  const sid=await store.saveSchedule(t,sc,null,a.trip);
  await store.saveExpense(t,{...expense,scheduleId:sid});
  const archive=await createBackupStore(opts).exportTrip(t,{full:true});
  assert.equal(archive.schema,6);validateArchive(archive);
  const lost=structuredClone(archive);lost.records.pop();assert.throws(()=>validateArchive(lost));
  const bad=structuredClone(archive);bad.records.find(r=>r.path[2]==='schedules').data.visitId='v1';assert.throws(()=>validateArchive(bad));
  const target=crypto.randomUUID(),restore=createFullRestoreStore(opts);
  const run=options=>restore.restore(archive,groupId,target,'RESTORE_NEW_TRIP',options);
  let active=true;
  await assert.rejects(run({active:()=>active,onProgress:()=>{active=false;}}),/일시 중지/);
  assert.equal((await getDoc(ref(target))).exists(),false);
  await run();await run();
  const result=await store.getTrip(target);
  assert.deepEqual(result.plan,a.plan);assert.equal(result.expenses[0].scheduleId,sid);assert.equal(result.schedules[0].visitId,'v0');
 });
 await test('T23 offline idempotent sync and stale queue remains uncommitted',async()=>{
  const t=await create(),row=await store.getTrip(t);
  const payload={...expense,scheduleId:''};
  const send=k=>store.syncNewExpense(t,payload,k,'master-uid');
  await send('queue');await send('queue');
  await store.updateTrip(t,{...row.trip,plan},row.trip);
  await assert.rejects(send('old'),e=>e.code==='conflict');
  assert.equal((await store.getTrip(t)).expenses.length,1);
 });
 await test('T13 T14 T15 T17 concurrent editors, member payment and frozen FX',async()=>{
  const t=await create(),a=await store.getTrip(t);
  const input={...sc,arrival:{destinationId:'zurich',date:'2027-06-01',time:'12:00'}};
  const sid=await store.saveSchedule(t,input,null,a.trip);
  const b=await store.getTrip(t);
  await store.saveSchedule(t,{...input,place:'출발역'},sid,b.trip);
  const c=await store.getTrip(t);
  const m=createTravelStore({...opts,f:member,session:async()=>({role:'member',memberId:'f'.repeat(48),uid:'route-member'})});
  const payment={currency:'EUR',foreignMinor:500,method:'cash',rateMicros:1400000000,source:'manual',rateDate:'',billedKrw:null};
  const fx={payment,history:[]};
  const e=await m.saveExpense(t,{...expense,scheduleId:sid,fx});
  const changed={...plan,destinations:destinations.map(d=>d.id==='rome'?{...d,currency:'CHF'}:d)};
  const attempts=await Promise.allSettled([1,2].map(i=>store.updateTrip(t,{...trip,name:'경로'+i,plan:changed},c.trip)));
  assert.equal(attempts.filter(a=>a.status==='fulfilled').length,1);
  const loaded=await store.getTrip(t);assert.deepEqual(loaded.expenses[0].fx,fx);assert.equal(loaded.expenses[0].amount,7000);
  assert.equal(loaded.schedules[0].arrival.time,'12:00');
  await m.saveExpense(t,{...expense,routeRevision:2,recordRevision:2,scheduleId:sid,fx,memo:'확인'},e);
  await assert.rejects(m.saveExpense(t,{...expense,routeRevision:2,recordRevision:2,scheduleId:sid,fx},e),/변경/);
 });
 await test('T04 T07 T08 add to legacy guard, partial dates, archive and recover candidates',async()=>{
  const basic={...trip,scope:'domestic'},t=await store.createTrip(basic),before=await store.getTrip(t);
  const p={schema:1,destinations:[{id:'kr',countryCode:'KR'},{id:'s',countryCode:'KR',city:'수원'}],visits:[{id:'v',destinationId:'s',state:'undecided',order:0}]};
  await store.updateTrip(t,{...basic,plan:p},before.trip);
  for(const flag of [true,false]){
   const x=await store.getTrip(t);x.plan.visits[0].archived=flag;x.plan.destinations[1].archived=flag;
   await store.updateTrip(t,{...basic,plan:x.plan},x.trip);
   const saved=await store.getTrip(t);assert.equal(saved.plan.visits[0].archived,flag);
  }
 });
 await test('P0 active route links: repository rejects dates and archived targets; Rules reject direct archived links',async()=>{
  const p=structuredClone(plan);
  p.visits[0]={...p.visits[0],state:'confirmed',start:'2027-06-01',end:'2027-06-02'};
  p.visits[1].archived=true;p.destinations[1].archived=true;
  const t=await store.createTrip({...trip,plan:p}),a=await store.getTrip(t);
  await assert.rejects(store.saveSchedule(t,{...sc,day:3},null,a.trip),/방문 날짜/);
  await assert.rejects(store.saveSchedule(t,{...sc,destinationId:'zurich',visitId:null},null,a.trip),/여행지 연결/);
  await assert.rejects(store.saveSchedule(t,{...sc,arrival:{destinationId:'zurich',date:'2027-06-01',time:'12:00'}},null,a.trip),/여행지 연결/);
  const {scheduleData}=await import('../src/travel-store.mjs');
  const batch=writeBatch(f);batch.update(ref(t),{scheduleRevision:1,routeWrite:2});
  batch.set(ref(t,'schedules','forged'),scheduleData({...sc,destinationId:'zurich',visitId:null}));
  await assertFails(batch.commit());
  const sid=await store.saveSchedule(t,{...sc,day:2},null,a.trip),b=await store.getTrip(t);
  await assert.rejects(store.saveSchedule(t,{...sc,day:3},sid,b.trip),/방문 날짜/);
  const saved=await store.getTrip(t);assert.equal(saved.schedules.length,1);assert.equal(saved.schedules[0].day,2);
 });
}finally{await env.cleanup();}
