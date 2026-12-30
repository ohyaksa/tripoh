import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import * as auth from 'firebase/auth';
import * as app from 'firebase/app';
import {connectFreshIsolatedPlan} from '../src/plan-fresh-entry.mjs';
import {createFreshSdkControl} from '../src/fresh-sdk-control.mjs';
import {createFreshLinks} from '../src/plan-fresh-links.mjs';
import {createFreshBackupOperator} from '../src/fresh-backup-operator-local.mjs';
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
const create=async()=>{const s=store(master.f);const t=await s.createTrip(trip);return {s,t,a:s.planVNext,e:(await s.getTripAccess(t)).freshEpoch};};
const read=(f,...p)=>db.getDocFromServer(ref(f,...p));
before(async()=>{env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh-g3011r.rules','utf8')}});await env.clearFirestore();
 master=await sign('master');member=await sign('member');uid=master.user.uid;bUid=member.user.uid;masterToken=master.token;memberToken=member.token;
 await admin(async f=>{await db.setDoc(ref(f,'system','master'),{uid});await db.setDoc(ref(f,'system','freshGeneration'),marker);await db.setDoc(ref(f,'groups',group),{name:'group',masterParticipates:true});await db.setDoc(ref(f,'members','member@example.test'),{email:'member@example.test',name:'member',uid:bUid,groupId:group,memberId,active:true});});
 const f=env.unauthenticatedContext().firestore();anon={f,links:createFreshLinks({db,f,session:async()=>({role:'guest'})})};dir=mkdtempSync(join(tmpdir(),'g3011-fixture-'));});
after(async()=>{for(const a of apps)await app.deleteApp(a);await env?.cleanup();if(dir)rmSync(dir,{recursive:true,force:true});});


test('R03 concurrent same token resume and manifest boundary rejection',async()=>{
 const {s,t,a,e}=await create(),h=await s.getTripAccess(t);
 await a.saveSchedule(t,{expectedRevision:0,opId:'one',scheduleId:'n_one',input:sched});
 const createStage=async(k,scheduleIds,photoIds=[])=>{
  const b=db.writeBatch(master.f);b.set(ref(master.f,'shareRegistry',k),{tripId:t,epoch:0,freshEpoch:e,sourceRevision:1,headerRevision:h.scheduleRevision,scheduleIds,photoIds,cursor:0,stageVersion:1});
  b.set(ref(master.f,'sharedTrips',k),{schema:2,stageVersion:1,active:false,revoked:false,trip:{name:h.name,region:h.region,start:h.start,end:h.end,scope:h.scope},schedules:[],expenses:[],notices:[],stats:{},photoKeys:photoIds,updatedAt:db.serverTimestamp()});return b.commit();
 };
 const k='c'.repeat(48);await createStage(k,['n_one']);
 const args={tripId:t,epoch:e,shareToken:k,confirmation:'RESUME_SELECTED_SHARE'};
 assert.deepEqual(await Promise.all([a.resumeFreshShare(args),a.resumeFreshShare(args)]),[k,k]);
 assert.equal((await read(master.f,'shareRegistry',k)).data().cursor,1);assert.equal((await anon.links.readSharedTrip(k)).schedules.length,1);
 const ids=Array.from({length:401},(_,i)=>'n_'+i);
 await assertFails(createStage('d'.repeat(48),ids));
 await assertFails(createStage('d'.repeat(48),['n_one','n_one']));
 await assertFails(createStage('d'.repeat(48),[],Array.from({length:21},(_,i)=>i.toString(16).padStart(48,'0'))));
 const max='e'.repeat(48);await createStage(max,ids.slice(0,400));
 // Boundary shape accepted, but missing source and incomplete activation remain blocked.
 await assert.rejects(()=>a.resumeFreshShare({...args,shareToken:max}),/원본 없음/);
 await assertFails(db.updateDoc(ref(master.f,'sharedTrips',max),{active:true}));
 await a.revokeFreshShare({...args,shareToken:max});assert.equal((await a.cleanupRevokedShare({...args,shareToken:max,confirmation:'CLEANUP_REVOKED_PROJECTION'})).removed,0);
});
