// Local only: actual authenticated rules-unit-testing client behind a fixture-specific HTTP bridge.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {connectIsolatedPlan} from '../src/firebase-adapter.mjs';
import {checkedPlan,routeIndex} from '../src/route-plan.mjs';
import {PLAN_SCHEMA} from '../src/plan-vnext-store.mjs';
import {chromium} from 'playwright';
import binary from '@sparticuz/chromium';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787')throw Error('emulator only');
const env=await initializeTestEnvironment({projectId:'demo-tripoh-g2-003',firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.rules','utf8')}});
const trip={name:'fixture',start:'2027-01-01',end:'2027-01-31',scope:'domestic',groupId:'g'.repeat(48),status:'계획중',routeWrite:0};
const route=checkedPlan({schema:1,destinations:[{id:'kr',countryCode:'KR',zone:'Asia/Seoul'}],visits:[{id:'v',destinationId:'kr',order:0,state:'planned',start:trip.start,end:trip.end}]},trip);
let server,browser;
try{
 await env.clearFirestore();await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();await db.setDoc(db.doc(f,'system','master'),{uid:'master'});await db.setDoc(db.doc(f,'groups',trip.groupId),{name:'fixture'});await db.setDoc(db.doc(f,'trips','fixture'),{...trip,route:routeIndex(route,1)});for(const [k,rows] of [['destinations',route.destinations],['visits',route.visits]])for(const {id,order,...data} of rows)await db.setDoc(db.doc(f,'trips','fixture',k,id),data);await db.setDoc(db.doc(f,'planVNextTrips','fixture'),{schema:PLAN_SCHEMA,rev:0,op:'seed',closed:false});});

 const group=trip.groupId,memberId='1'.repeat(48);
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();await db.setDoc(db.doc(f,'members','member@example.test'),{uid:'member',email:'member@example.test',active:true,memberId,groupId:group,name:'fixture member'});});
 const actor=(uid,role)=>connectIsolatedPlan({db,f:env.authenticatedContext(uid,{email:uid+'@example.test',email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore(),session:async()=>({uid,role,email:uid+'@example.test',groupId:group,...(role==='member'?{memberId}:{})}),randomId:()=> 'mock'}).planVNext;
 const api=actor('master','master'),member=actor('member','member');const apis={master:api,member};const methods=['readWorkspace','readDomains','saveFromRoute','saveFromSchedule','saveFromService','saveSchedule','applySchedulePatches','saveExtras','saveMemberExpense','setAssignedCheck','saveOrder','readOrders','readPersonalExtras','savePersonalExtra','exportArchive','readSettlementRoster','previewArchive','queueExpense','syncExpense','reopenExtras'];
 server=createServer(async(req,res)=>{try{
 if(req.url==='/test-rpc'&&req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;if(raw.length>200000)throw Error('request too large');const {actor,method,args}=JSON.parse(raw);if(!Object.hasOwn(apis,actor)||!methods.includes(method)||args[0]!=='fixture')throw Error('fixture only');const value=await apis[actor][method](...args);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value??null));return;}
 const url=new URL(req.url,'http://127.0.0.1');if(!/^\/(src|tests)\/[a-zA-Z0-9_.-]+\.(mjs|html|css)$/.test(url.pathname))throw Error('not found');const path=resolve('.'+url.pathname);res.setHeader('Content-Type',extname(path)==='.html'?'text/html; charset=utf-8':extname(path)==='.css'?'text/css':'text/javascript; charset=utf-8');res.end(await readFile(path));
 }catch(e){res.statusCode=400;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({error:e.message}));}});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});const url='http://127.0.0.1:'+server.address().port+'/tests/plan-vnext-workspace-browser.html';const page=await browser.newPage({viewport:{width:390,height:844}});
 const assert=(await import('node:assert/strict')).default;
 const open=async(p,role)=>{p.on('pageerror',e=>console.log('PAGE ERROR',e.message));await p.goto(url+'?actor='+role);await p.waitForFunction(()=>document.querySelector('#ready')?.textContent!=='RUNNING',{},{timeout:30000});assert.equal(await p.locator('#ready').textContent(),'READY');};
 const button=(p,t)=>p.getByRole('button',{name:t,exact:true});const nav=async(p,t)=>{try{await p.locator('#app>nav').getByRole('button',{name:t,exact:true}).click();await p.waitForFunction(t=>document.querySelector('#app main>h3')?.textContent===t&&!document.querySelector('#app main')?.inert,t,{timeout:30000});}catch(e){console.log('NAV FAILURE',t,await p.locator('#app').innerText());throw e;}};
 const fill=(p,t,v)=>p.getByRole('textbox',{name:t,exact:true}).fill(v);
 const set=async(p,t,v)=>p.locator('[aria-label="'+t+'"]').fill(v);
 const saved=async p=>{await p.waitForFunction(()=>/^(저장 완료|저장 실패)/.test(document.querySelector('#app>p[role=status]')?.textContent??''),{},{timeout:30000});assert.equal(await p.locator('#app>p[role=status]').textContent(),'저장 완료');};
 await open(page,'master');
 await button(page,'일정 추가').click();await fill(page,'장소','시장');await set(page,'시각','09:00');await set(page,'이동시간(분)','20');await set(page,'예산','1000');await button(page,'일정 저장').click();await saved(page);assert.equal((await api.readWorkspace('fixture')).schedules.length,1);
 await button(page,'일정 추가').click();await fill(page,'장소','다음 장소');await set(page,'시각','10:00');await button(page,'일정 저장').click();await saved(page);assert.equal((await api.readWorkspace('fixture')).schedules.length,2);
 // Dirty navigation guard, cancel, movement-only shift.
 await button(page,'일정 추가').click();await fill(page,'장소','미저장');await page.locator('#app>nav').getByRole('button',{name:'경비',exact:true}).click();assert.match(await page.locator('#app>p[role=status]').textContent(),/저장 또는/);await button(page,'입력 취소 / 다시 조회').click();await page.waitForFunction(()=>!document.querySelector('[aria-label="장소"]'));
 await set(page,'시각 조정(분)','15');await page.getByLabel('10:00 다음 장소').check();await button(page,'이동시간 기준 미리보기').click();await button(page,'시각 조정 저장').click();await saved(page);assert.ok((await api.readWorkspace('fixture')).schedules.some(r=>r.time==='10:15'));assert.equal(await page.locator('[aria-label*="체류"]').count(),0);
 console.log('G2-53 browser schedule create, unsaved navigation, movement shift, no dwell field');
 await nav(page,'여행구간·숙박·교통·예약·경유지');await page.locator('.segment-services>summary').click();await button(page,'숙박 추가').click();await fill(page,'숙소 이름','Hotel');await set(page,'체크인 날짜','2027-01-05');await set(page,'체크아웃 날짜','2027-01-08');await button(page,'중간 숙박 일정 연결 (최대 14박)').click();await button(page,'신규 DB 저장').click();await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='신규 DB 저장')?.disabled,{},{timeout:30000});assert.equal((await api.readWorkspace('fixture')).rows.length,6);
 await nav(page,'세부 일정');await page.getByText('Hotel · 체크인',{exact:false}).first().waitFor();assert.equal(await page.locator('[aria-label*="체류"]').count(),0);console.log('G2-54 browser one common domain editor -> six linked stay rows, no duplicate navigation');
 await nav(page,'경비');await fill(page,'경비 이름','커피');await set(page,'금액','1200');await button(page,'저장').click();await saved(page);
 await nav(page,'공동정산');assert.match(await page.locator('#app main').textContent(),/1,200원/);
 await nav(page,'주문');await fill(page,'메뉴명','차');await set(page,'단가','500');await button(page,'저장').click();await saved(page);
 await nav(page,'준비물');await fill(page,'준비물 이름','물');await button(page,'저장').click();await saved(page);
 await nav(page,'기록');await set(page,'기록 내용','공용 fixture');await fill(page,'공용 사진 번호','150');await button(page,'저장').first().click();await saved(page);
 assert.equal((await api.readWorkspace('fixture')).extras.total,1200);console.log('G2-55 browser expense, settlement, menu, checklist, record persist on server');
 const m=await browser.newPage({viewport:{width:390,height:844}});await open(m,'member');assert.equal(await button(m,'일정 추가').count(),0);await nav(m,'경비');await fill(m,'경비 이름','회원 지출');await set(m,'금액','300');await button(m,'저장').click();await saved(m);
 await nav(m,'주문');await set(m,'주문 수량','2');await button(m,'주문 저장').click();await saved(m);
 await nav(m,'기록');assert.equal(await m.getByLabel('기록 내용',{exact:true}).count(),0);await set(m,'개인 기록 내용','private fixture');await button(m,'저장').click();await saved(m);assert.equal((await member.readPersonalExtras('fixture'))[0].text,'private fixture');assert.equal((await api.readPersonalExtras('fixture')).length,0);assert.equal((await api.readWorkspace('fixture')).extras.total,1200);
 await nav(m,'여행구간·숙박·교통·예약·경유지');assert.equal(await button(m,'신규 DB 저장').count(),0);
 const horizontal=await m.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1);assert.equal(horizontal,true);console.log('G2-56 browser member pending expense, own order/personal record, read-only domain and 390px layout');
 }finally{await browser?.close();await new Promise(r=>server?server.close(r):r());await env.cleanup();}
