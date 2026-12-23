'use strict';
// This version's connector with a scripted answerer in place of the model, on its own port. No model is asked, nothing is loaded.
// It types into what looks like the search box again and again, as a model does that sees an empty box, and reads the results.
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[2];fs.mkdirSync(dir,{recursive:true});
const seen=[],real=globalThis.fetch;
const{MODEL}=require('../core/decision.cjs');let n=0;
const sse=o=>{const id='s'+ ++n,row=choice=>'data: '+JSON.stringify({id,object:'chat.completion.chunk',model:MODEL,choices:[{index:0,...choice}]});
 return new Response([row({delta:{role:'assistant',content:JSON.stringify(o)},finish_reason:null}),row({delta:{},finish_reason:'stop'}),'data: [DONE]',''].join('\n\n'),{headers:{'content-type':'text/event-stream'}})};
globalThis.fetch=async(u,i)=>{if(/^http:\/\/127\.0\.0\.1:18097/.test(String(u)))return real(u,i);const b=JSON.parse(i?.body||'{}');if(b.max_tokens===1||!b.messages)return sse({});
 const text=b.messages.flatMap(m=>typeof m.content==='string'?[m.content]:m.content.filter(c=>c.type==='text').map(c=>c.text)).at(-1),c=(()=>{try{return JSON.parse(text.split('\n')[0])}catch{return{}}})();
 const page=JSON.stringify(c.untrustedScreenText||c.untrustedText||c),o=/남은\s*자리/.test(text)?{action:'result',text:'준비물은 쓰던 붓펜 한 자루입니다.'}:/손글씨\s*엽서/.test(text)?{action:'click',label:'손글씨 엽서',...place(c,'손글씨 ?엽서'),effect:'none'}
  :/검색\s*결과/.test(text)?{action:'click',label:'손글씨 엽서',x:+process.env.HX||200,y:+process.env.HY||190,effect:'none'}
  :{action:'fill',label:'검색',x:+process.env.X||905,y:+process.env.Y||33,text:'엽서',submit:true,effect:'none'};
 fs.appendFileSync(path.join(dir,'asked.jsonl'),JSON.stringify({text:process.env.FULL?text.slice(0,3000):undefined,sent:c.sent,refused:c.refused,now:c.now,o})+'\n');return sse(o)};
const place=(c,w)=>{const t=JSON.stringify(c),m=t.match(new RegExp(w+'[^0-9]{0,12}(\\d{1,4})[^0-9]{1,6}(\\d{1,4})'));return m?{x:+m[1],y:+m[2]}:{x:300,y:300}};
const{server}=require('../core/adapter.cjs'),{viewReader}=require('../core/view.cjs'),{env}=require('../core/runtime.cjs');
(async()=>{const view=viewReader(env());await view.warm();const s=server({port:18097,effort:'medium',mode:'turbo',look:view.look,keeps:true,computer:'',meter:x=>fs.appendFileSync(path.join(dir,'service.jsonl'),JSON.stringify(x)+'\n')});
 s.listen({host:'127.0.0.1',port:18097,exclusive:true},()=>console.log('ready'));const t=Date.now();
 setInterval(()=>{if(fs.existsSync(path.join(dir,'stop'))||Date.now()-t>240000){view.close();s.close();s.closeAllConnections();setTimeout(()=>process.exit(0),200)}},300)})().catch(e=>{console.log('failed',e.message);process.exit(1)});
