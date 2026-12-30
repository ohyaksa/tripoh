import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as app from 'firebase/app';
import * as auth from 'firebase/auth';
import * as db from 'firebase/firestore';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import {readFileSync} from 'node:fs';
import {createFreshSdkApi,isolatedFreshSdkConfig} from '../src/fresh-sdk-auth.mjs';
import {connectFreshApp} from '../src/fresh-app-mode.mjs';
const projectId='demo-tripoh-g2-003',group='1'.repeat(48),other='2'.repeat(48);
const loc={hostname:'127.0.0.1',protocol:'http:',origin:'http://127.0.0.1:8080'};
const cfg=isolatedFreshSdkConfig(),sdkLoader=async()=>({app,auth,db});
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('emulator only');
test('I01 strict config rejected before SDK loader; explicit fresh adapter, no production fallback',async()=>{
 let calls=0;
 for(const c of [{...cfg,projectId:'other'},{...cfg,databaseId:'other'},{...cfg,generation:'old'},{...cfg,apiKey:'unexpected'},{...cfg,isolatedFresh:false}])await assert.rejects(()=>createFreshSdkApi(c,{loc,sdkLoader:async()=>{calls++}}));
 await assert.rejects(()=>createFreshSdkApi(cfg,{loc:{...loc,hostname:'elsewhere'},sdkLoader:async()=>{calls++}}));assert.equal(calls,0);
});
test('I02 actual modular Google emulator SDK, marker, role binding, revocation, direct SDK and logout',async()=>{
 const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh.rules','utf8')}});const apis=[];
 const admin=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
 try{
 await env.clearFirestore();
 const make=async(name)=>{const api=await connectFreshApp({...cfg,connectFresh:()=>createFreshSdkApi(cfg,{loc,sdkLoader,persistence:auth.inMemoryPersistence,appName:'g3010-'+name})},loc);apis.push(api);
 const a=auth.getAuth(app.getApp('g3010-'+name));
 const {user}=await auth.signInWithCredential(a,auth.GoogleAuthProvider.credential(JSON.stringify({sub:'g3010-'+name,email:name+'@example.test',email_verified:true,name})));
 await new Promise(r=>setTimeout(r,30));return {api,user,f:db.getFirestore(app.getApp('g3010-'+name))};};
 const m=await make('master'),b=await make('member'),x=await make('outsider');
 await assert.rejects(()=>m.api.session(),/세대/);
 const marker={projectId,databaseId:'(default)',generation:'g3-010-fresh',schema:'tripoh-plan-v2'};
 await admin(async f=>{await db.setDoc(db.doc(f,'system','freshGeneration'),marker);await db.setDoc(db.doc(f,'system','master'),{uid:m.user.uid});await db.setDoc(db.doc(f,'groups',group),{name:'시험 그룹'});await db.setDoc(db.doc(f,'groups',other),{name:'별도 그룹'});await db.setDoc(db.doc(f,'members','member@example.test'),{email:'member@example.test',name:'member',groupId:group,memberId:'3'.repeat(48),active:true,uid:null});});
 assert.equal((await m.api.session()).role,'master');assert.equal((await b.api.session()).role,'member');assert.equal((await b.api.session()).uid,b.user.uid);assert.equal((await b.api.groups()).length,1);await assert.rejects(()=>x.api.session());
 await assertFails(db.setDoc(db.doc(b.f,'system','master'),{uid:b.user.uid}));await assertFails(db.setDoc(db.doc(m.f,'system','freshGeneration'),marker));await assertFails(db.updateDoc(db.doc(b.f,'members','member@example.test'),{groupId:other}));await assertFails(db.getDocFromServer(db.doc(b.f,'groups',other)));
 const anon=env.unauthenticatedContext().firestore();await assertFails(db.getDocFromServer(db.doc(anon,'system','freshGeneration')));await assertFails(db.getDocsFromServer(db.collection(b.f,'system')));
 const t=await m.api.travel.createTrip({groupId:group,name:'SDK 시험',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-03',people:1,status:'계획중'});assert.equal((await m.api.travel.listTrips())[0].id,t);assert.equal((await b.api.travel.listTrips())[0].id,t);await assert.rejects(()=>b.api.travel.createTrip({}));await assert.rejects(()=>x.api.travel.listTrips());
 const created=await m.api.createGroup('새 시험 그룹');assert.match(created,/^[a-f0-9]{48}$/);await m.api.register({email:'pending@example.test',name:'pending',groupId:created});assert.ok((await m.api.list()).some(v=>v.email==='pending@example.test'&&v.uid===null));await assert.rejects(()=>b.api.createGroup('forbidden'));await assert.rejects(()=>m.api.setGroupRepresentatives(group,['9'.repeat(48)]));await m.api.setGroupRepresentatives(group,['3'.repeat(48)]);await m.api.setMasterParticipation(group,true);assert.equal((await b.api.groups())[0].representativeMemberIds[0],'3'.repeat(48));await m.api.edit('member@example.test',{active:false});await assert.rejects(()=>b.api.session());await assertFails(db.getDocFromServer(db.doc(b.f,'trips',t)));
 await admin(f=>db.updateDoc(db.doc(f,'system','freshGeneration'),{generation:'old'}));await assert.rejects(()=>m.api.session(),/세대/);await admin(f=>db.setDoc(db.doc(f,'system','freshGeneration'),marker));
 await admin(f=>db.updateDoc(db.doc(f,'system','master'),{uid:x.user.uid}));await assert.rejects(()=>m.api.session());assert.equal((await x.api.session()).role,'master');
 await x.api.logout();await assert.rejects(()=>x.api.session());await assertFails(db.getDocFromServer(db.doc(x.f,'trips',t)));
 }finally{for(const a of apis)await a.dispose();await env.cleanup();}
});
