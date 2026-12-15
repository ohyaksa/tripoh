// Local-only OOXML business workbook. Not a backup or server-import contract.
// Store-mode ZIP keeps this feature dependency-free; all user strings use inlineStr, never formulas.
const encoder=new TextEncoder();
const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkgNs='http://schemas.openxmlformats.org/package/2006/relationships';
const esc=v=>Array.from(String(v??'')).filter(c=>{const n=c.codePointAt(0);return n===9||n===10||n===13||(n>=32&&n<=0xD7FF)||(n>=0xE000&&n<=0xFFFD)||n>=0x10000;}).join('').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const colName=i=>{let n=i+1,s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;};
const scalar=v=>v==null?'':Array.isArray(v)?v.join(', '):typeof v==='boolean'?(v?'예':'아니오'):v;
function sheetXml(rows){
 if(rows.length>100001)throw Error('엑셀 행 수 제한 초과');
 const columns=Math.max(1,...rows.map(r=>r.length));if(columns>100)throw Error('엑셀 열 수 제한 초과');
 const body=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((raw,j)=>{const v=scalar(raw),ref=colName(j)+(i+1);if(typeof v==='number'&&Number.isFinite(v))return '<c r="'+ref+'"><v>'+v+'</v></c>';const text=String(v);if(text.length>32767)throw Error('엑셀 셀 길이 제한 초과');return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+esc(text)+'</t></is></c>';}).join('')+'</row>').join('');
 return xmlHeader+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="'+columns+'" width="20" customWidth="1"/></cols><sheetData>'+body+'</sheetData><autoFilter ref="A1:'+colName(columns-1)+Math.max(1,rows.length)+'"/></worksheet>';
}
const table=(rows,fields)=>[fields.map(x=>x[0]),...rows.map(r=>fields.map(([,k])=>typeof k==='function'?k(r):r[k]))];
const archived=r=>r.archived===true?'보관':'활성';
export function businessSheets(core){
 if(core?.format!=='tripoh-core-export'||!core.state||!Array.isArray(core.state.trips))throw Error('기본 여행 자료 형식 확인');
 const v=core.state,rows=k=>Array.isArray(v[k])?v[k]:[];
 const alternatives=rows('schedules').flatMap(s=>(s.alternatives??[]).map((a,i)=>({...a,scheduleId:s.id,index:i+1})));
 return [
 {name:'사용안내',rows:[['항목','설명'],['목적','Excel 조회·업무 편집용. JSON 전체 백업과 다릅니다.'],['편집','이 파일을 수정해도 서버 자료는 바뀌지 않습니다. Excel 재입력은 별도 기능입니다.'],['포함','여행, 일정, 대안 장소, 지출, 공지, 공용 준비물, 차량'],['제외','사진·영수증·메뉴·주문·개인 준비물·계정·공유 링크'],['자료 보호','여행 및 참여자 관련 정보가 포함됩니다. 안전한 장소에 보관하세요.'],['내보낸 시각',core.exportedAt]]},
 {name:'여행',rows:table(rows('trips'),[['여행ID','id'],['여행명','name'],['지역','region'],['국내외','scope'],['국가','country'],['세부지역','area'],['출발일','start'],['종료일','end'],['인원','people'],['상태','status'],['보관상태',archived]])},
 {name:'일정',rows:table(rows('schedules'),[['일정ID','id'],['일차','day'],['시간','time'],['장소','place'],['일정분류','category'],['여행 상황 코드','guideStage'],['가계부 분류','budgetCategory'],['예산(원)','budget'],['주소','address'],['전화','phone'],['위도','lat'],['경도','lng'],['카카오맵 장소 링크','kakaoPlaceUrl'],['메모','memo'],['지출메모','expenseMemo'],['방문완료','done'],['수동거리(km)','manualKm'],['수동시간(분)','manualMins'],['보관상태',archived]])},
 {name:'대안장소',rows:table(alternatives,[['일정ID','scheduleId'],['번호','index'],['장소','name'],['예산(원)','budget'],['주소','address'],['전화','phone'],['위도','lat'],['경도','lng'],['메모','memo']])},
 {name:'지출',rows:table(rows('expenses'),[['지출ID','id'],['시기','stage'],['실제 지출일','spentDate'],['실제 지출시간','spentTime'],['분류','cat'],['장소','place'],['금액(원)','amount'],['외화 통화',r=>r.fx?.payment?.currency],['외화 원금',r=>r.fx?.payment?r.fx.payment.foreignMinor/(['JPY','VND'].includes(r.fx.payment.currency)?1:100):''],['결제수단',r=>r.fx?.payment?.method],['적용환율(외화1단위당 원)',r=>r.fx?.payment?r.fx.payment.rateMicros/1e6:''],['환율 기준일',r=>r.fx?.payment?.rateDate],['환율 출처',r=>r.fx?.payment?.source],['확정 청구액(원)',r=>r.fx?.payment?.billedKrw],['환율 변경이력(JSON)',r=>r.fx?JSON.stringify(r.fx.history):''],['결제자','payer'],['주소','address'],['전화','phone'],['위도','lat'],['경도','lng'],['연결 일정ID','scheduleId'],['메모','memo'],['작성자ID','authorMemberId'],['보관상태',archived]])},
 {name:'공지',rows:table(rows('notices'),[['공지ID','id'],['날짜','date'],['제목','title'],['내용','body']])},
 {name:'공용준비물',rows:table(rows('checkCategories'),[['항목ID','id'],['대분류','major'],['세부분류','category'],['항목','title'],['담당자ID','assignee'],['예상금액(원)','price'],['메모','memo'],['완료','done'],['연결 지출ID','ledgerExpenseId']])},
 {name:'차량',rows:table(rows('cars'),[['차량ID','id'],['이름','name'],['인승','capacity'],['운전자','driver'],['탑승자','riders'],['운전자ID','driverId'],['탑승자ID','riderIds']])}
 ];
}
function crc32(bytes){let crc=0xFFFFFFFF;for(const b of bytes){crc^=b;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xEDB88320:0);}return (crc^0xFFFFFFFF)>>>0;}
function zipStore(files){const parts=[],central=[];let offset=0,centralSize=0;for(const [name,text] of files){const n=encoder.encode(name),data=encoder.encode(text),crc=crc32(data);if(offset+data.length>48*1024*1024)throw Error('엑셀 용량 제한 초과');const head=new Uint8Array(30+n.length),v=new DataView(head.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);head.set(n,30);parts.push(head,data);
 const c=new Uint8Array(46+n.length),d=new DataView(c.buffer);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint16(14,33,true);d.setUint32(16,crc,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,n.length,true);d.setUint32(42,offset,true);c.set(n,46);central.push(c);centralSize+=c.length;offset+=head.length+data.length;}
 const e=new Uint8Array(22),v=new DataView(e.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);const result=new Uint8Array(offset+centralSize+22);let i=0;for(const p of [...parts,...central,e]){result.set(p,i);i+=p.length;}return result;}
