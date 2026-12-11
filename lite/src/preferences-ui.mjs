import {applyDisplayPreferences} from './preference-display.mjs';
import {DEFINITIONS,readPreferences,savePreferences,resetPreferences,exportPreferences,importPreferences} from './preferences.mjs';
const add=(p,t,text)=>{const e=document.createElement(t);if(text!==undefined)e.textContent=text;p.append(e);return e;};
const button=(p,t,fn)=>{const b=add(p,'button',t);b.type='button';b.onclick=fn;return b;};
export function mountSettings(root,{onBack=()=>{}}={}){
 root.replaceChildren();add(root,'h2','TripOh 설정');
 add(root,'p','이 기기의 화면 설정만 변경합니다. 여행 자료와 미전송 기록은 변경하지 않습니다.');
 const form=add(root,'div'), message=add(root,'p');message.setAttribute('role','status');
 let prefs=readPreferences();
 function render(){form.replaceChildren();const groups=new Map();
  for(const d of DEFINITIONS.filter(d=>d.active&&d.choices.length>1)){
   let g=groups.get(d.section);if(!g){g=add(form,'details');g.open=groups.size===0;add(g,'summary',d.section);groups.set(d.section,g);}
   const label=add(g,'label',d.label),select=add(label,'select');select.setAttribute('aria-label',d.label);
   for(const c of d.choices){const o=add(select,'option',c.label);o.value=c.value;}
   select.value=prefs[d.key];select.onchange=()=>{const next={...prefs,[d.key]:select.value};if(savePreferences(next)){prefs=next;applyDisplayPreferences(prefs);message.textContent='개인 설정 저장 완료 · 여행 화면에 돌아가면 반영됩니다.';}else{select.value=prefs[d.key];message.textContent='기기 저장 실패 · 설정이 변경되지 않았습니다.';}};
  }
  const pending=add(form,'details');add(pending,'summary','추가 설정 개발 예정');add(pending,'p',DEFINITIONS.filter(d=>!d.active).map(d=>d.label).join(' · '));
 }
 const actions=add(root,'div');add(actions,'h3','저장 및 백업');
 button(actions,'내 설정 내보내기',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(exportPreferences(prefs),null,2)],{type:'application/json'}));const a=add(document.body,'a');a.href=url;a.download='TripOh-settings-v1.json';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 const label=add(actions,'label','내 설정 불러오기');const file=add(label,'input');file.type='file';file.accept='.json,application/json';file.onchange=async()=>{try{const f=file.files?.[0];if(!f)return;if(f.size>16384)throw Error('16KB 이하의 개인 설정 파일만 지원합니다.');const next=importPreferences(JSON.parse(await f.text()));if(!root.isConnected||root.hidden)return;if(!confirm('개인 화면 설정만 교체할까요? 여행 자료는 유지됩니다.'))return;if(!savePreferences(next))throw Error('기기 저장 실패');prefs=next;applyDisplayPreferences(prefs);render();message.textContent='개인 설정 복원 완료';}catch(e){message.textContent=e.message;}finally{file.value='';}};
 button(actions,'기본 설정으로 초기화',()=>{if(!confirm('개인 화면 설정만 초기화할까요? 여행 자료는 유지됩니다.'))return;if(!resetPreferences()){message.textContent='설정 초기화 실패';return;}prefs=readPreferences();applyDisplayPreferences(prefs);render();message.textContent='개인 설정 초기화 완료';});
 button(root,'여행 화면으로 돌아가기',onBack);render();
 return {refresh(){prefs=readPreferences();render();message.textContent='';}};
}
