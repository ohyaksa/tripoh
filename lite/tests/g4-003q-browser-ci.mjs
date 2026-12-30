// Run the exact staged fixture browser test with an isolated temporary artifact.
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const dir=await mkdtemp(join(tmpdir(),'tripoh-ci-browser-'));
try {
 const env={...process.env,G4_TEST_ARTIFACT:join(dir,'fixture')};
 execFileSync(process.execPath,['--test','tests/g4-003p-pages.test.mjs'],{env,stdio:'inherit'});
 execFileSync(process.execPath,['tests/g4-003p-pages-browser.mjs'],{env,stdio:'inherit'});
} finally {await rm(dir,{recursive:true,force:true});}
