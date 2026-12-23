import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeServices,serviceDelta,serviceDocument,readServiceDocuments} from '../src/segment-service-records.mjs';
import {checkedPlan,currencies,routeIndex} from '../src/route-plan.mjs';
import {projectOfflineFields} from '../src/offline-policy.mjs';
const trip={id:'t',name:'가상',start:'2030-06-01',end:'2030-06-04',scope:'overseas'};
const plan=checkedPlan({schema:1,destinations:[{id:'s',countryCode:'KR',zone:'Asia/Seoul'},{id:'r',countryCode:'IT',zone:'Europe/Rome'}],visits:[{id:'v',destinationId:'r',order:0,state:'planned'}]},trip);
const booking={id:'b',segmentId:'v',kind:'reservation',archived:false,type:'transport',state:'booked',payment:'partial',amount:123.45,currency:'EUR',reference:'PRIVATE',cancelDate:'2030-06-01',cancelTime:'12:00',cancelZone:'Europe/Rome'};
const transport={id:'m',segmentId:'v',kind:'transport',archived:false,type:'air',departure:{destinationId:'s',date:'2030-06-01',time:'10:00'},arrival:{destinationId:'r',date:'2030-06-01',time:'16:00'},reservationId:'b',details:{flight:'F123',rail:'previous value'}};
const stay={id:'h',segmentId:'v',kind:'stay',archived:false,type:'transport',checkin:'2030-06-01',checkout:'2030-06-02',people:2,rooms:1,amount:null,currency:null,includedInTransport:true};
const normalize=rows=>normalizeServices(rows,plan,trip,currencies);
test('service round trip preserves IDs, original money, optional unknown cost and prior type details',()=>{
 const rows=normalize([booking,transport,stay]);const docs=rows.map(r=>({id:r.id,...serviceDocument(r)}));
 assert.deepEqual(readServiceDocuments(rows.map(r=>r.id),docs,plan,trip,currencies),rows);
 assert.equal(rows[2].amount,null);assert.equal(rows[2].includedInTransport,true);assert.equal(rows[0].amount,123.45);
 assert.equal(normalize([booking,{...transport,type:'train'},stay])[1].details.flight,'F123');
 assert.equal(serviceDelta(rows,rows).length,0);
});
test('fail closed for orphans, invalid time, unknown fields, cross-kind and archive of linked booking',()=>{
 for(const rows of [[transport],[{...booking,cancelZone:''},transport],[{...booking,unexpected:1}],[{...booking,id:'m'},transport],[{...booking,archived:true},transport]])assert.throws(()=>normalize(rows));
 const rows=normalize([booking,transport]);assert.throws(()=>serviceDelta(rows,[rows[0]]));assert.throws(()=>serviceDelta(rows,[rows[0],{...rows[1],segmentId:'other'}]));
 assert.throws(()=>readServiceDocuments(['b','m'],[{id:'b',...serviceDocument(rows[0])}],plan,trip,currencies));
});
test('read-only offline projection excludes private planning data',()=>{
 const p=projectOfflineFields({trip:{...trip,route:routeIndex(plan,1),routeRevision:1,routeText:'Rome'},schedules:[],notices:[],notes:[],photos:[],segmentServices:normalize([booking,transport])});
 assert.ok(!JSON.stringify(p).includes('PRIVATE'));assert.ok(!Object.hasOwn(p,'segmentServices'));assert.ok(!Object.hasOwn(p.trip,'route'));
});

test('unconfirmed endpoints stay explicitly unknown while fully specified DST/reverse times fail',()=>{
 const pending=normalize([{...transport,reservationId:null,departure:{destinationId:null,date:null,time:null},arrival:{destinationId:'r',date:'2030-06-02',time:null}}])[0];
 assert.deepEqual(pending.departure,{destinationId:null,date:null,time:null});
 assert.throws(()=>normalize([{...transport,reservationId:null,arrival:{...transport.arrival,date:'2030-06-01',time:'01:00'}}]));
});

