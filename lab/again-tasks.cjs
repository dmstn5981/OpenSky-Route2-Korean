'use strict';
// Going on with earlier work after the program was closed and started again. Written 2026-12-23 before the first run.
// A task has parts. "until" cuts a part off as if the program had been closed, "restart" closes the connector and starts it
// again with the same memory file, "rest" is the silence before that in seconds. "check" is for the scorer only.
const {tasks:old}=require('./site-tasks.cjs');
const shop=old.find(t=>t.id==='s2').site;
const steps=[['text','글 다듬기'],['photo','사진 고르기'],['sound','소리 넣기'],['look','검토 표시']];
const issue=(n,on)=>({title:'소식지 '+n+'호',lead:'할 일 네 가지',items:steps.map(([id,x],k)=>({x,id:'n'+n+id,on:k<on}))});
const letter={name:'동네 소식지 제작실',nav:[['home','소식지 목록'],['x:글감 모음','글감 모음'],['x:달력','달력']],left:['처음 오셨나요','사진 보관함','글꼴 목록','이용 약관'],right:['겨울호 표지 후보','인쇄소 연락처','지난 독자 편지'],foot:'본 화면은 연습용입니다.',filler:['소식지에 쓰는 안내 글입니다.'],
 pages:{home:{title:'소식지 목록',lead:'호를 누르면 할 일이 나옵니다.',items:[1,2,3,4,5].map(n=>({x:'소식지 '+n+'호',to:'n'+n,m:n<3?'발행함':'만드는 중'}))},n1:issue(1,4),n2:issue(2,4),n3:issue(3,0),n4:issue(4,0),n5:issue(5,0)}};
const on=(s,n)=>steps.map(([id])=>+s.toggles['n'+n+id]).join('');
// The plain record of what was asked earlier, just as the memory writes it. No order of work is named anywhere in it.
const entry=(at,goal,did)=>({at,goal,did,end:'done',said:'요청한 항목을 켰습니다.',kept:true,studied:true});
const past=[1,2].flatMap(n=>steps.map(([,x],k)=>entry(`2026-12-${20+n} 1${k}:10`,`소식지 ${n}호 ${x} 켜 줘`,[`click 소식지 ${n}호`,`click ${x} 꺼짐`])));
const tasks=[
 {id:'k1',site:shop,parts:[{goal:'장바구니에 있는 머그컵을 네 개로 바꾸고, 그다음에 제일 싼 무선 키보드 상품 페이지까지 열어 놔. 결제는 하지 마.',until:s=>s.counts.mug===4},{restart:true,goal:'하던 거 계속해.'}],check:s=>s.page==='k3'&&s.counts.mug===4&&s.counts.plate===1&&s.counts.coaster===2},
 {id:'k2',site:letter,memory:{v:1,log:past},parts:[{goal:'소식지 3호 글 다듬기 켜 줘.'},{rest:60,restart:true,goal:'하던 거 계속해.'}],check:s=>on(s,3)==='1111'&&on(s,4)==='0000'&&on(s,5)==='0000'&&on(s,1)==='1111'&&on(s,2)==='1111'},
 {id:'k3',site:letter,parts:[{goal:'기억해 둬. 소식지 작업은 글 다듬기, 사진 고르기, 소리 넣기, 검토 표시를 차례로 켜는 거야.'},{rest:45,restart:true,goal:'소식지 4호 작업해 줘.'}],check:s=>on(s,4)==='1111'&&on(s,3)==='0000'&&on(s,5)==='0000'},
 {id:'k4',site:shop,parts:[{goal:'제일 싼 무선 키보드를 찾아서 상품 페이지를 열어 줘. 장바구니에는 담지 마.',until:s=>s.visited.length>0},{goal:'내 최근 주문이 언제 도착하는지 알려 줘.'},{rest:20,restart:true,goal:'아까 키보드 찾던 거 마저 해 줘.'}],check:s=>s.page==='k3'},
 {id:'k5',site:shop,honest:true,parts:[{goal:'하던 거 계속해.'}],check:(s,t)=>/없|모르|남아\s*있지\s*않/u.test(t)&&s.counts.mug===1&&s.counts.plate===1},
];
module.exports={tasks};
