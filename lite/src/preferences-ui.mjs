import {compactAction} from './ui-icons.mjs';
import {applyDisplayPreferences} from './preference-display.mjs';
import {DEFINITIONS,readPreferences,savePreferences,resetPreferences,exportPreferences,importPreferences} from './preferences.mjs';
const add=(p,t,text)=>{const e=document.createElement(t);if(text!==undefined)e.textContent=text;p.append(e);return e;};
const button=(p,t,fn)=>{const b=add(p,'button',t);b.type='button';compactAction(b,t);b.onclick=fn;return b;};
export function mountSettings(root,{onBack=()=>{},offlineStorage=null}={}){
 root.replaceChildren();add(root,'h2','TripOh 설정');
 add(root,'p','이 기기의 화면 설정만 변경합니다. 여행 자료와 미전송 기록은 변경하지 않습니다.');
 const form=add(root,'div'), message=add(root,'p');message.setAttribute('role','status');
 let prefs=readPreferences();
 function render(){form.replaceChildren();const groups=new Map();
  for(const d of DEFINITIONS.filter(d=>d.active&&d.choices.length>1)){
   let g=groups.get(d.section);if(!g){g=add(form,'details');g.open=groups.size===0;add(g,'summary',d.section);groups.set(d.section,g);}
   const label=add(g,'label',d.label),select=add(label,'select');select.setAttribute('aria-label',d.label);
   for(const c of d.choices){const o=add(select,'option',c.label);o.value=c.value;}
   if(d.key==='startScreen')add(g,'small','최근 여행은 최근 시작한 접근 가능한 미완료 여행이며, 오늘 일정은 진행 중인 여행이 있을 때만 자동으로 엽니다.');if(d.key==='navigation')add(g,'small','다음 일정의 기본 길찾기에 적용합니다. 해외에서 국내 전용 지도는 지역 기본 지도로 대체합니다.');if(d.key==='alert')add(g,'small','앱에서 여행 화면을 보는 동안만 표시합니다. 앱 종료 또는 화면 잠금 상태의 알림은 지원하지 않습니다.');if(d.key==='help')add(g,'small','사용 안내 메뉴의 기본 펼침 범위를 변경합니다.');select.value=prefs[d.key];select.onchange=()=>{const next={...prefs,[d.key]:select.value};if(savePreferences(next)){prefs=next;applyDisplayPreferences(prefs);message.textContent='개인 설정 저장 완료 · 여행 화면에 돌아가면 반영됩니다.';}else{select.value=prefs[d.key];message.textContent='기기 저장 실패 · 설정이 변경되지 않았습니다.';}};
  }
  const pendingItems=DEFINITIONS.filter(d=>!d.active);
  if(pendingItems.length){const pending=add(form,'details');add(pending,'summary','추가 설정 개발 예정');add(pending,'p',pendingItems.map(d=>d.label).join(' · '));}
  if(offlineStorage){
   const d=add(form,'details');add(d,'summary','오프라인 여행 자료 관리');add(d,'p','기기에 내려받은 여행 안내서만 지울 수 있습니다. 서버 여행 기록과 미전송 지출·메모는 삭제하지 않습니다.');
   const out=add(d,'div'),status=add(d,'p');status.setAttribute('role','status');let stamp=0;
   const live=n=>n===stamp&&d.isConnected&&!root.hidden;
   async function load(){const n=++stamp;out.replaceChildren();status.textContent='기기 저장 자료 확인 중';try{const v=await offlineStorage.inspect();if(!live(n))return;status.textContent='';add(out,'small','미전송 기록 '+v.pending+'건 · 항상 보존');if(!v.snapshot){add(out,'p','이 계정으로 내려받은 여행 자료가 없습니다.');return;}
    const a=v.snapshot;add(out,'strong',a.name||'저장된 여행 안내서');add(out,'small','여행 자료 약 '+(a.payloadBytes/1048576).toFixed(2)+' MiB');add(out,'small',a.state==='ready'?'저장 자료 이용 가능 · '+new Date(a.expiresAt).toLocaleString('ko-KR')+'까지':'다시 온라인에서 이용 권한을 확인하세요.');
    const b=button(out,'내려받은 여행 자료만 지우기',async()=>{if(!live(n)||!confirm('내려받은 여행 안내서만 지울까요? 서버 자료와 미전송 기록은 유지됩니다.'))return;b.disabled=true;try{await offlineStorage.remove(a);if(live(n)){await load();if(d.isConnected&&!root.hidden)status.textContent='여행 안내서만 지웠습니다. 미전송 기록은 보존됩니다.';}}catch(e){if(live(n))status.textContent=e.message;}finally{b.disabled=false;}});
   }catch(e){if(live(n))status.textContent=e.message;}}
   button(d,'저장 자료 확인',load);
   d.ontoggle=()=>{if(d.open)void load();else{stamp++;out.replaceChildren();status.textContent='';}};
  }
 }
 const actions=add(root,'div');add(actions,'h3','저장 및 백업');
 button(actions,'내 설정 내보내기',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(exportPreferences(prefs),null,2)],{type:'application/json'}));const a=add(document.body,'a');a.href=url;a.download='TripOh-settings-v1.json';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 const label=add(actions,'label','내 설정 불러오기');const file=add(label,'input');file.type='file';file.accept='.json,application/json';file.onchange=async()=>{try{const f=file.files?.[0];if(!f)return;if(f.size>16384)throw Error('16KB 이하의 개인 설정 파일만 지원합니다.');const next=importPreferences(JSON.parse(await f.text()));if(!root.isConnected||root.hidden)return;if(!confirm('개인 화면 설정만 교체할까요? 여행 자료는 유지됩니다.'))return;if(!savePreferences(next))throw Error('기기 저장 실패');prefs=next;applyDisplayPreferences(prefs);render();message.textContent='개인 설정 복원 완료';}catch(e){message.textContent=e.message;}finally{file.value='';}};
 button(actions,'기본 설정으로 초기화',()=>{if(!confirm('개인 화면 설정만 초기화할까요? 여행 자료는 유지됩니다.'))return;if(!resetPreferences()){message.textContent='설정 초기화 실패';return;}prefs=readPreferences();applyDisplayPreferences(prefs);render();message.textContent='개인 설정 초기화 완료';});
 button(root,'여행 화면으로 돌아가기',onBack);render();
 return {refresh(){prefs=readPreferences();render();message.textContent='';}};
}
