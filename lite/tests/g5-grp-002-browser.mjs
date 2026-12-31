// Normal index with official browser Firebase bundle, no RPC identity bridge or live network.
import {bootstrapEmptyFreshLocal} from '../src/fresh-bootstrap-local.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {chromium} from 'playwright';
const binary=(await import('@sparticuz/chromium').catch(()=>null))?.default;
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('emulators only');
const projectId='demo-tripoh-g2-003',group='1'.repeat(48);
const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh-g3011r.rules','utf8')}});
let server,browser;
try{
 await env.clearFirestore();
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
 browser=await chromium.launch({...(binary?{executablePath:await binary.executablePath()}:{}),args:[...(binary?.args??[]),'--disable-background-networking','--disable-sync','--no-first-run'],headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await ctx.route('**/*',route=>{const u=new URL(route.request().url());return [origin,'http://127.0.0.1:9099','http://127.0.0.1:8787'].includes(u.origin)?route.continue():route.abort();});
 const page=await ctx.newPage();page.on('pageerror',e=>console.log('PAGE',e.message));page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text());});
 await page.goto(origin);await page.locator('#login').waitFor({timeout:25000});
 // Mock Google credential is issued by Auth Emulator, not local fake session.
 const who=await page.evaluate(async()=>{const app=await import('/sdk/firebase-app.js'),auth=await import('/sdk/firebase-auth.js');const a=auth.getAuth(app.getApp('tripoh-fresh-g3010'));const c=auth.GoogleAuthProvider.credential(JSON.stringify({sub:'g3010-browser-master',email:'browser-master@example.test',email_verified:true,name:'Fixture'}));const {user}=await auth.signInWithCredential(a,c);return {uid:user.uid,token:await user.getIdToken()};});
 // Setup identity may race watch. Bootstrap fixture then sign out/in again.
 await assert.rejects(()=>page.evaluate(()=>window.g3010Fixture.session()));
 assert.equal((await bootstrapEmptyFreshLocal({token:who.token,expectedUid:who.uid,expectedEmail:'browser-master@example.test',confirmation:'INITIALIZE_EMPTY_DEMO_ONLY'})).initialized,true);
 await page.evaluate(async()=>{const app=await import('/sdk/firebase-app.js'),auth=await import('/sdk/firebase-auth.js');const a=auth.getAuth(app.getApp('tripoh-fresh-g3010'));await auth.signOut(a);await auth.signInWithCredential(a,auth.GoogleAuthProvider.credential(JSON.stringify({sub:'g3010-browser-master',email:'browser-master@example.test',email_verified:true,name:'Fixture'})));});
 await page.waitForFunction(()=>window.g3010Fixture && !document.getElementById('mainNav').hidden,{timeout:25000});
 assert.equal((await page.evaluate(()=>window.g3010Fixture.travel.listTrips())).length,0);
 // Mobile viewport: exercise actual form, rename and request download.
 await page.waitForFunction(()=>{const b=[...document.querySelectorAll('#travelRoot button')].find(b=>b.textContent==='여행 등록');return b&&!b.disabled;});
 await page.getByRole('button',{name:'회원',exact:true}).click();
 await page.getByText('그룹 관리',{exact:true}).click();
 await page.locator('#createGroup input').fill('브라우저 그룹');
 await page.getByRole('button',{name:'그룹 추가',exact:true}).click();
 await page.getByText('등록 그룹 1개',{exact:true}).waitFor({timeout:20000});
 await page.getByText('그룹 이름 수정',{exact:true}).click();
 await page.getByRole('textbox',{name:'브라우저 그룹 새 그룹 이름'}).fill('수정 그룹');
 await page.getByRole('button',{name:'이름 저장',exact:true}).click();
 await page.locator('#groupManagementList').getByText('수정 그룹',{exact:true}).waitFor({timeout:20000});
 page.on('dialog',d=>d.accept());
 const groupId=(await page.evaluate(()=>window.g3010Fixture.groups()))[0].id;
 await page.getByRole('button',{name:'영구 삭제',exact:true}).click();
 await page.getByText('그룹 영구 삭제 완료',{exact:true}).waitFor({timeout:20000});
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();assert.equal((await db.getDoc(db.doc(f,'groups',groupId))).exists(),false);assert.equal((await db.getDoc(db.doc(f,'groupGuards',groupId))).exists(),false);assert.equal((await db.getDoc(db.doc(f,'groupRetired',groupId))).exists(),true);});
 await page.getByText('등록 그룹 0개',{exact:true}).waitFor({timeout:20000});
 assert.equal((await page.evaluate(()=>window.g3010Fixture.groups())).length,0);
 // Previously existing group: trusted one-time initialization, then actual phone-only deletion.
 const legacy='7'.repeat(48);
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();await db.setDoc(db.doc(f,'groups',legacy),{name:'기존 그룹'});});
 const {createTrustedHostOperator}=await import('../tools/g4-trusted-host.mjs'),{createLoopbackTrustedTransport}=await import('../src/plan-trusted-transport.mjs'),{verifyLocalMasterIdToken}=await import('../src/plan-fresh-auth-local.mjs');
 const transport=createLoopbackTrustedTransport(),op=createTrustedHostOperator({transport,verify:async()=>({...await verifyLocalMasterIdToken(who.token),target:transport.marker})});
 assert.equal((await op.initializeGroupGuard({groupId:legacy,groupName:'기존 그룹',generation:transport.marker.generation,confirmation:'INITIALIZE_GROUP_GUARD'})).initialized,true);
 await page.locator('#refresh').click();await page.getByText('등록 그룹 1개',{exact:true}).waitFor({timeout:20000});
 const refused=await page.evaluate(async id=>{const app=await import('/sdk/firebase-app.js'),db=await import('/sdk/firebase-firestore.js'),f=db.getFirestore(app.getApp('tripoh-fresh-g3010'));await db.disableNetwork(f);try{await window.g3010Fixture.deleteGroup({groupId:id,groupName:'기존 그룹',confirmation:'DELETE_GROUP',secondConfirmation:'PERMANENT_DELETE'});return false;}catch{return true;}finally{await db.enableNetwork(f);}},legacy);
 assert.equal(refused,true);
 await page.getByRole('button',{name:'영구 삭제',exact:true}).click();await page.getByText('등록 그룹 0개',{exact:true}).waitFor({timeout:20000});
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();assert.equal((await db.getDoc(db.doc(f,'groups',legacy))).exists(),false);});
 await page.getByRole('button',{name:'여행',exact:true}).click();
 assert.equal((await page.evaluate(()=>window.g3010Fixture.travel.listTrips())).length,0);
 console.log('PASS M08 mobile Chromium group create→rename→two confirmations→direct SDK permanent deletion→refresh; migrated group plus offline denial; no owner tool for deletion');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await env.cleanup();}
