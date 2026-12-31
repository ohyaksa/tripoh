import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root=new URL('../',import.meta.url);
const allowed=new Map([['/lite/index.html','index.html'],['/lite/offline.html','offline.html'],['/lite/sw.mjs','sw.mjs'],['/lite/src/pwa-shell.mjs','src/pwa-shell.mjs'],['/lite/src/offline-policy.mjs','src/offline-policy.mjs'],['/lite/src/offline-store.mjs','src/offline-store.mjs'],['/lite/src/offline-view.mjs','src/offline-view.mjs'],['/lite/src/offline-prepare.mjs','src/offline-prepare.mjs'],['/lite/manifest.webmanifest','manifest.webmanifest'],['/lite/icons/tripoh-192.png','icons/tripoh-192.png'],['/lite/icons/tripoh-512.png','icons/tripoh-512.png']]);
for(const n of ['fresh-app-mode','g4-target','g4-production-pin'])allowed.set('/lite/src/'+n+'.mjs','src/'+n+'.mjs');
for(const n of ["offline-expense-ui","offline-note-ui","offline-queue","travel-expense-data","route-plan","multi-destination","expense-fx","guide-notes","core","trip-watch","media-store","ui-icons","money-input","segment-waypoints","segment-service-records","segment-service-summary","segment-services","route-time"])allowed.set('/lite/src/'+n+'.mjs','src/'+n+'.mjs');
allowed.set('/lite/src/friendly-dialog.mjs','src/friendly-dialog.mjs');
for(const n of ['offline-auto-sync','offline-sync','route-time'])allowed.set('/lite/src/'+n+'.mjs','src/'+n+'.mjs');
for(const n of ['tripoh-180.png','tripoh-maskable-512.png','tripoh-invite.jpg'])allowed.set('/lite/icons/'+n,'icons/'+n);
for(const n of ['route-cover','cover-catalog','independent-cover'])allowed.set('/lite/src/'+n+'.mjs','src/'+n+'.mjs');
for(let i=1;i<=150;i++){const n='icons/covers/'+String(i).padStart(3,'0')+'.webp';allowed.set('/lite/'+n,n);}
let outage=false,previousWorker=true,sharePostsAtOrigin=0;
const server=createServer(async(req,res)=>{
 if(outage){req.socket.destroy();return;}
 const u=new URL(req.url,'http://localhost');if(req.method==='POST'&&u.pathname==='/lite/receive-kakao-share'){sharePostsAtOrigin++;res.statusCode=400;res.end('share must be handled locally');return;}
 if(u.pathname==='/lite/src/ui.mjs'){res.setHeader('Content-Type','text/javascript');res.end('/* fixture: no production connection */');return;}
 if(u.pathname==='/lite/private-data'){res.end('private fixture');return;}
 const path=allowed.get(u.pathname);
 if(!path){res.statusCode=404;res.end('not found');return;}
 try{const mime=path.endsWith('.mjs')?'text/javascript':path.endsWith('.png')?'image/png':path.endsWith('.jpg')?'image/jpeg':path.endsWith('.webp')?'image/webp':path.endsWith('.webmanifest')?'application/manifest+json':'text/html; charset=utf-8';res.setHeader('Content-Type',mime);res.setHeader('Cache-Control','no-store');const bytes=await readFile(fileURLToPath(new URL(path,root)));res.end(previousWorker&&['sw.mjs','src/pwa-shell.mjs'].includes(path)?bytes.toString('utf8').replaceAll('multi-014-offline','v48-rc4'):bytes);}catch{res.statusCode=404;res.end('not found');}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/lite/';
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 const context=await browser.newContext({viewport:{width:360,height:700},isMobile:true,hasTouch:true});
 let page=await context.newPage();
 await page.goto(url+'index.html');
 await page.waitForFunction(()=>document.querySelector('#pwaState').textContent.includes('기본 오프라인 화면 준비 완료'));
 assert.match(await page.locator('#pwaState').textContent(),/여행별 자료 준비 필요/);
 // Simulate a previous worker serving an incompatible cached queue during an online upgrade.
 await page.evaluate(async()=>{const c=await caches.open('tripoh-pwa-shell:/lite/:v48-rc4');await c.put(new URL('./src/offline-queue.mjs',location.href),new Response('export const staleQueue=true;', {headers:{'Content-Type':'text/javascript'}}));});
 await page.evaluate(async()=>{const q=await import('./src/offline-queue.mjs');const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'upgrade-user',tripId:'upgrade-trip'};await q.enqueueDraft(scope,{kind:'expense-create',payload:{stage:'travel',cat:'식비',place:'upgrade fixture',amount:1200,scheduleId:'s1'}},{now:100,opId:'upgrade-expense'});await q.enqueueDraft(scope,{kind:'guide-note-edit',recordId:'krDeparture-dutyfree',baseRev:0,payload:{memo:'upgrade note',photos:[]}},{now:101,opId:'upgrade-note'});});
 previousWorker=false;
 await page.reload();
 assert.equal(await page.locator('.version').textContent(),'v0.1');
 const onlineQueue=await page.evaluate(async()=>{const q=await import('./src/offline-queue.mjs');const old=await import('./src/offline-queue.mjs?online=v46-7');const c=await caches.open('tripoh-pwa-shell:/lite/:v48-rc4');const key=new URL('./src/offline-queue.mjs',location.href);const stale=await (await c.match(key)).text();const fresh=await fetch(new URL('./src/offline-queue.mjs?online=multi-004-home',location.href),{cache:'reload'});if(!fresh.ok)throw Error('queue restore');await c.put(key,fresh);return {fresh:typeof q.countPendingTripExpenses==='function',same:q===old,stale:stale.includes('staleQueue')};});
 assert.deepEqual(onlineQueue,{fresh:true,same:true,stale:true});
 await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update();});
 await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting);
 await page.close();page=await context.newPage();await page.goto(url+'index.html');
 await page.waitForFunction(async()=>document.querySelector('#pwaState').textContent.includes('기본 오프라인 화면 준비 완료')&&!(await caches.has('tripoh-pwa-shell:/lite/:v48-rc4')));
 const preserved=await page.evaluate(async()=>{const q=await import('./src/offline-queue.mjs');const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'upgrade-user',tripId:'upgrade-trip'};return (await q.listDrafts(scope)).map(r=>[r.opId,r.state,r.payload.amount??r.payload.memo]);});
 assert.deepEqual(preserved,[['upgrade-expense','queued',1200],['upgrade-note','queued','upgrade note']]);
 await page.evaluate(()=>fetch('./private-data'));
 const branding=await page.evaluate(async()=>{const m=await (await fetch('./manifest.webmanifest')).json();const sizes=await Promise.all(m.icons.map(i=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve([img.naturalWidth,img.naturalHeight]);img.onerror=reject;img.src=i.src;})));return {name:m.name,start:m.start_url,sizes,description:document.querySelector('meta[property="og:description"]').content,brands:['#loginPanel>.tripoh-brand','#publicPanel>.tripoh-brand','#inviteArtwork .tripoh-brand'].map(selector=>document.querySelectorAll(selector).length)};});
 const target=await page.evaluate(async()=> (await (await fetch('./manifest.webmanifest')).json()).share_target);assert.equal(target.method,'POST');assert.equal(target.action,'./receive-kakao-share');for(const [text,expected] of [['[카카오맵] 식당\n주소\nhttps://kko.to/tKQIbKUJN8','kakao-place='+encodeURIComponent('https://kko.to/tKQIbKUJN8')],['https://kko.to.evil.example/a','kakao-error=1'],['https://kko.to/vlTn8HmL0i\nhttps://kko.to/tKQIbKUJN8','kakao-error=1'],['[카카오맵] 약국\n주소\nhttps://kko.to/vlTn8HmL0i','kakao-place='+encodeURIComponent('https://kko.to/vlTn8HmL0i')]]){const receivePage=await context.newPage();await receivePage.goto(url+'index.html');await receivePage.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await receivePage.evaluate(text=>{const f=document.createElement('form');f.method='POST';f.action='./receive-kakao-share';const input=document.createElement('textarea');input.name='text';input.value=text;f.append(input);const submit=document.createElement('button');submit.type='submit';submit.id='fixture-share-submit';submit.textContent='Send fixture share';f.append(submit);document.body.append(f);},text);
 await Promise.all([receivePage.waitForURL(u=>u.pathname==='/lite/index.html'&&u.hash==='#'+expected,{waitUntil:'load'}),receivePage.locator('#fixture-share-submit').click()]);
 assert.equal(new URL(receivePage.url()).search,'');await receivePage.close();}assert.equal(sharePostsAtOrigin,0);assert.deepEqual(branding,{name:'TripOh',start:'./index.html',sizes:[[192,192],[512,512],[512,512]],description:'소중한 사람들을 위한 작은 여행 선물.',brands:[1,1,1]});
 // Friendly dialog: detailed help, safe default, explicit action, no record mutation.
 await page.evaluate(async()=>{const {confirmPendingLogout}=await import('./src/friendly-dialog.mjs');window.__pendingLogoutDecision=confirmPendingLogout(3);});
 await page.getByRole('dialog').getByText(/여행 기록이 3건/).waitFor();
 await page.getByText('왜 저장 확인이 필요한가요?',{exact:true}).click();
 await page.getByText(/공용 여행 노트에 옮겨 적는다고/).waitFor();
 await page.getByRole('button',{name:'계속 사용하기'}).click();assert.equal(await page.evaluate(()=>window.__pendingLogoutDecision),false);
 await page.evaluate(async()=>{const {confirmPendingLogout}=await import('./src/friendly-dialog.mjs');window.__pendingLogoutDecision=confirmPendingLogout(2);});
 await page.getByRole('button',{name:'기록을 보관하고 로그아웃'}).click();assert.equal(await page.evaluate(()=>window.__pendingLogoutDecision),true);
 // Real IndexedDB, fixture data only; no auth or production server calls.
 const saved=await page.evaluate(async()=>{
  const store=await import('./src/offline-store.mjs');
  const now=1700000000000, scope={projectId:'demo-tripoh-lite',kind:'guest',localId:'fixture-user',tripId:'fixture-trip'};
  const data={trip:{name:'가상 여행',token:'never-save-me'},schedules:[{day:1,place:'공항'}],notices:[],photos:[]};
  await store.prepareOfflineSnapshot({scope,now,authorizedAt:now,serverAuthorized:true,guestAccepted:true,data});
  return {scope,now};
 });
 // A fresh online page must be able to reopen the DB independently.
 const dbPage=await context.newPage();await dbPage.goto(url+'index.html');
 const result=await dbPage.evaluate(async({scope,now})=>{
  const store=await import('./src/offline-store.mjs');
  const read=await store.readOfflineSnapshot(scope,now+100);
  const wrong=await store.readOfflineSnapshot({...scope,localId:'other'},now+100);
  const rollback=await store.readOfflineSnapshot(scope,now+50);
  const locked=await store.readOfflineSnapshot(scope,now+200);
  return {read,wrong,rollback,locked};
 },saved);
 assert.equal(result.read.payload.trip.name,'가상 여행');
 assert.equal(JSON.stringify(result.read).includes('never-save-me'),false);
 assert.equal(result.wrong.reason,'missing');
 assert.equal(result.rollback.reason,'clock');
 assert.equal(result.locked.reason,'locked');
 await dbPage.close();
 // Prepare a second, active, current fixture using the same device selection contract.
 await page.evaluate(async()=>{const s=await import('./src/offline-store.mjs');const now=Date.now();const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'member-fixture',tripId:'active-trip'};const data={trip:{name:'오프라인 열람 시험 여행'},schedules:[{day:1,place:'공항 일정'}],notices:[{title:'안내',body:'가상 공지'}],photos:[]};const old=await s.beginOfflineDeviceSession();const generation=await s.beginOfflineDeviceSession();let rejected=false;try{await s.prepareActiveOfflineSnapshot({scope,now,authorizedAt:now,serverAuthorized:true,data},old);}catch{rejected=true;}if(!rejected)throw Error('stale device session accepted');await s.prepareActiveOfflineSnapshot({scope,now,authorizedAt:now,serverAuthorized:true,data},generation);});
 // Exercise server-verified preparation with fixture-only API, not real Firebase.
 await page.evaluate(async()=>{const {createOfflinePreparation}=await import('./src/offline-prepare.mjs');const g={active:true,acceptedAt:1,shareToken:'never-store-bearer',participantId:'never-store-participant'};const manifest={active:true,schema:2,trip:{name:'오프라인 열람 시험 여행'},schedules:[{day:1,place:'공항 일정',memo:'do-not-show-private'}],notices:[],photoKeys:[]};const api={guests:{load:async()=>g},readShare:async()=>manifest,readGuideNotes:async()=>[{id:'private',published:false,memo:'do-not-show',photos:[]},{id:'public',published:true,memo:'공유 메모',photos:[]}],readPhotos:async()=>[]};const p=createOfflinePreparation({api,projectId:'demo-tripoh-lite'});await p.reset();await p.guest('never-store-invite');const s=await import('./src/offline-store.mjs');const result=await s.readActiveOfflineSnapshot(Date.now());if(result.kind!=='guest'||result.payload.notes.length!==1||JSON.stringify(result).includes('never-store')||JSON.stringify(result).includes('do-not-show'))throw Error('guest projection');});
 // V45.4: actual local DB, current server-authorization fixtures; no production reads.
 await page.evaluate(async()=>{
  const store=await import('./src/offline-store.mjs?online=v46-8');
  const {createOfflinePreparation}=await import('./src/offline-prepare.mjs');
  const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'same-user',tripId:'same-trip'};
  const gen=await store.beginOfflineDeviceSession();const now=Date.now()-1000;
  await store.prepareActiveOfflineSnapshot({scope,now,authorizedAt:now,serverAuthorized:true,data:{trip:{name:'member-snapshot'},schedules:[],notices:[],photos:[]}},gen);
  let uid='same-user',allow=true,calls=0;
  const api={session:async()=>({uid}),travel:{getTripAccess:async id=>{calls++;if(!allow)throw Object.assign(Error('denied'),{code:'permission-denied'});return {id};}}};
  const p=createOfflinePreparation({api,projectId:scope.projectId});
  await p.reset({preserve:true});
  if((await store.readActiveOfflineSnapshot(Date.now())).reason!=='revalidation-required')throw Error('not suspended');
  const ok=await p.resumeMember(uid);
  if(!ok.ok||ok.downloadedAt!==now||ok.expiresAt<=now+7*86400000||calls!==1)throw Error('member renewal');
  if((await store.readActiveOfflineSnapshot(Date.now())).payload.trip.name!=='member-snapshot')throw Error('data lost');
  await p.reset({preserve:true});allow=false;await p.resumeMember(uid);
  if((await store.readActiveOfflineSnapshot(Date.now())).ok)throw Error('revoked data visible');
  const g={active:true,acceptedAt:1,shareToken:'never-store-bearer',participantId:'never-store-participant'};
  const m={active:true,schema:2,trip:{name:'오프라인 열람 시험 여행'},schedules:[{day:1,place:'공항 일정'}],notices:[],photoKeys:[]};
  let photoReads=0,photoImage='data:image/jpeg;base64,AAAA';
  const guestApi={guests:{load:async()=>g},readShare:async()=>m,readGuideNotes:async()=>[],readPhotos:async()=>{photoReads++;return [{image:photoImage,caption:'fixture'}];}};
  const gp=createOfflinePreparation({api:guestApi,projectId:scope.projectId});
  await gp.reset();await gp.guest('never-store-invite');await gp.reset({preserve:true});
  if(!(await gp.resumeGuest('never-store-invite')).ok||photoReads!==0)throw Error('empty photo list fetched');
  m.photoKeys=['fixture-photo'];await gp.guest('never-store-invite');await gp.reset({preserve:true});
  if(!(await gp.resumeGuest('never-store-invite')).ok||photoReads!==2)throw Error('guest photo revalidation');
  await gp.reset({preserve:true});photoImage='data:image/jpeg;base64,BBBB';await gp.resumeGuest('never-store-invite');
  if((await store.readActiveOfflineSnapshot(Date.now())).ok)throw Error('changed photo with same key visible');
  m.photoKeys=[];await gp.guest('never-store-invite');
  await gp.reset({preserve:true});m.notices=[{title:'changed'}];await gp.resumeGuest('never-store-invite');
  if((await store.readActiveOfflineSnapshot(Date.now())).ok)throw Error('stale guest share visible');
  await gp.guest('never-store-invite');
 });
 const additionalBranding=await page.evaluate(async()=>{const urls=[document.querySelector('link[rel="apple-touch-icon"]').href,document.querySelector('.invite-brand-image').src];const sizes=await Promise.all(urls.map(src=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve([img.naturalWidth,img.naturalHeight]);img.onerror=reject;img.src=src;})));return {sizes,og:document.querySelector('meta[property="og:image"]').content};});
 assert.deepEqual(additionalBranding,{sizes:[[180,180],[1200,600]],og:'https://ohyaksa.github.io/tripoh/lite/icons/tripoh-invite.jpg'});
 const keys=await page.evaluate(async()=>{const c=await caches.open('tripoh-pwa-shell:/lite/:multi-014-offline');return (await c.keys()).map(x=>new URL(x.url).pathname).sort();});
 assert.deepEqual(keys,[...['/lite/src/independent-cover.mjs','/lite/src/route-cover.mjs','/lite/src/cover-catalog.mjs',...Array.from({length:150},(_,i)=>'/lite/icons/covers/'+String(i+1).padStart(3,'0')+'.webp'),'/lite/icons/tripoh-180.png','/lite/icons/tripoh-maskable-512.png','/lite/icons/tripoh-invite.jpg','/lite/icons/tripoh-192.png','/lite/icons/tripoh-512.png','/lite/manifest.webmanifest','/lite/offline.html','/lite/src/offline-policy.mjs','/lite/src/offline-store.mjs','/lite/src/offline-view.mjs'],...["offline-expense-ui","offline-note-ui","offline-queue","travel-expense-data","route-plan","multi-destination","expense-fx","guide-notes","core","trip-watch","media-store","ui-icons","money-input","segment-waypoints","segment-service-records","segment-service-summary","segment-services","route-time"].map(n=>'/lite/src/'+n+'.mjs')].sort());
 // Playwright context offline does not reliably disable Service Worker fetches.
 // Simulate a real unreachable origin as well; no offline response is mocked.
 outage=true;
 await context.setOffline(true);
 await page.reload();await page.getByRole('heading',{name:'인터넷 연결을 확인하세요'}).waitFor();
 await page.reload();await page.getByRole('heading',{name:'인터넷 연결을 확인하세요'}).waitFor();
 assert.equal(await page.evaluate(async()=>{try{await fetch('./private-data');return false;}catch{return true;}}),true);
 await page.close();
 const reopened=await context.newPage();await reopened.goto(url+'index.html');
 await reopened.getByRole('heading',{name:'인터넷 연결을 확인하세요'}).waitFor();
 await reopened.getByRole('button',{name:'저장한 여행 자료 보기'}).click();await reopened.getByRole('heading',{name:'오프라인 열람 시험 여행'}).waitFor();await reopened.getByText('1일차 · 공항 일정',{exact:true}).waitFor();
 assert.equal(await reopened.getByText('오프라인 지출 입력 · 기기 저장',{exact:true}).count(),0);
 assert.equal(await reopened.getByText('메모·사진 작성 · 기기 저장',{exact:true}).count(),0); // guests remain read-only
 // Also test a fresh tab opening the invite fragment, not merely same-document navigation.
 const invitePage=await context.newPage();await invitePage.goto(url+'index.html#invite=fixture-only');
 await invitePage.getByRole('heading',{name:'인터넷 연결을 확인하세요'}).waitFor();
 assert.equal(await invitePage.locator('body').textContent().then(s=>s.includes('fixture-only')),false);
 await invitePage.waitForFunction(()=>document.querySelector('#openSaved').disabled);assert.equal(await invitePage.getByRole('heading',{name:'오프라인 열람 시험 여행'}).count(),0);
 await invitePage.close();
 reopened.once('dialog',d=>d.accept());await reopened.getByRole('button',{name:'기기에 저장한 자료 삭제'}).click();await reopened.getByText('기기의 선택 여행 자료를 삭제했습니다.',{exact:true}).waitFor();await reopened.getByRole('button',{name:'저장한 여행 자료 보기'}).click();await reopened.getByText(/이용 가능한 저장 자료가 없습니다/).waitFor();
 outage=false;await context.setOffline(false);await reopened.goto(url+'index.html');
 await reopened.locator('#pwaState').waitFor({state:'attached'});
 // New V46.3 member UI exercise: cached module graph, local save, reload, deletion protection.
 await reopened.evaluate(async()=>{
  const s=await import('./src/offline-store.mjs?online=v46-8');const now=Date.now();
  const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'expense-user',tripId:'expense-trip'};
  const g=await s.beginOfflineDeviceSession();
  await s.prepareActiveOfflineSnapshot({scope,now,authorizedAt:now,serverAuthorized:true,data:{trip:{name:'지출 시험 여행',scope:'overseas'},serviceSummaries:[{kind:'stay',type:'hotel',segment:'제주',name:'오프라인 가상 숙소',startDate:'2027-06-01',endDate:'2027-06-02',startTime:null,endTime:null,reference:'PRIVATE-OFFLINE'}],bookingSummaries:[{kind:'reservation',type:'stay',segment:'제주',reference:'ONLINE-ONLY',amount:200,currency:'EUR'}],schedules:[{id:'s1',day:1,place:'식당',budget:10000,budgetCategory:'식비'}],notices:[],photos:[],expenseInput:true,noteInput:true,notes:[{id:'krDeparture-dutyfree',memo:'기존 메모',rev:1,photos:[]}]}},g);
 });
 outage=true;await context.setOffline(true);await reopened.reload();
 await reopened.getByRole('button',{name:'저장한 여행 자료 보기'}).click();
 await reopened.getByText('교통·숙박 요약 (1)',{exact:true}).click();await reopened.getByText('오프라인 가상 숙소',{exact:true}).waitFor();assert.ok(!(await reopened.locator('.service-summary-list').innerText()).includes('PRIVATE-OFFLINE'));assert.equal(await reopened.locator('.booking-summary-list').count(),0);assert.ok(!(await reopened.locator('body').innerText()).includes('ONLINE-ONLY'));
 await reopened.getByText('오프라인 지출 입력 · 기기 저장',{exact:true}).click();
 await reopened.getByText('외화로 결제했어요',{exact:true}).click();
 await reopened.getByLabel('오프라인 외화 원본 기록').check();
 await reopened.getByLabel('오프라인 결제 통화').selectOption('JPY');
 await reopened.getByLabel('오프라인 결제수단').selectOption('cash');
 await reopened.getByLabel('오프라인 외화 금액').fill('500');
 await reopened.getByLabel('오프라인 적용 환율 (원)').fill('1000');
 assert.equal(await reopened.getByLabel('오프라인 지출 금액').inputValue(),'5,000');
 await reopened.getByRole('button',{name:'지출 기기에 저장'}).click();
 await reopened.getByText('기기 저장 완료 · 미전송',{exact:true}).waitFor();
 await reopened.reload();await reopened.getByRole('button',{name:'저장한 여행 자료 보기'}).click();
 await reopened.getByText('오프라인 지출 입력 · 기기 저장',{exact:true}).click();
 await reopened.getByText('식당 · 500 JPY · 5,000원 · 기기 저장 · 미전송',{exact:true}).waitFor();
 await reopened.getByText('메모·사진 작성 · 기기 저장',{exact:true}).click();
 await reopened.getByLabel('오프라인 상황 메모').fill('오프라인 메모 시험');
 await reopened.getByRole('button',{name:'메모 기기에 저장'}).click();
 await reopened.getByText('메모 기기 저장 완료 · 나중에 여행 기록에 추가하세요.',{exact:true}).waitFor();
 await reopened.reload();await reopened.getByRole('button',{name:'저장한 여행 자료 보기'}).click();
 await reopened.getByText('메모·사진 작성 · 기기 저장',{exact:true}).click();await reopened.getByText('오프라인 메모 시험',{exact:true}).waitFor();
 await reopened.getByLabel('오프라인 메모 항목').selectOption('krDeparture-lounge');
 await reopened.getByLabel('오프라인 상황 메모').fill('새 오프라인 메모');
 await reopened.getByRole('button',{name:'메모 기기에 저장'}).click();
 await reopened.getByText('새 오프라인 메모',{exact:true}).waitFor();
 const created=await reopened.evaluate(async()=>{const q=await import('./src/offline-queue.mjs');return (await q.listDrafts({projectId:'demo-tripoh-lite',kind:'member',localId:'expense-user',tripId:'expense-trip'})).find(r=>r.recordId==='krDeparture-lounge')?.baseRev;});assert.equal(created,0);
 // The manual management path below removes the active snapshot; do not delete it twice.
 const counts=await reopened.evaluate(async()=>{const q=await import('./src/offline-queue.mjs');return [await q.countPendingForMember('demo-tripoh-lite','expense-user'),await q.countPendingForMember('demo-tripoh-lite','other-user')];});
 assert.deepEqual(counts,[3,0]);
 // Manual snapshot removal is generation/owner scoped and preserves pending outbox.
 const manual=await reopened.evaluate(async()=>{const s=await import('./src/offline-store.mjs'),q=await import('./src/offline-queue.mjs');const before=await s.readActiveOfflineSnapshot(Date.now());if(!before.ok)throw Error('Expected active snapshot before manual removal: '+before.reason);const args={generation:before.generation,projectId:'demo-tripoh-lite',uid:'expense-user'};
 const meta=await s.inspectMemberOfflineStorage(args);const foreign=await s.inspectMemberOfflineStorage({...args,uid:'other-user'});let denied=false,stale=false;
 try{await s.removeMemberOfflineStorage({...args,uid:'other-user',tripId:meta.tripId,downloadedAt:meta.downloadedAt});}catch{denied=true;}
 try{await s.removeMemberOfflineStorage({...args,tripId:meta.tripId,downloadedAt:meta.downloadedAt-1});}catch{stale=true;}
 await s.removeMemberOfflineStorage({...args,tripId:meta.tripId,downloadedAt:meta.downloadedAt});
 return {name:meta.name,foreign,denied,stale,reason:(await s.readActiveOfflineSnapshot(Date.now())).reason,pending:await q.countPendingForMember(args.projectId,args.uid)};});
 assert.deepEqual(manual,{name:'지출 시험 여행',foreign:null,denied:true,stale:true,reason:'no-selection',pending:3});
 // A-policy foreground integration: real IndexedDB, synthetic API, no production writes.
 outage=false;await context.setOffline(false);await reopened.goto(url+'index.html');
 const autoResult=await reopened.evaluate(async()=>{
  const q=await import('./src/offline-queue.mjs?online=v46-8');
  const {mountExpenseAutoSync}=await import('./src/offline-auto-sync.mjs');
  const projectId='demo-tripoh-lite',uid='expense-user',scope={projectId,kind:'member',localId:uid,tripId:'expense-trip'};
  let writes=0,notes=0;
  const api={session:async()=>({uid,role:'member'}),travel:{getTripAccess:async id=>({id,status:'여행중'}),syncNewExpense:async(t,p,id,u)=>{if(u!==uid||t!==scope.tripId||p.amount!==5000||p.fx?.payment?.currency!=='JPY'||p.fx.payment.foreignMinor!==500||p.fx.payment.rateMicros!==10000000||p.fx.history.length!==0)throw Error('unexpected expense');writes++;return {status:'confirmed',recordId:id};}},guideNotes:{syncOfflineNote:async()=>{notes++;throw Error('automatic publication forbidden');}}};
  await new Promise((resolve,reject)=>{let ctl;const timeout=setTimeout(()=>{ctl?.stop();reject(Error('auto sync timeout'));},5000);ctl=mountExpenseAutoSync({api,projectId,uid,onFinished:()=>{clearTimeout(timeout);ctl.stop();resolve();}});});
  const rows=await q.listDrafts(scope);return {writes,notes,expense:rows.find(x=>x.kind==='expense-create').state,guide:rows.filter(x=>x.kind==='guide-note-edit').map(x=>x.state)};
 });
 assert.deepEqual(autoResult,{writes:1,notes:0,expense:'confirmed',guide:['queued','queued']});
 await context.close();
 console.log('PASS: PWA public shell offline reload/reopen, no token or private data caching');
}finally{await browser?.close();await new Promise(r=>server.close(r));}


