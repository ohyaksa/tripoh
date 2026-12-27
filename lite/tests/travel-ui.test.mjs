import test from 'node:test';import assert from 'node:assert/strict';import {totals} from '../src/travel-ui.mjs';
test('서버 여행 통계, 순수 여행비용 및 혼합 분류',()=>{const a=[{budget:1000,budgetCategory:'식당'},{budget:100,budgetCategory:'쇼핑'}],b=[{amount:800,cat:'식당'},{amount:50,cat:'쇼핑'}];assert.deepEqual(totals(a,b),{budget:1100,actual:850,pureBudget:1000,pureActual:800});assert.equal(totals(a,[{amount:50,cat:'쇼핑·기념품'}]).pureActual,null);});

import {settlementAmounts,settlementReport} from '../src/ledger-stats.mjs';
import {segmentEstimate} from '../src/route-weather.mjs';
test('V1.5 equal split and 100-won rounding, exclusion and invalid count',()=>{assert.deepEqual(settlementAmounts(10001,3),{exact:3334,rounded:3400,roundedTotal:10200,excess:199});assert.throws(()=>settlementAmounts(10,0));const t={name:'가상',start:'2027-01-01',end:'2027-01-02'};const r=settlementReport(t,[],[{id:'1',cat:'식당',place:'식사',amount:10000},{id:'2',cat:'쇼핑',place:'선물',amount:1000}],['식당','쇼핑'],2,true);assert.match(r,/1인당 균등 분담 5,000원/);assert.doesNotMatch(r,/선물/);});
test('V1.5 automatic leg estimate and independent manual overrides',()=>{assert.equal(segmentEstimate({lat:null,lng:null},{lat:1,lng:2}).km,null);const v=segmentEstimate({lat:0,lng:0,manualMins:12},{lat:0,lng:1});assert.ok(v.km>140&&v.km<146);assert.equal(v.mins,12);assert.equal(v.manualMins,true);assert.equal(segmentEstimate({manualKm:0},{lat:1,lng:2}).km,0);});

import {expenseWhen,sortExpenses} from '../src/ledger-stats.mjs';
test('actual expense date is independent of linked schedule; legacy fallback is labeled',()=>{const map=new Map([['s',{day:2,time:'10:00'}]]);const a={id:'a',stage:'여행중',scheduleId:'s'},b={id:'b',stage:'여행중',spentDate:'2027-04-01',spentTime:'08:00'};assert.match(expenseWhen(a,map,'2027-04-01').label,/연결 일정 기준/);assert.equal(expenseWhen(b,map,'2027-04-01').label,'2027-04-01 08:00');assert.deepEqual(sortExpenses([a,b],map,'2027-04-01').map(e=>e.id),['b','a']);});

import {businessSheets,buildBusinessWorkbook} from '../src/excel-workbook.mjs';
test('native Excel workbook separates data sheets, includes archives, treats formula-like strings as text',()=>{const core={format:'tripoh-core-export',state:{trips:[{id:'t',name:'=1+1'}],schedules:[{id:'s',place:'A & B',budget:1234,archived:true,alternatives:[{name:'대안',budget:0}]}],expenses:[{id:'e',place:'가상',amount:900,spentDate:'2027-04-01'}]}};const sheets=businessSheets(core);assert.equal(sheets.length,8);assert.equal(sheets[3].rows[1][2],'대안');const bytes=buildBusinessWorkbook(core),view=new DataView(bytes.buffer);assert.equal(view.getUint32(0,true),0x04034b50);const decode=new TextDecoder();let i=0,files=new Map();while(view.getUint32(i,true)===0x04034b50){const n=view.getUint16(i+26,true),e=view.getUint16(i+28,true),size=view.getUint32(i+18,true),p=i+30+n+e;files.set(decode.decode(bytes.slice(i+30,i+30+n)),decode.decode(bytes.slice(p,p+size)));i=p+size;}assert.equal(files.size,12);assert.match(files.get('xl/worksheets/sheet2.xml'),/t="inlineStr"><is><t xml:space="preserve">=1\+1/);assert.match(files.get('xl/worksheets/sheet3.xml'),/A &amp; B/);assert.match(files.get('xl/worksheets/sheet3.xml'),/<v>1234<\/v>/);assert.equal(view.getUint32(bytes.length-22,true),0x06054b50);});

