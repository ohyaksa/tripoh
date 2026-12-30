import {productionPin} from './g4-production-pin.mjs';
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export const PRODUCTION_ORIGIN='https://ai-tripoh.github.io';
export const PRODUCTION_SCOPE='/lite/';
export const DEMO_MARKER=Object.freeze({projectId:'demo-tripoh-g2-003',databaseId:'(default)',generation:'g3-010-fresh',schema:'tripoh-plan-v2'});
const bad=()=>{throw Error('운영 대상·세대·기존 인증 설정 확인');};
export function validateProductionPin(pin){
 if(!exact(pin,['origin','scope','databaseId','generation','firebase'])||pin.origin!==PRODUCTION_ORIGIN||pin.scope!==PRODUCTION_SCOPE||pin.databaseId!=='(default)'||!/^g4-[a-f0-9]{32}$/.test(pin.generation??''))bad();
 const f=pin.firebase;
 if(!plain(f)||!['projectId','apiKey','authDomain','appId'].every(k=>Object.hasOwn(f,k))||Object.keys(f).some(k=>!['projectId','apiKey','authDomain','appId','messagingSenderId','storageBucket'].includes(k))||Object.values(f).some(v=>typeof v!=='string'||v.length>256||!v))bad();
 if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(f.projectId)||f.projectId.startsWith('demo-')||!/^AIza[\w-]{30,}$/.test(f.apiKey)||f.authDomain!==f.projectId+'.firebaseapp.com'||!/^1:\d+:web:[a-f0-9]+$/.test(f.appId))bad();
 return Object.freeze({...pin,firebase:Object.freeze({...f})});
}
export function markerFor(pin){const p=validateProductionPin(pin);return Object.freeze({projectId:p.firebase.projectId,databaseId:p.databaseId,generation:p.generation,schema:'tripoh-plan-v2'});}
export function markerMatches(actual,expected){return exact(actual,Object.keys(expected))&&Object.keys(expected).every(k=>actual[k]===expected[k]);}
export function requireProductionTarget(config,loc=globalThis.location){
 const p=validateProductionPin(productionPin);
 if(!exact(config,['productionFresh'])||config.productionFresh!==true||loc?.origin!==p.origin||loc.protocol!=='https:'||!(loc.pathname===p.scope||loc.pathname===p.scope+'index.html'))bad();
 return p;
}
// Only a factory-created exact SDK instance is admitted to fresh canonical code.
// The old emulator-only guards used by migration/legacy authority are unchanged.
const admitted=new WeakMap();
export function bindProductionFresh(f,pin){
 const fixed=validateProductionPin(productionPin),p=validateProductionPin(pin);
 if(JSON.stringify(fixed)!==JSON.stringify(p)||f?.app?.options?.projectId!==p.firebase.projectId||f.app.options.apiKey!==p.firebase.apiKey||f._getSettings?.()?.host!=='firestore.googleapis.com'||f._databaseId?.database!=='(default)'||f._databaseId?.projectId!==p.firebase.projectId)bad();
 admitted.set(f,markerFor(p));return f;
}
export function productionFreshMarker(f){return admitted.get(f)??null;}
export function freshOfflineNamespace(pin=productionPin){
 if(pin===null)return 'tripoh-fresh-offline-v3';
 const p=validateProductionPin(pin);return 'tripoh-fresh-offline-'+p.firebase.projectId+'-'+p.generation;
}
