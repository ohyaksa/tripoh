import {mountWonInput,readWon,setWon,normalizeWonFields} from './money-input.mjs';
import {FX_CURRENCIES,FX_METHODS,parseForeignAmount,parseDisplayRate,autoRateMicros,displayRateUnit,currencyScale,normalizePayment,reviseFx,settlementKrw,convertedKrw,formatAppliedRate,foreignDisplay,billedEffectiveRate,createRateDefaults} from './expense-fx.mjs';
import {currencies,destinationProfile,lookupRate} from './overseas-tools.mjs';
const add=(p,t,text)=>{const e=document.createElement(t);if(text!==undefined)e.textContent=text;p.append(e);return e;};
const methodNames={cash:'현금',toss:'토스뱅크 외화',travelwallet:'트래블월렛',card:'신용·체크카드',other:'기타'};
const numeric=v=>Number.isFinite(v)?String(v):'';
const won=n=>Number(n).toLocaleString('ko-KR')+'원';
const rateText=(p)=>((p.rateMicros*displayRateUnit(p.currency))/1e6).toFixed(displayRateUnit(p.currency)===100?4:6).replace(/\.?0+$/,'');
export function createDeviceRateDefaults(uid){
 const memory=createRateDefaults();
 const key=async(t,c,m)=>{if(!uid||!globalThis.crypto?.subtle)return null;const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['tripoh-fx-default-v1',uid,t,c,m])));return 'tripoh-fx-default-v1-'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');};
 return {async get(t,c,m){const hit=memory.get(t,c,m);if(hit)return hit;try{const k=await key(t,c,m);if(!k)return null;const v=JSON.parse(localStorage.getItem(k)??'null');if(!v)return null;const p=normalizePayment({currency:c,method:m,foreignMinor:1,rateMicros:v.rateMicros,source:v.source,rateDate:v.rateDate,billedKrw:null});return {rateMicros:p.rateMicros,source:p.source,rateDate:p.rateDate};}catch{return null;}},
 async applyAfterSave(t,p,scope){memory.applyAfterSave(t,p,scope);if(scope==='one')return true;try{const k=await key(t,p.currency,p.method);if(!k)return false;localStorage.setItem(k,JSON.stringify(memory.get(t,p.currency,p.method)));return true;}catch{return false;}},
 clear(){memory.clear();}};
}
const select=(root,label,items,value)=>{const l=add(root,'label',label),s=add(l,'select');s.setAttribute('aria-label',label);for(const [v,t] of items){const o=add(s,'option',t);o.value=v;}s.value=value;return s;};
const input=(root,label,value,step='any')=>{const l=add(root,'label',label),i=add(l,'input');i.type='number';i.step=step;i.min='0';i.inputMode='decimal';i.value=value;i.setAttribute('aria-label',label);return i;};
export function mountExpenseFx(root,{trip,suggested,existing=null,amountField,defaults,mode='auto',active=()=>root.isConnected,fetchRate=lookupRate}){
 const wrap=add(root,'details');wrap.className='expense-fx';add(wrap,'summary','외화 결제 및 환율');const prior=existing?.fx??null,p=prior?.payment;
 const checkLabel=add(wrap,'label'),enabled=add(checkLabel,'input');enabled.type='checkbox';enabled.checked=!!p;enabled.disabled=!!p;checkLabel.append(document.createTextNode(' 외화 원본을 함께 기록'));wrap.open=!!p;
 const controls=add(wrap,'div');const currency=select(controls,'결제 통화', [['','통화 선택'],...FX_CURRENCIES.map(c=>[c,currencies[c]?c+' · '+currencies[c]:c])],p?.currency??(suggested&&FX_CURRENCIES.includes(suggested)?suggested:trip.route?'':destinationProfile(trip).currency));
 const method=select(controls,'결제수단',FX_METHODS.map(m=>[m,methodNames[m]]),p?.method??'other');
 const foreign=input(controls,'외화 결제 금액',p?numeric(p.foreignMinor/currencyScale(p.currency)):'');
 const source=select(controls,'환율 적용 방식',[['auto','자동 조회'],['manual','직접 지정']],p?.source??mode);
 const rateLabel=add(controls,'label','적용 환율 (원)');const rate=add(rateLabel,'input');rate.type='number';rate.step='any';rate.min='0';rate.inputMode='decimal';rate.setAttribute('aria-label','적용 환율 (원)');rate.value=p?rateText(p):'';
 const getRate=add(controls,'button','자동 환율 조회');getRate.type='button';
 const dateLine=add(controls,'small');const billed=input(controls,'확정 원화 청구금액 (선택)',p?.billedKrw==null?'':String(p.billedKrw),'1');mountWonInput(billed);
 add(controls,'small','카드 청구액을 확인한 경우 입력하세요. 수수료를 포함한 실제 원화 청구금액이 정산에 우선합니다. 비우면 적용 환율로 계산합니다.');
 const scope=select(controls,'수정 환율 적용 범위',[['one','이번 지출만'],['future','이번 지출 및 이후 지출 (같은 통화·결제수단)']],'one');
 const result=add(controls,'strong');result.setAttribute('role','status');const note=add(controls,'small','자동 환율은 기준환율이며 실제 카드사 적용환율과 다를 수 있습니다.');
 let date=p?.rateDate??'',request=0;const live=()=>active()&&wrap.isConnected&&enabled.checked;
 function payment(){const c=currency.value;if(!c)throw Error('결제 통화를 선택하세요.');const raw=readWon(billed,{blank:null});return normalizePayment({currency:c,foreignMinor:parseForeignAmount(foreign.value,c),method:method.value,rateMicros:parseDisplayRate(rate.value,c),source:source.value,rateDate:date,billedKrw:raw});}
 function update(){controls.hidden=!enabled.checked;amountField.readOnly=enabled.checked;if(!enabled.checked)return;const c=currency.value;rateLabel.firstChild.textContent='적용 환율 ('+(c?displayRateUnit(c)+' '+c:'외화')+'당 원)';dateLine.textContent=date?'환율 기준일 '+date:source.value==='manual'?'직접 지정 환율':'자동 환율 미확인';try{const v=payment();setWon(amountField,settlementKrw(v));result.textContent=foreignDisplay(v)+' · '+won(settlementKrw(v))+' · '+formatAppliedRate(v)+(v.billedKrw===null?' · 환산값':' · 확정 청구액');}catch(e){amountField.value='';result.textContent=e.message;}}
 async function auto(){const n=++request,c=currency.value;if(!c||!live())return;getRate.disabled=true;rate.value='';date='';update();note.textContent='기준환율 조회 중';try{const row=await fetchRate(c);if(n!==request||!live())return;source.value='auto';date=row.date;rate.value=rateText({currency:c,rateMicros:autoRateMicros(row.rate)});note.textContent=row.offline?'이전에 저장된 기준환율 · 기준일 확인':'기준환율 · 카드사 실제 환율 아님';update();}catch(e){if(n===request&&live()){note.textContent=e.message;source.value='manual';update();}}finally{if(n===request)getRate.disabled=false;}}
 async function selectDefault(){const n=++request,c=currency.value,m=method.value;rate.value='';date='';getRate.disabled=false;source.value=['cash','toss','travelwallet'].includes(m)?'manual':mode;update();if(!c||!live())return;const v=await defaults?.get(trip.id,c,m);if(n!==request||!live())return;if(v){source.value=v.source;date=v.rateDate;rate.value=rateText({currency:c,rateMicros:v.rateMicros});note.textContent='이전에 지정한 이 결제수단의 적용 환율';update();}else if(source.value==='auto')void auto();}
 enabled.onchange=()=>{request++;if(!enabled.checked){setWon(amountField,existing?.amount??0);getRate.disabled=false;update();}else void selectDefault();};
 currency.onchange=method.onchange=()=>{billed.value='';void selectDefault();};
 source.onchange=()=>{request++;date='';rate.value='';getRate.disabled=false;update();if(source.value==='auto')void auto();};
 rate.oninput=()=>{request++;getRate.disabled=false;source.value='manual';date='';update();};foreign.oninput=billed.oninput=update;getRate.onclick=()=>void auto();
 update();
 return {suggest(code){
  if(prior||enabled.checked||foreign.value||rate.value)return;
  currency.value=FX_CURRENCIES.includes(code)?code:'';
 },prepare(){if(!enabled.checked)return null;const v=payment(),fx=reviseFx(prior,v);return {fx,amount:settlementKrw(v),scope:scope.value};},async afterSave(v){if(!v)return true;return await defaults?.applyAfterSave(trip.id,v.fx.payment,v.scope)??true;}};
}
export function expenseDisplay(e,mode='both'){
 if(!e.fx?.payment)return won(e.amount);const p=e.fx.payment;
 return mode==='krw'?won(e.amount):mode==='local'?foreignDisplay(p):foreignDisplay(p)+' · '+won(e.amount);
}
export function appendExpenseFxDetails(root,e,mode='both'){
 if(!e.fx?.payment)return;const p=e.fx.payment;add(root,'small',methodNames[p.method]+' · '+formatAppliedRate(p)+' · '+(p.source==='auto'?'기준환율':'직접 지정')+(p.rateDate?' · '+p.rateDate:''));
 if(mode!=='both')add(root,'small','외화 '+foreignDisplay(p)+' / 정산 '+won(e.amount));
 add(root,'small','환율 기준 '+won(convertedKrw(p))+(p.billedKrw===null?' · 실제 청구액 미확정':' / 확정 청구 '+won(p.billedKrw)+' · 실질 환율 '+(billedEffectiveRate(p)*displayRateUnit(p.currency)).toLocaleString('ko-KR',{maximumFractionDigits:6})+'원 / '+displayRateUnit(p.currency)+' '+p.currency));
 if(e.fx.history?.length){const d=add(root,'details');add(d,'summary','외화 변경 이력 '+e.fx.history.length+'건');for(const h of e.fx.history)add(d,'small',foreignDisplay(h)+' · '+formatAppliedRate(h)+' · '+won(settlementKrw(h)));}
}
