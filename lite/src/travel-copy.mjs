// Vetted local copy: only supplementary text for ordinary travel contexts.
export const LINES=Object.freeze({
 before:Object.freeze(['마음은 벌써 여행지에 도착했네요.','가방에 설렘도 함께 넣어 보세요.','여행의 즐거움은 준비하는 순간부터 시작됩니다.','여행 계획표에 기대감 한 스푼!']),
 during:Object.freeze(['오늘도 추억을 한 조각씩 모아 보세요.','여행에는 쉼표도 훌륭한 일정입니다.','천천히 둘러보면 새로운 풍경이 기다립니다.','사진 한 장, 웃음 한 번. 오늘의 여행을 즐겨 보세요.']),
 after:Object.freeze(['여행 일정은 끝나도 추억은 계속됩니다.','다음 여행을 꿈꾸는 것도 여행의 즐거움이죠.','사진 속 오늘을 오래오래 간직하세요.','함께한 시간이 가장 소중한 기념품입니다.'])
});
export function createTravelCopy(random=Math.random){
 const last=new Map(),stable=new Map();
 return {pick(context,viewKey,enabled=true){
  if(!enabled||!Object.hasOwn(LINES,context))return '';
  const key=JSON.stringify([context,viewKey]);if(stable.has(key))return stable.get(key);
  const pool=LINES[context].filter(x=>x!==last.get(context)),n=random(),i=Number.isFinite(n)?Math.max(0,Math.min(pool.length-1,Math.floor(n*pool.length))):0;
  const line=pool[i];last.set(context,line);stable.set(key,line);if(stable.size>64)stable.delete(stable.keys().next().value);return line;
 },clear(){last.clear();stable.clear();}};
}
