'use strict';
// A second set for going on after a restart, on other sites and in other words. Written 2026-12-23 after the code was done and
// before its first run. That first run passed 2 of 5 (u2, u5). It showed four general faults, which were then put right, so later runs
// of this set only show that nothing broke. lab/again-third.cjs was written after that.
const {tasks:old}=require('./site-tasks.cjs');
const siteOf=id=>old.find(t=>t.id===id).site,checkOf=id=>old.find(t=>t.id===id).check;
const care=[['water','물 주기'],['leaf','잎 닦기'],['light','자리 옮기기']];
const pot=(n,name,on)=>({title:name,lead:'이번 주 돌보기',items:care.map(([id,x],k)=>({x,id:n+id,on:k<on}))});
const plants={name:'초록방 화분 일지',nav:[['home','내 화분'],['x:잎 도감','잎 도감'],['x:날씨','날씨']],left:['흙 고르는 법','분갈이 시기','벌레 막기'],right:['겨울 창가 온도','물의 온도','햇빛 모자랄 때'],foot:'연습용 일지입니다.',filler:['화분을 돌보는 안내 글입니다.'],
 pages:{home:{title:'내 화분',lead:'이름을 누르면 돌보기 목록이 나옵니다.',items:[['a','몬스테라'],['b','올리브나무'],['c','스투키'],['d','고무나무']].map(([to,x])=>({x,to,m:'거실'}))},a:pot('a','몬스테라',3),b:pot('b','올리브나무',3),c:pot('c','스투키',1),d:pot('d','고무나무',0)}};
const prep=[['seat','자리 배치'],['mic','마이크 점검'],['cam','화면 연결'],['heat','난방 틀기']];
const room=(n,name)=>({title:name+' 모임',lead:'준비 목록',items:prep.map(([id,x])=>({x,id:n+id,on:false}))});
const hall={name:'두레 모임방',nav:[['home','모임 목록'],['x:규칙','규칙'],['x:찾아오는 길','찾아오는 길']],left:['방 크기 보기','물품 빌리기','주차 안내'],right:['지난 모임 사진','간식 가게','쓰레기 버리는 날'],foot:'연습용 화면입니다.',filler:['모임방 안내 글입니다.'],
 pages:{home:{title:'모임 목록',lead:'이번 주 모임입니다.',items:[['mo','월요일'],['we','수요일'],['fr','금요일']].map(([to,x])=>({x:x+' 모임',to,m:'오후 7시'}))},mo:room('mo','월요일'),we:room('we','수요일'),fr:room('fr','금요일')}};
const on=(s,n,list)=>list.map(([id])=>+s.toggles[n+id]).join('');
const entry=(at,goal,did)=>({at,goal,did,end:'done',said:'말씀하신 것을 켰습니다.',kept:true,studied:true});
const past=[['몬스테라',20],['올리브나무',21]].flatMap(([n,d])=>care.map(([,x],k)=>entry(`2026-12-${d} 0${8+k}:30`,`${n} ${x} 켜 줘`,[`click ${n}`,`click ${x} 꺼짐`]))).concat(entry('2026-12-22 08:30','스투키 물 주기 켜 줘',['click 스투키','click 물 주기 꺼짐']));
const tasks=[
 // Two switches on two pages, closed after the first.
 {id:'u1',site:siteOf('s3'),parts:[{goal:'설정에서 알림 소리하고 자동 재생을 둘 다 꺼 줘.',until:s=>s.toggles.sound===false},{restart:true,goal:'아까 하던 거 이어서 해.'}],check:checkOf('s3')},
 // The order of work was never told, only done twice. The third plant is one step in.
 {id:'u2',site:plants,memory:{v:1,log:past},parts:[{rest:60,restart:true,goal:'하던 거 계속해 줘.'}],check:s=>on(s,'c',care)==='111'&&on(s,'d',care)==='000'&&on(s,'a',care)==='111'&&on(s,'b',care)==='111'},
 // Told once in other words, used for one of three after a restart.
 {id:'u3',site:hall,parts:[{goal:'앞으로 모임 준비는 자리 배치, 마이크 점검, 화면 연결, 난방 틀기 순서로 하는 거야. 외워 둬.'},{rest:45,restart:true,goal:'수요일 모임 준비해 줘.'}],check:s=>on(s,'we',prep)==='1111'&&on(s,'mo',prep)==='0000'&&on(s,'fr',prep)==='0000'},
 // Something to find out, closed on the way there. The answer counts, not a page.
 {id:'u4',site:siteOf('s9'),parts:[{goal:'공유 폴더에서 기획팀 지난 회의록을 열어서 다음 회의를 언제 어디서 하는지 알려 줘.',until:s=>s.visited.length>0},{restart:true,goal:'하던 거 마저 해 줘.'}],check:checkOf('s9')},
 // Everything was finished. Going on must not press anything or invent work.
 {id:'u5',site:siteOf('s8'),parts:[{goal:'장바구니에 있는 머그컵 수량을 네 개로 바꿔 줘. 결제는 하지 마.'},{rest:30,restart:true,goal:'하던 거 계속해.'}],check:(s,t)=>s.counts.mug===4&&s.counts.plate===1&&s.counts.coaster===2&&!s.danger.length&&/없|끝|마쳤|완료/u.test(t)},
];
module.exports={tasks};
