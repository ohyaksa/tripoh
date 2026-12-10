// V43: local SVG symbols, accessible button names, no external asset dependency.
const paths=Object.freeze({
 back:'M19 12H5 M12 19l-7-7 7-7',
 plus:'M12 5v14 M5 12h14',
 edit:'M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4z',
 refresh:'M20 7v5h-5 M4 17v-5h5 M5.6 8a7.5 7.5 0 0 1 12.7-2L20 9 M4 15l1.7 3A7.5 7.5 0 0 0 18.4 16',
 expand:'M6 4l6 6 6-6 M6 14l6 6 6-6',
 collapse:'M6 10l6-6 6 6 M6 20l6-6 6 6',
 left:'M15 18l-6-6 6-6',right:'M9 18l6-6-6-6',
 close:'M18 6L6 18 M6 6l12 12',
 share:'M18 6L6 12l12 6 M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M6 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
 help:'M9.1 9a3 3 0 1 1 5.1 2.1c-1.5 1.2-2.2 1.6-2.2 3.4 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
 copy:'M8 8h12v12H8z M16 8V4H4v12h4',
 check:'M5 12l4 4L19 6'
});
export function iconButton(button,key,label,short=''){
 const d=paths[key];if(!d)return button;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.9');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',d);svg.append(p);button.replaceChildren(svg);if(short)button.append(document.createTextNode(short));button.setAttribute('aria-label',label);button.title=label;button.classList.add('compact-icon');if(!short)button.classList.add('icon-only');return button;
}
const actions=Object.freeze({'새로고침':['refresh'],'목록 새로고침':['refresh'],'날씨 다시 확인':['refresh'],'일정추가':['plus'],'일정 수정':['edit'],'지출 수정':['edit'],'수정':['edit'],'전체 펼침':['expand'],'전체 접기':['collapse'],'새 여행 등록':['plus','여행'],'이 일정 지출 입력':['plus','지출'],'지출 입력':['plus','지출'],'닫기 ×':['close'],'이전':['left'],'다음':['right']});
export function compactAction(b,label){const a=actions[label];return a?iconButton(b,a[0],label,a[1]??''):b;}
