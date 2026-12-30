import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serializeFreshAdminRequest as serialize} from '../src/fresh-admin-request.mjs';
test('G3-012 admin request strict allowlist and credential-free schema',()=>{
 const tripId='trip-test',epoch='12345678-1234-1234-1234-123456789abc';
 const roster={command:'provision-roster',request:{tripId,epoch,participants:['member'],treasurerId:'master',confirmation:'PROVISION_VERIFIED_ROSTER'}};
 const close={command:'close-settlement',request:{tripId,epoch,opId:'close1',expectedRevision:2,confirmation:'CONFIRM_GROUP_SETTLEMENT',offlineConfirmed:true}};
 const del={command:'delete-trip',request:{tripId,epoch,tripName:'trip',confirmation:'DELETE_TRIP',secondConfirmation:'PERMANENT_DELETE'}};
 for(const v of [roster,close,del]){assert.deepEqual(JSON.parse(serialize(v)),v);assert.throws(()=>serialize({...v,token:'secret'}));assert.throws(()=>serialize({...v,request:{...v.request,masterUid:'override'}}));}
 assert.throws(()=>serialize({...close,request:{...close.request,offlineConfirmed:false}}));
 assert.throws(()=>serialize({...del,request:{...del.request,secondConfirmation:''}}));
 assert.throws(()=>serialize({...roster,request:{...roster.request,participants:['member','member']}}));
 assert.throws(()=>serialize({...close,command:'reset-database'}));
});
