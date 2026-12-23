import test from 'node:test';import assert from 'node:assert/strict';
import {mapProvider,validCoords,locationLink,legLink,configureKakao,hasKakaoConfig} from '../src/map-provider.mjs';
import {projectShare} from '../src/core.mjs';
test('국내와 해외 지도 제공업체 및 구형 여행 분류',()=>{for(const v of ['domestic','kr'])assert.equal(mapProvider(v),'kakao');for(const v of ['overseas','global'])assert.equal(mapProvider(v),'google');assert.equal(mapProvider(undefined),null);});
test('국내 지도와 출발·도착지 길찾기는 카카오맵, 좌표 없는 장소는 검색으로 연결',()=>{const a={place:'가상 A, 식당',lat:37,lng:127},b={place:'가상 B',lat:37.1,lng:127.1};const l=locationLink(a,'domestic'),r=legLink(a,b,'kr');assert.equal(new URL(l).hostname,'map.kakao.com');assert.match(decodeURIComponent(l),/가상 A  식당,37,127/);assert.match(new URL(r).pathname,/^\/link\/from\/.+\/to\//);assert.match(legLink({place:'A'},b,'domestic'),/\/link\/to\//);assert.match(locationLink({place:'가상 장소'},'kr'),/\/link\/search\//);assert.match(legLink(a,{place:'B'},'kr'),/\/link\/search\//);assert.equal(new URL(legLink(a,b,'overseas')).hostname,'www.google.com');assert.equal(validCoords({lat:null,lng:127}),false);});
test('공유 자료는 국내·해외 구분만 추가, 미확인 분류는 추측하지 않음',()=>{const snap=scope=>projectShare({trips:[{id:'x',scope,name:'가상 여행',groupId:'PRIVATE'}]},'x');assert.equal(snap('kr').trip.scope,'domestic');assert.equal(snap('global').trip.scope,'overseas');assert.equal(snap(undefined).trip.scope,undefined);assert.equal(snap('kr').trip.groupId,undefined);});
test('카카오 SDK는 명시적 웹 키 구성 시에만 사용',()=>{configureKakao('');assert.equal(hasKakaoConfig(),false);configureKakao('invalid');assert.equal(hasKakaoConfig(),false);configureKakao('a'.repeat(32));assert.equal(hasKakaoConfig(),true);configureKakao('');});

import {googleDayLinks} from '../src/map-provider.mjs';
test('free Google day links split mobile waypoints without dropping adjacent route segments',()=>{const rows=Array.from({length:10},(_,i)=>({place:'장소 '+i,lat:35+i/100,lng:129}));const r=googleDayLinks(rows);assert.deepEqual(r.map(x=>[x.from,x.to]),[[1,5],[5,9],[9,10]]);for(const x of r){const u=new URL(x.url);assert.equal(u.hostname,'www.google.com');assert.equal(u.searchParams.get('api'),'1');assert.equal(u.searchParams.has('key'),false);assert.ok((u.searchParams.get('waypoints')??'').split('|').length<=3);}});

import {tripSearchRegions,regionalPlaceQuery,placeSearchUrl,prioritizeDomesticResults,domesticSearchGroup} from '../src/map-provider.mjs';
test('saved trip region scopes domestic and overseas search without guessing device location',()=>{
 const kr={scope:'domestic',region:'경상도',area:'경주'};
 const jp={scope:'overseas',region:'일본',country:'일본',area:'오사카'};
 assert.deepEqual(tripSearchRegions(kr),['경주']);assert.equal(regionalPlaceQuery('스타벅스',kr),'경주 스타벅스');
 assert.equal(regionalPlaceQuery('경주 스타벅스',kr),'경주 스타벅스');
 assert.equal(regionalPlaceQuery('스타벅스',kr,false),'스타벅스');
 assert.equal(regionalPlaceQuery('스타벅스',jp),'일본 오사카 스타벅스');
 assert.equal(regionalPlaceQuery('오사카 스타벅스',jp),'일본 오사카 스타벅스');
 assert.equal(regionalPlaceQuery('호텔',{scope:'overseas',region:'아시아',area:'방콕'}),'방콕 호텔');
 assert.equal(regionalPlaceQuery('카페',{scope:'domestic',region:'제주도'}),'카페');
 assert.equal(regionalPlaceQuery('카페',{scope:'domestic',name:'추정 금지'}),'카페');
 assert.equal(regionalPlaceQuery(' ',jp),'');
 assert.equal(new URL(placeSearchUrl(regionalPlaceQuery('라멘',jp),'overseas')).searchParams.get('query'),'일본 오사카 라멘');
});
test('broad domestic labels never enter keyword or external search, only prioritize returned addresses',()=>{const groups=['수도권','충청권','전라도','경상도','강원도','제주도'];for(const region of groups){const trip={scope:'domestic',region};assert.equal(domesticSearchGroup(trip),region);assert.equal(regionalPlaceQuery('메디신월드약국',trip),'메디신월드약국');assert.equal(decodeURIComponent(placeSearchUrl(regionalPlaceQuery('메디신월드약국',trip),'domestic')).split('/').at(-1),'메디신월드약국');}const metro={scope:'domestic',region:'수도권'};const rows=[{address_name:'부산 해운대구'},{road_address_name:'경기 수원시'},{address_name:'서울특별시 강남구'},{address_name:'인천 중구'}];const r=prioritizeDomesticResults(rows,metro);assert.deepEqual(r.rows,[rows[1],rows[2],rows[3],rows[0]]);assert.equal(r.matched,3);assert.deepEqual(prioritizeDomesticResults(rows,metro,false).rows,rows);assert.equal(prioritizeDomesticResults([rows[0]],metro).matched,0);assert.equal(regionalPlaceQuery('약국',{...metro,area:'수원시'}),'수원시 약국');assert.equal(regionalPlaceQuery('수원시 약국',metro),'수원시 약국');assert.equal(regionalPlaceQuery('호텔 · 체크아웃',metro),'호텔');});

import {parseKakaoShare} from '../src/map-provider.mjs';
test('consumer share parser: two supplied structures, newline variants, bad links and incomplete data',()=>{const samples=[['메디신월드약국','경기 수원시 팔달구 정조로715번길 18 1층 (매교동)','https://kko.to/vlTn8HmL0i'],['은미식당','경기 수원시 팔달구 정조로709번길 65 (매교동)','https://kko.to/tKQIbKUJN8']];for(const [name,address,url] of samples){const expected={name,address,url};assert.deepEqual(parseKakaoShare('[카카오맵] '+name+'\n'+address+'\n\n'+url),expected);assert.deepEqual(parseKakaoShare('\uFEFF[카카오맵] '+name+'\r\n'+address+'\r\n'+url+'\r\n'),expected);}assert.throws(()=>parseKakaoShare('[카카오맵] 식당\n주소\nhttps://kko.to.evil.example/a'));assert.throws(()=>parseKakaoShare('[카카오맵] 식당\nhttps://kko.to/a'));assert.throws(()=>parseKakaoShare('[카카오맵] 식당\n주소\nhttps://evil@kko.to/a'));});

test('saved Kakao link is opened directly, never an unsafe URL',()=>{const link='https://kko.to/tKQIbKUJN8';assert.equal(locationLink({place:'점심',kakaoPlaceUrl:link},'domestic'),link);assert.notEqual(locationLink({place:'점심',kakaoPlaceUrl:'javascript:alert(1)'},'domestic'),'javascript:alert(1)');});

test('Kakao saved URL is a place link and not a calculated route',()=>{const link='https://kko.to/tKQIbKUJN8';const route=externalRoutes(null,{place:'점심',kakaoPlaceUrl:link},'domestic').find(x=>x.id==='kakao');assert.equal(route.url,link);assert.equal(route.kind,'장소 연결');});

import {externalRoutes} from '../src/map-provider.mjs';

import {categorySearchTerms,providerSearchUrl} from '../src/map-provider.mjs';
import {test as searchTest} from 'node:test';
import searchAssert from 'node:assert/strict';
searchTest('category suggestions preserve unrestricted search and return independent arrays',()=>{searchAssert.deepEqual(categorySearchTerms('관광'),['관광명소','박물관','전망대']);searchAssert.deepEqual(categorySearchTerms('기타'),[]);searchAssert.deepEqual(categorySearchTerms('__proto__'),[]);const a=categorySearchTerms('식당');a.push('test');searchAssert.equal(categorySearchTerms('식당').length,2);});
searchTest('explicit external provider selection encodes query and rejects invalid provider',()=>{const q='서울 & 카페';for(const [id,host] of [['kakao','map.kakao.com'],['google','www.google.com'],['naver','map.naver.com']]){const u=new URL(providerSearchUrl(q,id));searchAssert.equal(u.hostname,host);searchAssert.ok(decodeURIComponent(u.href).replaceAll('+',' ').includes(q));}searchAssert.throws(()=>providerSearchUrl('', 'google'));searchAssert.throws(()=>providerSearchUrl(q,'invalid'));});
