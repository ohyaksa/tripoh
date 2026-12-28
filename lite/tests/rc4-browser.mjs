// Mounted RC4 application, fake authentication and deterministic Seoul calendar.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:320,height:720},isMobile:true,hasTouch:true,timezoneId:'UTC',serviceWorkers:'block'});
 const errors=[];
 // Model the browser keeping unversioned RC3 modules while it receives the new HTML.
 // RC3 does not export the RC4 phase or route helpers. A stale import must fail.
 const stalePaths=new Set(['preference-timeline','preferences-ui','route-weather','ledger-stats',
  'preferences','extras-ui','travel-ui','trip-phase','ui','pwa-shell','ui-icons','travel-store',
  'map-provider','lodging-plan-ui','group-accounting-panel','group-ledger-editor','guest-ui',
  'menu-media-ui','offline-sync-panel','travel-home','preference-display'].map(n=>'/src/'+n+'.mjs'));
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});page.on('dialog',d=>{errors.push(d.message());d.dismiss();});
 page.setDefaultTimeout(7000);
 await page.clock.setFixedTime(new Date('2027-03-30T14:59:00Z'));
 const adapter=`
 const member={role:'master',uid:'test-user',memberId:'m',name:'가상 대표'};
 const trip={id:'t',groupId:'g',name:'봄 여행',scope:'domestic',start:'2027-03-31',end:'2027-04-02',people:2,status:'계획중'};
 const base={day:1,budget:2000,budgetCategory:'관광비/입장료',category:'관광',place:'제주 해변',time:'08:00',lat:null,lng:null};
 const schedules=[{...base,id:'one',memo:'보존 메모'},{...base,id:'unknown',time:'',place:'아직 미정'},
  {...base,id:'visited',day:2,done:true},{...base,id:'fixed',day:2,time:'10:00',timeFixed:true,lat:33.5,lng:126.5,place:'수목원'},
  {...base,id:'old',archived:true,place:'보관된 원본'}];
 const expenses=[{id:'zero',cat:'식당',stage:'여행중',place:'확인 대기',amount:0},{id:'ok',cat:'식당',stage:'여행중',place:'식사',amount:9000}];
 window.writes=[];window.trip=trip;
 export async function connect(){return {
  watch(cb){queueMicrotask(()=>cb({uid:member.uid}));},session:async()=>member,
  groups:async()=>[{id:'g',name:'가상 그룹',masterParticipates:true}],list:async()=>[],
  travel:{listTrips:async()=>[trip],getTrip:async()=>({trip,schedules,expenses}),watchCore(){return ()=>{};},
   setCompleted:async()=>window.writes.push('complete'),saveSchedule:async(t,v)=>window.writes.push(v)},
  extras:{load:async()=>({notices:[],checks:[{id:'k',major:'etc',title:'예약 확인',done:false}],personal:[],cars:[]})},
  accounting:{loadConfig:async()=>({locked:true,participantIds:['master','m'],treasurerId:'master',labels:{master:'대표',m:'회원'},policy:{shared:true,fund:true,personalFund:true}}),
   listPrivate:async()=>{window.writes.push('private read');return [];},
   listShared:async()=>({legacyExpenses:expenses,classifications:[],expenses:[],transfers:[],expenseVoids:[],transferVoids:[]}),loadClosure:async()=>null}
 };}
 `;
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='api.open-meteo.com')return r.fulfill({json:{daily:{time:['2027-04-01'],temperature_2m_min:[6],temperature_2m_max:[15],weather_code:[1],precipitation_probability_max:[10]}}});
  if(u.origin!=='http://localhost:5601')return r.abort();
  const path=u.pathname;
  const expectedVersion=['/src/travel-ui.mjs','/src/ui.mjs'].includes(path)?'ui015-final-20261228':path==='/src/trip-phase.mjs'?'to-ui-015-candidate':['/src/pwa-shell.mjs','/src/travel-store.mjs'].includes(path)?'multi-012-waypoints':'multi-004-home';
  if(stalePaths.has(path)&&u.searchParams.get('online')!==expectedVersion){
   errors.push('unversioned release dependency '+path);
   return r.fulfill({contentType:'text/javascript',body:'export const staleRC3=true;'});
  }
  if(path==='/index.html')return r.fulfill({contentType:'text/html',body:await readFile(new URL('../index.html',import.meta.url))});
  if(!/^\/(src\/)?[\w-]+\.mjs$/.test(path))return r.abort();
  const body=path==='/firebase-config.mjs'?'export default {projectId:"demo-tripoh-lite"}':
    path==='/src/firebase-adapter.mjs'?adapter:await readFile(new URL('..'+path,import.meta.url));
  return r.fulfill({contentType:'text/javascript',body});
 });
 const link='https://kko.to/RC4_test';
 await page.addInitScript(()=>localStorage.setItem('tripoh-ui-preferences-v1',JSON.stringify({
  format:'tripoh-ui-preferences',schema:1,settings:{font:'xlarge',timeBasis:'destination',map:'collapsed',startScreen:'recent'}
 })));
 await page.goto('http://localhost:5601/index.html#kakao-place='+encodeURIComponent(link));
 const button=name=>page.getByRole('button',{name,exact:true});
 const day=page.getByLabel('일정 일차 선택',{exact:true});
 const tone=async (name,view='dashboard')=>{try{const hero=page.locator('[data-trip-tone="'+name+'"]');await hero.waitFor({state:view==='dashboard'?'visible':'attached'});assert.equal(await hero.isVisible(),view==='dashboard');if(view!=='dashboard')assert.equal(await page.locator('[data-view='+view+']').isVisible(),true);}catch(e){console.error('RC4 initialization diagnostic',JSON.stringify(await page.evaluate(()=>({status:document.getElementById('status')?.textContent,focused:document.getElementById('travelRoot')?.dataset.focused,body:document.body.innerText.slice(0,3000),tones:[...document.querySelectorAll('[data-trip-tone]')].map(x=>x.dataset.tripTone)}))),errors);throw e;}assert.deepEqual(errors,[]);};
 const width=async label=>{
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.ok(overflow<=1,label+' overflow '+overflow);
 };
 const date=async iso=>{
  await page.clock.setFixedTime(new Date(iso));
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
 };
 // Upcoming trip must open automatically under the v0.1 home policy.
  await tone('planned');
 assert.equal(await page.locator('.trip-view:visible').count(),0);assert.match(await page.locator('.trip-hero').innerText(),/D-1/);await button('여행일정').click();
 const prep=page.locator('.trip-prep');
 const prepMore=prep.locator('details');
 assert.equal(await prepMore.count(),1);
 assert.equal(await prepMore.evaluate(d=>d.open),false);
 await prepMore.locator('summary').filter({hasText:'준비·날짜별 요약'}).click();
 assert.equal(await prepMore.evaluate(d=>d.open),true);
 assert.match(await prep.innerText(),/예약·확인 0\/1/);
 await prepMore.getByRole('button',{name:'날짜별 요약',exact:true}).click();
 assert.equal(await page.locator('.day-overview').count(),3);
 assert.equal(await page.locator('.day-overview[open]').count(),0);
 await page.locator('.day-overview[data-day="2"] > summary').click();
 await button('2일차 지도').click();assert.equal(await day.inputValue(),'2');
 assert.equal(await page.locator('.unified-map > details[open]').count(),1);
 assert.equal(await page.locator('.route-place-links').count(),0);
 await width('planned');
 await button('받은 링크로 일정 추가').click();
 assert.equal(await page.locator('input[name=day]').inputValue(),'2');
 assert.equal(await page.locator('input[name=place]').inputValue(),'');
 await button('취소').click();await button('받은 링크로 일정 추가').click();
 assert.equal(await page.locator('input[name=kakaoPlaceUrl]').inputValue(),link);
 await page.getByLabel('일정 날짜 선택',{exact:true}).selectOption('1');
 await page.locator('input[name=place]').fill('제주 호텔');
 await page.getByLabel('체크아웃 일차').selectOption('3');
 assert.equal(await page.getByLabel('숙박 일수 (박)').inputValue(),'2');
 assert.match(await page.locator('.lodging-preview').innerText(),/4개 일정 자동 등록/);
 await width('entry');
 await date('2027-03-30T15:01:00Z');
 assert.equal(await page.locator('input[name=place]').inputValue(),'제주 호텔');
 await button('취소').click();
 await date('2027-03-30T15:02:00Z');await tone('during','schedule');
 assert.equal(await day.inputValue(),'1');
 assert.equal(await page.locator('[data-schedule-id=unknown][data-schedule-phase=later]').count(),1);
 await date('2027-04-01T00:00:00Z');await tone('during','schedule');
 assert.equal(await day.inputValue(),'2');
 assert.equal(await page.locator('[data-schedule-phase=past]').count(),1);
 assert.equal(await page.locator('.next-inline:visible').count(),1);
 assert.match(await page.locator('.next-inline:visible').innerText(),/60분 후/);
 await width('during');
 assert.equal(await button('다음 일정 지출 입력').count(),1);
 await page.locator('.next-inline:visible').getByRole('button',{name:'날씨'}).click();
 await page.getByText(/최저 6℃/).waitFor();
 await page.keyboard.press('Escape');
 await page.locator('[data-schedule-id=fixed]').getByRole('button',{name:'일정 수정'}).click();
 assert.equal(await page.getByLabel('일정 날짜 선택',{exact:true}).isDisabled(),true);
 assert.equal(await page.locator('input[name=time]').isEditable(),false);
 await button('취소').click();
 await page.evaluate(async()=>{
  const q=await import('./src/offline-queue.mjs');
  for(const localId of ['test-user','other'])await q.enqueueDraft({projectId:'demo-tripoh-lite',kind:'member',localId,tripId:'t'},
    {kind:'expense-create',payload:{stage:'여행중',cat:'식비',place:'대기 자료',amount:700,scheduleId:'one'}});
 });
 await date('2027-04-02T15:01:00Z');await tone('review','schedule');await button('여행 메뉴로 돌아가기').click();await tone('review');
 await page.locator('.focus-back').getByRole('button',{name:'설정·여행관리',exact:true}).click();
 const wrap=page.locator('.trip-wrap');
 await wrap.getByText(/미전송·미확인 지출 1건/).waitFor();
 await wrap.getByText(/미분류 2건/).waitFor();
 assert.match(await wrap.innerText(),/초과 1,000원/);
 await width('review');
 await button('가계부 확인').click();
 await page.getByLabel(/확인할 지출만 보기/).check();
 assert.equal(await page.locator('.expense-card:visible').count(),1);
 await page.locator('.expense-card:visible').getByText(/확인 대기/).waitFor();
 await button('여행 메뉴로 돌아가기').click();await page.locator('.focus-back').getByRole('button',{name:'설정·여행관리',exact:true}).click();await button('참여자별 정산').click();
 assert.equal(await page.locator('.ledger-balance-row:visible').count(),2);
 assert.deepEqual(await page.evaluate(()=>[trip.status,writes]),['계획중',[]]);
 await page.evaluate(()=>{window.trip.status='여행완료';});
 await button('여행 메뉴로 돌아가기').click();await button('← 여행 목록').click();await button('시간순 전체보기').click();await button('최종통계').click();
 await tone('complete');await button('여행통계').click();await wrap.getByText(/통합 지출 9,000원/).waitFor();
 await button('일정·사진').click();assert.equal(await page.locator('[data-view=records]').isVisible(),true);assert.equal(await page.locator('[data-view=schedule]').isVisible(),false);
 await page.locator('[data-view=records]').getByText('보존 메모',{exact:true}).waitFor();
 await page.locator('[data-view=records]').getByText(/보관된 원본 · 보관/).waitFor();
 assert.equal(await button('일정 수정').count(),0);
 assert.deepEqual(await page.evaluate(()=>writes),[]);
 await width('complete');assert.deepEqual(errors,[]);
 console.log('PASS: RC4 four phases, date boundaries, dated lodging, link retry, weather, private outbox and preserved history');
}finally{await browser.close();}

