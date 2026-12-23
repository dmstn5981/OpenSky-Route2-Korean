'use strict';
// node lab/swap-bridge.cjs <tag> <settings.json> : another model behind the same door, only for comparing models.
// Starts llama-server on 18082 and answers on 18081 in the form of the usual engine, with the very same prompt text, so that
// only the model and its engine differ. Loopback only. Refuses to start while anything else answers on 18081.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{setTimeout:wait}=require('node:timers/promises');
const main=require.main===module,[tag='check',settings]=process.argv.slice(2);if(!/^[A-Za-z0-9_-]{1,35}$/.test(tag))throw Error('tag');
const C=main?JSON.parse(fs.readFileSync(settings,'utf8')):{},MODEL='muse-glimmer-1.5',IN=C.door||18081,UP=C.port||18082,base='http://127.0.0.1:'+UP;
const dir=path.resolve(__dirname,'../results',tag);if(main)fs.mkdirSync(dir,{recursive:true});const note=x=>fs.appendFileSync(path.join(dir,'bridge.jsonl'),JSON.stringify({at:Date.now(),...x})+'\n');
const esc=s=>String(s).replaceAll('<|','< |').replaceAll('<__media__>','< media>');
const strength={xhigh:512,high:256,medium:32,low:8};
// The usual engine's own prompt text, word for word (format_chat_messages in openai_server.cpp).
function promptOf(b,marker){const effort=b.chat_template_kwargs?.reasoning_effort??b.reasoning_effort??'none',think=!['none','off'].includes(effort)&&b.chat_template_kwargs?.enable_thinking!==false,images=[];let msgs=b.messages,out='<|start|>system<|message|>You are an open source large language model trained by Meta Superintelligence Labs\n\nKnowledge cutoff: 2026-02-28.';
 const flat=c=>typeof c==='string'?esc(c):c.map(p=>p.type==='text'?esc(p.text):(images.push(p.image_url.url.replace(/^data:[^,]*,/,'')),marker)).join('');
 if(msgs[0]?.role==='system'){out+='\n\n'+flat(msgs[0].content);msgs=msgs.slice(1)}
 out+=`\n\nReasoning strength: ${strength[effort]||8}.`+(b.opensky_decision?'\n\nUse only the following recipients:\n- "self": private planning. Check the screen and the remaining goal silently.\n- "user": one JSON decision for the controller. No introduction or commentary.\n\n# Valid recipients: "self", "user".<|eot|>':'\n\nUse the appropriate recipient for each message:\n\n- "self": private reasoning and tool planning.\n- "commentary": user-visible intermediate updates while the assistant will continue working, including messages sent to the user before or between tool calls.\n- "user": messages that end the assistant turn, such as a completed response or clarification question that waits for the user\'s reply; do not use for pre-tool updates or partial responses.\n\n# Valid recipients: "self", "commentary", "user".<|eot|>');
 for(const m of msgs)out+=m.role==='assistant'?'<|start|>assistant to=user<|message|>'+flat(m.content)+'<|eot|>':`<|start|>${m.role}<|message|>`+flat(m.content)+'<|eot|>';
 return{text:out+(think?'<|start|>assistant to=self<|message|>':'<|start|>assistant to=user<|message|>'),images,think}}
