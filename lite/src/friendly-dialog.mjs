// Friendly, accessible explanation for a consequential action. No data writes.
export function confirmPendingLogout(count){
 if(!Number.isSafeInteger(count)||count<1)return Promise.resolve(false);
 const title='아직 저장을 확인할 기록이 있습니다.';
 const summary='아직 저장을 마치지 않았거나 저장 확인이 필요한 여행 기록이 '+count+'건 있습니다.';
 const preserve='로그아웃해도 이 기록은 현재 기기에 보관됩니다.';
 const next='나중에 이 기기에서 같은 계정으로 로그인하여 저장을 확인하거나 완료해 주세요.';
 const fallback=()=>Promise.resolve(confirm([summary,preserve,next,'기록을 보관하고 로그아웃할까요?'].join('\n\n')));
 const d=document.createElement('dialog');
 if(typeof d.showModal!=='function')return fallback();
 const add=(p,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;p.append(e);return e;};
 d.className='friendly-dialog';d.setAttribute('aria-labelledby','pendingLogoutTitle');d.setAttribute('aria-describedby','pendingLogoutSummary');
 const h=add(d,'h2',title);h.id='pendingLogoutTitle';
 const p=add(d,'p',summary);p.id='pendingLogoutSummary';
 add(d,'p',preserve);add(d,'p',next);
 const help=add(d,'details');add(help,'summary','왜 저장 확인이 필요한가요?');
 add(help,'p','여행 기록을 공용 여행 노트에 옮겨 적는다고 생각해 보세요. 지금은 내 수첩에 적어 두었거나, 공용 노트에 잘 옮겨졌는지 아직 확인하지 못한 상태입니다.');
 add(help,'p','같은 기기에서 다시 로그인한 뒤 해당 여행의 저장 확인 메뉴를 이용하세요. 기기를 바꾸거나 브라우저의 저장 자료를 지우면 이 기기에만 있는 기록은 잃을 수 있습니다.');
 const actions=add(d,'div');actions.className='friendly-dialog-actions';
 const stay=add(actions,'button','계속 사용하기');stay.type='button';stay.autofocus=true;
 const leave=add(actions,'button','기록을 보관하고 로그아웃');leave.type='button';leave.className='friendly-dialog-primary';
 document.body.append(d);
 return new Promise(resolve=>{
  let done=false;const finish=value=>{if(done)return;done=true;if(d.open)d.close();d.remove();resolve(value);};
  stay.onclick=()=>finish(false);leave.onclick=()=>finish(true);
  d.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
  d.addEventListener('close',()=>finish(false));
  try{d.showModal();stay.focus();}catch{d.remove();fallback().then(resolve);}
 });
}
