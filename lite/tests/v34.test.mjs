import test from 'node:test';import assert from 'node:assert/strict';import {filterTrips,tripDay,timeBand,expenseSeed,displayStatus,nearbySchedules,briefingSchedules,briefingTrip,regionOptions} from '../src/travel-home.mjs';
test('여행 연도·상태·국내외·그룹 필터, 보관 제외, 최신순',()=>{const r=[{id:'a',start:'2027-01-01',scope:'kr',status:'완료대기중',groupId:'g'},{id:'b',start:'2026-01-01',scope:'overseas',status:'계획중',groupId:'g'},{id:'c',start:'2027-02-01',scope:'domestic',status:'완료 대기중',groupId:'g',archived:true}];assert.deepEqual(filterTrips(r,{scope:'domestic',year:'2027',status:'완료 대기중',group:'g'}).map(x=>x.id),['a']);assert.deepEqual(filterTrips(r).map(x=>x.id),['a','b']);});
test('여행 날짜 요일과 오전 오후, 연결 지출 초기값',()=>{assert.equal(tripDay('2027-01-01',2),'27/01/02 (토)');assert.equal(timeBand('09:30'),'오전');assert.equal(timeBand('12:00'),'오후');assert.equal(timeBand('25:00'),'시간 미정');assert.deepEqual(expenseSeed({id:'s',place:'식당',budgetCategory:'식당'}),{stage:'여행중',scheduleId:'s',cat:'식당',place:'식당',amount:0,memo:''});});
test('calendar status, nearby expense suggestions and briefing without server writes',()=>{const t={id:'t',start:'2027-01-01',end:'2027-01-02',status:'계획중'},rows=[{id:'a',day:1,time:'09:00'},{id:'b',day:1,time:'12:00'},{id:'c',day:2,time:'08:00'},{id:'d',day:1,time:'11:00',archived:true}];assert.equal(displayStatus(t,'2026-12-31'),'계획중');assert.equal(displayStatus(t,'2027-01-01'),'여행중');assert.equal(displayStatus(t,'2027-01-03'),'완료 대기중');assert.equal(displayStatus({...t,status:'여행완료'},'2027-01-01'),'여행완료');const now=new Date(2027,0,1,11,40);assert.deepEqual(nearbySchedules(t,rows,now).map(s=>s.id),['b','a']);assert.deepEqual(briefingSchedules(t,rows,now).map(x=>x.s.id),['a','b']);assert.deepEqual(briefingSchedules(t,rows,new Date(2026,11,25)).map(x=>x.s.id),['a','b']);assert.equal(briefingTrip([t],new Date(2026,11,24)),null);assert.equal(briefingTrip([t],new Date(2026,11,25)).id,'t');});
test('legacy V1.5 region lists',()=>{assert.deepEqual(regionOptions('domestic'),['강원도','수도권','충청권','전라도','경상도','제주도']);assert.deepEqual(regionOptions('kr'),regionOptions('domestic'));assert.deepEqual(regionOptions('overseas'),['일본','중국','아시아','유럽','북아메리카','남아메리카','오세아니아','아프리카']);});
import {homeTripSections} from '../src/travel-home.mjs';
const fixture=(id,start,end,scope='domestic',status='계획중',archived=false)=>({id,name:id,start,end,scope,status,archived});
test('v0.1 startup priority and seven day boundary',()=>{
 const now=()=> '2026-12-25',ended=fixture('ended','2026-12-01','2026-12-03'),up=fixture('up','2027-01-01','2027-01-03'),far=fixture('far','2027-01-02','2027-01-03'),active=fixture('active','2026-12-24','2026-12-26');
 assert.equal(briefingTrip([far],now),null);
 assert.equal(briefingTrip([ended,far],now).id,'ended');
 assert.equal(briefingTrip([ended,up],now).id,'up');
 assert.equal(briefingTrip([ended,up,active],now).id,'active');
 assert.equal(briefingTrip([{...ended,status:'여행완료'},{...active,archived:true}],now),null);
});
test('v0.1 home sections preserve ids and limits',()=>{
 const rows=[fixture('a','2027-01-01','2027-01-02'),fixture('b','2027-02-01','2027-02-02','overseas'),fixture('c','2026-12-01','2026-12-03','kr','여행완료'),fixture('d','2026-11-01','2026-11-03','global','여행완료'),fixture('e','2027-03-01','2027-03-03','kr','계획중',true)];
 const before=JSON.stringify(rows),s=homeTripSections(rows,()=> '2026-12-25');
 assert.equal(s.upcoming.id,'a');assert.equal(s.completed.id,'c');
 assert.deepEqual(s.recent.map(t=>t.id),['b','a','c']);assert.deepEqual(s.domestic.map(t=>t.id),['a','c']);assert.deepEqual(s.overseas.map(t=>t.id),['b']);assert.equal(JSON.stringify(rows),before);
});

test('HOME-02 trip-local date boundary, ended priority and read-only selection',()=>{
 const a=fixture('a','2027-01-01','2027-01-02','overseas'),b=fixture('b','2027-01-01','2027-01-02'),old=fixture('old','2026-12-01','2026-12-03'),recent=fixture('recent','2026-12-10','2026-12-12');
 const rows=[a,b,old,recent],before=JSON.stringify(rows);
 assert.equal(briefingTrip([a,b],t=>t.id==='a'?'2026-12-25':'2026-12-24').id,'a');
 assert.equal(briefingTrip([a,old],()=> '2027-01-02').id,'a');
 assert.equal(displayStatus(a,'2027-01-02'),'여행중');
 assert.equal(displayStatus(a,'2027-01-03'),'완료 대기중');
 assert.equal(briefingTrip([old,recent],()=> '2026-12-25').id,'recent');
 assert.equal(briefingTrip([a],()=> '2027-01-03').id,'a');
 assert.equal(JSON.stringify(rows),before);
});
