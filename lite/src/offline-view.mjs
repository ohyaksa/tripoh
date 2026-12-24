import {mountServiceSummaries} from './segment-service-summary.mjs';
import {mountCover,snapshotPlan} from './route-cover.mjs';
import {validKakaoPlaceUrl} from './core.mjs';
import {snapshotScopeKey} from './offline-policy.mjs';
import {mountOfflineNote} from './offline-note-ui.mjs';
import {mountOfflineExpense} from './offline-expense-ui.mjs';
// V45.2 public offline reader. Contains no server login or network data fetching.
import {readActiveOfflineSnapshot,forgetActiveOfflineSnapshot} from './offline-store.mjs';
const open=document.getElementById('openSaved'),forget=document.getElementById('forgetSaved');
const content=document.getElementById('offlineContent'),status=document.getElementById('offlineStatus');
const add=(p,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);p.append(e);return e;};
let showing=false,seq=0,timer=null,noteEditor=null,expenseEditor=null,displayed=null,reconnectPending=false;
const unsaved=()=>!!(noteEditor?.hasUnsaved()||expenseEditor?.hasUnsaved());
function hide(){noteEditor=null;expenseEditor=null;displayed=null;content.hidden=false;seq++;showing=false;clearTimeout(timer);content.replaceChildren();}
function blockedLink(){return !!(location.hash||location.search);}
function checkLink(){
 if(blockedLink()){
  hide();open.disabled=true;forget.disabled=true;
  status.textContent='초대·공유 링크는 온라인에서 확인해야 합니다. 다른 여행 자료를 자동으로 열지 않습니다. 홈 화면 아이콘으로 다시 실행하세요.';
 }else{open.disabled=false;forget.disabled=false;}
}
async function display(){
 if(unsaved()&&!confirm('기기에 저장하지 않은 변경을 취소할까요?'))return;
 noteEditor=null;expenseEditor=null;displayed=null;const stamp=++seq;content.replaceChildren();clearTimeout(timer);showing=false;
 if(blockedLink()){checkLink();return;}
 try{
  const value=await readActiveOfflineSnapshot(Date.now());
  if(stamp!==seq||blockedLink()||document.hidden)return;
  if(!value.ok){status.textContent='이용 가능한 저장 자료가 없습니다. 온라인에서 권한을 확인하고 여행 자료를 다시 준비하세요. ('+value.reason+')';return;}
  const p=value.payload;displayed=value;
  status.textContent='저장 자료 · 서버 미연결 · 마지막 확인 '+new Date(value.authorizedAt).toLocaleString('ko-KR')+' · 자료 다운로드 '+new Date(value.downloadedAt).toLocaleString('ko-KR')+' · 이용 기한 '+new Date(value.expiresAt).toLocaleString('ko-KR');
  mountCover(add(content,'div'),snapshotPlan(p.trip),{trip:p.trip});add(content,'h2',p.trip.name);add(content,'p',[p.trip.region,p.trip.routeText,p.trip.start,p.trip.end].filter(Boolean).join(' · '));
  if(value.kind==='member')mountServiceSummaries(content,p.serviceSummaries);
  add(content,'h3','일정');
  for(const row of p.schedules){const a=add(content,'article');add(a,'strong',[row.day===null?'':row.day+'일차',row.time,row.routeZone,row.routePlace,row.place].filter(Boolean).join(' · '));add(a,'p',row.category);for(const value of [row.address,row.phone,row.memo])if(value)add(a,'p',value);if(value.kind==='member'&&validKakaoPlaceUrl(row.kakaoPlaceUrl)){const l=add(a,'a','카카오맵 장소 연결 (인터넷 필요)');l.href=row.kakaoPlaceUrl;l.target='_blank';l.rel='noopener noreferrer';}}
  add(content,'h3','공지');
  for(const row of p.notices){const a=add(content,'article');add(a,'strong',row.title);add(a,'p',row.body);}
  add(content,'h3','상황별 메모');
  for(const row of p.notes??[]){const a=add(content,'article');add(a,'strong',row.topic);add(a,'p',row.memo);for(const photo of row.photos){const im=add(a,'img');im.src=photo.image;im.alt='저장된 메모 사진';}}
  add(content,'h3','사진');
  for(const row of p.photos){const a=add(content,'article');const im=add(a,'img');im.src=row.image;im.alt=row.caption||'저장된 여행 사진';add(a,'p',row.caption);}
  expenseEditor=await mountOfflineExpense(content,value,{active:()=>stamp===seq&&!blockedLink()&&!document.hidden});
  if(stamp!==seq)return;
  noteEditor=await mountOfflineNote(content,value,{active:()=>stamp===seq&&!blockedLink()&&!document.hidden});
  if(stamp!==seq)return;
  showing=true;timer=setTimeout(()=>{hide();status.textContent='오프라인 이용 기간이 끝났습니다. 온라인에서 다시 확인하세요.';},Math.max(0,value.expiresAt-Date.now()));
 }catch{if(stamp===seq){hide();status.textContent='기기 저장 자료를 읽을 수 없습니다. 온라인에서 확인하세요.';}}
}
open.onclick=()=>void display();
forget.onclick=async()=>{
 if(unsaved()&&!confirm('기기에 저장하지 않은 변경을 취소할까요?'))return;
 if(blockedLink()||!confirm('현재 기기의 저장 여행 자료만 삭제합니다. Firebase 원본 및 미전송 입력 자료는 보존됩니다. 삭제할까요?'))return;
 hide();try{await forgetActiveOfflineSnapshot();status.textContent='기기의 선택 여행 자료를 삭제했습니다.';}catch{status.textContent='기기 자료 삭제 실패. 다시 확인하세요.';}
};
window.addEventListener('storage',e=>{if(e.key==='tripoh-offline-selection-change'){hide();status.textContent='저장 자료 또는 이용자가 변경되었습니다. 다시 확인하세요.';}});
async function reconnect(){
 if(!reconnectPending||document.hidden)return;
 reconnectPending=false;
 if(blockedLink()){checkLink();return;}
 if(unsaved()){status.textContent='인터넷이 돌아왔네요! 작성 중인 기록을 먼저 기기에 저장한 뒤 온라인 화면으로 이동하세요.';return;}
 const stamp=seq;
 try{const v=await readActiveOfflineSnapshot(Date.now());if(stamp!==seq||document.hidden||blockedLink()||unsaved())return;
  if(v.ok&&v.kind==='member'){hide();location.replace('./index.html');return;}
 }catch{}
 status.textContent='인터넷 연결이 감지되었습니다. 온라인 화면에서 권한을 다시 확인하세요.';
}
window.addEventListener('online',()=>{reconnectPending=true;void reconnect();});
window.addEventListener('hashchange',checkLink);
window.addEventListener('beforeunload',e=>{if(unsaved()){e.preventDefault();e.returnValue='';}});
window.addEventListener('pagehide',hide);
document.addEventListener('visibilitychange',async()=>{if(document.hidden){if(unsaved()){content.hidden=true;status.textContent='기록을 작성 중입니다. 기기에 저장을 눌러 주세요.';}else{hide();status.textContent='저장 자료 보기 버튼을 다시 눌러 주세요.';}return;}if(content.hidden){const stamp=seq;try{const v=await readActiveOfflineSnapshot(Date.now());if(stamp!==seq)return;if(!v.ok||v.kind!=='member'||!displayed||v.generation!==displayed.generation||v.downloadedAt!==displayed.downloadedAt||snapshotScopeKey(v.scope)!==snapshotScopeKey(displayed.scope)||(noteEditor&&v.payload.noteInput!==true)||(expenseEditor&&v.payload.expenseInput!==true)||blockedLink()){hide();status.textContent='여행 자료를 다시 준비해 주세요.';}}catch{hide();}finally{content.hidden=false;}}void reconnect();});
checkLink();