import {serviceSummaries,readServiceSummaries,summaryViews,assertSummaryProjection,safeSummaryViews} from '../src/segment-service-summary.mjs';
import {buildSnapshot} from '../src/offline-policy.mjs';
import {projectShare} from '../src/core.mjs';
test('member summary allowlist excludes reservations, private fields and archived services',()=>{
 const records=normalize([booking,{...transport,memo:'PRIVATE-MEMO',serviceNumber:'PRIVATE-NO'},stay]);
 const summaries=serviceSummaries(records);assert.equal(summaries.length,2);
 assert.ok(!JSON.stringify(summaries).includes('PRIVATE'));assert.ok(!JSON.stringify(summaries).includes('reservationId'));
 assert.deepEqual(readServiceSummaries(summaries.map(r=>r.id),summaries,plan),summaries);
 assertSummaryProjection(summaries.map(r=>r.id),summaries,plan,records);
 assert.throws(()=>assertSummaryProjection(summaries.map(r=>r.id),[{...summaries[0],memo:'secret'},summaries[1]],plan,records));
 assert.throws(()=>assertSummaryProjection(summaries.map(r=>r.id),[{...summaries[0],type:'train'},summaries[1]],plan,records));
 assert.equal(serviceSummaries(records.map(r=>({...r,archived:true}))).length,0);
});
test('member offline summary has identical safe fields; guest/public links exclude it',()=>{
 const values=summaryViews(serviceSummaries(normalize([booking,transport,stay])),plan);
 const data={trip:{...trip,routeRevision:1},schedules:[],notices:[],photos:[],notes:[],serviceSummaries:values.map(r=>({...r,reference:'PRIVATE',amount:123,privateMemo:'PRIVATE'}))};
 const common={authorizedAt:100,now:100,serverAuthorized:true,guestAccepted:true,data};
 const snapshot=kind=>buildSnapshot({...common,scope:{kind,projectId:'demo',localId:'mock',tripId:'t'}});
 assert.deepEqual(snapshot('member').payload.serviceSummaries,values);
 assert.ok(!JSON.stringify(snapshot('member')).includes('PRIVATE'));assert.equal(snapshot('guest').payload.serviceSummaries,undefined);
 assert.ok(!Object.hasOwn(projectShare({trips:[trip],schedules:[],expenses:[],notices:[],serviceSummaries:values},'t'),'serviceSummaries'));
});
import {bookingSummaries,readBookingSummaries,assertBookingProjection,bookingViews} from '../src/segment-booking-summary.mjs';
test('BOOK-01~10 optional online booking projection and strict private/offline separation',()=>{
 const rows=normalize([{...booking,memo:'SECRET-MEMO'},transport,stay]);
 const projected=bookingSummaries(rows);
 assert.deepEqual(projected,[{id:'b',segmentId:'v',kind:'reservation',type:'transport',reference:'PRIVATE',amount:123.45,currency:'EUR'}]);
 assertBookingProjection(['b'],projected,plan,rows);
 assert.throws(()=>readBookingSummaries(['b'],[{...projected[0],memo:'SECRET'}],plan));
 assert.throws(()=>assertBookingProjection(['b'],[{...projected[0],amount:0}],plan,rows));
 const empty=normalize([{...booking,reference:'',amount:null,currency:null}]);
 assert.equal(empty[0].amount,null);assert.deepEqual(bookingSummaries(empty),[]);
 const refOnly=normalize([{...booking,amount:null,currency:null}]);
 assert.equal(bookingSummaries(refOnly)[0].amount,null);
 const zero=normalize([{...booking,reference:'',amount:0,currency:'EUR'}]);
 assert.equal(bookingSummaries(zero)[0].amount,0);
 assert.throws(()=>normalize([{...booking,amount:0,currency:null}]));
 assert.equal(bookingSummaries(normalize([{...booking,archived:true}])).length,0);
 const views=bookingViews(projected,plan);
 const data={trip:{...trip,routeRevision:1},schedules:[],notices:[],photos:[],notes:[],bookingSummaries:views};
 for(const kind of ['member','guest']){
  const snapshot=buildSnapshot({authorizedAt:100,now:100,serverAuthorized:true,guestAccepted:true,data,scope:{kind,projectId:'demo',localId:'mock',tripId:'t'}});
  assert.ok(!JSON.stringify(snapshot).includes('PRIVATE'));assert.ok(!Object.hasOwn(snapshot.payload,'bookingSummaries'));
 }
 assert.ok(!Object.hasOwn(projectShare({trips:[trip],schedules:[],expenses:[],notices:[],bookingSummaries:views},'t'),'bookingSummaries'));
});
import {stayScheduleIds,staySchedulePlan,stayScheduleChanges,stayFromSchedules} from '../src/segment-stay-link.mjs';
test('stay linkage uses stable IDs, optional time, no financial/private copy and explicit reverse dates',()=>{
 const source=normalize([{...stay,name:'가상 숙소',type:'hotel',amount:100,currency:'EUR',memo:'PRIVATE-MEMO',checkinTime:null,checkoutTime:'11:00'}])[0];
 const generated=staySchedulePlan(source,plan,trip);
 assert.deepEqual(generated.map(r=>r.id),stayScheduleIds(source));assert.deepEqual(generated.map(r=>r.time),['','11:00']);
 assert.ok(generated.every(r=>r.budget===0&&r.visitId==='v'&&r.destinationId==='r'));assert.ok(!JSON.stringify(generated).includes('PRIVATE'));
 assert.equal(stayScheduleChanges(source,plan,trip,[]).length,2);assert.deepEqual(stayScheduleChanges(source,plan,trip,generated),[]);
 const altered=generated.map((r,i)=>i===1?{...r,day:3,time:'10:00',memo:'schedule memo'}:r);
 const from=stayFromSchedules(source,plan,trip,altered);
 assert.equal(from.checkout,'2030-06-03');assert.equal(from.checkoutTime,'10:00');assert.equal(from.memo,source.memo);assert.equal(from.amount,100);
 assert.deepEqual(stayScheduleChanges(source,plan,trip,altered),[{id:generated[1].id,patch:{day:2,time:'11:00'}}]);
 assert.throws(()=>stayScheduleChanges(source,plan,trip,[altered[0],{...altered[1],timeFixed:true}]),/고정/);
 assert.throws(()=>stayScheduleChanges(source,plan,trip,[{...generated[0],id:'legacy'}]),/중복/);
 assert.throws(()=>stayFromSchedules(source,plan,trip,[generated[0]]),/먼저/);
 assert.throws(()=>stayScheduleChanges(source,plan,trip,[{...generated[0],archived:true}]),/상태/);
 assert.throws(()=>staySchedulePlan({...source,checkout:'2030-06-05'},plan,trip));
});
import {TRANSPORT_DETAIL_FIELDS,normalizeTransportDetails} from '../src/segment-services.mjs';
test('eight transport modes retain structured and legacy fields across type switches; private projections unchanged',()=>{
 const structured={vehicle:'기존 차량',flight:'기존 항공'};
 for(const [mode,specs] of Object.entries(TRANSPORT_DETAIL_FIELDS)){
  assert.ok(specs.length>=2,mode);
  for(const spec of specs)structured[spec.key]=spec.number?0:spec.options?spec.options[1][0]:'SECRET-'+spec.key;
 }
 assert.equal(Object.keys(TRANSPORT_DETAIL_FIELDS).length,8);
 for(const type of Object.keys(TRANSPORT_DETAIL_FIELDS)){
  // All types preserve previous mode inputs rather than losing them on selection changes.
  const rows=normalize([{...transport,type,reservationId:null,details:structured}]);
  assert.deepEqual(rows[0].details,structured);
  const docs=rows.map(r=>({id:r.id,...serviceDocument(r)}));
  assert.deepEqual(readServiceDocuments(rows.map(r=>r.id),docs,plan,trip,currencies),rows);
  assert.ok(!JSON.stringify(serviceSummaries(rows)).includes('SECRET'));
  assert.ok(!JSON.stringify(bookingSummaries(rows)).includes('SECRET'));
 }
 assert.deepEqual(normalizeTransportDetails({vehicle:'기존 값'}),{vehicle:'기존 값'});
 for(const details of [{walkKm:-1},{walkKm:Infinity},{walkKm:'10'},{walkKm:40076},{carUse:'unknown'},{airSeat:123},{airGate:'x'.repeat(121)},{unapproved:'value'}])assert.throws(()=>normalizeTransportDetails(details));
 assert.deepEqual(normalizeTransportDetails({walkKm:null,airSeat:'001A',carUse:''}),{walkKm:null,airSeat:'001A',carUse:''});
});
import {expenseTarget,validateExpenseLinks,expenseLinkDocument,expenseLinkView} from '../src/segment-expense-links.mjs';
import {projectGroupLedger} from '../src/group-ledger-source.mjs';
test('DEV09 canonical payment link never duplicates amounts, supports partial payments and rejects orphan or included stay',()=>{
 const records=normalize([booking,transport,stay]),target=expenseTarget(records,'m');
 assert.equal(target.id,'b');assert.throws(()=>expenseTarget(records,'h'),/운송요금/);
 const a={id:'e1',amount:1000},b={id:'e2',amount:2000},data=expenseLinkDocument(target),links=[{id:a.id,...data},{id:b.id,...data}];
 assert.deepEqual(validateExpenseLinks(links,records,[a,b]),links);
 assert.equal(expenseLinkView(links,records,[a,b]).reduce((n,l)=>n+l.expense.amount,0),3000);
 assert.throws(()=>validateExpenseLinks([...links,links[0]],records,[a,b]));
 assert.throws(()=>validateExpenseLinks(links,records,[a]));
 assert.throws(()=>validateExpenseLinks([{...links[0],amount:1000}],records,[a,b]));
 const ledger=projectGroupLedger({config:{policy:{shared:true,fund:true},participantIds:['a','b'],treasurerId:'a'},legacyExpenses:[a,b],classifications:[{sourceId:'e1',kind:'commonFund',payerId:'a',beneficiaryId:''},{sourceId:'e2',kind:'commonFund',payerId:'a',beneficiaryId:''}]});
 assert.equal(ledger.rows.length,2);assert.equal(ledger.rows.reduce((n,r)=>n+r.amount,0),3000);
});

