// TO-UI-015 focused browser check. Only local fixtures; never contacts Firebase.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('../',import.meta.url));
const html=await readFile(resolve(base,'index.html'),'utf8');
assert.doesNotMatch(html,/id="(?:entryDeleteNotice|dismissDeleteNotice|loginDeleteNotice|publicDeleteNotice)"/);
const style=[...html.matchAll(/<style[^>]*>[\s\S]*?<\/style>/gi)].map(m=>m[0]).join('\n');
const fixture=`import {mountTravel} from '/src/travel-ui.mjs';
const member={role:'master',uid:'test',memberId:'master',name:'가상 마스터',groupId:'g1'};
const trips=[
{id:'next',name:'가상 예정',status:'계획중',start:'2027-01-01',end:'2027-01-03',scope:'domestic',region:'강원도'},
{id:'done',name:'가상 완료',status:'여행완료',start:'2026-11-01',end:'2026-11-02',scope:'overseas',region:'일본'},
{id:'recent',name:'가상 최근',status:'여행완료',start:'2026-10-01',end:'2026-10-02',scope:'domestic',region:'제주도'},
{id:'archived',name:'가상 보관',status:'여행완료',start:'2026-08-01',end:'2026-08-02',scope:'domestic',region:'강원도',archived:true}
].map(t=>({...t,groupId:'g1',people:2}));
const schedules=[{id:'s1',day:1,time:'10:00',place:'가상 식당',category:'식당',budgetCategory:'식당',budget:5000,lat:null,lng:null,memo:'기록'}];
let registrationMode='default';globalThis.registrationReads={};globalThis.setRegistrationScenario=mode=>{registrationMode=mode;globalThis.registrationReads={};schedules[0].memo=mode==='default'?'기록':'';schedules[0].budgetCategory=mode==='inapplicable'?'기타':'식당';};let notify=null;globalThis.events=[];globalThis.photos=[];globalThis.deletionCalls=[];globalThis.setCurrentTrip=()=>{const t=trips.find(t=>t.id==='next');t.start='2026-12-19';t.end='2026-12-21';t.status='여행중';};
const api={permanentDeleteCandidate:async(id,first,second)=>{deletionCalls.push(id);if(!await first()||!await second())return {cancelled:true};trips.splice(trips.findIndex(t=>t.id===id),1);return {cancelled:false};},travel:{listTrips:async()=>trips,getTrip:async id=>({trip:trips.find(t=>t.id===id),schedules,expenses:[]}),watchCore(id,b,cb){notify=cb;return ()=>{notify=null;}}},groups:async()=>[{id:'g1',name:'가상 그룹'}],list:async()=>[],session:async()=>member,extras:{load:async()=>({notices:[{id:'n1',title:'공지 1',body:'가상',date:'2026-12-01'},{id:'n2',title:'공지 2',body:'가상',date:'2026-12-02'},{id:'n3',title:'공지 3',body:'가상',date:'2026-12-03'}],checks:[],personal:[],cars:[]})},menus:{load:async()=>{registrationReads.orders=(registrationReads.orders||0)+1;if(registrationMode==='error')throw Error('fixture order read failure');if(registrationMode==='order'||registrationMode==='zero')return {open:true,items:[{id:'i1',name:'가상 메뉴',price:1000,enabled:true,orders:[{id:'master',name:'가상 마스터',qty:registrationMode==='order'?1:0}]}]};return null;}},media:{getCover:async()=>null,list:async()=>{registrationReads.photos=(registrationReads.photos||0)+1;if(registrationMode==='error')throw Error('fixture photo read failure');return registrationMode==='photo'?[{id:'1',image:'data:image/webp;base64,AAAA'}]:[];},saveCover:async(...a)=>photos.push(a),removeCover:async(...a)=>photos.push(a)}};
globalThis.view=mountTravel(document.querySelector('#travelRoot'),api,member,{status:x=>{document.querySelector('#status').textContent=x;},isCurrent:()=>true,onPanel:x=>events.push(x)});
globalThis.change=()=>notify?.();await view.refresh();globalThis.ready=true;`;
const server=createServer(async(req,res)=>{try{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/index.html'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1">'+style+'<main><p id="status"></p><section id="travelPanel"><div id="travelRoot"></div></section></main><script type="module" src="/fixture.mjs"></script>');return;}
 if(pathname==='/fixture.mjs'){res.setHeader('Content-Type','text/javascript');res.end(fixture);return;}
 // Images are public assets; in the local fixture use a generated placeholder only when the actual files are absent.
 const path=resolve(base,'.'+pathname);if(!path.startsWith(base.endsWith(sep)?base:base+sep))throw Error('blocked');
 let body;try{body=await readFile(path);}catch(e){if(/^\/icons\/covers\/\d{3}\.webp$/.test(pathname)){res.setHeader('Content-Type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="384" height="288"><rect width="384" height="288" fill="#ddd"/></svg>');return;}throw e;}
 res.setHeader('Content-Type',extname(path)==='.mjs'?'text/javascript':extname(path)==='.webp'?'image/webp':'text/html');res.end(body);
 }catch{res.statusCode=404;res.end('not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
let browser;try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));let dialogAnswers=[],dialogMessages=[];page.on('dialog',async d=>{dialogMessages.push(d.message());if(dialogAnswers.shift())await d.accept();else await d.dismiss();});
 await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));await page.goto(url+'/index.html');await page.waitForFunction(()=>globalThis.ready===true);
 const featured=page.locator('.home-trip-section[data-featured=true]');assert.equal(await featured.locator('.home-trip-preview').count(),2);
 assert.equal(await featured.locator('[data-feature-slot=upcoming] .home-preview-title strong').innerText(),'가상 예정');
 assert.equal(await featured.locator('[data-feature-slot=completed] .home-preview-title strong').innerText(),'가상 완료');
 for(const width of [320,360,390]){await page.setViewportSize({width,height:844});const sizes=await featured.locator('.home-trip-preview').evaluateAll(es=>es.map(e=>({card:e.getBoundingClientRect().toJSON(),cover:e.querySelector('.home-preview-cover').getBoundingClientRect().toJSON()})));assert.ok(Math.abs(sizes[0].card.top-sizes[1].card.top)<1);for(const x of sizes)assert.ok(x.cover.width>80&&Math.abs(x.cover.width/x.cover.height-4/3)<.08,JSON.stringify(x));const small=await page.locator('.home-trip-section[data-featured=false] .home-preview-cover').evaluateAll(es=>es.map(e=>[e.getBoundingClientRect().width,e.getBoundingClientRect().height]));assert.ok(small.every(([w,h])=>w===56&&h===42),JSON.stringify(small));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
 console.log('PASS HOME: featured 2-col, 4:3, compact cards 56×42 and no horizontal overflow');
 await featured.locator('[data-feature-slot=upcoming]').click();await page.locator('.dashboard-menu').waitFor();
 const menu=page.locator('.dashboard-menu');assert.equal(await menu.locator('button').count(),9);assert.equal(await page.locator('.trip-view:visible').count(),0);assert.equal(await page.locator('.sync-strip').isVisible(),false);
 assert.equal(await menu.getByRole('button',{name:'여행일정',exact:true}).getAttribute('data-registration'),'registered');assert.equal(await menu.getByRole('button',{name:'여행지도',exact:true}).getAttribute('data-registration'),'empty');
 // Exercise server-confirmed empty, nonzero/zero orders, photo presence, unavailable reads and inapplicable schedules.
 const registration=async(label,state)=>{await page.locator('.dashboard-menu button[data-registration="'+state+'"][aria-label="'+label+'"]').waitFor();};
 await registration('여행기록','registered');await registration('주문관리','empty');
 for(const [mode,orderState,recordState] of [['photo','empty','registered'],['order','registered','empty'],['zero','empty','empty'],['error','unknown','unknown'],['inapplicable','not-applicable','empty'],['default','empty','registered']]){
  await page.getByRole('button',{name:'← 여행 목록',exact:true}).click();await page.evaluate(m=>setRegistrationScenario(m),mode);await featured.locator('[data-feature-slot=upcoming]').click();
  await page.waitForFunction(m=>m==='inapplicable'?registrationReads.photos>0:m==='default'?registrationReads.orders>0:registrationReads.orders>0&&registrationReads.photos>0,mode);
  await registration('주문관리',orderState);await registration('여행기록',recordState);
 }
 console.log('PASS FIX-03/04/05: photo/record and order registration present, empty, zero, failed, not-applicable');
 assert.equal(await page.locator('.dashboard-notices details').count(),2);
 await page.getByRole('button',{name:'공유·초대',exact:true}).click();assert.deepEqual(await page.evaluate(()=>events),['sharePanel']);
 await page.getByRole('button',{name:'설정·여행관리',exact:true}).click();assert.ok(await page.locator('.manage-actions').evaluate(e=>e.open));await page.getByRole('button',{name:'설정·여행관리',exact:true}).click();
 assert.equal(await page.locator('.device-cover-tools').isVisible(),false);await page.locator('.detail-trip-cover').focus();await page.keyboard.press('Enter');await page.locator('.device-cover-tools').waitFor();assert.equal(await page.locator('.device-cover-tools').evaluate(e=>e.open),true);await page.getByRole('button',{name:'대표사진 편집 닫기',exact:true}).click();assert.equal(await page.locator('.device-cover-tools').isVisible(),false);
 for(const [label,key] of [['여행일정','schedule'],['여행지도','schedule'],['교통·차량','extras'],['숙박·예약','booking'],['경비관리','ledger'],['여행준비','extras'],['주문관리','orders'],['여행기록','schedule'],['여행통계','ledger']]){await menu.getByRole('button',{name:label,exact:true}).click();assert.equal(await page.locator('.trip-view:visible').count(),1,label);assert.equal(await page.locator('[data-view='+key+']').isVisible(),true,label);await page.getByRole('button',{name:'여행 메뉴로 돌아가기',exact:true}).click();assert.equal(await page.locator('.trip-view:visible').count(),0);}
 await page.evaluate(()=>change());assert.ok(await page.locator('.sync-strip').isVisible());assert.ok(await page.getByRole('button',{name:'변경 내용 새로고침'}).isVisible());
 console.log('PASS TRIP: 9 navigation targets, status, notices, edit, share, management, sync change');
 await page.getByRole('button',{name:'← 여행 목록'}).click();await featured.locator('[data-feature-slot=completed]').click();await page.locator('.completed-dashboard-menu').waitFor();assert.equal(await page.locator('.trip-view:visible').count(),0);
 const completed=page.locator('.completed-dashboard-menu');for(const [label,key] of [['여행일정','schedule'],['여행지도','map'],['교통·차량','transport'],['숙박·예약','booking'],['경비관리','ledger'],['여행준비','checks'],['주문관리','orders'],['여행기록','records'],['여행통계','stats']]){await completed.getByRole('button',{name:label,exact:true}).click();assert.equal(await page.locator('.trip-view:visible').count(),1,label);assert.equal(await page.locator('[data-view='+key+']').isVisible(),true,label);await page.getByRole('button',{name:'여행 메뉴로 돌아가기',exact:true}).click();assert.equal(await page.locator('.trip-view:visible').count(),0);}
 assert.equal(await page.locator('.detail-trip-cover').getAttribute('role'),null);assert.deepEqual(await page.evaluate(()=>photos),[]);assert.deepEqual(errors,[]);
 console.log('PASS COMPLETED: matching 9 read-only menus, dashboard default, no photo writes or page errors');
 // The completed trip's master menu can delete directly, no reopening.
 await page.getByRole('button',{name:'설정·여행관리',exact:true}).click();
 const deleteCompleted=page.getByRole('button',{name:'여행 영구 삭제',exact:true});
 await deleteCompleted.waitFor();dialogAnswers=[true,false];dialogMessages=[];
 await deleteCompleted.click();await page.waitForFunction(()=>globalThis.deletionCalls.length===1&&!document.querySelector('.manage-actions button.danger')?.disabled);
 assert.equal(dialogMessages.length,2);assert.match(dialogMessages[0],/가상 완료/);
 assert.equal(await page.locator('.completed-dashboard-menu').isVisible(),true);
 dialogAnswers=[true,true];await deleteCompleted.click();await page.waitForFunction(()=>globalThis.deletionCalls.length===2);
 await page.locator('.home-trip-section:visible').first().waitFor();assert.ok(!(await page.locator('.home-trip-preview strong').allTextContents()).includes('가상 완료'));
 // Archived trips are deletable without restoring; active travel is deletable without a date restriction.
 await page.getByRole('button',{name:'시간순 전체보기',exact:true}).click();
 await page.locator('.home-archive-items summary').click();
 const deleteArchived=page.locator('.home-archive-row').filter({hasText:'가상 보관'}).getByRole('button',{name:'여행 영구 삭제'});
 dialogAnswers=[true,true];await deleteArchived.click();await page.waitForFunction(()=>globalThis.deletionCalls.length===3);
 await page.waitForFunction(()=>!document.querySelector('.home-archive-row'));
 await page.getByRole('button',{name:'← 여행 요약',exact:true}).click();
 await page.evaluate(async()=>{setCurrentTrip();await view.refresh();});
 await page.locator('[data-preview-trip=next]').first().click();await page.locator('.dashboard-menu').waitFor();await page.getByRole('button',{name:'설정·여행관리',exact:true}).click();const deleteCurrent=page.getByRole('button',{name:'여행 영구 삭제',exact:true});
 dialogAnswers=[true,true];await deleteCurrent.click();await page.waitForFunction(()=>globalThis.deletionCalls.length===4);
 assert.deepEqual(await page.evaluate(()=>deletionCalls),['done','done','archived','next']);
 assert.deepEqual(await page.evaluate(()=>photos),[]);assert.deepEqual(errors,[]);
 console.log('PASS DELETE: completed, archived and currently traveling; two confirmations and no cover writes');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