import {classifyPlace} from '../src/place-category.mjs';
test('V42 typed place categories and selected Kakao metadata precedence',()=>{
 for(const [name,category,budget] of [['스타벅스 제주점','카페','카페/간식'],['오사카 호텔','숙박','숙박비'],['오사카성','관광','관광비/입장료'],['이마트','장보기','장보기'],['제주공항','교통비','교통비'],['라멘','식당','식당'],['道の駅','휴게소','카페/간식'],['Tokyo Hotel','숙박','숙박비'],['귀가','출발/귀가','교통비']])assert.deepEqual(classifyPlace(name),{category,budgetCategory:budget,source:'name'});
 assert.equal(classifyPlace('알 수 없는 상호'),null);assert.equal(classifyPlace('호텔 카페'),null);assert.equal(classifyPlace(''),null);
 assert.deepEqual(classifyPlace('가상 식당',{category_group_code:'CE7'}),{category:'카페',budgetCategory:'카페/간식',source:'kakao'});
 assert.equal(classifyPlace('가상',{category_group_code:'',category_name:'가정,생활 > 쇼핑몰'}).category,'쇼핑');
 assert.equal(classifyPlace('가상',{category_group_code:'FD6',category_name:'교통 > 휴게소'}).category,'휴게소');
});

import {destinationProfile,validateRate,convertAmount} from '../src/overseas-tools.mjs';
test('V43 foreign currency and time zone are destination-based; no unknown country guess',()=>{
 assert.deepEqual(destinationProfile({region:'일본',area:'오사카'}),{currency:'JPY',zone:'Asia/Tokyo'});
 assert.deepEqual(destinationProfile({region:'유럽',country:'독일'}),{currency:'EUR',zone:'Europe/Berlin'});
 assert.deepEqual(destinationProfile({region:'북아메리카',country:'미국'}),{currency:'USD',zone:null});
 assert.deepEqual(destinationProfile({region:'유럽',name:'오사카'}),{currency:'',zone:null});
 assert.equal(convertAmount('1000',9),9000);assert.equal(convertAmount('9000',9,true),1000);assert.equal(convertAmount('',9),null);assert.equal(convertAmount(1,0),null);assert.equal(convertAmount(1e12,2),null);
 const row={base:'JPY',quote:'KRW',date:'2026-12-09',rate:9};const now=Date.parse('2026-12-10');assert.deepEqual(validateRate(row,'JPY',now),row);assert.throws(()=>validateRate({...row,date:'2026-02-30'},'JPY',now));assert.throws(()=>validateRate({...row,base:'USD'},'JPY',now));assert.throws(()=>validateRate({...row,rate:-1},'JPY',now));
});
import {classifyGuide,guideTimeline,currentGuide} from '../src/travel-guide.mjs';
test('V43 situation guide uses scheduled milestones not actual location or invented airport direction',()=>{
 const t={scope:'overseas',start:'2027-04-10',end:'2027-04-13',status:'계획중'};
 const rows=[{id:'a',day:1,time:'08:00',place:'인천공항 출국'},{id:'b',day:1,time:'11:00',place:'간사이공항 도착'},{id:'c',day:1,time:'15:00',place:'호텔 체크인'},{id:'d',day:4,time:'08:00',place:'호텔 체크아웃'},{id:'e',day:4,time:'11:00',place:'간사이공항 출발'},{id:'f',day:4,time:'14:00',place:'인천공항 입국'}];
 assert.deepEqual(guideTimeline(t,rows).map(x=>x.key),['preOverseas','leaveOverseas','krDeparture','foreignArrival','checkin','checkout','foreignDeparture','krArrival','returnHome']);
 assert.equal(currentGuide(t,rows,new Date(2027,3,9,12)).key,'preOverseas');
 assert.equal(currentGuide(t,rows,new Date(2027,3,10,7)).key,'krDeparture');
 assert.equal(currentGuide(t,rows,new Date(2027,3,10,10)).key,'foreignArrival');
 assert.equal(currentGuide(t,rows,new Date(2027,3,13,13)).key,'krArrival');
 assert.equal(currentGuide(t,rows,new Date(2027,3,14,12)).key,'returnHome');
 assert.equal(classifyGuide(t,{place:'인천공항'}),'airportUnknown');
 assert.equal(classifyGuide(t,{place:'가상 공항 도착'}),'airportUnknown');
 assert.equal(classifyGuide(t,{place:'일반 호텔'}),null);
 assert.equal(classifyGuide({...t,scope:'domestic'},{place:'고속도로 휴게소'}),'road');
 assert.equal(classifyGuide({...t,scope:'domestic'},{place:'호텔 체크아웃'}),'checkout');
 assert.equal(currentGuide({...t,status:'여행완료'},rows),null);
});
import {localClock} from '../src/overseas-tools.mjs';import {airportChoice} from '../src/travel-guide.mjs';import {nextPlannedSchedule} from '../src/travel-home.mjs';import {scheduleData} from '../src/travel-store.mjs';
test('V43 explicit stage, confirmed airport, DST and next unfinished schedule',()=>{const trip={scope:'overseas',start:'2027-04-10',end:'2027-04-13'};assert.equal(classifyGuide(trip,{place:'알 수 없는 장소',guideStage:'checkin'}),'checkin');assert.equal(airportChoice('인천공항'), 'ICN');assert.equal(airportChoice('김포 ICN'), '');assert.equal(airportChoice('미확인'),'');const row={day:1,time:'09:00',place:'가상',category:'기타',budgetCategory:'기타비용',budget:0,guideStage:'checkin'};assert.equal(scheduleData(row).guideStage,'checkin');assert.throws(()=>scheduleData({...row,guideStage:'wrong'}));assert.equal(localClock('Asia/Tokyo',new Date('2027-01-01T00:00Z')).delta,0);assert.equal(localClock('Asia/Kolkata',new Date('2027-01-01T00:00Z')).delta,-210);assert.equal(localClock('America/New_York',new Date('2027-01-01T00:00Z')).delta,-840);assert.equal(localClock('America/New_York',new Date('2027-07-01T00:00Z')).delta,-780);assert.equal(localClock(null),null);const rows=[{id:'a',day:1,time:'09:00',done:true},{id:'b',day:1,time:'10:00',archived:true},{id:'c',day:1,time:'11:00'},{id:'d',day:2,time:''}];assert.equal(nextPlannedSchedule(trip,rows,new Date(2027,3,10,8)).id,'c');assert.equal(nextPlannedSchedule(trip,rows,new Date(2027,3,10,12)),null);});

