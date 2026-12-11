import {compactAction} from './ui-icons.mjs';
import {representativeIds,inMemberGroup} from './core.mjs';
import {validImage,compressImage} from './media-store.mjs';
const topics=Object.freeze({
 preOverseas:['documents','flight','insurance','sim','exchange','transport','luggage'],leaveOverseas:['transport','valet','flight','luggage'],krDeparture:['dutyfree','lounge','sim','valet','exchange','flight','transport'],foreignArrival:['immigration','sim','exchange','transport','hotel'],overseasStay:['transport','food','shopping','hotel','safety','exchange'],foreignDeparture:['flight','dutyfree','taxrefund','transport','luggage','exchange'],krArrival:['customs','valet','transport','luggage'],airportUnknown:['flight','transport','lounge','luggage'],preDomestic:['hotel','transport','luggage'],leaveDomestic:['transport','luggage','home'],road:['transport','rest','fuel'],checkin:['hotel','parking','meal'],checkout:['hotel','parking','payment','luggage'],domesticStay:['transport','food','shopping','hotel'],returnHome:['transport','payment','home','luggage']
});
const labels=Object.freeze({documents:'여권·입국서류',flight:'항공편·탑승',insurance:'보험',sim:'유심·eSIM·로밍',exchange:'환전·ATM',transport:'교통',luggage:'수하물·준비물',valet:'발레·주차대행',dutyfree:'면세품 수령',lounge:'라운지',immigration:'입국심사',hotel:'숙소',food:'식당',shopping:'쇼핑',safety:'안전',taxrefund:'세금 환급',customs:'세관 신고',home:'집·귀가',rest:'휴게소',fuel:'주유·충전',parking:'주차',meal:'조식·식사',payment:'결제·정산',other:'추가 정보'});
export const guideTopics=stage=>[...(topics[stage]??[]),'other'].map(id=>({id,label:labels[id]}));
export const guideStages=Object.keys(topics);
export function validGuideKey(key){if(typeof key!=='string')return false;const [stage,topic,...extra]=key.split('-');return !extra.length&&Object.hasOwn(topics,stage)&&guideTopics(stage).some(x=>x.id===topic);}
export function guideNoteData(d){if(typeof d?.memo!=='string'||d.memo.length>2000||!Array.isArray(d.photos)||d.photos.length>3||!Number.isSafeInteger(d.rev)||d.rev<1||d.rev>2147483647)throw Error('메모·사진 규격 확인');const photos=d.photos.map(p=>{if(!validImage(p,true)||Object.keys(p).length!==3||!['image','width','height'].every(k=>Object.hasOwn(p,k)))throw Error('사진 규격 확인');return {image:p.image,width:p.width,height:p.height};});const out={memo:d.memo,photos,rev:d.rev};if(Object.hasOwn(d,'published')){if(typeof d.published!=='boolean')throw Error('공유 상태 확인');out.published=d.published;}if(Object.hasOwn(d,'checked')){if(typeof d.checked!=='boolean')throw Error('공용 확인 상태 오류');out.checked=d.checked;}return out;}
export function canWriteGuide(member,group){return member?.role==='master'||(member?.role==='member'&&member.memberId&&representativeIds(group).includes(member.memberId));}
export async function syncGuideNote({db,f},tripId,key,data){
 if(!data.published)return {failed:0,updated:0};
 const trip=await db.getDocFromServer(db.doc(f,'trips',tripId));if(!trip.exists()||trip.data().archived===true)throw Error('공유 여행 없음');const epoch=trip.data().shareEpoch??0;const links=await db.getDocsFromServer(db.query(db.collection(f,'shareRegistry'),db.where('tripId','==',tripId)));let failed=0,updated=0;
 for(const row of links.docs){if(row.data().epoch!==epoch)continue;try{const root=await db.getDocFromServer(db.doc(f,'sharedTrips',row.id));if(!root.exists()||root.data().active!==true||root.data().schema!==2)continue;await db.setDoc(db.doc(f,'sharedTrips',row.id,'guideNotes',key),data);updated++;}catch{failed++;}}
 return {failed,updated};
}
const offlineError=(message,code)=>Object.assign(Error(message),{code});
const sameNoteContent=(a,b)=>a.rev===b.rev&&a.memo===b.memo&&JSON.stringify(a.photos)===JSON.stringify(b.photos)&&(b.checked===undefined||a.checked===b.checked);
export function createGuideNotes({db,f,session}){
 const ref=(t,k)=>{if(!/^[A-Za-z0-9_-]{1,128}$/.test(t)||!validGuideKey(k))throw Error('여행 안내 항목 확인');return db.doc(f,'trips',t,'guideNotes',k);};
 return {async list(t,stage=null){await session();if(!/^[A-Za-z0-9_-]{1,128}$/.test(t)||stage!==null&&!guideStages.includes(stage))throw Error('안내 자료 범위 확인');const col=db.collection(f,'trips',t,'guideNotes');const q=stage===null?col:db.query(col,db.orderBy(db.documentId()),db.startAt(stage+'-'),db.endAt(stage+'-\uf8ff'));const rows=await db.getDocsFromServer(q);return rows.docs.filter(x=>validGuideKey(x.id)).map(x=>({id:x.id,...guideNoteData(x.data())}));},async read(t,k){await session();const row=await db.getDocFromServer(ref(t,k));return row.exists()?guideNoteData(row.data()):{memo:'',photos:[],rev:0};},
 async save(t,k,memo,photos,rev,checked){const u=await session(),trip=await db.getDocFromServer(db.doc(f,'trips',t));if(!trip.exists())throw Error('여행 없음');const group=await db.getDocFromServer(db.doc(f,'groups',trip.data().groupId));if(!canWriteGuide(u,group.data()))throw Error('마스터 또는 해당 그룹대표만 수정할 수 있습니다.');const r=ref(t,k);const d=await db.runTransaction(f,async tx=>{const old=await tx.get(r);if((old.exists()?old.data().rev:0)!==rev)throw Error('다른 기기에서 메모를 수정했습니다. 다시 조회하세요.');const next=guideNoteData({memo,photos,rev:rev+1,published:u.role!=='master'||group.data()?.masterParticipates===true||old.data()?.published===true,...(checked!==undefined?{checked}:old.data()?.checked!==undefined?{checked:old.data().checked}:{})});tx.set(r,next);return next;});let failed=0,updated=0;try{({failed,updated}=await syncGuideNote({db,f},t,k,d));}catch{failed=1;}return {...d,syncFailed:failed,syncUpdated:updated};},
 // Offline edit: the existing trip/group/note transaction remains the authority.
 // Identical content at the expected next revision confirms content, not authorship.
 async offlineWriteAllowed(t,expectedUid){
  const u=await session();if(u.uid!==expectedUid)return false;
  const trip=await db.getDocFromServer(db.doc(f,'trips',t));if(!trip.exists()||trip.data().archived===true)return false;
  const v=trip.data();if(v.status==='여행완료'&&u.role!=='master')return false;
  const group=await db.getDocFromServer(db.doc(f,'groups',v.groupId));
  return group.exists()&&canWriteGuide(u,group.data())&&(u.role==='master'||inMemberGroup(u,v.groupId));
 },
 async syncOfflineNote(t,k,input,baseRev,expectedUid,{verifyOnly=false,allowPublish=false}={}){
  if(!Number.isSafeInteger(baseRev)||baseRev<0||baseRev>=2147483647)throw offlineError('메모 수정 기준을 확인하세요.','conflict');
  const desired=guideNoteData({memo:input?.memo,photos:input?.photos,rev:baseRev+1,...(input?.checked!==undefined?{checked:input.checked}:{})});
  const u=await session();
  if(!expectedUid||u.uid!==expectedUid||!['master','member'].includes(u.role))throw offlineError('같은 계정으로 로그인해 주세요.','permission-denied');
  const r=ref(t,k),tripRef=db.doc(f,'trips',t);
  async function access(get){
   const trip=await get(tripRef);
   if(!trip.exists()||trip.data().archived===true)throw offlineError('여행 이용 권한을 확인해 주세요.','permission-denied');
   const group=await get(db.doc(f,'groups',trip.data().groupId));
   if(!group.exists()||!canWriteGuide(u,group.data())||(u.role!=='master'&&!inMemberGroup(u,trip.data().groupId)))throw offlineError('마스터 또는 해당 그룹대표만 수정할 수 있습니다.','permission-denied');
   return {trip:trip.data(),group:group.data()};
  }
  if(verifyOnly){
   await access(r=>db.getDocFromServer(r));
   const old=await db.getDocFromServer(r);
   if(!old.exists()||(old.data().rev===baseRev))return {status:'missing',recordId:k};
   const current=guideNoteData(old.data());
   if(!sameNoteContent(current,desired))throw offlineError('다른 변경이 있습니다. 기존 메모를 확인해 주세요.','conflict');
   return {status:'confirmed',recordId:k,sharePending:current.published===true};
  }
  const next=await db.runTransaction(f,async tx=>{
   const {trip,group}=await access(r=>tx.get(r));
   const old=await tx.get(r);
   if(trip.status==='여행완료'&&u.role!=='master')throw offlineError('완료된 여행은 수정할 수 없습니다.','failed-precondition');
   if((old.exists()?old.data().rev:0)!==baseRev)throw offlineError('다른 기기에서 메모를 수정했습니다. 기존 기록은 그대로 둡니다.','conflict');
   const published=u.role!=='master'||group.masterParticipates===true||old.data()?.published===true;
   if(published&&!allowPublish)throw offlineError('초대 참가자에게도 보일 수 있는 메모입니다. 공유 동의가 필요합니다.','publication-consent');
   const d=guideNoteData({...desired,published,...(desired.checked===undefined&&old.data()?.checked!==undefined?{checked:old.data().checked}:{})});
   tx.set(r,d);return d;
  });
  // Once a transaction resolves, any failed read is uncertain rather than a failed write.
  let current;
  try{const saved=await db.getDocFromServer(r);if(!saved.exists())throw Error('missing');current=guideNoteData(saved.data());}
  catch{throw offlineError('메모 저장 결과를 아직 확인하지 못했습니다.','unavailable');}
  if(JSON.stringify(current)!==JSON.stringify(next))throw offlineError('저장 이후 메모가 변경되었습니다. 확인이 필요합니다.','conflict');
  let sharePending=false;
  if(next.published){try{const result=await syncGuideNote({db,f},t,k,next);sharePending=result.failed>0;}catch{sharePending=true;}}
  return {status:'confirmed',recordId:k,sharePending};
 },
 async retryShare(t,k){const u=await session(),trip=await db.getDocFromServer(db.doc(f,'trips',t));if(!trip.exists())throw Error('여행 없음');const group=await db.getDocFromServer(db.doc(f,'groups',trip.data().groupId));if(!canWriteGuide(u,group.data()))throw Error('공유 갱신 권한 없음');const row=await db.getDocFromServer(ref(t,k));return row.exists()?syncGuideNote({db,f},t,k,guideNoteData(row.data())):{failed:0};}};
}
const add=(p,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;p.append(e);return e;};
const btn=(p,text,fn)=>{const b=add(p,'button',text);b.type='button';compactAction(b,text);b.onclick=fn;return b;};
// One compact form per situation/topic. Data loads only on explicit opening.
export function mountGuideNotes(root,{trip,api,member,stage,active=()=>root.isConnected,readOnly=false}){
 if(!api?.guideNotes)return null;
 const d=add(root,'details');d.className='guide-notes';const heading=add(d,'summary','추가 정보 · 메모·사진');const topic=add(d,'select');topic.setAttribute('aria-label','안내 메모 항목');const info=add(d,'small','여행 그룹 공용 · 그룹대표 작성 정보는 공유 링크에서도 읽을 수 있습니다. 이름 외 개인정보(개인 전화·카드·주민번호·여권번호·인증 QR)는 메모나 사진에 넣지 마세요.');
 const out=add(d,'div');let key='',seq=0,dirty=false,busy=false,priorStage='',priorTopic='';
 const totals=new Map(),inflight=new Map();let countSeq=0;const writable=(member.role==='master'||member.guideRepresentative===true)&&!readOnly;const setDirty=v=>{dirty=v;d.dataset.guideDirty=String(v);};const setBusy=v=>{busy=v;d.dataset.guideBusy=String(v);};
 function displayCounts(){const rows=totals.get(priorStage);const good=Array.isArray(rows);heading.textContent='추가 정보 · '+(good?'메모 '+rows.filter(x=>x.memo.trim()).length+' · 사진 '+rows.reduce((s,x)=>s+x.photos.length,0)+' · 확인 '+rows.filter(x=>x.checked===true).length:rows==='error'?'수량 미확인':'메모·사진');for(const opt of topic.options){const topicLabel=guideTopics(priorStage).find(t=>t.id===opt.value)?.label??opt.value;const row=good?rows.find(x=>x.id===priorStage+'-'+opt.value):null;opt.textContent=topicLabel+(row?' · '+(row.memo.trim()?'메모 1':'메모 0')+' / 사진 '+row.photos.length+(row.checked?' / 확인':''):'');}}
 async function counts(force=false){if(!api.guideNotes.list||!priorStage||!active()||!d.isConnected)return;const stageKey=priorStage;if(!force&&totals.has(stageKey)){displayCounts();return;}const ticket=++countSeq;let request=inflight.get(stageKey);if(force||!request){request=api.guideNotes.list(trip.id,stageKey);inflight.set(stageKey,request);}try{const rows=await request;if(!active()||!d.isConnected||ticket!==countSeq||priorStage!==stageKey)return;totals.set(stageKey,rows);displayCounts();}catch{if(active()&&ticket===countSeq&&priorStage===stageKey){totals.set(stageKey,'error');displayCounts();}}finally{if(inflight.get(stageKey)===request)inflight.delete(stageKey);}}
 function fill(){const current=stage();if(current===priorStage)return;priorStage=current;topic.replaceChildren();for(const t of guideTopics(current)){const o=add(topic,'option',t.label);o.value=t.id;}priorTopic=topic.value;displayCounts();if(root.open||d.open)void counts();}
 async function load(){if(busy||!active()||!d.open)return;fill();const k=priorStage+'-'+topic.value;if(!validGuideKey(k))return;key=k;const stamp=++seq;setDirty(false);out.replaceChildren();add(out,'small','메모 조회 중…');try{const data=await api.guideNotes.read(trip.id,k);if(!active()||stamp!==seq||!out.isConnected)return;out.replaceChildren();const f=add(out,writable?'form':'div');f.className='guide-note-form';const memo=add(f,writable?'textarea':'p');if(writable){memo.value=data.memo;memo.maxLength=2000;memo.rows=3;memo.placeholder='예약 위치·시간·참고사항';memo.setAttribute('aria-label','상황 메모');memo.oninput=()=>{setDirty(true);};}else memo.textContent=data.memo||'등록된 메모 없음';
 let checked=null;if(writable){const l=add(f,'label');checked=add(l,'input');checked.type='checkbox';checked.checked=data.checked===true;checked.setAttribute('aria-label','공용 정보 확인 완료');checked.onchange=()=>setDirty(true);l.append(document.createTextNode(' 공용 정보 확인 완료 (실제 방문 완료와 별개)'));}else add(f,'small',data.checked===true?'공용 정보 확인 완료':'공용 정보 미확인');let photos=[...data.photos];const strip=add(f,'div');strip.className='guide-photo-strip';const status=add(f,'small');status.setAttribute('role','status');
 function draw(){strip.replaceChildren();for(const [i,p] of photos.entries()){const cell=add(strip,'div');const img=add(cell,'img');img.src=p.image;img.alt='메모 사진 '+(i+1);img.onclick=()=>{const dialog=add(document.body,'dialog');const full=add(dialog,'img');full.src=p.image;full.alt=img.alt;full.style.maxWidth='90vw';full.style.maxHeight='75vh';btn(dialog,'닫기',()=>dialog.close());dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();};if(writable)btn(cell,'제거',()=>{if(busy)return;photos.splice(i,1);setDirty(true);draw();});}if(input)input.disabled=busy||photos.length>=3;}
 const input=writable?add(f,'input'):null;let save=null;if(input){input.type='file';input.accept='image/*';input.multiple=true;input.setAttribute('aria-label','메모 사진 추가');input.onchange=async()=>{if(busy)return;const files=[...input.files];input.value='';if(files.length+photos.length>3){status.textContent='사진은 최대 3장입니다.';return;}setBusy(true);input.disabled=true;save.disabled=true;try{const next=await Promise.all(files.map(x=>compressImage(x,true)));if(active()&&stamp===seq){photos.push(...next);setDirty(true);status.textContent='사진 준비 완료 · 저장을 누르세요.';}}catch(e){status.textContent=e.message;}finally{setBusy(false);save.disabled=false;draw();}};const actions=add(f,'div');actions.className='action-row';save=add(actions,'button','메모 저장');save.type='submit';compactAction(save,'메모 저장');if(api.guideNotes.retryShare)btn(actions,'공유 갱신',async()=>{if(busy||dirty)return;try{setBusy(true);const result=await api.guideNotes.retryShare(trip.id,k);status.textContent=result.failed?'링크 갱신 실패 '+result.failed+'건 · 재시도 필요':result.updated?'공유 링크 '+result.updated+'건 갱신 완료':'갱신 대상 링크 없음';}catch(e){status.textContent=e.message;}finally{setBusy(false);}});btn(actions,'취소',()=>{if(!busy&&(!dirty||confirm('저장하지 않은 메모를 취소할까요?')))void load();});f.onsubmit=async e=>{e.preventDefault();if(busy||!active()||stamp!==seq)return;if((member.role!=='master'||member.masterParticipates===true)&&data.rev>0&&!data.published&&!confirm('이 메모는 기존 그룹 내부 정보입니다. 수정하여 저장하면 사진과 함께 공유 링크 이용자도 읽을 수 있습니다. 공개할까요?'))return;const submittedMemo=memo.value,submittedPhotos=photos.slice(),submittedChecked=checked.checked;setBusy(true);save.disabled=true;topic.disabled=true;memo.disabled=true;checked.disabled=true;input.disabled=true;try{const saved=await api.guideNotes.save(trip.id,k,submittedMemo,submittedPhotos,data.rev,submittedChecked);if(active()&&stamp===seq){data.rev=saved.rev;data.published=saved.published??data.published;data.checked=saved.checked??submittedChecked;setDirty(memo.value!==submittedMemo||checked.checked!==submittedChecked);void counts(true);status.textContent=saved.syncFailed?'서버 저장 완료 · 링크 갱신 실패 '+saved.syncFailed+'건. 공유 갱신을 다시 누르세요.':saved.published===true?'서버 저장 완료 · '+(saved.syncUpdated?'공유 링크 '+saved.syncUpdated+'건 갱신':'갱신 대상 링크 없음'):'서버 저장 완료';}}catch(e){status.textContent=e.message;}finally{setBusy(false);save.disabled=false;topic.disabled=false;memo.disabled=false;checked.disabled=false;draw();}};}
 draw();
 }catch(e){if(active()&&stamp===seq){out.replaceChildren();add(out,'small','메모 조회 실패: '+e.message);btn(out,'다시 조회',()=>void load());}}}
 topic.onchange=()=>{if(busy||(dirty&&!confirm('저장하지 않은 메모 변경을 취소할까요?'))){topic.value=priorTopic;return;}priorTopic=topic.value;void load();};
 d.addEventListener('toggle',()=>{if(d.open&&!busy){fill();void counts(totals.get(priorStage)==='error');if(!key||!dirty)void load();}});root.addEventListener('toggle',()=>{if(root.open){fill();void counts(totals.get(priorStage)==='error');}});
 return {element:d,discard:()=>{setDirty(false);seq++;key='';},canSwitch:()=>!busy&&(!dirty||confirm('저장하지 않은 메모 변경을 취소할까요?')),isEditing:()=>busy||dirty,changeStage:()=>{if(!d.isConnected)return;setDirty(false);key='';seq++;fill();out.replaceChildren();if(d.open)void load();}};
}

