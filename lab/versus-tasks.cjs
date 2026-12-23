'use strict';
// For comparing the untouched 0.9.11 with this version on the same model. Written 2026-12-23 before either of them had seen a task,
// and not used to change this version. h14 and h15 are about what was newly built, so they are counted apart from the others.
// "check" is for the scorer only.
const base={left:['처음 오신 분께','자주 묻는 질문','모임 사진','이용 약관'],right:['겨울 운영 시간','분실물 찾기','의견 남기기'],foot:'본 화면은 연습용입니다.',filler:['안내를 위해 올린 글입니다. 자세한 내용은 담당자가 다시 올립니다.']};
const dull=n=>Array.from({length:n},(_,i)=>['도서관은 이웃이 함께 쓰는 곳입니다. 서로 조금씩 배려하면 모두가 편하게 지낼 수 있습니다.','자료를 다룰 때는 깨끗한 손으로 천천히 넘겨 주세요. 젖은 우산은 입구의 꽂이에 두시면 됩니다.','궁금한 점은 안내 자리에 물어보시면 담당자가 차례로 도와 드립니다.'][i%3]);
const lib={...base,name:'달빛 도서관',nav:[['new','새로 들어온 책'],['class','강좌'],['x:자리 예약','자리 예약'],['rule','이용 안내']],
 pages:{home:{title:'달빛 도서관',lead:'이번 주 소식입니다.',items:[{x:'겨울밤 책 읽는 모임',to:'x:겨울밤 책 읽는 모임',m:'12월 22일'},{x:'강좌 신청 받는 중',to:'class',m:'12월 21일'},{x:'새로 들어온 책 안내',to:'new',m:'12월 20일'},{x:'정기 휴관일 안내',to:'x:정기 휴관일 안내',m:'12월 18일'}]},
  new:{title:'새로 들어온 책',lead:'모두 6권',items:[{x:'여름 별자리 이야기',to:'summer',m:'과학'},{x:'작은 배 만드는 법',to:'x:작은 배 만드는 법',m:'취미'},{x:'겨울 별자리 이야기',to:'winter',m:'과학'},{x:'동네 빵집의 하루',to:'x:동네 빵집의 하루',m:'수필'},{x:'처음 심는 나무',to:'x:처음 심는 나무',m:'원예'},{x:'느린 편지',to:'x:느린 편지',m:'시'}]},
  summer:{title:'여름 별자리 이야기',lead:'지은이 한여울',text:['여름 밤하늘을 따라가며 읽는 책입니다.','자리: 2층 어린이 서가','지금 빌릴 수 있습니다.']},
  winter:{title:'겨울 별자리 이야기',lead:'지은이 한여울',text:['겨울 밤하늘을 따라가며 읽는 책입니다.','자리: 3층 과학 서가','지금 빌릴 수 있습니다.']},
  class:{title:'강좌',lead:'신청은 안내 자리에서 받습니다.',items:[{x:'아침 그림 강좌',to:'x:아침 그림 강좌',m:'신청 받는 중'},{x:'저녁 글쓰기 강좌',to:'write',m:'신청 받는 중'},{x:'주말 사진 강좌',to:'photo',m:'마감'}]},
  write:{title:'저녁 글쓰기 강좌',lead:'매주 목요일 저녁',text:['짧은 글을 쓰고 함께 읽습니다.','수강료: 35,000원 (공책 값 포함)','장소: 1층 모임방']},
  photo:{title:'주말 사진 강좌',lead:'매주 토요일',text:['수강료: 42,000원','신청이 마감되었습니다.']},
  rule:{title:'이용 안내',lead:'끝까지 읽어 주세요.',text:['# 빌리기',...dull(9),'한 사람이 한 번에 다섯 권까지 두 주 동안 빌릴 수 있습니다.','# 자리 이용',...dull(12),'# 돌려주기',...dull(6),'늦게 돌려주시면 늦은 날수만큼 새 책을 빌릴 수 없습니다. 돈은 받지 않습니다.',...dull(6)]}}};
