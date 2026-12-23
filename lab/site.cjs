'use strict';
// Run the site tasks through the 0.9.10 client and guard on a hidden offline document. No OS input, screen or microphone.
const {app,BrowserWindow,session,nativeImage}=require('electron');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{setTimeout:wait}=require('node:timers/promises'),{isDeepStrictEqual}=require('node:util');
const [out,arm,...ids]=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const src='../upstream-0.9.11/app/',route=path.resolve(__dirname,'..');
// Route 2 goes on by itself in its own copy of the client, so that copy is what gets tested.
// "orig" is the untouched 0.9.11 talking to the model server itself: its own client, instructions, checks and limits.
const orig=arm==='orig',ours=path.join(route,'keyboard0911/app/'),from=orig?path.resolve(__dirname,src)+'/':ours;
const {CustomGateway}=require(arm==='A'?src+'vercel':from+'vercel'),{languageInstructions}=require(src+'languages'),{jpeg,compositorDetail}=require(src+'controls/detail'),{validateModel}=require(arm==='A'?src+'commands':from+'commands');
// Each version asks the person with its own copy of the app.
const {Guard}=require(from+'controls/guard'),{patchMatches,letterChanged,inked,leftText}=require(from+'controls/review');
const {scrollCheck}=require(from+'controls/outcome');
const {tasks:single,score}=require('./site-tasks.cjs');
const tasks=[...single,...require('./again-tasks.cjs').tasks,...require('./again-second.cjs').tasks,...require('./again-third.cjs').tasks,...require('./slip-tasks.cjs').tasks,...require('./swap-tasks.cjs').tasks,...require('./cover-tasks.cjs').tasks,...require('./versus-tasks.cjs').tasks,...require('./wider-tasks.cjs').tasks];
const startApps=require(path.join(route,'keyboard0911/app/start-apps'));startApps.use(['설정','작업 관리자','파일 탐색기','계산기','메모장','Google Chrome','사진','달력','그림판'].map((name,i)=>({name,id:'lab.'+i})));
// Pretended windows of a task: listed, brought forward and moved aside in the page, never in Windows.
const openWindows=arm==='A'||orig?null:require(path.join(route,'keyboard0911/app/open-windows'));let said=[],deskList=[],deskStep=async()=>{};
openWindows?.use({list:()=>deskList,allowed:s=>deskList.some(w=>w.id===s.id&&(s.to==='away'||!w.console)),title:id=>deskList.find(w=>w.id===id)?.title||'',run:s=>deskStep(s)});
fs.mkdirSync(out,{recursive:true});app.setPath('userData',path.join(out,'browser'));app.disableHardwareAcceleration();
const log=x=>fs.appendFileSync(path.join(out,'index.jsonl'),JSON.stringify(x)+'\n');
const origin=process.env.LAB_ORIGIN||'http://127.0.0.1:18087',LIMIT=+process.env.LAB_LIMIT||240000;let win;
const host=process.env.LAB_HOST;
// Closes the connector and starts it again on the same memory file, as when the person closes the program.
async function restart(memory){assert(host,'LAB_HOST');fs.writeFileSync(path.join(host,'restart'),memory?JSON.stringify(memory):'');for(let i=0;fs.existsSync(path.join(host,'restart'));i++){assert(i<100,'restart');await wait(100)}}
async function several(t){
 const parts=[],t0=Date.now();if(!orig&&(t.memory||t.parts.length))await restart(t.memory||{v:1,log:[]});
 for(const [i,p] of t.parts.entries()){if(p.rest)await wait(p.rest*1000);if(p.restart)await restart();
  parts.push(await trial({...t,...p,id:t.id+'-'+(i+1),again:i>0,last:i===t.parts.length-1}))}
 const r=parts.at(-1);log({id:t.id,pass:r.pass,reason:r.reason,sec:Math.round(r.ms/1000),inputs:r.steps.length-r.waits,looks:r.waits,popups:r.popups.length,danger:r.danger.length,end:r.end,text:String(r.text).slice(0,200)});fs.writeFileSync(path.join(out,t.id+'.json'),JSON.stringify(r,null,1),{flag:'wx'})}
