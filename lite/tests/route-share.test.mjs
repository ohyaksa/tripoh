import test from 'node:test';import assert from 'node:assert/strict';
import {pointsFor,tripDate,forecastAllowed,locationLink,legLink,forecast} from '../src/route-weather.mjs';
import {publicPhoto,tokenFrom} from '../src/share-store.mjs';
import {projectShare} from '../src/core.mjs';
test('좌표와 일정 순서, 7일 예보 범위, 외부 지도 URL',()=>{const rows=[{day:1,time:'10:00',lat:37,lng:127,place:'A'},{day:1,time:'09:00',lat:null,lng:null,place:'B'}];assert.equal(pointsFor(rows)[0].number,2);assert.equal(tripDate('2027-04-01',2),'2027-04-02');assert.equal(forecastAllowed('2027-04-08','2027-04-01'),true);assert.equal(forecastAllowed('2027-04-09','2027-04-01'),false);assert.equal(new URL(locationLink(rows[1])).searchParams.get('query'),'B');assert.equal(new URL(legLink(rows[0],rows[1])).searchParams.get('origin'),'37,127');});
test('날씨 API 응답만 표시하며 예보 없음은 거부',async()=>{const s={day:1,lat:37,lng:127};let requested=false;const f=async u=>{requested=true;assert.equal(new URL(u).hostname,'api.open-meteo.com');return {ok:true,json:async()=>({daily:{time:['2027-04-02'],temperature_2m_min:[3],temperature_2m_max:[13],weather_code:[1],precipitation_probability_max:[20]}})};};assert.equal((await forecast(s,'2027-04-02','2027-04-01',f)).max,13);assert.ok(requested);await assert.rejects(forecast(s,'2027-04-12','2027-04-01',()=>{throw Error('network must not run');}));});
test('공개 사진의 허용 필드만 복제, 토큰 검증, 공개 좌표',()=>{const t='a'.repeat(48);assert.equal(tokenFrom('https://example.com/#share='+t),t);assert.throws(()=>tokenFrom('bad'));const photo=publicPhoto({image:'data:image/webp;base64,YQ==',width:800,height:600,caption:'가상',receipt:'secret'});assert.equal(photo.receipt,undefined);assert.throws(()=>publicPhoto({...photo,width:900}));const snap=projectShare({trips:[{id:'a',name:'A'}],schedules:[{tripId:'a',day:1,lat:37,lng:127,phone:'secret'}]},'a');assert.equal(snap.schedules[0].lat,37);assert.equal(snap.schedules[0].phone,undefined);});

test('동일 좌표 날짜 동시 예보는 하나의 요청으로 합치고 캐시 재사용',async()=>{
 const p={day:1,lat:38.25,lng:128.75},date='2027-04-04',today='2027-04-01';let count=0;
 const fetcher=async()=>{count++;return {ok:true,json:async()=>({daily:{time:[date],temperature_2m_min:[4],temperature_2m_max:[14],weather_code:[1],precipitation_probability_max:[30]}})};};
 const [a,b]=await Promise.all([forecast(p,date,today,fetcher),forecast(p,date,today,fetcher)]);assert.deepEqual(a,b);assert.equal(count,1);assert.equal((await forecast(p,date,today,fetcher)).max,14);assert.equal(count,1);
});
