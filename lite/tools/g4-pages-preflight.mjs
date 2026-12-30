// Offline-only immutable-commit Pages assembly. This script has no Firebase SDK,
// deploy action, GitHub write, credentials, or network operation.
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm,readdir,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {validateProductionPin} from '../src/g4-target.mjs';
import {stageExactRelease,expectedPublicPagesPaths} from './g4-stage-release.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const blob=b=>createHash('sha1').update(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b])).digest('hex');
const keys=['apiKey','appId','authDomain','kakaoJavascriptKey','projectId'];
const originalIcons=Object.freeze({'tripoh-180.png':'88b0c9dca9a6c3dcdd84c24be1df1f2c9decf019','tripoh-192.png':'52894ad986ec39ad667908c55845372c78f64182','tripoh-512.png':'93a95b1e00173dc15ff8f65d45eec382c3073937','tripoh-maskable-512.png':'4e9d65014299f1b0d9e33f6e9b799b097549e540','tripoh-invite.jpg':'9f887d0b09bcbb499d51fa805bc32e053871630e','tripoh-gift.svg':'dc021e2955f75538f4f7afc1969f554a8e1c1d47'});
export function validateExistingPublicConfig(source,pin){
 const p=validateProductionPin(pin),m=/^(?:[ \t]*\/\/[^\r\n]*\r?\n)*\s*export default Object\.freeze\((\{[\s\S]*\})\);\s*$/.exec(source);
 if(!m)throw Error('기존 공개 Firebase 설정 형식');
 const c=JSON.parse(m[1]);
 if(Object.keys(c).sort().join()!==keys.join()||c.projectId!=='tripoh-4566b'||Object.keys(p.firebase).sort().join()!==keys.filter(k=>k!=='kakaoJavascriptKey').join()||keys.filter(k=>k!=='kakaoJavascriptKey').some(k=>p.firebase[k]!==c[k])||! /^[a-f0-9]{32}$/i.test(c.kakaoJavascriptKey))throw Error('기존 Firebase 및 Kakao 공개 설정 불일치');
 return c.kakaoJavascriptKey;
}
async function publicFiles(root,dir=root){
 const out={};for(const x of await readdir(dir,{withFileTypes:true})){const p=join(dir,x.name);if(x.isSymbolicLink())throw Error('공개 경로 링크');if(x.isDirectory())Object.assign(out,await publicFiles(root,p));else if(x.isFile()){const rel=relative(root,p);if(rel==='.nojekyll'){if((await readFile(p)).length!==0)throw Error('nojekyll 파일');continue;}if(rel.split('/').some(v=>v.startsWith('.')))throw Error('숨은 공개 파일 금지');out[rel]=sha(await readFile(p));}else throw Error('공개 경로 일반 파일만');}return out;
}
export async function verifyPagesTree(root,sourceSha){
 const entries=await publicFiles(root);const paths=Object.keys(entries).sort();if(JSON.stringify(paths)!==JSON.stringify(expectedPublicPagesPaths))throw Error('정확한 공개 파일 목록 불일치');
 if(!['index.html','source-sha.txt','lite/index.html','lite/manifest.webmanifest','lite/offline-fresh.html','lite/offline.html','lite/sw-fresh.mjs','lite/sw.mjs','lite/firebase-config.mjs','lite/src/plan-vnext-workspace.css','lite/src/g4-public-map-config.mjs'].every(x=>paths.includes(x))||paths.some(x=>/private-host|(^|\/)(tools|tests|node_modules)\/|\.rules$|\.json$|(^|\/)package-lock|trusted-transport|operator-local|bootstrap-local|auth-local|authority-local|control-local|migration-local|closure-local|inventory-local|restore-local/.test(x)))throw Error('Pages 공개 경로 불일치');
 if((await readFile(join(root,'source-sha.txt'),'utf8'))!==sourceSha+'\n')throw Error('Pages 출처 불일치');
 const m=JSON.parse(await readFile(join(root,'lite/manifest.webmanifest'),'utf8'));if(m.scope!=='./'||m.id!=='./'||m.start_url!=='./index.html'||m.share_target?.action!=='./receive-kakao-share'||m.icons.some(x=>!paths.includes('lite/'+x.src.replace(/^\.\//,''))))throw Error('PWA 설치 범위 불일치');
 for(const p of ['lite/sw-fresh.mjs','lite/sw.mjs','lite/index.html','lite/offline-fresh.html']){
  const s=await readFile(join(root,p),'utf8');
  if(p==='lite/sw-fresh.mjs'&&!s.includes("req.method==='POST'&&req.url===receiveUrl"))throw Error('공유 수신 누락');
  if(p==='lite/sw-fresh.mjs')for(const a of ['offline-fresh.html','src/fresh-offline-ui.mjs','src/fresh-offline-local.mjs','src/fresh-crypto.mjs','src/g4-target.mjs','src/g4-production-pin.mjs'])if(!s.includes(a)||!paths.includes('lite/'+a))throw Error('PWA 자산 누락');
 }
 for(const p of paths.filter(x=>/\.(mjs|html|css)$/.test(x))){const t=await readFile(join(root,p),'utf8');if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,}/.test(t))throw Error('비밀 파일 금지');}
 for(const [name,id] of Object.entries(originalIcons))if(blob(await readFile(join(root,'lite/icons',name)))!==id)throw Error('공용 UI 이미지 원본 불일치');
 if(paths.filter(x=>/^lite\/icons\/covers\/\d{3}\.webp$/.test(x)).length!==150)throw Error('공용 사진 수량');
 return {files:paths.length,publishDigest:sha(JSON.stringify(Object.fromEntries(paths.map(p=>[p,entries[p]]))))};
}
export async function stagePagesPreflight({repoDir,approvedSha,pin,photoManifest,outDir}){
 const repo=resolve(repoDir),out=resolve(outDir);
 if(!/^[0-9a-f]{40}$/.test(approvedSha)||out===repo||out.startsWith(repo+'/')||repo.startsWith(out+'/')||await stat(out).then(()=>true,()=>false))throw Error('검토된 SHA/독립 staging 경로');
 const git=(...args)=>execFileSync('git',['-C',repo,...args],{maxBuffer:64*1024*1024});
 if(git('rev-parse','HEAD').toString().trim()!==approvedSha)throw Error('승인 commit 불일치');
 // Snapshot of committed bytes, never the mutable work tree. Reject links and gitlinks.
 const records=git('ls-tree','-r','-z',approvedSha,'--','lite').toString().split('\0').filter(Boolean);
 if(records.some(r=>!/^100644 blob [a-f0-9]{40}\tlite\/[A-Za-z0-9_.\/-]+$/.test(r)||r.split('\t')[1].split('/').some(x=>x==='..'||x==='.')))throw Error('소스 파일 형태 불일치');
 const tmp=await mkdtemp(join(tmpdir(),'tripoh-pages-'));
 try{
  const tar=join(tmp,'source.tar');await writeFile(tar,git('archive','--format=tar',approvedSha,'lite'));execFileSync('tar',['-xf',tar,'-C',tmp]);
  const src=join(tmp,'lite'),publicMapKey=validateExistingPublicConfig(await readFile(join(src,'firebase-config.mjs'),'utf8'),pin);
  for(const [n,id] of Object.entries(originalIcons))if(blob(await readFile(join(src,'icons',n)))!==id)throw Error('기존 UI 이미지 Git 원본 확인');
  await stageExactRelease({sourceDir:src,outDir:out,pin,photoManifest,sourceSha:approvedSha,publicMapKey});
  const result=await verifyPagesTree(join(out,'web'),approvedSha);
  return {...result,sourceSha:approvedSha,stagedOnly:true,publicRoot:'web',privateRoot:'private-host',photos:150};
 }finally{await rm(tmp,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [repoDir,approvedSha,pinPath,photosPath,outDir,confirmation]=process.argv.slice(2);
 if(!repoDir||!approvedSha||!pinPath||!photosPath||!outDir||confirmation!=='PAGES_PREFLIGHT_ONLY_NO_DEPLOY')throw Error('명시적 읽기/격리 승인 필요');
 console.log(await stagePagesPreflight({repoDir,approvedSha,pin:JSON.parse(await readFile(pinPath,'utf8')),photoManifest:JSON.parse(await readFile(photosPath,'utf8')),outDir}));
}
