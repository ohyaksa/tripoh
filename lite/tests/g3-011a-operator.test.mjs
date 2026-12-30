import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import * as auth from 'firebase/auth';
import * as app from 'firebase/app';
import {connectFreshIsolatedPlan} from '../src/plan-fresh-entry.mjs';
import {createFreshSdkControl} from '../src/fresh-sdk-control.mjs';
import {createFreshLinks} from '../src/plan-fresh-links.mjs';
import {createFreshSafetyOperator} from '../src/fresh-safety-operator-local.mjs';
const projectId='demo-tripoh-g2-003',group='1'.repeat(48),memberId='3'.repeat(48),marker={projectId,databaseId:'(default)',generation:'g3-010-fresh',schema:'tripoh-plan-v2'};
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('loopback emulators only');
let env,master,member,anon,masterToken,memberToken,uid,bUid,dir;
const apps=[];
const ref=(f,...p)=>db.doc(f,...p),admin=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
const trip={groupId:group,name:'fixture',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-12',people:2,status:'계획중'};
const sched={day:3,time:'09:00',place:'일정',category:'관광',budgetCategory:'기타',budget:0,memo:'SECRET'};
const img={image:'data:image/jpeg;base64,/9j/2Q==',width:1,height:1,caption:'selected'};
const sign=async(name)=>{const a=app.initializeApp({projectId,apiKey:'fake-api-key'},'g3011-'+name);apps.push(a);const au=auth.getAuth(a);auth.connectAuthEmulator(au,'http://127.0.0.1:9099',{disableWarnings:true});const {user}=await auth.signInWithCredential(au,auth.GoogleAuthProvider.credential(JSON.stringify({sub:'g3011-'+name,email:name+'@example.test',email_verified:true,name})));const f=db.getFirestore(a);db.connectFirestoreEmulator(f,'127.0.0.1',8787);return {f,user,token:await user.getIdToken()};};
let serial=0;
function store(f,role='master'){const session=async()=>({uid:role==='master'?uid:bUid,role,email:role+'@example.test',memberId,groupId:group});const control=createFreshSdkControl({db,f,session});return connectFreshIsolatedPlan({db,f,session,randomId:()=> 'g3011_'+(++serial),control});}
const create=async(overrides={})=>{const s=store(master.f);const t=await s.createTrip({...trip,...overrides});return {s,t,a:s.planVNext,e:(await s.getTripAccess(t)).freshEpoch};};
const read=(f,...p)=>db.getDocFromServer(ref(f,...p));
before(async()=>{env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh-g3011r.rules','utf8')}});await env.clearFirestore();
 master=await sign('master');member=await sign('member');uid=master.user.uid;bUid=member.user.uid;masterToken=master.token;memberToken=member.token;
 await admin(async f=>{await db.setDoc(ref(f,'system','master'),{uid});await db.setDoc(ref(f,'system','freshGeneration'),marker);await db.setDoc(ref(f,'groups',group),{name:'group',masterParticipates:true});await db.setDoc(ref(f,'members','member@example.test'),{email:'member@example.test',name:'member',uid:bUid,groupId:group,memberId,active:true});});
 const f=env.unauthenticatedContext().firestore();anon={f,links:createFreshLinks({db,f,session:async()=>({role:'guest'})})};dir=mkdtempSync(join(tmpdir(),'g3011-fixture-'));});
after(async()=>{for(const a of apps)await app.deleteApp(a);await env?.cleanup();if(dir)rmSync(dir,{recursive:true,force:true});});


const operator=(token=masterToken,deleteOptions={})=>createFreshSafetyOperator({idToken:async()=>token,deleteOptions});
test('A1 trusted operator full roster above old four-person limit, nonparticipant treasurer, actual ledger, stale and tampering denial',async()=>{
 const {t,a,e}=await create({people:5}),ids=[memberId,...['4','5','6','7'].map(x=>x.repeat(48))],op=operator();
 await admin(async f=>{for(let i=1;i<ids.length;i++)await db.setDoc(ref(f,'members','fixture'+i+'@example.test'),{email:'fixture'+i+'@example.test',name:'fixture '+i,uid:'fixture-uid-'+i,groupId:group,memberId:ids[i],active:true});});
 const q={tripId:t,epoch:e,participants:ids,treasurerId:'master',confirmation:'PROVISION_VERIFIED_ROSTER'};
 assert.deepEqual(Object.keys(op).sort(),['closeSettlement','deleteTrip','listDeletionJobs','provisionRoster']);
 await assert.rejects(()=>operator(memberToken).provisionRoster(q));await assert.rejects(()=>op.provisionRoster({...q,epoch:'0'.repeat(36)}));
 await admin(f=>db.updateDoc(ref(f,'system','freshGeneration'),{generation:'wrong'}));await assert.rejects(()=>op.provisionRoster(q),/世代|세대/);await admin(f=>db.setDoc(ref(f,'system','freshGeneration'),marker));
 await op.provisionRoster(q);const r=await a.readSettlementRoster(t);assert.equal(r.participants.length,5);assert.equal(r.treasurerId,'master');await assert.rejects(()=>op.provisionRoster(q));
 await assertFails(read(member.f,'planVNextTrips',t,'finance','rosterMembers'));
 await a.saveExtras(t,{expectedRevision:0,opId:'cfg',items:{a_config:{kind:'accountConfig',participants:ids,treasurerId:'master'}}});
 assert.equal((await a.inspectFreshSettlement({tripId:t,epoch:e,expectedRevision:1})).participants,5);
 await a.saveExtras(t,{expectedRevision:1,opId:'cost',items:{x_one:{kind:'cost',amount:1000,fx:null,payerId:'master',date:'2027-01-03',title:'fixture',approval:'confirmed',voided:false,reason:''}}});
 await a.saveExtras(t,{expectedRevision:2,opId:'class',items:{c_x_one:{kind:'classification',expenseId:'x_one',category:'advance',beneficiaryId:''}}});
 const close={tripId:t,epoch:e,opId:'close',expectedRevision:3,confirmation:'CONFIRM_GROUP_SETTLEMENT',offlineConfirmed:true};
 await assert.rejects(()=>op.closeSettlement(close),/미확인 지출|주고받을 돈/);
 let rev=3;for(let i=0;i<ids.length;i++)await a.saveExtras(t,{expectedRevision:rev++,opId:'pay'+i,items:{['t_'+i]:{kind:'transfer',transferKind:'direct',amount:200,memberId:ids[i],recipientId:'master',voided:false,reason:''}}});
 const req={...close,expectedRevision:rev};
 await assert.rejects(()=>op.closeSettlement({...req,offlineConfirmed:false}));await assert.rejects(()=>operator(memberToken).closeSettlement(req));await assert.rejects(()=>op.closeSettlement({...req,expectedRevision:rev-1}));
 await admin(f=>db.updateDoc(ref(f,'members','fixture1@example.test'),{active:false}));await assert.rejects(()=>op.closeSettlement(req));await admin(f=>db.updateDoc(ref(f,'members','fixture1@example.test'),{active:true}));
 // A missing or forged canonical receipt must not produce a close proof.
 await admin(f=>db.updateDoc(ref(f,'planVNextTrips',t,'items','x_one'),{amount:999}));await assert.rejects(()=>op.closeSettlement(req),/원본과 작업 이력/);await admin(f=>db.updateDoc(ref(f,'planVNextTrips',t,'items','x_one'),{amount:1000}));
 await assertFails(db.setDoc(ref(master.f,'planVNextTrips',t,'closureProofs','fake'),{ready:true}));
 const out=await op.closeSettlement(req);assert.equal(out.closed,true);assert.equal(out.revision,rev+1);
 const x=await a.readExtras(t);assert.equal(x.closure.closed,true);assert.equal(x.total,1000);assert.equal(x.settlement.fundBalance,0);assert.ok(x.settlement.balances.every(v=>v.net===0));
 await assert.rejects(()=>a.saveExtras(t,{expectedRevision:rev+1,opId:'blocked',items:{x_two:{kind:'cost',amount:1,fx:null,payerId:'master',date:'2027-01-03',title:'blocked',approval:'confirmed',voided:false,reason:''}}}));
 await a.reopenExtras(t,{expectedRevision:rev+1,opId:'reopen',reason:'fixture correction'});assert.equal((await a.readExtras(t)).closure.closed,false);
 assert.equal((await read(master.f,'planVNextTrips',t,'closureProofs','close')).data().snapshot.common,1000);
 const again=await op.closeSettlement({...req,opId:'again',expectedRevision:rev+2});assert.equal(again.closed,true);
});
test('A2 previous bounded SDK roster can close using authenticated operator without re-provision',async()=>{
 const {t,a,e}=await create();await a.provisionFreshRoster({tripId:t,epoch:e,participants:['master',memberId],treasurerId:'master'});
 await a.saveExtras(t,{expectedRevision:0,opId:'cfg',items:{a_config:{kind:'accountConfig',participants:['master',memberId],treasurerId:'master'}}});
 const req={tripId:t,epoch:e,opId:'close',expectedRevision:1,confirmation:'CONFIRM_GROUP_SETTLEMENT',offlineConfirmed:true};
 assert.equal((await operator().closeSettlement(req)).closed,true);
});
test('A3 authenticated two-confirmation deletion interrupted and resumed, freezes actual SDK writes, preserves other trip/group/photos',async()=>{
 const {t,a,e}=await create(),keep=await create({name:'keep'}),op=operator(masterToken,{batchSize:2,maxBatches:1});
 await a.saveSchedule(t,{expectedRevision:0,opId:'schedule',scheduleId:'n_one',input:sched});
 await a.saveExtras(t,{expectedRevision:1,opId:'menu',items:{m_one:{kind:'menuItem',target:'n_one',slot:'time',name:'menu',price:400,enabled:true,expenseId:''}}});
 const pic=await a.saveTripPhoto(t,img);await a.savePersonalExtra(t,'mine',{kind:'record',text:'master fixture',asset:''},0);await store(member.f,'member').planVNext.savePersonalExtra(t,'mine',{kind:'record',text:'member fixture',asset:''},0);
 const k=await a.publishFreshShare({tripId:t,epoch:e,revision:2,photoIds:[pic],confirmation:'PUBLISH_SELECTED_SHARE'}),inv=await a.createGuestInvite(t,k,'guest');await a.publishGuestMenu(t,inv,'m_one');await anon.links.acceptGuestInvite(inv);await anon.links.saveGuestOrder(t,inv,'m_one',2);
 await admin(async f=>{await db.setDoc(ref(f,'publicPhotos','fixture'),{preserve:true});await db.setDoc(ref(f,'planVNextTrips',t,'futureUnknown','missingParent','children','hidden'),{synthetic:true});});
 const q={tripId:t,epoch:e,tripName:'fixture',confirmation:'DELETE_TRIP',secondConfirmation:'PERMANENT_DELETE'};
 await assert.rejects(()=>operator(memberToken).deleteTrip(q));await assert.rejects(()=>op.deleteTrip({...q,tripName:'keep'}));await assert.rejects(()=>op.deleteTrip({...q,secondConfirmation:''}));await assertFails(db.deleteDoc(ref(master.f,'trips',t)));
 const first=await op.deleteTrip(q);assert.equal(first.done,false);assert.equal(first.locked,true);assert.equal((await op.listDeletionJobs()).length,1);
 await assert.rejects(()=>a.saveSchedule(t,{expectedRevision:2,opId:'blocked',scheduleId:'n_two',input:sched}));
 await assert.rejects(()=>anon.links.readSharedTrip(k));await assert.rejects(()=>anon.links.saveGuestOrder(t,inv,'m_one',3));
 await admin(f=>db.updateDoc(ref(f,'system','freshGeneration'),{generation:'wrong'}));await assert.rejects(()=>operator().deleteTrip(q),/세대/);await admin(f=>db.setDoc(ref(f,'system','freshGeneration'),marker));
 const result=await operator().deleteTrip(q);assert.equal(result.done,true);assert.ok(result.deleted>7);
 assert.equal((await op.listDeletionJobs()).length,0);assert.equal((await keep.s.getTripAccess(keep.t)).name,'keep');
 await admin(async f=>{for(const path of [['trips',t],['planVNextTrips',t],['planVNextTrips',t,'futureUnknown','missingParent','children','hidden'],['planVNextTrips',t,'personal',bUid,'items','mine'],['shareRegistry',k],['sharedTrips',k],['guestInvites',inv]])assert.equal((await read(f,...path)).exists(),false,path.join('/'));assert.equal((await read(f,'tripDeletionJobs',t)).data().state,'done');assert.equal((await read(f,'publicPhotos','fixture')).data().preserve,true);assert.equal((await read(f,'groups',group)).exists(),true);assert.equal((await read(f,'members','member@example.test')).exists(),true);});
 const recreate=db.writeBatch(master.f);recreate.set(ref(master.f,'trips',t),{...trip,shareEpoch:0,scheduleRevision:0,freshEpoch:e});recreate.set(ref(master.f,'planVNextTrips',t),{schema:'tripoh-plan-v2',rev:0,op:'fresh',closed:false});await assertFails(recreate.commit());
});
test('A4 completed and archived synthetic travel can delete without restoring old test DB',async()=>{
 for(const mode of ['completed','archived']){
  const {t,e}=await create({name:mode});
  await admin(f=>db.updateDoc(ref(f,'trips',t),mode==='completed'?{status:'여행완료'}:{archived:true}));
  const out=await operator().deleteTrip({tripId:t,epoch:e,tripName:mode,confirmation:'DELETE_TRIP',secondConfirmation:'PERMANENT_DELETE'});assert.equal(out.done,true);
 }
});

test('A5 isolated CLI allowlist, authenticated host operation and no token disclosure',async()=>{
 const run=(command,token,request={})=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,['--require','./tests/g3-010-loopback-only.cjs','tools/fresh-safety-operator-local.mjs'],{stdio:['pipe','pipe','pipe'],env:process.env});let out='',err='';child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);child.on('error',reject);child.on('close',code=>resolve({code,out,err}));child.stdin.end(JSON.stringify({command,token,request}));});
 const ok=await run('list-deletion-jobs',masterToken);assert.equal(ok.code,0);assert.equal(JSON.parse(ok.out).ok,true);assert.ok(!ok.out.includes(masterToken));
 const deny=await run('list-deletion-jobs',memberToken);assert.equal(deny.code,1);assert.ok(!deny.err.includes(memberToken));
 const forbidden=await run('delete-database',masterToken);assert.equal(forbidden.code,1);assert.ok(!forbidden.err.includes(masterToken));assert.match(forbidden.err,/허용되지 않은/);
});