export function renderPublicGuideNotes(root,rows){if(!rows.length)return;const d=add(root,'details');add(d,'summary','그룹대표 여행 정보 · '+rows.length+'건');for(const row of rows){if(!validGuideKey(row.id)||!row.published)continue;const a=add(d,'article');const [stage,topic]=row.id.split('-');add(a,'strong',guideTopics(stage).find(t=>t.id===topic)?.label??topic);add(a,'small',({preOverseas:'해외여행 전날',leaveOverseas:'공항 출발 전',krDeparture:'한국 공항 출국',foreignArrival:'해외 공항 입국',overseasStay:'해외여행 중',foreignDeparture:'해외 공항 출국',krArrival:'한국 공항 입국',airportUnknown:'공항 이용 예정',preDomestic:'국내여행 전날',leaveDomestic:'집 출발 전',road:'고속도로 이동',checkin:'숙소 체크인',checkout:'숙소 체크아웃',domesticStay:'국내여행 중',returnHome:'귀가·마무리'})[stage]??stage);add(a,'small',row.checked===true?'공용 정보 확인 완료':'공용 정보 미확인');add(a,'p',row.memo);const strip=add(a,'div');strip.className='guide-photo-strip';for(const p of row.photos){const img=add(strip,'img');img.src=p.image;img.alt='공유 메모 사진';img.onclick=()=>{const dialog=add(document.body,'dialog');const full=add(dialog,'img');full.src=p.image;full.alt=img.alt;full.style.maxWidth='90vw';full.style.maxHeight='75vh';btn(dialog,'닫기',()=>dialog.close());dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();};}}}
