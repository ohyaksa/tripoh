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
import {readLocalTripInventory} from '../src/plan-vnext-inventory-local.mjs';
import {createFreshSafetyOperator} from '../src/fresh-safety-operator-local.mjs';
const projectId='demo-tripoh-g2-003',group='1'.repeat(48),memberId='3'.repeat(48),marker={projectId,databaseId:'(default)',generation:'g3-010-fresh',schema:'tripoh-plan-v2'};
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('loopback emulators only');
let env,master,member,anon,masterToken,memberToken,uid,bUid,dir;
const apps=[];
const ref=(f,...p)=>db.doc(f,...p),admin=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
const trip={groupId:group,name:'fixture',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-02-01',people:2,status:'계획중'};
const route={schema:1,destinations:[{id:'kr',countryCode:'KR',zone:'Asia/Seoul',city:'서울'}],visits:[{id:'v',destinationId:'kr',order:0,state:'planned',start:'2027-01-01',end:'2027-02-01'}]};
const sched={day:3,time:'09:00',place:'일정',category:'관광',budgetCategory:'기타',budget:0,memo:'SECRET',visitId:'v',destinationId:'kr'};
const img={image:'data:image/jpeg;base64,/9j/2Q==',width:1,height:1,caption:'selected'};
const sign=async(name)=>{const a=app.initializeApp({projectId,apiKey:'fake-api-key'},'g3014-'+name);apps.push(a);const au=auth.getAuth(a);auth.connectAuthEmulator(au,'http://127.0.0.1:9099',{disableWarnings:true});const {user}=await auth.signInWithCredential(au,auth.GoogleAuthProvider.credential(JSON.stringify({sub:'g3014-'+name,email:name+'@example.test',email_verified:true,name})));const f=db.getFirestore(a);db.connectFirestoreEmulator(f,'127.0.0.1',8787);return {f,user,token:await user.getIdToken()};};
let serial=0;
function store(f,role='master'){const session=async()=>({uid:role==='master'?uid:bUid,role,email:role+'@example.test',memberId,groupId:group});const control=createFreshSdkControl({db,f,session});return connectFreshIsolatedPlan({db,f,session,randomId:()=> 'g3014_'+(++serial),control});}
const create=async(overrides={})=>{const s=store(master.f);const t=await s.createTrip({...trip,...overrides});return {s,t,a:s.planVNext,e:(await s.getTripAccess(t)).freshEpoch};};
const read=(f,...p)=>db.getDocFromServer(ref(f,...p));
before(async()=>{env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh-g3011r.rules','utf8')}});await env.clearFirestore();
 master=await sign('master');member=await sign('member');uid=master.user.uid;bUid=member.user.uid;masterToken=master.token;memberToken=member.token;
 await admin(async f=>{await db.setDoc(ref(f,'system','master'),{uid});await db.setDoc(ref(f,'system','freshGeneration'),marker);await db.setDoc(ref(f,'groups',group),{name:'group',masterParticipates:true});await db.setDoc(ref(f,'members','member@example.test'),{email:'member@example.test',name:'member',uid:bUid,groupId:group,memberId,active:true});});
 const f=env.unauthenticatedContext().firestore();anon={f,links:createFreshLinks({db,f,session:async()=>({role:'guest'})})};dir=mkdtempSync(join(tmpdir(),'g3011-fixture-'));});
after(async()=>{for(const a of apps)await app.deleteApp(a);await env?.cleanup();if(dir)rmSync(dir,{recursive:true,force:true});});


const operator=(token=masterToken,deleteOptions={})=>createFreshSafetyOperator({idToken:async()=>token,deleteOptions});
test('R02e actual read-only 3000 path inventory; 3001 fails closed, original unchanged',async()=>{
 const {t}=await create();
 await admin(async f=>{for(const [c,n] of [['unknownA',1000],['unknownB',1000],['unknownC',996]])for(let i=0;i<n;i+=300){const b=db.writeBatch(f);for(let j=i;j<Math.min(i+300,n);j++)b.set(ref(f,'planVNextTrips',t,c,'d'+j),{fixture:true});await b.commit();}});
 const out=await readLocalTripInventory(t,uid,{limit:3000});assert.equal(out.linked.length,3000);assert.equal(out.existing,2998);assert.ok(out.readOnly);
 await admin(f=>db.setDoc(ref(f,'planVNextTrips',t,'unknownC','extra'),{fixture:true}));
 await assert.rejects(()=>readLocalTripInventory(t,uid,{limit:3000}),/한도/);
 await admin(async f=>{assert.equal((await db.getDocs(db.collection(f,'planVNextTrips',t,'unknownC'))).size,997);assert.equal((await db.getDoc(ref(f,'tripDeletionJobs',t))).exists(),false);});
});
