// V43: local SVG symbols, accessible button names, no external asset dependency.
const paths=Object.freeze({
 folder:'M3 5h7l2 3h9v12H3z',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',
 ticket:'M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z M13 7v2 M13 11v2 M13 15v2',
 crown:'M3 7l4 4 5-7 5 7 4-4-2 12H5z',
 member:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M4 21v-2a8 8 0 0 1 16 0v2',
 tripEnter:'M13 3h8v18h-8 M3 12h12 M10 7l5 5-5 5 M17 7h1',tripNew:'M3 6h18v15H3z M7 3v5 M17 3v5 M3 10h18 M12 12v7 M8.5 15.5h7',tripPrior:'M8 4H4v16h16V4h-4 M7 2v4 M17 2v4 M4 8h16 M13 11l-4 3 4 3 M9 14h7',tripNext:'M8 4H4v16h16V4h-4 M7 2v4 M17 2v4 M4 8h16 M11 11l4 3-4 3 M8 14h7',tripNotice:'M3 10h4l12-5v14l-12-5H3z M7 14l2 6h3l-2-5 M21 9v6',tripRoute:'M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z M18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4z M8 6h7a4 4 0 0 1 0 8H9a4 4 0 0 0 0 8h5 M14 18h2',
 login:'M14 3h6v18h-6 M3 12h12 M10 7l5 5-5 5',
 logout:'M10 3H4v18h6 M9 12h12 M16 7l5 5-5 5',
 back:'M19 12H5 M12 19l-7-7 7-7',
 plus:'M12 5v14 M5 12h14',
 edit:'M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4z',
 refresh:'M20 7v5h-5 M4 17v-5h5 M5.6 8a7.5 7.5 0 0 1 12.7-2L20 9 M4 15l1.7 3A7.5 7.5 0 0 0 18.4 16',
 expand:'M6 4l6 6 6-6 M6 14l6 6 6-6',
 collapse:'M6 10l6-6 6 6 M6 20l6-6 6 6',
 left:'M15 18l-6-6 6-6',right:'M9 18l6-6-6-6',
 close:'M18 6L6 18 M6 6l12 12',
 share:'M18 6L6 12l12 6 M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M6 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
 help:'M9.1 9a3 3 0 1 1 5.1 2.1c-1.5 1.2-2.2 1.6-2.2 3.4 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
 copy:'M8 8h12v12H8z M16 8V4H4v12h4',
 check:'M5 12l4 4L19 6',
 calendar:'M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2z M7 3v4 M17 3v4 M3 10h18 M7 14h3 M14 14h3 M7 17h3',
 wallet:'M20 7H5a2 2 0 0 1 0-4h13v4 M3 5v14a2 2 0 0 0 2 2h15v-5 M20 7v4 M16 11h6v5h-6a2.5 2.5 0 0 1 0-5z',
 checklist:'M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 11l1.5 1.5L12 10 M14 12h3 M8 16l1.5 1.5L12 15 M14 17h3',
 utensils:'M4 3v7a3 3 0 0 0 6 0V3 M7 3v18 M17 3c-3 3-4 7-4 11h6V3z M19 14v7',
 camera:'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
 coins:'M20 8c0 2-3.6 4-8 4S4 10 4 8s3.6-4 8-4 8 2 8 4z M4 8v4c0 2 3.6 4 8 4s8-2 8-4V8 M4 12v4c0 2 3.6 4 8 4s8-2 8-4v-4',
 save:'M4 3h13l3 3v15H4z M8 3v6h8V3 M8 21v-8h8v8',
 saveNext:'M3 3h10l3 3v10H3z M6 3v5h6V3 M6 16v-5h6v5 M13 20h9 M18 16l4 4-4 4',
 calendarAdd:'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18 M12 12v7 M8.5 15.5h7',
 walletAdd:'M3 6h17v14H3z M3 6l14-3v3 M16 9h5v7h-5z M8 10v7 M4.5 13.5h7',
 search:'M15.5 10a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z M14 14l6 6',
 pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 link:'M10 14l4-4 M8 16l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0 M16 8l1-1a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0',
 weather:'M12 2v2 M4 6l2 2 M18 8l2-2 M8 11a5 5 0 0 1 10-1 M5 20a4 4 0 1 1 1-8 5 5 0 0 1 9 2 3 3 0 1 1 3 6z',
 navigation:'M3 3l18 7-8 3-3 8z',
 download:'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',
 lodging:'M3 5v15 M21 20v-9H3 M3 15h18 M6 11V7h5v4 M11 11V7h7v4',
 cup:'M3 7h13v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z M16 8h2a3 3 0 0 1 0 6h-2 M2 21h19 M7 2v2 M12 2v2',
 scenery:'M2 20L9 9l4 6 3-4 6 9z M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
 groceries:'M3 3h3l3 12h10l3-9H7 M10 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M18 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
 shopping:'M4 8h16l1 13H3z M8 9V6a4 4 0 0 1 8 0v3',
 transport:'M5 3h14a2 2 0 0 1 2 2v14H3V5a2 2 0 0 1 2-2z M3 12h18 M6 19v3 M18 19v3 M7 16h1 M16 16h1 M12 3v9',
 connection:'M4 5a12 12 0 0 1 16 0 M7 9a8 8 0 0 1 10 0 M10 13a3 3 0 0 1 4 0 M12 17v.1 M20 14v5l-3 3-3-3v-5l3-1z',
 rest:'M3 5v14 M7 7v9h14v3 M3 12h18 M9 4h7v5 M3 19h18',
 home:'M2 11l10-8 10 8 M5 10v11h14V10 M9 21v-7h6v7',
 souvenir:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
 gift:'M3 9h18v4H3z M5 13v9h14v-9 M12 9v13 M12 9C1 9 5-1 12 9C19-1 23 9 12 9',
 sharedBuy:'M4 9h13l1 11H3z M7 9V6a3 3 0 0 1 6 0v3 M16 4h6 M19 1v6',
 misc:'M5 5h5v5H5z M14 5h5v5h-5z M5 14h5v5H5z M14 14h5v5h-5z'
});
export function iconButton(button,key,label,short=''){
 const d=paths[key];if(!d)return button;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.9');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',d);svg.append(p);const face=document.createElement('span');face.className='compact-face';face.append(svg);if(short){const text=document.createElement('span');text.className='compact-label';text.textContent=short;face.append(text);}button.replaceChildren(face);button.dataset.icon=key;button.setAttribute('aria-label',label);button.title=label;button.classList.add('compact-icon');button.classList.toggle('icon-only',!short);return button;
}
const tones=Object.freeze({'새로고침':'neutral','목록 새로고침':'neutral','날씨 다시 확인':'neutral','환율 갱신':'money','갱신':'neutral','일정추가':'schedule','일정 수정':'schedule','지출 수정':'money','수정':'schedule','새 여행 등록':'add','이 일정 지출 입력':'money','지출 입력':'money','메모 저장':'add','원화 금액 적용':'money','공유 갱신':'neutral','저장':'add','저장+다음':'add','취소':'neutral','일정 복사':'schedule','가계부 확인':'money','받은 링크로 일정 추가':'schedule'});
const actions=Object.freeze({
 '다음 일정 지출 입력':['walletAdd'],'순서·시간 조정':['calendar','순서·시간'],'순서·시간 조정 (미리보기)':['calendar','순서·시간 미리보기'],
 '저장된 주문 조회·갱신':['refresh','주문 조회'],'입력 취소':['close','취소'],'기록 저장':['save','저장'],
 '공동비용 입력':['walletAdd','공동비용'],'나만 쓴 돈 입력':['walletAdd','개인 지출'],
 '여행비 설정 저장':['save','설정 저장'],'여행 수정':['edit','여행 수정'],'복구':['refresh','복구'],
 '방문 완료':['check','방문 완료'],'일정재수정':['edit','재수정'],'최종통계':['wallet','최종통계'],
 '새로고침':['refresh'],'목록 새로고침':['refresh'],'날씨 다시 확인':['refresh'],'일정추가':['calendarAdd'],'일정 수정':['edit'],'지출 수정':['edit'],'수정':['edit'],'전체 펼침':['expand'],'전체 접기':['collapse'],'새 여행 등록':['plus','여행'],'이 일정 지출 입력':['walletAdd'],'지출 입력':['walletAdd'],'닫기 ×':['close'],'이전':['left'],'다음':['right'],'환율 갱신':['refresh'],'갱신':['refresh'],'공유 갱신':['refresh','공유'],'메모 저장':['save','저장'],'원화 금액 적용':['check','적용'],'저장':['save'],'저장+다음':['saveNext'],'취소':['close'],'일정 복사':['copy'],'사진':['camera'],'장소명 검색':['search'],'외부 카카오맵 검색':['pin','카카오맵'],'Google Maps 검색':['pin','Google'],'확인한 장소명 사용':['check','장소명'],'확인한 장소명 입력':['check','장소명'],'공유 정보 확인':['search','확인'],'일정에 링크 연결':['link','연결'],'연결 링크 복사':['copy'],'날씨 조회':['weather'],'길찾기':['navigation'],'날씨':['weather'],'자동 분류 다시 적용':['refresh','분류'],'준비물 확인':['checklist'],'가계부 확인':['wallet'],'받은 링크로 일정 추가':['calendarAdd','링크'],'받은 링크 취소':['close'],'이 여행 공유':['share'],'이 여행 자료관리':['folder']});
