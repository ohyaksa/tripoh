// Local-only read-only inspection of a V23 backup. Never opens a network connection.
// No data writes and no inferred ownership. The report intentionally contains counts and codes only.
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const validMoney=x=>Number.isSafeInteger(x)&&x>=0;
const blank=x=>x===undefined||x===null||x==='';
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const listKeys=['trips','schedules','expenses','notices','menus','checkCategories','cars'];
const validObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function inspectTripImport(backup,{sourceTripId,groupId,targetTripId}={}){
 const state=backup?.state??backup;
 if(!validObject(state))throw new Error('BACKUP_OBJECT_REQUIRED');
 if(!validId(sourceTripId)||!validId(groupId)||!validId(targetTripId))throw new Error('EXPLICIT_SAFE_IDS_REQUIRED');
 const issues=[]; const mark=(code,count=1,level='block')=>{if(count>0)issues.push({code,count,level});};
 for(const key of listKeys)if(state[key]!==undefined&&(!Array.isArray(state[key])||state[key].some(x=>!validObject(x))))mark('INVALID_'+key.toUpperCase());
 if(!Array.isArray(state.trips)||!Array.isArray(state.schedules)||!Array.isArray(state.expenses))mark('REQUIRED_ARRAY_MISSING');
 if(issues.length)return {schema:1,mode:'dry-run',ready:false,counts:null,issues};
 if(backup?.format==='tripoh-core-export'&&backup.complete===false)mark('PARTIAL_EXPORT_NOT_FULL_BACKUP',1,'review');
 const all=k=>state[k]??[];
 const selected=all('trips').filter(t=>t.id===sourceTripId);
 if(selected.length!==1){mark('TRIP_NOT_UNIQUE');return {schema:1,mode:'dry-run',ready:false,counts:null,issues};}
 const trip=selected[0];
 if(!validDate(trip.start)||!validDate(trip.end)||trip.end<trip.start)mark('INVALID_TRIP_DATES');
 if(typeof trip.name!=='string'||!trip.name.trim())mark('MISSING_TRIP_NAME');
 const schedules=all('schedules').filter(x=>x.tripId===sourceTripId);
 const expenses=all('expenses').filter(x=>x.tripId===sourceTripId);
 const notices=all('notices').filter(x=>x.tripId===sourceTripId);
 const scheduleIds=new Set(schedules.map(x=>x.id));
 const countsFor=(arr,id)=>arr.filter(x=>x.id===id).length;
 mark('INVALID_OR_DUPLICATE_SCHEDULE_ID',schedules.filter(x=>!validId(x.id)||countsFor(all('schedules'),x.id)!==1).length);
 mark('INVALID_OR_DUPLICATE_EXPENSE_ID',expenses.filter(x=>!validId(x.id)||countsFor(all('expenses'),x.id)!==1).length);
 mark('INVALID_BUDGET',schedules.filter(x=>!validMoney(x.budget)).length);
 mark('INVALID_AMOUNT',expenses.filter(x=>!validMoney(x.amount)).length);
 mark('INVALID_SCHEDULE_DAY',schedules.filter(x=>!Number.isSafeInteger(x.day)||x.day<1).length);
 mark('DANGLING_OR_CROSS_TRIP_EXPENSE_LINK',expenses.filter(x=>!blank(x.scheduleId)&&(!scheduleIds.has(x.scheduleId)||countsFor(all('schedules'),x.scheduleId)!==1)).length);
 const menus=all('menus').filter(x=>scheduleIds.has(x.scheduleId));
 mark('AMBIGUOUS_MENU_LINK',menus.filter(x=>countsFor(all('schedules'),x.scheduleId)!==1||menus.filter(m=>m.scheduleId===x.scheduleId).length!==1).length);
 mark('MENU_WITHOUT_KNOWN_SCHEDULE',all('menus').filter(m=>countsFor(all('schedules'),m.scheduleId)!==1).length, 'review');
 mark('UNSCOPED_SCHEDULE',all('schedules').filter(x=>blank(x.tripId)).length,'review');
 mark('UNSCOPED_EXPENSE',all('expenses').filter(x=>blank(x.tripId)).length,'review');
 mark('UNSCOPED_NOTICE',all('notices').filter(x=>blank(x.tripId)).length,'review');
 mark('UNSCOPED_CHECKLIST',all('checkCategories').filter(x=>blank(x.tripId)).length,'review');
 mark('UNSCOPED_CAR',all('cars').filter(x=>blank(x.tripId)).length,'review');
 if(state.personalChecks!==undefined){if(!validObject(state.personalChecks))mark('INVALID_PERSONAL_CHECKS');else mark('NAME_KEYED_PERSONAL_CHECKS',Object.keys(state.personalChecks).length,'review');}
 mark('LEGACY_NAME_PAYER',expenses.filter(x=>!blank(x.payer)).length,'review');
 mark('LEGACY_NAME_ORDERS',menus.reduce((n,m)=>n+(Array.isArray(m.items)?m.items.filter(x=>validObject(x)&&!blank(x.person)).length:0),0),'review');
 const mixed=x=>['쇼핑·기념품','기념품·쇼핑'].includes(x);
 mark('AMBIGUOUS_COST_CATEGORY',schedules.filter(x=>mixed(x.budgetCategory)).length+expenses.filter(x=>mixed(x.cat)).length,'review');
 const photoCount=schedules.reduce((n,x)=>n+(Array.isArray(x.photos)?x.photos.length:0),0);
 const receiptCount=expenses.reduce((n,x)=>n+(Array.isArray(x.receipts)?x.receipts.length:0),0);
 mark('PHOTO_STORAGE_POLICY_PENDING',photoCount+receiptCount,'review');
 mark('LEGACY_RECEIPT_COUNT_WITHOUT_BYTES',expenses.filter(x=>Number(x.receiptCount||0)>(Array.isArray(x.receipts)?x.receipts.length:0)).length,'review');
 // All findings must be resolved or acknowledged in a separate migration contract. This is never write authorization.
 return {schema:1,mode:'dry-run',ready:issues.length===0,counts:{trips:1,schedules:schedules.length,expenses:expenses.length,notices:notices.length,menus:menus.length,photos:photoCount,receiptImages:receiptCount,otherTrips:all('trips').length-1},issues};
}
