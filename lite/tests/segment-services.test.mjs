import test from 'node:test';
import assert from 'node:assert/strict';
import {TRANSPORT_TYPES,STAY_TYPES,RESERVATION_TYPES,transportType,stayType,reservationStatus,segmentServiceIndex,stayPeriod,localEndpoint,reservationAmount,transportElapsed} from '../src/segment-services.mjs';
test('service categories and independent booking/payment states',()=>{
 assert.equal(TRANSPORT_TYPES.length,8);assert.equal(STAY_TYPES.length,4);assert.equal(RESERVATION_TYPES.length,6);
 for(const t of TRANSPORT_TYPES)assert.equal(transportType(t),t);
 for(const t of STAY_TYPES)assert.equal(stayType(t),t);
 assert.throws(()=>transportType('invalid'));
 for(const state of ['unbooked','booked','canceled'])for(const payment of ['unpaid','partial','paid','refunded'])assert.deepEqual(reservationStatus({type:'stay',state,payment}),{type:'stay',state,payment});
});
test('multiple services retain segment identity and reject duplicates or orphan links',()=>{
 const rows=[{id:'a',segmentId:'s',kind:'transport',type:'air'},{id:'b',segmentId:'s',kind:'stay',type:'hotel'},{id:'c',segmentId:'s',kind:'stay',type:'rental'},{id:'d',segmentId:'s',kind:'reservation',type:'stay',state:'booked',payment:'partial'}];
 const snapshot=JSON.stringify(rows);const index=segmentServiceIndex(['s','t'],rows);
 assert.equal(index.get('s').length,4);assert.equal(index.get('t').length,0);assert.equal(JSON.stringify(rows),snapshot);
 assert.throws(()=>segmentServiceIndex(['s'],[rows[0],rows[0]]));assert.throws(()=>segmentServiceIndex(['t'],rows));
});
test('stay dates, endpoint validation and original currency',()=>{
 assert.equal(stayPeriod('2030-06-01','2030-06-01').nights,0);assert.equal(stayPeriod('2030-06-01','2030-06-03').nights,2);
 assert.throws(()=>stayPeriod('2030-02-30','2030-03-02'));assert.throws(()=>stayPeriod('2030-06-03','2030-06-01'));
 assert.throws(()=>localEndpoint({destinationId:'s',date:'2030-06-01',time:'24:00'}));
 assert.deepEqual(reservationAmount(12.5,'EUR',['EUR']),{amount:12.5,currency:'EUR'});assert.throws(()=>reservationAmount(-1,'EUR',['EUR']));
});
test('transport elapsed time uses UTC and rejects ambiguous local times',()=>{
 const ds=[{id:'s',zone:'Asia/Seoul'},{id:'r',zone:'Europe/Rome'}];
 const e=(destinationId,date,time)=>({destinationId,date,time});
 assert.equal(transportElapsed(e('s','2030-06-01','10:00'),e('r','2030-06-01','16:00'),ds).minutes,780);
 assert.equal(transportElapsed(e('s','2030-06-01','23:30'),e('s','2030-06-02','00:30'),ds).minutes,60);
 assert.throws(()=>transportElapsed(e('r','2030-03-31','02:30'),e('s','2030-04-01','10:00'),ds));
 assert.throws(()=>transportElapsed(e('s','2030-06-02','10:00'),e('s','2030-06-01','10:00'),ds));
});

