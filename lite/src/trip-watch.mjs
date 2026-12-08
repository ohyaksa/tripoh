// Listen only to selected trip core documents. Never overwrite an editor.
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
export const fingerprint=x=>JSON.stringify(canon(x));
export const fingerprintRows=rows=>fingerprint([...rows].sort((a,b)=>String(a.id).localeCompare(String(b.id))));
export function watchTripCore({db,f,t,baseline,onChange,onError}){
 let active=true,stop=[];const doc=db.doc(f,'trips',t),col=k=>db.collection(f,'trips',t,k);
 const callback=(key,s)=>{if(!active||s.metadata.fromCache||s.metadata.hasPendingWrites)return;const current=key==='trip'?(s.exists()?{...s.data(),id:s.id}:null):s.docs.map(d=>({...d.data(),id:d.id}));const same=key==='trip'?fingerprint(current)===fingerprint(baseline.trip):fingerprintRows(current)===fingerprintRows(baseline[key]);if(!same)onChange(key);};
 const err=e=>{if(active)onError(e);};
 try{for(const [key,ref] of [['trip',doc],['schedules',col('schedules')],['expenses',col('expenses')]])stop.push(db.onSnapshot(ref,{includeMetadataChanges:true},s=>callback(key,s),err));}catch(e){for(const fn of stop)fn();active=false;throw e;}
 return ()=>{active=false;for(const fn of stop)fn();stop=[];};
}