export function compactAction(b,label){const a=actions[label];if(tones[label])b.dataset.tone=tones[label];return a?iconButton(b,a[0],label,a[1]??''):b;}

/* Approved account badge design 3 / guest C. One accessible menu target. */
const accountBadges=Object.freeze({
 master:{color:'#7e22ce',path:'M13 19L21 26 30 13 39 26 47 19 42 43H18Z'},
 member:{color:'#245f88',path:'M39 21a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M13 45C13 28 47 28 47 45'},
 guest:{color:'#15803d',path:'M18 19h24a5 5 0 0 1 5 5v17a5 5 0 0 1-5 5H18a5 5 0 0 1-5-5V24a5 5 0 0 1 5-5z M23 19V12H37V19 M21 25V40 M39 25V40'},
 viewer:{color:'#64748b',path:'M9 30Q30 8 51 30Q30 52 9 30Z M37 30a7 7 0 1 1-14 0 7 7 0 0 1 14 0z'}
});
export function accountBadge(button,role,label){
 const design=accountBadges[role];if(!design)throw Error('Unknown account badge');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 64 64');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
 const part=(tag,attrs)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));svg.append(e);};
 part('circle',{cx:30,cy:30,r:27,fill:design.color});
 part('path',{d:design.path,fill:'none',stroke:'#fff','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'});
 part('circle',{cx:49,cy:48,r:13,fill:'#f8fafc',stroke:design.color,'stroke-width':2});
 part('path',{d:'M42 48H55M50 43L55 48 50 53',fill:'none',stroke:design.color,'stroke-width':2.5,'stroke-linecap':'round','stroke-linejoin':'round'});
 button.replaceChildren(svg);button.dataset.accountBadge=role;button.dataset.icon=role;button.setAttribute('aria-label',label);button.title=label;button.classList.add('compact-icon','icon-only','account-badge');return button;
}


