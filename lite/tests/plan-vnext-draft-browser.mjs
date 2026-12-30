import {chromium} from 'playwright';
import binary from '@sparticuz/chromium';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const server=createServer(async(req,res)=>{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>isolated test</title>');return;}if(req.url==='/src/plan-vnext-draft-idb.mjs'){res.setHeader('Content-Type','text/javascript');res.end(await readFile('src/plan-vnext-draft-idb.mjs'));return;}res.writeHead(404);res.end();});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:await binary.executablePath(),headless:true,args:binary.args});
try{const context=await browser.newContext(),a=await context.newPage(),b=await context.newPage();await Promise.all([a.goto(url),b.goto(url)]);
 const key='tripoh-vnext:'+'a'.repeat(64),value=JSON.stringify({format:'tripoh-vnext-encrypted',version:1,salt:'a'.repeat(32),iv:'b'.repeat(24),cipher:'c'.repeat(64)});
 const add=page=>page.evaluate(async({key,value})=>{const {openIsolatedDraftStorage}=await import('/src/plan-vnext-draft-idb.mjs');const store=await openIsolatedDraftStorage();try{await store.putIfAbsent(key,value);return true}catch{return false}finally{store.close()}},{key,value});assert.deepEqual((await Promise.all([add(a),add(b)])).sort(),[false,true]);await a.reload();
 const result=await a.evaluate(async({key,value})=>{const {openIsolatedDraftStorage}=await import('/src/plan-vnext-draft-idb.mjs');const s=await openIsolatedDraftStorage();const persisted=await s.getItem(key);let rejected=false;try{await s.putIfAbsent('tripoh-vnext:'+'b'.repeat(64),'plain secret')}catch{rejected=true}finally{s.close()}return {persisted,rejected};},{key,value});assert.equal(result.persisted,value);assert.equal(result.rejected,true);console.log('G2-007R BROWSER 1/1 actual Chromium IndexedDB simultaneous tabs, reload persistence, plaintext rejection');}finally{await browser.close();server.close();}
