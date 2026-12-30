import {orderedDestinations,label,countryName,countries} from './route-plan.mjs';
import {standardCatalog} from './cover-catalog.mjs';
// Local AI generated imagery. Never infer or write a destination from an image.
export const common=standardCatalog.find(a=>a.id==='cover-150');
export const catalog=Object.freeze(standardCatalog.map(a=>Object.freeze(a)));
const norm=s=>String(s??'').trim().normalize('NFC').toLowerCase();
const english=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(['en'],{type:'region'}):null;
const codes=new Map(countries.flatMap(c=>[[norm(c),c],[norm(countryName(c)),c],...(english?[[norm(english.of(c)),c]]:[])]));
for(const [k,v] of Object.entries({'한국':'KR','south korea':'KR','usa':'US','uk':'GB','터키':'TR','대만':'TW','홍콩':'HK','마카오':'MO','호주':'AU','남아공':'ZA','체코':'CZ','베트남':'VN','라오스':'LA','러시아':'RU','아랍에미리트':'AE'}))codes.set(k,v);
const cityAliases={'seoul':'서울','서울특별시':'서울','부산광역시':'부산','제주도':'제주','제주시':'제주','울릉군':'울릉도','강화군':'강화도','tokyo':'도쿄','osaka':'오사카','kyoto':'교토','fukuoka':'후쿠오카','sapporo':'삿포로','nagoya':'나고야','hiroshima':'히로시마','naha':'나하(오키나와)','okinawa':'나하(오키나와)','나하':'나하(오키나와)','오키나와':'나하(오키나와)','hakodate':'하코다테','kanazawa':'가나자와','yokohama':'요코하마','kobe':'고베','nara':'나라','nikko':'닛코','kamakura':'가마쿠라','paris':'파리','rome':'로마','roma':'로마','venice':'베네치아','venezia':'베네치아','lucerne':'루체른','luzern':'루체른','interlaken':'인터라켄','barcelona':'바르셀로나','london':'런던','prague':'프라하','praha':'프라하','vienna':'빈','wien':'빈','비엔나':'빈','budapest':'부다페스트'};
const cityName=s=>{const n=norm(s);return cityAliases[n]??n.replace(/(특별자치시|특별시|광역시|시|군)$/,'');};
export const continentKeys={KR:'AS',JP:'AS',CN:'AS',TW:'AS',VN:'AS',SG:'AS',TH:'AS',PH:'AS',MY:'AS',ID:'AS',KH:'AS',LA:'AS',HK:'AS',MO:'AS',IN:'AS',NP:'AS',AE:'AS',TR:'AS',IT:'EU',CH:'EU',FR:'EU',DE:'EU',GB:'EU',ES:'EU',PT:'EU',AT:'EU',CZ:'EU',HU:'EU',GR:'EU',NL:'EU',BE:'EU',DK:'EU',NO:'EU',SE:'EU',FI:'EU',IS:'EU',IE:'EU',HR:'EU',PL:'EU',RO:'EU',SI:'EU',SK:'EU',MT:'EU',RU:'EU',US:'NA',CA:'NA',MX:'NA',CU:'NA',CR:'NA',BR:'SA',AR:'SA',CL:'SA',PE:'SA',CO:'SA',AU:'OC',NZ:'OC',EG:'AF',MA:'AF',ZA:'AF',KE:'AF',TZ:'AF'};
export function coverKey(d,scope){
 return [d.countryCode,...(scope!=='country'?[norm(d.region)]:[]),...(scope==='city'?[norm(d.city)]:[])].join('|');
}
const valid=a=>a?.id&&/^\.\/icons\/[\w/-]+\.(webp|jpg|png)$/.test(a.src);
const lookup=(assets,scope,key)=>assets.find(a=>a.scope===scope&&a.key===key&&valid(a));
const byRegion=(assets,code,name)=>lookup(assets,'region',code+'|'+cityName(name));
function specific(d,assets,continents,countryFirst=false){
 const code=d.countryCode,country=lookup(assets,'country',code);
 if(countryFirst&&country)return country;
 return (d.city&&(lookup(assets,'city',coverKey(d,'city'))||lookup(assets,'city',code+'||'+cityName(d.city))||byRegion(assets,code,d.city)))||
 (d.region&&(lookup(assets,'region',coverKey(d,'region'))||byRegion(assets,code,d.region)))||
 country||lookup(assets,'continent',continents[code]);
}
function typeKey(mode){const s=norm(mode);return ({'자동차':'car','자동차 여행':'car','렌터카':'car','drive':'car','flight':'air','항공':'air','항공 여행':'air','비행기':'air','train':'rail','기차':'rail','기차 여행':'rail','철도':'rail','크루즈':'cruise','크루즈 여행':'cruise','일반 여행':'general'})[s]??s;}
export function legacyDestination(trip={}){
 const domestic=['domestic','kr'].includes(trip.scope),country=norm(trip.country);
 const code=domestic?'KR':codes.get(country)||codes.get(norm(trip.region));
 if(!code)return null;
 // Only exact city/region matches from structured legacy fields; no title or substring guessing.
 const values=[trip.area,trip.region].map(cityName).filter(Boolean);
 const city=values.find(n=>byRegion(catalog,code,n)||lookup(catalog,'city',code+'||'+n))??'';
 return {countryCode:code,region:'',city};
}
// Saved member reader has display strings, not editable destination documents.
export function snapshotPlan(trip={}){
 const destinations=[];
 for(const segment of String(trip.routeText??'').split(' → ').slice(0,366)){
  const [country,...parts]=segment.split(' · '),countryCode=codes.get(norm(country));if(!countryCode)continue;
  destinations.push({id:'snapshot-'+destinations.length,countryCode,region:parts.length>1?parts[0]:'',city:parts.at(-1)??''});
 }
 return {schema:1,destinations,visits:[]};
}
export function chooseCover(plan,{photo=null,assets=catalog,continents=continentKeys,trip=null,travelMode=null}={}){
 if(photo?.id&&/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(photo.src))return {items:[photo],extra:0};
 const chosen=typeof trip?.coverAsset==='string'&&assets.find(a=>a.id==='cover-'+trip.coverAsset&&valid(a));if(chosen)return {items:[chosen],extra:0};
 const active=orderedDestinations(plan),fallback=!active.length&&trip?legacyDestination(trip):null;
 if(fallback)active.push(fallback);
 const countries=new Map();for(const d of active)if(!countries.has(d.countryCode))countries.set(d.countryCode,d);
 const multi=countries.size>1,items=[],used=new Set();
 for(const d of multi?countries.values():active){
   const a=specific(d,assets,continents,multi);
   if(a&&!used.has(a.id)){used.add(a.id);items.push({...a,alt:a.alt||label(d)});}
   if(items.length===3)break;
 }
 const fallbackAsset=lookup(assets,'type',typeKey(travelMode??trip?.travelMode))||common;
 return {items:items.length?items:[fallbackAsset],extra:Math.max(0,countries.size-3)};
}
export function mountCover(root,plan,options){
 const {items,extra}=chooseCover(plan,options);root.replaceChildren();root.className=[...new Set(String(root.className||'').split(/\s+/).filter(Boolean).concat('route-cover'))].join(' ');
 for(const a of items){
  const img=document.createElement('img');img.alt=a.alt||'여행 대표 사진';img.loading='lazy';img.width=384;img.height=288;
  img.onerror=()=>{img.onerror=null;if(a.id!==common.id){img.alt=common.alt;img.src=common.src;}else img.hidden=true;};img.src=a.src;root.append(img);
 }
 if(extra){const more=document.createElement('span');more.textContent='+'+extra+'개국';root.append(more);}
}
