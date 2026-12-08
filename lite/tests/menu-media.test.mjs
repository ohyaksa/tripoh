import test from 'node:test';import assert from 'node:assert/strict';
import {menuItem,quantity,orderTotals} from '../src/menu-store.mjs';
import {validImage,LIMIT} from '../src/media-store.mjs';
test('메뉴 가격·수량 검증, 종료 메뉴 주문 합계 보존',()=>{assert.throws(()=>menuItem({name:'x',price:-1}));assert.throws(()=>quantity(100));const v=orderTotals([{...menuItem({name:'가상 메뉴',price:2000}),enabled:false,orders:[{id:'a',name:'가상 회원',qty:2}]}]);assert.equal(v.total,4000);assert.equal(v.people[0].amount,4000);assert.equal(v.qty,2);});
test('사진 형식·크기·용량 제한',()=>{const x={image:'data:image/webp;base64,YQ==',width:800,height:600};assert.equal(validImage(x),true);assert.equal(validImage({...x,width:1200}),false);assert.equal(validImage({...x,width:1200},true),true);assert.equal(validImage({...x,image:'data:image/svg+xml;base64,YQ=='}),false);assert.equal(validImage({...x,image:'data:image/jpeg;base64,'+'A'.repeat(LIMIT)}),false);});
