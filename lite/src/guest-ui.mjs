import {compactAction} from './ui-icons.mjs';
import {quantity} from './menu-store.mjs';
const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=String(s);p.append(e);return e;};
const won=n=>Number(n).toLocaleString('ko-KR')+'원';
function button(p,text,run,onError){const b=add(p,'button',text);b.type='button';compactAction(b,text);b.onclick=async()=>{b.disabled=true;try{await run();}catch(e){onError(e);}finally{b.disabled=false;}};return b;}
export function mountGuestOrders(root,api,key,{error,active=()=>true}){let seq=0,busy=false;
 async function load(){
  const stamp=++seq;root.replaceChildren();add(root,'p','공유 메뉴 조회 중');const menus=await api.guests.catalog(key);const current=()=>active()&&stamp===seq;if(!current())return;root.replaceChildren();
  if(!menus.length){add(root,'p','등록된 메뉴판이 없습니다. 마스터에게 메뉴판 공유를 요청하세요.');return;}
  add(root,'h3','식당·카페 메뉴 주문');add(root,'small','수량을 선택하고 저장을 누르면, 저장된 주문만 별도 내역에 표시됩니다.');
  for(const menu of menus){
   const a=add(root,'article');a.className='guest-menu-card';add(a,'h3',menu.day+'일차 '+menu.time+' · '+menu.place);add(a,'small',menu.open?'주문 가능':'주문 마감');
   let saved=null,pending=null,version=0;
   const receipt=add(a,'section');receipt.className='saved-order-summary';add(receipt,'h4','저장된 내 주문');const savedBody=add(receipt,'div');add(savedBody,'small','저장된 주문을 조회하세요.');
   const update=()=>{if(!current()||!saved)return;savedBody.replaceChildren();let sum=0,count=0,unknown=0;for(const [id,qty] of saved){if(qty<=0)continue;count+=qty;const item=menu.items.find(i=>i.id===id);if(!item){unknown+=qty;add(savedBody,'p','현재 메뉴판에 없는 저장 주문 · '+qty+'개');continue;}sum+=qty*item.price;const line=add(savedBody,'div');line.className='saved-order-row';add(line,'span',item.name+' × '+qty);add(line,'strong',won(qty*item.price));}if(!count)add(savedBody,'p','저장된 주문이 없습니다.');add(savedBody,'strong','내 주문 합계 '+won(sum));add(savedBody,'small','총 수량 '+count+'개'+(unknown?' · 가격 미확인 '+unknown+'개 제외':'')+' · 저장된 수량 기준');};
   const read=async()=>{if(busy)throw Error('주문 저장 중입니다.');if(!pending)pending=(async()=>{try{const orders=await api.guests.readOrders(key,menu.id);if(current()){saved=new Map(orders.map(o=>[o.id,quantity(o.qty)]));update();}return saved;}finally{pending=null;}})();return pending;};
   button(receipt,'저장된 주문 조회·갱신',async()=>{if(!current())return;await read();},error);
   savedBody.textContent='저장된 주문 조회 중…';await read().catch(()=>{if(current()){savedBody.textContent='저장된 주문 조회 실패 · 위 조회 버튼으로 다시 확인하세요.';}});if(!current())return;
   const d=add(a,'details');add(d,'summary','메뉴 선택 · 내 주문');const body=add(d,'div');d.ontoggle=async()=>{
    const n=++version;if(!d.open){body.replaceChildren();return;}body.replaceChildren();add(body,'p','내 주문 조회 중');
    try{await read();if(!current()||n!==version||!d.open)return;body.replaceChildren();const inputs=[];
     for(const item of menu.items){
      const row=add(body,'article');add(row,'strong',item.name+' · '+won(item.price));const qrow=add(row,'div');qrow.className='qty-controls compact-order';const q=add(qrow,'input');q.type='number';q.min='0';q.max='99';q.step='1';q.value=String(saved.get(item.id)??0);q.setAttribute('aria-label',item.name+' 주문 수량');inputs.push({q,enabled:menu.open&&item.enabled});if(!menu.open||!item.enabled){q.disabled=true;add(row,'small','주문 변경 불가');continue;}
      const minus=button(qrow,'−',()=>{if(!busy)q.value=String(Math.max(0,(Number(q.value)||0)-1));},error),plus=button(qrow,'+',()=>{if(!busy)q.value=String(Math.min(99,(Number(q.value)||0)+1));},error);minus.setAttribute('aria-label',item.name+' 감소');plus.setAttribute('aria-label',item.name+' 증가');const msg=add(row,'small');
      const saveOrder=button(qrow,'저장',async()=>{if(busy||!current())return;const value=quantity(q.value);busy=true;inputs.forEach(x=>x.q.disabled=true);try{if(pending)await pending;await api.guests.save(key,menu.id,item.id,value);if(!current())return;saved.set(item.id,value);update();msg.textContent='저장 완료';}catch(e){if(current())msg.textContent='저장 실패 · 기존 저장 내역은 유지됩니다.';throw e;}finally{busy=false;inputs.forEach(x=>{if(x.q.isConnected)x.q.disabled=!x.enabled;});}},error);saveOrder.setAttribute('aria-label','이 메뉴 저장');saveOrder.classList.add('order-save');
     }
    }catch(e){if(current()&&n===version){body.replaceChildren();add(body,'p','주문 조회 실패 · 메뉴를 다시 열어 주세요.');error(e);}}
   };
  }
 }
 return {load,clear(){seq++;root.replaceChildren();}};
}
