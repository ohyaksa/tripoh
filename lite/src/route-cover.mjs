import {orderedDestinations,label,countries,countryName} from './route-plan.mjs';
// Extend this catalog with reviewed local assets. No remote loads or travel record changes.
export const common={id:'tripoh-default',scope:'default',key:'*',src:'./icons/tripoh-invite.jpg',alt:'TripOh'};
export const catalog=[common];
export const continentKeys={KR:'AS',JP:'AS',CN:'AS',IT:'EU',CH:'EU',FR:'EU',GB:'EU',DE:'EU',US:'NA',CA:'NA',AU:'OC'};
export function coverKey(d,scope){
 const normalized=s=>s.trim().normalize('NFC').toLowerCase();
 return [d.countryCode,...(scope!=='country'?[normalized(d.region)]:[]),...(scope==='city'?[normalized(d.city)]:[])].join('|');
}
// Read-only projection of an older trip; no generated IDs are persisted.
export function legacyCoverPlan(t={}){
 const clean=s=>String(s??'').trim().normalize('NFC').toLowerCase();
 const domestic=['domestic','kr'].includes(t.scope),hint=clean(t.country)||clean(t.region);
 const code=domestic?'KR':countries.find(c=>clean(c)===hint||clean(countryName(c))===hint);
 if(!code)return {schema:1,destinations:[],visits:[]};
 const region=domestic?String(t.region??'').trim():'';
 const city=String(t.area??'').trim();
 return {schema:1,destinations:[{id:'legacy-cover',countryCode:code,region,city,archived:false}],visits:[]};
}
export function chooseCover(plan,{photo=null,assets=catalog,continents=continentKeys}={}){
 if(photo?.id&&/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(photo.src))return {items:[photo],extra:0};
 const active=orderedDestinations(plan),countries=new Map();
 for(const d of active)if(!countries.has(d.countryCode))countries.set(d.countryCode,d);
 const multi=countries.size>1,items=[],used=new Set();
 for(const d of multi?countries.values():active){
  const scopes=multi?['country','continent']:['city','region','country','continent'];
  for(const scope of scopes){
   if(scope==='city'&&!d.city||scope==='region'&&!d.region)continue;
   const key=scope==='continent'?continents[d.countryCode]:coverKey(d,scope);
   const a=key&&assets.find(a=>a.scope===scope&&(a.key===key||Array.isArray(a.aliases)&&a.aliases.includes(key))&&a.id&&/^\.\/icons\/[\w/-]+\.(webp|jpg|png)$/.test(a.src));
   if(a){if(!used.has(a.id)){used.add(a.id);items.push({...a,alt:a.alt||label(d)});}break;}
  }
  if(items.length===3)break;
 }
 return {items:items.length?items:[common],extra:Math.max(0,countries.size-3)};
}
export function mountCover(root,plan,options){
 const {items,extra}=chooseCover(plan,options);root.replaceChildren();root.className='route-cover';
 for(const a of items){
  const img=document.createElement('img');img.alt=a.alt||'여행 대표 사진';img.loading='lazy';
  img.onerror=()=>{img.onerror=null;img.alt=common.alt;img.src=common.src;};img.src=a.src;root.append(img);
 }
 if(extra){const more=document.createElement('span');more.textContent='+'+extra+'개국';root.append(more);}
}
