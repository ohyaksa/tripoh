import test from 'node:test';import assert from 'node:assert/strict';import {carData,checkData} from '../src/trip-extras.mjs';
test('차량 인승과 중복 탑승 방지',()=>{assert.deepEqual(carData({name:'가상차',capacity:3,driver:'A',riders:'B,C'}),{name:'가상차',capacity:3,driver:'A',riders:['B','C']});assert.throws(()=>carData({name:'가상차',capacity:2,driver:'A',riders:'B,C'}));assert.throws(()=>carData({name:'가상차',capacity:3,driver:'A',riders:'A'}));});
test('준비물은 허용 필드만 저장',()=>{assert.deepEqual(checkData({title:'준비물',category:'공용',assignee:'member-a',done:true,private:'x'}),{title:'준비물',category:'공용',assignee:'member-a',done:true});assert.throws(()=>checkData({title:'',assignee:'member-a'}));});

import {CHECK_DEFAULTS,uncheckedText,purchaseExpense} from '../src/trip-extras.mjs';
test('V42 preparation classification, safe template and unchecked copy',()=>{
 assert.equal(CHECK_DEFAULTS.length,6);assert.equal(CHECK_DEFAULTS.find(x=>x.major==='buy').price,0);
 assert.deepEqual(checkData({title:'가상',major:'buy',category:'마트',price:'300',memo:'내용'}),{title:'가상',category:'마트',assignee:'',done:false,major:'buy',price:300,memo:'내용'});
 assert.throws(()=>checkData({title:'가상',major:'invalid'}));assert.throws(()=>checkData({title:'가상',price:-1}));
 assert.match(uncheckedText([{title:'필요',done:false,category:'공통'},{title:'완료됨',done:true}]),/필요/);assert.doesNotMatch(uncheckedText([{title:'완료됨',done:true}]),/완료됨/);
});
test('purchase ledger requires actual confirmed amount, independent from estimated price',()=>{
 const item={title:'식재료',category:'장소',major:'buy',price:5000,memo:'가상'};
 assert.deepEqual(purchaseExpense(item,{place:'실제 마트',amount:'3000'}),{stage:'여행중',cat:'장보기',place:'실제 마트',amount:3000,scheduleId:'',memo:'[구입] 식재료 · 가상',authorMemberId:'master'});
 assert.throws(()=>purchaseExpense(item,{place:'실제 마트',amount:''}));assert.throws(()=>purchaseExpense({...item,ledgerExpenseId:'saved'},{place:'마트',amount:1}));
});

import {createTripExtras} from '../src/trip-extras.mjs';
test('offline notices do not read checklists, personal records or cars',async()=>{const calls=[];const db={doc:(_, ...p)=>p.join('/'),collection:(_, ...p)=>p.join('/'),getDocFromServer:async p=>{calls.push(p);return {exists:()=>true,data:()=>({})};},getDocsFromServer:async p=>{calls.push(p);return {docs:[]};}};const store=createTripExtras({db,f:{},session:async()=>({role:'master'}),randomId:()=>''});assert.deepEqual(await store.loadOfflineNotices('t1'),{notices:[]});assert.deepEqual(calls,['trips/t1','trips/t1/notices']);});
