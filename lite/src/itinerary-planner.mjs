// Read-only calculation; does not write Firestore or assume unknown travel durations.
export const toMinute=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):null;
export const clockText=n=>Number.isInteger(n)&&n>=0&&n<1440?String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'):null;
const valid=n=>Number.isInteger(n)&&n>=0&&n<=1440;
const protectedRow=r=>r.done===true||r.fixed===true;
export function planItinerary({rows,order,mode='slots',offset=0,selected=[],start=null,legs=[]}){
 if(!Array.isArray(rows)||!rows.length||rows.some(r=>typeof r.id!=='string'||!r.id)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('일정 식별 정보 확인');
 const days=new Set(rows.map(r=>r.day));if(days.size!==1||!Number.isInteger(rows[0].day)||rows[0].day<1)throw Error('한 일차만 선택하세요.');
 if(!['slots','duration','shift'].includes(mode))throw Error('시간 조정 방식 확인');
 const original=rows.filter(r=>r.archived!==true&&toMinute(r.time)!==null).slice().sort((a,b)=>toMinute(a.time)-toMinute(b.time)||a.id.localeCompare(b.id));
 const excluded=rows.filter(r=>r.archived!==true&&toMinute(r.time)===null).map(r=>r.id);if(!original.length)return {ok:false,rows:[],excluded,problems:[{kind:'no-timed-rows',id:null,detail:'시간이 정해진 일정이 없습니다.'}],warnings:[]};
 const byId=new Map(original.map(r=>[r.id,r])),ids=order??original.map(r=>r.id);
 if(ids.length!==original.length||new Set(ids).size!==ids.length||ids.some(id=>!byId.has(id)))throw Error('변경 대상 일정 확인');
 if(mode==='shift'&&(!Number.isInteger(offset)||Math.abs(offset)>1439||!Array.isArray(selected)||selected.some(id=>!byId.has(id))||new Set(selected).size!==selected.length))throw Error('조정 시간·대상 확인');
 const problems=[],warnings=[],result=[],out=(kind,id,detail)=>problems.push({kind,id,detail});
 const oldIndex=new Map(original.map((r,i)=>[r.id,i]));
 const chosen=new Set(selected);
 const anchorIndexes=original.map((r,i)=>protectedRow(r)?i:-1).filter(i=>i>=0);
 const legMap=new Map();
 for(const l of legs){if(!byId.has(l.from)||!byId.has(l.to)||(l.minutes!==null&&!valid(l.minutes))||l.from===l.to)throw Error('이동시간 확인');const key=JSON.stringify([l.from,l.to]);if(legMap.has(key))throw Error('이동시간 중복');legMap.set(key,l);}
 const leg=(a,b)=>{const custom=legMap.get(JSON.stringify([a.id,b.id]));if(custom)return custom.minutes===null?null:{minutes:custom.minutes,source:custom.source??'user'};if(oldIndex.get(b.id)===oldIndex.get(a.id)+1&&valid(a.manualMins))return {minutes:a.manualMins,source:'existing-pair'};return null;};
 for(let i=0;i<ids.length;i++){const r=byId.get(ids[i]),old=oldIndex.get(r.id);
 if(protectedRow(r)&&old!==i||anchorIndexes.some(j=>(old<j)!==(i<j)))out('protected-order',r.id,'고정·완료 일정을 넘겨 이동할 수 없습니다.');
 if(mode==='shift'&&old!==i)out('shift-order',r.id,'시간 조정에서는 순서 변경을 함께 적용하지 않습니다.');
 if(mode==='shift'&&chosen.has(r.id)&&protectedRow(r))out('protected-shift',r.id,'고정·완료 일정은 시간 변경 대상에서 제외하세요.');
 if(!valid(r.duration)&&!r.done)out('unknown-duration',r.id,'체류시간 확인 필요');
 if(r.buffer!=null&&!valid(r.buffer))out('invalid-buffer',r.id,'여유시간 확인');
 let n=mode==='slots'?toMinute(original[i].time):toMinute(r.time);
 if(mode==='shift'&&chosen.has(r.id)&&!protectedRow(r))n+=offset;
 if(mode==='duration'&&!protectedRow(r)){
 if(i===0){n=toMinute(original[0].time);if(start!==null){if(!valid(start)||start>=1440)out('invalid-start',r.id,'시작 시각 확인');else n=start;} }
 else {const prev=result[i-1],p=byId.get(prev.id),l=leg(p,r);if(prev.minute===null||!valid(p.duration)||!l){n=null;out('unknown-leg',r.id,'앞 일정의 체류·이동시간 확인 필요');}else n=prev.minute+p.duration+l.minutes+(p.buffer??0);}
 }
 if(protectedRow(r))n=toMinute(r.time);
 if(!Number.isInteger(n)||n<0||n>=1440){out('day-boundary',r.id,'날짜 범위 벗어남 또는 시간 미확인');n=null;}
 if(n!==null&&valid(r.duration)&&n+r.duration>1440)out('day-boundary',r.id,'체류 종료가 날짜를 넘습니다.');
 if(i){const prev=result[i-1],p=byId.get(prev.id),l=leg(p,r);if(prev.minute!==null&&n!==null){if(n<=prev.minute)out('order-conflict',r.id,'시작 시간 중복 또는 역순');if(valid(p.duration)&&l&&n<prev.minute+p.duration+l.minutes+(p.buffer??0))out('overlap',r.id,'체류·이동시간 충돌');if((!valid(p.duration)||!l)&&(mode!=='duration'||protectedRow(r)))out('unknown-leg',r.id,'충돌 확인에 필요한 체류·이동시간 미확인');}
 if(oldIndex.get(r.id)!==oldIndex.get(p.id)+1&&(p.manualKm!=null||p.manualMins!=null))warnings.push({kind:'clear-leg',id:p.id,detail:'기존 이동거리·시간은 새 구간에 사용하지 않습니다.'});}
 result.push({id:r.id,oldTime:r.time,minute:n,time:clockText(n),protected:protectedRow(r)});
 }
 const last=original.at(-1);if(last&&ids.at(-1)!==last.id){const newLast=byId.get(ids.at(-1));if(newLast&&(newLast.manualKm!=null||newLast.manualMins!=null))warnings.push({kind:'clear-leg',id:newLast.id,detail:'마지막 일정의 기존 이동값 확인 필요'});}
 return {ok:problems.length===0,rows:result,excluded,problems,warnings};
}
