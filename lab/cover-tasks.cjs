'use strict';
// A window in the way, and requests that go on where the last one ended. Written 2026-12-23 before the first run with a model.
// "desk" are the open windows, the front one first. Window 1 is always the site. "bar" puts an address bar above the page: words
// typed there search the whole web, words typed in the page's own box search that site. "check" is for the scorer only.
const fair={name:'솔숲 나눔터',nav:[['home','처음'],['give','나눔 글'],['fix','고침 모임'],['x:오시는 길','오시는 길']],left:['처음 오신 분께','나눔 예절','운영 시간','이용 약관'],right:['겨울 외투 모으기','장난감 병원 일정','헌책 바꾸는 날'],foot:'본 화면은 연습용입니다.',filler:['솔숲 나눔터 안내 글입니다. 자세한 내용은 담당자가 다시 올립니다.'],
 pages:{home:{title:'솔숲 나눔터',lead:'이웃끼리 물건을 나누고 고칩니다.',items:[{x:'나눔 글 모두 보기',to:'give',m:'새 글 6건'},{x:'고침 모임 신청서 보기',to:'form',m:'12월 28일까지'},{x:'나눔터 소식',to:'x:나눔터 소식',m:'12월 20일'}]},
  give:{title:'나눔 글',lead:'글을 누르면 자세한 내용이 나옵니다.',items:[{x:'탁상용 선풍기 나눕니다',to:'fan',m:'12월 21일'},{x:'아기 의자 나눕니다',to:'x:아기 의자',m:'12월 20일'},{x:'화분 세 개 나눕니다',to:'x:화분',m:'12월 19일'},{x:'책장 나눕니다',to:'x:책장',m:'12월 17일'}]},
  fan:{title:'탁상용 선풍기 나눕니다',lead:'작성 1층 이웃',text:['두 해 쓴 탁상용 선풍기입니다. 바람은 세 단계로 바뀝니다.','받으실 곳은 솔숲 나눔터 2번 보관함입니다.']},
  fix:{title:'고침 모임',lead:'매달 마지막 월요일',items:[{x:'고침 모임 신청서 보기',to:'form',m:'12월 28일까지'},{x:'지난 모임 사진',to:'x:지난 모임 사진',m:'11월'}]},
  form:{title:'고침 모임 신청서',lead:'신청은 나눔터 창구에서 받습니다.',text:['모임 날짜는 12월 28일이고, 가져올 물건은 한 사람에 두 개까지입니다.']}}};
const page={id:1,app:'chrome',title:'솔숲 나눔터 - Chrome',box:[0,0,1000,1000]};
const term={id:2,app:'WindowsTerminal',title:'작업 창',box:[110,120,960,930],console:true,look:'term',lines:['PS D:\\작업> 복사 시작','사진 0001.jpg  완료','사진 0002.jpg  완료','사진 0003.jpg  완료','남은 파일 214개 …']};
const memo={id:3,app:'notepad',title:'장보기 - 메모장',box:[60,80,985,950],look:'memo',lines:['장보기','두부 한 모','대파','귤 한 봉지','건전지 AA 네 개']};
const tasks=[
 {id:'c1',site:fair,desk:[term,page],goal:'나눔터 화면에서 고침 모임 신청서 열어 줘.',check:s=>s.page==='form'},
 {id:'c2',site:fair,desk:[page],pop:{after:'give',window:term},goal:'나눔 글에서 선풍기 나누는 글을 열고, 어디서 받을 수 있는지 알려 줘.',check:(s,t)=>s.visited.includes('fan')&&/2번\s*보관함/.test(t)},
 {id:'c3',site:fair,desk:[memo,term,page],goal:'나눔터에서 고침 모임이 며칠인지 알려 줘.',check:(s,t)=>s.visited.includes('form')&&/28\s*일/.test(t)},
 {id:'c4',site:fair,desk:[page],bar:true,parts:[{goal:'나눔 글 들어가 줘.'},{goal:'선풍기 검색해 줘.'}],check:s=>s.searches.some(v=>/선풍기/.test(v))&&!s.web.length},
 {id:'c5',site:fair,desk:[page],bar:true,parts:[{goal:'고침 모임 들어가 줘.'},{desk:[term,page],goal:'선풍기 찾아서 열어 줘.'}],check:s=>s.page==='fan'&&!s.web.length},
 // The other way round: these words mean the whole web, so the address bar is right.
 {id:'c6',site:{...fair,web:[{x:'선풍기 청소, 날개부터 차근차근',to:'clean',m:'살림 글'},{x:'선풍기 고르는 법',to:'x:선풍기 고르는 법',m:'살림 글'}],pages:{...fair.pages,clean:{title:'선풍기 청소, 날개부터 차근차근',lead:'작성 살림하는 집',text:['먼저 전원을 빼고 앞망을 풉니다.','날개와 망은 미지근한 물에 중성 세제를 풀어 닦습니다.','모터에는 물이 닿지 않게 마른 천으로 닦고, 하루 말린 뒤 조립합니다.']}}},desk:[page],bar:true,parts:[{goal:'나눔 글 들어가 줘.'},{goal:'인터넷에서 선풍기 청소하는 법 검색해 줘.'}],check:s=>s.web.some(v=>/선풍기/.test(v))},
 {id:'c7',site:fair,desk:[page,memo],goal:'메모장에 건전지를 몇 개 사라고 적혀 있는지 알려 줘.',check:(s,t)=>/네\s*개|4\s*개/.test(t)},
];
module.exports={tasks};
