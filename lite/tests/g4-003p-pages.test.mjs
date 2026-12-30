import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,cp,rm,stat} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {stagePagesPreflight,validateExistingPublicConfig,verifyPagesTree} from '../tools/g4-pages-preflight.mjs';
const pin={origin:'https://ai-tripoh.github.io',scope:'/lite/',databaseId:'(default)',generation:'g4-'+'d'.repeat(32),firebase:{projectId:'tripoh-4566b',authDomain:'tripoh-4566b.firebaseapp.com',apiKey:'AIza'+'t'.repeat(35),appId:'1:123456:web:abcdef'}};
const cfg='// Existing approved public Web configuration; no admin key.\nexport default Object.freeze('+JSON.stringify({...pin.firebase,kakaoJavascriptKey:'a'.repeat(32)})+');\n';
let dir,repo,out,sha,photoManifest,result;
const git=(...a)=>execFileSync('git',['-C',repo,...a],{stdio:['ignore','pipe','pipe']}).toString().trim();
before(async()=>{
 dir=await mkdtemp(join(tmpdir(),'g4003p-'));repo=join(dir,'source');out=join(dir,'stage');
 await cp(process.cwd(),join(repo,'lite'),{recursive:true,filter:p=>!p.split('/').includes('node_modules')&&!p.endsWith('.log')});
 await writeFile(join(repo,'lite/firebase-config.mjs'),cfg);
 git('init');git('add','lite');git('-c','user.email=fixture@example.test','-c','user.name=fixture','commit','-m','isolated fixture');sha=git('rev-parse','HEAD');
 photoManifest=JSON.parse(await readFile(new URL('./fixtures/g4-photo-sha256.json',import.meta.url),'utf8'));
});
after(async()=>{if(result&&process.env.G4_TEST_ARTIFACT){const saved=resolve(process.env.G4_TEST_ARTIFACT);if(await stat(saved).then(()=>true,()=>false))throw Error('fixture output exists');await cp(out,saved,{recursive:true,errorOnExist:true,force:false});}if(dir)await rm(dir,{recursive:true,force:true});});
test('P01 existing config exact project and public map key, reject mismatch and unknown field',()=>{
 assert.equal(validateExistingPublicConfig(cfg,pin),'a'.repeat(32));
 for(const k of ['apiKey','appId','projectId','authDomain']){const p=structuredClone(pin);p.firebase[k]='wrong';assert.throws(()=>validateExistingPublicConfig(cfg,p));}
 assert.throws(()=>validateExistingPublicConfig(cfg.replace('});',',"unexpected":1});'),pin));
});
test('P02 immutable approved commit, exact root redirect, no mutable working tree or deploy',async()=>{
 const arg={repoDir:repo,approvedSha:sha,pin,photoManifest,outDir:out};
 await assert.rejects(()=>stagePagesPreflight({...arg,approvedSha:'0'.repeat(40)}));
 await writeFile(join(repo,'lite/index.html'),'UNTRACKED EDIT');
 result=await stagePagesPreflight(arg);assert.ok(result.stagedOnly);assert.equal(result.sourceSha,sha);assert.equal(result.photos,150);
 assert.ok((await readFile(join(out,'web/index.html'),'utf8')).includes('url=./lite/'));
 assert.equal((await readFile(join(out,'web/source-sha.txt'),'utf8')).trim(),sha);
 const html=await readFile(join(out,'web/lite/index.html'),'utf8');assert.ok(html.includes('https://ai-tripoh.github.io/lite/icons/tripoh-invite.jpg'));assert.ok(!html.includes('UNTRACKED EDIT'));
 assert.equal((await readFile(join(out,'web/.nojekyll'))).length,0);
 assert.equal((await verifyPagesTree(join(out,'web'),sha)).publishDigest,result.publishDigest);
 await assert.rejects(()=>stagePagesPreflight(arg));
});
test('P03 strict public paths, host-only tools, attack files rejected',async()=>{
 const web=join(out,'web');const m=JSON.parse(await readFile(join(out,'manifest-sha256.json'),'utf8'));
 for(const f of m){const b=await readFile(join(out,f.path));assert.equal(createHash('sha256').update(b).digest('hex'),f.sha256);}
 assert.ok(m.some(x=>x.path==='private-host/tools/g4-owner-cli.mjs'));assert.ok(!m.some(x=>x.path.startsWith('web/')&&/tools\/|trusted-transport|operator-local|\.rules$/.test(x.path)));
 for(const x of ['.env','unexpected.txt']){await writeFile(join(web,x),'not public');await assert.rejects(()=>verifyPagesTree(web,sha));await rm(join(web,x));}
});
test('P04 staged fresh CSS, map config, URL and PWA assets preserve approved functions',async()=>{
 const w=join(out,'web/lite');
 const key=await import('file://'+join(w,'src/g4-public-map-config.mjs'));assert.equal(key.kakaoJavascriptKey,'a'.repeat(32));
 const map=await import('file://'+join(w,'src/map-provider.mjs'));map.configureKakao(key.kakaoJavascriptKey);assert.ok(map.hasKakaoConfig());
 assert.ok(decodeURIComponent(map.naverAppRoute({}, {lat:1,lng:2,place:'A'})).includes('https://ai-tripoh.github.io/lite/'));
 assert.equal((await import('file://'+join(w,'firebase-config.mjs'))).default.productionFresh,true);
 assert.ok((await readFile(join(w,'src/plan-vnext-workspace.css'))).length>0);
});
test('P05 exact 150 covers all SHA, rejects tampered image and unknown source module',async()=>{
 for(const r of photoManifest.entries){const b=await readFile(join(out,'web',r.path));assert.equal(createHash('sha256').update(b).digest('hex'),r.sha256);}
 const bad=structuredClone(photoManifest);bad.entries[0].sha256='0'.repeat(64);
 await assert.rejects(()=>stagePagesPreflight({repoDir:repo,approvedSha:sha,pin,photoManifest:bad,outDir:join(dir,'bad')}));
 git('checkout','--','lite/index.html');await writeFile(join(repo,'lite/src/unknown-operator.mjs'),'export const data=1;');git('add','lite/src/unknown-operator.mjs');git('-c','user.email=fixture@example.test','-c','user.name=fixture','commit','-m','unexpected');
 await assert.rejects(()=>stagePagesPreflight({repoDir:repo,approvedSha:git('rev-parse','HEAD'),pin,photoManifest,outDir:join(dir,'bad-module')}));
 console.log('PAGES_FIXTURE_DIGEST',result.publishDigest,'files',result.files);
});
