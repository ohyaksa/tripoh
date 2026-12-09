import test from 'node:test';import assert from 'node:assert/strict';
import {tripData,scheduleData,expenseData} from '../src/travel-store.mjs';
const t={groupId:'group-a',name:'가상 여행',region:'지역',scope:'domestic',start:'2027-04-01',end:'2027-04-03',people:3,status:'계획중'};
test('여행 필드 명시 및 잘못된 날짜 차단',()=>{assert.equal(tripData({...t,secret:'no'}).secret,undefined);assert.throws(()=>tripData({...t,start:'2027-02-30'}));assert.throws(()=>tripData({...t,groupId:'../x'}));});
test('일정 위치·예산 검증',()=>{const s={day:1,time:'10:00',place:'가상 장소',budget:100,lat:37,lng:127};assert.equal(scheduleData({...s,photos:['private']}).photos,undefined);assert.throws(()=>scheduleData({...s,lng:null}));assert.throws(()=>scheduleData({...s,budget:-1}));});
test('지출 작성자 ID 별도 주입 및 사진 제외',()=>{const e=expenseData({place:'가상',amount:100,scheduleId:'s1',authorMemberId:'forged',receipts:['secret']},'member-a');assert.equal(e.authorMemberId,'member-a');assert.equal(e.receipts,undefined);assert.throws(()=>expenseData({place:'x',amount:0.1},'member-a'));});

test('optional manual travel metrics retain legacy data shape and validate values',()=>{const s={day:1,time:'09:00',place:'가상',budget:0};assert.equal(Object.hasOwn(scheduleData(s),'manualKm'),false);assert.equal(scheduleData({...s,manualKm:'24.5',manualMins:'35'}).manualKm,24.5);assert.equal(scheduleData({...s,manualKm:'',manualMins:''}).manualMins,null);assert.throws(()=>scheduleData({...s,manualKm:-1}));assert.throws(()=>scheduleData({...s,manualMins:1.2}));});

test('optional actual expense date/time retains unknown legacy dates',()=>{const e={place:'가상',amount:100};assert.equal(Object.hasOwn(expenseData(e,'master'),'spentDate'),false);assert.equal(expenseData({...e,spentDate:'2027-04-01',spentTime:'14:20'},'master').spentTime,'14:20');assert.throws(()=>expenseData({...e,spentDate:'2027-02-30'},'master'));assert.throws(()=>expenseData({...e,spentTime:'25:00'},'master'));});
