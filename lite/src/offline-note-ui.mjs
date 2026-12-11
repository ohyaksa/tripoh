// V46.5 existing guide notes: explicitly save a local draft; no network writes.
import {readActiveOfflineSnapshot} from './offline-store.mjs';
import {snapshotScopeKey} from './offline-policy.mjs';
import {enqueueDraft,listDrafts} from './offline-queue.mjs';
import {guideTopics,guideStages,validGuideKey} from './guide-notes.mjs';
import {compressImage,validImage} from './media-store.mjs';
const add=(p,t,v)=>{const e=document.createElement(t);if(v!==undefined)e.textContent=v;p.append(e);return e;};
export function noteTitle(key){const [stage,topic]=key.split('-');const stages={preOverseas:'해외여행 전날',leaveOverseas:'공항 출발 전',krDeparture:'한국 공항 출국',foreignArrival:'해외 공항 입국',overseasStay:'해외여행 중',foreignDeparture:'해외 공항 출국',krArrival:'한국 공항 입국',airportUnknown:'공항 이용 예정',preDomestic:'국내여행 전날',leaveDomestic:'집 출발 전',road:'고속도로 이동',checkin:'숙소 체크인',checkout:'숙소 체크아웃',domesticStay:'국내여행 중',returnHome:'귀가·마무리'};return (stages[stage]??stage)+' · '+(guideTopics(stage).find(x=>x.id===topic)?.label??topic);}
const eligible=n=>validGuideKey(n.topic)&&Number.isSafeInteger(n.rev)&&n.rev>=1&&n.rev<2147483647&&n.photos.every(p=>validImage(p,true));
// Missing notes can be created only in known trip-scope topics. A present but
// malformed note must never be mistaken for an empty server record.
export function editableOfflineNotes(payload){
 const present=payload.notes??[],result=present.filter(eligible);
 const domestic=['preDomestic','leaveDomestic','road','checkin','checkout','domesticStay','returnHome'];
 const overseas=['preOverseas','leaveOverseas','krDeparture','foreignArrival','overseasStay','foreignDeparture','krArrival','airportUnknown'];
 const stages=['domestic','kr'].includes(payload.trip.scope)?domestic:['overseas','global'].includes(payload.trip.scope)?overseas:[];
 for(const stage of guideStages.filter(s=>stages.includes(s)))for(const topic of guideTopics(stage)){
  const key=stage+'-'+topic.id;
  if(!present.some(n=>n.topic===key))result.push({topic:key,rev:0,memo:'',photos:[],checked:false});
 }
 return result;
}
export async function mountOfflineNote(root,value,{active=()=>true}={}){
 if(value.kind!=='member'||!value.scope||value.payload.noteInput!==true)return;
 const notes=editableOfflineNotes(value.payload);
 if(!notes.length)return;
 const d=add(root,'details');add(d,'summary','메모·사진 작성 · 기기 저장');
 const help=add(d,'details');add(help,'summary','어떻게 저장하나요?');
 add(help,'p','내 여행 수첩에 먼저 적는다고 생각하세요. 기기에 저장을 누르면 인터넷이 없어도 기록을 보관합니다. 나중에 같은 계정으로 로그인하여 여행 기록에 추가할 수 있습니다. 화면을 닫기 전에 꼭 기기에 저장하세요.');
 add(help,'p','초대 참가자에게 공개될 수 있는 메모입니다. 여권번호, 카드번호, 인증 QR 등 개인 정보는 넣지 마세요.');
 const f=add(d,'form'),select=add(f,'select');select.setAttribute('aria-label','오프라인 메모 항목');
 for(const n of notes){const o=add(select,'option',noteTitle(n.topic)+(n.rev===0?' · 새 메모':''));o.value=n.topic;}
 const memo=add(f,'textarea');memo.maxLength=2000;memo.rows=4;memo.setAttribute('aria-label','오프라인 상황 메모');
 const label=add(f,'label'),checked=add(label,'input');checked.type='checkbox';checked.setAttribute('aria-label','오프라인 공용 정보 확인');label.append(document.createTextNode(' 공용 정보 확인 완료'));
 const strip=add(f,'div'),files=add(f,'input');files.type='file';files.accept='image/*';files.multiple=true;files.setAttribute('aria-label','오프라인 메모 사진 추가');
 const save=add(f,'button','메모 기기에 저장');save.type='submit';const status=add(d,'p');status.setAttribute('role','status');const out=add(d,'div');
 let busy=false,dirty=false,key='',photos=[],opId=crypto.randomUUID();
 const live=()=>active()&&d.isConnected;
 const guard=async()=>{
  if(!live())throw Error('여행 화면을 다시 열어 주세요.');
  const v=await readActiveOfflineSnapshot(Date.now());
  if(!v.ok||v.kind!=='member'||v.payload.noteInput!==true||v.generation!==value.generation||v.downloadedAt!==value.downloadedAt||snapshotScopeKey(v.scope)!==snapshotScopeKey(value.scope)||!live())throw Error('여행 자료를 다시 준비해 주세요.');
  return v;
 };
 function draw(){strip.replaceChildren();photos.forEach((p,i)=>{const cell=add(strip,'div'),img=add(cell,'img');img.src=p.image;img.alt='메모 사진 '+(i+1);const b=add(cell,'button','사진 제거');b.type='button';b.disabled=busy;b.onclick=()=>{if(!busy&&live()){photos.splice(i,1);dirty=true;draw();}};});files.disabled=busy||photos.length>=3;}
 function lock(v){busy=v;select.disabled=v;memo.disabled=v;checked.disabled=v;save.disabled=v;draw();}
 function load(){const n=notes.find(n=>n.topic===select.value);key=n.topic;memo.value=n.memo;checked.checked=n.checked===true;photos=n.photos.map(p=>({...p}));dirty=false;opId=crypto.randomUUID();draw();}
 select.onchange=()=>{if(busy||dirty&&!confirm('기기에 저장하지 않은 변경을 취소할까요?')){select.value=key;return;}load();};
 memo.oninput=checked.onchange=()=>{dirty=true;};
 files.onchange=async()=>{const chosen=[...files.files];files.value='';if(busy||!live())return;if(chosen.length+photos.length>3){status.textContent='사진은 최대 3장까지 담을 수 있습니다.';return;}lock(true);try{await guard();const next=await Promise.all(chosen.map(file=>compressImage(file,true)));await guard();photos.push(...next);dirty=true;status.textContent='사진 준비 완료 · 메모 기기에 저장을 눌러 주세요.';}catch(e){status.textContent=e.message;}finally{lock(false);}};
 async function refresh(){const v=await guard();const rows=await listDrafts(v.scope);if(!live())return;out.replaceChildren();for(const row of rows.filter(x=>x.kind==='guide-note-edit'&&x.state!=='discarded')){const a=add(out,'article');add(a,'strong',noteTitle(row.recordId));add(a,'p',row.payload.memo);add(a,'small','사진 '+row.payload.photos.length+'장 · '+(row.state==='confirmed'?'저장 확인 완료':row.state==='queued'?'기기에 보관 중':'저장 확인 또는 검토 필요'));}}
 f.onsubmit=async e=>{e.preventDefault();if(busy||!live())return;lock(true);try{const v=await guard(),n=editableOfflineNotes(v.payload).find(x=>x.topic===key);if(!n||n.rev!==notes.find(x=>x.topic===key)?.rev)throw Error('메모를 다시 확인해 주세요.');if(n.rev===0&&!memo.value.trim()&&!photos.length&&!checked.checked)throw Error('메모나 사진을 먼저 담아 주세요.');await enqueueDraft(v.scope,{kind:'guide-note-edit',recordId:key,baseRev:n.rev,payload:{memo:memo.value,photos,checked:checked.checked}},{opId});dirty=false;status.textContent='메모 기기 저장 완료 · 나중에 여행 기록에 추가하세요.';await refresh();}catch(e){status.textContent=e.message;}finally{lock(false);}};
 load();try{await refresh();}catch(e){status.textContent=e.message;}
 return {hasUnsaved:()=>dirty||busy};
}
