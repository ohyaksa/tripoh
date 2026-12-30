// Emulator-only authenticated boundary. Never accept a browser role or UID.
// Auth Emulator credentials are intentionally NOT production-grade signed JWTs.
const project='demo-tripoh-g2-003',host='127.0.0.1:9099',fire='127.0.0.1:8787';
const guard=()=>{if(process.env.FIREBASE_AUTH_EMULATOR_HOST!==host||process.env.FIRESTORE_EMULATOR_HOST!==fire)throw Error('Auth·DB 격리 환경 확인');};
const id=(x)=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(x))throw Error('계정 확인');return x;};
export async function verifyLocalGoogleIdToken(token){
 guard();
 if(typeof token!=='string'||token.length>8192||!/^[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]*$/.test(token))throw Error('인증 토큰 확인');
 let claims;try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());}catch{throw Error('인증 토큰 형식 확인');}
 if(claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project||claims.firebase?.sign_in_provider!=='google.com'||claims.email_verified!==true||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now())throw Error('격리 Google 인증 확인');
 const uid=id(claims.sub);const r=await fetch('http://'+host+'/identitytoolkit.googleapis.com/v1/accounts:lookup?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('인증 서버 거부');const rows=(await r.json()).users;
 if(rows?.length!==1||rows[0].localId!==uid||rows[0].email!==claims.email||rows[0].emailVerified!==true||rows[0].disabled||!rows[0].providerUserInfo?.some(p=>p.providerId==='google.com'))throw Error('활성 Google 계정 확인');
 return Object.freeze({uid,email:claims.email});
}
export async function verifyLocalMasterIdToken(token){
 const {uid}=await verifyLocalGoogleIdToken(token);
 const m=await fetch('http://'+fire+'/v1/projects/'+project+'/databases/(default)/documents/system/master',{headers:{Authorization:'Bearer owner'},signal:AbortSignal.timeout(8000)});
 if(!m.ok||(await m.json()).fields?.uid?.stringValue!==uid)throw Error('현재 마스터만 가능');
 return Object.freeze({role:'master',uid});
}
export function localTokenSession(token){guard();return ()=>verifyLocalMasterIdToken(token);}
