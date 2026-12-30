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
import binary from '@sparticuz/chromium';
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
 browser=await chromium.launch({executablePath:await binary.executablePath(),args:[...binary.args,'--disable-background-networking','--disable-sync','--no-first-run'],headless:true});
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
 const groupId=await page.evaluate(()=>window.g3010Fixture.createGroup('최초 신규 그룹'));
 const trip=await page.evaluate(g=>window.g3010Fixture.travel.createTrip({groupId:g,name:'신규 최초 여행',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-04',people:1,status:'계획중',plan:{schema:1,destinations:[{id:'kr',countryCode:'KR',zone:'Asia/Seoul',city:'서울'}],visits:[{id:'v',destinationId:'kr',order:0,state:'planned',start:'2027-01-01',end:'2027-01-04'}]}}),groupId);
 const share=await page.evaluate(async(t)=>{const s=window.g3010Fixture.travel,a=s.planVNext,h=await s.getTripAccess(t);
  await a.saveSchedule(t,{expectedRevision:0,opId:'first',scheduleId:'n_one',input:{day:1,time:'09:00',place:'신규 일정',category:'관광',budgetCategory:'기타',budget:0,memo:'PRIVATE',visitId:'v',destinationId:'kr'}});
  await a.saveDomains(t,{expectedRevision:1,opId:'stay',records:[{id:'h',segmentId:'v',kind:'stay',archived:false,type:'hotel',name:'브라우저 숙소',checkin:'2027-01-01',checkout:'2027-01-03',checkinTime:'15:00',checkoutTime:'11:00',people:1,rooms:1,amount:100,currency:'KRW',memo:'SECRET HOTEL',room:'SECRET ROOM',stayPlan:{morning:'09:00',evening:'20:00',locked:'0'.repeat(28),completed:'0'.repeat(28)}}]});
  const img={image:'data:image/jpeg;base64,/9j/2Q==',width:1,height:1,caption:'safe picture'};
  const pic=await a.saveTripPhoto(t,img),removed=await a.saveTripPhoto(t,{...img,caption:'removed picture'});
  const token=await a.publishFreshShare({tripId:t,epoch:h.freshEpoch,revision:2,photoIds:[pic,removed],confirmation:'PUBLISH_SELECTED_SHARE'});return {token,pic,removed};
 },trip);
 await page.reload();await page.getByRole('button',{name:'신규 최초 여행',exact:true}).first().waitFor({timeout:25000});
 console.log('Browser first-run rechecked');
 const pc=await browser.newContext({serviceWorkers:'block'});
 await pc.route('**/*',route=>{const u=new URL(route.request().url());return [origin,'http://127.0.0.1:9099','http://127.0.0.1:8787'].includes(u.origin)?route.continue():route.abort();});
 const pub=await pc.newPage();await pub.goto(origin+'/#fresh-share='+share.token);
 await pub.getByRole('heading',{name:'신규 최초 여행',exact:true}).waitFor({timeout:20000});
 for(const label of ['체크인','숙소 출발','숙소 복귀','체크아웃'])await pub.getByText(new RegExp('브라우저 숙소 · '+label)).waitFor({timeout:20000});assert.equal(await pub.getByText(/SECRET/).count(),0);
 await pub.getByRole('button',{name:'공개 사진 보기'}).click();await pub.getByAltText('removed picture').waitFor({timeout:20000});await pub.getByAltText('safe picture').waitFor();
 await page.evaluate(({trip,removed})=>window.g3010Fixture.travel.planVNext.deleteTripPhoto(trip,removed),{trip,removed:share.removed});
 await pub.getByRole('button',{name:'공개 사진 보기'}).click();await pub.getByText('변경·삭제 또는 조회 불가 사진은 표시하지 않습니다.').waitFor({timeout:20000});
 assert.equal(await pub.getByAltText('removed picture').count(),0);assert.equal(await pub.getByAltText('safe picture').count(),1);
 assert.equal(await pub.getByText('PRIVATE',{exact:true}).count(),0);await pc.close();
 console.log('PASS R03 actual normal Chromium linked lodging public rows, private exclusion, photo refresh');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await env.cleanup();}
