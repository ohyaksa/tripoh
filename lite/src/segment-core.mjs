// In-memory metadata contract; not a Firestore or backup schema.
import {projectLegacySegments} from './segment-compat.mjs';
export const SEGMENT_TYPES=Object.freeze(['stay','move','mixed']);
export function normalizeSegmentMetadata(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('구간 정보 확인');
 const keys=['segmentId','type','dateLocked'];
 if(Object.keys(value).some(k=>!keys.includes(k)))throw Error('지원하지 않는 구간 정보');
 const {segmentId,type,dateLocked}=value;
 if(typeof segmentId!=='string'||!segmentId.trim()||segmentId!==segmentId.trim())throw Error('구간 ID 확인');
 if(!SEGMENT_TYPES.includes(type))throw Error('구간 유형 확인');
 if(typeof dateLocked!=='boolean')throw Error('날짜 고정 확인');
 return {segmentId,type,dateLocked};
}
export function composeSegmentView(plan,trip,metadata=[]){
 if(!Array.isArray(metadata))throw Error('구간 목록 확인');
 const rows=projectLegacySegments(plan,trip),ids=new Set(rows.map(r=>r.segmentId)),index=new Map();
 for(const item of metadata){
  const m=normalizeSegmentMetadata(item);
  if(!ids.has(m.segmentId)||index.has(m.segmentId))throw Error('구간 연결 또는 중복 확인');
  index.set(m.segmentId,m);
 }
 return rows.map(r=>({...r,...(index.get(r.segmentId)||{})}));
}
