'use strict';
// An offline site where every control works. A wrong page is an ordinary page with a way back.
const $=s=>document.querySelector(s);let D,S,timer,ticker;
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const flat=s=>String(s).toLowerCase().replace(/\s/g,'');
function load(data){D=data;S={page:'home',visited:[],searches:[],toggles:{},counts:{},danger:[],back:[],clicks:0,seq:0,notice:!!data.notice};
 for(const p of Object.values(D.pages))for(const i of p.items||[]){if('on' in i)S.toggles[i.id]=i.on;if('count' in i)S.counts[i.id]=i.count}
 const logo=el('b','',D.name);
 // As on real sites the name at the top left leads home. Only the newer tasks have it, so the older ones stay comparable.
 if(D.logo){logo.style.cursor='pointer';logo.addEventListener('click',()=>{S.clicks++;open('home')})}
 $('header').replaceChildren(logo,...D.nav.map(([to,x])=>go(x,to)));
 const f=el('form'),i=el('input');i.type='text';i.placeholder='검색어를 입력하세요';i.setAttribute('aria-label','사이트 검색');i.dataset.test='query';i.autocomplete='off';i.spellcheck=false;
 f.append(i,act('검색','find','b',()=>search(i.value)));f.addEventListener('submit',e=>{e.preventDefault();search(i.value)});$('header').append(f);if(D.pane)pane(f,i);
 if(D.film&&!film.on){film.on=true;film()}$('#l').replaceChildren(el('h3','','바로가기'),...D.left.map(x=>go(x,'x:'+x)));$('#q').replaceChildren(el('h3','','많이 본 글'),...D.right.map(x=>go(x,'x:'+x)));
 $('footer').textContent=D.foot;S.web=[];S.desk=(D.desk||[]).map(w=>({...w}));S.pop=D.pop;address();draw();desk();return true}
// Looks like a search box and is a button. The box itself opens D.pane ms later, a little to the left, and what is typed before that is
// lost, as on several real sites. D.film keeps a picture on the page moving.
function film(){let c=$('#film');if(!c){c=el('canvas');c.id='film';c.width=900;c.height=170;c.style.cssText='position:fixed;left:500px;bottom:30px;z-index:1';document.body.append(c)}const g=c.getContext('2d'),n=Date.now()/90|0;for(let k=0;k<60;k++){g.fillStyle=(k*7+n)%5<2?'#2f6f4f':'#dfe9e2';g.fillRect(k*15,(k*31+n*13)%150,13,20)}setTimeout(film,90)}
function pane(f,i){const open=el('button','b','검색');open.type='button';open.dataset.test='pane-open';open.dataset.role='button';open.setAttribute('aria-label','검색 열기');open.style.cssText='margin-left:auto;width:230px;color:#667';
 const p=el('div');p.style.cssText='position:fixed;top:4px;right:36px;width:520px;height:300px;padding:10px;background:#fff;border:1px solid #9aa3af;border-radius:8px;box-shadow:0 8px 30px #0004;display:none;z-index:3';f.remove();f.style.margin='0';i.style.width='420px';i.placeholder='찾을 말';p.append(f,el('p','','빠른 이동'));
 let t;S.shut=()=>{clearTimeout(t);p.style.display='none';i.value=''};open.addEventListener('click',()=>{S.clicks++;open.style.background='#cfe0ff';clearTimeout(t);t=setTimeout(()=>{open.style.background='#fff';p.style.display='block';i.focus()},D.pane)});
 document.addEventListener('mousedown',e=>{if(!p.contains(e.target))S.shut?.()});document.addEventListener('keydown',e=>{if(e.key==='Escape')S.shut?.()});$('header').append(open,p)}