import {createBackupStore} from '../src/backup-store.mjs';
test('DEV11 BK-05/06 full backup detects changed, added or removed financial rows even without root revision change',async()=>{
 const original={e1:{amount:14000,fx:{payment:{currency:'EUR',foreignMinor:1000,rateMicros:1400000000},history:[]}}};
 const snapshot=rows=>({docs:Object.entries(rows).map(([id,data])=>({id,data:()=>structuredClone(data)}))});
 const root={name:'synthetic',start:'2030-06-01',end:'2030-06-04',scope:'overseas'};
 async function run(second){
  let reads=0;
  const db={
   doc:(_,...p)=>p,collection:(_,...p)=>p,query:p=>p,where:()=>null,
   getDocFromServer:async p=>({exists:()=>p.length===2,data:()=>structuredClone(root)}),
   getDocsFromServer:async p=>p.join('/')==='trips/t/expenses'?snapshot(++reads===1?original:second):snapshot({})
  };
  return createBackupStore({db,f:null,session:async()=>({role:'master',uid:'mock'})}).exportTrip('t',{full:true});
 }
 const stable=await run(original);
 assert.deepEqual(stable.records.find(r=>r.path[2]==='expenses').data,original.e1);
 for(const second of [{e1:{...original.e1,amount:15000}},{e1:{...original.e1,fx:{...original.e1.fx,payment:{...original.e1.fx.payment,rateMicros:1500000000}}}},{...original,e2:{amount:1}},{}])
  await assert.rejects(run(second),/백업 중 지출/);
});