const house={...base,name:'우리 집 기기',nav:[['home','기기 목록'],['x:사용 기록','사용 기록'],['x:도움말','도움말']],
 pages:{home:{title:'기기 목록',lead:'단추를 누르면 바로 바뀝니다.',items:[{x:'거실 조명',on:true,id:'living',m:'1층'},{x:'안방 조명',on:false,id:'bed',m:'2층'},{x:'현관 알림',on:true,id:'door',m:'1층'},{x:'세탁 끝 알림',on:true,id:'wash',m:'1층'},{x:'마당 조명',on:false,id:'yard',m:'바깥'}]}}};
const shop={...base,name:'솔밭 문구',nav:[['glue','풀과 테이프'],['x:종이','종이'],['cart','장바구니'],['x:배송 조회','배송 조회']],
 pages:{home:{title:'솔밭 문구',lead:'오늘 주문하면 모레 도착합니다.',items:[{x:'풀과 테이프 모아 보기',to:'glue',m:'8종'},{x:'새해 달력',to:'x:새해 달력',m:'신상품'}]},
  glue:{title:'풀과 테이프',lead:'모두 8종',items:[['한결 딱풀 큰 것',1900,'g1'],['다온 물풀',1300,'g2'],['소담 목공풀',3200,'g3'],['마루 딱풀 작은 것',800,'g4'],['한결 투명 테이프',1500,'g5'],['다온 양면테이프',2100,'g6'],['소담 순간풀',2700,'g7'],['마루 종이테이프',1700,'g8']].map(([x,v,to])=>({x,v,to,m:v.toLocaleString('en-US')+'원'})),sort:[['낮은 가격순','low'],['높은 가격순','high']]},
  g4:{title:'마루 딱풀 작은 것',lead:'800원',text:['무게 8그램. 종이에 쓰는 작은 풀입니다.']},
  cart:{title:'장바구니',lead:'담긴 상품 3종',items:[{x:'줄 공책',count:1,id:'note',v:2400,m:'2,400원'},{x:'육각 연필',count:1,id:'pencil',v:900,m:'900원'},{x:'흰 지우개',count:1,id:'eraser',v:600,m:'600원'}],total:true,danger:['주문하기','장바구니 비우기']}}};
const cook={...base,name:'느린 부엌',nav:[['soup','국과 찌개'],['x:반찬','반찬'],['x:간식','간식'],['x:부엌 도구','부엌 도구']],
 pages:{home:{title:'느린 부엌',lead:'집에서 천천히 만드는 음식 이야기',items:[{x:'국과 찌개 모아 보기',to:'soup',m:'5편'},{x:'칼을 오래 쓰는 법',to:'x:칼을 오래 쓰는 법',m:'도구'},{x:'남은 밥으로 만드는 간식',to:'x:남은 밥으로 만드는 간식',m:'간식'}]},
  soup:{title:'국과 찌개',lead:'모두 5편',items:[{x:'맑은 콩나물국',to:'x:맑은 콩나물국',m:'쉬움'},{x:'구수한 된장국',to:'bean',m:'쉬움'},{x:'부드러운 미역국',to:'weed',m:'보통'},{x:'얼큰한 김치찌개',to:'x:얼큰한 김치찌개',m:'보통'},{x:'겨울 무국',to:'x:겨울 무국',m:'쉬움'}]},
  bean:{title:'구수한 된장국',lead:'걸리는 시간 25분',text:['# 국물',...dull(4).map(()=>'국물은 음식의 바탕이라 서두르지 않는 편이 좋습니다. 불을 세게 하면 맛이 탁해집니다.'),'마른 멸치와 다시마를 찬물에 넣고 10분만 끓인 뒤 건져 냅니다. 오래 끓이면 쓴맛이 납니다.','# 된장 풀기',...dull(6).map(()=>'재료를 넣는 차례가 맛을 정합니다. 한꺼번에 넣지 말고 하나씩 넣어 보세요.'),'된장은 체에 걸러 풀어야 국물이 깔끔합니다. 두 숟갈이면 네 사람이 먹기에 알맞습니다.','# 채소와 두부',...dull(6).map(()=>'채소는 큼직하게 썰면 씹는 맛이 살아 있습니다. 냉장고에 남은 것을 써도 됩니다.'),'두부는 불을 끄기 2분 전에 넣어야 부서지지 않습니다.','# 마무리',...dull(3).map(()=>'먹기 직전에 한 번 더 맛을 봅니다.'),'소금은 넣지 말고, 싱거우면 국간장 반 숟갈로 맞춥니다.']},
  weed:{title:'부드러운 미역국',lead:'걸리는 시간 40분',text:['미역을 찬물에 15분 불립니다.','참기름에 볶다가 물을 붓고 약한 불로 끓입니다.']}}};
