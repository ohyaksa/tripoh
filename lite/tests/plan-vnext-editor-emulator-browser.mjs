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
 const f=env.authenticatedContext('master',{email:'master@example.test',email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore();
 const api=connectIsolatedPlan({db,f,session:async()=>({uid:'master',role:'master',email:'master@example.test'}),randomId:()=> 'mock'}).planVNext;
 server=createServer(async(req,res)=>{try{
  if(req.url==='/test-rpc'&&req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;if(raw.length>200000)throw Error('request too large');const {method,args}=JSON.parse(raw);if(!['readDomains','saveFromRoute','saveFromSchedule','saveFromService'].includes(method)||args[0]!=='fixture')throw Error('fixture only');const value=await api[method](...args);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));return;}
  const url=new URL(req.url,'http://127.0.0.1');if(!/^\/(src|tests)\/[a-zA-Z0-9_.-]+\.(mjs|html)$/.test(url.pathname))throw Error('not found');const path=resolve('.'+url.pathname);res.setHeader('Content-Type',extname(path)==='.html'?'text/html; charset=utf-8':'text/javascript; charset=utf-8');res.end(await readFile(path));
 }catch(e){res.statusCode=400;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({error:e.message}));}});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});const page=await browser.newPage();page.on('pageerror',e=>console.log('PAGE ERROR',e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/tests/plan-vnext-editor-browser.html?emulator=1');await page.waitForFunction(()=>document.querySelector('#result')?.textContent!=='RUNNING',{},{timeout:60000});const result=await page.locator('#result').textContent();console.log(result);if(!result.startsWith('PASS'))process.exitCode=1;
 const final=await api.readDomains('fixture',{includePrivate:true});console.log('final revision:',final.revision,'records:',final.privateRecords.length);
 if(final.revision!==4||final.privateRecords.length!==3)process.exitCode=1;
}finally{await browser?.close();await new Promise(r=>server?server.close(r):r());await env.cleanup();}