// Splits the raw text into private thinking and the answer. Holds back what could be the start of a marker.
function splitter(think){let raw='',mode=think?'think':'say',over=false;const cut=(end)=>{const i=raw.indexOf(end);return i};
 return{get over(){return over},push(t){raw+=t;const out=[];for(;;){
  if(mode==='think'){const i=cut('<|eom|>'),j=cut('<|eot|>');if(i>=0&&(j<0||i<j)){out.push(['reasoning_content',raw.slice(0,i)]);raw=raw.slice(i+7);mode='head';continue}if(j>=0){out.push(['reasoning_content',raw.slice(0,j)]);raw='';over=true;break}}
  else if(mode==='head'){const i=cut('<|message|>');if(i<0)break;raw=raw.slice(i+11);mode='say';continue}
  else{const i=raw.search(/<\|(?:eot|eom|end)\|>/);if(i>=0){out.push(['content',raw.slice(0,i)]);raw='';over=true;break}}
  const k=raw.lastIndexOf('<'),keep=k>=0&&raw.length-k<13&&'<|message|>'.length>=raw.length-k?k:raw.length;if(keep>0)out.push([mode==='think'?'reasoning_content':'content',raw.slice(0,keep)]);raw=raw.slice(keep);break}
  return out.filter(([,x])=>x)},rest(){const x=raw;raw='';return mode==='head'||!x?[]:[[mode==='think'?'reasoning_content':'content',x]]}}}
let child,marker=C.marker||'<__media__>',busy=Promise.resolve();
// Engines with a chat door only: the same prompt text goes along as it is, and the engine splits thinking from the answer itself.
async function chat(q,b,signal){const text='<|begin_of_text|>'+q.text.replace(/ to=(?:self|user)<\|message\|>$/,'');return fetch(base+'/v1/chat/completions',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({model:C.model||MODEL,messages:[{role:'user',content:[...q.images.map(u=>({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+u}})),{type:'text',text:'.'}]}],chat_template_kwargs:{raw_prompt:text},max_tokens:Math.max(1,b.max_tokens||512),temperature:b.temperature??0,stream:true,stream_options:{include_usage:true},...(C.body||{})})})}
async function answer(b,res,signal){const q=promptOf(b,marker),t0=Date.now(),id='chatcmpl-swap-'+t0;
 const up=C.chat?await chat(q,b,signal):await fetch(base+'/completion',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:q.images.length?{prompt_string:q.text,multimodal_data:q.images}:q.text,n_predict:Math.max(1,b.max_tokens||512),temperature:b.temperature??0,top_k:b.temperature?64:1,cache_prompt:true,id_slot:0,stream:true,...(C.body||{}),...(b.swap||{})})});
 if(!up.ok){const e=(await up.text()).slice(0,400);note({error:e});res.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({error:{message:e}}));return}
 const s=splitter(q.think),chunk=(delta,finish=null,more={})=>({id,object:'chat.completion.chunk',created:Math.floor(t0/1000),model:MODEL,choices:[{index:0,delta,finish_reason:finish}],...more}),all={content:'',reasoning_content:''};let first=null,said=null,end=null,n=0;
 if(b.stream)res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8'}).write('data: '+JSON.stringify(chunk({role:'assistant',content:''}))+'\n\n');
 const give=list=>{for(const [k,x] of list){all[k]+=x;if(k==='content'&&said===null)said=Date.now()-t0;if(b.stream)res.write('data: '+JSON.stringify(chunk({[k]:x}))+'\n\n')}};
 const dec=new TextDecoder();let buf='';for await(const v of up.body){buf+=dec.decode(v,{stream:true});let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!l.startsWith('data: ')||l==='data: [DONE]')continue;const j=JSON.parse(l.slice(6));if(j.error)throw Error(JSON.stringify(j.error).slice(0,300));if(C.chat){const d=j.choices?.[0]?.delta,l=[['reasoning_content',d?.reasoning_content],['content',d?.content]].filter(([,x])=>x);if(first===null&&l.length)first=Date.now()-t0;give(l);if(j.choices?.[0]?.finish_reason)end={...end,stop_type:j.choices[0].finish_reason==='stop'?'eos':'limit'};if(j.timings||j.usage)end={...end,tokens_evaluated:j.usage?.prompt_tokens??end?.tokens_evaluated,timings:{...(end?.timings||{}),...(j.timings||{}),...(j.usage?{predicted_n:j.usage.completion_tokens}:{})}};continue}if(first===null&&j.content){first=Date.now()-t0}if(!s.over&&j.content)give(s.push(j.content));if(j.stop)end=j}}
 if(!s.over&&!C.chat)give(s.rest());const finish=s.over||end?.stop_type==='eos'?'stop':'length',tm=end?.timings||{};
 note({ms:Date.now()-t0,first,said,finish,prompt:end?.tokens_evaluated,cache:tm.cache_n,read:tm.prompt_n,readMs:Math.round(tm.prompt_ms),out:tm.predicted_n,outMs:Math.round(tm.predicted_ms),drafted:tm.draft_n,took:tm.draft_n_accepted,images:q.images.length,most:b.max_tokens});
 if(process.env.SWAP_TEXT)note({asked:q.text.slice(-300),thought:all.reasoning_content.slice(0,600),said:all.content.slice(0,600)});
 if(b.stream)res.end('data: '+JSON.stringify(chunk({},finish,{timings:tm}))+'\n\ndata: [DONE]\n\n');else res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({id,object:'chat.completion',model:MODEL,choices:[{index:0,finish_reason:finish,message:{role:'assistant',content:all.content}}],timings:tm}))}
