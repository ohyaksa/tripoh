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
test('R01 actual canonical stay 14 nights + transport + standalone/linked waypoint + private booking, share exact, stale denial',async()=>{
 const {s,t,a,e}=await create({plan:route});
 await a.saveSchedule(t,{expectedRevision:0,opId:'one',scheduleId:'n_one',input:sched});
 const stay={id:'hotel',segmentId:'v',kind:'stay',archived:false,type:'hotel',name:'숙소',checkin:'2027-01-02',checkout:'2027-01-16',checkinTime:'15:00',checkoutTime:'11:00',people:2,rooms:1,amount:100,currency:'KRW',memo:'SECRET HOTEL',room:'SECRET ROOM',stayPlan:{morning:'09:00',evening:'20:00',locked:'0'.repeat(28),completed:'0'.repeat(28)}};
 const booking={id:'book',segmentId:'v',kind:'reservation',archived:false,type:'transport',state:'booked',payment:'partial',amount:0,currency:'KRW',reference:'SECRET BOOKING',memo:'SECRET BOOK',cancelDate:'2027-01-01',cancelTime:'13:00',cancelZone:'Asia/Seoul'};
 const transport={id:'train',segmentId:'v',kind:'transport',archived:false,type:'train',departure:{destinationId:'kr',date:'2027-01-02',time:'11:00'},arrival:{destinationId:'kr',date:'2027-01-02',time:'14:00'},reservationId:'book',operator:'Private',serviceNumber:'SECRET TRAIN',details:{},memo:'SECRET MOVE'};
 const waypoint={id:'stop',segmentId:'v',kind:'waypoint',waypointKind:'visit',archived:false,name:'연결경유',address:'SECRET ADDRESS',lat:null,lng:null,date:'2027-01-04',time:'09:00',scheduleId:'n_one',memo:'SECRET WAY'};
 // sched.day=3; linked date must be same day.
 const linked={...waypoint,date:'2027-01-03'};
 const standalone={...waypoint,id:'otherStop',name:'별도경유',scheduleId:null};
 await a.saveDomains(t,{records:[stay,booking,transport,linked,standalone],expectedRevision:1,opId:'domains'});
 const pic=await a.saveTripPhoto(t,img);
 const key=await a.publishFreshShare({tripId:t,epoch:e,revision:2,photoIds:[pic],confirmation:'PUBLISH_SELECTED_SHARE'});
 const pub=await anon.links.readSharedTrip(key);
 assert.equal(pub.schedules.length,32);assert.equal(pub.schedules.filter(x=>x.category==='숙박').length,28);
 assert.equal(pub.schedules.filter(x=>x.category==='교통').length,2);
 assert.equal(pub.schedules.filter(x=>x.category==='경유지').length,1);assert.ok(pub.schedules.some(x=>x.place==='별도경유'));
 assert.ok(!/SECRET|reference|amount|address|memo|stayPlan|locked|completed/.test(JSON.stringify(pub.schedules)));assert.ok(pub.schedules.every(x=>x.budget===0)); // Public rows budget=0 and safe labels.
 const projection=(await db.getDocsFromServer(db.collection(anon.f,'sharedTrips',key,'publicSchedules'))).docs.map(x=>x.data());
 assert.ok(!/SECRET|reference|amount|address|memo|locked|completed/.test(JSON.stringify(projection)));
 assert.equal((await anon.links.readSharedPhoto(key,pic)).caption,'selected');
 await a.saveDomains(t,{records:[{...stay,name:'변경숙소'}],expectedRevision:2,opId:'edit'});
 await assert.rejects(()=>anon.links.readSharedTrip(key));
});
test('R02a actual 40 roster limit, nonparticipant master, canonical config and close, 41 rejected',async()=>{
 const ids=Array.from({length:40},(_,i)=>(i+200).toString(16).padStart(48,'0'));
 await admin(async f=>{const b=db.writeBatch(f);for(let i=0;i<ids.length;i++)b.set(ref(f,'members','limit'+i+'@example.test'),{email:'limit'+i+'@example.test',name:'limit '+i,uid:'limit-uid-'+i,groupId:group,memberId:ids[i],active:true});await b.commit();});
 const {t,a,e}=await create({people:40}),op=operator();
 const q={tripId:t,epoch:e,participants:ids,treasurerId:'master',confirmation:'PROVISION_VERIFIED_ROSTER'};
 await op.provisionRoster(q);assert.equal((await a.readSettlementRoster(t)).participants.length,40);
 await a.saveExtras(t,{expectedRevision:0,opId:'config',items:{a_config:{kind:'accountConfig',participants:ids,treasurerId:'master'}}});
 const result=await op.closeSettlement({tripId:t,epoch:e,opId:'closed',expectedRevision:1,confirmation:'CONFIRM_GROUP_SETTLEMENT',offlineConfirmed:true});assert.ok(result.closed);
 const bigger=await create({people:41});await assert.rejects(()=>op.provisionRoster({...q,tripId:bigger.t,epoch:bigger.e,participants:[...ids,memberId]}),/명단/);
});
test('R02b actual 400 schedule sources + 20 photos staged SDK projection, 401/21 rejected',async()=>{
 const {t,a,e}=await create();
 const photos=Array.from({length:20},(_,i)=>(i+500).toString(16).padStart(48,'0'));
 // Synthetic canonical source fixtures only; 420 records then actual normal SDK stages each one.
 await admin(async f=>{const b=db.writeBatch(f);for(let i=0;i<400;i++)b.set(ref(f,'planVNextTrips',t,'items','n_'+String(i).padStart(3,'0')),{kind:'single',row:{day:1,time:'09:00',place:'일정 '+i,category:'관광',budget:1,memo:'SECRET'}});for(const k of photos)b.set(ref(f,'planVNextTrips',t,'media',k),img);await b.commit();});
 const args={tripId:t,epoch:e,revision:0,photoIds:photos,confirmation:'PUBLISH_SELECTED_SHARE'};
 await assert.rejects(()=>a.publishFreshShare({...args,photoIds:[...photos,'f'.repeat(48)]}),/범위/);
 const k=await a.publishFreshShare(args);assert.equal((await anon.links.readSharedTrip(k)).schedules.length,400);assert.equal((await read(master.f,'shareRegistry',k)).data().cursor,420);
 assert.equal((await anon.links.readSharedPhoto(k,photos.at(-1))).caption,'selected');
 await admin(f=>db.setDoc(ref(f,'planVNextTrips',t,'items','n_400'),{kind:'single',row:{day:1,time:'09:00',place:'extra',category:'관광'}}));
 await assert.rejects(()=>a.publishFreshShare(args),/한도/);
});