// RC4: contextual modal; keep live DOM inside the owning form/card.
// No form submission, storage or network operation is performed by the popup itself.
export function mountContextPopup(parent,{title,label=title,icon='help',short=''}={}){
 const add=(p,t,text)=>{const e=document.createElement(t);if(text!==undefined)e.textContent=text;p.append(e);return e;};
 const host=add(parent,'div');host.className='context-popup-host';
 const trigger=add(host,'button',label);trigger.type='button';trigger.dataset.contextTrigger='true';iconButton(trigger,icon,label,short);trigger.setAttribute('aria-expanded','false');
 const dialog=document.createElement('dialog'),native=typeof dialog.showModal==='function';
 const panel=native?dialog:document.createElement('div');host.append(panel);panel.className='context-popup';panel.setAttribute('aria-label',title);
 if(native)trigger.setAttribute('aria-haspopup','dialog');else{panel.hidden=true;panel.setAttribute('role','region');}
 const head=add(panel,'div');head.className='context-popup-heading';add(head,'strong',title);const close=add(head,'button','닫기');close.type='button';iconButton(close,'close','닫기');
 const body=add(panel,'div');body.className='context-popup-body';
 let returnFocus=null;
 function restore(){trigger.setAttribute('aria-expanded','false');const target=returnFocus?.isConnected?returnFocus:trigger;returnFocus=null;if(target.isConnected)target.focus({preventScroll:true});}
 function dismiss(){if(native){if(panel.open)panel.close();}else{panel.hidden=true;restore();}}
 function open(){if(!host.isConnected||(native?panel.open:!panel.hidden))return;returnFocus=document.activeElement;
  if(native){try{panel.showModal();}catch{returnFocus=null;return;}}else panel.hidden=false;
  trigger.setAttribute('aria-expanded','true');close.focus({preventScroll:true});
 }
 trigger.addEventListener('click',open);close.addEventListener('click',dismiss);
 if(native){panel.addEventListener('close',restore);panel.addEventListener('cancel',e=>{e.preventDefault();dismiss();});}
 return {host,trigger,panel,body,open,close:dismiss};
}