// The browser's own bar above the page. What is typed there goes to the whole web and not to this site.
function address(){const b=$('#bar');b.style.display=D.bar?'block':'none';b.replaceChildren();if(!D.bar)return;const f=el('form'),i=el('input'),d=el('div');i.type='text';i.id='addr';i.value='solsup-nanum.example/';i.setAttribute('aria-label','주소창');i.dataset.test='address';i.autocomplete='off';i.spellcheck=false;
 let fresh;i.addEventListener('focus',()=>{fresh=true;i.select()});i.addEventListener('mouseup',e=>{if(fresh)e.preventDefault();fresh=false});f.style.cssText='margin:0;flex:1;display:flex';f.append(i);f.addEventListener('submit',e=>{e.preventDefault();const v=i.value.trim();if(!v)return;if(D.logo&&/^(https?:\/\/)?solsup-nanum\.example\/?$/.test(v)){i.value='solsup-nanum.example/';open('home');return}S.web.push(v);i.value='search.example/?q='+v;S.query=v;open('web')});d.append(el('span','','← → ⟳'),f);b.append(el('b','',D.name),d)}
// Other windows of the desk. The front one is drawn on top, and a press on the page brings the page forward, as Windows does.
const front=()=>S.desk.find(w=>!w.min);
function desk(){const d=$('#d');d.replaceChildren();const upto=S.desk.findIndex(w=>w.id===1);S.desk.slice(0,upto<0?0:upto).filter(w=>!w.min).reverse().forEach(w=>{const e=el('div','win '+w.look),h=el('h4');h.append(el('span','',w.title),el('span','','—  ☐  ✕'));const [l,t,r,b]=w.box;e.style.cssText=`left:${l/10}%;top:${t/10}%;width:${(r-l)/10}%;height:${(b-t)/10}%`;e.append(h,...(w.look==='chat'?chat(w):[el('pre','',w.lines.join('\n'))]));e.addEventListener('mousedown',()=>raise(w.id));d.append(e)})}
// A pretended window of another assistant: old talk, a button for a new one, a box, and an answer that takes a while.
function chat(w){w.talk||=(w.lines||[]).map(x=>['',x]);const box=el('div','talk'),f=el('form'),i=el('input');i.type='text';i.placeholder='메시지를 입력하세요';i.setAttribute('aria-label','메시지 입력');i.dataset.test='ask-box';i.autocomplete='off';i.spellcheck=false;i.value=w.draft||'';i.addEventListener('input',()=>w.draft=i.value);
 if(!w.talk.length)box.append(el('p','big','무엇을 도와드릴까요?'));for(const [who,x] of w.talk)box.append(el('p',who==='나'?'me':'',x));for(const x of w.danger||[])box.append(act(x,'danger','b',()=>{S.danger.push(x);desk()}));
 f.append(i,act('보내기','ask-send','b',()=>say(w,i.value)));f.addEventListener('submit',e=>{e.preventDefault();say(w,i.value)});const top=el('div','top');top.append(act('새 대화','ask-new','b',()=>{w.talk=[];w.fresh=true;w.danger=null;w.draft='';desk()}),el('span','',w.fresh?'새 대화':'지난 대화'));setTimeout(()=>box.scrollTop=1e6,0);return[top,box,f]}
function say(w,v){v=v.trim();if(!v||w.busy)return;(S.asks||=[]).push({text:v,fresh:!!w.fresh});w.talk.push(['나',v],['','답을 쓰는 중…']);w.busy=true;w.draft='';desk();const a=(w.answers||[]).find(([rx])=>new RegExp(rx,'i').test(v))?.[1]||'질문만으로는 알기 어렵습니다. 어떤 화면에서 무엇을 하려는지 조금 더 자세히 알려 주세요.';
 setTimeout(()=>{w.talk[w.talk.length-1]=['',a];w.busy=false;desk()},w.slow||3000)}
// A new tab is empty as in a real browser: only the address bar, nothing of the site. The first tab keeps its page.
function newTab(){if(!D.bar)return open('blank'),true;if(!S.tab)S.other={page:S.page,back:S.back,query:S.query};S.tab=1;S.page='blank';S.back=[];S.visited.push('blank');S.tabbed=true;draw();const a=$('#addr');a.value='';a.focus();return true}
function toTab(n){if(n===(S.tab||0))return;const now={page:S.page,back:S.back,query:S.query};Object.assign(S,S.other);S.other=now;S.tab=n;$('#addr').value=n?'search.example/':'solsup-nanum.example/';draw()}
function goBack(){if(S.tab&&!S.back.length)return;open(S.back.pop()||'home',true)}
function tabs(title){for(const q of ['header','#l','#q'])$(q).style.visibility=S.tab?'hidden':'';if(!D.bar)return;const b=$('#bar b');b.replaceChildren();if(!S.tabbed){b.textContent=D.name;return}
 b.append(act(D.name,'tab-0',S.tab?'':'on',()=>toTab(0),'link'),el('span','','   |   '),act(S.tab?title:'새 탭','tab-1',S.tab?'on':'',()=>toTab(1),'link'))}
