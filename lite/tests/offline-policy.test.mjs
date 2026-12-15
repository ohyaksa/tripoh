import test from 'node:test';
import assert from 'node:assert/strict';
import {OFFLINE_WINDOW_MS,buildSnapshot,checkSnapshot} from '../src/offline-policy.mjs';
const now=1700000000000;
const scope={projectId:'demo-tripoh-lite',kind:'guest',localId:'random-local',tripId:'random-trip'};
const data={trip:{name:'fixture',start:'2027-01-01',token:'secret'},schedules:[{day:1,place:'airport',private:'secret'}],notices:[],photos:[],token:'secret',members:['secret']};
const args={scope,authorizedAt:now,now,serverAuthorized:true,guestAccepted:true,data};
test('approved 7-day window and no token fields',()=>{
 const v=buildSnapshot(args);
 assert.equal(v.expiresAt,now+OFFLINE_WINDOW_MS);
 assert.equal(JSON.stringify(v).includes('secret'),false);
 assert.equal(checkSnapshot(v,scope,now+OFFLINE_WINDOW_MS-1).ok,true);
 assert.equal(checkSnapshot(v,scope,now+OFFLINE_WINDOW_MS).reason,'expired');
});
test('guest acceptance and successful server authorization required',()=>{
 assert.throws(()=>buildSnapshot({...args,guestAccepted:false}));
 assert.throws(()=>buildSnapshot({...args,serverAuthorized:false}));
});
test('member and guest cannot access one another; early expiry and clock rollback',()=>{
 const v=buildSnapshot({...args,authorizationEndsAt:now+1000});
 assert.equal(checkSnapshot(v,{...scope,kind:'member'},now).reason,'scope');
 assert.equal(checkSnapshot(v,{...scope,localId:'other'},now).reason,'scope');
 assert.equal(checkSnapshot(v,scope,now-1).reason,'clock');
 assert.equal(checkSnapshot(v,scope,now+1000).reason,'expired');
 assert.equal(checkSnapshot({...v,expiresAt:now+OFFLINE_WINDOW_MS+1},scope,now).reason,'metadata');
});
test('offline launch cannot extend authorization and malformed photos rejected',()=>{
 const v=buildSnapshot(args);
 assert.equal(checkSnapshot(v,scope,now+100).remainingMs,OFFLINE_WINDOW_MS-100);
 assert.throws(()=>buildSnapshot({...args,now:now+OFFLINE_WINDOW_MS}));
 assert.throws(()=>buildSnapshot({...args,data:{...data,photos:[{image:'https://example.test/private'}]}}));
});

test('only validated Kakao links enter authorized member snapshots, never guest snapshots',()=>{const link='https://kko.to/tKQIbKUJN8';const payload={...data,schedules:[{day:1,place:'점심',kakaoPlaceUrl:link},{day:1,place:'기타',kakaoPlaceUrl:'https://kko.to.evil.example/a'}]};const member=buildSnapshot({...args,scope:{...scope,kind:'member'},data:payload});assert.equal(member.payload.schedules[0].kakaoPlaceUrl,link);assert.equal(Object.hasOwn(member.payload.schedules[1],'kakaoPlaceUrl'),false);assert.equal(Object.hasOwn(buildSnapshot({...args,data:payload}).payload.schedules[0],'kakaoPlaceUrl'),false);});
