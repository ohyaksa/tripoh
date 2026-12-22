import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDestinationPlan,validateDestinationLink,legacyDestinationView} from '../src/multi-destination.mjs';

const trip={start:'2027-01-01',end:'2027-01-04'};
const fixture=()=>({schema:1,destinations:[{id:'d1',countryCode:'KR',region:'강원',city:'강릉',zone:'Asia/Seoul',currency:'KRW',archived:false}],visits:[
{id:'v1',destinationId:'d1',order:0,start:'2027-01-01',end:'2027-01-02',state:'confirmed',archived:false},
{id:'v2',destinationId:'d1',order:1,start:'2027-01-03',end:'2027-01-04',state:'planned',archived:false}]});
test('compat baseline preserves IDs, states and repeated visits without mutating input',()=>{
 const p=fixture(),before=structuredClone(p);
 assert.deepEqual(normalizeDestinationPlan(p,trip),before);
 assert.deepEqual(p,before);
});
test('compat baseline retains schedule and expense route references',()=>{
 const p=normalizeDestinationPlan(fixture(),trip);
 for(const visitId of ['v1','v2'])assert.deepEqual(validateDestinationLink({destinationId:'d1',visitId},p),{destinationId:'d1',visitId});
});
test('compat baseline rejects duplicate visit IDs',()=>{
 const p=fixture();p.visits[1].id='v1';
 assert.throws(()=>normalizeDestinationPlan(p,trip));
});
test('compat baseline rejects unapproved persisted fields',()=>{
 const p=fixture();p.visits[0].dateLocked=true;
 assert.throws(()=>normalizeDestinationPlan(p,trip));
});
test('compat baseline preserves archived references only for history',()=>{
 const p=fixture();p.visits[0].archived=true;
 const n=normalizeDestinationPlan(p,trip),link={destinationId:'d1',visitId:'v1'};
 assert.throws(()=>validateDestinationLink(link,n));
 assert.deepEqual(validateDestinationLink(link,n,{allowArchived:true}),link);
});
test('compat baseline preserves unknown legacy place without inventing code',()=>{
 assert.deepEqual(legacyDestinationView({country:'미정',region:'',area:'직접 입력'}),{country:'미정',region:'',area:'직접 입력',scope:null,readOnly:true});
});

import {projectLegacySegments,legacyLinkForSegment} from '../src/segment-compat.mjs';
test('segment projection preserves visit identity, order, dates and legacy state',()=>{
 const p=fixture(),before=structuredClone(p),rows=projectLegacySegments(p,trip);
 assert.deepEqual(rows.map(r=>[r.segmentId,r.visitId,r.destinationId,r.order,r.start,r.end,r.legacyState]),before.visits.map(v=>[v.id,v.id,v.destinationId,v.order,v.start,v.end,v.state]));
 assert.deepEqual(p,before);
});
test('segment projection never invents type or date lock',()=>{
 for(const r of projectLegacySegments(fixture(),trip)){assert.equal(r.type,null);assert.equal(r.dateLocked,null);}
});
test('segment projection destination is detached from source',()=>{
 const p=fixture(),before=structuredClone(p),rows=projectLegacySegments(p,trip);
 rows[0].destination.city='changed';
 assert.deepEqual(p,before);
 assert.equal(rows[1].destination.city,'강릉');
});
test('segment link preserves existing persisted link shape',()=>{
 for(const id of ['v1','v2'])assert.deepEqual(legacyLinkForSegment(id,fixture(),trip),{destinationId:'d1',visitId:id});
});
test('segment link rejects missing and archived visits by default',()=>{
 const p=fixture();p.visits[0].archived=true;
 assert.throws(()=>legacyLinkForSegment('missing',p,trip));
 assert.throws(()=>legacyLinkForSegment('v1',p,trip));
 assert.equal(projectLegacySegments(p,trip).find(r=>r.segmentId==='v1').archived,true);
 assert.deepEqual(legacyLinkForSegment('v1',p,trip,{allowArchived:true}),{destinationId:'d1',visitId:'v1'});
});
test('segment projection rejects duplicate visit identity',()=>{
 const p=fixture();p.visits[1].id='v1';
 assert.throws(()=>projectLegacySegments(p,trip));
});
