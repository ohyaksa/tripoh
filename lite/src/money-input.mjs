// Display-only grouping; data passed to stores remains unformatted.
export function parseWon(value,{blank,min=0,max=1e12}={}){
 const raw=String(value??'').trim();
 if(raw===''){if(blank!==undefined)return blank;throw Error('원화 금액을 입력하세요.');}
 if(!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(raw))throw Error('원화 금액을 정수로 입력하세요.');
 const n=Number(raw.replaceAll(',',''));
 if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('원화 금액 범위를 확인하세요.');
 return n;
}
export const formatWon=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,',');
export function readWon(e,opts={}){return parseWon(e.value,opts);}
export function setWon(e,n){e.value=n===''||n==null?'':e.dataset?.wonInput==='true'?formatWon(n):String(n);e.setCustomValidity?.('');}
export function mountWonInput(e,{min=0,max=1e12}={}){
 const start=e.value;e.type='text';e.inputMode='numeric';e.autocomplete='off';e.dataset.wonInput='true';e.dataset.wonMin=String(min);e.dataset.wonMax=String(max);e.classList.add('amount-input');
 if(start!==''){try{setWon(e,parseWon(start,{min,max}));}catch{e.setCustomValidity('원화 금액을 확인하세요.');}}
 e.addEventListener('input',event=>{
  if(event.isComposing)return;
  const raw=e.value;if(!raw){e.setCustomValidity('');return;}
  if(!/^[0-9,]+$/.test(raw)){e.setCustomValidity('원화 금액을 정수로 입력하세요.');return;}
  // Typed deletion may temporarily leave a comma in a noncanonical position.
  // Malformed pasted grouping is rejected, not silently interpreted.
  if(event.inputType==='insertFromPaste'&&!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(raw)){e.setCustomValidity('쉼표 위치를 확인하세요.');return;}
  const pos=e.selectionStart??raw.length,digitsBefore=raw.slice(0,pos).replaceAll(',','').length;
  try{const n=parseWon(raw.replaceAll(',',''),{min,max});setWon(e,n);let p=0,count=0;while(p<e.value.length&&count<digitsBefore){if(e.value[p]!==',')count++;p++;}e.setSelectionRange(p,p);}catch(err){e.setCustomValidity(err.message);}
 });
 return e;
}
export function normalizeWonFields(form,values){
 for(const e of form.querySelectorAll('input[data-won-input="true"][name]')){
  if(!e.name||e.disabled)continue;
  values[e.name]=String(readWon(e,{...(e.required?{}:{blank:0}),min:Number(e.dataset.wonMin),max:Number(e.dataset.wonMax)}));
 }
 return values;
}
