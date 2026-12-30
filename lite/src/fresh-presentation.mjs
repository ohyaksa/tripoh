// Only display metadata: no copies of plans, costs, or user photos.
export const validCover=x=>typeof x==='string'&&(x===''||/^(00[1-9]|0[1-9][0-9]|1[0-4][0-9]|150)$/.test(x));
export function freshPresentation(input){
 const {coverAsset='',notices=[]}=input??{};
 if(!validCover(coverAsset)||!Array.isArray(notices)||notices.length>2||notices.some(x=>typeof x!=='string'||!x.trim()||x.length>300))throw Error('대표 사진 및 공지(최대 2개, 각 300자) 확인');
 return {coverAsset,notices:notices.map(x=>x.trim())};
}
