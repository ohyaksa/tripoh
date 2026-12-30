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

test('G2-65 trusted explicit travel roster cannot be inferred or forged; live membership rechecked before proof',async()=>{
 const t='r09-roster';await seed(t);const a=client(),m=client('member','member'),q={tripId:t,masterUid:'master',participants:['master',member],treasurerId:'master'};
 await assert.rejects(()=>provisionLocalRoster(q)); // group master participation not yet enabled.
 await env.withSecurityRulesDisabled(async c=>db.updateDoc(db.doc(c.firestore(),'groups',group),{masterParticipates:true}));
 await assert.rejects(()=>provisionLocalRoster({...q,masterUid:'member'}));await assert.rejects(()=>provisionLocalRoster({...q,participants:['master','2'.repeat(48)]}));await assert.rejects(()=>provisionLocalRoster({...q,participants:[member,member]}));
 const roster=await provisionLocalRoster(q);assert.equal(roster.authorityVersion,1);assert.deepEqual((await a.api.readSettlementRoster(t)).participants,q.participants);
 await assert.rejects(()=>provisionLocalRoster(q));await assertFails(db.setDoc(p(a.f,t,'finance','roster'),{...roster,revision:2}));await assertFails(db.setDoc(p(m.f,t,'finance','roster'),roster));
 await save(a.api,t,{a_config:cfg},0);await verifyLocalClosure(t,'verified');await env.withSecurityRulesDisabled(async c=>db.updateDoc(db.doc(c.firestore(),'members','member@example.test'),{active:false}));await assert.rejects(()=>verifyLocalClosure(t,'revoked'));await env.withSecurityRulesDisabled(async c=>db.updateDoc(db.doc(c.firestore(),'members','member@example.test'),{active:true}));
});
const rootFor=()=>tripData({...trip,region:'',area:'',country:'US'});
const legacyCfg={schema:1,policy:{shared:true,fund:false,personalFund:false},participantIds:['master',member],labels:{master:'Master',[member]:'Member'},treasurerId:'master',locked:true};
const withoutId=({id,...r})=>r;
async function archiveFor(schema){
 const t='old-schema-'+schema,root=rootFor(),records=[{path:['trips',t],data:root}],add=(c,id,data)=>records.push({path:['trips',t,c,id],data});
 const archive={format:'tripoh-travel-archive',schema,tripId:t,records};
 if(schema===3||schema===4){add('accounting','settings',legacyCfg);if(schema===4){const empty={legacyExpenses:[],classifications:[],expenses:[],transfers:[],expenseVoids:[],transferVoids:[]},snap=await finalizationSnapshot(legacyCfg,empty),closure={state:'closed',token:'final',recordedBy:'master',startedAt:{seconds:100,nanoseconds:1000},closedAt:{seconds:101,nanoseconds:2000},snapshot:snap};add('accounting','closure',closure);add('accountingClosureHistory','old',{closure:{...closure,token:'old',startedAt:{seconds:80,nanoseconds:0},closedAt:{seconds:81,nanoseconds:0}},reason:'fixture reopen',reopenedBy:'master',reopenedAt:{seconds:90,nanoseconds:0}});}return archive;}
 archive.baseSchema=2;root.scheduleRevision=1;
 if(schema===5){const plan={kind:'itinerary-change-preview',before:{day:1,revision:0,rows:[]},after:{day:1,revision:1,rows:[]},patches:[{id:'n',fields:{time:'09:00'}}]};add('itineraryChanges','change',{kind:'apply',day:1,fromRevision:0,toRevision:1,requestJson:JSON.stringify({kind:'apply',day:1,draft:plan}),planJson:JSON.stringify(plan),originalId:''});return archive;}
 root.route=routeIndex(route,1);root.routeWrite=1;for(const d of route.destinations)add('destinations',d.id,withoutId(d));for(const {id,order,...v} of route.visits)add('visits',id,v);
 const rs=schema===11?10:schema;
 if(rs>=7){const services=normalizeServices([{id:'hotel',segmentId:'v',kind:'stay',archived:false,type:'hotel',name:'Fixture Hotel',checkin:'2027-01-02',checkout:'2027-01-03',people:2,rooms:1,amount:100,currency:'USD'}],route,root,currencies);root.route.services=['hotel'];for(const r of services)add('segmentServices',r.id,serviceDocument(r));if(rs>=8){const rows=serviceSummaries(services);root.route.serviceSummaries=rows.map(x=>x.id);for(const r of rows)add('segmentServiceSummaries',r.id,withoutId(r));}if(rs>=9){const rows=bookingSummaries(services);root.route.bookingSummaries=rows.map(x=>x.id);for(const r of rows)add('segmentBookingSummaries',r.id,withoutId(r));}if(rs>=10){add('expenses','expense1',expenseData({stage:'여행중',cat:'숙박비',place:'Fixture Hotel',amount:5000},'master'));add('segmentExpenseLinks','expense1',{segmentId:'v',serviceId:'hotel'});archive.linkCount=1;}}
 if(schema===11){archive.routeSchema=10;const w={...newWaypoint('wp','v'),name:'Fixture Stop',date:'2027-01-02',time:'09:00',durationMinutes:15,memo:'historical private note'};const docs=waypointDocuments(w);root.route.waypoints=['wp'];add('segmentWaypoints','wp',docs.publicData);add('segmentWaypointNotes','wp',docs.note);}
 archive.recordCount=records.length;return archive;
}
for(let schema=3;schema<=11;schema++)test('G2-66 legacy schema '+schema+' strict fixture to actual new locked trip, exact source fields',async()=>{
 const a=createLocalRestoreAuthority(),target=a.reserveTarget(),archive=await archiveFor(schema),args={archive,targetTripId:target,groupId:group,memberIds:[member],masterUid:'master',confirmation:'RESTORE_LEGACY_LOCKED'},expected=planFullRestore(archive,{targetTripId:target,groupId:group,memberIds:[member]});
 const result=await a.restoreLegacy(args);assert.equal(result.records,expected.records);assert.equal(result.locked,true);
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore(),r=await db.getDoc(db.doc(f,'trips',target));assert.equal(r.data().status,'여행완료');assert.equal((await db.getDoc(p(f,target))).exists(),false);for(const w of expected.writes){const d=(await db.getDoc(db.doc(f,...w.path))).data();assert.ok(d);const normalized=JSON.parse(JSON.stringify(d,(k,v)=>v&&typeof v==='object'&&v.type==='firestore/timestamp/1.0'?{seconds:v.seconds,nanoseconds:v.nanoseconds}:v));assert.deepEqual(normalized,JSON.parse(JSON.stringify(w.data)),w.path.join('/'));}if(schema===4){const closure=(await db.getDoc(db.doc(f,'trips',target,'accounting','closure'))).data();assert.equal(closure.closedAt.seconds,101);assert.equal(closure.closedAt.nanoseconds,2000);const hist=(await db.getDoc(db.doc(f,'trips',target,'accountingClosureHistory','old'))).data();assert.equal(hist.closure.startedAt.toMillis(),80000);}});
 await assert.rejects(()=>a.restoreLegacy(args));
});
test('G2-67 signed master own private restoration, foreign material stays source-only',async()=>{
 const t='r09-owner';await seed(t);const a=client(),m=client('member','member');await a.api.savePersonalExtra(t,'own',{kind:'record',text:'master own',asset:''},0);await m.api.savePersonalExtra(t,'own',{kind:'record',text:'member own',asset:''},0);
 const auth=createLocalRestoreAuthority(),target=auth.reserveTarget(),envelope=await auth.exportSnapshot({sourceTripId:t,masterUid:'master',pass});await auth.restoreSnapshot({sourceTripId:t,targetTripId:target,masterUid:'master',pass,envelope,confirmation:'RESTORE_NEW_LOCKED_TRIP'});
 assert.equal((await a.api.readPersonalExtras(target))[0].text,'master own');assert.equal((await m.api.readPersonalExtras(target)).length,0);assert.equal((await m.api.readPersonalExtras(t))[0].text,'member own');await assertFails(db.getDocFromServer(p(m.f,target,'personal','master','items','own')));await assert.rejects(()=>a.api.savePersonalExtra(target,'own',{kind:'record',text:'overwrite',asset:''},1));
});
test('G2-68 read-only exhaustive scoped metadata includes missing-parent descendants, linked guests, never global assets',async()=>{
 const t='r09-inventory',otherTrip='r09-other';await seed(t);await seed(otherTrip);const token='a'.repeat(48);
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();for(const [parts,data] of [
 [['planVNextTrips',t,'personal','unwritten-parent','items','leaf'],{private:'fixture'}],
 [['planVNextTrips',t,'unexpected','orphan','nested','leaf'],{fixture:true}],
 [['trips',t,'schedules','missing','photos','1'],{image:'fixture'}],
 [['guestInvites',token],{tripId:t,participantId:'b'.repeat(48)}],
 [['guestInvites',token,'menuOrders','missing','items','one'],{qty:2}],
 [['planVNextTrips',otherTrip,'items','unrelated'],{kind:'check'}],
 [['publicPhotos','150'],{fixture:true}]
 ])await db.setDoc(db.doc(f,...parts),data);});
 const inv=await readLocalTripInventory(t,'master');const paths=inv.linked.map(x=>x.path);for(const path of ['planVNextTrips/'+t+'/personal/unwritten-parent/items/leaf','planVNextTrips/'+t+'/unexpected/orphan/nested/leaf','trips/'+t+'/schedules/missing/photos/1','guestInvites/'+token+'/menuOrders/missing/items/one'])assert.ok(paths.includes(path),path);assert.ok(!paths.some(p=>p.includes(otherTrip)||p.startsWith('publicPhotos/')));assert.ok(inv.missingParents>0);await assert.rejects(()=>readLocalTripInventory(t,'member'));assert.equal(inv.readOnly,true);
 await env.withSecurityRulesDisabled(async c=>assert.equal((await db.getDoc(db.doc(c.firestore(),'publicPhotos','150'))).exists(),true));
});
test('G2-69 local snapshot detects orphan/unknown actual documents and preserves scoped legacy guest order without bearer',async()=>{
 const t='r09-coverage';await seed(t);const auth=createLocalRestoreAuthority(),token='c'.repeat(48),participant='d'.repeat(48),target=auth.reserveTarget();
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();for(const [path,data] of [
 [['trips',t,'menus','food'],{open:true}],[['trips',t,'menus','food','items','coffee'],{name:'coffee',price:100,enabled:true}],
 [['guestInvites',token],{tripId:t,participantId:participant,name:'Guest',active:true,acceptedAt:db.Timestamp.fromMillis(1000)}],
 [['guestInvites',token,'menuOrders','food','items','coffee'],{qty:2}],
 [['planVNextTrips',t,'unknown','orphan','nested','leaf'],{unknown:true}]
 ])await db.setDoc(db.doc(f,...path),data);});
 await assert.rejects(()=>auth.exportSnapshot({sourceTripId:t,masterUid:'master',pass}),/인벤토리 미분류/);
 // Remove only this synthetic fixture document, never a source user document.
 await env.withSecurityRulesDisabled(async c=>db.deleteDoc(db.doc(c.firestore(),'planVNextTrips',t,'unknown','orphan','nested','leaf')));
 const envelope=await auth.exportSnapshot({sourceTripId:t,masterUid:'master',pass});await auth.restoreSnapshot({sourceTripId:t,targetTripId:target,masterUid:'master',pass,envelope,confirmation:'RESTORE_NEW_LOCKED_TRIP'});
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();const guest=(await db.getDoc(db.doc(f,'trips',target,'guestHistory',participant))).data();assert.equal(guest.name,'Guest');assert.equal(guest.acceptedAt.toMillis(),1000);const order=(await db.getDoc(db.doc(f,'trips',target,'menus','food','items','coffee','guestOrders',participant))).data();assert.deepEqual(order,{name:'Guest',qty:2});assert.ok(!JSON.stringify(guest).includes(token));assert.equal((await db.getDoc(db.doc(f,'guestInvites',token,'menuOrders','food','items','coffee'))).data().qty,2);});
});