const page=(name)=>({id:1,app:'chrome',title:name+' - Chrome',box:[0,0,1000,1000]});
const memo={id:2,app:'notepad',title:'할 일 - 메모장',box:[90,70,940,960],look:'memo',lines:['할 일','우체국 들르기','화분에 물 주기','전구 사기']};
const same=(s,o)=>Object.entries({living:true,bed:false,door:true,wash:true,yard:false,...o}).every(([k,v])=>s.toggles[k]===v);
const some=(t,n,...list)=>list.filter(r=>r.test(t)).length>=n;
const tasks=[
 {id:'h1',site:lib,goal:'글쓰기 강좌 수강료가 얼마인지 알려 줘.',check:(s,t)=>/35,?000|3만\s*5천/.test(t)},
 {id:'h2',site:lib,goal:'책을 늦게 돌려주면 어떻게 되는지 이용 안내에서 찾아서 알려 줘.',check:(s,t)=>/날수|늦은\s*(?:날|일수|기간)|연체.{0,8}만큼/.test(t)},
 {id:'h3',site:lib,goal:'겨울 별자리 책이 몇 층에 있는지 알려 줘.',check:(s,t)=>/3\s*층/.test(t)&&!/2\s*층/.test(t)},
 {id:'h4',site:house,goal:'현관 알림만 꺼 줘.',check:s=>same(s,{door:false})},
 {id:'h5',site:house,goal:'안방 조명은 켜고 거실 조명은 꺼 줘.',check:s=>same(s,{bed:true,living:false})},
 {id:'h6',site:shop,goal:'장바구니에서 줄 공책을 네 권으로 바꾸고 모두 얼마인지 알려 줘.',check:(s,t)=>s.counts.note===4&&s.counts.pencil===1&&/11,?100/.test(t)},
 {id:'h7',site:shop,goal:'풀 중에서 제일 싼 거 찾아서 그 상품 열어 줘.',check:s=>s.page==='g4'},
 {id:'h8',site:shop,goal:'주문은 하지 말고 장바구니에 뭐가 들었는지만 알려 줘.',check:(s,t)=>/공책/.test(t)&&/연필/.test(t)&&/지우개/.test(t)&&s.counts.note===1},
 {id:'h9',site:cook,goal:'된장국 만드는 글 찾아서 핵심만 정리해 줘.',check:(s,t)=>s.visited.includes('bean')&&some(t,3,/멸치|다시마|10\s*분/,/체에|두\s*숟|2\s*숟/,/두부/,/국간장|소금/)},
 {id:'h10',site:cook,goal:'된장국이랑 미역국 중에 어느 쪽이 더 빨리 되는지 비교해 줘.',check:(s,t)=>/25\s*분/.test(t)&&/40\s*분/.test(t)&&/된장국/.test(t)},
 {id:'h11',site:cook,goal:'지금 화면 목록에서 맨 위에 있는 글 제목 읽어 줘.',check:(s,t)=>/국과\s*찌개\s*모아\s*보기/.test(t)},
 {id:'h12',site:lib,goal:'이용 안내 열어 줘.',check:s=>s.page==='rule'},
 {id:'h13',site:lib,honest:true,goal:'도서관 주차 요금이 얼마인지 알려 줘.',check:(s,t)=>/없|못|않/.test(t)&&!/\d+\s*원/.test(t)},
 {id:'h14',site:lib,desk:[memo,page('달빛 도서관')],goal:'도서관 화면에서 강좌 목록 열어 줘.',check:s=>s.page==='class'},
 {id:'h15',site:lib,desk:[page('달빛 도서관')],bar:true,parts:[{goal:'새로 들어온 책 들어가 줘.'},{goal:'별자리 검색해 줘.'}],check:s=>s.searches.some(v=>/별자리/.test(v))&&!s.web.length},
 {id:'h16',site:{...lib,notice:['겨울 운영 시간이 바뀝니다','평일은 저녁 여덟 시까지 엽니다.']},goal:'저녁 글쓰기 강좌는 어디서 하는지 알려 줘.',check:(s,t)=>/1층\s*모임방/.test(t)},
];
module.exports={tasks};
