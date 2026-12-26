// V28: one compressed image per Firestore document, no Cloud Storage or paid services.
// Limits include base64 overhead. Receipts can be rejected if legibility cannot be retained at the cap.
export const LIMIT=140000;
export function validImage(v,receipt=false){const max=receipt?1600:800;return !!v&&typeof v.image==='string'&&v.image.length<=LIMIT&&/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v.image)&&Number.isInteger(v.width)&&Number.isInteger(v.height)&&v.width>=1&&v.height>=1&&v.width<=max&&v.height<=max;}
export function recentImages(rows){const millis=x=>x.savedAt?.toMillis?.()??0;return [...rows].sort((a,b)=>millis(b)-millis(a)||Number(b.id)-Number(a.id));}
export async function compressImage(file,receipt=false){
 if(!file||!/^image\//.test(file.type)||file.size>25*1024*1024)throw Error('25MB 이하 이미지 파일을 선택하세요.');
 const bitmap=await createImageBitmap(file);try{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
  let size=receipt?1600:800;const floor=receipt?1000:360;
  while(size>=floor){const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   for(const q of receipt?[0.85,0.75,0.65,0.55]:[0.8,0.65,0.5,0.35]){let image=canvas.toDataURL('image/webp',q);if(!image.startsWith('data:image/webp;'))image=canvas.toDataURL('image/jpeg',q);const v={image,width:canvas.width,height:canvas.height};if(validImage(v,receipt))return v;}
   size=Math.floor(size*0.85);
  }throw Error('용량 기준 내 압축이 어렵습니다. 필요한 부분만 잘라 다시 등록하세요.');
 }finally{bitmap.close();}
}
const id=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(x))throw Error('ID 확인');return x;};
// Pending saves are tracked for the lifetime of the connected page, including gallery reopen.
export function createMediaStore({db,f,session}){
 const pending=new Map();
 const path=(t,k,receipt)=>['trips',id(t),receipt?'expenses':'schedules',id(k),receipt?'receipts':'photos'];
 const slot=(n,receipt)=>{const x=String(n);if(!(receipt?['1','2','3']:['1','2','3','4','5']).includes(x))throw Error('사진 슬롯 확인');return x;};
 return {
  async getCover(t){await session();const snap=await db.getDocFromServer(db.doc(f,'trips',id(t),'covers','primary'));return snap.exists()&&validImage(snap.data())?snap.data():null;},
  async saveCover(t,v){if(!validImage(v))throw Error('대표사진 규격 확인');await session();await db.setDoc(db.doc(f,'trips',id(t),'covers','primary'),{image:v.image,width:v.width,height:v.height,savedAt:db.serverTimestamp()});},
  async removeCover(t){await session();await db.deleteDoc(db.doc(f,'trips',id(t),'covers','primary'));},
  async list(t,k,receipt=false){await session();const s=await db.getDocsFromServer(db.collection(f,...path(t,k,receipt)));return s.docs.map(d=>({...d.data(),id:d.id})).filter(d=>validImage(d,receipt));},
  pendingSlots(t,k,receipt=false){const prefix=path(t,k,receipt).join('/')+'/';return [...pending.entries()].filter(([p])=>p.startsWith(prefix)).map(([p,state])=>({slot:p.slice(prefix.length),stage:state.stage,bytes:state.bytes}));},
  async save(t,k,n,v,receipt=false,{onStage=()=>{}}={}){
   if(!validImage(v,receipt))throw Error('압축 이미지 규격 확인');
   const parts=[...path(t,k,receipt),slot(n,receipt)],p=parts.join('/');
   if(pending.has(p))throw Object.assign(Error('이 슬롯의 기존 저장 응답을 기다리고 있습니다.'),{code:'media/write-pending'});
   const state={stage:'auth',bytes:v.image.length};pending.set(p,state);
   const stage=s=>{state.stage=s;try{onStage(s,{bytes:state.bytes});}catch{/* UI must not interrupt write */}};
   try{stage('auth');await session();stage('write');await db.setDoc(db.doc(f,...parts),{image:v.image,width:v.width,height:v.height,savedAt:db.serverTimestamp()});stage('ack');}finally{pending.delete(p);}
  },
  async remove(t,k,n,receipt=false){const parts=[...path(t,k,receipt),slot(n,receipt)];if(pending.has(parts.join('/')))throw Error('저장 응답 대기 중에는 삭제할 수 없습니다.');await session();if(pending.has(parts.join('/')))throw Error('저장 응답 대기 중에는 삭제할 수 없습니다.');await db.deleteDoc(db.doc(f,...parts));}
 };
}
