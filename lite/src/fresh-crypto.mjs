// Pure encrypted envelope, shared by online and static offline shell.
const fail=(s)=>{throw Error(s)};
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,80}$/.test(v)?v:fail('ID 확인');
const plain=v=>v&&Object.getPrototypeOf(v)===Object.prototype;
const ordered=v=>Array.isArray(v)?v.map(ordered):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const json=v=>JSON.stringify(ordered(v));
const eq=(a,b)=>json(a)===json(b);
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const MAX=5000000;
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const unhex=(s,n)=>{if(typeof s!=='string'||s.length!==n*2||!/^[0-9a-f]+$/.test(s))fail('암호화 형식');return Uint8Array.from(s.match(/../g),x=>parseInt(x,16))};
const digest=async x=>hex(await crypto.subtle.digest('SHA-256',enc.encode(json(x))));
const key=async(pass,salt)=>{if(typeof pass!=='string'||pass.length<12||pass.length>1024)fail('백업 암호 12자 이상');const k=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])};
const header=(scope,owner,trip)=>({format:'tripoh-vnext-encrypted',version:1,scope,owner:id(owner),trip:id(trip)});
export async function sealRecovery(value,pass,scope,owner,trip){
 const h=header(scope,owner,trip),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),bytes=enc.encode(json(value));
 if(bytes.length>MAX)fail('백업 용량 초과');
 return {format:h.format,version:h.version,salt:hex(salt),iv:hex(iv),cipher:hex(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(json(h))},await key(pass,salt),bytes))};
}
export async function openRecovery(a,pass,scope,owner,trip){
 const h=header(scope,owner,trip);if(!plain(a)||a.format!==h.format||a.version!==h.version||Object.keys(a).length!==5||typeof a.cipher!=='string'||a.cipher.length>2*(MAX+16)||a.cipher.length<32)fail('백업 범위 확인');
 const salt=unhex(a.salt,16),iv=unhex(a.iv,12);
 try{return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode(json(h))},await key(pass,salt),unhex(a.cipher,a.cipher.length/2))))}catch{fail('암호 또는 백업 무결성 확인')}
}
