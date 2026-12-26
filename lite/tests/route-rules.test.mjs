import {newWaypoint} from '../src/segment-waypoints.mjs';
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
  await assertFails(store.saveSchedule(t,{...sc,destinationId:'osaka',visitId:null},null,a.trip));
  await assertFails(store.saveSchedule(t,{...sc,visitId:'v1'},null,a.trip));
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
 await test('DEV08 private services and approved member summaries: create, update, archive, permissions, backup and restore',async()=>{
  const booking={id:'booking-1',segmentId:'v0',kind:'reservation',archived:false,type:'stay',state:'booked',payment:'partial',amount:125.5,currency:'EUR',reference:'PRIVATE-TEST'};
  const hotel={id:'hotel-1',segmentId:'v0',kind:'stay',archived:false,type:'hotel',name:'가상 숙소',checkin:'2027-06-01',checkout:'2027-06-03',people:2,rooms:1,amount:125.5,currency:'EUR',reservationId:booking.id};
  const transport={id:'train-1',segmentId:'v0',kind:'transport',archived:false,type:'train',departure:{destinationId:'rome',date:'2027-06-02',time:'10:00'},arrival:{destinationId:'zurich',date:'2027-06-02',time:'16:00'},memo:'PRIVATE-MEMO',serviceNumber:'PRIVATE-NUMBER',details:{rail:'기존 메모',railFrom:'PRIVATE-RAIL-FROM',railSeat:'001A',airSeat:'OLD-AIR'}};
  const t=await store.createTrip({...trip,plan,services:[booking,hotel,transport]});
  const a=await store.getTrip(t),rows=await store.getSegmentServices(a.trip,a.plan);
  assert.equal(rows.length,3);assert.equal(rows[2].details.railSeat,'001A');assert.equal(rows[2].details.airSeat,'OLD-AIR');assert.equal(rows[0].reference,'PRIVATE-TEST');assert.equal(a.expenses.length,0);
  for(const user of [member,guest])for(const key of [booking.id,hotel.id,transport.id])await assertFails(getDoc(doc(user,'trips',t,'segmentServices',key)));
  const m=createTravelStore({...opts,f:member,session:async()=>({role:'member',memberId:'f'.repeat(48),uid:'route-member'})});
  const visible=await m.getTrip(t);assert.equal(visible.serviceSummaries.length,2);assert.ok(!JSON.stringify(visible.serviceSummaries).includes('PRIVATE'));assert.ok(!JSON.stringify(visible.bookingSummaries).includes('001A'));
  const offline=await m.getOfflineTrip(t);assert.equal(offline.bookingSummaries,undefined);assert.ok(!JSON.stringify(offline).includes('PRIVATE-TEST'));
  assert.equal(visible.bookingSummaries.length,2);assert.equal(visible.bookingSummaries[0].reference,'PRIVATE-TEST');assert.equal(visible.bookingSummaries[0].amount,125.5);
  assert.ok(!JSON.stringify(visible.bookingSummaries).includes('PRIVATE-MEMO'));assert.ok(!JSON.stringify(visible.bookingSummaries).includes('partial'));
  const bookingRef=doc(member,'trips',t,'segmentBookingSummaries',booking.id);
  const bookingDoc=await assertSucceeds(getDoc(bookingRef));assert.equal(bookingDoc.data().reference,'PRIVATE-TEST');
  await assertFails(updateDoc(bookingRef,{amount:0}));
  for(const user of [guest,auth('other-user')])await assertFails(getDoc(doc(user,'trips',t,'segmentBookingSummaries',booking.id)));
  const privateBad=writeBatch(f);privateBad.update(ref(t),{route:{...a.trip.route,revision:a.trip.route.revision+1},routeWrite:a.trip.routeWrite+1});
  privateBad.update(ref(t,'segmentBookingSummaries',booking.id),{memo:'PRIVATE-MEMO'});await assertFails(privateBad.commit());
  const memberRef=doc(member,'trips',t,'segmentServiceSummaries',hotel.id);
  const readable=await assertSucceeds(getDoc(memberRef));assert.equal(readable.data().name,'가상 숙소');
  assert.deepEqual(Object.keys(readable.data()).sort(),['checkin','checkinTime','checkout','checkoutTime','kind','name','segmentId','type']);
  await assertFails(updateDoc(memberRef,{name:'unauthorized'}));
  await assertFails(getDoc(doc(guest,'trips',t,'segmentServiceSummaries',hotel.id)));
  await assertFails(getDoc(doc(auth('other-user'),'trips',t,'segmentServiceSummaries',hotel.id)));
  const bad=writeBatch(f);bad.update(ref(t),{route:{...a.trip.route,revision:a.trip.route.revision+1},routeWrite:a.trip.routeWrite+1});
  bad.update(ref(t,'segmentServiceSummaries',hotel.id),{reference:'PRIVATE-TEST'});await assertFails(bad.commit());
  await assertFails(updateDoc(ref(t,'segmentServices',booking.id),{payload:'{}'}));
  await assertFails(deleteDoc(ref(t,'segmentServices',booking.id)));
  await store.updateTrip(t,{...trip,plan:a.plan,services:rows.map(r=>r.kind==='stay'?{...r,archived:true}:r)},a.trip);
  await assert.rejects(store.updateTrip(t,{...trip,plan:a.plan,services:rows},a.trip),/변경/);
  const saved=await store.getTrip(t),after=await store.getSegmentServices(saved.trip,saved.plan);
  assert.equal(after[1].archived,true);assert.equal(after[0].payment,'partial');
  assert.equal((await m.getTrip(t)).serviceSummaries.length,1);assert.equal((await getDoc(memberRef)).exists(),false);
  const archive=await createBackupStore(opts).exportTrip(t,{full:true});
  assert.equal(archive.schema,9);validateArchive(archive);
  assert.equal((await m.getTrip(t)).bookingSummaries.length,1);
  const v8=structuredClone(archive);v8.schema=8;delete v8.records.find(r=>r.path.length===2).data.route.bookingSummaries;v8.records=v8.records.filter(r=>r.path[2]!=='segmentBookingSummaries');v8.recordCount=v8.records.length;validateArchive(v8);
  const old=structuredClone(v8);old.schema=7;delete old.records.find(r=>r.path.length===2).data.route.serviceSummaries;old.records=old.records.filter(r=>r.path[2]!=='segmentServiceSummaries');old.recordCount=old.records.length;validateArchive(old);
  const leak=structuredClone(archive);leak.records.find(r=>r.path[2]==='segmentServiceSummaries').data.memo='secret';assert.throws(()=>validateArchive(leak));
  const lost=structuredClone(archive);lost.records=lost.records.filter(r=>r.path[3]!==booking.id);lost.recordCount=lost.records.length;
  assert.throws(()=>validateArchive(lost));
  const target=crypto.randomUUID();await createFullRestoreStore(opts).restore(archive,groupId,target,'RESTORE_NEW_TRIP');
  const restored=await store.getTrip(target);assert.deepEqual(await store.getSegmentServices(restored.trip,restored.plan),after);assert.deepEqual(restored.serviceSummaries,saved.serviceSummaries);assert.deepEqual(restored.bookingSummaries,saved.bookingSummaries);
 });
 await test('DEV08 stay stable schedule generation, reciprocal date sync, permissions and preserved expense',async()=>{
  const stay={id:'stay-test',segmentId:'v0',kind:'stay',archived:false,type:'hotel',name:'가상 숙소',checkin:'2027-06-01',checkout:'2027-06-03',people:2,rooms:1,amount:45,currency:'EUR',memo:'SECRET-STAY'};
  const t=await store.createTrip({...trip,plan,services:[stay]});
  const a=await store.getTrip(t);
  assert.equal(await store.syncStaySchedules(t,stay.id,a.trip),2);
  const b=await store.getTrip(t),inRow=b.schedules.find(r=>r.guideStage==='checkin'),outRow=b.schedules.find(r=>r.guideStage==='checkout');
  assert.equal(inRow.time,'');assert.equal(outRow.day,3);assert.equal(b.expenses.length,0);assert.ok(!JSON.stringify(b.schedules).includes('SECRET-STAY'));
  assert.equal(await store.syncStaySchedules(t,stay.id,b.trip),0);
  await assert.rejects(store.syncStaySchedules(t,stay.id,a.trip),/변경/);
  const m=createTravelStore({...opts,f:member,session:async()=>({role:'member',memberId:'f'.repeat(48),uid:'route-member'})});
  await assert.rejects(m.syncStaySchedules(t,stay.id,b.trip),/마스터/);
  await assert.rejects(m.syncStayFromSchedules(t,stay.id,b.trip),/마스터/);
  await store.saveSchedule(t,{...outRow,day:4,time:'10:00',memo:'일정 메모'},outRow.id,b.trip);
  const c=await store.getTrip(t);
  assert.equal(await store.syncStayFromSchedules(t,stay.id,c.trip),1);
  const d=await store.getTrip(t),records=await store.getSegmentServices(d.trip,d.plan);
  assert.equal(records[0].checkout,'2027-06-04');assert.equal(records[0].amount,45);assert.equal(records[0].memo,'SECRET-STAY');
  assert.equal(d.schedules.find(r=>r.id===outRow.id).memo,'일정 메모');assert.equal(d.expenses.length,0);
  const archive=await createBackupStore(opts).exportTrip(t,{full:true});validateArchive(archive);
  const target=crypto.randomUUID();await createFullRestoreStore(opts).restore(archive,groupId,target,'RESTORE_NEW_TRIP');
  const restored=await store.getTrip(target);assert.equal(await store.syncStaySchedules(target,stay.id,restored.trip),0);
 });
 await test('DEV09 explicit payment link, atomic creation, retry, permission and schema 10 restore',async()=>{
  const booking={id:'pay-res',segmentId:'v0',kind:'reservation',archived:false,type:'transport',state:'booked',payment:'partial',amount:100,currency:'EUR',reference:'PRIVATE-REF'};
  const transport={id:'pay-train',segmentId:'v0',kind:'transport',archived:false,type:'train',departure:{destinationId:'rome',date:'2027-06-01',time:'10:00'},arrival:{destinationId:'zurich',date:'2027-06-01',time:'15:00'},reservationId:booking.id};
  const other={...booking,id:'other-res'};
  const t=await store.createTrip({...trip,plan,services:[booking,transport,other]});
  const a=await store.getTrip(t);
  const e=await store.saveExpense(t,{...expense,routeRevision:a.trip.route.revision,scheduleId:''});
  await store.linkSegmentExpense(t,transport.id,e,a.trip);
  await store.linkSegmentExpense(t,booking.id,e,a.trip);
  await assert.rejects(store.linkSegmentExpense(t,other.id,e,a.trip),/이미/);
  const input={stage:'여행중',cat:'교통비',place:'부분 결제',amount:14000,scheduleId:'',fx:{payment:{currency:'EUR',foreignMinor:1000,method:'card',rateMicros:1400000000,source:'manual',rateDate:'',billedKrw:null},history:[]}};
  const key='segpay-op';assert.equal(await store.saveSegmentExpense(t,booking.id,input,key,a.trip),key);
  assert.equal(await store.saveSegmentExpense(t,booking.id,input,key,a.trip),key);
  await assert.rejects(store.saveSegmentExpense(t,other.id,input,key,a.trip),/작업 ID/);
  const b=await store.getTrip(t),links=await store.getSegmentExpenseLinks(t,b.trip);
  assert.equal(b.expenses.length,2);assert.equal(links.length,2);assert.ok(links.every(l=>l.serviceId===booking.id));assert.equal(links.find(l=>l.id===key).expense.fx.payment.foreignMinor,1000);
  const m=createTravelStore({...opts,f:member,session:async()=>({role:'member',memberId:'f'.repeat(48),uid:'route-member'})});
  await assert.rejects(m.getSegmentExpenseLinks(t,b.trip),/마스터/);await assert.rejects(m.saveSegmentExpense(t,booking.id,input,'bad-op',b.trip),/마스터/);
  await assertFails(getDoc(doc(member,'trips',t,'segmentExpenseLinks',key)));
  await assertFails(setDoc(ref(t,'segmentExpenseLinks','missing-expense'),{serviceId:booking.id,segmentId:'v0'}));
  const archive=await createBackupStore(opts).exportTrip(t,{full:true});assert.equal(archive.schema,10);assert.equal(archive.linkCount,2);validateArchive(archive);
  const corrupted=structuredClone(archive);corrupted.records=corrupted.records.filter(r=>!(r.path[2]==='segmentExpenseLinks'&&r.path[3]===key));corrupted.recordCount=corrupted.records.length;assert.throws(()=>validateArchive(corrupted));
  // DEV11: stop after staged expenses but before their private links; retry same archive and target.
  const target=crypto.randomUUID(),restore=createFullRestoreStore(opts);
  const prepared=await restore.inspect(archive,groupId,target);
  const beforeLinks=prepared.writes.filter(w=>w.rank<3).length;
  assert.ok(beforeLinks>0&&prepared.writes.some(w=>w.rank===3));
  let active=true;
  const run=options=>restore.restore(archive,groupId,target,'RESTORE_NEW_TRIP',options);
  await assert.rejects(run({active:()=>active,onProgress:({done})=>{if(done>=beforeLinks)active=false;}}),/일시 중지/);
  assert.equal((await getDoc(ref(target))).exists(),false);
  await run();await run();
  const restored=await store.getTrip(target);assert.deepEqual(await store.getSegmentExpenseLinks(target,restored.trip),links);
  const sourceAfter=await store.getTrip(t);assert.deepEqual(sourceAfter.expenses,b.expenses);assert.deepEqual(await store.getSegmentExpenseLinks(t,sourceAfter.trip),links);
  await store.unlinkSegmentExpense(t,e,booking.id,b.trip);const c=await store.getTrip(t);assert.equal(c.expenses.length,2);assert.equal((await store.getSegmentExpenseLinks(t,c.trip)).length,1);
 });
 await test('DEV12 member booking projection: server list/get require active assigned group and bound verified UID',async()=>{
  const booking={id:'acl-booking',segmentId:'v0',kind:'reservation',archived:false,type:'transport',state:'booked',payment:'paid',amount:100,currency:'EUR',reference:'ACL-REF',memo:'SECRET-MEMO'};
  const transport={id:'acl-train',segmentId:'v0',kind:'transport',archived:false,type:'train',departure:{destinationId:'rome',date:'2027-06-01',time:'10:00'},arrival:{destinationId:'zurich',date:'2027-06-01',time:'15:00'},reservationId:booking.id};
  const t=await store.createTrip({...trip,plan,services:[booking,transport]});
  const bookingPaths=[['segmentServices',booking.id],['segmentServices',transport.id],['segmentBookingSummaries',booking.id],['segmentServiceSummaries',transport.id]];const snapshotBooking=async()=>Promise.all(bookingPaths.map(async ([kind,id])=>{const d=await getDoc(ref(t,kind,id));assert.ok(d.exists());return d.data();}));const beforeBooking=await snapshotBooking();await store.setCompleted(t,true);assert.deepEqual(await snapshotBooking(),beforeBooking);await store.setCompleted(t,false);assert.deepEqual(await snapshotBooking(),beforeBooking);
  const otherGroup='d'.repeat(48),other=auth('acl-other');
  const spoof=env.authenticatedContext('acl-spoof',{email:'route-member@example.com',email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore();
  const unverified=env.authenticatedContext('route-member',{email:'route-member@example.com',email_verified:false,firebase:{sign_in_provider:'google.com'}}).firestore();
  const wrongProvider=env.authenticatedContext('route-member',{email:'route-member@example.com',email_verified:true,firebase:{sign_in_provider:'password'}}).firestore();
  await env.withSecurityRulesDisabled(async c=>{
   const sys=c.firestore();
   await setDoc(doc(sys,'groups',otherGroup),{name:'격리 시험 그룹'});
   await setDoc(doc(sys,'members','acl-other@example.com'),{active:true,email:'acl-other@example.com',uid:'acl-other',memberId:'c'.repeat(48),groupId:otherGroup,name:'타 그룹'});
  });
  const list=(user,kind)=>db.getDocsFromServer(db.collection(user,'trips',t,kind));
  const get=(user,kind,key)=>db.getDocFromServer(doc(user,'trips',t,kind,key));
  const projections=[['segmentBookingSummaries',booking.id],['segmentServiceSummaries',transport.id]];
  async function denied(user){
   for(const [kind,key] of projections){await assertFails(list(user,kind));await assertFails(get(user,kind,key));}
  }
  for(const [kind,key] of projections){
   const visible=await assertSucceeds(get(member,kind,key));assert.ok(visible.exists());
   assert.equal((await assertSucceeds(list(member,kind))).size,1);
  }
  for(const user of [guest,other,spoof,unverified,wrongProvider])await denied(user);
  for(const user of [member,guest,other,spoof])for(const kind of ['segmentServices','segmentExpenseLinks'])await assertFails(list(user,kind));
  const membership=doc(f,'members','route-member@example.com');
  try{
   await updateDoc(membership,{active:false});await denied(member);
   await updateDoc(membership,{active:true,groupId:otherGroup});await denied(member);
  }finally{await updateDoc(membership,{active:true,groupId});}
  assert.ok((await assertSucceeds(get(member,'segmentBookingSummaries',booking.id))).exists());
  await store.archiveTrip(t,true);await denied(member);
  assert.ok((await assertSucceeds(get(f,'segmentServices',booking.id))).exists());
 });
 await test('DEV13 segment types and dates persist, locked date writes and old-client deletion denied, restore preserves original',async()=>{
  const t=await create(),a=await store.getTrip(t);
  const configured={...a.plan,visits:a.plan.visits.map((v,i)=>({...v,segmentType:['stay','move','mixed','stay'][i],dateLocked:i===0,...(i===0?{start:trip.start,end:'2027-06-02'}:{})}))};
  await store.updateTrip(t,{...a.trip,plan:configured},a.trip);
  const b=await store.getTrip(t);assert.deepEqual(b.plan,configured);
  const rootPatch=()=>({route:{...b.trip.route,revision:b.trip.route.revision+1},routeWrite:b.trip.routeWrite+1});
  for(const patch of [{end:'2027-06-03'},{dateLocked:false,end:'2027-06-03'},{segmentType:db.deleteField()},{state:'confirmed'}]){
   const batch=writeBatch(f);batch.update(ref(t),rootPatch());batch.update(ref(t,'visits','v0'),patch);await assertFails(batch.commit());
  }
  await assertFails(updateDoc(doc(member,'trips',t,'visits','v0'),{dateLocked:false}));
  await assert.rejects(store.updateTrip(t,{...b.trip,plan:{...b.plan,visits:b.plan.visits.map(v=>v.id==='v0'?{...v,end:'2027-06-03'}:v)}},b.trip),/고정/);
  const archive=await createBackupStore(opts).exportTrip(t,{full:true});validateArchive(archive);
  const target=crypto.randomUUID();await createFullRestoreStore(opts).restore(archive,groupId,target,'RESTORE_NEW_TRIP');assert.deepEqual((await store.getTrip(target)).plan,b.plan);
  const unlocked={...b.plan,visits:b.plan.visits.map(v=>v.id==='v0'?{...v,dateLocked:false}:v)};
  await store.updateTrip(t,{...b.trip,plan:unlocked},b.trip);
  const c=await store.getTrip(t);const changed={...c.plan,visits:c.plan.visits.map(v=>v.id==='v0'?{...v,end:'2027-06-03'}:v)};
  await store.updateTrip(t,{...c.trip,plan:changed},c.trip);
  assert.deepEqual((await store.getTrip(t)).plan,changed);assert.deepEqual((await store.getTrip(target)).plan,b.plan);
 });
 await test('DEV15 security: root date guards and indexed links, legitimate guarded save retained',async()=>{
  const t=await create(),a=await store.getTrip(t);
  const configured={...a.plan,visits:a.plan.visits.map((v,i)=>i? v:{...v,start:'2027-06-02',end:'2027-06-04',dateLocked:true,segmentType:'stay'})};
  await store.updateTrip(t,{...a.trip,plan:configured},a.trip);
  const b=await store.getTrip(t),rw=b.trip.routeWrite+1;
  await assertFails(updateDoc(ref(t),{end:'2027-06-03',routeWrite:rw}));
  await assertFails(updateDoc(ref(t),{scope:'domestic',routeWrite:rw}));
  await assertFails(updateDoc(ref(t),{start:'2027-06-09',route:{...b.trip.route,revision:b.trip.route.revision+1},routeWrite:rw}));
  // A physically present orphan is not an authorized link target.
  await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'trips',t,'destinations','orphan'),{countryCode:'IT',region:'',city:'orphan',zone:null,currency:null,archived:false}));
  await assert.rejects(store.getTrip(t),/누락/);
  await assertFails(store.saveSchedule(t,{...sc,day:2,destinationId:'orphan',visitId:null},null,b.trip));
  await env.withSecurityRulesDisabled(async c=>deleteDoc(doc(c.firestore(),'trips',t,'destinations','orphan')));
  const legitimate=await store.saveSchedule(t,{...sc,day:2},null,b.trip);assert.ok(legitimate);
  const c=await store.getTrip(t);assert.equal(c.schedules.length,1);
  await store.updateTrip(t,{...c.trip,plan:c.plan,end:'2027-06-09'},c.trip);
  assert.equal((await store.getTrip(t)).trip.end,'2027-06-09');
 });
 await test('DEV15 waypoint independent storage, role boundaries, order, schema11 and restore',async()=>{
  const t=await create(),a=await store.getTrip(t);
  const sid=await store.saveSchedule(t,sc,null,a.trip),b=await store.getTrip(t);
  const points=[{...newWaypoint('w1','v0'),name:'가상 경유',memo:'WAYPOINT-PRIVATE',scheduleId:sid},{...newWaypoint('w2','v0'),name:'가상 방문',kind:'visit',date:'2027-06-02',time:'12:00',durationMinutes:30}];
  await store.updateTrip(t,{...b.trip,plan:b.plan,waypoints:points},b.trip);
  const c=await store.getTrip(t);assert.equal(c.waypoints.length,2);assert.ok(!JSON.stringify(c.waypoints).includes('WAYPOINT-PRIVATE'));
  const editor=await store.getWaypointEditor(c.trip,c.plan);assert.deepEqual(editor.rows,points);
  const m=createTravelStore({...opts,f:member,session:async()=>({role:'member',memberId:'f'.repeat(48),uid:'route-member'})});
  assert.equal((await m.getTrip(t)).waypoints[0].name,points[0].name);
  assert.equal((await m.getOfflineTrip(t)).waypoints,undefined);
  for(const who of [member,guest,auth('other-user')])await assertFails(getDoc(doc(who,'trips',t,'segmentWaypointNotes','w1')));
  await assertFails(getDoc(doc(guest,'trips',t,'segmentWaypoints','w1')));
  await assertFails(updateDoc(doc(member,'trips',t,'segmentWaypoints','w1'),{name:'bad'}));
  await store.updateTrip(t,{...c.trip,plan:c.plan,waypoints:[points[1],points[0]]},c.trip);
  const d=await store.getTrip(t);assert.deepEqual(d.waypoints.map(w=>w.id),['w2','w1']);
  const archive=await createBackupStore(opts).exportTrip(t,{full:true});assert.equal(archive.schema,11);assert.equal(archive.routeSchema,6);validateArchive(archive);
  const target=crypto.randomUUID();await createFullRestoreStore(opts).restore(archive,groupId,target,'RESTORE_NEW_TRIP');
  const copy=await store.getTrip(target);assert.deepEqual(copy.waypoints,d.waypoints);
  assert.equal((await store.getWaypointEditor(copy.trip,copy.plan)).rows[1].memo,'WAYPOINT-PRIVATE');
  assert.equal((await store.getTrip(t)).schedules[0].id,sid);
 });
}finally{await env.cleanup();}

