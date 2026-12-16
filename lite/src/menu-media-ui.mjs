import {mountWonInput,readWon,setWon,normalizeWonFields} from './money-input.mjs';
import {compactAction,iconButton} from './ui-icons.mjs';
import {orderTotals} from './menu-store.mjs';
import {compressImage,recentImages} from './media-store.mjs';
const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e;};
const money=n=>Number(n).toLocaleString('ko-KR')+'원';
function button(p,label,fn,error,active){const b=add(p,'button',label);b.type='button';compactAction(b,label);b.onclick=async()=>{if(!active())return;b.disabled=true;try{await fn();}catch(e){if(active())error(e);}finally{b.disabled=false;}};return b;}
export function mountMenu({root,api,member,tripId,schedule,roster=[],error,active,readOnly=false}){
 const master=member.role==='master',mid=master?'master':member.memberId,store=api.menus,s=schedule.id;
 const d=add(root,'details');add(d,'summary',readOnly?'보관된 메뉴 주문 · 조회 전용':'식당·카페 메뉴 주문');const out=add(d,'div');let seq=0,selectedOrderer=mid,busy=false;const baseChoices=master?[...(member.masterParticipates===true?[{id:'master',name:'마스터'}]:[]),...roster.filter(m=>m.active===true&&/^[a-f0-9]{48}$/.test(m.memberId??'')).map(m=>({id:m.memberId,name:m.name,email:m.email}))]:[{id:mid,name:member.name||'본인'}];
 async function load(){const stamp=++seq;out.replaceChildren();add(out,'p','주문 조회 중');const m=await store.load(tripId,s);if(!active()||!d.isConnected||!d.open||stamp!==seq)return;render(m);}
 function render(m){out.replaceChildren();const inputs=[];const choices=[...baseChoices,...(master?m?.guests??[]:[])];
  if(!m){add(out,'p','메뉴판이 없습니다.');if(master&&!readOnly)button(out,'메뉴판 만들기',async()=>{await store.setOpen(tripId,s,true);await load();},error,active);return;}
  add(out,'strong',readOnly?'보관 기록 · 주문 변경 불가':m.open?'주문 가능':'주문 마감');
  if(master&&!readOnly)button(out,m.open?'주문 마감':'주문 재개',async()=>{await store.setOpen(tripId,s,!m.open);await load();},error,active);
  if(master&&m.open&&!readOnly){const f=add(out,'form');const name=add(f,'input');name.placeholder='메뉴명';name.required=true;name.maxLength=100;const price=add(f,'input');price.required=true;mountWonInput(price);price.placeholder='가격(원)';const save=add(f,'button','메뉴 추가');save.type='submit';f.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{if(active()){await store.addItem(tripId,s,{name:name.value,price:String(readWon(price))});await load();}}catch(e){if(active())error(e);}finally{save.disabled=false;}};}
  if(!choices.some(c=>c.id===selectedOrderer))selectedOrderer=choices[0]?.id??'';const orderer=choices.find(c=>c.id===selectedOrderer);if(master){const label=add(out,'label','주문자 선택');const select=add(label,'select');select.setAttribute('aria-label','주문자 선택');for(const c of choices){const o=add(select,'option',c.name+(choices.filter(x=>x.name===c.name).length>1?' · '+c.id.slice(0,6):''));o.value=c.id;}select.value=selectedOrderer;select.onchange=()=>{if(busy||inputs.some(x=>x.q.value!==x.initial)&&!confirm('저장하지 않은 수량 변경을 취소하고 주문자를 바꿀까요?')){select.value=selectedOrderer;return;}selectedOrderer=select.value;render(m);};}else add(out,'p','주문자: '+orderer.name);
  const v=orderTotals(m.items);for(const i of v.rows){const a=add(out,'article');add(a,'strong',i.name+' · '+money(i.price)+(i.enabled?'':' · 판매 종료'));add(a,'p','전체 '+i.count+'개 / '+money(i.amount));for(const o of i.orders.filter(o=>o.qty>0))add(a,'small',o.name+(String(o.id).startsWith('guest:')?' (초대)':'')+' '+o.qty+'개');
   if(m.open&&i.enabled&&!readOnly&&orderer){const qty=add(a,'div');qty.className='qty-controls compact-order';const minus=add(qty,'button','−');minus.type='button';minus.setAttribute('aria-label',i.name+' 수량 감소');const q=add(qty,'input');q.type='number';q.min='0';q.max='99';q.step='1';q.value=String(i.orders.find(o=>o.id===selectedOrderer)?.qty??0);inputs.push({q,initial:q.value});
    const markOrder=()=>{qty.dataset.orderDirty=String(inputs.some(x=>x.q===q&&x.initial!==q.value));};
    q.addEventListener('input',markOrder);q.setAttribute('aria-label','내 주문 수량');const plus=add(qty,'button','+');plus.type='button';plus.setAttribute('aria-label',i.name+' 수량 증가');const step=n=>{q.value=String(Math.max(0,Math.min(99,(Math.trunc(Number(q.value))||0)+n)));markOrder();};minus.onclick=()=>step(-1);plus.onclick=()=>step(1);const saveOrder=button(qty,'저장',async()=>{if(busy)return;if(inputs.some(x=>x.q!==q&&x.q.value!==x.initial)&&!confirm('다른 메뉴의 미저장 수량 변경은 취소됩니다. 이 메뉴만 저장할까요?'))return;busy=true;try{await store.saveOrder(tripId,s,i.id,q.value,master&&orderer.id!=='master'?(orderer.guest?{id:orderer.id,token:orderer.token,guest:true}:{id:orderer.id,email:orderer.email}):null);await load();}finally{busy=false;}},error,active);saveOrder.setAttribute('aria-label',master?'선택한 주문자 저장':'내 주문 저장');saveOrder.classList.add('order-save');
    if(master)button(a,'판매 종료',async()=>{if(confirm('기존 주문은 보존하고 추가 주문만 차단합니다.')){await store.disableItem(tripId,s,i.id);await load();}},error,active);}
  }
  if(!master&&m.includesGuests===false)add(out,'small','등록 회원 주문 합계입니다. 초대 참여자까지 포함한 전체 주문은 마스터 화면에서 확인합니다.');
  add(out,'h4','개인별 합계');for(const p of v.people.filter(p=>p.qty>0)){const a=add(out,'article');add(a,'strong',p.name+(String(p.id).startsWith('guest:')?' (초대)':'')+' · '+p.qty+'개 / '+money(p.amount));for(const i of v.rows){const q=i.orders.find(o=>o.id===p.id)?.qty??0;if(q>0)add(a,'small',i.name+' '+q+'개 · '+money(q*i.price));}}add(out,'strong','전체 '+v.qty+'개 / '+money(v.total));
 }
 d.ontoggle=()=>{if(d.open)load().catch(e=>{if(active())error(e)});else{seq++;out.replaceChildren();}};
}
// Legacy V1.5-style lightbox. Only already-authorized, already-loaded images are displayed.
export function openPhotoGallery(rows,index=0){
 if(!rows.length)return;const d=document.createElement('dialog');d.className='photo-lightbox';d.setAttribute('aria-label','여행 사진 확대');document.body.append(d);let i=Math.max(0,Math.min(rows.length-1,index));
 const top=add(d,'div');top.className='photo-lightbox-top';const count=add(top,'strong');const close=add(top,'button','닫기 ×');close.type='button';iconButton(close,'close','닫기 ×');close.onclick=()=>d.close();
 const body=add(d,'div');body.className='photo-lightbox-body';const left=add(body,'button','‹');left.type='button';iconButton(left,'left','이전 사진');const im=add(body,'img');im.alt='여행 사진 확대';const right=add(body,'button','›');right.type='button';iconButton(right,'right','다음 사진');
 const show=()=>{im.src=rows[i].image;count.textContent=(i+1)+' / '+rows.length;left.disabled=right.disabled=rows.length<2;};left.onclick=()=>{i=(i+rows.length-1)%rows.length;show();};right.onclick=()=>{i=(i+1)%rows.length;show();};d.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')left.click();else if(e.key==='ArrowRight')right.click();});d.addEventListener('close',()=>d.remove(),{once:true});d.onclick=e=>{if(e.target===d)d.close();};show();d.showModal();
}
function renderPhotoStrip(root,rows){root.replaceChildren();if(!rows.length)return;root.className='photo-strip';for(const [i,p] of rows.slice(0,3).entries()){const b=add(root,'button');b.type='button';b.setAttribute('aria-label','여행 사진 '+(i+1)+' 확대');const im=add(b,'img');im.src=p.image;im.alt='여행 사진 '+(i+1);im.loading='lazy';b.onclick=()=>openPhotoGallery(rows,i);}}
const previewTargets=new WeakMap();let photoObserver=null;
function observePhoto(root,fn){if(typeof IntersectionObserver!=='function'){fn();return;}if(!photoObserver)photoObserver=new IntersectionObserver(entries=>{for(const e of entries){if(e.isIntersecting||!e.target.isConnected){photoObserver.unobserve(e.target);const task=previewTargets.get(e.target);previewTargets.delete(e.target);if(e.isIntersecting&&e.target.isConnected)task?.();}}},{rootMargin:'120px'});previewTargets.set(root,fn);photoObserver.observe(root);}
// A UI read deadline does not cancel Firestore; late responses cannot replace a newer view.
export async function mediaReadDeadline(read,ms=12000){
 let timer;try{return await Promise.race([Promise.resolve().then(read),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('서버 응답이 지연되었습니다. 연결을 확인하고 다시 조회하세요.'),{code:'media/read-timeout'})),ms);})]);}finally{clearTimeout(timer);}
}
export function mountMedia({root,api,tripId,key,receipt=false,writable,error,active,readTimeoutMs=12000,inlinePreview=false,photoMode='expanded',headerPreview=null}){
 const store=api.media,max=receipt?3:5,strip=inlinePreview&&!receipt&&!headerPreview?add(root,'div'):null,d=add(root,'details');add(d,'summary',receipt?'영수증 (최대 3장)':photoMode==='hide'?'여행 사진 관리 · 직접 열기':'여행 사진 (최대 5장)');const out=add(d,'div');let seq=0;
 const visible=()=>active()&&d.isConnected&&d.open;let previewVersion=0;
 const renderHeader=rows=>{if(!headerPreview||!headerPreview.isConnected)return;headerPreview.replaceChildren();if(!rows.length)return;const first=[...rows].sort((a,b)=>Number(a.id)-Number(b.id))[0],index=rows.indexOf(first);const b=add(headerPreview,'button');b.type='button';b.className='schedule-first-photo';b.setAttribute('aria-label','첫 일정 사진 확대');const im=add(b,'img');im.src=first.image;im.alt='첫 일정 사진';im.loading='lazy';b.onclick=()=>{if(active()&&headerPreview.isConnected)openPhotoGallery(rows,index);};};
 if(headerPreview&&photoMode!=='hide'&&store?.list)observePhoto(headerPreview.parentElement,async()=>{const v=++previewVersion;try{const rows=await mediaReadDeadline(()=>store.list(tripId,key,false),readTimeoutMs);if(active()&&headerPreview.isConnected&&v===previewVersion)renderHeader(recentImages(rows));}catch{if(active()&&headerPreview.isConnected&&v===previewVersion)headerPreview.replaceChildren();}});
 if(strip&&store?.list)observePhoto(strip,async()=>{const v=++previewVersion;try{const rows=await mediaReadDeadline(()=>store.list(tripId,key,false),readTimeoutMs);if(active()&&strip.isConnected&&v===previewVersion)renderPhotoStrip(strip,recentImages(rows));}catch(e){if(active()&&strip.isConnected&&v===previewVersion){strip.replaceChildren();add(strip,'small','사진은 아래에서 다시 조회할 수 있습니다.');}}});
 async function load({savedSlot=null}={}){const stamp=++seq;out.replaceChildren();const loading=add(out,'p',savedSlot?savedSlot+'번 슬롯 저장 응답 성공 · 이미지 조회 중':'이미지 조회 중');loading.setAttribute('role','status');let rows;
  try{rows=await mediaReadDeadline(()=>store.list(tripId,key,receipt),readTimeoutMs);}
  catch(e){if(!visible()||stamp!==seq)return;out.replaceChildren();const line=add(out,'p',(savedSlot?savedSlot+'번 슬롯 저장 응답 성공 · ':'')+'이미지 조회 실패: '+(e.code?e.code+' · ':'')+(e.message||String(e)));line.setAttribute('role','status');line.style.color='#a32626';add(out,'small','기존 사진을 보호하기 위해 조회 성공 전에는 추가·교체·삭제하지 않습니다.');button(out,'이미지 다시 조회',()=>load({savedSlot}),error,visible);return;}
  if(!visible()||stamp!==seq)return;out.replaceChildren();const waiting=store.pendingSlots?.(tripId,key,receipt)??[];if(waiting.length){const line=add(out,'p',waiting.map(x=>x.slot+'번 슬롯 '+(x.stage==='auth'?'인증 확인':'서버 저장')+' 응답 대기 중').join(' / '));line.setAttribute('role','status');button(out,'저장 상태 다시 조회',()=>load(),error,visible);}if(savedSlot){const line=add(out,'p',rows.some(x=>x.id===savedSlot)?savedSlot+'번 슬롯 저장 및 조회 완료':savedSlot+'번 슬롯 저장 응답 성공 · 조회 목록에서 확인되지 않음');line.setAttribute('role','status');}
  const ordered=recentImages(rows);if(strip||headerPreview){previewVersion++;if(strip)renderPhotoStrip(strip,ordered);if(headerPreview&&photoMode!=='hide')renderHeader(ordered);}
  const thumbnails=add(out,'div');thumbnails.style.cssText='display:flex;gap:6px;overflow-x:auto';const gallery=add(out,'div');let idx=0;const image=add(gallery,'img');image.style.cssText='display:block;max-width:100%;max-height:65vh;object-fit:contain';image.alt=receipt?'영수증 압축 이미지':'여행 사진';
  const info=add(gallery,'small');const show=()=>{const p=ordered[idx];if(!p){gallery.hidden=true;return;}image.src=p.image;info.textContent=(idx+1)+' / '+ordered.length+' · 슬롯 '+p.id;};show();
  for(const [i,p] of ordered.slice(0,3).entries()){const b=add(thumbnails,'button');b.type='button';b.style.cssText='padding:2px;min-width:64px;background:white';b.setAttribute('aria-label','사진 '+(i+1)+' 확대');const im=add(b,'img');im.src=p.image;im.alt='사진 '+(i+1);im.style.cssText='width:64px;height:64px;object-fit:cover;display:block';b.onclick=()=>{idx=i;show();if(!receipt)openPhotoGallery(ordered,i);};}
  if(ordered.length>1){button(gallery,'이전',()=>{idx=(idx+ordered.length-1)%ordered.length;show()},error,active);button(gallery,'다음',()=>{idx=(idx+1)%ordered.length;show()},error,active);}
  if(writable&&ordered.length&&!waiting.length)button(gallery,'표시 이미지 삭제',async()=>{if(confirm('이미지를 삭제할까요?')){await store.remove(tripId,key,ordered[idx].id,receipt);await load();}},error,active);
  if(!rows.length)add(out,'p','등록된 이미지 없음');
  if(!writable||waiting.length)return;
  const controls=add(out,'div');const infoLine=add(controls,'p','이미지를 선택한 뒤 압축본 저장을 누르세요.');infoLine.setAttribute('role','status');
  const slot=add(controls,'select');slot.setAttribute('aria-label','저장할 이미지 슬롯');for(let i=1;i<=max;i++){const o=add(slot,'option',String(i)+'번 '+(rows.some(x=>x.id===String(i))?'교체':'빈 슬롯'));o.value=String(i);}const free=Array.from({length:max},(_,i)=>String(i+1)).find(i=>!rows.some(x=>x.id===i));if(free)slot.value=free;
  const input=add(controls,'input');input.type='file';input.accept='image/*';input.setAttribute('aria-label','저장할 이미지 파일');
  const save=add(controls,'button','압축본 저장');save.type='button';save.disabled=true;
  const preview=add(out,'img');preview.style.cssText='display:block;max-width:100%;max-height:65vh;object-fit:contain';preview.alt='압축 결과 미리보기';preview.hidden=true;let pending=null,request=0,busy=false;
  const current=()=>visible()&&stamp===seq;
  const notice=(s,fail=false)=>{infoLine.textContent=s;infoLine.style.color=fail?'#a32626':'';};
  const ready=()=>{save.disabled=!pending||busy;slot.disabled=busy;input.disabled=busy;};
  slot.onchange=()=>{if(pending&&!busy)notice(slot.value+'번 슬롯에 저장할 준비가 되었습니다.');};
  save.onclick=async()=>{if(!current()||busy||!pending)return;const target=slot.value,value=pending;if(rows.some(x=>x.id===target)&&!confirm('기존 '+target+'번 슬롯 사진을 교체할까요?'))return;if(receipt&&!confirm('압축본에서 영수증 글자가 읽히는지 확인하셨습니까?'))return;busy=true;ready();notice(target+'번 슬롯 서버 저장 중…');let written=false,stage='auth';const label=()=>stage==='auth'?'인증 확인':'서버 저장';const size=Math.ceil(value.image.length/1024)+'KiB 전송 데이터';const slow=setTimeout(()=>{if(current())notice(target+'번 슬롯 '+label()+' 응답 대기 중 · '+size+' · 중복 저장하지 마세요.');},12000);
   try{await store.save(tripId,key,target,value,receipt,{onStage:s=>{stage=s;if(current()&&s!=='ack')notice(target+'번 슬롯 '+label()+' 중 · '+size);}});written=true;if(!current())return;await load({savedSlot:target});}
   catch(e){if(!active()||!d.open)return;const message=(e.code?e.code+' · ':'')+(e.message||String(e));if(written){out.replaceChildren();const line=add(out,'p',target+'번 슬롯 저장 응답 성공 · 조회 실패: '+message);line.setAttribute('role','status');button(out,'이미지 다시 조회',()=>load({savedSlot:target}),error,visible);}else if(current()){notice(target+'번 슬롯 저장 실패: '+message,true);error(e);}}
   finally{clearTimeout(slow);busy=false;if(current())ready();}
  };
  input.onchange=async()=>{const n=++request;pending=null;save.disabled=true;preview.hidden=true;try{const file=input.files[0];if(!file){notice('이미지를 선택하세요.');return;}notice('이미지 압축 중…');const compressed=await compressImage(file,receipt);if(!current()||n!==request)return;pending=compressed;preview.src=pending.image;preview.hidden=false;notice(slot.value+'번 슬롯에 저장할 준비가 되었습니다. 압축본 저장을 누르세요.');ready();}catch(e){if(current()&&n===request){notice('이미지 압축 실패: '+(e.message||String(e)),true);error(e);}}};

 }
 d.ontoggle=()=>{if(visible())load().catch(e=>{if(visible()){out.replaceChildren();add(out,'p','이미지 화면 오류: '+(e.message||String(e)));button(out,'이미지 다시 조회',()=>load(),error,visible);}});else{seq++;out.replaceChildren();}};
 return d;
}
