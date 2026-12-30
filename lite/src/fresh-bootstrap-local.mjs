// New empty emulator only. Explicitly invoked from the trusted host, never browser.
// Does NOT reset, erase, migrate, enable a deployed app, or accept target URLs.
import {verifyLocalGoogleIdToken} from './plan-fresh-auth-local.mjs';
const projectId='demo-tripoh-g2-003',databaseId='(default)',generation='g3-010-fresh',schema='tripoh-plan-v2';
const root='projects/'+projectId+'/databases/'+databaseId+'/documents';
const ep='http://127.0.0.1:8787/v1/'+root;
const guard=()=>{if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('신규 DB 격리 환경 확인');};
const call=async(s,body)=>{guard();const r=await fetch(ep+s,{method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('격리 DB 요청 거부 '+r.status);return r.json();};
export async function bootstrapEmptyFreshLocal({token,expectedUid,expectedEmail,confirmation}){
 guard();
 if(confirmation!=='INITIALIZE_EMPTY_DEMO_ONLY'||typeof expectedUid!=='string'||typeof expectedEmail!=='string')throw Error('빈 격리 DB 관리자 확인');
 const who=await verifyLocalGoogleIdToken(token);
 if(who.uid!==expectedUid||who.email!==expectedEmail)throw Error('지정 관리자 불일치');
 // Never auto-adopt any existing data. Host must have exclusive access for initial seed.
 const listing=await call(':listCollectionIds',{pageSize:1});
 if(listing.collectionIds?.length||listing.nextPageToken)throw Error('빈 DB가 아닙니다 · 변경 없음');
 const doc=(path,fields)=>({update:{name:root+'/'+path,fields:Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,{stringValue:v}]))},currentDocument:{exists:false}});
 // Pair is atomic and create-only; a competing bootstrap cannot replace owner or generation.
 await call(':commit',{writes:[doc('system/master',{uid:who.uid}),doc('system/freshGeneration',{projectId,databaseId,generation,schema})]});
 return {initialized:true,projectId,databaseId,generation};
}
