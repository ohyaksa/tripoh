import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
const operator=(id=uid,role='master')=>createTrustedHostOperator({transport,verify:async()=>({uid:id,role,target:marker})});
const req=(id=g,name='renamed')=>({groupId:id,groupName:name,generation:gen,confirmation:'DELETE_GROUP',secondConfirmation:'PERMANENT_DELETE'});
before(async()=>{
 env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh-g3011r.rules','utf8')}});await env.clearFirestore();
 m=await make('master','master');m2=await make('master-2','master');b=await make('member','member');uid=m.user.uid;assert.equal(m2.user.uid,uid);
 keep='1'.repeat(48);g='2'.repeat(48);
 await admin(async f=>{await db.setDoc(ref(f,'system','freshGeneration'),marker);await db.setDoc(ref(f,'system','master'),{uid});await db.setDoc(ref(f,'groups',keep),{name:'keep'});await db.setDoc(ref(f,'groups',g),{name:'old',representativeMemberIds:[],masterParticipates:true});await db.setDoc(ref(f,'members','member@example.test'),memberRow('member@example.test','3'.repeat(48),keep));});
});
after(async()=>{for(const a of apis)await a.dispose();await env?.cleanup();});
test('GRP-01/02/06: list and rename exact ID, retain group data and reject nonmaster/stale name/direct no-lock update',async()=>{
 assert.equal((await m.api.groups()).length,2);assert.equal((await b.api.groups()).length,1);
 await assert.rejects(()=>b.api.renameGroup(g,'bad','old'));await assertFails(db.updateDoc(ref(m.f,'groups',g),{name:'bypass'}));
 await m.api.renameGroup(g,'renamed','old');assert.deepEqual((await get(m.f,'groups',g)).data(),{name:'renamed',representativeMemberIds:[],masterParticipates:true});
 await assert.rejects(()=>m.api.renameGroup(g,'stale','old'));await assertFails(db.deleteDoc(ref(m.f,'groups',g)));
 await assert.rejects(()=>operator().deleteGroup(req()),/그룹대표/);await m.api.setMasterParticipation(g,false);
});
test('GRP-07: normalization and concurrent duplicate create or rename serialized',async()=>{
 await assert.rejects(()=>m.api.createGroup(' RENAMED '),/이미/);
 const results=await Promise.allSettled([m.api.createGroup('동시 그룹'),m2.api.createGroup('동시 그룹')]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 const id=results.find(x=>x.status==='fulfilled').value;await assert.rejects(()=>m.api.renameGroup(id,'ReNaMed','동시 그룹'),/이미/);
 await assert.rejects(()=>m.api.createGroup(' '));await assert.rejects(()=>m.api.createGroup('x'.repeat(81)));
});
test('GRP-04: inactive, unlinked and multiple-group members prevent deletion; inactive detach preserves identity',async()=>{
 await admin(f=>db.setDoc(ref(f,'members','pending@example.test'),memberRow('pending@example.test','4'.repeat(48),keep,false,[keep,g])));
 assert.equal((await m.api.inspectGroupDeletion(g)).members,1);
 await assert.rejects(()=>m.api.prepareGroupDeletionRequest(req()),/회원/);await assert.rejects(()=>operator().deleteGroup(req()),/회원/);
 await assert.rejects(()=>m.api.detachInactiveMember('member@example.test'));
 await m.api.detachInactiveMember('pending@example.test');
 assert.deepEqual((await get(m.f,'members','pending@example.test')).data(),{...memberRow('pending@example.test','4'.repeat(48),'',false,[]),groupId:''});
 await assertFails(db.updateDoc(ref(m.f,'members','pending@example.test'),{active:true}));
 assert.equal((await m.api.inspectGroupDeletion(g)).members,0);
});
test('GRP-04: completed or archived trip still blocks; orphan canonical and unknown group child fail closed',async()=>{
 await admin(f=>db.setDoc(ref(f,'trips','blocked'),{groupId:g,status:'여행완료',archived:true}));
 assert.equal((await m.api.inspectGroupDeletion(g)).trips,1);await assert.rejects(()=>operator().deleteGroup(req()),/여행/);
 await admin(f=>db.deleteDoc(ref(f,'trips','blocked')));
 await admin(f=>db.setDoc(ref(f,'planVNextTrips','orphan'),{schema:'tripoh-plan-v2'}));await assert.rejects(()=>operator().deleteGroup(req()),/원본/);await admin(f=>db.deleteDoc(ref(f,'planVNextTrips','orphan')));
 await admin(f=>db.setDoc(ref(f,'tripDeletionJobs','orphanjob'),{state:'active'}));await assert.rejects(()=>operator().deleteGroup(req()),/미완료/);await admin(f=>db.deleteDoc(ref(f,'tripDeletionJobs','orphanjob')));
 await admin(f=>db.setDoc(ref(f,'shareRegistry','orphanshare'),{tripId:'missing'}));await assert.rejects(()=>operator().deleteGroup(req()),/공유/);await admin(f=>db.deleteDoc(ref(f,'shareRegistry','orphanshare')));
 await admin(f=>db.setDoc(ref(f,'trips','orphan','unknown','x'),{preserve:true}));await assert.rejects(()=>operator().deleteGroup(req()),/하위/);await admin(f=>db.deleteDoc(ref(f,'trips','orphan','unknown','x')));
 await admin(f=>db.setDoc(ref(f,'groups',g,'unknown','x'),{preserve:true}));await assert.rejects(()=>operator().deleteGroup(req()),/하위/);await admin(f=>db.deleteDoc(ref(f,'groups',g,'unknown','x')));
});
test('GRP-03/05/06: exact request, trusted only, names and generation checked, physical deletion and preserved unrelated docs',async()=>{
 const q=await m.api.prepareGroupDeletionRequest(req());assert.equal(q.command,'delete-group');assert.equal(JSON.parse(serializeFreshAdminRequest(q)).request.generation,gen);
 await assert.rejects(()=>operator(b.user.uid,'member').deleteGroup(req()));await assert.rejects(()=>operator().deleteGroup({...req(),groupName:'wrong'}));await assert.rejects(()=>operator().deleteGroup({...req(),secondConfirmation:''}));await assert.rejects(()=>operator().deleteGroup({...req(),generation:'g4-'+'a'.repeat(32)}));
 const result=await operator().deleteGroup(q.request);assert.equal(result.deleted,true);assert.equal((await get(m.f,'groups',g)).exists(),false);assert.equal((await get(m.f,'groups',keep)).data().name,'keep');assert.equal((await get(m.f,'members','member@example.test')).exists(),true);
 await assert.rejects(()=>m.api.register({email:'new@example.test',name:'new',groupId:g}));await assert.rejects(()=>operator().deleteGroup(req()));
});
test('GRP-04 concurrency: membership registration vs deletion, never both successful leaving dangling reference',async()=>{
 const target=await m.api.createGroup('race'),q=req(target,'race');
 const outcomes=await Promise.allSettled([operator().deleteGroup(q),m2.api.register({email:'race@example.test',name:'race',groupId:target})]);
 const exists=(await get(m.f,'groups',target)).exists(),member=(await get(m.f,'members','race@example.test')).data();
 assert.ok(!(member&&!exists));assert.ok(outcomes.some(x=>x.status==='fulfilled'));
});

test('GRP-04 concurrency: trip creation and deletion serialize without orphan root',async()=>{
 const target=await m.api.createGroup('trip race'),q=req(target,'trip race');
 const results=await Promise.allSettled([operator().deleteGroup(q),m2.api.travel.createTrip({groupId:target,name:'race trip',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-03',people:1,status:'계획중'})]);
 const exists=(await get(m.f,'groups',target)).exists(),trips=(await db.getDocsFromServer(db.collection(m.f,'trips'))).docs.filter(x=>x.data().groupId===target);
 assert.ok(!(trips.length&&!exists));assert.ok(results.some(x=>x.status==='fulfilled'));
});
