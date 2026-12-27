// FIX-06 isolated cover record contract; no production storage calls.
import {validImage} from './media-store.mjs';
export function independentCoverRecord(value){
 if(!validImage(value,false))throw Error('대표사진 규격 확인');
 return {image:value.image,width:value.width,height:value.height};
}
export function independentCoverView(value){
 const record=independentCoverRecord(value);
 return {id:'independent-cover',src:record.image,alt:'여행 대표 사진'};
}
export function assertCoverEditable(trip,role){
 if(!trip||trip.archived===true||trip.status==='여행완료'||trip.status==='일정완료'||role!=='master')throw Error('대표사진 변경 권한 없음');
}
