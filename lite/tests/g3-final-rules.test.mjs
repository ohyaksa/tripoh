import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {connectFreshIsolatedPlan} from '../src/plan-fresh-entry.mjs';
import {scheduleData} from '../src/travel-store.mjs';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787')throw Error('emulator only');
const projectId='demo-tripoh-g2-003',group='1'.repeat(48);let env,f,s;
const trip={groupId:group,name:'fixture',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-10',people:1,status:'계획중',plan:{schema:1,destinations:[{id:'a',countryCode:'KR',zone:'Asia/Seoul',city:'서울'},{id:'b',countryCode:'KR',zone:'Asia/Seoul',city:'부산'}],visits:[{id:'v1',destinationId:'a',order:0,state:'planned',start:'2027-01-01',end:'2027-01-04'},{id:'v2',destinationId:'b',order:1,state:'planned',start:'2027-01-05',end:'2027-01-10'}]}};
const input={day:3,time:'09:00',place:'일정',category:'관광',budgetCategory:'기타',budget:0,visitId:'v1',destinationId:'a',manualMins:15,manualKm:10,timeFixed:true,done:true};
const ref=(...p)=>db.doc(f,...p);
before(async()=>{env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3fresh.rules','utf8')}});await env.clearFirestore();await env.withSecurityRulesDisabled(async c=>{const x=c.firestore();await db.setDoc(db.doc(x,'system','master'),{uid:'master'});await db.setDoc(db.doc(x,'groups',group),{name:'fixture'});});f=env.authenticatedContext('master',{email:'master@example.test',email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore();s=connectFreshIsolatedPlan({db,f,session:async()=>({uid:'master',role:'master',email:'master@example.test'}),randomId:()=> 'fresh_final'});await s.createTrip(trip);});
after(()=>env?.cleanup());
const raw=async (id,row,rev,op,edits={})=>{const data={kind:'single',row,rev:rev+1,op},b=db.writeBatch(f);b.update(ref('planVNextTrips','fresh_final'),{rev:rev+1,op});b.set(ref('planVNextTrips','fresh_final','ops',op),{actor:'master',expected:rev,rev:rev+1,ids:[id],items:{[id]:data},edits,mode:'write',original:'',before:{}});b.set(ref('planVNextTrips','fresh_final','items',id),data);return b.commit();};
test('F03 direct SDK rejects route visit date and nonexistent destination, valid fixed schedule saved',async()=>{
 for(const [i,v] of [{day:6},{destinationId:'missing',visitId:null},{visitId:'v2',destinationId:'b'}].entries())await assertFails(raw('n_bad',scheduleData({...input,...v}),0,'bad'+i));assert.equal((await s.planVNext.readPlan('fresh_final')).revision,0);await s.planVNext.saveSchedule('fresh_final',{expectedRevision:0,opId:'good',scheduleId:'n_good',input});assert.equal((await s.planVNext.readPlan('fresh_final')).revision,1);
});
test('F03 frozen visit/destination cannot be reassigned even if city-only valid',async()=>{const old=(await db.getDoc(ref('planVNextTrips','fresh_final','items','n_good'))).data().row;await assertFails(raw('n_good',{...old,visitId:null,destinationId:'b'},1,'locked'));assert.equal((await s.planVNext.readPlan('fresh_final')).revision,1);});