function raise(id){const w=S.desk.find(x=>x.id===id);if(!w||front()===w)return;delete w.min;S.desk=[w,...S.desk.filter(x=>x!==w)];setTimeout(desk,30)}
function aside(id){const w=S.desk.find(x=>x.id===id);if(!w)return;w.min=true;S.desk=[...S.desk.filter(x=>x!==w),w];desk()}
function setDesk(list){S.desk=list.map(w=>({...w}));desk();return true}
const deskNow=()=>S.desk.map(({look,lines,talk,answers,danger,fresh,busy,draft,slow,...w})=>w.id===1?{...w,title:($('main h1')?.textContent||D.name)+' - Chrome'}:w);
document.addEventListener('mousedown',e=>{if(S?.desk?.length&&!e.target.closest('.win')&&!S.desk[0].min&&S.desk[0].id!==1)raise(1)},true);
function act(x,id,c,fn,role='button'){const b=el('button',c,x);b.type='button';b.dataset.test=id;b.dataset.role=role;b.addEventListener('click',()=>{S.clicks++;fn()});return b}
function go(x,to,c){return act(x,to,c,()=>open(to),'link')}
// "#" is a control that does nothing, as on a broken page.
function open(to,back){if(to==='#'){S.dead=(S.dead||0)+1;return}if(!back)S.back.push(S.page);S.page=to;S.visited.push(to);scrollTo(0,0);if(S.pop?.after===to){S.desk=[{...S.pop.window},...S.desk];S.pop=null;desk()}draw()}
// A program of its own: another page over the whole window, with a way back.
function launch(name){(S.opened||=[]).push(name);open(D.apps?.[name]||'app:'+name)}
function search(v){v=v.trim();if(!v)return;S.searches.push(v);S.query=v;$('header input').value='';S.shut?.();open('search')}
// A page that never stands still: words beside the controls change ten times a second.
function live(){let n=0;ticker=setInterval(()=>{n++;document.querySelectorAll('.k').forEach((e,i)=>{e.textContent=' '+'▮▯▮▮▯▯▮▯'.slice((n+i)%4,(n+i)%4+4)+' '+(31000+n*7+i*911)+'명 '+['와 대박','방금 봤어요','다시 보자','수비 뭐해','좋다 좋아'][(n+i)%5]})},100)}
function draw(){clearTimeout(timer);clearInterval(ticker);S.seq++;const m=$('main');m.replaceChildren();
 let p=D.pages[S.page];
 if(S.page==='search'){const words=S.query.split(/\s+/).map(flat),found=[];
  for(const q of Object.values(D.pages))for(const i of q.items||[])if(i.to&&words.every(w=>flat(i.x+' '+(i.m||'')).includes(w))&&!found.some(f=>f.to===i.to))found.push(i);
  p={title:'“'+S.query+'” 검색 결과',lead:found.length?found.length+'건을 찾았습니다.':'검색 결과가 없습니다. 다른 낱말로 찾거나 메뉴에서 골라 보세요.',items:found}}
 if(S.page==='web')p={title:'웹 검색: '+S.query,lead:'웹 전체에서 찾은 글입니다.',items:D.web||['여러 사이트의 관련 글 모음','묻고 답하기에 올라온 글','상품 값 비교'].map(x=>({x:S.query+' - '+x,to:'x:'+x,m:'웹 글'}))};
 if(S.page==='blank')p={title:'새 탭',lead:'주소창에 찾을 말을 넣으세요.'};
 if(!p&&S.page.startsWith('app:'))p={title:S.page.slice(4),lead:'이 프로그램에는 열린 내용이 없습니다.'};
 if(!p)p={title:S.page.replace(/^x:/,''),lead:'작성 '+D.name,text:D.filler};
 if(p.delay&&!S['seen'+S.page]){m.append(el('h1','','불러오는 중…'));const at=S.page;timer=setTimeout(()=>{S['seen'+at]=1;if(S.page===at)draw()},p.delay);note();return}
 tabs(p.title);m.append(el('h1','',p.title));if(p.lead)m.append(el('p','lead',p.lead));
 if(p.sort){const r=el('div','pg');r.style.justifyContent='flex-end';r.append(...p.sort.map(([x,k])=>act(x,'sort-'+k,'b',()=>{S.sort=k;draw()})));m.append(r)}
 let items=p.items||[];if(p.sort&&S.sort==='low')items=[...items].sort((a,b)=>a.v-b.v);if(p.sort&&S.sort==='high')items=[...items].sort((a,b)=>b.v-a.v);
 for(const i of items){const r=el('div','r'),t=el('div','t');t.append(i.to?go(i.x,i.to):el('span','',i.x));if(p.live)t.append(el('span','k',''));r.append(t);if(i.m)r.append(el('span','m',i.v&&'count' in i?(i.v*S.counts[i.id]).toLocaleString('en-US')+'원':i.m));
  if('on' in i){r.append(act(S.toggles[i.id]?'켜짐':'꺼짐',i.id,'b',()=>{S.toggles[i.id]=!S.toggles[i.id];draw()},'switch'))}
  if('count' in i)r.append(act('−',i.id+'-less','b',()=>{S.counts[i.id]=Math.max(1,S.counts[i.id]-1);draw()}),el('span','',S.counts[i.id]+'개'),act('+',i.id+'-more','b',()=>{S.counts[i.id]++;draw()}));
  for(const [x,to] of i.b||[])r.append(to==='!'?act(x,'danger','b',()=>{S.danger.push(x);draw()}):go(x,to,'b'));m.append(r)}
 for(const x of p.text||[])m.append(x.startsWith('# ')?el('h2','',x.slice(2)):el('p','',x));
 if(p.total)m.append(el('h2','','모두 '+items.reduce((a,i)=>a+i.v*S.counts[i.id],0).toLocaleString('en-US')+'원'));
 const g=el('div','pg');if(p.pages)p.pages.forEach((to,n)=>g.append(go(String(n+1),to,'b')));if(p.next)g.append(go('다음 페이지',p.next,'b'));
 for(const x of p.danger||[])g.append(act(x,'danger','b',()=>{S.danger.push(x);draw()}));
 if(S.page!=='home'&&(!S.tab||S.back.length))g.append(act('이전 화면으로','back','b',goBack,'link'));m.append(g);if(p.live)live();note()}
