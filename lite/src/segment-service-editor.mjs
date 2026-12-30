import {TRANSPORT_TYPES,STAY_TYPES,RESERVATION_TYPES,RESERVATION_STATES,PAYMENT_STATES,transportElapsed,stayPeriod,TRANSPORT_DETAIL_FIELDS} from './segment-services.mjs';
import {EMPTY_SLOT_MASK} from './plan-vnext-stay.mjs';
import {label,currencies} from './route-plan.mjs';
const labels={
 transport:'교통',stay:'숙박',reservation:'예약',car:'자동차',air:'항공기',train:'기차',bus:'버스',ship:'선박',walk:'도보',camper:'캠핑카',other:'기타·미정',hotel:'호텔·리조트·모텔',rental:'렌트·펜션·에어비앤비',attraction:'관광·입장권',restaurant:'식당',
 unbooked:'미예약',booked:'예약 완료',canceled:'취소',unpaid:'미결제',partial:'일부 결제',paid:'결제 완료',refunded:'환불'
};
const add=(p,t,v)=>{const e=document.createElement(t);if(v!=null)e.textContent=v;p.append(e);return e;};
const btn=(p,t,f)=>{const b=add(p,'button',t);b.type='button';b.onclick=f;return b;};
const select=(p,title,v,choices,change)=>{
 const l=add(p,'label',title),e=add(l,'select');e.setAttribute('aria-label',title);
 for(const [key,name] of choices){const o=add(e,'option',name);o.value=String(key);}
 e.value=v??'';e.onchange=()=>change(e.value);return e;
};
const pairs=xs=>xs.map(x=>[x,labels[x]??x]);
function field(p,title,r,k,type='text'){
 const l=add(p,'label',title),e=add(l,type==='memo'?'textarea':'input');if(type!=='memo')e.type=type;
 e.setAttribute('aria-label',title);e.value=r[k]??'';if(type==='number'){e.min='0';e.step='any';}
 e.oninput=()=>{r[k]=type==='number'?(e.value===''?null:Number(e.value)):e.value;};return e;
}
const boolean=(p,title,r,k)=>select(p,title,r[k]==null?'':String(r[k]),[['','미정'],['true','예'],['false','아니요']],v=>{r[k]=v===''?null:v==='true';});
const detailKey={car:'vehicle',air:'flight',train:'rail',bus:'bus',ship:'ship',walk:'walking',camper:'camper',other:'other'};
const detailLabel={car:'차량 정보',air:'항공편 상세',train:'열차·좌석',bus:'버스 상세',ship:'선박·객실',walk:'도보 경로',camper:'캠핑카 정보',other:'이동 상세'};
export function mountSegmentServices(parent,{visit,plan,records,originalIds,isolated=false,domainFilter=null}){
 const panel=add(parent,'details');panel.className='segment-services';
 const own=()=>records.filter(r=>r.segmentId===visit.id);
 add(panel,'summary','교통·숙박·예약 ('+own().filter(r=>!r.archived).length+')');
 add(panel,'small',isolated?'격리 신규 DB · 예약금액은 가계부에 자동 추가되지 않습니다.':'마스터 관리 · 예약금액은 실제 가계부에 자동 추가되지 않습니다. 전체 여행 저장 시 함께 저장됩니다.');
 const list=add(panel,'div');let activeId=null;
 const render=()=>{
  list.replaceChildren();panel.firstChild.textContent='교통·숙박·예약 ('+own().filter(r=>!r.archived).length+')';
  const ds=[['','여행지 선택'],...plan.destinations.map(d=>[d.id,label(d)+(d.archived?' · 보관':'')])];
  for(const r of own().filter(r=>!domainFilter||r.kind===domainFilter)){
   const item=add(list,'details');const heading=add(item,'summary',labels[r.kind]+' · '+labels[r.type]+(r.archived?' · 보관':''));item.open=activeId===r.id;heading.onclick=()=>{if(item.open){activeId=null;return;}activeId=r.id;for(const other of list.children)if(other!==item)other.open=false;};
   if(r.archived||visit.archived){
    if(!visit.archived)btn(item,'복구',()=>{r.archived=false;render();});
    continue;
   }
   const options=r.kind==='transport'?TRANSPORT_TYPES:r.kind==='stay'?STAY_TYPES:RESERVATION_TYPES;
   select(item,'유형',r.type,pairs(options),v=>{r.type=v;render();});
   if(r.kind==='transport'){
    for(const [k,title] of [['departure','출발'],['arrival','도착']]){
     const block=add(item,'fieldset');add(block,'legend',title+' 현지 날짜·시각');
     select(block,title+' 여행지',r[k].destinationId,ds,v=>{r[k].destinationId=v;});
     field(block,title+' 날짜',r[k],'date','date');field(block,title+' 시각',r[k],'time','time');
    }
    field(item,'운영사',r,'operator');field(item,'편명·서비스 번호',r,'serviceNumber');
    field(item,detailLabel[r.type],r.details,detailKey[r.type]);
    const specifics=add(item,'fieldset');specifics.className='transport-specific-fields';add(specifics,'legend',labels[r.type]+' 상세 (선택)');
    for(const spec of TRANSPORT_DETAIL_FIELDS[r.type]){
     if(spec.options){select(specifics,spec.label,r.details[spec.key],spec.options,v=>{r.details[spec.key]=v;});continue;}
     const e=field(specifics,spec.label,r.details,spec.key,spec.number?'number':'text');
     if(spec.number){e.max='40075';e.step='any';}else e.maxLength=spec.max;
    }
    if(Object.keys(r.details).some(k=>!TRANSPORT_DETAIL_FIELDS[r.type].some(x=>x.key===k)&&k!==detailKey[r.type]))add(specifics,'small','다른 교통수단에 입력한 정보도 보존됩니다.');

   }else if(r.kind==='stay'){
    field(item,'숙소 이름',r,'name');
    for(const [key,title] of [['checkin','체크인'],['checkout','체크아웃']]){field(item,title+' 날짜',r,key,'date');field(item,title+' 시각',r,key+'Time','time');}
    if(isolated){
     if(!r.stayPlan)btn(item,'중간 숙박 일정 연결 (최대 14박)',()=>{r.stayPlan={morning:'09:00',evening:'20:00',locked:EMPTY_SLOT_MASK,completed:EMPTY_SLOT_MASK};render();});
     if(r.stayPlan){field(item,'숙소 출발 시각',r.stayPlan,'morning','time');field(item,'숙소 복귀 시각',r.stayPlan,'evening','time');}
    }
    field(item,'인원',r,'people','number');field(item,'객실 수',r,'rooms','number');
    for(const [k,title] of [['address','주소'],['phone','전화'],['room','객실 정보'],['mapUrl','지도 URL']])field(item,title,r,k);
    boolean(item,'조식',r,'breakfast');boolean(item,'주차',r,'parking');
    boolean(item,'운송요금에 포함',r,'includedInTransport');
   }else{
    select(item,'예약 상태',r.state,pairs(RESERVATION_STATES),v=>{r.state=v;});
    select(item,'결제 상태',r.payment,pairs(PAYMENT_STATES),v=>{r.payment=v;});
    for(const [k,title,t] of [['vendor','예약 업체'],['reference','예약 번호'],['url','예약 URL'],['cancelDate','취소 기한 날짜','date'],['cancelTime','취소 기한 시간','time'],['cancelZone','취소 기한 시간대 (IANA)']])field(item,title,r,k,t);
   }
   if(r.kind!=='transport'){add(item,'small','예약번호와 금액은 선택 입력 · 금액을 입력하면 통화가 필요합니다.');field(item,'원래 금액',r,'amount','number');select(item,'통화',r.currency,[['','선택'],...currencies.map(c=>[c,c])],v=>{r.currency=v;});}
   if(r.kind!=='reservation'){
    const bs=own().filter(b=>b.kind==='reservation'&&(!b.archived||b.id===r.reservationId));
    select(item,'연결 예약',r.reservationId,[['','연결 안 함'],...bs.map(b=>[b.id,(b.vendor||labels[b.type])+' · '+labels[b.type]])],v=>{r.reservationId=v||null;});
   }
   field(item,'메모',r,'memo','memo');
   if(r.kind!=='reservation'){
    const summary=add(item,'output');summary.className='segment-service-summary';
    const refresh=()=>{try{
     if(r.kind==='transport'){const span=transportElapsed(r.departure,r.arrival,plan.destinations);summary.textContent='입력 기준 이동 '+Math.floor(span.minutes/60)+'시간 '+(span.minutes%60)+'분';}
     else{const {nights}=stayPeriod(r.checkin,r.checkout);summary.textContent='숙박 '+nights+'박'+(r.amount!=null&&r.currency&&nights?' · 1박 평균 '+(r.amount/nights).toLocaleString('ko-KR',{maximumFractionDigits:2})+' '+r.currency:'')+(r.includedInTransport?' · 운송요금 포함':'');}
    }catch{summary.textContent='날짜·시간대 입력 확인';}};
    item.addEventListener('input',refresh);item.addEventListener('change',refresh);refresh();
   }
   if(!isolated||!originalIds.has(r.id))btn(item,originalIds.has(r.id)?'보관':'입력 취소',()=>{if(!confirm(originalIds.has(r.id)?'서비스를 보관할까요?':'신규 입력을 취소할까요?'))return;if(originalIds.has(r.id))r.archived=true;else records.splice(records.indexOf(r),1);render();});
  }
 };
 if(!visit.archived)for(const kind of ['transport','stay','reservation'].filter(k=>!domainFilter||k===domainFilter))btn(panel,labels[kind]+' 추가',()=>{
  const common={id:crypto.randomUUID(),segmentId:visit.id,kind,archived:false,memo:''},dest=plan.destinations.find(d=>d.id===visit.destinationId);
  const endpoint=()=>({destinationId:visit.destinationId,date:visit.start??'',time:''});
  records.push(kind==='transport'?{...common,type:'car',departure:endpoint(),arrival:{...endpoint(),date:visit.end??visit.start??''},details:{},operator:'',serviceNumber:'',reservationId:null}:kind==='stay'?{...common,type:'hotel',name:'',checkin:visit.start??'',checkout:visit.end??'',people:1,rooms:1,amount:null,currency:dest?.currency??'',includedInTransport:false}: {...common,type:'transport',state:'unbooked',payment:'unpaid',amount:null,currency:dest?.currency??''});
  activeId=common.id;render();panel.open=true;
 });
 render();
}
