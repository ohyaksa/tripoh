import {productionPin} from './g4-production-pin.mjs';
import {requireProductionTarget} from './g4-target.mjs';
export function freshAppMode(config,loc=globalThis.location){
 if(productionPin!==null||config?.productionFresh===true){requireProductionTarget(config,loc);return true;}
 if(config?.isolatedFresh!==true)return false;
 if(loc?.hostname!=='127.0.0.1'||config.projectId!=='demo-tripoh-g2-003'||typeof config.connectFresh!=='function')throw Error('신규 DB 격리 실행 환경 확인');
 return true;
}
// No unrelated scope or worker may be unregistered. Existing exact-scope legacy
// worker is replaced by normal browser update; access remains blocked until reload.
export function freshWorkerTransition(registrations,own,production=false){
 const expected=new URL('sw-fresh.mjs',own).href,legacy=new URL('sw.mjs',own).href;
 let replace=false;
 for(const r of registrations){
  if(!own.startsWith(r.scope))continue;
  for(const w of [r.active,r.waiting,r.installing].filter(Boolean)){
   if(r.scope===own&&w.scriptURL===expected)continue;
   if(production&&r.scope===own&&w.scriptURL===legacy){replace=true;continue;}
   throw Error('이전 PWA 범위 검증 실패');
  }
 }
 return {replace,expected};
}
export async function connectFreshApp(config,loc=globalThis.location){
 if(!freshAppMode(config,loc))throw Error('명시적 격리 설정 필요');
 const production=config.productionFresh===true;
 if(typeof navigator!=='undefined'&&navigator.serviceWorker){
  const own=new URL('./',loc.href).href;
  const {replace,expected}=freshWorkerTransition(await navigator.serviceWorker.getRegistrations(),own,production);
  if(replace||navigator.serviceWorker.controller&&navigator.serviceWorker.controller.scriptURL!==expected)throw Error('새 PWA 설치 완료 후 온라인 새로고침 필요');
 }
 // Load the production SDK only after the exact target and PWA guards pass.
 const api=production?await (await import('./fresh-sdk-auth.mjs')).createProductionFreshSdkApi(config,{loc}):await config.connectFresh();
 if(api?.travel?.fresh!==true||typeof api.watch!=='function'||typeof api.session!=='function'||typeof api.groups!=='function')throw Error('신규 앱 연결 확인');
 return api;
}
