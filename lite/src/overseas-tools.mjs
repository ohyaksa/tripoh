import {compactAction} from './ui-icons.mjs';
import {regionalPlaceQuery} from './map-provider.mjs';
// Travel reference rates only. No amounts, member IDs, or trip details sent to the rate endpoint.
export const currencies=Object.freeze({JPY:'일본 엔',USD:'미국 달러',EUR:'유로',CNY:'중국 위안',TWD:'대만 달러',HKD:'홍콩 달러',MOP:'마카오 파타카',THB:'태국 바트',VND:'베트남 동',PHP:'필리핀 페소',SGD:'싱가포르 달러',MYR:'말레이시아 링깃',IDR:'인도네시아 루피아',GBP:'영국 파운드',AUD:'호주 달러',NZD:'뉴질랜드 달러',CAD:'캐나다 달러',CHF:'스위스 프랑',INR:'인도 루피',AED:'UAE 디르함',SAR:'사우디 리얄',TRY:'튀르키예 리라',MXN:'멕시코 페소',BRL:'브라질 헤알',CZK:'체코 코루나',PLN:'폴란드 즈워티',HUF:'헝가리 포린트',SEK:'스웨덴 크로나',NOK:'노르웨이 크로네',DKK:'덴마크 크로네',ZAR:'남아공 랜드'});
const countries=[
 ['일본|japan','JPY','Asia/Tokyo'],['중국|china','CNY','Asia/Shanghai'],['대만|taiwan','TWD','Asia/Taipei'],['홍콩|hong kong','HKD','Asia/Hong_Kong'],['마카오|macau|macao','MOP','Asia/Macau'],['태국|thailand','THB','Asia/Bangkok'],['베트남|vietnam|viet nam','VND','Asia/Ho_Chi_Minh'],['필리핀|philippines','PHP','Asia/Manila'],['싱가포르|singapore','SGD','Asia/Singapore'],['말레이시아|malaysia','MYR','Asia/Kuala_Lumpur'],['인도네시아|indonesia','IDR',null],['미국|usa|us|united states','USD',null],['캐나다|canada','CAD',null],['영국|uk|united kingdom','GBP','Europe/London'],['프랑스|france','EUR','Europe/Paris'],['독일|germany','EUR','Europe/Berlin'],['이탈리아|italy','EUR','Europe/Rome'],['스페인|spain','EUR',null],['네덜란드|netherlands','EUR','Europe/Amsterdam'],['오스트리아|austria','EUR','Europe/Vienna'],['벨기에|belgium','EUR','Europe/Brussels'],['포르투갈|portugal','EUR',null],['그리스|greece','EUR','Europe/Athens'],['핀란드|finland','EUR','Europe/Helsinki'],['아일랜드|ireland','EUR','Europe/Dublin'],['스위스|switzerland','CHF','Europe/Zurich'],['체코|czechia|czech republic','CZK','Europe/Prague'],['폴란드|poland','PLN','Europe/Warsaw'],['헝가리|hungary','HUF','Europe/Budapest'],['스웨덴|sweden','SEK','Europe/Stockholm'],['노르웨이|norway','NOK','Europe/Oslo'],['덴마크|denmark','DKK','Europe/Copenhagen'],['호주|australia','AUD',null],['뉴질랜드|new zealand','NZD',null],['인도|india','INR','Asia/Kolkata'],['아랍에미리트|uae|united arab emirates','AED','Asia/Dubai'],['사우디아라비아|saudi arabia','SAR','Asia/Riyadh'],['튀르키예|터키|turkey|türkiye','TRY','Europe/Istanbul'],['멕시코|mexico','MXN',null],['브라질|brazil','BRL',null],['남아프리카공화국|남아공|south africa','ZAR','Africa/Johannesburg']
];
const norm=v=>String(v??'').normalize('NFKC').trim().toLowerCase();
export function destinationProfile(trip={}){
 const value=norm(trip.country)||norm(trip.region);
 const match=countries.find(([names])=>names.split('|').includes(value));
 return {currency:match?.[1]??'',zone:match?.[2]??null};
}
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function validateRate(row,code,now=Date.now()){
 if(!Object.hasOwn(currencies,code)||row?.base!==code||row?.quote!=='KRW'||!validDate(row.date)||Date.parse(row.date+'T00:00:00Z')>now+86400000||!Number.isFinite(row.rate)||row.rate<=0||row.rate>1e9)throw Error('환율 응답 확인 필요');
 return {base:code,quote:'KRW',date:row.date,rate:row.rate};
}
export function convertAmount(amount,rate,reverse=false){
 if(String(amount??'').trim()===''||String(rate??'').trim()==='')return null;
 const a=Number(amount),r=Number(rate);if(!Number.isFinite(a)||a<0||a>1e12||!Number.isFinite(r)||r<=0||r>1e9)return null;
 const n=reverse?a/r:a*r;return Number.isFinite(n)&&n<=1e12?n:null;
}
const cache=new Map(), pending=new Map(), TTL=6*60*60*1000;
function cached(code){try{const raw=cache.get(code)??JSON.parse(localStorage.getItem('tripoh-fx-v1-'+code)??'null');if(raw&&Number.isFinite(raw.fetched)&&raw.fetched<=Date.now())return {...validateRate(raw,code),fetched:raw.fetched};}catch{}return null;}
function remember(code,row){cache.set(code,row);try{localStorage.setItem('tripoh-fx-v1-'+code,JSON.stringify(row));}catch{}}
export async function lookupRate(code,{force=false,fetcher=fetch}={}){
 if(!Object.hasOwn(currencies,code))throw Error('통화를 선택하세요.');
 const old=cached(code);if(!force&&old&&Date.now()-old.fetched<TTL)return {...old,offline:false};
 if(pending.has(code))return pending.get(code);
 const work=(async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);try{const res=await fetcher('https://api.frankfurter.dev/v2/rate/'+code+'/KRW',{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!res.ok)throw Error('환율 조회 실패');const row={...validateRate(await res.json(),code),fetched:Date.now()};remember(code,row);return {...row,offline:false};}catch(e){if(old)return {...old,offline:true};throw Error('환율 조회 실패 · 직접 환율을 입력할 수 있습니다.');}finally{clearTimeout(timer);}})();
 pending.set(code,work);try{return await work;}finally{pending.delete(code);}
}
const add=(p,tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;p.append(x);return x;};
const button=(p,text,fn)=>{const b=add(p,'button',text);b.type='button';compactAction(b,text);b.onclick=fn;return b;};
const fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:4});
const rateFmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:8});
function external(p,label,url){const a=add(p,'a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
export function mountFx(root,trip,{amountField=null,summary=null,active=()=>root.isConnected,mode='auto'}={}){
 const profile=destinationProfile(trip),box=add(root,'div');box.className='fx-calculator';
 const controls=add(box,'div');controls.className='fx-controls';
 const select=add(controls,'select');select.setAttribute('aria-label','현지 통화');for(const [code,label] of [['','통화 선택'],...Object.entries(currencies)]){const o=add(select,'option',code?code+' · '+label:label);o.value=code;}select.value=profile.currency;
 const refresh=button(controls,'환율 갱신',()=>void load(true));refresh.disabled=!select.value;
 const rateLine=add(box,'small','환율 미조회');rateLine.setAttribute('role','status');
 const line=add(box,'div');line.className='fx-controls';const direction=add(line,'select');direction.setAttribute('aria-label','환율 변환 방향');for(const [key,label] of [['toKRW','외화 → 원화'],['fromKRW','원화 → 외화']]){const o=add(direction,'option',label);o.value=key;}
 const amount=add(line,'input');amount.type='number';amount.min='0';amount.step='any';amount.inputMode='decimal';amount.placeholder='금액';amount.setAttribute('aria-label','환율 변환 금액');
 const result=add(box,'strong','—');result.className='fx-result';result.setAttribute('aria-live','polite');
 const manual=add(box,'details');manual.open=mode==='manual';add(manual,'summary','환율 직접 입력');const l=add(manual,'label','외화 1단위당 원화');const custom=add(l,'input');custom.type='number';custom.min='0';custom.step='any';custom.inputMode='decimal';custom.setAttribute('aria-label','직접 입력 환율');
 let rate=null,seq=0;
 const update=()=>{const code=select.value,r=rate,reverse=direction.value==='fromKRW';const n=code?convertAmount(amount.value,r?.rate,reverse):null;result.textContent=n===null?'—':reverse?fmt(n)+' '+code:'약 '+Math.round(n).toLocaleString('ko-KR')+'원';if(apply)apply.disabled=n===null||reverse;};
 const apply=amountField?button(box,'원화 금액 적용',()=>{const n=convertAmount(amount.value,rate?.rate);if(n===null||direction.value!=='toKRW'||!active()||!amountField.isConnected)return;amountField.value=String(Math.round(n));amountField.dispatchEvent(new Event('input',{bubbles:true}));amountField.dispatchEvent(new Event('change',{bubbles:true}));}):null;
 function setRate(row){rate=row;const code=select.value;const unit=['JPY','VND','IDR'].includes(code)?100:1;const text=row?unit+' '+code+' ≈ '+rateFmt(unit*row.rate)+'원':(code?'환율 미확인':'통화 선택 필요');rateLine.textContent=text+(row?.manual?' · 직접 입력':row?' · 기준일 '+row.date+(row.offline?' · 이전 저장 환율':' · 기준환율'):'');if(summary)summary.textContent=text+(row?.manual?' · 직접 입력':row?' · '+row.date+(row.offline?' (이전 저장)':''):'');update();}
 async function load(force=false){const n=++seq,code=select.value;if(!code){setRate(null);refresh.disabled=true;return;}refresh.disabled=true;rateLine.textContent='환율 조회 중…';try{const row=await lookupRate(code,{force});if(active()&&box.isConnected&&n===seq)setRate(row);}catch(e){if(active()&&box.isConnected&&n===seq){setRate(null);rateLine.textContent=e.message;}}finally{if(active()&&box.isConnected&&n===seq)refresh.disabled=false;}}
 select.onchange=()=>{seq++;custom.value='';setRate(null);refresh.disabled=!select.value;if(mode==='auto')void load();};direction.onchange=update;amount.oninput=update;custom.oninput=()=>{seq++;refresh.disabled=!select.value;const r=Number(custom.value);setRate(select.value&&custom.value.trim()&&Number.isFinite(r)&&r>0&&r<=1e9?{rate:r,manual:true}:null);};
 add(box,'small','Frankfurter 기준환율 · 카드·현금 수수료 미포함. 계산값은 참고용이며 실제 결제 원화 금액을 우선합니다.');
 setRate(null);if(select.value&&mode==='auto')void load();return box;
}
export function localClock(zone,now=new Date()){
 if(!zone)return null;
 try{const clock=z=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:z,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));return {time:parts.hour+':'+parts.minute,minutes:Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute)/60000};};const local=clock(zone),seoul=clock('Asia/Seoul');const delta=local.minutes-seoul.minutes;const abs=Math.abs(delta),difference=delta===0?'한국과 시차 없음':'한국보다 '+(Math.floor(abs/60)?Math.floor(abs/60)+'시간 ':'')+(abs%60?abs%60+'분 ':'')+(delta<0?'느림':'빠름');return {time:local.time,seoul:seoul.time,delta,difference};}catch{return null;}
}
export function mountDestinationInfo(root,trip,{active=()=>root.isConnected,fxMode='auto',showKorea=true}={}){
 const profile=destinationProfile(trip),card=add(root,'details');card.className='destination-info';const s=add(card,'summary');add(s,'span','현지 정보');const time=add(s,'small');const tick=()=>{const c=localClock(profile.zone);time.textContent=c?'현지 '+c.time+(showKorea?' · 한국 '+c.seoul:'')+' · '+c.difference:'시간대 미확인';};tick();const timer=setInterval(()=>{if(!card.isConnected||!active()){clearInterval(timer);return;}tick();},60000);
 const rate=add(s,'small','환율 미조회');const place=[trip.country||trip.region,trip.area].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(' · ');if(place)add(card,'small',place);
 mountFx(card,trip,{summary:rate,active,mode:fxMode});
 const links=add(card,'div');links.className='destination-links';external(links,'해외안전여행','https://www.0404.go.kr/');
 for(const [label,q] of [['병원·약국','hospital pharmacy'],['교통','public transport']]){if(place)external(links,label,'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:regionalPlaceQuery(q,trip)}));}
 return card;
}
