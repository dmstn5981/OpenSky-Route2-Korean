"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {build,location}=require("../core/profile.cjs");
const {plan,liveRoute}=require("../portable.cjs");
const {endpoint}=require("../upstream-0.9.14/app/local-services.js");
const {listensOnOpen,reviewLevel}=require("../upstream-0.9.14/app/providers.js");
test("explicit local Korean voice standby also works with a separately launched Whisper service",()=>{
 const p=build(true),launch=plan(p);
 assert.equal(p.language,"ko");assert.equal(p.provider,"custom");
 assert.equal(new URL(p.customBaseUrl).origin,endpoint("whisper",launch.env));
 assert.equal(endpoint("whisper",launch.env),"http://127.0.0.1:18087");
 assert.equal(p.localVoice,true);
 assert.equal(p.shareControls,false);
 assert.equal(reviewLevel(p),"matters");
 assert.equal(listensOnOpen(p,{voiceHere:false,direct:false}),true);
 assert(launch.args.includes("--user-data-dir="+location(true)));
 assert(Object.isFrozen(liveRoute));
 assert.equal(liveRoute.mode,"turbo-gpu");assert.equal(liveRoute.threads,8);
 assert(["low","medium","high"].includes(liveRoute.effort));
 assert.equal(liveRoute.ocr,"view");
});
test("no blanket change to a user's manual stop, stricter review, or dry-run profile",()=>{
 const p={...build(true),voice:false,reviewMode:"all"};
 assert.equal(reviewLevel(p),"all");
 for(const config of [p,build(false),{...build(true),autoListen:false}]){
  for(const voiceHere of [true,false])assert.equal(listensOnOpen(config,{voiceHere,direct:false}),false);
 }
 assert.notEqual(location(false),location(true));
});
