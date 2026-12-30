import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {stageExactRelease} from '../tools/g4-stage-release.mjs';
import {createProductionTrustedTransport,checkedRestPath} from '../src/plan-trusted-transport.mjs';
import {openProductionTrustedHost} from '../tools/g4-trusted-host.mjs';
const pin={origin:'https://ai-tripoh.github.io',scope:'/lite/',databaseId:'(default)',generation:'g4-'+'b'.repeat(32),firebase:{projectId:'tripoh-g4-fixture',authDomain:'tripoh-g4-fixture.firebaseapp.com',apiKey:'AIza'+'x'.repeat(35),appId:'1:123456:web:abcdef'}};
const sha=b=>createHash('sha256').update(b).digest('hex');
test('R03-1 actual offline web/host split, 150 photos and exact manifests, unarmed production host refuses before SDK import',async()=>{
 let calls=0;assert.throws(()=>createProductionTrustedTransport({pin,credential:{getAccessToken:async()=>{calls++;}},confirmation:'REVIEWED_PIN_TRUSTED_HOST_ONLY'}));assert.equal(calls,0);
 await assert.rejects(()=>openProductionTrustedHost({confirmation:'REVIEWED_PIN_TRUSTED_HOST_ONLY',expectedMasterUid:'uid',expectedMasterEmail:'m@example.test',idToken:async()=>{calls++;}}));assert.equal(calls,0);
 for(const x of ['https://example.test','/documents/../secrets','/documents/a/%2f','/documents:x','/documents/a\\b'])assert.throws(()=>checkedRestPath(x));
 assert.equal(checkedRestPath('/documents:batchGet'),'/documents:batchGet');
 const dir=await mkdtemp(join(tmpdir(),'g4-release-')),out=join(dir,'release');
 try{
 const photoManifest=JSON.parse(await readFile(new URL('./fixtures/g4-photo-sha256.json',import.meta.url),'utf8'));
 const arg={sourceDir:process.cwd(),outDir:out,pin,photoManifest};
 const r=await stageExactRelease(arg);assert.equal(r.photos,150);assert.ok(r.stagedOnly);const manifest=JSON.parse(await readFile(join(out,'manifest-sha256.json'),'utf8'));for(const v of manifest)assert.equal(sha(await readFile(join(out,v.path))),v.sha256);
 const web=manifest.filter(x=>x.path.startsWith('web/'));assert.equal(web.filter(x=>/\/covers\/\d+\.webp$/.test(x.path)).length,150);assert.ok(!web.some(x=>/tools\/|trusted-transport|operator-local|fresh-bootstrap|restore-local|auth-local|migration-local/.test(x.path)));
 assert.ok(manifest.some(x=>x.path==='private-host/tools/g4-owner-cli.mjs'));assert.ok(manifest.some(x=>x.path==='private-host/tools/g4-first-run.mjs'));assert.ok(!manifest.some(x=>x.path==='private-host/tools/g4-bootstrap-preserve.mjs'));assert.equal(await readFile(join(out,'web/lite/src/g4-production-pin.mjs'),'utf8'),await readFile(join(out,'private-host/src/g4-production-pin.mjs'),'utf8'));
 await assert.rejects(()=>stageExactRelease(arg));const bad=structuredClone(photoManifest);bad.entries[0].sha256='0'.repeat(64);await assert.rejects(()=>stageExactRelease({...arg,outDir:join(dir,'bad'),photoManifest:bad}));assert.equal(await stat(join(dir,'bad')).then(()=>true,()=>false),false);
 }finally{await rm(dir,{recursive:true,force:true});}
});
