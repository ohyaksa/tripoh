import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import * as app from 'firebase/app';
import * as auth from 'firebase/auth';
import * as db from 'firebase/firestore';
import {createFreshSdkApi,isolatedFreshSdkControlConfig} from '../src/fresh-sdk-auth.mjs';
import {createTrustedHostOperator} from '../tools/g4-trusted-host.mjs';
import {createLoopbackTrustedTransport} from '../src/plan-trusted-transport.mjs';
import {serializeFreshAdminRequest} from '../src/fresh-admin-request.mjs';
const projectId='demo-tripoh-g2-003',gen='g3-010-fresh',marker={projectId,databaseId:'(default)',generation:gen,schema:'tripoh-plan-v2'};
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('loopback only');
const ref=(f,...p)=>db.doc(f,...p), loc={hostname:'127.0.0.1',protocol:'http:',origin:'http://127.0.0.1:8080'}, cfg=isolatedFreshSdkControlConfig();
let env,m,m2,b,keep,g,uid;const apis=[];
const admin=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore())),get=(f,...p)=>db.getDocFromServer(ref(f,...p));
const memberRow=(email,id,group,active=true,groups=[group])=>({email,name:'fixture',memberId:id,groupId:group,groupIds:groups,active,uid:null});
async function make(name,identity){
 const api=await createFreshSdkApi(cfg,{loc,sdkLoader:async()=>({app,auth,db}),appName:'g5-'+name,persistence:auth.inMemoryPersistence,stagedControl:true});apis.push(api);
 const instance=app.getApp('g5-'+name),{user}=await auth.signInWithCredential(auth.getAuth(instance),auth.GoogleAuthProvider.credential(JSON.stringify({sub:'grp-'+identity,email:identity+'@example.test',email_verified:true,name:identity})));
 return {api,user,f:db.getFirestore(instance)};
}
const transport=createLoopbackTrustedTransport();
const operator=(id=uid,role='master',keyFile)=>createTrustedHostOperator({transport,keyFile,verify:async()=>({uid:id,role,target:marker})});
const req=(id=g,name='renamed')=>({groupId:id,groupName:name,generation:gen,confirmation:'DELETE_GROUP',secondConfirmation:'PERMANENT_DELETE'});
before(async()=>{
 env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh-g3011r.rules','utf8')}});await env.clearFirestore();
 m=await make('master','master');m2=await make('master-2','master');b=await make('member','member');uid=m.user.uid;assert.equal(m2.user.uid,uid);
 keep='1'.repeat(48);g='2'.repeat(48);
 await admin(async f=>{await db.setDoc(ref(f,'system','freshGeneration'),marker);await db.setDoc(ref(f,'system','master'),{uid});await db.setDoc(ref(f,'groups',keep),{name:'keep'});await db.setDoc(ref(f,'groups',g),{name:'old',representativeMemberIds:[],masterParticipates:true});await db.setDoc(ref(f,'members','member@example.test'),memberRow('member@example.test','3'.repeat(48),keep));});
});
after(async()=>{for(const a of apis)await a.dispose();await env?.cleanup();});
const guard=(g)=>get(m.f,'groupGuards',g).then(x=>x.data());
const tripInput=g=>({groupId:g,name:'fixture trip',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-03',people:1,status:'계획중'});
const deleteTrip=async(t)=>{const h=await m.api.travel.getTripAccess(t);return operator().deleteTrip({tripId:t,epoch:h.freshEpoch,tripName:h.name,confirmation:'DELETE_TRIP',secondConfirmation:'PERMANENT_DELETE'});};
test('M01 legacy group cannot be directly deleted; trusted migration checks unknown roots then preserves member and trip',async()=>{
 await assert.rejects(()=>m.api.deleteGroup(req(g,'old')));
 await admin(f=>db.setDoc(ref(f,'trips','orphan','hidden','x'),{test:true}));
 const q={groupId:g,groupName:'old',generation:gen,confirmation:'INITIALIZE_GROUP_GUARD'};
 await assert.rejects(()=>operator().initializeGroupGuard(q),/하위/);
 assert.equal((await guard(g)).ready,false);
 await assert.rejects(()=>m.api.register({email:'locked@example.test',name:'locked',groupId:g}));
 await admin(f=>db.deleteDoc(ref(f,'trips','orphan','hidden','x')));
 await admin(f=>db.setDoc(ref(f,'unknownRoot','orphan'),{test:true}));await assert.rejects(()=>operator().initializeGroupGuard(q),/미분류/);await admin(f=>db.deleteDoc(ref(f,'unknownRoot','orphan')));
 await m.api.setMasterParticipation(g,false);
 const r=await operator().initializeGroupGuard(q);assert.equal(r.initialized,true);assert.equal((await guard(g)).memberRefCount,0);
 await assert.rejects(()=>operator().initializeGroupGuard(q));
 assert.equal((await m.api.deleteGroup(req(g,'old'))).deleted,true);
 // Actual existing member and legacy trip group seeding, preserving IDs.
 const t=await m.api.travel.createTrip(tripInput(keep));
 const seed=await operator().initializeGroupGuard({groupId:keep,groupName:'keep',generation:gen,confirmation:'INITIALIZE_GROUP_GUARD'});
 assert.deepEqual([seed.members,seed.trips],[1,1]);assert.equal((await get(m.f,'members','member@example.test')).exists(),true);
 assert.equal((await get(m.f,'trips',t)).exists(),true);
 await deleteTrip(t);assert.equal((await guard(keep)).tripRefCount,0);
});
test('M02 group create, rename, safe direct deletion and retired ID cannot be reused',async()=>{
 g=await m.api.createGroup('new');assert.equal((await guard(g)).memberRefCount,0);
 await m.api.renameGroup(g,'renamed','new');await assert.rejects(()=>m.api.renameGroup(g,'old','new'));
 await assertFails(db.deleteDoc(ref(m.f,'groups',g)));
 await assert.rejects(()=>b.api.deleteGroup(req()));
 const r=await m.api.deleteGroup(req());assert.equal(r.deleted,true);
 assert.equal((await get(m.f,'groups',g)).exists(),false);assert.equal((await get(m.f,'groupGuards',g)).exists(),false);
 assert.equal((await get(m.f,'groupRetired',g)).data().retired,true);
 const l=(await get(m.f,'system','groupNameRevision')).data().revision,batch=db.writeBatch(m.f);
 batch.set(ref(m.f,'groups',g),{name:'reused'});batch.set(ref(m.f,'groupGuards',g),{ready:true,version:1,memberRefCount:0,tripRefCount:0,revision:0,lastLease:'',lastKind:'',lastDelta:0});batch.set(ref(m.f,'system','groupNameRevision'),{revision:l+1});
 await assertFails(batch.commit());
});
test('M03 eight group memberships, raw bypass denied, deactivate/detach, identity preserved',async()=>{
 const gs=[keep];for(let i=0;i<7;i++)gs.push(await m.api.createGroup('members-'+i));
 g=gs[1];
 await assertFails(db.setDoc(ref(m.f,'members','bypass@example.test'),memberRow('bypass@example.test','6'.repeat(48),g)));
 await m.api.register({email:'eight@example.test',name:'eight',groupId:keep,groupIds:gs});
 const row=(await get(m.f,'members','eight@example.test')).data();assert.equal(row.groupIds.length,8);assert.equal((await guard(g)).memberRefCount,1);
 await assert.rejects(()=>m.api.deleteGroup(req(g,'members-0')));
 await m.api.edit('eight@example.test',{active:false});await m.api.detachInactiveMember('eight@example.test');
 const after=(await get(m.f,'members','eight@example.test')).data();assert.equal(after.memberId,row.memberId);assert.equal(after.uid,null);assert.deepEqual(after.groupIds,[]);
 for(const id of gs.slice(1))assert.equal((await guard(id)).memberRefCount,0);
 assert.equal((await guard(keep)).memberRefCount,1);
 await assert.rejects(()=>m.api.register({email:'member@example.test',name:'duplicate',groupId:keep}),/이미/);
 // A losing concurrent registration with a different member ID can release its stale reservation.
 const old=await guard(keep),x='m_'+'d'.repeat(48),v={kind:'member',target:'member@example.test',memberId:'d'.repeat(48),epoch:'',state:'bound'},q=db.writeBatch(m.f);
 q.set(ref(m.f,'groupGuards',keep),{...old,memberRefCount:old.memberRefCount+1,revision:old.revision+1,lastLease:x,lastKind:'member',lastDelta:1});q.set(ref(m.f,'groupGuards',keep,'links',x),v);await q.commit();
 assert.equal(await m.api.cleanupGroupReservations(keep),1);assert.equal((await guard(keep)).memberRefCount,1);
 await m.api.edit('eight@example.test',{groupIds:[g],active:true});assert.equal((await guard(g)).memberRefCount,1);
});
test('M04 trip creation bound lease, direct raw create denied, trusted delete releases last ref',async()=>{
 g=await m.api.createGroup('trip group');const t=await m.api.travel.createTrip(tripInput(g)),h=await m.api.travel.getTripAccess(t);
 assert.equal((await guard(g)).tripRefCount,1);assert.equal((await get(m.f,'groupGuards',g,'links','t_'+t)).data().state,'bound');
 await assert.rejects(()=>m.api.deleteGroup(req(g,'trip group')));
 const row=(await get(m.f,'trips',t)).data(),batch=db.writeBatch(m.f);batch.set(ref(m.f,'trips','rawtrip'),row);batch.set(ref(m.f,'planVNextTrips','rawtrip'),{schema:'tripoh-plan-v2',rev:0,op:'fresh',closed:false});await assertFails(batch.commit());
 const r=await deleteTrip(t);assert.equal(r.done,true);assert.equal((await guard(g)).tripRefCount,0);assert.equal((await get(m.f,'groupGuards',g,'links','t_'+t)).exists(),false);
 assert.equal((await m.api.deleteGroup(req(g,'trip group'))).deleted,true);
});
test('M05 trusted restore increments bound ref, deletion decrements, existing archive protected',async()=>{
 g=await m.api.createGroup('restore group');const t=await m.api.travel.createTrip(tripInput(g)),dir=mkdtempSync(join(tmpdir(),'grp2-')),op=operator(uid,'master',join(dir,'key'));
 try{const pass='fixture-pass-123',a={sourceTripId:t,pass,confirmation:'EXPORT_TRUSTED_BACKUP'},envelope=await op.exportSnapshot(a),r=await op.restoreSnapshot({...a,envelope,confirmation:'RESTORE_NEW_LOCKED_TRIP'});
 assert.equal((await guard(g)).tripRefCount,2);assert.equal((await get(m.f,'groupGuards',g,'links','t_'+r.tripId)).data().state,'bound');
 await assert.rejects(()=>m.api.deleteGroup(req(g,'restore group')));await deleteTrip(t);await deleteTrip(r.tripId);assert.equal((await guard(g)).tripRefCount,0);
 assert.equal((await m.api.deleteGroup(req(g,'restore group'))).deleted,true);}finally{rmSync(dir,{recursive:true,force:true});}
});
test('M06 concurrent new member or trip vs direct deletion never leaves orphan',async()=>{
 for(const kind of ['member','trip']){
  const name='race '+kind,id=await m.api.createGroup(name);
  const race=await Promise.allSettled([m.api.deleteGroup(req(id,name)),kind==='member'?m2.api.register({email:'race2@example.test',name:'race',groupId:id}):m2.api.travel.createTrip(tripInput(id))]);
  const exists=(await get(m.f,'groups',id)).exists(),rows=await db.getDocsFromServer(db.collection(m.f,kind==='member'?'members':'trips'));
  assert.ok(exists||!rows.docs.some(x=>x.data().groupId===id));assert.ok(race.some(x=>x.status==='fulfilled'));
 }
});
test('M07 forged counter, links, untrusted direct write and reserved cleanup',async()=>{
 const id=await m.api.createGroup('forgery'),k='m_'+'9'.repeat(48),v={kind:'member',target:'fake@example.test',memberId:'9'.repeat(48),epoch:'',state:'bound'};
 const r=ref(m.f,'groupGuards',id),l=ref(m.f,'groupGuards',id,'links',k);
 await assertFails(db.updateDoc(r,{memberRefCount:1,revision:1,lastLease:k,lastKind:'member',lastDelta:1}));await assertFails(db.setDoc(l,v));
 await assertFails(db.getDocFromServer(ref(b.f,'groupGuards',id)));
 const d=await guard(id),batch=db.writeBatch(m.f);batch.set(l,v);batch.set(r,{...d,memberRefCount:1,revision:d.revision+1,lastLease:k,lastKind:'member',lastDelta:1});await batch.commit();
 await assert.rejects(()=>m.api.deleteGroup(req(id,'forgery')));
 assert.equal(await m.api.cleanupGroupReservations(id),1);assert.equal((await guard(id)).memberRefCount,0);
 const r0=await guard(id),tripk='t_cancelled',reservation={kind:'trip',target:'cancelled',memberId:'',epoch:crypto.randomUUID(),state:'reserved'},reserve=db.writeBatch(m.f);
 reserve.set(r,{...r0,tripRefCount:1,revision:r0.revision+1,lastLease:tripk,lastKind:'trip',lastDelta:1});reserve.set(ref(m.f,'groupGuards',id,'links',tripk),reservation);await reserve.commit();
 assert.equal(await m.api.cleanupGroupReservations(id),1);assert.equal((await guard(id)).tripRefCount,0);
 await assertFails(db.updateDoc(r,{memberRefCount:-1,revision:3,lastLease:k,lastKind:'member',lastDelta:-1}));
 assert.equal((await m.api.deleteGroup(req(id,'forgery'))).deleted,true);
});

test('M07b one guard increment cannot register two links; bound lease cannot be released by browser',async()=>{
 const id=await m.api.createGroup('tamper'),r=ref(m.f,'groupGuards',id),d=await guard(id),v=k=>({kind:'member',target:k+'@example.test',memberId:k.repeat(48),epoch:'',state:'bound'}),k='m_'+'a'.repeat(48);
 const batch=db.writeBatch(m.f);batch.set(r,{...d,memberRefCount:1,revision:1,lastLease:k,lastKind:'member',lastDelta:1});batch.set(ref(m.f,'groupGuards',id,'links',k),v('a'));batch.set(ref(m.f,'groupGuards',id,'links','m_'+'b'.repeat(48)),v('b'));await assertFails(batch.commit());
 const t=await m.api.travel.createTrip(tripInput(id)),old=await guard(id),tk='t_'+t,del=db.writeBatch(m.f);
 del.set(r,{...old,tripRefCount:0,revision:old.revision+1,lastLease:tk,lastKind:'trip',lastDelta:-1});del.delete(ref(m.f,'groupGuards',id,'links',tk));await assertFails(del.commit());await deleteTrip(t);
});
test('M09 full 16 initial route rows plus guarded roots and reserved-to-bound write',async()=>{
 const id=await m.api.createGroup('route maximum'),plan={schema:1,destinations:[],visits:[]};
 for(let i=0;i<8;i++){const day='2027-01-'+String(i+1).padStart(2,'0');plan.destinations.push({id:'d'+i,countryCode:'KR',zone:'Asia/Seoul',city:'city'+i});plan.visits.push({id:'v'+i,destinationId:'d'+i,order:i,state:'planned',start:day,end:day});}
 const t=await m.api.travel.createTrip({...tripInput(id),end:'2027-01-08',plan});
 const h=await m.api.travel.getTripAccess(t),route=await m.api.travel.getRoute(h);assert.equal(route.destinations.length,8);assert.equal(route.visits.length,8);assert.equal((await guard(id)).tripRefCount,1);await deleteTrip(t);assert.equal((await guard(id)).tripRefCount,0);
});