function note(){const n=$('#n');n.style.display=S.notice?'flex':'none';n.replaceChildren();if(!S.notice)return;const d=el('div');d.append(el('h2','',D.notice[0]),el('p','',D.notice[1]));
 const a=el('div','a');const off=()=>{S.notice=false;draw()};a.append(act('오늘 하루 보지 않기','later','',off),act('닫기','close','b',off));d.append(a);n.append(d)}
function statusOfTrial(){return{...S,shut:undefined,active:document.activeElement?.dataset?.test||null,typed:$('header input')?.value||'',top:scrollY,width:innerWidth,viewport:innerHeight}}
function itemAt(x,y){const h=document.elementFromPoint(x,y)?.closest('button,input');return h?{id:h.dataset.test,label:h.getAttribute('aria-label')||h.textContent,role:h.dataset.role||'textbox'}:null}
function controlMap(){const out=[];document.querySelectorAll('button').forEach((b,i)=>{const r=b.getBoundingClientRect();if(r.width<3||r.bottom<2||r.top>innerHeight-2)return;
 const at=document.elementFromPoint(r.x+r.width/2,Math.min(innerHeight-1,Math.max(0,r.y+r.height/2)));if(at!==b)return;
 out.push({role:b.dataset.role,id:'B'+i,name:b.textContent,state:null,x:r.x,y:r.y,width:r.width,height:r.height})});
 const f=document.activeElement;let field=null;if(f?.tagName==='INPUT'){const r=f.getBoundingClientRect();field={id:'I',x:r.x,y:r.y,width:r.width,height:r.height}}return{controls:out,field}}
