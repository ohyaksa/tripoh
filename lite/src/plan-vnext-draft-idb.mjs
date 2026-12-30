// Browser-only ciphertext storage. No authentication state, plaintext, or Firebase cache.
// Dedicated isolated DB name; add() is atomic across tabs. Never overwrites existing pending data.
export async function openIsolatedDraftStorage({indexedDB=globalThis.indexedDB,name='tripoh-vnext-demo-drafts-v1'}={}){
 if(!indexedDB||!['tripoh-vnext-demo-drafts-v1','tripoh-vnext-fresh-drafts-v2'].includes(name))throw Error('격리 저장소 확인');
 const conn=await new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{r.result.createObjectStore('encrypted');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('저장소 잠김'));});
 conn.onversionchange=()=>conn.close();
 const key=k=>{if(typeof k!=='string'||!/^tripoh-vnext:[0-9a-f]{64}$/.test(k))throw Error('보관 키 확인');return k;};
 const checked=v=>{let x;try{x=JSON.parse(v)}catch{throw Error('암호화 자료 확인')}if(!x||x.format!=='tripoh-vnext-encrypted'||x.version!==1||Object.keys(x).sort().join()!=='cipher,format,iv,salt,version'||(typeof x.cipher!=='string'||x.cipher.length<32||x.cipher.length>10000032||x.cipher.length%2!==0||!/^[0-9a-f]+$/.test(x.cipher))||!(/^[0-9a-f]{24}$/.test(x.iv))||!(/^[0-9a-f]{32}$/.test(x.salt)))throw Error('암호문만 저장 가능');return v;};
 const run=(mode,fn)=>new Promise((resolve,reject)=>{const t=conn.transaction('encrypted',mode);let result;const store=t.objectStore('encrypted');try{fn(store,v=>{result=v;});}catch(e){t.abort();reject(e);}t.oncomplete=()=>resolve(result);t.onabort=()=>reject(t.error??Error('저장 실패'));t.onerror=()=>reject(t.error??Error('저장 실패'));});
 return Object.freeze({getItem:k=>run('readonly',(s,done)=>{const r=s.get(key(k));r.onsuccess=()=>done(r.result??null)}),
  putIfAbsent:(k,v)=>run('readwrite',(s,done)=>{const r=s.add(checked(v),key(k));r.onsuccess=()=>done(true)}),
  close:()=>conn.close()});
}
