"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {readCompletion}=require("../core/adapter.cjs");
const {MODEL,unpack}=require("../core/decision.cjs");
const frame=(delta={},end=null,patch={})=>"data: "+JSON.stringify({id:"one",model:MODEL,object:"chat.completion.chunk",choices:[{index:0,delta,finish_reason:end}],...patch})+"\n\n";
const start=frame({role:"assistant",content:""}),thought=frame({reasoning_content:"never surface this"}),piece=frame({content:'{"action":"result","text":"한국어"}'}),end=frame({},"stop",{timings:{predicted_n:50,predicted_ms:423}}),done="data: [DONE]\n\n";
function data(s){
 const bytes=Buffer.from(s);return new Response(new ReadableStream({start(controller){for(let i=0;i<bytes.length;i+=7)controller.enqueue(bytes.subarray(i,i+7));controller.close()}}),{headers:{"Content-Type":"text/event-stream; charset=utf-8"}});
}
test("only a closed, single response with a final stop can become a decision",async()=>{
 const j=await readCompletion(data(start+thought+piece+end+done),AbortSignal.timeout(1500));
 assert.equal(unpack(j),'{"action":"result","text":"한국어"}');assert.equal(j.timings.predicted_n,50);
 assert.doesNotMatch(JSON.stringify(j),/never surface/);
});
test("reject a dropped socket, foreign chunk, partial output, conflicting tool, refusal or extra choice",async()=>{
 for(const s of [start+piece+end,start+piece+done,start+piece+frame({tool_calls:[{}]})+end+done,start+piece+frame({refusal:"blocked"})+end+done,start+frame({content:"x"},null,{id:"other"})+end+done,start+piece+end+piece+done,start+piece+end+done+done,start+frame({},null,{choices:[{index:1,delta:{content:"y"}}]})+end+done,start+"data: {7\n\n"+done]){
  await assert.rejects(async()=>unpack(await readCompletion(data(s),AbortSignal.timeout(1500))));
 }
});
test("length truncation is never treated as a stop",async()=>{
 const j=await readCompletion(data(start+piece+frame({},"length")+done),AbortSignal.timeout(1500));assert.throws(()=>unpack(j));
});
test("Stop releases the reader even if the transport stalls",async()=>{
 let cancelled=false;
 const r=new Response(new ReadableStream({start(c){c.enqueue(Buffer.from(start+piece))},cancel(){cancelled=true}}),{headers:{"Content-Type":"text/event-stream"}});
 const c=new AbortController();const p=readCompletion(r,c.signal);setImmediate(()=>c.abort());await assert.rejects(p);assert(cancelled);
});
test("timing marks contain only the event type even across many frames",async()=>{
 const marks=[];
 await readCompletion(data(start+thought+thought+piece+piece+end+done),AbortSignal.timeout(1500),(...xs)=>marks.push(xs));
 assert.deepEqual(marks,[["firstDelta"],["firstOutput"]]);
});
