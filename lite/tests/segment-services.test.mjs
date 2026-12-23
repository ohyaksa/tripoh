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
