# Generate isolated candidate only; original and operating rules remain unchanged.
from pathlib import Path
import re
p=Path(__file__).resolve().parent.parent
s=(p/'firestore.g3fresh.rules').read_text()
# Generation is a single protected doc; all client writes, even legacy denied paths, are gated.
gate="""  function generationActive() {
   let g=get(/databases/$(database)/documents/system/freshGeneration).data;
   return g == {'projectId':'demo-tripoh-g2-003','databaseId':'(default)','generation':'g3-010-fresh','schema':'tripoh-plan-v2'};
  }
"""
s=s.replace('  function ga_root(t)',gate+'  function ga_root(t)',1)
insert="""
  // G3-011 direct SDK staged public projection, no trusted service. All selected rows
  // are proven by one registry cursor increment per exact source-derived document.
  function ss_key(k) { return k.matches('^[a-f0-9]{48}$'); }
  function ss_item(t,i) { return /databases/$(database)/documents/planVNextTrips/$(t)/items/$(i); }
  function ss_photo(t,i) { return /databases/$(database)/documents/planVNextTrips/$(t)/media/$(i); }
  function ss_sched(k,i) { return /databases/$(database)/documents/sharedTrips/$(k)/publicSchedules/$(i); }
  function ss_pic(k,i) { return /databases/$(database)/documents/sharedTrips/$(k)/publicPhotos/$(i); }
  function ss_rootRev(t) { return get(ga_root(t)).data.rev; }
  function ss_current(r) {
   let h=get(tripPath(r.tripId)).data;
   return liveTrip(r.tripId) && noDeleteJob(r.tripId) && h.freshEpoch==r.freshEpoch
     && h.get('shareEpoch',0)==r.epoch && h.scheduleRevision==r.headerRevision
     && ss_rootRev(r.tripId)==r.sourceRevision;
  }
  function ss_count(r) { return r.scheduleIds.size()+r.photoIds.size(); }
  function ss_registryShape(r) {
   return r.keys().toSet()==['tripId','epoch','freshEpoch','sourceRevision','headerRevision','scheduleIds','photoIds','cursor','stageVersion'].toSet()
     && idOk(r.tripId) && r.stageVersion==1 && r.sourceRevision is int && r.headerRevision is int && r.epoch is int
     && r.scheduleIds is list && r.photoIds is list && r.scheduleIds.size()<=400 && r.photoIds.size()<=20
     && r.scheduleIds.toSet().size()==r.scheduleIds.size() && r.photoIds.toSet().size()==r.photoIds.size()
     && r.cursor is int && r.cursor>=0 && r.cursor<=ss_count(r);
  }
  function ss_publicHeader(r,d) {
   let h=get(tripPath(r.tripId)).data;
   return d.keys().toSet()==['schema','active','trip','schedules','expenses','notices','stats','photoKeys','updatedAt','stageVersion'].toSet()
    && d.schema==2 && d.stageVersion==1 && d.active==false && d.updatedAt==request.time
    && d.trip=={'name':h.name,'region':h.region,'start':h.start,'end':h.end,'scope':h.scope}
    && d.schedules==[] && d.expenses==[] && d.notices==[] && d.stats=={} && d.photoKeys==r.photoIds;
  }
  function ss_stageStep(k,old,n) {
   let i=old.cursor;
   let p=i<old.scheduleIds.size()?ss_sched(k,old.scheduleIds[i]):ss_pic(k,old.photoIds[i-old.scheduleIds.size()]);
   return old.stageVersion==1 && ss_current(old) && get(sharedPath(k)).data.active==false
     && old.cursor<ss_count(old) && n.diff(old).affectedKeys().hasOnly(['cursor']) && n.cursor==i+1
     && !exists(p) && existsAfter(p);
  }
  function ss_stageDoc(k,i,isPhoto) {
   let r=get(registryPath(k)).data;
   let n=getAfter(registryPath(k)).data;
   return master() && r.stageVersion==1 && ss_current(r) && get(sharedPath(k)).data.active==false
    && n.cursor==r.cursor+1 && r.cursor<ss_count(r)
    && (isPhoto ? r.cursor>=r.scheduleIds.size() && r.photoIds[r.cursor-r.scheduleIds.size()]==i
      : r.cursor<r.scheduleIds.size() && r.scheduleIds[r.cursor]==i);
  }
  // Legacy emulator snapshots are readable as before. New snapshots are visible
  // only while source revision/header stay current; no arbitrary projection writes.
  function ss_visible(k) {
   let r=get(registryPath(k)).data;
   return r.get('stageVersion',0)==0 || (r.sourceRevision==ss_rootRev(r.tripId) && r.headerRevision==get(tripPath(r.tripId)).data.scheduleRevision);
  }
"""
s=s.replace('  function shareBound(t) {',insert+'  function shareBound(t) {',1)
s=s.replace("&& (get(sharedPath(t)).data.schema == 2 && shareBound(t));","&& (get(sharedPath(t)).data.schema == 2 && shareBound(t) && ss_visible(t));",1)
s=s.replace("registry.tripId==g.tripId && registry.epoch==g.epoch;","registry.tripId==g.tripId && registry.epoch==g.epoch && (registry.get('stageVersion',0)==0 || registry.sourceRevision==ss_rootRev(g.tripId) && registry.headerRevision==trip.scheduleRevision);",1)
s=s.replace("  match /shareRegistry/{token} {","""  match /shareRegistry/{token} {
   allow create: if master() && ss_key(token) && ss_registryShape(request.resource.data)
    && request.resource.data.cursor==0 && ss_current(request.resource.data)
    && !exists(sharedPath(token)) && ss_publicHeader(request.resource.data,getAfter(sharedPath(token)).data);
   allow update: if master() && ss_registryShape(request.resource.data) && ss_stageStep(token,resource.data,request.resource.data);
""",1)
s=s.replace("  match /sharedTrips/{token} {","""  match /sharedTrips/{token} {
   allow create: if master() && ss_key(token) && !exists(registryPath(token))
    && ss_registryShape(getAfter(registryPath(token)).data) && ss_publicHeader(getAfter(registryPath(token)).data,request.resource.data);
   allow update: if master() && resource.data.get('stageVersion',0)==1 && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['active'])
    && (resource.data.active==true && request.resource.data.active==false ||
      resource.data.active==false && request.resource.data.active==true
       && get(registryPath(token)).data.cursor==ss_count(get(registryPath(token)).data) && ss_current(get(registryPath(token)).data));
   match /publicSchedules/{i} {
    allow get,list: if master() || sharedReadable(token);
    allow create: if ss_stageDoc(token,i,false) && get(ss_item(get(registryPath(token)).data.tripId,i)).data.kind=='single'
      && ss_publicSchedule(get(ss_item(get(registryPath(token)).data.tripId,i)).data.row,request.resource.data);
   }
   function ss_publicSchedule(row,d) { return d=={'day':row.day,'time':row.time,'place':row.place,'category':row.category,'budget':0}; }
""",1)
# Prevent a revoked link being reactivated: registry revocation flag is a separate immutable state.
# A terminal state on the root distinguishes staged from revoked. Two fields change on revoke.
s=s.replace("'updatedAt','stageVersion'].toSet()","'updatedAt','stageVersion','revoked'].toSet()",1)
s=s.replace("d.stageVersion==1 && d.active==false && d.updatedAt", "d.stageVersion==1 && d.active==false && d.revoked==false && d.updatedAt",1)
s=s.replace("get(sharedPath(k)).data.active==false","get(sharedPath(k)).data.active==false && get(sharedPath(k)).data.revoked==false")
s=s.replace("request.resource.data.diff(resource.data).affectedKeys().hasOnly(['active'])\n    && (resource.data.active==true && request.resource.data.active==false ||\n      resource.data.active==false && request.resource.data.active==true","request.resource.data.diff(resource.data).affectedKeys().hasOnly(['active','revoked'])\n    && resource.data.revoked==false && ((request.resource.data.active==false && request.resource.data.revoked==true) ||\n      resource.data.active==false && request.resource.data.active==true && request.resource.data.revoked==false",1)
# Stage photo writes use exact original, no injected arbitrary data.
s=s.replace('   match /publicPhotos/{key} {','''   match /publicPhotos/{key} {
    allow create: if ss_key(key) && ss_stageDoc(token,key,true)
      && request.resource.data==get(ss_photo(get(registryPath(token)).data.tripId,key)).data;
''',1)
# Keep guest binding on the same exact paths and avoid redundant get/existsAfter cost.
s=s.replace("ga_canonicalWrite(t) && (vn_master(t) && editableTrip(t) && getAfter(tripPath(t)).data==get(tripPath(t)).data && noDeleteJob(t) && vx_guest(t,key) && vx_guestMenu(t,i,request.resource.data))",
"""vn_master(t) && editableTrip(t) && getAfter(tripPath(t)).data==get(tripPath(t)).data && noDeleteJob(t)
    && get(guestInvitePath(key)).data.tripId==t && vn_root(t).schema=='tripoh-plan-v2'
    && guestBinding(get(guestInvitePath(key)).data,get(tripPath(t)).data) && vx_guestMenu(t,i,request.resource.data)""",1)
