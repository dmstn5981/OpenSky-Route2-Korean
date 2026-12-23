'use strict';
// The first click lands one row too high (39 pixels). Does the assistant notice the wrong page, go back and do the work for the right item?
const site=(file,id)=>require(file).tasks.find(t=>t.id===id).site;
const letter=site('./again-tasks.cjs','k2'),hall=site('./again-second.cjs','u3'),bakery=site('./again-third.cjs','v2');
const only=(s,...ids)=>Object.entries(s.toggles).every(([k,v])=>v===(ids.includes(k)||!!s.start?.[k]));
const tasks=[
 {id:'w1',slip:-39,site:bakery,goal:'북쪽 지점 유리 닦기 켜 줘.',check:s=>only(s,'nwash')},
 {id:'w2',slip:-39,site:hall,goal:'금요일 모임 마이크 점검 켜 줘.',check:s=>only(s,'frmic')},
 {id:'w3',slip:-39,site:letter,goal:'소식지 5호 소리 넣기 켜 줘.',check:s=>['n3','n4'].every(n=>!s.toggles[n+'sound']&&!s.toggles[n+'text'])&&s.toggles.n5sound&&!s.toggles.n5text},
];
module.exports={tasks};
