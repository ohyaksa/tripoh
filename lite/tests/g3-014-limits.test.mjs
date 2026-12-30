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
test('R02c 3000 synthetic canonical receipts/items verified by actual trusted transaction; 3001 denied',async()=>{
 const {t,a,e}=await create({people:1}),op=operator();
 await op.provisionRoster({tripId:t,epoch:e,participants:[memberId],treasurerId:'master',confirmation:'PROVISION_VERIFIED_ROSTER'});
 // Bounded fixture setup, NOT 3000 normal user actions. Actual trusted ledger read/replay+closure.
 await admin(async f=>{for(let n=1;n<=3000;n+=200){const b=db.writeBatch(f);for(let i=n;i<Math.min(n+200,3001);i++){
  const id=i===1?'a_config':'r_'+i,o='seed_'+i,item=i===1?{kind:'accountConfig',participants:[memberId],treasurerId:'master',rev:i,op:o}:{kind:'record',text:'fixture',asset:'',expenseId:'',target:'',slot:'',rev:i,op:o};
  b.set(ref(f,'planVNextTrips',t,'items',id),item);b.set(ref(f,'planVNextTrips',t,'ops',o),{actor:uid,expected:i-1,rev:i,ids:[id],items:{[id]:item},edits:{},mode:'write',original:'',before:{}});
 }await b.commit();}await db.updateDoc(ref(f,'planVNextTrips',t),{rev:3000,op:'seed_3000'});});
 const q={tripId:t,epoch:e,opId:'max_close',expectedRevision:3000,confirmation:'CONFIRM_GROUP_SETTLEMENT',offlineConfirmed:true};
 const result=await op.closeSettlement(q);assert.equal(result.revision,3001);assert.equal(result.closed,true);
 await assert.rejects(()=>op.closeSettlement({...q,opId:'above_max',expectedRevision:3001}),/한도/);
 assert.equal((await read(master.f,'planVNextTrips',t,'closureProofs','above_max')).exists(),false);
});
test('R02d 1001 child inventory docs exceeds bound: no lock/delete and other trip intact',async()=>{
 const {t,e}=await create(),other=await create(),op=operator();
 await admin(async f=>{for(let n=0;n<1001;n+=300){const b=db.writeBatch(f);for(let i=n;i<Math.min(n+300,1001);i++)b.set(ref(f,'planVNextTrips',t,'unknown','x'+i),{fixture:true});await b.commit();}});
 await assert.rejects(()=>op.deleteTrip({tripId:t,epoch:e,tripName:'fixture',confirmation:'DELETE_TRIP',secondConfirmation:'PERMANENT_DELETE'}),/한도/);
 assert.equal((await read(master.f,'tripDeletionJobs',t)).exists(),false);
 await admin(async f=>{assert.equal((await db.getDocs(db.collection(f,'planVNextTrips',t,'unknown'))).size,1001);assert.equal((await db.getDoc(ref(f,'trips',other.t))).exists(),true);});
});
test('R01b actual Rules reject private fields and retired generic page timestamps, correct projection succeeds',async()=>{
 const {t,a,e}=await create();const at=n=>db.Timestamp.fromDate(new Date('2027-01-02T'+n+':00:00Z'));
 await admin(async f=>{const b=db.writeBatch(f);b.set(ref(f,'planVNextTrips',t,'items','p_test'),{kind:'page',active:true,events:{times:{p1:at('09'),p2:at('10'),p3:at('11'),p4:at('12')},retired:['p1','p2'],locked:[],completed:[]}});b.set(ref(f,'planVNextTrips',t,'items','s_test'),{kind:'service',start:at('08'),end:at('16')});await b.commit();});
 const k='d'.repeat(48),h=await store(master.f).getTripAccess(t),r=ref(master.f,'shareRegistry',k),p=ref(master.f,'sharedTrips',k),b=db.writeBatch(master.f);
 b.set(r,{tripId:t,epoch:0,freshEpoch:e,sourceRevision:0,headerRevision:h.scheduleRevision,scheduleIds:['p_test','s_test'],photoIds:[],cursor:0,stageVersion:1});
 b.set(p,{schema:2,stageVersion:1,active:false,revoked:false,trip:{name:h.name,region:h.region,start:h.start,end:h.end,scope:h.scope},schedules:[],expenses:[],notices:[],stats:{},photoKeys:[],updatedAt:db.serverTimestamp()});await b.commit();
 const step=async data=>{const b=db.writeBatch(master.f);b.set(ref(master.f,'sharedTrips',k,'publicSchedules','p_test'),data);b.update(r,{cursor:1});return b.commit();};
 await assertFails(step({kind:'blockPage',times:{p1:at('09'),p2:at('10'),p3:at('11'),p4:at('12')}}));
 await assertFails(step({kind:'blockPage',times:{p3:at('11'),p4:at('12')},memo:'SECRET'}));
 await assertFails(step({kind:'blockPage',times:{p3:at('13'),p4:at('12')}}));
 await a.resumeFreshShare({tripId:t,epoch:e,shareToken:k,confirmation:'RESUME_SELECTED_SHARE'});
 const data=await anon.links.readSharedTrip(k);assert.deepEqual(data.schedules.map(x=>x.time),['08:00','11:00','12:00','16:00']);
});