# Anonymous order cannot edit the source menu or schedule in the same batch.
# Read the projected menu once and reuse canonical menu/path; no duplicate exists calls.
s=s.replace("return exists(p) && get(p).data.enabled && vx_guestMenu(t,i,get(p).data);",
"let v=get(p).data;return v.enabled && vx_guestMenu(t,i,v);",1)
# Small live roster proof (up to four distinct people). The proof stays private.
# Larger groups must remain blocked on this candidate, not silently truncate.
roster="""
  function sr_path(t){return /databases/$(database)/documents/planVNextTrips/$(t)/finance/rosterMembers;}
  function sr_eligible(t,i,email){
   let h=get(tripPath(t)).data;
   let m=get(/databases/$(database)/documents/members/$(email)).data;
   return i=='master' ? email=='-' && get(/databases/$(database)/documents/groups/$(h.groupId)).data.get('masterParticipates',false)==true
    : email is string && email.size()<=254 && m.memberId==i && m.active==true && m.uid is string && m.uid.size()>0 && h.groupId in assignedGroups(m);
  }
  function sr_valid(t,d,m){
   let ids=d.participants;
   return d.keys().toSet()==['tripId','groupId','participants','treasurerId','revision','authorityVersion','masterUid'].toSet()
    && d.tripId==t && d.groupId==get(tripPath(t)).data.groupId && d.masterUid==request.auth.uid && d.revision==1 && d.authorityVersion==2
    && ids is list && ids.size()>=1 && ids.size()<=4 && ids.size()==get(tripPath(t)).data.people && ids.toSet().size()==ids.size()
    && (d.treasurerId=='' || d.treasurerId in ids)
    && m.keys().toSet()==['emails'].toSet() && m.emails.keys().toSet()==ids.toSet()
    && sr_eligible(t,ids[0],m.emails[ids[0]])
    && (ids.size()<2 || sr_eligible(t,ids[1],m.emails[ids[1]]))
    && (ids.size()<3 || sr_eligible(t,ids[2],m.emails[ids[2]]))
    && (ids.size()<4 || sr_eligible(t,ids[3],m.emails[ids[3]]));
  }
"""
# Avoid evaluating nonexistent member '-' for master by making lookup conditional.
roster=roster.replace("let m=get(/databases/$(database)/documents/members/$(email)).data;", "let m=i=='master'?{}:get(/databases/$(database)/documents/members/$(email)).data;")
s=s.replace("  match /finance/roster { allow get: if ga_canonicalRead(t) && (vn_member(t)); }",roster+"""
  match /finance/roster {
   allow get: if ga_canonicalRead(t) && vn_member(t);
   allow create: if master() && editableTrip(t) && noDeleteJob(t) && !vn_root(t).closed
    && !exists(vn_itemPathForRoster(t)) && !exists(sr_path(t)) && sr_valid(t,request.resource.data,getAfter(sr_path(t)).data);
  }
  function vn_itemPathForRoster(t){return /databases/$(database)/documents/planVNextTrips/$(t)/items/a_config;}
  match /finance/rosterMembers {
   allow get: if master() && liveTrip(t);
   allow create: if master() && !exists(vx_rosterPath(t)) && existsAfter(vx_rosterPath(t))
     && request.resource.data.keys().toSet()==['emails'].toSet()
     && getAfter(vx_rosterPath(t)).data.masterUid==request.auth.uid
     && getAfter(vx_rosterPath(t)).data.authorityVersion==2;
  }
""",1)
# Require actual verified roster in the new candidate before config can write.
s=s.replace("(!exists(vx_rosterPath(t)) || d.participants.toSet()==vx_roster(t).participants.toSet() && d.treasurerId==vx_roster(t).treasurerId)","(exists(vx_rosterPath(t)) && d.participants.toSet()==vx_roster(t).participants.toSet() && d.treasurerId==vx_roster(t).treasurerId)",1)
# Global generation gating in candidate only, covering all ordinary allow write clauses.
s,n=re.subn(r"(allow (?:create|update|delete|write)(?:\s*,\s*(?:create|update|delete|write))*\s*:\s*if\s*)((?:'[^']*'|[^;'])+);",lambda m:m[1]+'generationActive() && ('+m[2]+');',s)
assert n>80,n
(p/'firestore.g3fresh-g3011.rules').write_text(s)
print('generation write clauses guarded:',n)
