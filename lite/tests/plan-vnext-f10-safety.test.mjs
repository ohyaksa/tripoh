import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {connectIsolatedPlan} from '../src/firebase-adapter.mjs';
import {buildClosureProof} from '../src/plan-vnext-closure.mjs';
import {verifyLocalClosure} from '../src/plan-vnext-closure-local.mjs';
import {PLAN_SCHEMA} from '../src/plan-vnext-store.mjs';
import {checkedPlan,routeIndex} from '../src/route-plan.mjs';
import {domainItems} from '../src/plan-vnext-domains.mjs';
const projectId='demo-tripoh-g2-003';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787')throw Error('emulator only');
let env;const group='g'.repeat(48),other='h'.repeat(48);
const client=(uid='master',role='master')=>{const email=uid+'@example.test',f=env.authenticatedContext(uid,{email,email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore();return {f,api:connectIsolatedPlan({db,f,session:async()=>({uid,role,email,groupId:uid==='out'?other:group,memberId:uid==='member'?'1'.repeat(48):'2'.repeat(48)}),randomId:()=> 'mock'}).planVNext}};
const p=(f,t,...x)=>db.doc(f,'planVNextTrips',t,...x);
const trip={name:'가상',start:'2027-01-01',end:'2027-12-31',scope:'overseas',groupId:group,status:'계획중',routeWrite:0,people:2};
const route=checkedPlan({schema:1,destinations:[{id:'kr',countryCode:'KR',zone:'Asia/Seoul'},{id:'us',countryCode:'US',zone:'America/New_York'}],visits:[{id:'v',destinationId:'us',order:0,state:'planned',start:'2027-01-01',end:'2027-12-31'}]},trip);
before(async()=>{env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.rules','utf8')}});await env.clearFirestore();await env.withSecurityRulesDisabled(async c=>{let f=c.firestore();await Promise.all([db.setDoc(db.doc(f,'system','master'),{uid:'master'}),db.setDoc(db.doc(f,'groups',group),{name:'fixture'}),db.setDoc(db.doc(f,'groups',other),{name:'other'}),...['member','out'].map((u,i)=>db.setDoc(db.doc(f,'members',u+'@example.test'),{email:u+'@example.test',uid:u,active:true,groupId:i?other:group,memberId:String(i+1).repeat(48),name:u}))])})});
after(async()=>env?.cleanup());
async function seed(t){await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();await db.setDoc(db.doc(f,'trips',t),{...trip,route:routeIndex(route,1)});for(const [k,rows] of [['destinations',route.destinations],['visits',route.visits]])for(const {id,order,...data} of rows)await db.setDoc(db.doc(f,'trips',t,k,id),data);await db.setDoc(p(f,t),{schema:PLAN_SCHEMA,rev:0,op:'seed',closed:false})})}
async function snapshot(t){let result;await env.withSecurityRulesDisabled(async c=>{const f=c.firestore(),list=async k=>Object.fromEntries((await db.getDocs(db.collection(f,'planVNextTrips',t,k))).docs.map(d=>[d.id,d.data()]));result={root:(await db.getDoc(p(f,t))).data(),legacy:(await db.getDoc(db.doc(f,'trips',t))).data(),ops:await list('ops'),items:await list('items')}});return result}
async function noChange(t,fn){const before=await snapshot(t);await assert.rejects(fn);assert.deepEqual(await snapshot(t),before)}
const cost={kind:'cost',amount:1200,fx:null,payerId:'master',date:'2027-01-12',title:'fixture purchase',approval:'confirmed',voided:false,reason:''};
const cfg={kind:'accountConfig',participants:['master','1'.repeat(48)],treasurerId:'master'};
const label={kind:'classification',expenseId:'x_one',category:'advance',beneficiaryId:''};
const check={kind:'check',title:'water',done:false,expenseId:''};
const menu={kind:'menuItem',target:'n_food',slot:'time',name:'coffee',price:200,enabled:true,expenseId:''};
const record={kind:'record',text:'trip record',asset:'150',expenseId:'',target:'',slot:''};
const save=(api,t,items,expectedRevision,opId='op'+(expectedRevision+1))=>api.saveExtras(t,{items,expectedRevision,opId});
const schedule=(api,t)=>api.saveSchedule(t,{expectedRevision:0,opId:'sched',scheduleId:'n_food',input:{day:12,time:'10:00',place:'fixture',category:'식사',budgetCategory:'식당',budget:1000,destinationId:'us',visitId:'v'}});
const member='1'.repeat(48);
const rosterFor=t=>({tripId:t,groupId:group,participants:cfg.participants,treasurerId:'master',revision:1});
const installRoster=async t=>env.withSecurityRulesDisabled(async c=>db.setDoc(p(c.firestore(),t,'finance','roster'),rosterFor(t)));
const pass='fixture-password-123456';
import {createLocalRestoreAuthority} from '../src/plan-vnext-restore-local.mjs';
import {tripData,scheduleData} from '../src/travel-store.mjs';
import {guideTopics} from '../src/guide-notes.mjs';
import {provisionLocalRoster} from '../src/plan-vnext-closure-local.mjs';
import {readLocalTripInventory} from '../src/plan-vnext-inventory-local.mjs';
import {finalizationSnapshot} from '../src/group-finalization.mjs';
import {normalizeServices,serviceDocument} from '../src/segment-service-records.mjs';
import {serviceSummaries} from '../src/segment-service-summary.mjs';
import {bookingSummaries} from '../src/segment-booking-summary.mjs';
import {newWaypoint,waypointDocuments} from '../src/segment-waypoints.mjs';
import {currencies} from '../src/route-plan.mjs';
import {expenseData} from '../src/travel-store.mjs';
import {planFullRestore} from '../src/restore-store.mjs';


import {closeLocalSettlement} from '../src/plan-vnext-closure-local.mjs';
test('G2-70 isolated entry exposes only canonical trips and no legacy mutations',async()=>{
 const t='f10-entry',legacy='f10-legacy';await seed(t);
 await env.withSecurityRulesDisabled(async c=>db.setDoc(db.doc(c.firestore(),'trips',legacy),trip));
 const {f}=client(),store=connectIsolatedPlan({db,f,session:async()=>({uid:'master',role:'master'}),randomId:()=> 'mock'});
 assert.deepEqual(Object.keys(store).sort(),['listTrips','planVNext']);assert.ok((await store.listTrips()).some(x=>x.id===t));assert.ok(!(await store.listTrips()).some(x=>x.id===legacy));
});
test('G2-71 trusted roster close is atomic; old proof cannot authorize browser close after revocation',async()=>{
 const t='f10-close';await seed(t);const a=client(),m=client('member','member');
 await env.withSecurityRulesDisabled(async c=>db.updateDoc(db.doc(c.firestore(),'groups',group),{masterParticipates:true}));
 await provisionLocalRoster({tripId:t,masterUid:'master',participants:['master',member],treasurerId:'master'});await save(a.api,t,{a_config:cfg},0);
 const proof=await verifyLocalClosure(t,'priorproof');
 await env.withSecurityRulesDisabled(async c=>db.updateDoc(db.doc(c.firestore(),'members','member@example.test'),{active:false}));
 await noChange(t,()=>a.api.closeExtras(t,{expectedRevision:1,opId:'priorproof'}));
 await noChange(t,()=>closeLocalSettlement({tripId:t,masterUid:'master',opId:'atomic',expectedRevision:1}));
 await env.withSecurityRulesDisabled(async c=>db.updateDoc(db.doc(c.firestore(),'members','member@example.test'),{active:true}));
 await noChange(t,()=>closeLocalSettlement({tripId:t,masterUid:'member',opId:'atomic',expectedRevision:1}));
 await noChange(t,()=>closeLocalSettlement({tripId:t,masterUid:'master',opId:'atomic',expectedRevision:0}));
 const r=await closeLocalSettlement({tripId:t,masterUid:'master',opId:'atomic',expectedRevision:1});assert.equal(r.revision,2);
 const after=await snapshot(t);assert.equal(after.root.rev,2);assert.equal(after.items.a_close.closed,true);assert.equal(after.ops.atomic.items.a_close.proofId,'atomic');assert.deepEqual(after.items.a_close.snapshot,proof.snapshot);
 await noChange(t,()=>closeLocalSettlement({tripId:t,masterUid:'master',opId:'atomic',expectedRevision:1}));await noChange(t,()=>save(a.api,t,{x_one:cost},2));await assertFails(db.setDoc(p(m.f,t,'closureProofs','forged'),proof));
 await a.api.reopenExtras(t,{expectedRevision:2,opId:'reopen',reason:'fixture correction'});assert.equal((await a.api.readExtras(t)).closure.closed,false);
});
test('G2-72 own personal item copy exact source and no common receipt/overwrite/cross-owner',async()=>{
 const s='f10-own-source',t='f10-own-target',out='f10-other';await seed(s);await seed(t);await seed(out);
 await env.withSecurityRulesDisabled(async c=>db.updateDoc(db.doc(c.firestore(),'trips',out),{groupId:other}));
 const m=client('member','member'),a=client();await m.api.savePersonalExtra(s,'memo',{kind:'record',text:'own only',asset:''},0);
 const req={sourceTripId:s,targetTripId:t,itemId:'memo',expectedRevision:1,confirmation:'COPY_OWN_PERSONAL_ITEM'};
 await assert.rejects(()=>a.api.copyOwnPersonalExtra(req));await assert.rejects(()=>m.api.copyOwnPersonalExtra({...req,expectedRevision:2}));await assert.rejects(()=>m.api.copyOwnPersonalExtra({...req,targetTripId:out}));
 assert.equal((await m.api.copyOwnPersonalExtra(req)).copied,true);await assert.rejects(()=>m.api.copyOwnPersonalExtra(req));
 assert.deepEqual(await m.api.readPersonalExtras(s),await m.api.readPersonalExtras(t));assert.equal((await a.api.readPersonalExtras(t)).length,0);assert.deepEqual((await snapshot(t)).ops,{});
});
test('G2-73 legacy-only deletion interlock denies canonical trip job while unchanged legacy path remains',async()=>{
 const t='f10-delete',l='f10-delete-legacy';await seed(t);const a=client();
 await env.withSecurityRulesDisabled(async c=>db.setDoc(db.doc(c.firestore(),'trips',l),trip));
 const job=k=>db.setDoc(db.doc(a.f,'tripDeletionJobs',k),{ownerUid:'master',state:'active'});
 await assertFails(job(t));await job(l);assert.equal((await snapshot(t)).root.rev,0);
});

import {inspectLocalMigration} from '../src/plan-vnext-closure-local.mjs';
test('G2-74 legacy expense preflight counts actual original IDs, flags candidates without copying amounts or inferring duplicates',async()=>{
 const t='f10-map';await seed(t);const a=client();
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();for(const k of ['one','two'])await db.setDoc(db.doc(f,'trips',t,'expenses',k),expenseData({stage:'여행중',cat:'식비',place:'same amount',amount:300},'master'));await db.setDoc(db.doc(f,'trips',t,'accounting','settings'),{fixture:true});});
 await save(a.api,t,{x_one:cost},0);const before=await snapshot(t);const result=await inspectLocalMigration({tripId:t,masterUid:'master'});assert.equal(result.writeCount,0);assert.equal(result.readyForActivation,false);assert.equal(result.sourceCount,2);assert.equal(result.ledger.settings,1);assert.deepEqual(result.entries.find(x=>x.sourceId==='one').candidateIds,['x_one']);assert.deepEqual(result.entries.find(x=>x.sourceId==='two').candidateIds,[]);assert.ok(result.entries.every(x=>x.requiresExplicitMapping&&!Object.hasOwn(x,'amount')));assert.deepEqual(await snapshot(t),before);await assert.rejects(()=>inspectLocalMigration({tripId:t,masterUid:'member'}));
});