export function buildBusinessWorkbook(core){return buildWorkbook(businessSheets(core));}
export function buildWorkbook(sheets){if(!Array.isArray(sheets)||!sheets.length||sheets.length>30||new Set(sheets.map(s=>s.name)).size!==sheets.length||sheets.some(s=>typeof s.name!=='string'||s.name.length<1||s.name.length>31||/[\\\/\?\*\[\]:]/.test(s.name)||!Array.isArray(s.rows)||!s.rows.length||s.rows.some(r=>!Array.isArray(r))))throw Error('엑셀 시트 형식 확인');const files=[
 ['[Content_Types].xml',xmlHeader+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'],
 ['_rels/.rels',xmlHeader+'<Relationships xmlns="'+pkgNs+'"><Relationship Id="rId1" Type="'+relNs+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
 ['xl/workbook.xml',xmlHeader+'<workbook xmlns="'+ns+'" xmlns:r="'+relNs+'"><bookViews><workbookView/></bookViews><sheets>'+sheets.map((s,i)=>'<sheet name="'+esc(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'],
 ['xl/_rels/workbook.xml.rels',xmlHeader+'<Relationships xmlns="'+pkgNs+'">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+relNs+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>'],
 ...sheets.map((s,i)=>['xl/worksheets/sheet'+(i+1)+'.xml',sheetXml(s.rows)])];return zipStore(files);}
