"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {build}=require("../core/profile.cjs");
const {run,liveRoute,eligible,checkReady}=require("../portable.cjs");
const {MODEL}=require("../core/decision.cjs");
const state={adapter:0,asr:0,bxdCount:0,count:0,ram:17000};
const g={free:13500,temp:35};
const getOps=(override={},speechMode="turbo-gpu")=>{
 const events=[];
 const ops={state:()=>state,gpu:()=>g,record:(stage,data)=>events.push({stage,data}),start:async o=>{
   assert.equal(o.mode,"turbo-gpu");assert.equal(o.threads,8);assert(o.ocr);
   assert.equal(o.exclusiveModel,true);assert.equal(o.effort,liveRoute.effort);
   o.notify("loading");o.notify("telemetry",{free:1697,temp:43});
   return {info:{pid:111,voice:112,ownsModel:true},close:()=>events.push({stage:"cleanup"})};
 },ready:async()=>({model:MODEL,asr:"ok",vision:true,dflash:true,effort:liveRoute.effort,speechMode}),
 launch:async p=>{assert.equal(p.env.OPENSKY_WHISPER_PORT,"18087");return 0},...override};
 return {ops,events};
};
test("route 1 supervisor has its own startup budget and rejects a non-owned server",async()=>{
 const {ops,events}=getOps();await run(build(true),ops,liveRoute);
 assert.equal(events[0].data.minimumMiB,13400);assert(events.some(x=>x.stage==="connected"));
 assert.equal(events.at(-1).stage,"cleanup");
 assert.throws(()=>eligible({...state,count:1,bxdCount:1},g,liveRoute));
 assert.throws(()=>eligible(state,{free:13399,temp:34},liveRoute),/headroom/);
});
test("no room for the large speech model means the small one, never a refused start",async()=>{
 const {fitting,limits}=require("../core/runtime.cjs");
 assert.equal(fitting("turbo-gpu",limits("turbo-gpu").cold),"turbo-gpu");
 assert.equal(fitting("turbo-gpu",limits("turbo-gpu").cold-1),"small");
 assert.equal(fitting("small-gpu",1000),"small-gpu");
 const {ops,events}=getOps({},"small");await run(build(true),ops,liveRoute);
 assert.equal(events.find(x=>x.stage==="connected").data.speech,"small");
});
test("the real launch also checks voice mode and ready state",()=>{
 assert.throws(()=>checkReady({model:MODEL,asr:"ok",vision:true,dflash:true,effort:"medium",speechMode:"other"},liveRoute),/ready/);
});
test("settings keep user review and explicit Stop intact",()=>{
 assert.equal(build(true).reviewMode,"matters");assert.equal(build(true).voice,true);
 assert.equal(build(false).voice,false);assert.equal(build(true).language,"ko");
});
