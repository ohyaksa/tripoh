// Local, conservative place classification. No network request; provider metadata wins when selected.
export const suggestedBudget=Object.freeze({'관광':'관광비/입장료','식당':'식당','카페':'카페/간식','숙박':'숙박비','장보기':'장보기','쇼핑':'쇼핑','교통비':'교통비','통신,보험':'통신/보험비','휴게소':'카페/간식','출발/귀가':'교통비','기타':'기타비용'});
const codes=Object.freeze({MT1:'장보기',CS2:'장보기',PK6:'교통비',OL7:'교통비',SW8:'교통비',CT1:'관광',AT4:'관광',AD5:'숙박',FD6:'식당',CE7:'카페'});
const normal=v=>String(v??'').normalize('NFKC').trim().toLowerCase();
const rules=[
 ['휴게소',/휴게소|서비스에어리어|サービスエリア|道の駅|\brest area\b/iu],
 ['카페',/카페|커피|스타벅스|투썸|이디야|빽다방|블루보틀|베이커리|디저트|喫茶|カフェ|珈琲|スターバックス|\b(?:coffee|cafe|café|starbucks|bakery)\b/iu],
 ['숙박',/호텔|리조트|펜션|게스트하우스|모텔|숙소|료칸|민박|ホテル|旅館|民宿|\b(?:hotel|resort|hostel|ryokan|inn)\b/iu],
 ['식당',/식당|음식점|맛집|국밥|국수|라멘|라면|우동|초밥|스시|돈까스|돈카츠|횟집|고깃집|삼겹살|이자카야|레스토랑|치킨|피자|라멘|ラーメン|寿司|すし|食堂|居酒屋|焼肉|うどん|とんかつ|\b(?:restaurant|ramen|sushi|izakaya|pizzeria|diner)\b/iu],
 ['장보기',/대형마트|마트|슈퍼마켓|편의점|코스트코|이마트|롯데마트|하나로마트|홈플러스|セブンイレブン|ローソン|ファミリーマート|スーパー|コンビニ|\b(?:supermarket|grocery|costco|convenience store)\b/iu],
 ['쇼핑',/백화점|아울렛|쇼핑몰|면세점|기념품점|돈키호테|ドン[・･]?キホーテ|百貨店|免税店|\b(?:outlet|shopping mall|department store|duty free)\b/iu],
 ['교통비',/공항|주유소|충전소|주차장|렌터카|버스터미널|기차역|지하철역|서울역|부산역|오사카역|신오사카역|空港|駐車場|レンタカー|鉄道駅|\b(?:airport|railway station|train station|bus terminal|parking|car rental|gas station)\b/iu],
 ['관광',/박물관|미술관|전망대|수족관|동물원|테마파크|유원지|국립공원|해수욕장|관광명소|전시관|궁궐|문화재|경복궁|창덕궁|오사카성|博物館|美術館|展望台|水族館|動物園|大阪城|神社|\b(?:museum|aquarium|zoo|theme park|national park|palace|castle|observatory)\b/iu],
 ['통신,보험',/유심|이심|여행자보험|\be\s?sim\b|\bsim card\b|\btravel insurance\b/iu],
 ['출발/귀가',/^(?:집|자택|출발|귀가|귀국|출국|집으로 출발|집 도착|자택 출발|자택 도착)$/iu]
];
export function classifyPlace(name,metadata=null){
 const detail=normal(metadata?.category_name),code=String(metadata?.category_group_code??'').trim().toUpperCase();
 // A specific highway rest area is more useful than its broad restaurant grouping.
 let category=/휴게소|サービスエリア/.test(detail)?'휴게소':codes[code];
 if(!category&&detail){const segments=detail.split('>').map(s=>s.trim()).reverse();for(const segment of segments){const hits=rules.filter(([,re])=>re.test(segment));if(hits.length===1){category=hits[0][0];break;}}}
 if(category)return {category,budgetCategory:suggestedBudget[category],source:'kakao'};
 const value=normal(name);if(!value)return null;
 const hits=rules.filter(([,re])=>re.test(value));
 // Ambiguous names (e.g. hotel cafe) need provider evidence or manual selection.
 if(hits.length!==1)return null;
 category=hits[0][0];return {category,budgetCategory:suggestedBudget[category],source:'name'};
}