import {buildOfflineGuide} from '../src/offline-guide.mjs';
test('V43 offline guide is self-contained, escaped, and excludes private fields',()=>{const trip={name:'<script>alert(1)</script>',region:'일본',scope:'overseas',start:'2027-04-10',end:'2027-04-13',groupId:'SECRET_GROUP',uid:'SECRET_UID'};const schedules=[{day:1,time:'08:00',place:'가상 & 장소',address:'공개 주소',phone:'대표 전화',memo:'SECRET_MEMO',expenseMemo:'SECRET_EXPENSE'},{day:1,time:'09:00',place:'SECRET_ARCHIVED',archived:true}];const photos=[{image:'data:image/jpeg;base64,AAAA',width:1,height:1}],notes=[{id:'krDeparture-dutyfree',memo:'공용 <img src=x>',photos,rev:1,published:true,checked:true},{id:'krDeparture-lounge',memo:'SECRET_PRIVATE',photos,rev:1,published:false}];const data={trip,schedules,notes,checks:[{title:'공용 준비물',assignee:'SECRET_ASSIGNEE'}],notices:[]};const html=buildOfflineGuide(data);assert.match(html,/&lt;script&gt;/);assert.match(html,/data:image\/jpeg;base64,AAAA/);assert.match(html,/공용 정보 확인 완료/);assert.doesNotMatch(html,/SECRET_|<script|src="https?:/);assert.match(html,/공개 주소/);const pub=buildOfflineGuide({...data,publicOnly:true});assert.doesNotMatch(pub,/공개 주소|대표 전화|공용 준비물<\/p>/);assert.doesNotMatch(buildOfflineGuide(data,['notes']),/<img alt=/);assert.throws(()=>buildOfflineGuide(data,[]));});

import {phaseFacts,pendingFacts} from '../src/trip-phase.mjs';
import {createTravelStore} from '../src/travel-store.mjs';
test('RC4 preparation and review use explicit facts, exclude archived rows and flag only unsettled cards',()=>{
 const facts=phaseFacts({
  schedules:[{day:1,time:'',timeFixed:false,memo:'첫날'},{day:2,time:'11:00',timeFixed:true,done:true},{archived:true,done:true}],
  expenses:[{id:'zero',amount:0},{id:'gone',archived:true},{id:'cash',cat:'식당',amount:1234,fx:{payment:{method:'cash',billedKrw:null}}},
   {id:'card',cat:'식당',amount:1234,fx:{payment:{method:'card',billedKrw:null}}}],
  extras:{checks:[{done:true,major:'prep'},{done:false,major:'etc'}],personal:[{done:true}]}
 });
 assert.deepEqual(facts,{checks:'1/2',personal:'1/1',reservation:'0/1',reviewIds:new Set(['zero','card']),fixed:1,untimed:1,visited:1,memos:1});
});
test('RC4 outbox distinguishes unverified sends, conflicts, archived rows and post-save share updates',()=>{
 const before=[{state:'sending',kind:'expense-create'},{state:'uncertain',kind:'expense-create'},
  {state:'confirmed',kind:'expense-create'},{state:'discarded',kind:'expense-create'},
  {state:'rejected',kind:'guide-note-edit'},{state:'conflict',kind:'guide-note-edit'},
  {state:'confirmed',kind:'guide-note-edit',receipt:{sharePending:true}}];
 assert.deepEqual(pendingFacts(before),{expenses:2,notes:2,shares:1});
});
test('RC4 ordinary schedule editor cannot move or silently reopen a visited record',async()=>{
 const existing={place:'방문지',day:1,time:'10:00',category:'관광',budget:0,budgetCategory:'기타비용',done:true};
 const changes=[];
 const db={doc:(_, ...path)=>path.join('/'),runTransaction:(_,fn)=>fn({
  get:async key=>({exists:()=>true,data:()=>key.includes('schedules')?existing:{status:'여행중'}}),
  update:(k,v)=>changes.push(v)
 })};
 const store=createTravelStore({db,session:async()=>({role:'master'})});
 for(const patch of [{time:'11:00'},{day:2},{done:false}])await assert.rejects(store.saveSchedule('t',{...existing,...patch},'s'),/방문 완료/);
 assert.deepEqual(changes,[]);
 await store.saveSchedule('t',{...existing,memo:'보존'},'s');
 assert.equal(changes[0].memo,'보존');
});

import {homeTripSections,briefingTrip} from '../src/travel-home.mjs';
test('TO-UI-015 featured upcoming/completed, recent, domestic/overseas and seven-day priority',()=>{
 const rows=[
 {id:'next',start:'2026-12-28',end:'2026-12-30',status:'계획중',scope:'overseas'},
 {id:'done',start:'2026-12-09',end:'2026-12-11',status:'여행완료',scope:'domestic'},
 {id:'review',start:'2026-12-16',end:'2026-12-17',status:'여행중',scope:'domestic'},
 {id:'archive',start:'2026-12-29',end:'2026-12-29',status:'계획중',scope:'domestic',archived:true}
 ].map(x=>({...x,name:x.id}));
 const snapshot=JSON.stringify(rows),today=()=> '2026-12-21';
 const result=homeTripSections(rows,today);
 assert.equal(result.upcoming.id,'next');assert.equal(result.completed.id,'done');
 assert.deepEqual(result.recent.map(t=>t.id),['next','review','done']);
 assert.deepEqual(result.domestic.map(t=>t.id),['review','done']);
 assert.deepEqual(result.overseas.map(t=>t.id),['next']);
 assert.equal(briefingTrip(rows,today).id,'next');
 assert.equal(briefingTrip(rows,()=> '2026-12-20').id,'review');
 assert.equal(briefingTrip([{...rows[0],status:'여행완료'}],today),null);
 assert.equal(JSON.stringify(rows),snapshot);
});
