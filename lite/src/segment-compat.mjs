// Read-only compatibility projection. Not a persistence schema.
import {normalizeDestinationPlan,validateDestinationLink} from './multi-destination.mjs';

export function projectLegacySegments(plan,trip){
 const normalized=normalizeDestinationPlan(plan,trip);
 const destinations=new Map(normalized.destinations.map(d=>[d.id,d]));
 return normalized.visits.map(v=>({
  segmentId:v.id,visitId:v.id,destinationId:v.destinationId,
  order:v.order,start:v.start,end:v.end,archived:v.archived,
  legacyState:v.state,type:v.segmentType??null,dateLocked:v.dateLocked??null,
  destination:{...destinations.get(v.destinationId)}
 }));
}

// Keep the persisted link contract unchanged. Never infer a missing visit.
export function legacyLinkForSegment(segmentId,plan,trip,{allowArchived=false}={}){
 const normalized=normalizeDestinationPlan(plan,trip);
 const visit=normalized.visits.find(v=>v.id===segmentId);
 if(!visit)throw Error('구간 연결 확인');
 return validateDestinationLink({destinationId:visit.destinationId,visitId:visit.id},normalized,{allowArchived});
}