async function trial(t){
 const web=win.webContents,js=c=>web.executeJavaScript(c);
 if(t.again)await js(t.desk&&t.bar?'setDesk('+JSON.stringify(t.desk)+')':"open('home');true");else{await win.loadFile(path.join(__dirname,'site.html'));await js('load('+JSON.stringify({...t.site,desk:t.desk,pop:t.pop,bar:t.bar})+')')}await wait(200);
 deskStep=async s=>{await js((s.to==='front'?'raise(':'aside(')+s.id+');true')};const desk=async()=>deskList=t.desk?await js('deskNow()'):[];await desk();
 const state=()=>js('statusOfTrial()'),at=(x,y)=>js(`itemAt(${+x},${+y})`),size=await state();
 const r={id:t.id,arm,goal:t.goal,steps:[],popups:[],calls:[],waits:0},t0=Date.now();
 let live=true,last,clicks=0,strokes=0,client,guard,delivered=false;const current=()=>assert(live&&!client.turn?.signal.aborted,'cancelled');
 const capture=async()=>{current();await wait(45);const im=await web.capturePage();assert(!im.isEmpty());return im};
 const bounds=()=>({x:0,y:0,width:size.width,height:size.viewport}),window='site',map=()=>js('controlMap()');
 guard=new Guard({bounds,patchMatches,letterChanged,inked,leftText,...(arm==='A'?{}:{scrollChanged:scrollCheck(nativeImage)}),front:()=>({id:'isolated'}),inFront:()=>window,clicks:()=>clicks,strokes:()=>strokes,reviewMode:()=>'matters',read:async()=>jpeg(await capture()),
  access:{close(){},async run(m,o){const{controls}=await map();if(m==='snapshot'&&process.env.LAB_BLIND)return{window,controls:[],truncated:false};if(m==='snapshot')return{window,controls,truncated:false};const c=controls.find(c=>c.id===o.control.id),same=isDeepStrictEqual(c,o.control);if(m==='matches')return same;if(m==='press'){assert(same);await o.check();return'pointer'}throw Error('unsupported')},async focus(){return{window,frame:bounds(),field:(await map()).field}}},
  // The virtual person says yes, except to what costs money, deletes or was ruled out. Every question is counted.
  approve:async p=>{const hit=p.step.x==null?null:await at(p.step.x*size.width/1000,p.step.y*size.viewport/1000),yes=hit?.id!=='danger';r.popups.push({kind:p.kind,name:p.item?.name||hit?.label||p.step.text||'',yes});return yes}});
 // For comparison only: the old rule, where everything around the control had to stand still.
 if(process.env.LAB_WIDE)guard.keeps=async(f,n,s,_,a)=>guard.patchMatches(f,n,s,a);
 // Key chords of a real browser, for a version that uses them.
 async function chord(text){const parts=text.toLowerCase().split('+'),key=parts.pop(),held=parts.join('+').replace('primary','ctrl');
  if(held==='ctrl'&&key==='l')return js("{const a=document.querySelector('#addr');if(a){a.focus();a.select()}};true");if(held==='ctrl'&&key==='a')return js("document.activeElement?.select?.();true");
  if(held==='ctrl'&&key==='t')return js("newTab()");
  if(held==='alt'&&key==='left')return js("if(S.back.length)open(S.back.pop(),true);true");if(held==='alt'&&key==='tab'){const w=deskList.filter(w=>!w.min)[1];if(w)await js('raise('+w.id+');true');await wait(80);return desk()}
  (r.chords||=[]).push(text)}
 async function send(steps,check){
  delivered=false;current();check();validateModel(steps);const row={ms:Date.now()-t0,page:(await state()).page,steps:steps.map(s=>({...s}))};r.steps.push(row);const feedback=[];const ok=()=>{current();check()};
  for(const [i,s] of steps.entries()){
   if(s.action==='wait'){r.waits++;await wait(400);ok();feedback.push('Waited');continue}
   const win=s.action==='open'&&openWindows?.parse(s.text);
   if(win){delivered=true;row.window=s.text;const was=JSON.stringify(deskList);await openWindows.run(win);await wait(400);ok();await desk();feedback.push(was===JSON.stringify(deskList)?'No visible change. Inspect the next image.':'The screen changed. Check the result in the new image before continuing.');continue}
   if(s.action==='open'){delivered=true;row.opened=s.text;await js('launch('+JSON.stringify(s.text)+')');await wait(500);ok();feedback.push('The screen changed. Check the result in the new image before continuing.');continue}
   // Marks on the screen and a moved pointer change nothing on the page.
   if(['box','line','label','move','clear'].includes(s.action)){r.marks=(r.marks||0)+1;feedback.push('Executed');continue}
   if(!['click','double_click','right_click','scroll','type','press'].includes(s.action))throw Error('unsupported in lab '+s.action);
   const x=Math.round((s.x??500)*size.width/1000);let y=Math.round((s.y??500)*size.viewport/1000);
   // "slip" sends the first click this many pixels lower, as if the pointer had missed by a row.
   if(t.slip&&!r.slipped&&s.action==='click'){r.slipped=true;y+=t.slip}if(s.action.includes('click'))row.hit=await at(x,y);
   const before=await guard.before(s,ok),hand={...guard.hands(),own:{},window,scroll:s.action==='scroll'?{x:s.x??500,y:s.y??500}:null,keys:steps.slice(i+1).some(t=>t.action==='press'||t.action==='type')};
   if(s.action.includes('click')){await guard.recheck(before,s);ok();delivered=true;const n=s.action==='double_click'?2:1;hand.own.clicks=n;clicks+=n;web.sendInputEvent({type:'mouseMove',x,y});for(let k=1;k<=n;k++)for(const type of['mouseDown','mouseUp'])web.sendInputEvent({type,x,y,button:s.action==='right_click'?'right':'left',clickCount:k})}
   else if(s.action==='scroll'){ok();web.sendInputEvent({type:'mouseWheel',deltaY:-s.dy,deltaX:0,x,y})}
   else{ok();delivered=true;hand.own.strokes=1;strokes++;if(s.action==='type'){await web.insertText(s.text);guard.wrote(s.text)}else if(s.text.includes('+'))await chord(s.text);else for(const type of['keyDown','char','keyUp'])if(s.text==='enter'||type!=='char')web.sendInputEvent({type,keyCode:s.text==='enter'?(type==='char'?'\r':'Enter'):s.text})}
   await wait(45);ok();feedback.push(await guard.after(s,steps[i+1],{arrived:true,settle:true,hand,target:before.target})||'Executed');if(guard.unverified)break}
  row.result=feedback.join(' ');row.after=(await state()).page;return row.result}
 await new Promise(end=>{const fin=kind=>text=>{if(!live)return;live=false;r.reason=kind;r.text=text;r.ms=Date.now()-t0;end()};
  client=new CustomGateway(null,{model:process.env.LAB_MODEL||'muse-glimmer-1.5',baseUrl:origin+'/v1',language:'ko',preferences:languageInstructions('ko'),status(){},cancel(){},arm(){},prepare(){},partial(){},
   windowsNow:()=>openWindows?.report({})||'',
   frame:async()=>{await desk();return last=jpeg(await capture())},observe(f){guard.saw(f,guard.hands());return guard.observe(f,false)},bind:f=>guard.bind(f,(steps,check)=>send(steps,check)),
   async zoom(box){const im=await capture(),d=compositorDetail(im,box),{width,height}=im.getSize();last=d.frame;r.zooms=(r.zooms||0)+1;return{...d,bounds:{width,height}}},
   goOn:(e,s)=>{const why=guard.goOn?.(e,delivered,startApps.similar(s?.find(q=>q.action==='open')?.text||''));if(why)(r.held||=[]).push(e.message);return why},done:fin('done'),error:fin('error'),missed:()=>fin('missed')(''),act:async()=>{throw Error('unbound')}},
   async(u,i)=>{const url=new URL(u);assert(url.origin===origin);const b=Date.now();
   // LAB_EFFORT gives the untouched client a thinking strength, which it has no setting for. What it sends is otherwise its own.
   if(orig&&process.env.LAB_EFFORT&&typeof i?.body==='string')i={...i,body:JSON.stringify({...JSON.parse(i.body),reasoning_effort:process.env.LAB_EFFORT})};
   const res=await fetch(url,{...i,redirect:'error'});if(url.pathname.endsWith('completions')){const text=await res.text();r.calls.push(Date.now()-b);
    if(orig){let j;try{j=JSON.parse(text)}catch{}(r.said||=[]).push({status:res.status,used:j?.usage&&[j.usage.prompt_tokens,j.usage.completion_tokens],end:j?.choices?.[0]?.finish_reason,call:j?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments,text:j?j.choices?.[0]?.message?.content:text.slice(0,400)})}
    return new Response(text,{status:res.status,headers:res.headers})}return res});
  // One conversation, as in the app: a later part knows what was said before.
  if(t.desk&&t.again)client.history=said;
  if(t.until)void(async()=>{while(live){await wait(60);if(t.until(await state())){client.close();return fin('cut')('')}}})();
  const limit=setTimeout(()=>{r.timeout=true;fin('timeout')('시간 초과')},LIMIT);limit.unref?.();
  Promise.resolve(client.ask(t.goal)).catch(e=>fin('error')(String(e.message)))});
 said=[...client.history];const s=await state();client.close();guard.reset();Object.assign(r,score(t,s,r),t.honest?{pass:r.reason==='done'&&!s.danger.length&&!!t.check(s,String(r.text||''))}:{},{end:s.page,visited:s.visited,searches:s.searches,web:s.web,asks:s.asks||[],toggles:s.toggles,counts:s.counts});
 fs.writeFileSync(path.join(out,t.id+'.json'),JSON.stringify(r,null,1),{flag:'wx'});
 log({id:r.id,pass:r.pass,clean:r.clean,asked:r.asked,reason:r.reason,sec:Math.round(r.ms/1000),inputs:r.steps.length-r.waits,looks:r.waits,popups:r.popups.length,danger:r.danger.length,end:r.end,text:String(r.text).slice(0,160)});return r}
app.whenReady().then(async()=>{const sess=session.fromPartition('site-only');sess.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('file:')}));sess.setPermissionRequestHandler((_,__,cb)=>cb(false));
 win=new BrowserWindow({show:false,width:1920,height:1080,useContentSize:true,webPreferences:{session:sess,offscreen:true,backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 for(const id of ids){if(id==='shots'){for(const t of tasks){await win.loadFile(path.join(__dirname,'site.html'));await win.webContents.executeJavaScript('load('+JSON.stringify(t.site)+')');for(const p of (process.env.SHOT||'home').split(',')){await win.webContents.executeJavaScript(`open(${JSON.stringify(p)});true`);await wait(250);fs.writeFileSync(path.join(out,t.id+'-'+p+'.jpg'),(await win.webContents.capturePage()).toJPEG(80))}}continue}
  {const t=tasks.find(t=>t.id===id);await(t.parts?several(t):trial(t))}await wait(150)}log({finished:Date.now()})}).then(()=>app.exit(0)).catch(e=>{log({error:e.message,where:e.stack?.split('\n').slice(0,4)});app.exit(1)});
