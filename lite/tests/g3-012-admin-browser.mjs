// Normal index with official browser Firebase bundle, no RPC identity bridge or live network.
import {createServer} from 'node:http';
import {createFreshSafetyOperator} from '../src/fresh-safety-operator-local.mjs';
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
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();await db.setDoc(db.doc(f,'system','freshGeneration'),{projectId,databaseId:'(default)',generation:'g3-010-fresh',schema:'tripoh-plan-v2'});await db.setDoc(db.doc(f,'groups',group),{name:'브라우저 SDK 시험 그룹',masterParticipates:false});});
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
 // Exercise actual normal UI -> credential-free request file -> separately
 // authenticated owner-operated host -> actual normal UI re-read.
 const memberId='3'.repeat(48);
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();await db.setDoc(db.doc(f,'members','fixture-member@example.test'),{email:'fixture-member@example.test',name:'시험 참가자',uid:'fixture-member-uid',groupId:group,memberId,active:true});});
 const authToken=await page.evaluate(async()=>{const app=await import('/sdk/firebase-app.js'),auth=await import('/sdk/firebase-auth.js');return auth.getAuth(app.getApp('tripoh-fresh-g3010')).currentUser.getIdToken();});
 const tool=createFreshSafetyOperator({idToken:async()=>authToken}),partial=createFreshSafetyOperator({idToken:async()=>authToken,deleteOptions:{batchSize:1,maxBatches:1}});
 page.on('dialog',d=>d.type()==='prompt'?d.accept('직접 SDK 브라우저 여행'):d.accept());
 const download=async name=>{const [file]=await Promise.all([page.waitForEvent('download',{timeout:25000}),page.getByRole('button',{name,exact:true}).click()]);const body=await readFile(await file.path(),'utf8');assert.ok(!body.includes(authToken));const v=JSON.parse(body);assert.deepEqual(Object.keys(v).sort(),['command','request']);assert.ok(!JSON.stringify(v).includes('masterUid'));return v;};
 await page.getByRole('button',{name:'직접 SDK 브라우저 여행',exact:true}).first().click();
 const status=page.locator('.plan-vnext-workspace [role=status]');
 const tab=async name=>page.locator('.plan-vnext-workspace nav button').filter({hasText:name}).click();
 const refresh=async()=>page.getByRole('button',{name:'입력 취소 / 다시 조회'}).click();
 await tab('공동정산');await page.getByLabel('시험 참가자',{exact:true}).check();await page.getByLabel('총무',{exact:true}).selectOption('master');
 const roster=await download('참가자 확인 저장');assert.equal(roster.command,'provision-roster');assert.equal(roster.request.treasurerId,'master');assert.deepEqual(roster.request.participants,[memberId]);
 await env.withSecurityRulesDisabled(async c=>assert.equal((await db.getDoc(db.doc(c.firestore(),'planVNextTrips',trip,'finance','roster'))).exists(),false));
 await tool.provisionRoster(roster.request);await refresh();await page.getByRole('button',{name:'검증 참가자로 정산 설정'}).click();await status.filter({hasText:'저장 완료'}).waitFor({timeout:25000});
 const first=await download('관리자 정산 확정 요청');assert.equal(first.command,'close-settlement');await status.filter({hasText:'아직 미확정'}).waitFor();
 await page.evaluate(async(t)=>{const a=window.g3010Fixture.travel.planVNext;await a.saveExtras(t,{expectedRevision:1,opId:'newrecord',items:{r_one:{kind:'record',text:'fixture record',asset:'',expenseId:'',target:'',slot:''}}});},trip);
 await assert.rejects(()=>tool.closeSettlement(first.request));await refresh();const second=await download('관리자 정산 확정 요청');assert.equal(second.request.expectedRevision,2);assert.equal((await tool.closeSettlement(second.request)).closed,true);
 await refresh();await page.getByText('정산 확정',{exact:true}).waitFor({timeout:25000});
 const d=await download('여행 영구삭제 요청');assert.equal(d.command,'delete-trip');assert.equal(d.request.tripName,'직접 SDK 브라우저 여행');assert.equal((await page.evaluate(()=>window.g3010Fixture.travel.listTrips())).length,1);
 const before=await partial.deleteTrip(d.request);assert.equal(before.done,false);await page.getByRole('button',{name:'여행 목록',exact:true}).click();
 const resumed=await download('잠금 삭제 재개 요청');assert.deepEqual(resumed.request,d.request);assert.equal((await tool.deleteTrip(resumed.request)).done,true);
 await page.reload();await page.getByRole('heading',{name:'TripOh 여행 목록'}).waitFor({timeout:25000});assert.equal(await page.getByRole('button',{name:'직접 SDK 브라우저 여행',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'잠금 삭제 재개 요청'}).count(),0);
 await page.evaluate(()=>window.g3010Fixture.logout());await page.locator('#login').waitFor({timeout:15000});assert.ok(await page.locator('#mainNav').isHidden());
 console.log('PASS G3-012 normal Chromium roster/close/delete request download, no credentials, actual operator execution, stale denial, partial delete resume and UI re-read');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await env.cleanup();}