// Existing persisted Korean category values are authoritative; icons are presentation only.
const categoryDesign=Object.freeze({
 schedule:Object.freeze({'관광':'scenery','식당':'utensils','카페':'cup','숙박':'lodging','장보기':'groceries','쇼핑':'shopping','교통비':'transport','통신,보험':'connection','휴게소':'rest','출발/귀가':'home','기타':'misc'}),
 ledger:Object.freeze({'식당':'utensils','카페/간식':'cup','장보기':'groceries','교통비':'transport','숙박비':'lodging','관광비/입장료':'ticket','통신/보험비':'connection','기념품':'souvenir','쇼핑':'shopping','지인 선물비용':'gift','타인 물건 구입비용':'sharedBuy','기타비용':'misc'})
});
export function categoryIconKey(kind,value){const map=categoryDesign[kind];return map&&Object.hasOwn(map,value)?map[value]:'misc';}
export function categoryIcon(kind,value,{decorative=false}={}){
 const key=categoryIconKey(kind,value),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.9');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('focusable','false');
 svg.classList.add('category-symbol');svg.dataset.categoryIcon=key;svg.dataset.categoryKind=kind;
 if(decorative)svg.setAttribute('aria-hidden','true');else{svg.setAttribute('role','img');svg.setAttribute('aria-label',String(value||'미분류'));const title=document.createElementNS(svg.namespaceURI,'title');title.textContent=String(value||'미분류');svg.append(title);}
 const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',paths[key]);svg.append(p);return svg;
}
export function mountCategoryPicker(select,kind,label){
 // Keep the original native select, exact option values, validation and FormData behavior.
 const owner=select.parentElement;const row=document.createElement('div');row.className='category-select-row';owner.insertBefore(row,select);row.append(select);
 const popup=mountContextPopup(row,{title:label,label:label+' 아이콘 선택',icon:categoryIconKey(kind,select.value)});
 popup.host.classList.add('category-picker');const list=document.createElement('div');list.className='category-picker-grid';popup.body.append(list);
 function refresh(){iconButton(popup.trigger,categoryIconKey(kind,select.value),label+' 아이콘 선택');popup.trigger.title=label+' · '+select.value;}
 function fill(){list.replaceChildren();for(const opt of Array.from(select.options)){const b=document.createElement('button');b.type='button';b.className='category-choice';b.disabled=opt.disabled||select.disabled;b.setAttribute('aria-pressed',String(opt.value===select.value));b.append(categoryIcon(kind,opt.value,{decorative:true}),document.createTextNode(opt.textContent));b.onclick=()=>{if(select.disabled||opt.disabled)return;select.value=opt.value;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));refresh();popup.close();};list.append(b);}}
 popup.trigger.addEventListener('click',fill);select.addEventListener('change',refresh);refresh();return {refresh,popup};
}
