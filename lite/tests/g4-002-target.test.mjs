import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {validateProductionPin,markerMatches,freshOfflineNamespace,DEMO_MARKER} from '../src/g4-target.mjs';
import {createProductionFreshSdkApi} from '../src/fresh-sdk-auth.mjs';
import {freshAppMode,freshWorkerTransition} from '../src/fresh-app-mode.mjs';
import {stageProduction,renderProductionRules} from '../tools/g4-stage-production.mjs';
import {createTrustedIdentityPreflight,classifyExistingPath} from '../tools/g4-trusted-identity.mjs';
const pin={origin:'https://ai-tripoh.github.io',scope:'/lite/',databaseId:'(default)',generation:'g4-'+'a'.repeat(32),firebase:{projectId:'tripoh-g4-fixture',authDomain:'tripoh-g4-fixture.firebaseapp.com',apiKey:'AIza'+'x'.repeat(35),appId:'1:123456:web:abcdef'}};
const loc=new URL(pin.origin+pin.scope),cfg={productionFresh:true},m={projectId:pin.firebase.projectId,databaseId:pin.databaseId,generation:pin.generation,schema:'tripoh-plan-v2'};
const rules=await readFile(new URL('../firestore.g3fresh-g3011r.rules',import.meta.url),'utf8');
test('T01 unarmed checkpoint: no SDK call or fallback; exact pin format only',async()=>{
 let loaded=0;await assert.rejects(()=>createProductionFreshSdkApi(cfg,{loc,sdkLoader:async()=>{loaded++;}}));assert.equal(loaded,0);
 assert.throws(()=>freshAppMode(cfg,loc));assert.throws(()=>validateProductionPin({...pin,databaseId:'other'}));
 assert.throws(()=>validateProductionPin({...pin,firebase:{...pin.firebase,projectId:'demo-tripoh-g2-003'}}));
 assert.throws(()=>validateProductionPin({...pin,firebase:{...pin.firebase,authDomain:'wrong.example'}}));
 assert.throws(()=>validateProductionPin({...pin,origin:'https://other.example'}));assert.equal(markerMatches(DEMO_MARKER,m),false);
});
test('T02 offline-only exact Rules and staging output, no overwrite',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'g4-stage-')),out=join(dir,'stage');
 try{await stageProduction({pin,baseRules:rules,outDir:out});const r=await readFile(join(out,'firestore.g4-production.rules'),'utf8');
 assert.equal(r,renderProductionRules(rules,pin));assert.ok(r.includes("database == '(default)'"));assert.ok(r.includes(m.generation));assert.ok(!r.includes(DEMO_MARKER.projectId));assert.ok(r.includes('allow read, write: if false;'));
 assert.equal(r.replace("database == '(default)' && ",'').replace(m.projectId,DEMO_MARKER.projectId).replace(m.generation,DEMO_MARKER.generation),rules);
 await assert.rejects(()=>stageProduction({pin,baseRules:rules,outDir:out}));assert.throws(()=>renderProductionRules(rules.replace('return g ==','return g !='),pin));}finally{await rm(dir,{recursive:true,force:true});}
});
test('T03 staged actual production branch with stub network: old Firebase UID/role, separate public SDK, marker fail-closed',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'g4-app-')),out=join(dir,'stage');
 try{
 await stageProduction({pin,baseRules:rules,outDir:out});
 // Copy source graph, then use only fixture pin. No real SDK network.
 await cp(new URL('../src/',import.meta.url),join(dir,'src'),{recursive:true});await cp(join(out,'src/g4-production-pin.mjs'),join(dir,'src/g4-production-pin.mjs'));
 const {createProductionFreshSdkApi:create}=await import(pathToFileURL(join(dir,'src/fresh-sdk-auth.mjs')));
 const {freshAppMode:mode}=await import(pathToFileURL(join(dir,'src/fresh-app-mode.mjs')));
 assert.throws(()=>mode({},loc));assert.throws(()=>mode(cfg,new URL('https://other.example/lite/')));
 let marker=m,master={uid:'existing-uid'},member={email:'member@example.test',uid:'existing-uid',groupId:'g',memberId:'member',active:true},emulatorCalls=0,loads=0,created=[],a;
 const claims={sub:'existing-uid',aud:m.projectId,iss:'https://securetoken.google.com/'+m.projectId,email_verified:true,email:'member@example.test',firebase:{sign_in_provider:'google.com'}};
 const user={uid:'existing-uid',email:'member@example.test',emailVerified:true,displayName:'Existing',getIdTokenResult:async()=>({claims})};
 const snap=(v)=>({exists:()=>v!==null,data:()=>v});
 const sdk={app:{initializeApp:(options,name)=>{const i={options,name};created.push(i);return i;},deleteApp:async()=>{}},auth:{getAuth:i=>{const x={currentUser:i.name.endsWith('-public')?null:user};if(!i.name.endsWith('-public'))a=x;return x;},connectAuthEmulator:()=>emulatorCalls++,setPersistence:async()=>{},onAuthStateChanged:()=>()=>{},signOut:async()=>{},browserLocalPersistence:'local',inMemoryPersistence:'memory'},db:{getFirestore:i=>({app:i,_getSettings:()=>({host:'firestore.googleapis.com'}),_databaseId:{database:'(default)',projectId:m.projectId}}),connectFirestoreEmulator:()=>emulatorCalls++,doc:(f,...p)=>p.join('/'),getDocFromServer:async p=>snap(p==='system/master'?master:p==='system/freshGeneration'?marker:null),runTransaction:async(f,fn)=>fn({get:async()=>snap(member),update:()=>assert.fail('existing UID must not be rebound')})}};
 const sdkLoader=async()=>{loads++;return sdk;};
 await assert.rejects(()=>create(cfg,{loc:new URL('https://ai-tripoh.github.io/other/'),sdkLoader}));assert.equal(loads,0);
 const api=await create(cfg,{loc,sdkLoader});assert.equal(emulatorCalls,0);assert.equal(created.length,2);assert.deepEqual(created.map(i=>i.name),['tripoh-lite','tripoh-lite-public']);assert.equal((await api.session()).uid,'existing-uid');assert.equal((await api.session()).role,'master');assert.ok(api.freshPublic);
 master=null;assert.equal((await api.session()).role,'member');member={...member,uid:'other'};await assert.rejects(()=>api.session());member={...member,uid:'existing-uid'};marker=DEMO_MARKER;await assert.rejects(()=>api.session());marker=m;claims.firebase.sign_in_provider='password';await assert.rejects(()=>api.session());
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('T04 exact scope PWA transition and generation-separated offline namespace',()=>{
 const own=pin.origin+pin.scope,old={scope:own,active:{scriptURL:own+'sw.mjs'}};
 assert.equal(freshWorkerTransition([old],own,true).replace,true);assert.throws(()=>freshWorkerTransition([old],own,false));
 assert.throws(()=>freshWorkerTransition([{scope:pin.origin+'/',active:{scriptURL:pin.origin+'/sw.mjs'}}],own,true));
 assert.equal(freshWorkerTransition([{scope:pin.origin+'/other/',active:{scriptURL:pin.origin+'/other/sw.mjs'}}],own,true).replace,false);
 assert.notEqual(freshOfflineNamespace(pin),freshOfflineNamespace());assert.notEqual(freshOfflineNamespace(pin),freshOfflineNamespace({...pin,generation:'g4-'+'b'.repeat(32)}));
});
test('T05 read-only trusted host checks revoked token flag, existing UID and exact marker; classify only',async()=>{
 let revoke=false,master='existing',marker=m,disabled=false;
 const claim={uid:'existing',sub:'existing',aud:m.projectId,iss:'https://securetoken.google.com/'+m.projectId,email:'master@example.test',email_verified:true,firebase:{sign_in_provider:'google.com'}};
 const adminAuth={app:{options:{projectId:m.projectId}},verifyIdToken:async(t,r)=>{revoke=r;if(t==='revoked')throw Error('revoked');return claim;},getUser:async()=>({uid:'existing',email:claim.email,emailVerified:true,disabled,providerData:[{providerId:'google.com'}]})};
 const firestore={projectId:m.projectId,databaseId:'(default)',doc:p=>({get:async()=>({exists:true,data:()=>p.endsWith('master')?{uid:master}:marker})})};
 const a=createTrustedIdentityPreflight({pin,adminAuth,firestore,expectedMasterUid:'existing',expectedMasterEmail:claim.email});
 assert.equal((await a.verify('valid')).uid,'existing');assert.equal(revoke,true);await assert.rejects(()=>a.verify('revoked'));master='x';await assert.rejects(()=>a.verify('valid'));master='existing';marker=DEMO_MARKER;await assert.rejects(()=>a.verify('valid'));assert.equal((await a.verifyExistingMaster('valid')).phase,'before-reset');marker=m;disabled=true;await assert.rejects(()=>a.verify('valid'));
 assert.equal(classifyExistingPath('members/m@example.test'),'authorization-preserve-review');assert.equal(classifyExistingPath('trips/t/path/p'),'travel-test-review');assert.equal(classifyExistingPath('something/unknown'),'unknown-stop');
});
