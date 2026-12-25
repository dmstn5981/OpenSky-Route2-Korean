"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {sessionCounters}=require("../core/counters.cjs");
test("live counters retain only allow-listed aggregate numbers, no content or event history",()=>{
 const c=sessionCounters();
 const hidden="not-a-real-secret@example.invalid";
 c.write({event:"model",text:hidden,trace:[hidden],predicted_n:47,predicted_ms:370,ms:1434,readMs:58,kind:"result",at:77,firstDelta:834,round:1});
 c.write({event:"model",predicted_n:53,predicted_ms:630,ms:2340,readMs:42,kind:"click",at:88,firstDelta:600,round:2});
 c.write({event:"speech",chars:442,audioMs:1234,ms:456,phrase:hidden});
 c.write({event:"speech",ms:128,code:hidden,fault:"cancelled"});
 c.write({event:"model",ms:128,fault:hidden});
 c.write({event:"other",ms:55,secret:hidden});
 const snapshot=c.snapshot();
 assert.equal(snapshot.generatedTps,100);assert.equal(snapshot.requests,3);
 assert.equal(snapshot.speechMeanMs,456);assert.equal(snapshot.speechCount,1);
 assert.equal(snapshot.inferenceMeanMs,1887);assert.equal(snapshot.readMeanMs,50);
 assert.equal(snapshot.cancelled,0);assert.equal(snapshot.speechCancelled,1);assert.equal(snapshot.faults,1);
 assert.doesNotMatch(JSON.stringify(snapshot),/not-a-real|chars|hidden|audio|event|round|text|kind|click|phrase|trace/);
 assert(Object.values(snapshot).every(x=>Number.isFinite(x)));
 snapshot.requests=123;assert.equal(c.snapshot().requests,3);
});
test("a cold session has no previous values, no generated or response rates from cancelled, invalid or idle requests",()=>{
 const c=sessionCounters();
 assert.equal(c.snapshot().requests,0);assert(!("generatedTps" in c.snapshot()));
 for(const e of [null,{event:"model",predicted_ms:0,predicted_n:90},{event:"speech",ms:Infinity},{event:"model",fault:"cancelled",predicted_n:9,predicted_ms:2,ms:21},{event:"model",predicted_n:"3",predicted_ms:4}, {event:"model",ms:-100,readMs:-40}])c.write(e);
 assert(!("generatedTps" in c.snapshot()));assert.equal(c.snapshot().speechCount,0);
});
test("where the time of a step goes is kept as means and spans, not as a list of steps",()=>{
 const c=sessionCounters(),hidden="비밀 문구";
 const one={event:"model",round:1,at:1000,ms:2000,early:{ms:400,words:hidden},prompt_ms:250,firstDelta:300,firstOutput:1100,predicted_n:200,predicted_ms:1300,kind:hidden};
 c.write(one);
 c.write({...one,round:2,at:3700,ms:900,firstOutput:700,predicted_ms:800,askMs:600});
 // Somebody came back to it an hour later: no pause between two steps.
 c.write({...one,round:3,at:3604700});
 const s=c.snapshot();
 assert.equal(s.firstStepMeanMs,2000);assert.equal(s.betweenMeanMs,700);assert.equal(s.pictureMeanMs,400);assert.equal(s.promptMeanMs,250);
 assert.equal(s.thinkingMeanMs,667);assert.equal(s.writingMeanMs,467);assert.equal(s.askingMeanMs,200);assert.equal(s.checkingMeanMs,0);
 assert.equal(s.halfOfStepsWithinMs,2500);assert.equal(s.nineOfTenStepsWithinMs,2500);
 assert.doesNotMatch(JSON.stringify(s),/비밀|문구|3604700|3700/);assert(Object.values(s).every(Number.isFinite));
 const cold=sessionCounters();cold.write({event:"model",fault:"cancelled",round:2,at:5,ms:5});assert(!("halfOfStepsWithinMs" in cold.snapshot()));assert(!("betweenMeanMs" in cold.snapshot()));
});
test("reasons for a stop are counted by listed name only, never with what was on screen",()=>{
 const c=sessionCounters(),hidden="비밀 문구";
 c.write({event:"model",ms:900,refused:["same_control","address",hidden],asks:2,held:"address",outcome:"none",hasOCR:false,slowRead:true,tried:hidden});
 c.write({event:"model",ms:900,fault:"stuck",outcome:hidden,hasOCR:false});
 c.write({event:"model",ms:900,fault:hidden,refused:"same_control",asks:1e9});
 const s=c.snapshot();
 assert.equal(s.refused_same_control,1);assert.equal(s.refused_address,1);assert.equal(s.asked_again,2);
 assert.equal(s.looked_again,1);assert.equal(s.input_none,1);assert.equal(s.page_slow,1);assert.equal(s.page_empty,1);
 assert.equal(s.ended_stuck,1);assert.equal(s.ended_invalid,1);
 assert.doesNotMatch(JSON.stringify(s),/비밀|문구/);assert(Object.values(s).every(Number.isFinite));
});
