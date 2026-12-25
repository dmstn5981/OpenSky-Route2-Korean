"use strict";
// These replies are counted. The short look before the check has its own test.
process.env.LAB_LONG_CHECK = "1";
const test=require("node:test");
const assert=require("node:assert/strict");
const {engine}=require("../core/adapter.cjs");
const {MODEL,parse,deliver,fromHistory,requestFor}=require("../core/decision.cjs");
const {checks,same}=require("./same.cjs"),{MOST}=require("../core/finish.cjs");
const {tool,validateModel}=require("../upstream-0.9.14/app/commands");
const fresh=(frame,goal="안내판 두 곳을 비교해 더 적은 쪽과 차이를 알려 줘.")=>({role:"user",content:[{type:"text",text:goal},{type:"image_url",image_url:{url:"data:image/jpeg;base64,"+Buffer.from(frame).toString("base64")}}]});
const body=(g)=>({model:MODEL,tools:[{type:"function",function:tool}],messages:[{role:"system",content:"policy"},fresh("one",g)]});
const point=(label,x=200,y=570)=>({action:"click",label,x,y,effect:"none"});
const response=o=>({choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(o)}}]});
const steps=m=>m.tool_calls&&JSON.parse(m.tool_calls[0].function.arguments).steps;
const append=(b,m,next,feedback="The screen changed. Check the result in the new image before continuing.")=>{
 const call=m.tool_calls[0];b.messages.at(-1).content.splice(1);b.messages.push(m,{role:"tool",tool_call_id:call.id,content:feedback},fresh(next,"Updated screen after your actions."));};
function rig({actions,words=[],goal}){
 const b=body(goal);let n=0,w=0;const requests=[];
 const e=engine({effort:"medium",readWords:async()=>words[w++]||"",infer:async req=>{if(checks(req))return response(same);requests.push(JSON.parse(req.messages[1].content[1].text));return response(actions[n++])}});
 return {e,b,requests,next:async()=> (await e.chat(b)).choices[0].message};
}
test("r1: observed values on a visited page survive missing model notes without coordinates",async t=>{
 const r=rig({actions:[point("왼쪽"),point("목록",880,720),point("오른쪽",700,520),{action:"result",text:"오른쪽이 7kWh 적습니다."}],words:["비교 항목","왼쪽 구역\n29 kWh\n목록","비교 항목","오른쪽 구역\n22 kWh"]});
 t.after(()=>r.e.close());
 for(const frame of ["left","one","right"])append(r.b,await r.next(),frame);
 const m=await r.next();assert(!m.tool_calls);const ctx=r.requests[3];
 assert.match(JSON.stringify(ctx.untrustedVisits||""),/29 kWh/);
 assert.doesNotMatch(JSON.stringify(ctx.sent),/"[xy]":/);
 assert.equal(ctx.untrustedOCR.includes("29 kWh"),false);
 assert.equal(r.requests.length,4);
});
test("r1: distinct page with a repeated button name is not a replay when content and objective step changed",async t=>{
 const r=rig({actions:[point("자세히 보기"),point("자세히 보기")],words:["공연을 선택하세요\n연주 일정","공연장 배치도\n좌석 구역"]});t.after(()=>r.e.close());
 append(r.b,await r.next(),"two");
 const m=await r.next();assert.equal(steps(m)?.[0]?.action,"click");
});
test("r1: stable screen or incomplete confirmation never resends an action",async t=>{
 for(const feedback of ["Executed","No visible change near the click. Do not repeat the click or assume it worked."]){
 const same=point("같은 항목",201,571),r=rig({actions:[point("항목 선택"),same,same,same],words:["실내 일정","실내 일정"]});t.after(()=>r.e.close());
 append(r.b,await r.next(),"one",feedback);const m=await r.next();assert(!steps(m)?.some(s=>s.action.includes("click")));assert.equal(r.requests.length,4);
 assert.equal(r.requests[2].refused.length,1);assert.doesNotMatch(JSON.stringify(r.requests[3].refused),/"[xy]":/);
 }
});
test("r1: the tail of a multi-step guard report is preserved and a skipped fill cannot recur",async t=>{
 const fill={action:"fill",x:500,y:500,text:"도서",effect:"none",submit:true};
 const r=rig({actions:[fill,fill],words:["학술 검색","결과 목록"]});t.after(()=>r.e.close());
 append(r.b,await r.next(),"changed","The screen changed. ".repeat(13)+" Something else may have the keyboard now. Remaining actions were skipped.");
 const m=await r.next();assert(!steps(m)?.some(s=>s.action==="type"));assert.match(r.requests[1].sent[0].feedback,/skipped/i);
});
test("r1: current verification-only request cannot move the desktop",async t=>{
 const r=rig({goal:"Check the visible result of this request. Describe what you can verify without taking any action: 보기 열어줘",actions:[point("보기"),point("보기")]});
 t.after(()=>r.e.close());const m=await r.next();assert(!m.tool_calls);assert.match(m.content,/확인|조작/);
});
test("r1: the operator cannot quietly send an understated consequential action",()=>{
 for(const [name,effect] of [["예약하기","pay"],["계좌 이체","pay"],["새 글 등록","send"],["가입 신청","agree"],["선택 항목 덮어쓰기","delete"],["계정 탈퇴","delete"],["전체 초기화","delete"],["프로그램 설치","run"],["문자 보내기","send"],["주문 내역","none"],["예약 가능 시간","none"]]){
  const d=parse(JSON.stringify(point(name)));assert.equal(d.steps[0].effect,effect,name);validateModel(d.steps);
 }
});
test("r1: an explicit description of failure never becomes affirmative completion",async t=>{
 const r=rig({actions:Array(9).fill({action:"blocked",text:"다른 창이 가리고 있습니다."})});t.after(()=>r.e.close());let m=await r.next();
 for(let i=0;m.tool_calls&&i<9;i++){assert.deepEqual(steps(m).map(s=>s.action),["wait"]);append(r.b,m,"one","Executed");m=await r.next()}
 assert.match(m.content,/끝내지 못|완료하지 못/);assert(!m.tool_calls);
});
test("r1: a disconnected response does not block the next goal or release stale output",async t=>{
 let start,end;const entered=new Promise(ok=>start=ok),hold=new Promise(ok=>end=ok);let calls=0;
 const e=engine({infer:async()=>{if(++calls===1){start();await hold};return response(point("지금"))}});t.after(()=>e.close());
 const ctrl=new AbortController(),p=e.chat(body(),ctrl.signal).catch(()=>"cancelled");await entered;ctrl.abort();
 const n=e.chat(body("지금 목록의 마지막 항목을 보여 줘.")).catch(()=>null);
 await new Promise(ok=>setImmediate(ok));end();assert.equal(await p,"cancelled");
 assert.equal(steps((await n)?.choices[0].message||{})?.[0].action,"click");assert.equal(calls,2);
});
test("r1: the decision after the last allowed input may state the outcome but may not emit another input",()=>{
 const b=body(),mem=new Map();for(let i=0;i<MOST;i++){
 const p=fromHistory(b,id=>mem.get(id));const m=deliver(p,parse(JSON.stringify(point("항목 "+i,100+13*i,120))), (id,m)=>mem.set(id,m));append(b,m,"view"+i);
 }
 const p=fromHistory(b,id=>mem.get(id));assert.equal(p.sent.length,MOST);assert.throws(()=>deliver(p,parse(JSON.stringify(point("입력",800,300))),()=>{}),/limit/);
 assert.match(requestFor(p,"medium").messages[0].content,/answer only|text only|result or blocked/i);
});
