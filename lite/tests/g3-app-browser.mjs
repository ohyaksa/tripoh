// Normal index.html / ui.mjs / travel-ui.mjs, real Chromium, local-only authenticated emulator RPC.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {connectIsolatedFresh} from '../src/firebase-adapter.mjs';
import {chromium} from 'playwright';
import binary from '@sparticuz/chromium';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787')throw Error('emulator only');
const group='1'.repeat(48),projectId='demo-tripoh-g2-003',env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh.rules','utf8')}});
let server,browser;
try{
 await env.clearFirestore();await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();await db.setDoc(db.doc(f,'system','master'),{uid:'master'});await db.setDoc(db.doc(f,'groups',group),{name:'시험 그룹'});});
 const u={uid:'master',role:'master',email:'master@example.test'};
 const f=env.authenticatedContext(u.uid,{email:u.email,email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore();
 let n=0; const store=await connectIsolatedFresh({db,f,session:async()=>u,randomId:()=> 'browser'+(++n)});
 const base={groupId:group,name:'서버 시험 여행',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-31',people:2,status:'계획중',plan:{schema:1,destinations:[{id:'kr',countryCode:'KR',zone:'Asia/Seoul',city:'서울'}],visits:[{id:'v',destinationId:'kr',order:0,state:'planned',start:'2027-01-01',end:'2027-01-31'}]}};
 const t=await store.createTrip(base);
 const config=`const rpc=async(method,...args)=>{const r=await fetch('/test-rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method,args})});const v=await r.json();if(!r.ok)throw Error(v.error);return v};const methods=${JSON.stringify(Object.keys(store.planVNext))};const travel={fresh:true,planVNext:Object.fromEntries(methods.map(k=>[k,(...a)=>rpc(k,...a)])),...Object.fromEntries(${JSON.stringify(Object.keys(store).filter(k=>!['fresh','planVNext'].includes(k)))}.map(k=>[k,(...a)=>rpc(k,...a)]))};let cb;const user=${JSON.stringify(u)};export default {projectId:'demo-tripoh-g2-003',isolatedFresh:true,connectFresh:async()=>({travel,watch:f=>{cb=f;queueMicrotask(()=>f(user));},session:async()=>user,login:async()=>cb(user),logout:async()=>cb(null),groups:async()=>[{id:'${group}',name:'시험 그룹'}],list:async()=>[]})};`;
 server=createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/test-rpc'&&req.method==='POST'){let raw='';for await(const c of req)raw+=c;if(raw.length>200000)throw Error('too large');const {method,args}=JSON.parse(raw),call=store[method]??store.planVNext[method];if(typeof call!=='function')throw Error('unknown method');const data=await call(...args);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data??null));return;}
  if(url.pathname==='/firebase-config.mjs'){res.setHeader('Content-Type','text/javascript');res.end(config);return;}
  let p=url.pathname==='/'?'/index.html':url.pathname;
  if(!/^\/(?:[\w.-]+\.(?:mjs|html|webmanifest)|(?:src|icons)\/[\w/.-]+\.(?:mjs|css|webp|jpg|png))$/.test(p)||p.includes('..'))throw Error('not found');
  const path=resolve('.'+p),mime={'.mjs':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};res.setHeader('Content-Type',mime[extname(path)]);res.end(await readFile(path));
 }catch(e){res.statusCode=400;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({error:e.message}));}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r)); const url='http://127.0.0.1:'+server.address().port+'/';
 browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
 page.on('pageerror',e=>console.log('PAGE',e.message));page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text());});page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url());});
 page.on('dialog',d=>d.accept());await page.goto(url);
 try{await page.getByRole('button',{name:'서버 시험 여행',exact:true}).first().waitFor({timeout:30000});assert.ok(await page.locator('#mainNav [data-panel=sharePanel]').isHidden());assert.ok(await page.locator('#mainNav [data-panel=backupPanel]').isHidden());}catch(e){console.log('status',await page.locator('#status').textContent());throw e;}
 await page.getByRole('button',{name:'서버 시험 여행',exact:true}).first().click();
 await page.locator('.plan-vnext-workspace nav').waitFor();await page.getByRole('button',{name:'여행정보·여행구간 수정'}).click();
 await page.getByLabel('여행 이름',{exact:true}).fill('수정 여행');await page.getByRole('button',{name:'저장',exact:true}).click();await page.getByRole('heading',{name:'수정 여행',exact:true}).waitFor();assert.equal((await store.getTripAccess(t)).name,'수정 여행');console.log('PASS B01 normal index, master edit and server persistence');
 for(const name of ['교통','숙박','경유지','예약','경비','공동정산','주문','준비물','기록']){const b=page.locator('.plan-vnext-workspace nav button').filter({hasText:new RegExp('^'+name+'(?: ·|$)')});assert.equal(await b.count(),1,name);await b.click();await page.waitForTimeout(180);assert.ok(await page.locator('.plan-vnext-workspace main').isVisible());}console.log('PASS B02 nine real menu entries');
 // G3-007 UI: actual image compression/store and offline record staging on loaded page.
 await page.getByLabel('사진 파일',{exact:true}).setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAAHElEQVR4nGPUSJnGQA3ARBVTRg0aNWjUoBFsEAB2SQFCFf4dBAAAAABJRU5ErkJggg==','base64')});
 await page.getByLabel('사진 설명',{exact:true}).fill('브라우저 사진 시험');
 await page.getByRole('button',{name:'사진 저장',exact:true}).click();
 try{await page.locator('.plan-vnext-workspace img[alt="브라우저 사진 시험"]').waitFor({timeout:15000});}catch(e){console.log('photo status',await page.locator('.plan-vnext-workspace [role=status]').textContent());throw e;}
 assert.equal((await store.planVNext.readTripPhotos(t)).length,1);console.log('PASS G3-007 B07 photo compression and real storage');
 await page.getByLabel('개인 기록 내용',{exact:true}).fill('오프라인 개인 기록');
 await page.getByLabel('개인 대기 암호',{exact:true}).fill('test-password-123');
 await context.setOffline(true);await page.getByRole('button',{name:'개인 기록 암호화 대기 보관',exact:true}).click();
 const status=page.locator('.plan-vnext-workspace [role=status]');await status.filter({hasText:'개인 기록 대기 번호:'}).waitFor();
 const draft=(await status.textContent()).match(/번호: ([-_a-zA-Z0-9]+)/)[1];
 await context.setOffline(false);
 await page.getByRole('button',{name:'입력 취소 / 다시 조회'}).click();
 await page.locator('.plan-vnext-workspace nav button').filter({hasText:'자료 관리'}).click();
 await page.getByLabel('개인 기록 대기 번호',{exact:true}).fill(draft);
 await page.getByLabel('개인 기록 대기 암호',{exact:true}).fill('test-password-123');
 await page.getByRole('button',{name:'개인 기록 대기 전송'}).click();
 await page.locator('.plan-vnext-workspace [role=status]').filter({hasText:'개인 기록 서버 승인'}).waitFor();
 assert.equal((await store.planVNext.readPersonalExtras(t)).find(x=>x.id===draft).text,'오프라인 개인 기록');console.log('PASS G3-007 B08 offline personal record staged and synced');
 await page.getByRole('button',{name:'여행 완료',exact:true}).click();await page.getByRole('button',{name:'여행 재개방',exact:true}).waitFor();assert.equal((await store.getTripAccess(t)).status,'여행완료');await page.getByRole('button',{name:'여행 재개방',exact:true}).click();await page.getByRole('button',{name:'여행 완료',exact:true}).waitFor();assert.equal((await store.getTripAccess(t)).status,'완료 대기중');console.log('PASS B03 complete and reopen');
 await page.getByRole('button',{name:'여행 목록',exact:true}).click();await page.getByRole('button',{name:'여행 등록',exact:true}).click();await page.getByLabel('여행 이름',{exact:true}).fill('브라우저 신규 여행');await page.getByLabel('시작일',{exact:true}).fill('2027-02-01');await page.getByLabel('종료일',{exact:true}).fill('2027-02-03');await page.getByRole('button',{name:'저장',exact:true}).click();await page.getByRole('heading',{name:'브라우저 신규 여행',exact:true}).waitFor();assert.ok((await store.listTrips()).some(x=>x.name==='브라우저 신규 여행'));console.log('PASS B05 travel registration through normal app');
 const isolation=await page.evaluate(async()=>{const {openIsolatedDraftStorage}=await import('/src/plan-vnext-draft-idb.mjs');const old=await openIsolatedDraftStorage(),fresh=await openIsolatedDraftStorage({name:'tripoh-vnext-fresh-drafts-v2'});const k='tripoh-vnext:'+'1'.repeat(64),v=JSON.stringify({format:'tripoh-vnext-encrypted',version:1,cipher:'a'.repeat(32),iv:'a'.repeat(24),salt:'b'.repeat(32)});await old.putIfAbsent(k,v);const separated=await fresh.getItem(k)===null;await fresh.putIfAbsent(k,v);let noOverwrite=false;try{await fresh.putIfAbsent(k,v)}catch{noOverwrite=true}const preserved=await old.getItem(k)===v;old.close();fresh.close();return separated&&noOverwrite&&preserved;});assert.equal(isolation,true);console.log('PASS B06 separate IndexedDB, immutable ciphertext and old draft retained');
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;await caches.open('tripoh-pwa-shell:/:old');});await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/sw-fresh.mjs'),{},{timeout:20000});
 assert.ok(await page.evaluate(()=>caches.has('tripoh-fresh-shell:/:v4')));assert.ok(await page.evaluate(()=>caches.has('tripoh-pwa-shell:/:old')));await context.setOffline(true);await page.reload();await page.getByRole('heading',{name:'TripOh · 연결 필요'}).waitFor();assert.equal(await page.locator('script[type=module]').count(),1);console.log('PASS B04 fresh worker offline fallback and old cache preserved');
}finally{await browser?.close();await new Promise(r=>server?server.close(r):r());await env.cleanup();}
