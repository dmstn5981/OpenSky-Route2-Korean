"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const {limits,admit}=require("../core/runtime.cjs");
const state={adapter:0,asr:0,bxdCount:0,count:0,ram:18100};
test("speech on CPU leaves the complete measured Glimmer peak plus 1.09 GiB to the OS and stop guard",()=>{
 const cpu=limits("small");assert(cpu.cold>=12251+1100);assert(cpu.warm>=460+1100);
 assert.equal(admit(state,{free:13400,temp:36},"small"),true);
 assert.throws(()=>admit(state,{free:13300,temp:36},"small"),/headroom/);
 for(const prop of ["adapter","asr","count","bxdCount"])assert.throws(()=>admit({...state,[prop]:1},{free:15500,temp:36},"small"));
});
test("no reduced admission for CUDA speech or ambiguous switches",()=>{
 assert(limits("small-gpu").cold>=13700);assert(limits("small-gpu").warm>=1650);
 assert(limits("turbo-gpu").warm>=2070);
 assert.throws(()=>limits("other"));assert.throws(()=>admit(state,{free:13699,temp:40},"small-gpu"),/headroom/);
 assert.throws(()=>admit({...state,ram:12000},{free:15000,temp:35},"small"),/headroom/);
 assert.throws(()=>admit(state,{free:14000,temp:77},"small"),/headroom/);
});
