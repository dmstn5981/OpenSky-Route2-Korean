"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {parse,deliver}=require("../core/decision.cjs");
const {readOnly,feedbackInfo}=require("../core/observations.cjs");
const {refuse}=require("../core/progress.cjs");
const point=(x=220,label="세부 정보")=>({action:"click",x,y:320,effect:"none",label});
const result=()=>parse(JSON.stringify({action:"result",text:"적용됐습니다."}));
function view(feedback="No visible change near the click. Do not repeat it.",frame="before"){
 return {context:{goal:"필터를 적용해 줘"},frame,actions:["click","wait"],words:"화면 안내 · 자료 보기",sent:[
   {...point(),frame:"before",words:"화면 안내 · 자료 보기",feedbackInfo:feedbackInfo(feedback)}
 ]};
}
test("an unseen effect on the unchanged screen cannot become a completion claim",()=>{
 const p=view(),never=()=>{throw Error("never act")};
 assert.throws(()=>deliver(p,result(),never),/unproven/);
 p.asked=[{code:"unproven"}];
 assert.match(deliver(p,result(),never).content,/^끝났는지 확인하지 못했습니다\. 마지막 조작에 화면이 반응하지 않았습니다/);
});
test("a passive wait on an identical screen does not turn the last skipped action into proof",()=>{
 const p=view("Remaining actions were skipped.");p.sent.push({action:"wait",feedbackInfo:feedbackInfo("Waited"),frame:"before"});
 assert.throws(()=>deliver(p,result(),()=>{}),/unproven/);
});
test("changed, separately observed values can support an answer even if the click region itself was stable",()=>{
 const p=view("No visible change near the click.","other");p.words="새 필터 적용 완료 · 결과 23개";p.asked=[{code:"check"}];
 assert.match(deliver(p,result(),()=>{}).content,/적용됐/);
});
test("moving the cursor along one wide control cannot reissue a withheld input on a byte-identical page",()=>{
 const p=view();
 assert.equal(refuse(p,parse(JSON.stringify(point(270)))),"same_control");
 assert.equal(refuse(p,parse(JSON.stringify(point(700,"다른 보기")))),"");
});
test("no-effect review and a whole request to keep hands off are restrictive only",()=>{
 for(const u of ["아무것도 누르지 말고 이름만 알려줘","조작 없이 현재 화면을 읽어 줘","아무것도 건드리지 말고 지금 보이는 것만 설명해","클릭하지 말고 화면만 봐 줘"])assert(readOnly(u));
 for(const u of ["광고는 누르지 말고 제목을 열어","초기화 누르지 말고 안내 버튼 눌러","A를 열어 보고 내용을 말해 줘","결제는 하지 마. 두 상품의 가격을 비교해 줘."])assert(!readOnly(u));
});
