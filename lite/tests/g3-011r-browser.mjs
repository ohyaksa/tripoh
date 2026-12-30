// Normal index with official browser Firebase bundle, no RPC identity bridge or live network.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {chromium} from 'playwright';
import binary from '@sparticuz/chromium';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('emulators only');
const projectId='demo-tripoh-g2-003',group='1'.repeat(48);
const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh-g3011r.rules','utf8')}});
let server,browser;
try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();await db.setDoc(db.doc(f,'system','freshGeneration'),{projectId,databaseId:'(default)',generation:'g3-010-fresh',schema:'tripoh-plan-v2'});await db.setDoc(db.doc(f,'groups',group),{name:'브라우저 SDK 시험 그룹',masterParticipates:true});});
 const cfg=`import {isolatedFreshSdkConfig,createFreshSdkApi} from './src/fresh-sdk-auth.mjs';const c=isolatedFreshSdkConfig();const sdkLoader=async()=>{const [app,auth,db]=await Promise.all(['app','auth','firestore'].map(x=>import('/sdk/firebase-'+x+'.js')));return {app,auth,db}};export default {...c,connectFresh:async()=>{const a=await createFreshSdkApi(c,{sdkLoader,stagedControl:true});window.g3010Fixture=a;return a}};`;
 server=createServer(async(req,res)=>{try{
  const p=new URL(req.url,'http://127.0.0.1').pathname;
  if(p==='/firebase-config.mjs'){res.setHeader('Content-Type','text/javascript');res.end(cfg);return;}
  if(/^\/sdk\/firebase-(app|auth|firestore)\.js$/.test(p)){const s=(await readFile('node_modules/firebase/'+p.split('/').at(-1),'utf8')).replaceAll('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js','/sdk/firebase-app.js');res.setHeader('Content-Type','text/javascript');res.end(s);return;}
  const path=p==='/'?'/index.html':p;if(path.includes('..')||!/^\/(?:[\w.-]+\.(?:mjs|html|webmanifest)|(?:src|icons)\/[\w/.-]+\.(?:mjs|css|webp|jpg|png))$/.test(path))throw Error('not found');
  const mime={'.mjs':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
  res.setHeader('Content-Type',mime[extname(path)]);res.end(await readFile(resolve('.'+path)));
 }catch(e){res.statusCode=404;res.end('not found');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:await binary.executablePath(),args:[...binary.args,'--disable-background-networking','--disable-sync','--no-first-run'],headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await ctx.route('**/*',route=>{const u=new URL(route.request().url());return [origin,'http://127.0.0.1:9099','http://127.0.0.1:8787'].includes(u.origin)?route.continue():route.abort();});
 const page=await ctx.newPage();page.on('pageerror',e=>console.log('PAGE',e.message));page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text());});
 await page.goto(origin);await page.locator('#login').waitFor({timeout:25000});
 // Mock Google credential is issued by Auth Emulator, not local fake session.
 const uid=await page.evaluate(async()=>{const app=await import('/sdk/firebase-app.js'),auth=await import('/sdk/firebase-auth.js');const a=auth.getAuth(app.getApp('tripoh-fresh-g3010'));const c=auth.GoogleAuthProvider.credential(JSON.stringify({sub:'g3010-browser-master',email:'browser-master@example.test',email_verified:true,name:'Fixture'}));return (await auth.signInWithCredential(a,c)).user.uid;});
 // Setup identity may race watch. Bootstrap fixture then sign out/in again.
 await env.withSecurityRulesDisabled(c=>db.setDoc(db.doc(c.firestore(),'system','master'),{uid}));
 await page.evaluate(async()=>{const app=await import('/sdk/firebase-app.js'),auth=await import('/sdk/firebase-auth.js');const a=auth.getAuth(app.getApp('tripoh-fresh-g3010'));await auth.signOut(a);await auth.signInWithCredential(a,auth.GoogleAuthProvider.credential(JSON.stringify({sub:'g3010-browser-master',email:'browser-master@example.test',email_verified:true,name:'Fixture'})));});
 await page.waitForFunction(()=>window.g3010Fixture && !document.getElementById('mainNav').hidden,{timeout:25000});
 const trip=await page.evaluate(()=>window.g3010Fixture.travel.createTrip({groupId:'1'.repeat(48),name:'직접 SDK 브라우저 여행',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-03',people:1,status:'계획중'}));
 assert.equal((await page.evaluate(()=>window.g3010Fixture.travel.listTrips()))[0].id,trip);
 await page.reload();await page.getByRole('button',{name:'직접 SDK 브라우저 여행',exact:true}).first().waitFor({timeout:25000});
 // Actual authenticated SDK fixture: interruption immediately after private manifest.
 await page.evaluate(async(t)=>{const a=window.g3010Fixture.travel;
  await a.planVNext.saveSchedule(t,{expectedRevision:0,opId:'schedule',scheduleId:'n_one',input:{day:1,time:'09:00',place:'브라우저 일정',category:'관광',budgetCategory:'기타',budget:0,memo:''}});
  const h=await a.getTripAccess(t);
  await a.planVNext.provisionFreshRoster({tripId:t,epoch:h.freshEpoch,participants:['master'],treasurerId:'master'});
  await a.planVNext.saveExtras(t,{expectedRevision:1,opId:'config',items:{a_config:{kind:'accountConfig',participants:['master'],treasurerId:'master'}}});
 },trip);
 const token='c'.repeat(48);
 const h=await page.evaluate(t=>window.g3010Fixture.travel.getTripAccess(t),trip);
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();await db.setDoc(db.doc(f,'shareRegistry',token),{tripId:trip,epoch:0,freshEpoch:h.freshEpoch,sourceRevision:2,headerRevision:h.scheduleRevision,scheduleIds:['n_one'],photoIds:[],cursor:0,stageVersion:1});
 await db.setDoc(db.doc(f,'sharedTrips',token),{schema:2,stageVersion:1,active:false,revoked:false,trip:{name:h.name,region:h.region,start:h.start,end:h.end,scope:h.scope},schedules:[],expenses:[],notices:[],stats:{},photoKeys:[],updatedAt:db.serverTimestamp()});});
 page.on('dialog',d=>d.accept());
 await page.getByRole('button',{name:'직접 SDK 브라우저 여행',exact:true}).first().click();
 const status=page.locator('.plan-vnext-workspace [role=status]');
 await page.locator('.plan-vnext-workspace nav button').filter({hasText:'공동정산'}).click();
 await page.getByRole('button',{name:'마감 전 서버 자료 확인'}).click();await status.filter({hasText:'최종 확정은 아직 차단'}).waitFor({timeout:25000});
 await page.locator('.plan-vnext-workspace nav button').filter({hasText:'자료 관리'}).click();
 await page.getByRole('button',{name:'공유 이어서 준비'}).click();await status.filter({hasText:'저장 완료'}).waitFor({timeout:25000});
 assert.ok((await page.getByRole('link',{name:'공유 링크 열기'}).getAttribute('href')).endsWith(token));
 const publicContext=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});await publicContext.route('**/*',route=>{const u=new URL(route.request().url());return [origin,'http://127.0.0.1:9099','http://127.0.0.1:8787'].includes(u.origin)?route.continue():route.abort();});
 const pub=await publicContext.newPage();await pub.goto(origin+'/#fresh-share='+token);try{await pub.getByRole('heading',{name:'직접 SDK 브라우저 여행',exact:true}).waitFor({timeout:20000});}catch(e){console.log('public status',await pub.locator('#status').textContent(),await pub.locator('#publicData').textContent());throw e;}
 await page.getByRole('button',{name:'공유 철회',exact:true}).click();await status.filter({hasText:'저장 완료'}).waitFor({timeout:25000});
 await page.getByRole('button',{name:'철회 공유 복사본 정리'}).click();await status.filter({hasText:'저장 완료'}).waitFor({timeout:25000});
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();assert.equal((await db.getDoc(db.doc(f,'sharedTrips',token,'publicSchedules','n_one'))).exists(),false);assert.equal((await db.getDoc(db.doc(f,'planVNextTrips',trip,'items','n_one'))).exists(),true);});
 await pub.reload();await pub.getByText(/공유 또는 초대 이용 불가/).waitFor({timeout:20000});await publicContext.close();
 await page.evaluate(()=>window.g3010Fixture.logout());await page.locator('#login').waitFor({timeout:15000});assert.ok(await page.locator('#mainNav').isHidden());
 console.log('PASS R03-browser actual normal index, settlement diagnostic, resume same stage, public UI, revoke and cleanup, original preservation, logout');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await env.cleanup();}
