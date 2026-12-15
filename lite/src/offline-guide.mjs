import {validKakaoPlaceUrl} from './core.mjs';
import {GUIDES,guideTimeline} from './travel-guide.mjs';
import {guideTopics,validGuideKey,guideNoteData} from './guide-notes.mjs';
import {orderedSchedules} from './travel-home.mjs';
import {validImage} from './media-store.mjs';
export const MAX_OFFLINE_BYTES=16*1024*1024;
export const offlineChoices=Object.freeze([['schedules','전체 여행 일정'],['places','장소 주소·대표전화·지도 링크'],['guides','상황별 여행 안내'],['notes','그룹대표 공용 메모'],['photos','공유 허용 메모 사진'],['notices','공지사항·공용 준비물']]);
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const para=s=>'<p>'+escape(s)+'</p>';
const section=(title,body)=>'<section><h2>'+escape(title)+'</h2>'+(body||'<p>등록된 정보 없음</p>')+'</section>';
export function buildOfflineGuide(data,selected=offlineChoices.map(x=>x[0]),now=new Date()){
 const {trip,schedules=[],notices=[],checks=[],notes=[],publicOnly=false}=data;
 if(!trip||!Array.isArray(selected)||!selected.length||selected.some(x=>!offlineChoices.some(c=>c[0]===x)))throw Error('안내서 자료 범위 확인');
 const has=k=>selected.includes(k),rows=orderedSchedules(schedules),parts=[];
 const text=v=>escape(v);
 if(has('schedules')||has('places'))parts.push(section('여행 일정'+(has('places')?' · 장소 정보':''),rows.map(s=>'<article><strong>'+text(s.day+'일차 '+(s.time||'시간 미정')+' '+s.place)+'</strong>'+(has('schedules')?para(s.category??''):'')+(has('places')&&!publicOnly?para([s.address,s.phone].filter(Boolean).join(' · '))+(validKakaoPlaceUrl(s.kakaoPlaceUrl)?'<p><a href="'+escape(s.kakaoPlaceUrl)+'" target="_blank" rel="noopener noreferrer">카카오맵 장소 연결 (인터넷 필요)</a></p>':''):'')+'</article>').join('')+(has('places')&&publicOnly?para('공유 링크에 없는 주소·대표전화는 포함되지 않습니다.'):'') ));
 if(has('guides')){const stages=new Set(guideTimeline({...trip,status:'계획중',archived:false},rows).map(x=>x.key));stages.add(['overseas','global'].includes(trip.scope)?'overseasStay':'domesticStay');parts.push(section('상황별 여행 안내',[...stages].map(k=>'<article><strong>'+text(GUIDES[k].title)+'</strong>'+GUIDES[k].items.map(para).join('')+'</article>').join('')+para('예정 일정 기반 안내입니다. 실제 방문·운항·교통 상황은 확인하지 않습니다.')));}
 if(has('notes')||has('photos')){const visible=notes.filter(x=>validGuideKey(x.id)&&x.published===true).map(x=>({id:x.id,...guideNoteData(x)}));parts.push(section('그룹대표 공용 정보',visible.map(x=>{const [stage,topic]=x.id.split('-');const title=GUIDES[stage].title+' · '+guideTopics(stage).find(t=>t.id===topic).label;return '<article><strong>'+text(title)+'</strong>'+para(x.checked?'공용 정보 확인 완료':'공용 정보 미확인')+(has('notes')?para(x.memo):'')+(has('photos')?x.photos.filter(p=>validImage(p,true)).map(p=>'<img alt="공유 메모 사진" src="'+text(p.image)+'">').join(''):'')+'</article>';}).join('')));}
 if(has('notices'))parts.push(section('공지사항 · 공용 준비물',notices.map(n=>'<article><strong>'+text(n.title)+'</strong>'+para(n.body)+'</article>').join('')+(publicOnly?para('공유 링크에 없는 공용 준비물은 포함되지 않습니다.'):checks.map(c=>para((c.done?'[완료] ':'[미확인] ')+c.title)).join(''))));
 const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>TripOh 여행 안내서</title><style>body{font-family:system-ui,sans-serif;max-width:740px;margin:auto;padding:12px;color:#172033;background:#f5f7fa;overflow-wrap:anywhere}h1{font-size:1.35rem;color:#1d4ed8}h2{font-size:1.06rem;color:#6d28d9;margin:0 0 8px}section{background:white;border:1px solid #d7dfea;border-radius:10px;margin:10px 0;padding:12px}article{border-top:1px solid #e2e8f0;padding:8px 0}p{margin:4px 0;white-space:pre-wrap}img{display:block;max-width:100%;height:auto;margin:6px 0;border-radius:6px}small{color:#475569}</style></head><body><h1>'+text(trip.name)+'</h1>'+para([trip.region,trip.start,trip.end].filter(Boolean).join(' · '))+'<small>TripOh 오프라인 안내서 · '+text(now.toISOString())+' (UTC) · '+(publicOnly?'공개 사본 범위':'그룹 공용 범위')+'</small>'+para('저장 시점 자료입니다. 이후 변경 사항이 자동 반영되지 않으며, 내려받은 파일은 회수할 수 없습니다.')+parts.join('')+'</body></html>';
 if(new TextEncoder().encode(html).length>MAX_OFFLINE_BYTES)throw Error('안내서가 16MB를 초과합니다. 사진을 제외하거나 자료 범위를 줄이세요.');
 return html;
}
const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e;};
export function mountOfflineGuide(root,{load,active=()=>root.isConnected,publicOnly=false}){
 const d=add(root,'details');d.className='offline-guide';add(d,'summary','오프라인 여행 안내서');add(d,'small','저장한 파일은 회수·자동 갱신되지 않습니다. 개인정보가 없는지 확인하세요.');
 const boxes=offlineChoices.map(([k,label])=>{const l=add(d,'label');const b=add(l,'input');b.type='checkbox';b.value=k;b.checked=true;l.append(document.createTextNode(' '+label));return b;});
 const b=add(d,'button','안내서 저장');b.type='button';const status=add(d,'small');status.setAttribute('role','status');b.onclick=async()=>{if(b.disabled||!active())return;const selected=boxes.filter(x=>x.checked).map(x=>x.value);if(!selected.length){status.textContent='저장할 항목을 선택하세요.';return;}if(!confirm('선택한 공용 자료를 기기에 저장합니다. 파일은 회수할 수 없으며 재공유에 주의해야 합니다. 계속할까요?'))return;b.disabled=true;for(const x of boxes)x.disabled=true;status.textContent='서버 자료 확인 중…';try{const data=await load(selected);if(!active()||!d.isConnected)return;const html=buildOfflineGuide({...data,publicOnly},selected);const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));const a=add(document.body,'a');a.href=url;a.download='TripOh-guide-'+new Date().toISOString().slice(0,10)+'.html';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent='안내서 파일 저장 요청 완료 · 다운로드 목록에서 확인하세요.';}catch(e){if(active())status.textContent='안내서 생성 실패 · '+e.message;}finally{b.disabled=false;for(const x of boxes)x.disabled=false;}};
 return d;
}