const door=http.createServer((req,res)=>{const j=x=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(x));
 if(req.method==='GET'&&req.url==='/health')return j({status:'ok',model:MODEL,dflash:true,vision:true,vision_mode:'swap',max_context:C.ctx||8192,swap:C.name});
 if(req.method==='GET'&&req.url==='/v1/models')return j({object:'list',data:[{id:MODEL,object:'model'}]});
 if(req.method!=='POST'||!req.url.endsWith('/chat/completions'))return res.writeHead(404).end();
 const parts=[];req.on('data',d=>parts.push(d));req.on('end',()=>{const stop=new AbortController();res.on('close',()=>{if(!res.writableFinished)stop.abort()});
  // One at a time, like the usual engine.
  busy=busy.then(()=>stop.signal.aborted?null:answer(JSON.parse(Buffer.concat(parts).toString()),res,stop.signal)).catch(e=>{if(!stop.signal.aborted)note({error:String(e.message||e)});res.destroy()})})});
const quit=code=>{door.close();child?.kill();setTimeout(()=>process.exit(code),400)};process.on('SIGINT',()=>quit(0));process.on('SIGTERM',()=>quit(0));process.on('exit',()=>child?.kill());
if(main)(async()=>{
 await new Promise((ok,no)=>{door.once('error',no);door.listen({host:'127.0.0.1',port:IN,exclusive:true},ok)});const t0=Date.now(),log=fs.openSync(path.join(dir,'engine.log'),'w');
 child=spawn(C.exe,C.chat?[...C.args,'--host','127.0.0.1','--port',String(UP)]:['--host','127.0.0.1','--port',String(UP),...C.args],{cwd:C.cwd||path.dirname(C.exe),env:{...process.env,PYTHONUTF8:'1',...(C.env||{})},windowsHide:true,stdio:['ignore',log,log]});child.on('exit',c=>{note({engineExit:c});console.log('failed engine exit',c);quit(1)});
 for(let i=0;;i++){try{if((await fetch(base+'/health')).ok)break}catch{}if(i>1200)throw Error('slow start');await wait(250)}
 if(C.chat){const w=await fetch(base+'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:C.model||MODEL,messages:[{role:'user',content:'1+1'}],max_tokens:4,temperature:0})});if(!w.ok)throw Error('warm '+(await w.text()).slice(0,300))}
 const p=C.chat?{}:await(await fetch(base+'/props')).json();if(typeof p.media_marker==='string')marker=p.media_marker;note({ready:Date.now()-t0,pid:child.pid,marker:marker.slice(0,20)});console.log('ready',Date.now()-t0,'ms',JSON.stringify({engine:child.pid,modalities:p.modalities}));
 setInterval(()=>{if(fs.existsSync(path.join(dir,'stop')))quit(0)},400)})().catch(e=>{console.log('failed',e.message);quit(1)});
module.exports={promptOf,splitter};
