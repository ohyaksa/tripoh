// Browser smoke: actual application DOM/modules, explicitly fake authenticated adapter via browser-only interception.
import {chromium} from 'playwright';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {resolve,extname,sep} from 'node:path';import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('../',import.meta.url));
const server=createServer(async(req,res)=>{try{const path=resolve(base,'.'+new URL(req.url,'http://localhost').pathname);if(path!==base&&!path.startsWith(base.endsWith(sep)?base:base+sep))throw Error('blocked');const body=await readFile(path);res.setHeader('Content-Type',extname(path)==='.mjs'?'text/javascript':'text/html; charset=utf-8');res.end(body);}catch{res.statusCode=404;res.end('not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
const fake=`const member={role:'member',memberId:'m1',name:'가상 회원',groupId:'g1'};let watch,notify;
const trip={id:'t1',groupId:'g1',name:'가상 여행',scope:'domestic',start:'2027-01-01',end:'2027-01-02',people:2,status:'계획중'};
const schedules=[{id:'s1',day:1,time:'10:00',place:'가상 식당',category:'식당',budgetCategory:'식당',budget:5000,lat:null,lng:null,phone:'010-0000-0000',memo:'가상 메모'}];let expenses=[{id:'e1',stage:'여행중',cat:'식당',place:'가상 식당',amount:3000,scheduleId:'s1',authorMemberId:'m1'}];
export async function connect(){return {watch(cb){watch=cb;queueMicrotask(()=>cb({uid:'fixture'}));},session:async()=>member,logout:async()=>watch(null),travel:{listTrips:async()=>[trip],getTrip:async()=>({trip,schedules,expenses}),watchCore(t,b,cb){notify=cb;globalThis.__fixtureChange=()=>{expenses=[{...expenses[0],amount:4000}];notify('expenses');};return ()=>{notify=null;};},saveExpense:async()=>{throw Error('fixture must not save stale edit');}},extras:{load:async()=>({notices:[],checks:[],personal:[],cars:[]})}};}`;
let browser;try{browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/firebase-config.mjs',r=>r.fulfill({contentType:'text/javascript',body:'export default {};'}));
 await page.route('**/src/firebase-adapter.mjs',r=>r.fulfill({contentType:'text/javascript',body:fake}));
 await page.goto(url+'/index.html');
 await page.getByRole('heading',{name:'가상 여행',exact:true}).waitFor();
 assert.equal(await page.locator('#masterPanel').isVisible(),false);assert.equal(await page.locator('#mainNav [data-panel="masterPanel"]').isVisible(),false);
 await page.getByRole('heading',{name:'1일차 · 27/01/01 (금)'}).waitFor();
 await page.getByRole('button',{name:'이 일정 지출 입력'}).click();assert.equal(await page.locator('select[name=scheduleId]').inputValue(),'s1');assert.equal(await page.locator('input[name=place]').inputValue(),'가상 식당');await page.getByRole('button',{name:'취소',exact:true}).click();
 await page.getByRole('button',{name:/실제 3,000원/}).click();await page.getByText('실제 상세 내역',{exact:true}).waitFor();
 await page.getByRole('button',{name:'지출 수정',exact:true}).click();const amount=page.locator('input[name=amount]');await amount.fill('3500');await page.evaluate(()=>globalThis.__fixtureChange());await page.getByText(/서버에서 변경된 기록이 있습니다/).waitFor();assert.equal(await amount.inputValue(),'3500');
 await page.getByRole('button',{name:'저장',exact:true}).click();await page.getByText(/서버 변경이 감지되었습니다/).waitFor();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'변경 내용 새로고침'}).click();await page.getByRole('button',{name:/실제 4,000원/}).waitFor();assert.equal(await page.locator('input[name=amount]').count(),0);
 // Media-specific isolated DOM test, with real browser compression and a fake storage failure.
 await page.evaluate(async()=>{const {mountMedia}=await import('/src/menu-media-ui.mjs');const host=document.createElement('div');host.id='mediaFixture';document.body.append(host);const c=document.createElement('canvas');c.width=20;c.height=20;c.getContext('2d').fillRect(0,0,20,20);const image=c.toDataURL('image/jpeg');const rows=[{id:'1',image,width:20,height:20}];let fail=true;globalThis.__fixtureRows=rows;mountMedia({root:host,api:{media:{list:async()=>rows.slice(),save:async(t,k,n,v)=>{if(fail){fail=false;throw Object.assign(Error('fixture failure'),{code:'fixture/denied'});}rows.push({...v,id:n});}}},tripId:'t1',key:'e1',receipt:true,writable:true,error:()=>{},active:()=>true});});
 const media=page.locator('#mediaFixture');await media.locator('summary').click();await media.getByText('2번 빈 슬롯').waitFor({state:'attached'});const data=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=20;c.height=20;c.getContext('2d').fillRect(0,0,20,20);return c.toDataURL('image/png').split(',')[1];});
 const choose=async()=>{await media.getByLabel('저장할 이미지 파일').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});await media.getByText(/슬롯에 저장할 준비/).waitFor();};
 const saveMedia=async()=>{page.once('dialog',d=>d.accept());await media.getByRole('button',{name:'압축본 저장'}).click();};
 await choose();await saveMedia();await media.getByText(/2번 슬롯 저장 실패: fixture\/denied/).waitFor();await saveMedia();await media.getByText(/1 \/ 2 · 슬롯/).waitFor();assert.equal(await media.getByLabel('저장할 이미지 슬롯').inputValue(),'3');
 await choose();await saveMedia();await media.getByText(/1 \/ 3 · 슬롯/).waitFor();assert.deepEqual(await page.evaluate(()=>globalThis.__fixtureRows.map(x=>x.id)),['1','2','3']);await media.evaluate(x=>x.remove());console.log('PASS: receipt slot 2 retry and slot 3, browser compression and inline failure');
 await page.getByRole('button',{name:'로그아웃'}).click();await page.getByRole('button',{name:'Google 로그인'}).waitFor();assert.equal(await page.locator('#travelRoot').innerText(),'');assert.deepEqual(errors,[]);console.log('PASS: mobile member UI, ledger detail, stale edit protection, refresh, logout');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
