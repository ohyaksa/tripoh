import test from 'node:test';import assert from 'node:assert/strict';import {totals} from '../src/travel-ui.mjs';
test('서버 여행 통계, 순수 여행비용 및 혼합 분류',()=>{const a=[{budget:1000,budgetCategory:'식당'},{budget:100,budgetCategory:'쇼핑'}],b=[{amount:800,cat:'식당'},{amount:50,cat:'쇼핑'}];assert.deepEqual(totals(a,b),{budget:1100,actual:850,pureBudget:1000,pureActual:800});assert.equal(totals(a,[{amount:50,cat:'쇼핑·기념품'}]).pureActual,null);});

import {settlementAmounts,settlementReport} from '../src/ledger-stats.mjs';
import {segmentEstimate} from '../src/route-weather.mjs';
test('V1.5 equal split and 100-won rounding, exclusion and invalid count',()=>{assert.deepEqual(settlementAmounts(10001,3),{exact:3334,rounded:3400,roundedTotal:10200,excess:199});assert.throws(()=>settlementAmounts(10,0));const t={name:'가상',start:'2027-01-01',end:'2027-01-02'};const r=settlementReport(t,[],[{id:'1',cat:'식당',place:'식사',amount:10000},{id:'2',cat:'쇼핑',place:'선물',amount:1000}],['식당','쇼핑'],2,true);assert.match(r,/1인당 균등 분담 5,000원/);assert.doesNotMatch(r,/선물/);});
test('V1.5 automatic leg estimate and independent manual overrides',()=>{assert.equal(segmentEstimate({lat:null,lng:null},{lat:1,lng:2}).km,null);const v=segmentEstimate({lat:0,lng:0,manualMins:12},{lat:0,lng:1});assert.ok(v.km>140&&v.km<146);assert.equal(v.mins,12);assert.equal(v.manualMins,true);assert.equal(segmentEstimate({manualKm:0},{lat:1,lng:2}).km,0);});

import {expenseWhen,sortExpenses} from '../src/ledger-stats.mjs';
test('actual expense date is independent of linked schedule; legacy fallback is labeled',()=>{const map=new Map([['s',{day:2,time:'10:00'}]]);const a={id:'a',stage:'여행중',scheduleId:'s'},b={id:'b',stage:'여행중',spentDate:'2027-04-01',spentTime:'08:00'};assert.match(expenseWhen(a,map,'2027-04-01').label,/연결 일정 기준/);assert.equal(expenseWhen(b,map,'2027-04-01').label,'2027-04-01 08:00');assert.deepEqual(sortExpenses([a,b],map,'2027-04-01').map(e=>e.id),['b','a']);});
