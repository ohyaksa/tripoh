import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,signInWithCredential,GoogleAuthProvider} from 'firebase/auth';
import * as db from 'firebase/firestore';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localTokenSession,verifyLocalMasterIdToken} from '../src/plan-fresh-auth-local.mjs';
import {createFreshLocalControl} from '../src/plan-fresh-control-local.mjs';
import {connectFreshIsolatedPlan} from '../src/plan-fresh-entry.mjs';
const projectId='demo-tripoh-g2-003',group='1'.repeat(48);
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('emulator only');
test('F01 real Auth Emulator SDK token and Firestore Rules, trusted master checks, revoked master and member denied',async()=>{
 const apps=[],dir=mkdtempSync(join(tmpdir(),'tripoh-auth-'));let env;
 try{
 env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh.rules','utf8')}});await env.clearFirestore();
 const sign=async role=>{const app=initializeApp({projectId,apiKey:'fake-api-key'},'fixture-'+role);apps.push(app);const a=getAuth(app);connectAuthEmulator(a,'http://127.0.0.1:9099',{disableWarnings:true});const {user}=await signInWithCredential(a,GoogleAuthProvider.credential(JSON.stringify({sub:'fixture-'+role,email:role+'@example.test',email_verified:true,name:role})));const f=db.getFirestore(app);db.connectFirestoreEmulator(f,'127.0.0.1',8787);return {user,f,token:await user.getIdToken()};};
 const a=await sign('master'),b=await sign('member');
 const admin=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
 await admin(async f=>{await db.setDoc(db.doc(f,'system','master'),{uid:a.user.uid});await db.setDoc(db.doc(f,'groups',group),{name:'fixture'});await db.setDoc(db.doc(f,'members','member@example.test'),{email:'member@example.test',uid:b.user.uid,groupId:group,memberId:'3'.repeat(48),active:true,name:'member'});});
 assert.equal((await verifyLocalMasterIdToken(a.token)).uid,a.user.uid);await assert.rejects(()=>verifyLocalMasterIdToken(b.token));await assert.rejects(()=>verifyLocalMasterIdToken('bad'));
 const ctl=createFreshLocalControl({keyFile:join(dir,'key'),session:localTokenSession(a.token)});
 const travel=connectFreshIsolatedPlan({db,f:a.f,session:localTokenSession(a.token),randomId:()=> 'auth_fixture',control:ctl});
 const t=await travel.createTrip({groupId:group,name:'인증 시험',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-03',people:1,status:'계획중'});
 assert.equal(t,'auth_fixture');const {freshEpoch}=await travel.getTripAccess(t);const token=await ctl.publishFreshShare({tripId:t,epoch:freshEpoch,revision:0,confirmation:'PUBLISH_SELECTED_SHARE',masterUid:b.user.uid});
 assert.equal((await ctl.listFreshShares({tripId:t,epoch:freshEpoch})).shares[0].key,token);
 const bad=createFreshLocalControl({keyFile:join(dir,'key'),session:localTokenSession(b.token)});await assert.rejects(()=>bad.listFreshShares({tripId:t,epoch:freshEpoch,masterUid:a.user.uid}));
 await admin(f=>db.updateDoc(db.doc(f,'system','master'),{uid:b.user.uid}));
 await assert.rejects(()=>ctl.listFreshShares({tripId:t,epoch:freshEpoch}));await assert.rejects(()=>travel.createTrip({}));
 }finally{for(const x of apps)await deleteApp(x);await env?.cleanup();rmSync(dir,{recursive:true,force:true});}
});
