// Offline staging only. The two trees are separate: web is public, host is
// private. Never use the parent directory as a public hosting root.
import {readFile,writeFile,mkdir,readdir,stat,copyFile} from 'node:fs/promises';
import {resolve,join,relative,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {validateProductionPin} from '../src/g4-target.mjs';
import {renderProductionRules} from './g4-stage-production.mjs';
const privateModules=new Set(['fresh-backup-operator-local.mjs','fresh-bootstrap-local.mjs','fresh-safety-operator-local.mjs','plan-fresh-auth-local.mjs','plan-fresh-authority-local.mjs','plan-fresh-control-local.mjs','plan-migration-local.mjs','plan-trusted-transport.mjs','plan-vnext-closure-local.mjs','plan-vnext-inventory-local.mjs','plan-vnext-restore-local.mjs']);
const publicModules=new Set(["backup-store.mjs", "core.mjs", "cover-catalog.mjs", "excel-workbook.mjs", "expense-fx-ui.mjs", "expense-fx.mjs", "extras-ui.mjs", "firebase-adapter.mjs", "firebase-trip-delete.mjs", "fresh-admin-request.mjs", "fresh-app-mode.mjs", "fresh-crypto.mjs", "fresh-draft.mjs", "fresh-offline-local.mjs", "fresh-offline-ui.mjs", "fresh-presentation.mjs", "fresh-public-ui.mjs", "fresh-sdk-auth.mjs", "fresh-sdk-control.mjs", "fresh-share-schedules.mjs", "friendly-dialog.mjs", "g4-production-pin.mjs", "g4-public-map-config.mjs", "g4-target.mjs", "group-accounting-panel.mjs", "group-accounting-policy.mjs", "group-accounting-store.mjs", "group-accounting-ui.mjs", "group-archive.mjs", "group-closure-ui.mjs", "group-finalization.mjs", "group-integrated-totals.mjs", "group-ledger-colors.mjs", "group-ledger-editor.mjs", "group-ledger-export.mjs", "group-ledger-source.mjs", "group-settlement-status.mjs", "group-settlement.mjs", "guest-store.mjs", "guest-ui.mjs", "guide-notes.mjs", "import-preflight.mjs", "independent-cover.mjs", "itinerary-commit-contract.mjs", "itinerary-planner-ui.mjs", "itinerary-planner.mjs", "ledger-stats.mjs", "lodging-plan-ui.mjs", "lodging-plan.mjs", "map-provider.mjs", "media-store.mjs", "menu-media-ui.mjs", "menu-store.mjs", "money-input.mjs", "multi-destination.mjs", "offline-auto-sync.mjs", "offline-expense-ui.mjs", "offline-guide.mjs", "offline-note-ui.mjs", "offline-policy.mjs", "offline-prepare.mjs", "offline-queue.mjs", "offline-store.mjs", "offline-sync-panel.mjs", "offline-sync.mjs", "offline-view.mjs", "overseas-tools.mjs", "place-category.mjs", "plan-authority.mjs", "plan-fresh-entry.mjs", "plan-fresh-links.mjs", "plan-vnext-closure.mjs", "plan-vnext-domains.mjs", "plan-vnext-draft-idb.mjs", "plan-vnext-editor.mjs", "plan-vnext-entry.mjs", "plan-vnext-extras.mjs", "plan-vnext-movement.mjs", "plan-vnext-recovery.mjs", "plan-vnext-stay.mjs", "plan-vnext-store.mjs", "plan-vnext-workspace.css", "plan-vnext-workspace.mjs", "preference-convenience.mjs", "preference-display.mjs", "preference-timeline.mjs", "preferences-ui.mjs", "preferences.mjs", "private-ledger-archive.mjs", "pwa-shell.mjs", "restore-store.mjs", "route-cover.mjs", "route-editor.mjs", "route-plan.mjs", "route-time.mjs", "route-weather.mjs", "segment-booking-summary.mjs", "segment-compat.mjs", "segment-core.mjs", "segment-expense-links.mjs", "segment-service-editor.mjs", "segment-service-records.mjs", "segment-service-summary.mjs", "segment-services.mjs", "segment-stay-link.mjs", "segment-waypoint-editor.mjs", "segment-waypoints.mjs", "share-store.mjs", "travel-copy.mjs", "travel-expense-data.mjs", "travel-guide.mjs", "travel-home.mjs", "travel-store.mjs", "travel-ui.mjs", "trip-extras.mjs", "trip-permanent-delete.mjs", "trip-phase.mjs", "trip-watch.mjs", "ui-icons.mjs", "ui.mjs"]);
const publicIcons=new Set(['tripoh-180.png','tripoh-192.png','tripoh-512.png','tripoh-maskable-512.png','tripoh-invite.jpg','tripoh-gift.svg']);
const hostTools=['g4-owner-cli.mjs','g4-owner-inspect.mjs','g4-trusted-host.mjs','g4-trusted-identity.mjs','g4-first-run.mjs'];
const roots=['index.html','manifest.webmanifest','offline-fresh.html','offline.html','sw-fresh.mjs','sw.mjs'];
export const expectedPublicPagesPaths=Object.freeze(['index.html','source-sha.txt',...roots.map(x=>'lite/'+x),'lite/firebase-config.mjs',...[...publicModules].map(x=>'lite/src/'+x),...[...publicIcons].map(x=>'lite/icons/'+x),...Array.from({length:150},(_,i)=>'lite/icons/covers/'+String(i+1).padStart(3,'0')+'.webp')].sort());
const digest=(bytes,alg='sha256')=>createHash(alg).update(bytes).digest('hex');
async function tree(dir){
 const result=[];for(const x of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){if(x.isSymbolicLink())throw Error('릴리스 심볼릭 링크 금지');const p=join(dir,x.name);if(x.isDirectory())result.push(...await tree(p));else if(x.isFile())result.push(p);else throw Error('릴리스 파일 유형');}return result;
}
async function put(p,bytes){await mkdir(dirname(p),{recursive:true});await writeFile(p,bytes,{flag:'wx'});}
async function copy(src,dst){await put(dst,await readFile(src));}
export async function stageExactRelease({sourceDir,outDir,pin,photoManifest,sourceSha=null,publicMapKey=''}){
 const p=validateProductionPin(pin),src=resolve(sourceDir),out=resolve(outDir);
 if(await stat(out).then(()=>true,()=>false)||out.startsWith(src+'/')||src.startsWith(out+'/'))throw Error('독립된 새 staging 디렉터리 필요');
 if(sourceSha!==null&&(!/^[0-9a-f]{40}$/.test(sourceSha)||! /^[a-f0-9]{32}$/i.test(publicMapKey)))throw Error('검토된 공개 사이트 SHA/지도 설정 필요');
 if(sourceSha===null&&publicMapKey!=='')throw Error('지도 설정은 명시적 Pages staging 전용');
 const rows=photoManifest?.entries;
 if(!Array.isArray(rows)||rows.length!==150||new Set(rows.map(x=>x.path)).size!==150)throw Error('기준 사진 150장 확인');
 const expected=new Set();
 for(const row of rows){
  if(!/^lite\/icons\/covers\/(?:0[0-9][0-9]|1[0-4][0-9]|150)\.webp$/.test(row.path)||row.path.endsWith('/000.webp'))throw Error('사진 경로 확인');
  const rel=row.path.slice(5),b=await readFile(join(src,rel));expected.add(rel);
  if(b.length!==row.bytes||digest(b)!==row.sha256||digest(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b]),'sha1')!==row.sha)throw Error('공용 사진 원본 불일치');
 }
 if((await tree(join(src,'icons/covers'))).some(x=>!expected.has(relative(src,x))))throw Error('사진 추가/누락');
 // Check generated public src local dependency references before writing.
 const modules=await tree(join(src,'src')),names=new Set(modules.map(x=>relative(join(src,'src'),x)));
 if(names.size!==publicModules.size+privateModules.size||[...names].some(x=>!publicModules.has(x)&&!privateModules.has(x))||[...publicModules,...privateModules].some(x=>!names.has(x)))throw Error('공개/비공개 모듈 정확한 허용 목록 불일치');
 const publicFiles=new Set([...publicModules].map(x=>'src/'+x));
 const iconTree=await tree(join(src,'icons'));
 if(iconTree.length!==156||iconTree.some(x=>{const n=relative(join(src,'icons'),x);return !publicIcons.has(n)&&!expected.has('icons/'+n);}))throw Error('공개 사진/아이콘 허용 목록 불일치');
 for(const x of publicIcons)if(!iconTree.includes(join(src,'icons',x)))throw Error('공개 아이콘 누락 '+x);
 for(const path of publicFiles){
  if(!path.endsWith('.mjs'))continue;
  const s=await readFile(join(src,path),'utf8');if(/(?:from\s*|import\s*\(\s*)['"](?:node:|firebase-admin)/.test(s))throw Error('브라우저 관리자 의존성');
  for(const m of s.matchAll(/(?:from\s*|import\s*\(\s*)['"]([.][.\/]?\/[^'"?]+)(?:\?[^'"]*)?['"]/g)){
   const rel=relative(src,resolve(dirname(join(src,path)),m[1]));
   if(rel==='firebase-config.mjs')continue;
   if(!publicFiles.has(rel))throw Error('브라우저 의존성 누락 '+rel);
  }
 }
 const rules=renderProductionRules(await readFile(join(src,'firestore.g3fresh-g3011r.rules'),'utf8'),p),pinCode='export const productionPin='+JSON.stringify(p)+';\n';
 const web=join(out,'web','lite'),host=join(out,'private-host');
 const adapt=(path,data)=>{if(sourceSha===null)return data;const swaps={'index.html':['https://ohyaksa.github.io/tripoh/lite/icons/tripoh-invite.jpg','https://ai-tripoh.github.io/lite/icons/tripoh-invite.jpg'],'src/map-provider.mjs':['https://ohyaksa.github.io/tripoh/','https://ai-tripoh.github.io/lite/']};const pair=swaps[path];if(!pair)return data;const t=data.toString('utf8');if(t.split(pair[0]).length!==2)throw Error('기존 공개 URL 변환 확인 '+path);return Buffer.from(t.replace(pair[0],pair[1]));};
 for(const x of roots)await put(join(web,x),adapt(x,await readFile(join(src,x))));
 for(const f of iconTree)await copy(f,join(web,relative(src,f)));
 for(const f of modules){const rel=relative(src,f);if(rel==='src/g4-production-pin.mjs'||rel==='src/g4-public-map-config.mjs')continue;await copy(f,join(host,rel));if(publicFiles.has(rel))await put(join(web,rel),adapt(rel,await readFile(f)));}
 for(const f of hostTools)await copy(join(src,'tools',f),join(host,'tools',f));
 await put(join(web,'src/g4-production-pin.mjs'),pinCode);await put(join(host,'src/g4-production-pin.mjs'),pinCode);
 const mapCode='export const kakaoJavascriptKey='+JSON.stringify(publicMapKey)+';\n';
 await put(join(web,'src/g4-public-map-config.mjs'),mapCode);await put(join(host,'src/g4-public-map-config.mjs'),mapCode);
 if(sourceSha!==null){await put(join(out,'web','index.html'),'<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url=./lite/"><title>TripOh</title><a href="./lite/">TripOh 열기</a></html>');await put(join(out,'web','.nojekyll'),'');await put(join(out,'web','source-sha.txt'),sourceSha+'\n');}
 await put(join(web,'firebase-config.mjs'),'export default Object.freeze({productionFresh:true});\n');
 await put(join(out,'firestore.g4-production.rules'),rules);
 const maintenance=await readFile(join(src,'firestore.g4-maintenance.rules'),'utf8');
 if(maintenance.trim()!=="rules_version = '2';\nservice cloud.firestore {\n match /databases/{database}/documents {\n  match /{document=**} { allow read, write: if false; }\n }\n}")throw Error('maintenance rules must deny every client');
 await put(join(out,'firestore.g4-maintenance.rules'),maintenance);
 await put(join(host,'package.json'),JSON.stringify({name:'tripoh-trusted-host',private:true,type:'module',engines:{node:'>=20'},dependencies:{'firebase-admin':'13.6.1'}},null,2)+'\n');
 await put(join(host,'README.txt'),'PRIVATE OWNER HOST ONLY. Do not publish. SDK install and IAM/ADC authorization require separate preflight. Existing verified Google master token via stdin; inspect-reset is read-only. First-run seed requires an independently approved completed maintenance/reset and exact inventory digest. No account reset or production deletion command. Only web/ is the public hosting tree. No deploy or Firebase access performed by staging.\n');
 const manifest=[];for(const f of await tree(out)){const b=await readFile(f);manifest.push({path:relative(out,f),bytes:b.length,sha256:digest(b)});}
 await put(join(out,'manifest-sha256.json'),JSON.stringify(manifest,null,2)+'\n');
 return {files:manifest.length,photos:150,webRoot:'web',privateHost:'private-host',stagedOnly:true};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [pinFile,photoFile,outDir,confirmation]=process.argv.slice(2);
 if(!pinFile||!photoFile||!outDir||confirmation!=='STAGE_SPLIT_RELEASE_ONLY')throw Error('검토된 설정·사진 manifest·새 staging 경로 확인');
 console.log(await stageExactRelease({pin:JSON.parse(await readFile(pinFile,'utf8')),photoManifest:JSON.parse(await readFile(photoFile,'utf8')),outDir,sourceDir:fileURLToPath(new URL('../',import.meta.url))}));
}
