'use strict';
// lab/script-host.cjs with its scripted answers coming through core/remote.cjs, from an invented service on this computer.
// No key, no internet, no model. What it shows is the way of a question and its answer, not how good the real model is.
const http=require('node:http'),path=require('node:path'),fs=require('node:fs');const remote=require('../core/remote.cjs'),NAME='maker/invented-model-1',price={input:0.2e-6,cached:0.02e-6,output:0.8e-6};
const real=globalThis.fetch,dir=process.argv[2];fs.mkdirSync(dir,{recursive:true});
require('./script-host.cjs');const scripted=globalThis.fetch;
const service=http.createServer(async(q,r)=>{let b='';for await(const c of q)b+=c;const a=await scripted('http://script/',{body:b});
 const text=(await a.text()).replaceAll('"model":"muse-glimmer-1.5"',`"model":"${NAME}"`).replace('data: [DONE]','data: '+JSON.stringify({object:'chat.completion.chunk',choices:[],usage:{prompt_tokens:5000,completion_tokens:80}})+'\n\ndata: [DONE]');
 r.writeHead(200,{'content-type':'text/event-stream'}).end(text)});
let at=0;service.listen(0,'127.0.0.1',()=>{
 const door=remote.door(remote.client({key:async()=>'OFFLINE-TEST-THIS-IS-NOT-A-KEY',to:{host:`http://127.0.0.1:${service.address().port}/api/v1`,model:NAME,price},book:remote.ledger({file:path.join(dir,'use.json'),settings:'-',price})}),NAME);
 door.listen(0,'127.0.0.1',()=>{at=door.address().port})});
// 18081 belongs to the running app. Everything meant for it goes to the door above, nothing goes outside.
globalThis.fetch=(u,i)=>{const x=new URL(String(u));if(x.hostname!=='127.0.0.1')throw Error('outside');if(x.port==='18081')x.port=String(at);return real(x,i)};
