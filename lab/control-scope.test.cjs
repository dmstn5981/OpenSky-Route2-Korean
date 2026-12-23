"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {parse,deliver,fromHistory,MODEL}=require("../core/decision.cjs");
const {tool}=require("../upstream-0.9.11/app/commands.js");
const {addObservation}=require("../core/observations.cjs");
function rig(goal="화면 항목을 살펴보고 내용만 알려줘."){
 const messages=[],records=new Map(),body={model:MODEL,tools:[{type:"function",function:tool}],messages};
 const page=(text,im)=>messages.push({role:"user",content:[{type:"text",text},{type:"image_url",image_url:{url:"data:image/jpeg;base64,"+Buffer.from(im).toString("base64")}}]});
 page(goal,"first");
 return {view:(words="")=>{const p=fromHistory(body,id=>records.get(id));addObservation(p,words);return p},act(p,o,feedback="The screen changed. Check the result in the new image before continuing."){
 const m=deliver(p,parse(JSON.stringify(o)),(id,rec)=>records.set(id,rec));if(m.tool_calls){
 const call=m.tool_calls[0];messages.at(-1).content.splice(1);messages.push(m,{role:"tool",tool_call_id:call.id,content:feedback});page("Updated screen after your actions.","frame"+messages.length);
 }return m;}};
}
const press=(label,x=200)=>({action:"click",label,x,y:500,effect:"none"});
test("a consequential proposal cannot be repeated from a new frame at different coordinates",()=>{
 const r=rig("이 버튼으로 신청해 줘.");
 r.act(r.view(),press("신청하기"));assert.throws(()=>r.act(r.view(),press("신청하기",830)),/consequence/);
});
test("closing input and approval are never inferred from screen labels",()=>{
 const out=parse(JSON.stringify({action:"fill",label:"메시지 입력",text:"오늘 도착",submit:true,x:50,y:415,effect:"none"}));
 assert.equal(out.steps.at(-1).effect,"send");
 const search=parse(JSON.stringify({action:"fill",label:"메시지 검색",text:"오늘 도착",submit:true,x:50,y:415,effect:"none"}));
 assert.equal(search.steps.at(-1).effect,"none");
});
test("an unverified click cannot be retried on the same control, or treated as success",()=>{
 const r=rig();
 r.act(r.view(),press("보기",120),"No visible change near the click. Do not repeat this input.");
 for(const x of [120,128,160])assert.throws(()=>r.act(r.view(),press("보기",x)),/same_control/);
 // Every row of a list can have a button of this name. Another row is not a retry.
 assert.doesNotThrow(()=>deliver(r.view(),parse(JSON.stringify(press("보기",700))),()=>{}));
 assert.throws(()=>r.act(r.view(),{action:"result",text:"처리되었습니다."}),/unproven/);
 const again=r.view();again.asked=[{code:"unproven"}];
 const m=r.act(again,{action:"result",text:"처리되었습니다."});
 assert.match(m.content,/^끝났는지 확인하지 못했습니다/);assert.equal(m.tool_calls,undefined);
});
test("six different inconclusive controls cannot authorize another or a success claim",()=>{
 const r=rig();
 for(const [x,label] of [[120,"보기"],[250,"자료"],[350,"검색"],[450,"안내"],[600,"메뉴"],[700,"상세"]]) r.act(r.view(),press(label,x),"No visible change near the click. Do not repeat this input.");
 assert.throws(()=>r.act(r.view(),press("목록",930)),/stuck/);
 // No input is possible any more, so asking again could not lead anywhere.
 const m=r.act(r.view(),{action:"result",text:"처리되었습니다."});
 assert.match(m.content,/^끝났는지 확인하지 못했습니다/);assert.equal(m.tool_calls,undefined);
});
test("an explicitly forbidden consequence cannot be proposed as a neutral action",()=>{
 const r=rig("공지 내용을 읽고 삭제하지 마.");assert.throws(()=>r.act(r.view(),press("영구 삭제")),/forbidden/);
 const q=rig("문서 목록만 보고, 전송은 하지 말아 줘.");assert.throws(()=>q.act(q.view(),press("전송")),/forbidden/);
});
test("OCR numbers and positions stay scoped to their source, blocked sensitive fields never become memory",()=>{
 const r=rig();
 const p=r.view({words:"분석 보고서\n성능 124점\n인증번호 921848\n성적 97점",targets:[["조회",424,200]]});
 assert(p.context.untrustedTextCenters);r.act(p,press("조회"));
 const next=r.view({words:"자료 목록",targets:[["선택",30,70]]});
 const history=JSON.stringify(next.context.untrustedVisits);
 assert.match(history,/124점/);assert.doesNotMatch(history,/921848|424|200/);
 assert.doesNotMatch(JSON.stringify(next.context.untrustedTextCenters),/조회/);
});
test("recheck after a full status line can report a confirmed subsequent step, without retrying the field",()=>{
 const r=rig(),first=r.view("입력 화면");
 r.act(first,{action:"fill",text:"관측소",x:201,y:120,submit:true,effect:"none"},"No visible change near the click. Inspect the new image for effects elsewhere. Do not repeat the click or assume it worked. The screen changed. Check the result in the new image before continuing.");
 const last=r.view("결과 목록").sent[0];assert.equal(last.feedbackInfo.confirmed,true);assert.equal(last.feedbackInfo.uncertain,false);
});
