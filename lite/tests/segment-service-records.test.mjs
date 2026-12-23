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
