import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalog,common,chooseCover,snapshotPlan} from '../src/route-cover.mjs';
import {emptyPlan} from '../src/route-plan.mjs';
const plan=ds=>({schema:1,visits:[],destinations:ds.map((d,i)=>({...d,id:'d'+i}))});
const asset=(p,o)=>chooseCover(p,o).items[0].id;
test('all 150 selected WebP assets have unique stable keys, 384x288 and actual files',()=>{
 assert.equal(catalog.length,150);
 assert.equal(new Set(catalog.map(a=>a.id)).size,150);
 assert.equal(new Set(catalog.map(a=>a.scope+'|'+a.key)).size,150);
 for(const a of catalog){
  const b=readFileSync(new URL('../'+a.src.slice(2),import.meta.url));
  assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');
  // Approved input WebP lossy VP8 (standardized 384x288).
  assert.equal(b.toString('ascii',12,16),'VP8 ');
  assert.equal(b.readUInt16LE(26)&0x3fff,384);assert.equal(b.readUInt16LE(28)&0x3fff,288);
  const [code,region,city]=a.key.split('|');
  const picked=a.scope==='type'?asset(emptyPlan(),{travelMode:a.key}):
   asset(plan([{countryCode:code,region:region??'',city:city??''}]));
  assert.equal(picked,a.id);
 }
});
test('actual city, province + city, legacy, manual photo, aliases and unknown fallback',()=>{
 assert.equal(asset(plan([{countryCode:'JP',region:'도쿄도',city:'Tokyo'}])),'cover-121');
 assert.equal(asset(plan([{countryCode:'KR',region:'경기도',city:'수원시'}])),'cover-001');
 assert.equal(asset(plan([{countryCode:'IT',region:'라치오',city:'로마'}])),'cover-137');
 assert.equal(asset(emptyPlan(),{trip:{scope:'domestic',region:'수도권',area:'수원'}}),'cover-001');
 assert.equal(asset(emptyPlan(),{trip:{scope:'overseas',country:'일본',area:'오사카'}}),'cover-122');
 assert.equal(asset(plan([{countryCode:'JP',region:'',city:'미등록'}])),'cover-061');
 assert.equal(asset(plan([{countryCode:'DE',region:'',city:'도쿄'}])),'cover-077');
 assert.equal(asset(emptyPlan()),common.id);
 assert.equal(asset(emptyPlan(),{travelMode:'flight'}),'cover-147');
 const photo={id:'manual',src:'data:image/webp;base64,AAAA'};
 assert.equal(chooseCover(emptyPlan(),{photo}).items[0],photo);
 const multi=chooseCover(plan(['JP','FR','US','IT'].map(countryCode=>({countryCode,region:'',city:''}))));
 assert.deepEqual(multi.items.map(a=>a.id),['cover-061','cover-076','cover-101']);assert.equal(multi.extra,1);
 assert.equal(asset(snapshotPlan({routeText:'일본 · 도쿄'})),'cover-121');
});
