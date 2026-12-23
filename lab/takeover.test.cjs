"use strict";
// Exercise the 0.9.9 source extracted from the installed signed package.
// No window, access to a physical input device, or actual approved action.
const {test}=require("node:test"),assert=require("node:assert/strict");
const { Guard }=require("../upstream-0.9.11/app/controls/guard");
const { cost }=require("../upstream-0.9.11/app/controls/cost");
async function setUp(onDelay){
 const state={clicks:0,keys:0,front:"lab",match:true,reads:0,wait:[],frames:["highlight","original"],delivered:0};
 const guard=new Guard({
   access:{close(){},async run(method){assert.equal(method,"matches");return state.match}},
   inFront:()=>state.front,clicks:()=>state.clicks,strokes:()=>state.keys,
   front:()=>({id:"paper"}),bounds:()=>({x:0,y:0,width:1000,height:650}),
   patchMatches:(a,b)=>a===b,
   async read(){state.reads++;return state.frames.shift()},
   async delay(ms){state.wait.push(ms);if(onDelay)await onDelay(state,guard)},
   reviewMode:()=>"matters",approve:async()=>{throw Error("must not approve")}
 });
 await guard.observe("original");
 const check=()=>{if(state.cancel)throw Error("cancel")};
 const before={frame:"original",target:{window:"lab",control:{id:"original"}},watch:guard.watchClick(check)};
 const step={action:"click",x:400,y:510,effect:"none"};
 async function run(){
   await guard.recheck(before,step);
   check();
   state.delivered++;
 }
 return {state,guard,before,run};
}
test("a transient paint on the same confirmed control may settle once, and never triggers a second input",async()=>{
 const x=await setUp();
 await x.run();
 assert.equal(x.state.delivered,1);assert.deepEqual(x.state.wait,[100]);assert.equal(x.state.reads,2);
 x.state.frames=["highlight","original"];
 await assert.rejects(x.run(),/target changed/);
 assert.equal(x.state.delivered,1);assert.deepEqual(x.state.wait,[100]);
});
const changes=[
 ["foreground window",s=>s.front="other"],
 ["click",s=>s.clicks++],
 ["key press",s=>s.keys++],
 ["observation replaced",(_,g)=>g.observe("replaced")],
 ["target is no longer there",s=>s.match=false],
 ["target is slow and cannot confirm",s=>s.match="late"],
 ["occlusion persists",s=>s.frames=["cover"]],
 ["explicit cancellation",s=>s.cancel=true],
 ["session reset",(_,g)=>g.reset()]
];
for(const [label,mutate] of changes)test("nothing is sent on "+label+" during paint",async()=>{
 const x=await setUp(mutate);
 await assert.rejects(x.run(),/target changed|abort|cancel/i);
 assert.equal(x.state.delivered,0);assert.deepEqual(x.state.wait,[100]);
});
test("a local observation of a click between typed characters stops the rest of the string",async()=>{
 const {guard,state}=await setUp();
 const still=guard.stays();still();state.clicks++;
 assert.throws(still,/took control/);
});
test("a neutral declaration never removes review triggered by a local Korean label",()=>{
 const p={action:"click",effect:"none",x:400,y:510};
 for(const [label,kind] of [["게시물 열기","send"],["결제","pay"],["삭제하기","delete"],["전송","send"]])
   assert.equal(cost(p,{app:{id:"paper"},item:{name:label}}),kind);
});
