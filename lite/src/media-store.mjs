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
export function createMediaStore({db,f,session}){
 const path=(t,k,receipt)=>['trips',id(t),receipt?'expenses':'schedules',id(k),receipt?'receipts':'photos'];
 const slot=(n,receipt)=>{const x=String(n);if(!(receipt?['1','2','3']:['1','2','3','4','5']).includes(x))throw Error('사진 슬롯 확인');return x;};
 return {
  async list(t,k,receipt=false){await session();const s=await db.getDocsFromServer(db.collection(f,...path(t,k,receipt)));return s.docs.map(d=>({...d.data(),id:d.id})).filter(d=>validImage(d,receipt));},
  async save(t,k,n,v,receipt=false){await session();if(!validImage(v,receipt))throw Error('압축 이미지 규격 확인');await db.setDoc(db.doc(f,...path(t,k,receipt),slot(n,receipt)),{image:v.image,width:v.width,height:v.height,savedAt:db.serverTimestamp()});},
  async remove(t,k,n,receipt=false){await session();await db.deleteDoc(db.doc(f,...path(t,k,receipt),slot(n,receipt)));}
 };
}
