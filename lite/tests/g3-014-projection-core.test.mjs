import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Timestamp} from 'firebase/firestore';
import {publicScheduleSource,preparePublicScheduleSources,expandPublicSchedules} from '../src/fresh-share-schedules.mjs';
const trip={start:'2027-01-01',end:'2027-02-01'};
const single={kind:'single',row:{day:1,time:'09:00',place:'one',category:'관광',memo:'SECRET',budget:7}};
const stamp=n=>Timestamp.fromDate(new Date('2027-01-02T'+n+':00:00Z'));
test('R01 legacy linked block timestamps UTC explicit, retired/private data omitted',()=>{
 const block={kind:'service',start:stamp('09'),end:stamp('17'),startFixed:true};
 const page={kind:'page',active:true,events:{times:{p1:stamp('10'),p2:stamp('11'),p3:stamp('13'),p4:stamp('14')},retired:['p1','p2'],locked:['p3']}};
 const projected=[publicScheduleSource(block),publicScheduleSource(page)];
 assert.deepEqual(Object.keys(projected[1].times),['p3','p4']);
 assert.equal(publicScheduleSource({...page,active:false}),null);
 const rows=expandPublicSchedules(projected,trip);assert.deepEqual(rows.map(x=>x.time),['09:00','13:00','14:00','17:00']);assert.ok(rows.every(x=>x.day===2&&x.place.includes('UTC')));
});
test('R02 expanded display limit independent of source count and preserves source input',()=>{
 const stay={kind:'domainPublic',data:{service:{kind:'stay',name:'stay',checkin:'2027-01-02',checkout:'2027-01-16',checkinTime:'15:00',checkoutTime:'11:00',stayPlan:{morning:'09:00',evening:'20:00',locked:'0'.repeat(28),completed:'0'.repeat(28)}},booking:{reference:'SECRET'}}};
 const items=[...Array.from({length:14},(_,i)=>({id:'s'+i,data:stay})),...Array.from({length:8},(_,i)=>({id:'n'+i,data:single}))];
 const projected=preparePublicScheduleSources(items,trip);
 assert.equal(expandPublicSchedules(projected.map(x=>x.data),trip).length,400);
 assert.throws(()=>preparePublicScheduleSources([...items,{id:'extra',data:single}],trip),/한도/);
 assert.ok(!JSON.stringify(projected).includes('SECRET'));
 assert.equal(stay.data.booking.reference,'SECRET');
 assert.equal(single.row.budget,7);
});
