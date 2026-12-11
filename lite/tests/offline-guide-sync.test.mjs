import test from 'node:test';
import assert from 'node:assert/strict';
import {createGuideNotes} from '../src/guide-notes.mjs';
import {createOfflineSync} from '../src/offline-sync.mjs';
import {makeDraft} from '../src/offline-queue.mjs';
const key='krDeparture-dutyfree',scope={projectId:'demo-tripoh-lite',kind:'member',localId:'uid',tripId:'t1'};
const photo={image:'data:image/jpeg;base64,AAAA',width:1,height:1};
const input={memo:'fixture',photos:[photo],checked:true};
function fixture(){
 const path='trips/t1/guideNotes/'+key;
 const map=new Map([['trips/t1',{groupId:'g1',status:'여행중'}],['groups/g1',{representativeMemberIds:['m1'],masterParticipates:false}],[path,{memo:'old',photos:[],rev:1,published:false}]]);
 let writes=0,uid='uid',role='member',lost=false,shareFail=false;
 const snap=p=>({exists:()=>map.has(p),data:()=>map.get(p)});
 const db={doc:(_, ...p)=>({path:p.join('/'),id:p.at(-1)}),getDocFromServer:async r=>snap(r.path),collection:(_, ...p)=>p.join('/'),query:p=>p,where:()=>null,getDocsFromServer:async()=>{if(shareFail)throw Error('share error');return {docs:[]};},runTransaction:async(_,fn)=>{const pending=[];const out=await fn({get:async r=>snap(r.path),set:(r,v)=>pending.push([r.path,v])});for(const [k,v] of pending){map.set(k,v);writes++;}if(lost)throw Object.assign(Error('ack lost'),{code:'unavailable'});return out;}};
 const session=async()=>({uid,role,memberId:'m1',groupId:'g1',groupIds:['g1']});
 return {map,path,session,guideNotes:createGuideNotes({db,f:{},session}),writes:()=>writes,lose:()=>{lost=true;},failShare:()=>{shareFail=true;},user:v=>{uid=v;},role:v=>{role=v;}};
}
test('explicit publication consent; revision conflict never overwrites',async()=>{
 const f=fixture();await assert.rejects(f.guideNotes.syncOfflineNote('t1',key,input,1,'uid'),{code:'publication-consent'});assert.equal(f.writes(),0);
 const saved=await f.guideNotes.syncOfflineNote('t1',key,input,1,'uid',{allowPublish:true});assert.equal(saved.status,'confirmed');assert.equal(f.map.get(f.path).rev,2);assert.equal(f.map.get(f.path).published,true);
 await assert.rejects(f.guideNotes.syncOfflineNote('t1',key,{...input,memo:'other'},1,'uid',{allowPublish:true}),{code:'conflict'});assert.equal(f.writes(),1);
});
test('lost acknowledgement read verifies exact revision and photos, never writes again',async()=>{
 const f=fixture();f.lose();await assert.rejects(f.guideNotes.syncOfflineNote('t1',key,input,1,'uid',{allowPublish:true}),{code:'unavailable'});
 assert.deepEqual(await f.guideNotes.syncOfflineNote('t1',key,input,1,'uid',{verifyOnly:true}),{status:'confirmed',recordId:key,sharePending:true});
 await assert.rejects(f.guideNotes.syncOfflineNote('t1',key,{...input,photos:[]},1,'uid',{verifyOnly:true}),{code:'conflict'});assert.equal(f.writes(),1);
});
test('share failure is separate from confirmed source; wrong UID and lost representative rejected',async()=>{
 const f=fixture();f.failShare();assert.equal((await f.guideNotes.syncOfflineNote('t1',key,input,1,'uid',{allowPublish:true})).sharePending,true);
 f.user('other');await assert.rejects(f.guideNotes.syncOfflineNote('t1',key,input,2,'uid',{allowPublish:true}),{code:'permission-denied'});
 f.user('uid');f.map.set('groups/g1',{representativeMemberIds:[]});await assert.rejects(f.guideNotes.syncOfflineNote('t1',key,input,2,'uid',{allowPublish:true}),{code:'permission-denied'});assert.equal(f.writes(),1);
});
test('queue consent gate retains draft; actual confirmation preserves share-pending receipt',async()=>{
 const f=fixture();f.failShare();let row=makeDraft(scope,{kind:'guide-note-edit',recordId:key,baseRev:1,payload:input},{now:1,opId:'op1'});
 const q={listDrafts:async()=>[row],transitionDraft:async(s,id,next,opts)=>{assert.equal(row.state,opts.expectedState);if(next==='queued')assert.equal(opts.noWriteReason,'publication-consent');row={...row,state:next,receipt:opts.serverReceipt};return row;}};
 const sync=createOfflineSync({api:{session:f.session,guideNotes:f.guideNotes},projectId:scope.projectId,queue:q});
 await assert.rejects(sync.sendGuideNote(scope,'op1'),{code:'publication-consent'});assert.equal(row.state,'queued');assert.equal(f.writes(),0);
 assert.equal((await sync.sendGuideNote(scope,'op1',{allowPublish:true})).state,'confirmed');assert.equal(row.receipt.sharePending,true);
});

import {editableOfflineNotes} from '../src/offline-note-ui.mjs';
test('new note topics use trip scope; malformed existing record not treated as absent',()=>{const notes=editableOfflineNotes({trip:{scope:'overseas'},notes:[{topic:key,rev:1,memo:'old',photos:[]},{topic:'krDeparture-lounge',memo:'bad',photos:[]}]});assert.equal(notes.find(n=>n.topic===key).rev,1);assert.equal(notes.some(n=>n.topic==='krDeparture-lounge'),false);assert.equal(notes.find(n=>n.topic==='krDeparture-flight').rev,0);assert.equal(notes.some(n=>n.topic==='road-rest'),false);assert.deepEqual(editableOfflineNotes({trip:{scope:''},notes:[]}),[]);});
test('new offline note uses revision zero; existing server creation conflicts',async()=>{const f=fixture();const newKey='krDeparture-lounge';assert.equal((await f.guideNotes.syncOfflineNote('t1',newKey,input,0,'uid',{allowPublish:true})).status,'confirmed');assert.equal(f.map.get('trips/t1/guideNotes/'+newKey).rev,1);await assert.rejects(f.guideNotes.syncOfflineNote('t1',newKey,{...input,memo:'another'},0,'uid',{allowPublish:true}),{code:'conflict'});assert.equal(f.writes(),1);});
