import test from 'node:test';import assert from 'node:assert/strict';import {planItinerary,toMinute,clockText} from '../src/itinerary-planner.mjs';
const rows=[{id:'a',day:1,time:'09:00',duration:30,manualMins:10},{id:'b',day:1,time:'10:00',duration:30,manualMins:15},{id:'c',day:1,time:'12:00',duration:30,fixed:true},{id:'u',day:1,time:'',duration:10}];
const legs=[{from:'b',to:'a',minutes:20},{from:'a',to:'c',minutes:30}];
test('slots retain original times and fixed anchor without modifying input',()=>{const before=JSON.stringify(rows);const v=planItinerary({rows,order:['b','a','c'],legs});assert.equal(v.ok,true);assert.deepEqual(v.rows.map(r=>r.time),['09:00','10:00','12:00']);assert.deepEqual(v.excluded,['u']);assert.equal(JSON.stringify(rows),before);assert.ok(v.warnings.some(w=>w.id==='b'));});
test('duration recomputes new adjacency and preserves reservation',()=>{const v=planItinerary({rows,order:['b','a','c'],mode:'duration',legs});assert.equal(v.ok,true);assert.deepEqual(v.rows.map(r=>r.time),['09:00','09:50','12:00']);});
test('explicit segment start supported',()=>{const v=planItinerary({rows,order:['b','a','c'],mode:'duration',start:540,legs});assert.equal(v.ok,true);assert.equal(v.rows[1].time,'09:50');});
test('fixed and completed cannot cross boundary or shift',()=>{assert.equal(planItinerary({rows,order:['a','c','b'],legs}).ok,false);assert.ok(planItinerary({rows,mode:'shift',offset:30,selected:['c']}).problems.some(p=>p.kind==='protected-shift'));assert.ok(planItinerary({rows:rows.map(r=>r.id==='b'?{...r,done:true}:r),order:['b','a','c'],legs}).problems.some(p=>p.kind==='protected-order'));});
test('missing new pair does not reuse manual value',()=>{const v=planItinerary({rows,order:['b','a','c'],mode:'duration'});assert.equal(v.ok,false);assert.equal(v.rows[1].time,null);});
test('known overlap and midnight block',()=>{assert.ok(planItinerary({rows,mode:'shift',offset:120,selected:['b']}).problems.some(p=>p.kind==='order-conflict'||p.kind==='overlap'));assert.ok(planItinerary({rows,mode:'shift',offset:1000,selected:['b']}).problems.some(p=>p.kind==='day-boundary'));assert.equal(clockText(1440),null);assert.equal(toMinute('24:00'),null);});
test('invalid requests rejected',()=>{assert.throws(()=>planItinerary({rows,order:['a','a','c']}));assert.throws(()=>planItinerary({rows:[...rows,{id:'z',day:2,time:'10:00'}]}));});

test('all untimed cannot be applied',()=>{assert.equal(planItinerary({rows:[{id:'u',day:1,time:''}]}).ok,false);});

test('missing last stay cannot be certified in slot or shift mode',()=>{const v=planItinerary({rows:[{id:'a',day:1,time:'23:45'}]});assert.equal(v.ok,false);assert.ok(v.problems.some(p=>p.kind==='unknown-duration'));});

test('explicitly cleared same-pair duration remains unknown instead of silently restoring the old value',()=>{const v=planItinerary({rows,mode:'duration',legs:[{from:'a',to:'b',minutes:null}]});assert.equal(v.ok,false);assert.equal(v.rows[1].time,null);});
