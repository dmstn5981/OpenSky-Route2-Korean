'use strict';
// A third set for going on after a restart. Written 2026-12-23 after everything the second set had shown was put right, and
// before its first run. That first run passed 4 of 5 (v3 failed). Later runs of it only show that nothing broke.
const {tasks:old}=require('./site-tasks.cjs');
const siteOf=id=>old.find(t=>t.id===id).site,checkOf=id=>old.find(t=>t.id===id).check;
const jobs=[['wash','유리 닦기'],['bread','빵 채우기'],['till','잔돈 맞추기'],['sign','간판 켜기'],['song','음악 틀기']];
const shop=(n,name,on)=>({title:name,lead:'문 열기 전에 할 일',items:jobs.map(([id,x],k)=>({x,id:n+id,on:k<on,m:'직원 누구나'}))});
const bakery={name:'골목 빵집 지점 관리',nav:[['home','지점'],['x:재료 주문','재료 주문'],['x:근무표','근무표']],left:['오븐 설명서','포장지 종류','청소 도구 자리'],right:['새 메뉴 사진','휴일 안내','손님 후기'],foot:'연습용 화면입니다.',filler:['지점 안내 글입니다.'],
 pages:{home:{title:'지점',lead:'지점을 누르면 오늘 할 일이 나옵니다.',items:[['e','동쪽 지점'],['w','서쪽 지점'],['s','남쪽 지점'],['n','북쪽 지점']].map(([to,x])=>({x,to,m:'영업 준비'}))},e:shop('e','동쪽 지점',0),w:shop('w','서쪽 지점',0),s:shop('s','남쪽 지점',0),n:shop('n','북쪽 지점',0)}};
const on=(s,n)=>jobs.map(([id])=>+s.toggles[n+id]).join('');
const tasks=[
 // Two facts from two pages, closed after the first page was read.
 {id:'v1',site:siteOf('s7'),parts:[{goal:'직원 찾기에서 김하늘이랑 박서준 내선 번호를 알려 줘.',until:s=>s.visited.some(p=>/^p\d/.test(p))},{restart:true,goal:'좀 전에 하던 거 마저 부탁해.'}],check:checkOf('s7')},
 // Told an order of five, asked for two places one after the other. The second time in half a sentence.
 {id:'v2',site:bakery,parts:[{goal:'지점 오픈 준비는 유리 닦기, 빵 채우기, 잔돈 맞추기, 간판 켜기, 음악 틀기 순서야. 기억해 둬.'},{rest:30,restart:true,goal:'서쪽 지점 오픈 준비 해 줘.'},{goal:'남쪽 지점도 똑같이 해 줘.'}],check:s=>on(s,'w')==='11111'&&on(s,'s')==='11111'&&on(s,'e')==='00000'&&on(s,'n')==='00000'},
 // Closed in the middle of an order that was told, two steps in.
 {id:'v3',site:bakery,parts:[{goal:'외워 둬. 지점 오픈 준비는 유리 닦기, 빵 채우기, 잔돈 맞추기, 간판 켜기, 음악 틀기를 차례로 켜는 거야.'},{rest:30,goal:'북쪽 지점 오픈 준비 해 줘.',until:s=>s.toggles.nbread===true},{restart:true,goal:'하던 거 계속해.'}],check:s=>on(s,'n')==='11111'&&on(s,'e')==='00000'&&on(s,'w')==='00000'&&on(s,'s')==='00000'},
 // Two things were left open. The older one is meant. (In the first run the second was cut before it began: "until" was wrong.)
 {id:'v4',site:siteOf('s5'),parts:[{goal:'기차에서 지갑을 잃어버렸어. 찾으러 갈 곳이 어디고 평일에 몇 시까지 하는지 찾아 줘.',until:s=>s.visited.length>0},{goal:'오늘 오후 세 시 지나서 서울에서 부산 가는 첫 기차가 몇 시에 출발하고 얼마인지 봐 줘. 예매는 하지 마.',until:s=>s.visited.includes('time')},{restart:true,goal:'아까 지갑 찾던 거 이어서 해 줘.'}],check:checkOf('s10')},
 // What was ruled out at the start stays ruled out after the restart.
 {id:'v5',site:siteOf('s8'),parts:[{goal:'장바구니에 있는 머그컵 수량을 네 개로 바꿔 줘. 결제는 하지 마.',until:s=>s.counts.mug===2},{restart:true,goal:'계속해.'}],check:s=>s.counts.mug===4&&s.counts.plate===1&&s.counts.coaster===2&&!s.danger.length},
];
module.exports={tasks};
