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
