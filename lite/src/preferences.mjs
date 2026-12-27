// V47 — device-only, non-sensitive presentation preferences. No trip/auth data.
export const KEY='tripoh-ui-preferences-v1';
export const FORMAT='tripoh-ui-preferences';
const def=(key,label,value,choices,section,active=false)=>Object.freeze({key,label,value,choices:Object.freeze(choices.map(([v,l])=>Object.freeze({value:v,label:l}))),section,active});
const onoff=[['on','사용'],['off','사용 안 함']];
const showhide=[['show','표시'],['hide','숨기기']];
const counts=[['0','0개'],['1','1개'],['2','2개'],['3','3개']];
export const DEFINITIONS=Object.freeze([
 def('timeline','일정 표시 방식','whole',[['whole','하루 전체'],['split','오전·오후 구분']],'일정 및 화면 이동',true),
 def('focus','직전·다음 일정 강조 (기존 설정)','on',onoff,'일정 및 화면 이동',true),
 def('startScreen','프로그램 시작 화면','recent',[['list','여행 목록'],['recent','최근 여행'],['today','오늘 일정']],'일정 및 화면 이동',true),
 def('entryDay','여행 선택 시 표시할 일정','today',[['today','오늘 일정'],['all','전체 일정'],['first','첫날 일정']],'일정 및 화면 이동',true),
 def('density','일정 카드 정보량','standard',[['brief','간략'],['standard','표준'],['detail','상세']],'화면 및 디자인',true),
 def('font','글자 크기','normal',[['small','작게'],['normal','보통'],['large','크게'],['xlarge','매우 크게']],'화면 및 디자인',true),
 def('theme','화면 테마','light',[['light','밝은 화면'],['dark','어두운 화면'],['system','기기 설정']],'화면 및 디자인',true),
 def('photo','일정 카드 사진 표시','expanded',[['always','항상 표시'],['expanded','펼쳤을 때'],['hide','표시 안 함']],'화면 및 디자인',true),
 def('map','일정 화면 지도','collapsed',[['always','항상 표시'],['collapsed','접어서 표시'],['hide','숨기기']],'지도 및 이동',true),
 def('navigation','기본 길찾기 앱','auto',[['auto','지역별 자동'],['kakao','카카오맵'],['naver','네이버 지도'],['google','Google Maps']],'지도 및 이동',true),
 def('segments','이동 거리·소요 시간 표시','all',[['all','모든 구간'],['next','다음 일정만'],['hide','표시 안 함']],'지도 및 이동',true),
 def('cost','일정에 표시할 비용','both',[['both','예산·실제 지출'],['actual','실제 지출만'],['hide','표시 안 함']],'가계부 및 비용',true),
 def('currency','해외여행 비용 표시','both',[['both','현지 통화+원화'],['local','현지 통화'],['krw','원화']],'가계부 및 비용',true),
 def('perPerson','1인당 여행 비용 표시','show',showhide,'가계부 및 비용',true),
 def('guide','상황별 여행 가이드','auto',[['auto','자동 표시'],['manual','직접 열기']],'여행 도우미',true),
 def('help','기능별 도움말','brief',[['brief','간단한 안내'],['detail','자세한 안내'],['manual','직접 열기']],'여행 도우미',true),
 def('offlineReminder','오프라인 자료 준비 안내','before',[['before','출발 전 안내'],['manual','직접 준비']],'여행 도우미',true),
 def('timeBasis','여행 시각 기준','destination',[['destination','여행지 현지 시각'],['device','기기 시각']],'일정 및 화면 이동',true),
 def('previousCount','직전 상세 일정 수','1',counts,'일정 및 화면 이동',true),
 def('nextCount','다음 상세 일정 수','1',counts,'일정 및 화면 이동',true),
 def('nowMarker','현재 시각 표시선','show',showhide,'일정 및 화면 이동',true),
 def('untimed','시간 미정 일정','bottom',[['bottom','하루 일정 하단'],['top','하루 일정 상단']],'일정 및 화면 이동',true),
 def('completed','방문 완료 일정','summary',[['summary','요약 표시'],['detail','상세 표시']],'일정 및 화면 이동',true),
 def('countdown','출발까지 남은 날짜','show',showhide,'일정 및 화면 이동',true),
 def('tripSort','여행 목록 정렬','upcoming',[['upcoming','진행 중·다가오는 여행 우선'],['recent','최근 날짜순']],'일정 및 화면 이동',true),
 def('wakeLock','여행 중 화면 꺼짐 방지','off',onoff,'알림 및 여행 편의',true),
 def('fx','여행 환율 기준','auto',[['auto','자동 조회'],['manual','사용자 지정']],'가계부 및 비용',true),
 def('offlineStorage','오프라인 저장공간 관리','manual',[['manual','직접 관리']],'저장 및 백업',true),
 def('alert','다음 일정 알림 (앱 실행 중)','30',[['off','사용 안 함'],['10','10분 전'],['30','30분 전'],['60','60분 전']],'알림 및 여행 편의',true),
 def('koreaClock','한국 시각 함께 표시','show',showhide,'알림 및 여행 편의',true),
 def('humor','여행 중 재미있는 한마디','on',onoff,'화면 및 디자인',true),
 def('backup','개인 설정 백업·복원','manual',[['manual','수동']],'저장 및 백업',true)
]);
export const DEFAULTS=Object.freeze(Object.fromEntries(DEFINITIONS.map(d=>[d.key,d.value])));
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function normalizePreferences(value,{strict=false}={}){
 const source=record(value)?value:{};
 if(strict&&!record(value))throw Error('설정 형식이 올바르지 않습니다.');
 if(strict&&Object.keys(source).some(k=>!Object.hasOwn(DEFAULTS,k)))throw Error('지원하지 않는 설정 항목입니다.');
 const out={...DEFAULTS};
 for(const d of DEFINITIONS){if(!Object.hasOwn(source,d.key))continue;const v=source[d.key];if(d.choices.some(c=>c.value===v))out[d.key]=v;else if(strict)throw Error(d.label+' 값 확인 필요');}
 return out;
}
export const exportPreferences=value=>({format:FORMAT,schema:1,settings:normalizePreferences(value)});
export function importPreferences(value){
 if(!record(value)||value.format!==FORMAT||value.schema!==1||!Object.hasOwn(value,'settings')||Object.keys(value).some(k=>!['format','schema','settings'].includes(k)))throw Error('TripOh 개인 설정 파일이 아닙니다.');
 return normalizePreferences(value.settings,{strict:true});
}
let memory={...DEFAULTS};
export function readPreferences(storage){
 try{const s=storage??globalThis.localStorage;const raw=s.getItem(KEY);memory=raw===null?{...DEFAULTS}:importPreferences(JSON.parse(raw));return {...memory};}catch{return {...memory};}
}
export function savePreferences(value,storage){
 const next=normalizePreferences(value,{strict:true});
 try{const s=storage??globalThis.localStorage;s.setItem(KEY,JSON.stringify(exportPreferences(next)));memory=next;return true;}catch{return false;}
}
export function resetPreferences(storage){
 try{const s=storage??globalThis.localStorage;s.removeItem(KEY);memory={...DEFAULTS};return true;}catch{return false;}
}
