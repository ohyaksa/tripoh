import test from 'node:test';
import assert from 'node:assert/strict';
import {newWaypoint,normalizeWaypoints,waypointDocuments,waypointDelta,readWaypoints} from '../src/segment-waypoints.mjs';
import {validateArchive} from '../src/backup-store.mjs';
const trip={start:'2030-06-01',end:'2030-06-06',scope:'overseas',groupId:'g',name:'시험',region:'',area:'',country:'',people:2,status:'계획중',scheduleRevision:0,routeWrite:1,route:{revision:1,destinations:['d'],visits:['v'],waypoints:['w']}};
const plan={schema:1,destinations:[{id:'d',countryCode:'IT'}],visits:[{id:'v',destinationId:'d',start:'2030-06-01',end:'2030-06-05',state:'planned',order:0,archived:false}]};
const w={...newWaypoint('w','v'),name:'가상 경유지',date:'2030-06-02',time:'12:00',durationMinutes:30,memo:'PRIVATE'};
const row=(k,data,id)=>({path:['trips','t',k,id],data});
test('waypoint independent stable IDs, optional fields, order and private split',()=>{
 const x={...w,id:'w2',kind:'visit',scheduleId:'s'},s=[{id:'s',visitId:'v'}];
 const rows=normalizeWaypoints([w,x],plan,trip,s),docs=rows.map(waypointDocuments);
 assert.equal(docs[0].publicData.memo,undefined);assert.equal(docs[0].note.memo,'PRIVATE');
 assert.deepEqual(readWaypoints(['w2','w'],rows.map(({memo,...r})=>r),rows.map(r=>({id:r.id,memo:r.memo})),plan,trip,s),[x,w]);
 assert.deepEqual(waypointDelta(rows,[x,w]),[]);
 assert.throws(()=>waypointDelta(rows,[w]),/보관/);
 assert.throws(()=>normalizeWaypoints([{...w,date:'2030-06-31'}],plan,trip,[]));
 assert.throws(()=>normalizeWaypoints([{...w,scheduleId:'missing'}],plan,trip,[]));
 assert.throws(()=>normalizeWaypoints([w,w],plan,trip,[]));
});
test('schema 11 waypoint-only archive validates strictly without requiring booking collections',()=>{
 const {publicData,note}=waypointDocuments(w);
 const records=[{path:['trips','t'],data:trip},row('destinations',{countryCode:'IT',region:'',city:'',zone:null,currency:null,archived:false},'d'),row('visits',{destinationId:'d',start:'2030-06-01',end:'2030-06-05',state:'planned',archived:false},'v'),row('segmentWaypoints',publicData,'w'),row('segmentWaypointNotes',note,'w')];
 const a={format:'tripoh-travel-archive',schema:11,routeSchema:6,baseSchema:2,tripId:'t',recordCount:records.length,records};
 assert.equal(validateArchive(a).records,5);
 const missing=structuredClone(a);missing.records.pop();missing.recordCount--;assert.throws(()=>validateArchive(missing));
 const old={...a,schema:6};assert.throws(()=>validateArchive(old));
 const bad=structuredClone(a);bad.records[3].data.memo='PRIVATE';assert.throws(()=>validateArchive(bad));
});
