import test from 'node:test';
import assert from 'node:assert/strict';
import {checkedPlan,routeDelta,routeText,hydratePlan,routeIndex,emptyPlan,assertLink,arrivalFields} from '../src/route-plan.mjs';
import {instants,wallTime,localRows,routeFocus,zoneAt} from '../src/route-time.mjs';
import {tripClock,todayCardStates,nextPlannedAt} from '../src/preference-timeline.mjs';
import {chooseCover,coverKey,common,legacyCoverPlan} from '../src/route-cover.mjs';
import {projectShare} from '../src/core.mjs';
import {buildSnapshot,checkSnapshot,OFFLINE_WINDOW_MS} from '../src/offline-policy.mjs';
import {makeDraft} from '../src/offline-queue.mjs';
import {regionalPlaceQuery,locationLink} from '../src/map-provider.mjs';
import {forecast} from '../src/route-weather.mjs';
import {suggestDestination} from '../src/multi-destination.mjs';
const trip={id:'route',name:'가상 여행',start:'2027-05-01',end:'2027-05-08',scope:'overseas'};
const d=(id,countryCode,city,zone,currency)=>({id,countryCode,city,region:'',zone,currency,archived:false});
const rome=d('a','IT','로마','Europe/Rome','EUR'),milan=d('b','IT','밀라노','Europe/Rome','EUR'),bern=d('c','CH','베른','Europe/Zurich','CHF'),paris=d('d','FR','파리','Europe/Paris','EUR'),seoul=d('e','KR','서울','Asia/Seoul','KRW');
const plan=(destinations,ids=[])=>checkedPlan({schema:1,destinations,visits:ids.map((destinationId,order)=>({destinationId,id:'v'+order,state:'confirmed',start:trip.start,end:trip.start,order}))},trip);
const europe=plan([rome,milan,bern,paris],['a','b','c','d','a']);
test('T02 T03 T04 legacy projection is optional, mixed scopes and fake codes rejected',()=>{
 assert.deepEqual(hydratePlan(trip,[],[]),emptyPlan());
 assert.throws(()=>checkedPlan(europe,{...trip,scope:'domestic'}));
 assert.throws(()=>plan([{...rome,countryCode:'ZZ'}]));assert.throws(()=>plan([{...rome,currency:'XXX'}]));
 assert.equal(checkedPlan(plan([seoul,d('busan','KR','부산','Asia/Seoul','KRW')]),{...trip,scope:'kr'}).destinations.length,2);
});
test('T05 T06 T09 T10 T11 revisit order and ambiguous same-day choices',()=>{
 assert.match(routeText(plan([rome,milan],['a','b'])),/로마 → 이탈리아 · 밀라노/);
 assert.equal(suggestDestination({plan:europe,day:trip.start}).kind,'ambiguous');
 assert.equal(suggestDestination({plan:europe,day:trip.start,manual:{destinationId:'a',visitId:'v4'}}).kind,'manual');
 assert.equal(routeText(europe).split('로마').length,3);
 assert.throws(()=>assertLink({destinationId:'a',visitId:'v0',day:2},europe,trip),/방문 날짜/);
});
test('T12 DST gap, repeated local hour and date line',()=>{
 assert.equal(instants('2027-03-14','02:30','America/New_York').length,0);
 const repeated=instants('2027-11-07','01:30','America/New_York');
 assert.equal(repeated[1]-repeated[0],3600000);
 assert.equal(wallTime(instants('2027-05-03','09:00','Pacific/Kiritimati')[0],'Pacific/Honolulu'),'2027-05-02T09:00');
 assert.throws(()=>arrivalFields({arrival:{date:'2027-02-29',time:'10:00',destinationId:'a'}}));
});
test('T12 local time order, split zones within one country and true next schedule',()=>{
 const p=plan([d('west','US','LA','America/Los_Angeles','USD'),d('east','US','NY','America/New_York','USD')]);
 const rows=localRows(trip,p,[{id:1,destinationId:'west',day:1,time:'09:00'},{id:2,destinationId:'east',day:1,time:'10:00'}]);
 const now=Date.parse('2027-05-01T15:00:00Z'),m={...trip,route:routeIndex(p,1),localZone:zoneAt(p,rows,now)};
 const clock=tripClock(m,{timeBasis:'destination'},new Date(now));
 assert.equal(clock.time,'11:00');assert.equal(nextPlannedAt(m,rows,clock).id,1);assert.equal(routeFocus(rows,now).previous.id,2);
 assert.equal(todayCardStates(m,rows,clock).get(1),'next');
});
test('T15 T16 no implicit erasure, retarget or extra destination identity in delta',()=>{
 assert.throws(()=>routeDelta(europe,emptyPlan()),/삭제/);
 assert.throws(()=>routeDelta(europe,plan(europe.destinations,['b','a','c','d','a'])),/교체/);
 const renamed=structuredClone(europe);renamed.destinations[0].city='다른 도시';
 assert.throws(()=>routeDelta(europe,renamed));
});
test('T20 index hydration requires each referenced record',()=>{
 const root={...trip,routeWrite:1,route:routeIndex(europe,1)};
 assert.deepEqual(hydratePlan(root,europe.destinations,europe.visits),europe);
 assert.throws(()=>hydratePlan(root,europe.destinations,europe.visits.slice(1)));
});
test('T22 confirmed route only, no internal IDs, pending candidates or extra fields',()=>{
 const p=structuredClone(europe);p.visits[2].state='planned';
 const t={...trip,route:routeIndex(p,1)};
 const out=projectShare({trips:[t],serverTripId:t.id,publicRoute:routeText(p,{publicOnly:true})},t.id);
 assert.match(out.trip.routeText,/파리/);
 assert.doesNotMatch(JSON.stringify(out),/베른|destinationId|visitId|v4|zone|currency/);
});
test('T23 member snapshot double projection, expense identity, guest exclusion and expiry',()=>{
 const scope={projectId:'demo',kind:'member',localId:'user',tripId:trip.id};
 const input={scope,authorizedAt:1,now:2,serverAuthorized:true,data:{trip:{...trip,routeRevision:4,routeText:routeText(europe)},schedules:[{id:'s',destinationId:'a',visitId:'v0',day:1,routePlace:'로마',place:'시장'}],notices:[]}};
 const snapshot=buildSnapshot(input),row=snapshot.payload.schedules[0];
 assert.equal(row.routePlace,'로마');
 assert.equal(checkSnapshot(snapshot,scope,OFFLINE_WINDOW_MS+1).ok,false);
 const op=makeDraft(scope,{kind:'expense-create',payload:{...row,routeRevision:4,recordRevision:1,scheduleId:'s',amount:50}});
 assert.equal(op.payload.visitId,'v0');assert.equal(op.payload.routeRevision,4);
 const guest=buildSnapshot({...input,guestAccepted:true,scope:{...scope,kind:'guest'}});
 assert.equal(guest.payload.schedules[0].destinationId,undefined);
});
test('T25 private image, city, region, country, continent, fallback, three-panel limit',()=>{
 const photo={id:'own',src:'data:image/jpeg;base64,AAAA'};
 const assets=[rome,milan,paris,bern,seoul].flatMap(d=>['city','region','country'].map(scope=>({scope,id:scope+d.id,key:coverKey(d,scope),src:'./icons/test.jpg'})));
 const options={assets};
 assert.equal(chooseCover(europe,{...options,photo}).items[0],photo);
 assert.deepEqual(chooseCover(plan([rome,milan]),options).items.map(x=>x.id),['citya','cityb']);
 const regional={...rome,region:'라치오'};
 assert.equal(chooseCover(plan([regional]),{assets:[{scope:'region',key:coverKey(regional,'region'),id:'lazio',src:'./icons/test.jpg'}]}).items[0].id,'lazio');
 const many=chooseCover(plan([...europe.destinations,seoul]),options);
 assert.equal(many.items.length,3);assert.equal(many.extra,1);assert.equal(many.items[0].scope,'country');
 assert.equal(chooseCover(plan([rome]),{continents:{IT:'EU'},assets:[{id:'eu',scope:'continent',key:'EU',src:'./icons/eu.webp'}]}).items[0].id,'eu');
 assert.equal(chooseCover(emptyPlan()).items[0],common);
});
test('MULTI-06 country and district qualify ambiguous searches, no invented forecast',async()=>{
 const q=regionalPlaceQuery('시청',{country:'미국',scope:'overseas',area:'텍사스 파리'});
 assert.match(q,/미국.*텍사스.*파리.*시청/);assert.match(decodeURIComponent(locationLink({place:'광장',routePlace:'파리'},'overseas')),/파리/);
 await assert.rejects(forecast({},trip.start,trip.start,()=>assert.fail()),/좌표/);
});

 test('legacy cover projection preserves input and permits explicitly indexed aliases only',()=>{
 const old={scope:'domestic',region:'경기도',area:'수원시'};
 const before=structuredClone(old),p=legacyCoverPlan(old);
 assert.deepEqual(old,before);
 const asset={id:'suwon',scope:'city',key:'KR|경기도|수원',aliases:['KR|경기도|수원시'],src:'./icons/suwon.webp'};
 assert.equal(chooseCover(p,{assets:[asset]}).items[0].id,'suwon');
 assert.equal(chooseCover(legacyCoverPlan({scope:'overseas',region:'유럽',area:'로마'}),{assets:[asset]}).items[0].id,common.id);
 assert.equal(legacyCoverPlan({scope:'overseas',country:'이탈리아',area:'로마'}).destinations[0].countryCode,'IT');
 });
