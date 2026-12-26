import test from 'node:test';import assert from 'node:assert/strict';
import {menuItem,quantity,orderTotals,createMenuStore} from '../src/menu-store.mjs';
import {guestName,guestOrderId,mergeGuestOrders} from '../src/guest-store.mjs';
import {validImage,LIMIT,createMediaStore} from '../src/media-store.mjs';
test('메뉴 가격·수량 검증, 종료 메뉴 주문 합계 보존',()=>{assert.throws(()=>menuItem({name:'x',price:-1}));assert.throws(()=>quantity(100));const v=orderTotals([{...menuItem({name:'가상 메뉴',price:2000}),enabled:false,orders:[{id:'a',name:'가상 회원',qty:2}]}]);assert.equal(v.total,4000);assert.equal(v.people[0].amount,4000);assert.equal(v.qty,2);});
test('사진 형식·크기·용량 제한',()=>{const x={image:'data:image/webp;base64,YQ==',width:800,height:600};assert.equal(validImage(x),true);assert.equal(validImage({...x,width:1200}),false);assert.equal(validImage({...x,width:1200},true),true);assert.equal(validImage({...x,image:'data:image/svg+xml;base64,YQ=='}),false);assert.equal(validImage({...x,image:'data:image/jpeg;base64,'+'A'.repeat(LIMIT)}),false);});

test('영수증 1~3 및 여행 사진 1~5 저장 경로와 개별 슬롯 보존',async()=>{const docs=new Map();const db={doc:(_f,...p)=>p.join('/'),collection:(_f,...p)=>p.join('/'),serverTimestamp:()=> 'fixture-time',setDoc:async(p,v)=>docs.set(p,v),getDocsFromServer:async p=>({docs:[...docs].filter(([k])=>k.startsWith(p+'/')).map(([k,v])=>({id:k.split('/').at(-1),data:()=>v}))})};const store=createMediaStore({db,f:{},session:async()=>({role:'master'})});const image={image:'data:image/webp;base64,YQ==',width:800,height:600};for(let n=1;n<=3;n++)await store.save('t','e',n,image,true);for(let n=1;n<=5;n++)await store.save('t','s',n,image,false);assert.deepEqual((await store.list('t','e',true)).map(x=>x.id),['1','2','3']);assert.deepEqual((await store.list('t','s',false)).map(x=>x.id),['1','2','3','4','5']);await assert.rejects(store.save('t','e',4,image,true));assert.equal(docs.size,8);});

test('인증과 서버 쓰기 대기 구분, 같은 슬롯 중복 및 삭제 차단',async()=>{let authDone,writeDone;const auth=new Promise(r=>authDone=r),write=new Promise(r=>writeDone=r);const events=[];let calls=0;const db={doc:(_f,...p)=>p.join('/'),serverTimestamp:()=>0,setDoc:async()=>{calls++;await write;},deleteDoc:async()=>{throw Error('must not delete');}};const store=createMediaStore({db,f:{},session:()=>auth});const image={image:'data:image/webp;base64,YQ==',width:800,height:600};const work=store.save('t','e',2,image,true,{onStage:s=>events.push(s)});assert.equal(store.pendingSlots('t','e',true)[0].stage,'auth');await assert.rejects(store.save('t','e',2,image,true),/기존 저장/);await assert.rejects(store.remove('t','e',2,true),/저장 응답/);authDone();await Promise.resolve();await Promise.resolve();assert.equal(store.pendingSlots('t','e',true)[0].stage,'write');assert.equal(calls,1);writeDone();await work;assert.deepEqual(events,['auth','write','ack']);assert.deepEqual(store.pendingSlots('t','e',true),[]);});

test('master proxy order uses current trip group and stable identity, no email persisted',async()=>{const target={id:'d'.repeat(48),email:'test@example.com'},docs=new Map([['trips/t',{groupId:'g'}],['members/test@example.com',{memberId:target.id,name:'가상 회원',groupId:'g',active:true}]]);const db={doc:(_f,...p)=>p.join('/'),getDocFromServer:async p=>({exists:()=>docs.has(p),data:()=>docs.get(p)}),setDoc:async(p,v)=>docs.set(p,v)};let user={role:'master'};const store=createMenuStore({db,f:{},session:async()=>user});await store.saveOrder('t','s','i',2,target);assert.deepEqual(docs.get('trips/t/menus/s/items/i/orders/'+target.id),{qty:2,name:'가상 회원'});docs.get('members/test@example.com').groupId='other';await assert.rejects(store.saveOrder('t','s','i',3,target),/활성 회원/);docs.get('members/test@example.com').groupId='g';docs.get('members/test@example.com').active=false;await assert.rejects(store.saveOrder('t','s','i',3,target),/활성 회원/);user={role:'member',memberId:target.id,name:'가상 회원'};await assert.rejects(store.saveOrder('t','s','i',3,target),/마스터만/);});
test('guest IDs distinct from registered member, combined order totals',()=>{const id='a'.repeat(48),items=[{id:'i',name:'식사',price:1500,enabled:true,orders:[{id,name:'회원',qty:1}]}];const rows=mergeGuestOrders(items,[{participantId:id,name:'초대자',orders:[{id:'i',qty:2}]}]);const v=orderTotals(rows);assert.equal(v.qty,3);assert.equal(v.total,4500);assert.equal(v.people.length,2);assert.equal(v.people[1].id,guestOrderId(id));assert.equal(guestName(' 초대자 '),'초대자');assert.throws(()=>guestName(' '));assert.throws(()=>guestOrderId('bad'));});
import {independentCoverRecord,independentCoverView,assertCoverEditable} from '../src/independent-cover.mjs';
import {test as coverTest} from 'node:test';
import coverAssert from 'node:assert/strict';
coverTest('FIX-06 independent cover record roundtrip and existing image limits',()=>{
 const image={image:'data:image/jpeg;base64,AAAA',width:384,height:288};
 coverAssert.deepEqual(independentCoverRecord(JSON.parse(JSON.stringify(image))),image);
 coverAssert.equal(independentCoverView(image).src,image.image);
 coverAssert.throws(()=>independentCoverRecord({...image,width:801}));
 coverAssert.throws(()=>independentCoverRecord({...image,image:'https://example.com/photo'}));
});
coverTest('FIX-06 isolated cover edit guard',()=>{
 coverAssert.doesNotThrow(()=>assertCoverEditable({status:'완료 대기중'},'master'));
 for(const trip of [{status:'여행완료'},{status:'일정완료'},{archived:true}])coverAssert.throws(()=>assertCoverEditable(trip,'master'));
 coverAssert.throws(()=>assertCoverEditable({},'member'));
});

coverTest('FIX-06 independent media path without schedule and no overwrite of existing photos',async()=>{
 const docs=new Map([['trips/t/schedules/s/photos/1',{image:'original'}]]);const db={doc:(_f,...p)=>p.join('/'),serverTimestamp:()=> 'fixture-time',setDoc:async(p,v)=>docs.set(p,v),getDocFromServer:async p=>({exists:()=>docs.has(p),data:()=>docs.get(p)}),deleteDoc:async p=>docs.delete(p)};
 const media=createMediaStore({db,f:{},session:async()=>({role:'master'})});const image={image:'data:image/jpeg;base64,AAAA',width:384,height:288};await media.saveCover('t',image);coverAssert.deepEqual(independentCoverRecord(await media.getCover('t')),image);await media.removeCover('t');coverAssert.equal(await media.getCover('t'),null);coverAssert.deepEqual(docs.get('trips/t/schedules/s/photos/1'),{image:'original'});
});
