// V34 new-travel release UX, no inference of a stored status.
export const statusLabel=s=>s==='완료대기중'?'완료 대기중':s;
export function filterTrips(rows,{scope='all',year='all',status='all',group='all'}={}){
 return rows.filter(t=>!t.archived&&(scope==='all'||(scope==='domestic'?['domestic','kr'].includes(t.scope):['overseas','global'].includes(t.scope)))&&(year==='all'||String(t.start).slice(0,4)===year)&&(status==='all'||statusLabel(t.status)===status)&&(group==='all'||t.groupId===group)).sort((a,b)=>String(b.start).localeCompare(String(a.start))||String(a.name).localeCompare(String(b.name),'ko'));
}
export function tripDay(start,day){const d=new Date(start+'T00:00:00Z');if(!Number.isInteger(day)||day<1||!Number.isFinite(d.getTime()))return '';d.setUTCDate(d.getUTCDate()+day-1);return d.toISOString().slice(2,10).replaceAll('-','/')+' ('+['일','월','화','수','목','금','토'][d.getUTCDay()]+')';}
export function timeBand(time){if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return '시간 미정';return Number(time.slice(0,2))<12?'오전':'오후';}
export function expenseSeed(schedule){return {stage:'여행중',scheduleId:schedule.id,cat:schedule.budgetCategory,place:schedule.place,amount:0,memo:''};}
