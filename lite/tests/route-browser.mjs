import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true,serviceWorkers:'block'});
const errors=[],outbound=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
page.setDefaultTimeout(6000);
try{
 const fixture=`
 import {expenseTarget,expenseLinkDocument,expenseLinkView} from './segment-expense-links.mjs';
 import {stayScheduleChanges,stayFromSchedules} from './segment-stay-link.mjs';
 import {bookingSummaries,bookingViews} from './segment-booking-summary.mjs';
 import {serviceSummaries,summaryViews} from './segment-service-summary.mjs';
 const me={uid:'u',role:'master',memberId:'m',name:'시험'};
 let trip=null,plan=null,schedules=[],services=[],waypoints=[],expenseLinks=[],expenses=[{id:'existing-e',stage:'여행중',cat:'숙박비',place:'기존 결제',amount:2000,scheduleId:'',memo:'',authorMemberId:'master'}];
 const save=x=>{
  const {plan:p,services:s,waypoints:w,...fields}=x;plan=structuredClone(p);if(s)services=structuredClone(s);if(w)waypoints=structuredClone(w);
  trip={...fields,id:'t',scheduleRevision:0,...(plan?.destinations.length?{route:{revision:1},routeWrite:1}:{})};
  window.current={trip,plan,schedules,services,waypoints,expenses,expenseLinks};return 't';
 };
 export async function connect(){return {watch(cb){queueMicrotask(()=>cb({uid:'u'}));},session:async()=>me,groups:async()=>[{id:'g',name:'가상 그룹'},{id:'g2',name:'두번째 그룹'}],list:async()=>[],
  travel:{listTrips:async()=>trip?[trip]:[],getTrip:async()=>({trip,plan,schedules,expenses,waypoints:waypoints.map(({memo,...w})=>w),bookingSummaries:plan?bookingViews(bookingSummaries(services),plan):[],serviceSummaries:plan?summaryViews(serviceSummaries(services),plan):[]}),watchCore(){return ()=>{};},getTripAccess:async()=>trip,getRoute:async()=>plan,getSegmentServices:async()=>services,getWaypointEditor:async()=>({rows:waypoints,schedules}),
   createTrip:async x=>save(x),updateTrip:async(t,x)=>save(x),
   getSegmentExpenseLinks:async()=>expenseLinkView(expenseLinks,services,expenses),
   linkSegmentExpense:async(t,id,e)=>{expenseLinks.push({id:e,...expenseLinkDocument(expenseTarget(services,id))});return e;},
   saveSegmentExpense:async(t,id,x,key)=>{expenses.push({...x,id:key,amount:Number(x.amount),authorMemberId:'master'});expenseLinks.push({id:key,...expenseLinkDocument(expenseTarget(services,id))});return key;},
   unlinkSegmentExpense:async()=>{},

   syncStaySchedules:async(t,id)=>{const changes=stayScheduleChanges(services.find(r=>r.id===id),plan,trip,schedules);for(const c of changes)if(c.create)schedules.push(c.create);else Object.assign(schedules.find(r=>r.id===c.id),c.patch);return changes.length;},
   syncStayFromSchedules:async(t,id)=>{const i=services.findIndex(r=>r.id===id);services[i]=stayFromSchedules(services[i],plan,trip,schedules);return 1;},
   setScheduleDone:async(t,id,done)=>{const row=schedules.find(s=>s.id===id);if(!row)throw Error('missing schedule');row.done=done;},saveSchedule:async(t,x,id)=>{const row={...x,id:id||'s'+(schedules.length+1),day:Number(x.day),budget:Number(x.budget)};if(id){const i=schedules.findIndex(s=>s.id===id);if(i<0)throw Error('missing schedule');schedules[i]=row;}else schedules.push(row);return row.id;}},
  extras:{load:async()=>({notices:[],checks:[],personal:[],cars:[]})}};}
 `;
 await page.route('**/*',async r=>{
  const url=new URL(r.request().url()),file=url.pathname;
  if(url.origin!=='http://localhost:5690'){outbound.push(url.href);return r.abort();}
  if(file==='/index.html')return r.fulfill({contentType:'text/html',body:await readFile(new URL('../index.html',import.meta.url))});
  if(!/^\/(src\/)?[\w-]+\.mjs$/.test(file))return r.abort();
  const body=file==='/firebase-config.mjs'?'export default {};':file==='/src/firebase-adapter.mjs'?fixture:await readFile(new URL('..'+file,import.meta.url));
  return r.fulfill({contentType:'text/javascript',body});
 });
 await page.goto('http://localhost:5690/index.html');
 const b=name=>page.getByRole('button',{name,exact:true}).first(),field=k=>page.locator('.trip-editor [name="'+k+'"]'),input=k=>page.getByLabel(k,{exact:true});
 const width=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await b('새 여행 등록').click();
 // FIX-DEVICE-04~09: actual registration controls and compact layout.
 for(const name of ['국가 검색','현지 시간대','기본 통화'])assert.equal(await input(name).isVisible(),false,name);
 assert.equal(await input('도시 검색 또는 직접 입력').count(),1);
 assert.equal(await b('여행지 추가').count(),1);
 const coverBox=await page.locator('.device-route-preview').boundingBox();assert.ok(coverBox&&Math.abs(coverBox.width-56)<=1&&Math.abs(coverBox.height-42)<=1,JSON.stringify(coverBox));
 const actions=await page.locator('.independent-trip-form .editor-actions').first().evaluate(e=>{const buttons=[...e.querySelectorAll('button')].filter(b=>b.getClientRects().length);return {gap:parseFloat(getComputedStyle(e).gap),widths:buttons.map(b=>b.getBoundingClientRect().width),heights:buttons.map(b=>b.getBoundingClientRect().height)};});
 assert.equal(actions.gap,6);assert.ok(actions.widths.length>=2&&Math.max(...actions.widths)-Math.min(...actions.widths)<=1&&actions.heights.every(h=>h>=44),JSON.stringify(actions));
 assert.ok(await page.locator('.route-editor').evaluate(e=>parseFloat(getComputedStyle(e).paddingTop)<=7));
 await field('scope').selectOption('overseas');for(const name of ['국가 검색','현지 시간대','기본 통화'])assert.equal(await input(name).isVisible(),true,name);
 await field('scope').selectOption('domestic');for(const name of ['국가 검색','현지 시간대','기본 통화'])assert.equal(await input(name).isVisible(),false,name);
 console.log('PASS: FIX-DEVICE-04~09 registration controls and geometry');

 assert.equal(await b('카카오 여행지 검색').isVisible(),true);await b('카카오 여행지 검색').click();assert.match(await page.locator('.route-destination-search [role=status]').innerText(),/검색어를 입력/);
 await input('도시 검색 또는 직접 입력').fill('전주');assert.match(await page.locator('.route-destination-search a').getAttribute('href'),/map\.kakao\.com/);await input('도시 검색 또는 직접 입력').fill('');
 await field('name').fill('가상 유럽');await field('scope').selectOption('overseas');assert.equal(await page.locator('.route-destination-search button').isVisible(),false);assert.equal(await page.locator('.route-destination-search button').isDisabled(),true);assert.match(await page.locator('.route-destination-search [role=status]').innerText(),/무료 한도.*비활성/);assert.match(await page.locator('.route-destination-search a').getAttribute('href'),/google\.com\/maps/);
 assert.equal(await field('scope').evaluate(e=>Boolean(e.compareDocumentPosition(document.querySelector('[name="name"]'))&Node.DOCUMENT_POSITION_FOLLOWING)),true);assert.equal(await field('end').isDisabled(),true);
 await field('start').fill('2030-06-01');assert.equal(await field('end').isDisabled(),false);await field('end').fill('2030-06-01');assert.equal(await page.locator('.trip-input-duration').innerText(),'당일 여행');
 await field('start').fill('2030-06-02');assert.equal(await field('end').inputValue(),'');
 await field('start').fill('2030-06-01');await field('end').fill('2030-06-05');
 await field('people').fill('3');assert.equal(await page.locator('.route-editor').evaluate(e=>e.open),true);assert.equal(await field('status').getAttribute('type'),'hidden');assert.equal(await field('status').inputValue(),'계획중');assert.equal(await field('end').getAttribute('min'),'2030-06-01');assert.equal(await page.locator('.trip-input-duration').innerText(),'4박 5일');
 for(const [code,city,region] of [['IT','로마','라치오'],['CH','취리히','취리히주']]){
  await input('국가 검색').fill(code);await input('행정구역').fill(region);await input('도시 검색 또는 직접 입력').fill(city);await b('여행지 추가').click();
 }
 await b('방문 추가').click();await b('방문 추가').click();assert.equal(await input('구간 유형').count(),1);await page.getByText('먼저 추가한 구간의 유형을 선택하세요.',{exact:true}).waitFor();await input('구간 유형').selectOption('stay');
 assert.match(await page.locator('.segment-card-info strong').first().innerText(),/체류$/);
 assert.equal(await page.getByLabel('방문 상태',{exact:true}).count(),0);
 await input('방문 시작').fill('2030-06-01');await input('방문 종료').fill('2030-06-02');await input('날짜 고정').selectOption('true');assert.equal(await input('방문 종료').isDisabled(),true);
 const waypoint=page.locator('.segment-waypoint-editor').first();await waypoint.locator('summary').click();await waypoint.getByRole('button',{name:'경유지 추가',exact:true}).click();await waypoint.getByLabel('경유지 이름',{exact:true}).fill('가상 경유지');await waypoint.getByLabel('경유지 개인 메모 (마스터 전용)',{exact:true}).fill('PRIVATE-WAYPOINT');await waypoint.getByRole('button',{name:'경유지 추가',exact:true}).click();assert.equal(await waypoint.locator('.waypoint-entry[open]').count(),1);const newWaypoint=waypoint.locator('.waypoint-entry[open]');await newWaypoint.getByLabel('경유지 이름',{exact:true}).fill('취소할 경유지');await newWaypoint.getByRole('button',{name:'경유지 삭제',exact:true}).click();await waypoint.locator('.waypoint-entry > summary').first().click();assert.equal(await waypoint.getByLabel('경유지 이름',{exact:true}).inputValue(),'가상 경유지');assert.equal(await waypoint.getByLabel('경유지 개인 메모 (마스터 전용)',{exact:true}).inputValue(),'PRIVATE-WAYPOINT');
 const service=page.locator('.segment-services').first();await service.locator('summary').first().click();
 await service.getByRole('button',{name:'예약 추가',exact:true}).click();
 await service.getByLabel('유형',{exact:true}).selectOption('stay');
 await service.getByLabel('예약 상태',{exact:true}).selectOption('booked');
 await service.getByLabel('결제 상태',{exact:true}).selectOption('partial');
 await service.getByLabel('예약 업체',{exact:true}).fill('가상 예약');
 await service.getByLabel('예약 번호',{exact:true}).fill('BOOK-TEST');
 await service.getByRole('button',{name:'숙박 추가',exact:true}).click();assert.equal(await service.locator(':scope > div > details[open]').count(),1);assert.equal(await service.getByLabel('예약 번호',{exact:true}).isVisible(),false);
 await service.getByLabel('숙소 이름',{exact:true}).fill('가상 숙소');
 await service.getByLabel('연결 예약',{exact:true}).selectOption({label:'가상 예약 · 숙박'});
 await service.getByLabel('원래 금액',{exact:true}).last().fill('125.5');
 assert.equal(await service.getByLabel('예약 번호',{exact:true}).count(),1);
 assert.equal(await service.getByLabel('숙소 이름',{exact:true}).count(),1);
 assert.equal(await service.getByLabel('예약 번호',{exact:true}).inputValue(),'BOOK-TEST');
 assert.equal(await service.getByLabel('숙소 이름',{exact:true}).inputValue(),'가상 숙소');
 assert.match(await service.locator('.segment-service-summary').innerText(),/숙박 1박/);await service.locator(':scope > div > details > summary').first().click();assert.equal(await service.locator(':scope > div > details[open]').count(),1);assert.equal(await service.getByLabel('예약 번호',{exact:true}).isVisible(),true);assert.equal(await service.getByLabel('숙소 이름',{exact:true}).isVisible(),false);assert.equal(await service.getByLabel('숙소 이름',{exact:true}).inputValue(),'가상 숙소');
 await width();await b('저장').click();
 await page.waitForFunction(()=>window.current?.services?.length===2);
 assert.equal(await page.evaluate(()=>current.services.length),2);
 assert.deepEqual(await page.evaluate(()=>({name:current.trip.name,scope:current.trip.scope,start:current.trip.start,end:current.trip.end,people:Number(current.trip.people),status:current.trip.status})),{name:'가상 유럽',scope:'overseas',start:'2030-06-01',end:'2030-06-05',people:3,status:'계획중'});
 assert.equal(await page.evaluate(()=>current.schedules.length),0);
 assert.equal(await page.evaluate(()=>current.waypoints.length),1);
 assert.equal(await page.evaluate(()=>current.waypoints[0].name),'가상 경유지');
 assert.equal(await page.evaluate(()=>current.services.filter(s=>s.type==='stay').length)>=1,true);

 assert.equal(await page.evaluate(()=>current.services[1].reservationId),await page.evaluate(()=>current.services[0].id));
 await page.getByRole('button',{name:'여행일정',exact:true}).click();await page.locator('.route-summary').waitFor();
 await page.locator('.segment-waypoint-summary>summary').click();await page.locator('.segment-waypoint-summary').getByText(/가상 경유지/).waitFor();assert.ok(!(await page.locator('.segment-waypoint-summary').innerText()).includes('PRIVATE-WAYPOINT'));
 const lockedSummary=await page.locator('.route-summary > p').first().textContent();
 assert.match(lockedSummary,/체류.*날짜 고정/);assert.ok(!lockedSummary.includes('미정'));
 await b('여행 메뉴로 돌아가기').click();await page.getByRole('button',{name:'숙박·예약',exact:true}).click();const bookingDisclosure=page.locator('.device-booking-disclosure');
  assert.equal(await bookingDisclosure.evaluate(d=>d.open),true);
 await page.locator('.service-summary-list>summary').click();await page.locator('.service-summary-list').getByText('가상 숙소',{exact:true}).waitFor();assert.ok(!(await page.locator('.service-summary-list').innerText()).includes('BOOK-TEST'));await page.locator('.booking-summary-list>summary').click();await page.locator('.booking-summary-list').getByText('예약번호 BOOK-TEST',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>current.plan.destinations.length),2);assert.deepEqual(await page.evaluate(()=>current.plan.destinations.map(d=>[d.countryCode,d.region,d.city])),[['IT','라치오','로마'],['CH','취리히주','취리히']]);
 await b('여행 메뉴로 돌아가기').click();await page.getByRole('button',{name:'여행일정',exact:true}).click();const add=page.locator('.period-heading button').first();await add.click();
 const header=page.locator('.schedule-entry-header');
 assert.equal(await header.evaluate(el=>getComputedStyle(el).position),'sticky');
 assert.equal(await header.getByRole('button',{name:'저장',exact:true}).count(),1);
 assert.equal(await header.getByRole('button',{name:'취소',exact:true}).count(),1);
 await header.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await header.count(),0);
 assert.equal(await page.evaluate(()=>current.schedules.length),0);
 await add.click();
 const link=input('연결 여행지와 방문 구간');
 assert.match(await link.inputValue(),/^v/);
 await field('time').fill('23:30');
 await b('60분').click();
 assert.match(await page.locator('.schedule-end-preview').innerText(),/다음 날 00:30/);
 await b('상세 입력').click();
 assert.equal(await page.locator('.schedule-detail-mode button[aria-pressed=true]').innerText(),'상세 입력');
 await b('간편 입력').click();
 assert.equal(await field('durationMinutes').inputValue(),'60');
 for(const w of [320,360,390]){await page.setViewportSize({width:w,height:780});await width();}
 await page.setViewportSize({width:360,height:780});
 await field('place').fill('로마 시장');await field('budget').fill('5000');
 await width();
 await page.locator('.schedule-entry-header').evaluate(el=>{const spacer=document.createElement('div');spacer.style.height='1000px';spacer.dataset.scrollProbe='true';el.after(spacer);});
 await page.locator('.schedule-entry-header').evaluate(el=>window.scrollTo(0,el.getBoundingClientRect().top+window.scrollY+120));
 await page.waitForFunction(()=>Math.abs(document.querySelector('.schedule-entry-header').getBoundingClientRect().top)<=2);
 await page.locator('[data-scroll-probe]').evaluate(el=>el.remove());
 await page.locator('details').filter({hasText:'다음 일정까지 이동거리·시간'}).locator('summary').click();await field('manualMins').fill('30');await b('저장+다음').click();
 await page.waitForFunction(()=>window.current.schedules.length===1);
 await page.waitForFunction(()=>document.querySelector('.schedule-entry-form [name=place]')?.value==='');
 assert.equal(await field('time').inputValue(),'');
 assert.equal(await page.locator('.schedule-entry-form').count(),1);
 await b('취소').click();
 assert.equal(await page.locator('.schedule-entry-form').count(),0);
 assert.equal(await page.evaluate(()=>current.schedules.length),1);
 await page.locator('.schedule-card').first().waitFor({state:'attached'});
 assert.equal(await page.evaluate(()=>current.schedules[0].visitId===current.plan.visits[0].id),true);
 await b('여행 메뉴로 돌아가기').click();await page.locator('.focus-back').getByRole('button',{name:'설정·여행관리',exact:true}).click();await b('여행 수정').click();
 const bookingBefore=await page.evaluate(()=>structuredClone(current.services));await page.locator('.route-editor summary').first().click();await page.locator('.segment-services summary').first().click();assert.equal(await page.getByLabel('예약 번호',{exact:true}).inputValue(),'BOOK-TEST');assert.equal(await input('구간 유형').inputValue(),'stay');assert.equal(await input('날짜 고정').inputValue(),'true');assert.equal(await input('방문 종료').isDisabled(),true);await b('방문 추가').click();await page.getByLabel('구간 유형',{exact:true}).last().selectOption('mixed');
 await b('저장').click();await page.waitForFunction(()=>window.current.plan.visits.length===2);assert.deepEqual(await page.evaluate(()=>current.services),bookingBefore);
 assert.equal(await page.evaluate(()=>current.trip.id),'t');await width();
 await page.getByRole('button',{name:'여행일정',exact:true}).click();await page.waitForFunction(()=>Array.from(document.querySelectorAll('.route-summary > p')).some(p=>p.textContent.includes('복합')&&p.textContent.includes('날짜 고정 안 함')));
 // Isolated single-zone fixture; retain the preceding multi-zone regression.
 await page.evaluate(()=>{current.plan.destinations.splice(1);current.plan.visits.splice(1);current.plan.visits[0].end='2030-06-05';});
 await add.click();
 await field('day').fill('1');await field('time').fill('23:30');await b('60분').click();
 await field('place').fill('단일 시간대 시험');await field('budget').fill('0');
 await b('저장+다음').click();
 await page.waitForFunction(()=>current.schedules.length===2);
 await page.waitForFunction(()=>document.querySelector('.schedule-entry-form [name=place]')?.value==='');
 assert.equal(await field('day').inputValue(),'2');
 assert.equal(await field('time').inputValue(),'00:30');
 // Search controls and reuse must not change the next schedule's date or time.
 await field('category').selectOption('카페');
 await page.locator('.search-term-options').getByRole('button',{name:'베이커리',exact:true}).click();
 assert.equal(await input('장소 검색어').inputValue(),'베이커리');
 const provider=input('외부 검색 서비스');
 for(const id of ['kakao','naver','google']){await provider.selectOption(id);assert.equal(await provider.inputValue(),id);}
 const reuse=input('기존 등록 장소');await reuse.locator('..').locator('summary').click();
 await reuse.selectOption({label:'로마 시장'});await b('선택 장소 사용').click();
 assert.equal(await field('place').inputValue(),'로마 시장');
 assert.equal(await field('day').inputValue(),'2');assert.equal(await field('time').inputValue(),'00:30');

 await field('time').fill('01:00');await field('place').fill('추천 수정 시험');await field('budget').fill('0');
 await b('저장').click();await page.waitForFunction(()=>current.schedules.length===3);
 assert.equal(await page.evaluate(()=>current.schedules[2].time),'01:00');
 assert.equal(await page.evaluate(()=>current.schedules[2].day),2);
 assert.equal(await page.evaluate(()=>current.schedules.filter(s=>s.place==='추천 수정 시험').length),1);
 const toolbar=page.locator('.day-toolbar');
 assert.equal(await toolbar.evaluate(el=>getComputedStyle(el).position),'sticky');
 const segmentFilter=input('일정 구간 선택'),dayFilter=input('일정 일차 선택');
 await dayFilter.selectOption('2');
 await segmentFilter.selectOption('unlinked');
 assert.equal(await page.locator('.schedule-card').count(),0);
 assert.equal(await page.locator('.unified-map').getAttribute('data-schedule-count'),'0');
 await segmentFilter.selectOption('all');
 assert.ok(await page.locator('.schedule-card').count()>0);
 const linked=await page.evaluate(()=>current.schedules.find(s=>s.day===2)?.visitId);
 assert.ok(linked,'day 2 schedule must retain its visit link');
 await segmentFilter.selectOption(linked);
 assert.ok(await page.locator('.schedule-card').count()>0);
 assert.equal(Number(await page.locator('.unified-map').getAttribute('data-schedule-count')),await page.locator('.schedule-card').count());
 assert.equal(await page.locator('.schedule-card').count(),await page.evaluate(id=>current.schedules.filter(s=>s.day===2&&s.visitId===id).length,linked));
 await segmentFilter.selectOption('all');
 await toolbar.evaluate(el=>{const spacer=document.createElement('div');spacer.style.height='1000px';spacer.dataset.toolbarProbe='true';el.after(spacer);window.scrollTo(0,el.getBoundingClientRect().top+window.scrollY+100);});
 await page.waitForFunction(()=>Math.abs(document.querySelector('.day-toolbar').getBoundingClientRect().top)<=2);
 await page.locator('[data-toolbar-probe]').evaluate(el=>el.remove());
 await b('이전 날짜').click();assert.equal(await dayFilter.inputValue(),'1');
 await b('다음 날짜').click();assert.equal(await dayFilter.inputValue(),'2');
 await b('상세 목록').click();assert.ok(await page.locator('.schedule-more[open]').count()>0);
 await b('간편 목록').click();assert.equal(await page.locator('.schedule-more[open]').count(),0);
 for(const w of [320,360,390]){await page.setViewportSize({width:w,height:780});await width();}
 await dayFilter.selectOption('1');
 const card=page.locator('.schedule-card').first();
 assert.equal(await card.locator('.schedule-time-label').innerText(),'23:30');
 assert.match(await card.locator('.schedule-duration-label').innerText(),/체류 60분/);
 assert.match(await card.locator('.schedule-duration-label').innerText(),/이동 30분/);
 assert.equal(await card.getAttribute('data-category'),await page.evaluate(()=>current.schedules[0].category));
 assert.ok(await card.locator('.schedule-head').evaluate(el=>el.getBoundingClientRect().height>=64));
 const slot=card.locator('.schedule-photo-thumb');
 const before=await slot.evaluate(el=>({w:el.offsetWidth,h:el.offsetHeight}));
 assert.deepEqual(before,{w:32,h:32});
 await slot.evaluate(el=>{const img=document.createElement('img');img.alt='시험 사진';el.append(img);});
 assert.deepEqual(await slot.evaluate(el=>({w:el.offsetWidth,h:el.offsetHeight})),before);
 await slot.locator('img[alt="시험 사진"]').evaluate(el=>el.remove());
 const colors=await card.evaluate(el=>{const old=el.dataset.category;const values=['관광','식당','카페','숙박','교통비','쇼핑','출발/귀가','기타'].map(c=>{el.dataset.category=c;return getComputedStyle(el).getPropertyValue('--schedule-accent').trim()});el.dataset.category=old;return values;});
 assert.equal(new Set(colors).size,8);
 // Exercise actual UI actions and reload from the mock persistence adapter.
 await card.getByRole('button',{name:'일정 수정',exact:true}).click();
 await field('timeFixed').selectOption('yes');await b('저장').click();
 await dayFilter.selectOption('1');
 assert.match(await card.locator('.schedule-info strong').innerText(),/고정/);
 await card.locator('.schedule-more').evaluate(el=>el.open=true);
 await card.getByRole('button',{name:'방문 완료',exact:true}).click();
 await dayFilter.selectOption('1');
 assert.equal(await card.getAttribute('data-done'),'true');
 await card.locator('.schedule-more').evaluate(el=>el.open=true);
 await card.getByRole('button',{name:'방문 완료 취소',exact:true}).click();
 await dayFilter.selectOption('1');
 assert.equal(await card.getAttribute('data-done'),null);
 await card.getByRole('button',{name:'일정 수정',exact:true}).click();
 await field('timeFixed').selectOption('no');await b('저장').click();
 await dayFilter.selectOption('1');
 assert.doesNotMatch(await card.locator('.schedule-info strong').innerText(),/고정/);
 await dayFilter.selectOption('2');
 assert.equal(await page.locator('.schedule-card .schedule-time-label').first().innerText(),'01:00');
 assert.match(await page.locator('.schedule-card .schedule-info strong').first().innerText(),/추천 수정 시험/);
 assert.equal(await page.locator('.schedule-card').count(),1);
 for(const w of [320,360,390]){await page.setViewportSize({width:w,height:780});await width();}
 const stayPanel=page.locator('.stay-link-panel');
 await b('여행 메뉴로 돌아가기').click();await page.getByRole('button',{name:'숙박·예약',exact:true}).click();
  if(!(await bookingDisclosure.evaluate(d=>d.open)))await bookingDisclosure.locator(':scope > summary').click();
 assert.equal(await bookingDisclosure.evaluate(d=>d.open),true);
 if(!(await stayPanel.evaluate(d=>d.open)))await stayPanel.locator('summary').click();
 await stayPanel.getByRole('button',{name:'숙박 연결 조회'}).click();
 await stayPanel.getByText('연결 일정 미등록',{exact:true}).waitFor();
 page.once('dialog',d=>d.accept());
 await stayPanel.getByRole('button',{name:'숙박 → 체크인·체크아웃',exact:true}).click();
 await page.waitForFunction(()=>current.schedules.filter(r=>r.id.startsWith('stay-')).length===2);
 await stayPanel.locator('button').filter({hasText:'숙박 연결 조회'}).waitFor({state:'attached'});
 await bookingDisclosure.waitFor({state:'visible'});
  if(!(await bookingDisclosure.evaluate(d=>d.open)))await bookingDisclosure.locator(':scope > summary').click();
 assert.equal(await bookingDisclosure.evaluate(d=>d.open),true);
 if(!(await stayPanel.evaluate(d=>d.open)))await stayPanel.locator('summary').click();
 await stayPanel.getByRole('button',{name:'숙박 연결 조회'}).click();
 await stayPanel.getByRole('button',{name:'세부 일정 → 숙박 날짜·시간',exact:true}).waitFor();
 await b('여행 메뉴로 돌아가기').click();await page.locator('.focus-back').getByRole('button',{name:'설정·여행관리',exact:true}).click();await b('여행 수정').click();
 await page.locator('.route-editor summary').first().click();
 const transportPanel=page.locator('.segment-services').first();await transportPanel.locator('summary').first().click();
 await transportPanel.getByRole('button',{name:'교통 추가',exact:true}).click();
 const transportItem=transportPanel.locator(':scope > div > details').last();assert.equal(await transportPanel.locator(':scope > div > details[open]').count(),1);assert.equal(await transportItem.evaluate(e=>e.open),true);
 await transportItem.getByLabel('차량 이용 방식',{exact:true}).selectOption('rent');
 await transportItem.getByLabel('차종·차량명',{exact:true}).fill('가상 차량');
 await transportItem.getByLabel('유형',{exact:true}).selectOption('air');
 await transportItem.getByLabel('좌석 번호',{exact:true}).fill('007A');
 await transportItem.getByLabel('유형',{exact:true}).selectOption('walk');
 await transportItem.getByLabel('도보 거리 (km)',{exact:true}).fill('3.5');
 await transportItem.getByLabel('유형',{exact:true}).selectOption('car');
 assert.equal(await transportItem.getByLabel('차종·차량명',{exact:true}).inputValue(),'가상 차량');
 await transportItem.getByLabel('유형',{exact:true}).selectOption('air');
 assert.equal(await transportItem.getByLabel('좌석 번호',{exact:true}).inputValue(),'007A');
 await b('저장').click();await page.waitForFunction(()=>current.services.some(r=>r.kind==='transport'&&r.details.airSeat==='007A'&&r.details.walkKm===3.5&&r.details.carUse==='rent'));
 await page.locator('.dashboard-menu').getByRole('button',{name:'교통·차량',exact:true}).click();const transportView=page.locator('[data-subview=cars] .service-summary-list');await transportView.locator('summary').click();assert.match(await transportView.innerText(),/교통 · 항공기/);assert.equal(await page.locator('[data-subview=cars]').isVisible(),true);
 await b('여행 메뉴로 돌아가기').click();await page.locator('.dashboard-menu').getByRole('button',{name:'숙박·예약',exact:true}).click();const lodgingView=page.locator('.dashboard-booking-target .service-summary-list');await lodgingView.locator('summary').click();await lodgingView.getByText('가상 숙소',{exact:true}).waitFor();assert.equal(await page.locator('.dashboard-booking-target .booking-summary-list').count(),1);
 await b('여행 메뉴로 돌아가기').click();await page.getByRole('button',{name:'경비관리',exact:true}).click();
  const expPanel=page.locator('.segment-expense-panel');
 await expPanel.locator('button').filter({hasText:'실제 지출 연결 조회'}).waitFor({state:'attached'});
 await expPanel.locator('summary').click();await expPanel.getByRole('button',{name:'실제 지출 연결 조회'}).click();
 const target=expPanel.locator('article').filter({hasText:'가상 예약'}).first();
 await target.getByLabel('기존 실제 지출 선택').selectOption('existing-e');page.once('dialog',d=>d.accept());
 await target.getByRole('button',{name:'기존 지출 연결',exact:true}).click();
 await page.waitForFunction(()=>current.expenseLinks.length===1);
 await expPanel.locator('button').filter({hasText:'실제 지출 연결 조회'}).waitFor({state:'attached'});
 await expPanel.locator('summary').click();await expPanel.getByRole('button',{name:'실제 지출 연결 조회'}).click();
 await target.getByRole('button',{name:'신규 실제 지출 입력',exact:true}).click();
 assert.equal(await field('amount').inputValue(),'');await field('place').fill('가상 부분 결제');await field('amount').fill('4000');
 page.once('dialog',d=>d.accept());await b('저장').click();
 await page.waitForFunction(()=>current.expenseLinks.length===2&&current.expenses.length===2);
 assert.equal(await page.evaluate(()=>current.expenses.reduce((n,e)=>n+e.amount,0)),6000);
 // New independent synthetic registration: country only, alternatives and ordered visits.
 await b('여행 메뉴로 돌아가기').click();await b('← 여행 목록').click();await b('새 여행 등록').click();
 await field('scope').selectOption('overseas');await field('name').fill('선택 입력 시험');await field('groupId').selectOption('g2');await field('start').fill('2031-01-01');await field('end').fill('2031-01-03');
 await input('국가 검색').fill('JP');await b('여행지 추가').click();
 await input('국가 검색').fill('JP');await input('도시 검색 또는 직접 입력').fill('가상구');await b('여행지 추가').click();
 await input('국가 검색').fill('JP');await input('도시 검색 또는 직접 입력').fill('가상동');await b('여행지 추가').click();
 const visitButtons=page.getByRole('button',{name:'방문 추가',exact:true});await visitButtons.nth(0).click();await input('구간 유형').last().selectOption('stay');await visitButtons.nth(2).click();await input('구간 유형').last().selectOption('stay');
 await page.locator('.segment-legacy-card').nth(1).getByRole('button',{name:'위로',exact:true}).click();
 await b('저장').click();await page.waitForFunction(()=>current.trip.name==='선택 입력 시험');
 assert.equal(await page.evaluate(()=>current.trip.groupId),'g2');
 assert.deepEqual(await page.evaluate(()=>current.plan.destinations.map(d=>[d.countryCode,d.region||'',d.city||''])),[['JP','',''],['JP','','가상구'],['JP','','가상동']]);
 assert.deepEqual(await page.evaluate(()=>current.plan.visits.map(v=>[current.plan.destinations.find(d=>d.id===v.destinationId).city||'',v.order])),[['가상동',0],['',1]]);
 assert.equal(await page.evaluate(()=>current.trip.area||''),'');
 assert.deepEqual(outbound.filter(raw=>{const u=new URL(raw);return /(^|\.)googleapis\.com$/.test(u.hostname)||/google\.com$/.test(u.hostname)&&/\/maps\/api\//.test(u.pathname)||/googleusercontent\.com$/.test(u.hostname);}),[]);assert.deepEqual(errors,[]);console.log('PASS: CP-106 one open entry, dashboard service access, disabled Places and no Google API/photo requests');console.log('PASS: T26 360px create with two cities, confirmed visit, schedule binding, repeat visit, retained trip ID');
}catch(e){console.error((await page.locator('body').innerText()).slice(0,1200));throw e;}finally{await browser.close();}

