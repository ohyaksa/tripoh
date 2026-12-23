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
 // TO-DEC-010-DEV13-001 A authorizes the new Boolean field, not arbitrary extras.
 assert.equal(normalizeDestinationPlan(p,trip).visits[0].dateLocked,true);
 p.visits[0].unexpectedField=true;assert.throws(()=>normalizeDestinationPlan(p,trip));
 delete p.visits[0].unexpectedField;p.visits[0].dateLocked='true';assert.throws(()=>normalizeDestinationPlan(p,trip));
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

import {normalizeSegmentMetadata,composeSegmentView,SEGMENT_TYPES} from '../src/segment-core.mjs';
const meta=(overrides={})=>({segmentId:'v1',type:'stay',dateLocked:false,...overrides});
test('segment model accepts exactly three approved types',()=>{
 assert.deepEqual(SEGMENT_TYPES,['stay','move','mixed']);
 for(const type of SEGMENT_TYPES)assert.deepEqual(normalizeSegmentMetadata(meta({type})),meta({type}));
 assert.throws(()=>normalizeSegmentMetadata(meta({type:'other'})));
});
test('segment model requires explicit boolean date lock',()=>{
 for(const dateLocked of [true,false])assert.equal(normalizeSegmentMetadata(meta({dateLocked})).dateLocked,dateLocked);
 for(const dateLocked of [null,undefined,0,'false'])assert.throws(()=>normalizeSegmentMetadata(meta({dateLocked})));
});
test('segment model rejects unknown visit references',()=>{
 assert.throws(()=>composeSegmentView(fixture(),trip,[meta({segmentId:'missing'})]));
});
test('segment model rejects duplicate metadata',()=>{
 assert.throws(()=>composeSegmentView(fixture(),trip,[meta(),meta({type:'move'})]));
});
test('segment model rejects unsupported fields and malformed identity',()=>{
 assert.throws(()=>normalizeSegmentMetadata(meta({legacyState:'confirmed'})));
 for(const segmentId of ['', ' v1',null])assert.throws(()=>normalizeSegmentMetadata(meta({segmentId})));
});
test('segment model composes metadata without changing original data',()=>{
 const p=fixture(),m=[meta({type:'mixed',dateLocked:true})],before=structuredClone({p,m});
 const rows=composeSegmentView(p,trip,m);
 assert.equal(rows[0].type,'mixed');assert.equal(rows[0].dateLocked,true);
 assert.equal(rows[0].legacyState,'confirmed');assert.equal(rows[0].visitId,'v1');
 assert.deepEqual({p,m},before);
});
test('segment model preserves unknown type and lock for unconfigured visits',()=>{
 const rows=composeSegmentView(fixture(),trip,[meta()]);
 assert.equal(rows[1].type,null);assert.equal(rows[1].dateLocked,null);
 assert.equal(rows[1].legacyState,'planned');
});

import {segmentDateSummary} from '../src/route-editor.mjs';
test('segment calendar nights: same day and multi-day',()=>{
 assert.match(segmentDateSummary('2027-03-01','2027-03-01'),/0박/);
 assert.match(segmentDateSummary('2027-03-01','2027-03-05'),/4박/);
});
test('segment calendar nights: month, year and leap boundaries',()=>{
 assert.match(segmentDateSummary('2027-12-31','2028-01-01'),/1박/);
 assert.match(segmentDateSummary('2028-02-28','2028-03-01'),/2박/);
});
test('segment calendar nights: missing, reversed and invalid dates',()=>{
 for(const [a,b] of [[null,'2027-03-01'],['2027-03-02','2027-03-01'],['2027-02-30','2027-03-02']])assert.doesNotMatch(segmentDateSummary(a,b),/박/);
});

import {scheduleEndPreview} from '../src/travel-ui.mjs';
test('schedule end preview normal and midnight rollover',()=>{assert.equal(scheduleEndPreview('09:00','30'),'예상 종료 09:30 (현지 시계 기준)');assert.equal(scheduleEndPreview('23:30','60'),'예상 종료 다음 날 00:30 (현지 시계 기준)');assert.equal(scheduleEndPreview('09:00','1440'),'예상 종료 다음 날 09:00 (현지 시계 기준)');});
test('schedule end preview rejects missing and invalid input',()=>{for(const [time,duration] of [['','60'],['24:00','60'],['09:60','60'],['09:00',''],['09:00','-1'],['09:00','1441'],['09:00','1.5']])assert.equal(scheduleEndPreview(time,duration),'종료시간 미정');});


import {suggestNextSchedule} from '../src/travel-ui.mjs';
test('next schedule suggestion adds stay, movement and buffer',()=>{
 assert.deepEqual(suggestNextSchedule({day:1,time:'09:00',durationMinutes:60,moveMinutes:30,bufferMinutes:15},3),{day:1,time:'10:45'});
 assert.deepEqual(suggestNextSchedule({day:1,time:'23:30',durationMinutes:60},3),{day:2,time:'00:30'});
 assert.deepEqual(suggestNextSchedule({day:1,time:'09:00',durationMinutes:0,moveMinutes:1500},3),{day:2,time:'10:00'});
});
test('next schedule suggestion preserves unknown and rejects invalid or out-of-trip time',()=>{
 for(const input of [{time:''},{durationMinutes:''},{durationMinutes:-1},{moveMinutes:10081},{bufferMinutes:1441},{time:'25:00'},{durationMinutes:1440}]){
  assert.deepEqual(suggestNextSchedule({day:1,time:'09:00',durationMinutes:60,...input},1),{day:1,time:''});
 }
});


import {safeNextSchedule} from '../src/travel-ui.mjs';
test('next suggestion refuses DST gaps, overlaps and offset transitions',()=>{
 const plan={destinations:[{zone:'America/New_York'}]};
 const v={day:1,time:'01:30',durationMinutes:60};
 assert.deepEqual(safeNextSchedule(v,2,{start:'2026-03-08'},plan),{day:1,time:''});
 assert.deepEqual(safeNextSchedule(v,2,{start:'2026-11-01'},plan),{day:1,time:''});
 assert.deepEqual(safeNextSchedule(v,2,{start:'2026-03-09'},plan),{day:1,time:'02:30'});
});
test('next suggestion refuses unknown and multiple time zones',()=>{
 const v={day:1,time:'09:00',durationMinutes:60,manualMins:30,bufferMinutes:15},trip={start:'2026-12-23'};
 for(const destinations of [[],[{zone:null}],[{zone:'Asia/Seoul'},{zone:'Asia/Tokyo'}]])assert.deepEqual(safeNextSchedule(v,2,trip,{destinations}),{day:1,time:''});
 assert.deepEqual(safeNextSchedule(v,2,trip,{destinations:[{zone:'Asia/Seoul'}]}),{day:1,time:'10:45'});
});
