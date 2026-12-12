import {accountingPolicy,DEFAULT_POLICY} from './group-accounting-policy.mjs';
const add=(p,t,text)=>{const e=document.createElement(t);if(text!==undefined)e.textContent=text;p.append(e);return e;};
export function mountAccountingQuestions(root,{value=DEFAULT_POLICY,personal=false,onChange=()=>{},onPersonal=()=>{},preview=false,includePersonal=true}={}){
 let state=accountingPolicy(value),own=personal;root.replaceChildren();
 add(root,'h3','우리 여행의 가계부');add(root,'p',preview?'설정 미리보기 · 실제 여행에 저장되지 않습니다.':'여행비를 어떻게 관리할까요?');
 const questions=add(root,'div'),summary=add(root,'div');
 function question(key,title,hint,yes,no,checked,change){const fs=add(questions,'fieldset');add(fs,'legend',title);add(fs,'small',hint);const row=add(fs,'div');row.className='action-row';for(const [v,t] of [[false,no],[true,yes]]){const b=add(row,'button',t);b.type='button';b.setAttribute('aria-pressed',String(checked===v));b.dataset.choice=key+'-'+v;b.onclick=()=>{change(v);draw();};}}
 function set(k,v){const next=accountingPolicy({...state,[k]:v});onChange(next);state=next;}
 function draw(){questions.replaceChildren();summary.replaceChildren();
 question('shared','함께 쓴 돈을 나눌까요?','식사비, 숙박비 등을 나누어 부담할 때 선택하세요.','네','아니요',state.shared,v=>set('shared',v));
 if(state.shared)question('fund','여행비를 미리 모아서 사용할까요?','회비를 모아 총무가 관리하는 경우입니다.','회비를 모아요','각자 결제해요',state.fund,v=>set('fund',v));
 if(state.shared&&state.fund)question('personalFund','모아 둔 돈으로 개인 물건도 살 수 있나요?','공금으로 개인 기념품을 사고 나중에 정산하는 경우입니다.','네','아니요',state.personalFund,v=>set('personalFund',v));
 if(includePersonal)question('personal','내가 따로 쓴 돈도 기록할까요?','개인 쇼핑과 선물 등 나만의 지출입니다.','네','아니요',own,v=>{onPersonal(v);own=v;});
 add(summary,'strong','이렇게 관리해 드릴게요.');const ul=add(summary,'ul');for(const t of ['여행 지출 기록',...(state.shared?['함께 쓴 돈 나누기','대신 결제한 돈 돌려받기']:[]),...(state.fund?['회비 관리','남은 여행비 확인']:[]),...(state.personalFund?['공금으로 쓴 개인비용 정산']:[]),...(own?['나만의 지출 기록']:[])])add(ul,'li',t);
 }
 draw();return {get value(){return {...state};},get personal(){return own;}};
}