import {stayDetails,bookingDetails,transportDetails,validateServiceLinks,cancellationInstant} from '../src/segment-services.mjs';
test('lodging details retain original currency and optional facilities',()=>{
 const v={type:'hotel',name:'Hotel',checkin:'2030-06-01',checkout:'2030-06-03',people:3,rooms:1,amount:200,currency:'EUR',breakfast:true,parking:false,mapUrl:'https://example.com/map'};
 const r=stayDetails(v,['EUR']);assert.equal(r.nightlyAverage,100);assert.equal(r.breakfast,true);assert.equal(r.parking,false);assert.equal(r.currency,'EUR');
 assert.equal(stayDetails({...v,checkout:v.checkin},['EUR']).nightlyAverage,null);
 assert.throws(()=>stayDetails({...v,rooms:0},['EUR']));assert.throws(()=>stayDetails({...v,mapUrl:'javascript:alert(1)'},['EUR']));
});
test('booking detail links and cancellation deadlines',()=>{
 const b={type:'stay',state:'booked',payment:'partial',amount:100,currency:'EUR',cancelDate:'2030-06-01',cancelTime:'12:00',url:'https://example.com'};
 assert.equal(bookingDetails(b,['EUR']).payment,'partial');
 assert.throws(()=>bookingDetails({...b,url:'https://user:pass@example.com'},['EUR']));
 assert.equal(cancellationInstant(b,'Europe/Rome'),Date.parse('2030-06-01T10:00Z'));
 assert.throws(()=>cancellationInstant({cancelTime:'12:00'},'Europe/Rome'));
 assert.throws(()=>cancellationInstant({cancelDate:'2030-03-31',cancelTime:'02:30'},'Europe/Rome'));
 const rows=[{id:'b',segmentId:'s',kind:'reservation',...b},{id:'h',segmentId:'s',kind:'stay',type:'hotel',reservationId:'b'}];
 assert.equal(validateServiceLinks(['s'],rows).get('s').length,2);
 assert.throws(()=>validateServiceLinks(['s'],[rows[1]]));
 assert.throws(()=>validateServiceLinks(['s','t'],[rows[0],{...rows[1],segmentId:'t'}]));
 assert.throws(()=>validateServiceLinks(['s'],[{...rows[0],type:'transport'},rows[1]]));
});
test('transport details preserve endpoints and calculate elapsed minutes',()=>{
 const v={type:'air',departure:{destinationId:'s',date:'2030-06-01',time:'10:00'},arrival:{destinationId:'r',date:'2030-06-01',time:'16:00'},operator:'Air',serviceNumber:'123',reservationId:'b'};
 const r=transportDetails(v,[{id:'s',zone:'Asia/Seoul'},{id:'r',zone:'Europe/Rome'}]);
 assert.equal(r.minutes,780);assert.equal(r.reservationId,'b');assert.deepEqual(r.departure,v.departure);
});

test('optional reservation and lodging money distinguishes blank and zero',()=>{
 assert.deepEqual(reservationAmount(null,null,['EUR']),{amount:null,currency:null});
 assert.deepEqual(reservationAmount(0,'EUR',['EUR']),{amount:0,currency:'EUR'});
 assert.throws(()=>reservationAmount(0,null,['EUR']));
 assert.throws(()=>reservationAmount(Infinity,'EUR',['EUR']));
 assert.equal(stayDetails({type:'hotel',checkin:'2030-06-01',checkout:'2030-06-03',people:1,rooms:1,amount:null,currency:null},['EUR']).nightlyAverage,null);
});

import {checkedPlan,routeDelta,routeIndex,hydratePlan,routeText} from '../src/route-plan.mjs';
import {suggestDestination} from '../src/multi-destination.mjs';
import {projectLegacySegments} from '../src/segment-compat.mjs';
test('DEV13 persistent segment types and explicit date lock retain legacy state, prevent date edits until unlocked',()=>{
 const trip={scope:'overseas',start:'2030-06-01',end:'2030-06-06'};
 const base=checkedPlan({schema:1,destinations:[{id:'d',countryCode:'IT',city:'로마',zone:'Europe/Rome'}],visits:[{id:'v',destinationId:'d',order:0,state:'planned',start:trip.start,end:'2030-06-02'}]},trip);
 assert.equal(Object.hasOwn(base.visits[0],'dateLocked'),false);
 assert.equal(projectLegacySegments(base,trip)[0].type,null);
 for(const segmentType of ['stay','move','mixed']){
  const next=checkedPlan({...base,visits:[{...base.visits[0],segmentType,dateLocked:true}]},trip);
  assert.equal(next.visits[0].state,'planned');assert.equal(projectLegacySegments(next,trip)[0].type,segmentType);
  const edits=routeDelta(base,next);assert.equal(edits.length,1);assert.equal(edits[0].data.dateLocked,true);
  const {id,order,...v}=next.visits[0];
  assert.deepEqual(hydratePlan({...trip,route:routeIndex(next,2),routeWrite:2},next.destinations,[{id,...v}]),next);
  assert.equal(suggestDestination({plan:next,day:trip.start}).kind,'auto');assert.match(routeText(next,{publicOnly:true}),/로마/);
  assert.throws(()=>routeDelta(next,{...next,visits:[{...next.visits[0],end:'2030-06-03',dateLocked:false}]}),/고정/);
  assert.throws(()=>routeDelta(next,base),/삭제/);
  const unlocked={...next,visits:[{...next.visits[0],dateLocked:false}]};assert.equal(routeDelta(next,unlocked).length,1);
  assert.equal(suggestDestination({plan:unlocked,day:trip.start}).kind,'recommend');
  assert.equal(routeDelta(unlocked,{...unlocked,visits:[{...unlocked.visits[0],end:'2030-06-03'}]}).length,1);
 }
 for(const fields of [{segmentType:'other'},{dateLocked:'true'},{dateLocked:true,end:null}])assert.throws(()=>checkedPlan({...base,visits:[{...base.visits[0],...fields}]},trip));
});
