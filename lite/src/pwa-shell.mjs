import {freshAppMode,freshWorkerTransition} from './fresh-app-mode.mjs';
/* V44.1 installation guidance; app and trip readiness are intentionally separate. */
const state=document.getElementById('pwaState');
const help=document.getElementById('pwaHelp');
const install=document.getElementById('pwaInstall');
let promptEvent=null;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function guidance(){
 if(standalone()){help.textContent='설치된 TripOh에서 실행 중입니다. 여행별 자료를 미리 준비해 두세요.';install.hidden=true;return;}
 help.textContent='갤럭시 Chrome: ⋮ → 앱 설치. 아이폰 Safari: 공유 → 홈 화면에 추가. 초대 링크는 원본 메시지에 보관하고 설치 후 온라인에서 다시 여세요.';
 install.hidden=!promptEvent;
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;guidance();});
window.addEventListener('appinstalled',()=>{promptEvent=null;guidance();});
install.addEventListener('click',async()=>{
 const event=promptEvent;if(!event)return;promptEvent=null;guidance();
 try{await event.prompt();await event.userChoice;}catch{ /* manual guidance remains */ }
});
guidance();
let fresh=false;
async function readiness(){
 try{
  const name=(fresh?'tripoh-fresh-shell:':'tripoh-pwa-shell:')+new URL('./',location.href).pathname+(fresh?':v6':':multi-014-offline');
  const url=new URL(fresh?'./offline-fresh.html':'./offline.html',location.href).href;
  const ready=!!navigator.serviceWorker.controller&&await caches.has(name)&&!!await caches.match(url,{cacheName:name});
  state.textContent=ready?'기본 오프라인 화면 준비 완료 · 여행별 자료 준비 필요':'기본 오프라인 화면 준비 중 · 여행별 자료 준비 필요';
 }catch{state.textContent='오프라인 저장 확인 불가 · 온라인 이용 가능';}
}
if(!isSecureContext||!('serviceWorker' in navigator)||!('caches' in window)){
 state.textContent='현재 브라우저의 오프라인 기능 미지원 · 온라인 이용 가능';
}else{
 navigator.serviceWorker.addEventListener('controllerchange',()=>void readiness());
 (async()=>{const config=(await import('../firebase-config.mjs').catch(()=>({default:null}))).default;fresh=freshAppMode(config);if(fresh){const registrations=await navigator.serviceWorker.getRegistrations();const own=new URL('./',location.href).href;freshWorkerTransition(registrations,own,config?.productionFresh===true);}await navigator.serviceWorker.register(new URL(fresh?'./sw-fresh.mjs':'./sw.mjs',location.href),{scope:'./',updateViaCache:'none'});await readiness();})().catch(()=>{state.textContent='기본 오프라인 화면 준비 실패 · 온라인 이용 가능';});
}

