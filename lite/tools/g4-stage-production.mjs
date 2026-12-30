// Offline-only generation. No Firebase SDK, credentials, network or deploy command.
// Inputs are reviewed public web config and exact existing project; no default target.
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateProductionPin,markerFor,DEMO_MARKER} from '../src/g4-target.mjs';
export function renderProductionRules(source,pin){
 const g=markerFor(pin);
 const old="return g == {'projectId':'"+DEMO_MARKER.projectId+"','databaseId':'(default)','generation':'"+DEMO_MARKER.generation+"','schema':'tripoh-plan-v2'};";
 const next="return database == '(default)' && g == {'projectId':'"+g.projectId+"','databaseId':'(default)','generation':'"+g.generation+"','schema':'tripoh-plan-v2'};";
 if(source.split(old).length!==2||!source.includes('match /{document=**} { allow read, write: if false; }'))throw Error('기준 Rules 정확한 원문 확인');
 const output=source.replace(old,next);
 if(output.includes(DEMO_MARKER.projectId)||output.includes(DEMO_MARKER.generation))throw Error('격리 식별자 잔여');
 return output;
}
export async function stageProduction({pin,baseRules,outDir}){
 const p=validateProductionPin(pin),out=resolve(outDir);
 // New staging directory only. Never modify live app, existing config or Rules.
 if(await stat(out).then(()=>true,()=>false))throw Error('새 격리 staging 디렉터리 필요');
 const rules=renderProductionRules(baseRules,p);
 await mkdir(join(out,'src'),{recursive:true});
 await writeFile(join(out,'src/g4-production-pin.mjs'),'export const productionPin='+JSON.stringify(p)+';\n',{flag:'wx'});
 await writeFile(join(out,'firebase-config.mjs'),'export default Object.freeze({productionFresh:true});\n',{flag:'wx'});
 await writeFile(join(out,'firestore.g4-production.rules'),rules,{flag:'wx'});
 return {projectId:p.firebase.projectId,databaseId:p.databaseId,generation:p.generation,stagedOnly:true};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [input,outDir,confirmation]=process.argv.slice(2);
 if(!input||!outDir||confirmation!=='STAGE_ONLY_NO_DEPLOY')throw Error('검토된 public pin JSON, 새 staging 경로, STAGE_ONLY_NO_DEPLOY 필요');
 const pin=JSON.parse(await readFile(input,'utf8'));
 const rules=await readFile(new URL('../firestore.g3fresh-g3011r.rules',import.meta.url),'utf8');
 console.log(await stageProduction({pin,baseRules:rules,outDir}));
}
