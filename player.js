// The exported document carries only this performance, the original pages
// (if available), rendered SVG notation and a small Web Audio player.
async function exportPlayer(){
  if(!sc.parts.some(p=>p.items.length)){stat('Open a score before exporting a player.');return;}
  if(rec.on)stopRec();
  const button=$('htmlBtn');
  button.disabled=true;
  try{
    const name=fileBase()+' - Player.html';
    const html=await withProgress('Preparing player',async job=>{
      await job.step(.05,'Preparing the music');
      const timeline=buildTimeline(0);
      if(!timeline.ev.some(e=>e.m!=null&&!e.q))throw new Error('There are no notes to play.');
      const parts=sc.parts.map(({name,sound,vol,pan,mute,solo},pi)=>
        ({name,sound,vol,pan,mute:!!mute,solo:!!solo,colour:colOfPart(pi).paper}));
      const data={title:$('title').value.trim()||'Score',parts,bpm:sc.bpm,reverb:sc.reverb,
        tpq:TPQ,transpose:sc.tr||0,total:timeline.total,events:timeline.ev,
        original:!!paper.key&&$('paperView').value!=='notes'};
      await job.step(.2,'Setting the full score');
      const staging=document.createElement('div');
      staging.style.cssText='position:fixed;left:-5000px;top:0;width:1280px;visibility:hidden;color:#000';
      document.body.append(staging);
      let notation;
      try{
        drawFullScore(staging,true);
        if(!staging.querySelector('svg'))throw new Error('Could not draw this score.');
        notation=staging.innerHTML;
      }finally{staging.remove();}
      await job.step(.65,'Including the original pages');
      const pages=await paper.exportPages();
      const original=pages?.length?playerPages(pages):'';
      await job.step(.9,'Packaging offline playback');
      return playerDocument(data,notation,original);
    });
    await saveFile(name,html,'text/html','Player saved. Open the HTML file in a browser and press Play.');
  }catch(err){console.error(err);stat('Could not export the player. '+err.message);}
  finally{button.disabled=false;}
}

function playerPages(pages){
  const root=document.createElement('div');
  const targets=pages.map(({image,W,H,lines},j)=>{
    const page=document.createElement('div'),img=new Image();
    page.className='page';page.style.aspectRatio=Number(W)+'/'+Number(H);
    img.alt='Score page '+(j+1);img.loading='lazy';img.src=image;
    page.append(img);root.append(page);
    // Follow a complete system, just as in the converter. Centring on
    // the first singer alone can leave the bass below the viewport.
    return lines.map((line,i)=>{
      const prev=lines[i-1],next=lines[i+1];
      const top=Math.max(line.top-4*line.p,prev?(prev.bot+line.top)/2:0);
      const bottom=Math.min(line.bot+4*line.p,next?(line.bot+next.top)/2:H);
      const svg=document.createElementNS(SVGNS,'svg');
      svg.setAttribute('viewBox',[0,top,Number(W),bottom-top].join(' '));
      svg.setAttribute('preserveAspectRatio','none');
      svg.style.top=100*top/H+'%';svg.style.height=100*(bottom-top)/H+'%';
      page.append(svg);
      return {...line,svg};
    });
  });
  sc.parts.forEach((part,pi)=>{
    [part.items,part.v2||[]].forEach((items,v)=>{
      let line;
      items.forEach((it,i)=>{
        const page=targets[it.sheet];
        if(!page)return;
        if(it.bar!=null)line=page.find(l=>l.sys===Number(String(it.bar).split('.')[1]));
        if(!line||it.m==null||!Array.isArray(it.ink))return;
        for(const pt of it.ink){
          if(!Array.isArray(pt)||pt.length!==2||!pt.every(Number.isFinite))continue;
          const n=document.createElementNS(SVGNS,'ellipse');
          n.dataset.note=[pi,v,i].join('-');
          for(const [k,x] of Object.entries({cx:pt[0],cy:pt[1],rx:line.p,ry:line.p*.82}))
            n.setAttribute(k,x);
          line.svg.append(n);
        }
      });
    });
  });
  return root.innerHTML;
}

// Copy the same oscillator, instrument and room definitions used by the
// converter. No script fetches are needed, even when exporting from file://.
function playerDocument(data,notation,original){
  const json=x=>JSON.stringify(x).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  const engine=[pulseWave,harmonicWave,noiseBuf,roomImpulse,setReverb,audioOut,voice,setSession,silentWavUrl,wakeAudio].join('\n');
  const code=[
    "'use strict';",
    'const sc='+json(data)+', INST='+json(INST)+', SOUNDS='+json(SOUNDS)+';',
    'const toneCutoff='+toneCutoff+', rec={on:false};',
    "const IOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);",
    'let ac=null, master=null, wet=null, dry=null, silentEl=null, audioWoken=false;',
    'function audioCtx(){if(!ac)ac=new (window.AudioContext||window.webkitAudioContext)();if(ac.state!=="running")ac.resume();return ac;}',
    engine, soundOptions.toString(), '('+runPlayer+')();'
  ].join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src blob: data:; base-uri 'none'; form-action 'none'">
<title>${esc(data.title)} · Score player</title>
<style>
*{box-sizing:border-box}
body{margin:0;display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden;color:#162941;background:#e7ecf1;font:15px/1.4 system-ui,sans-serif;--blue:#215bd8}
header{background:#14253c;color:#fff;box-shadow:0 2px 8px #0f172a30;z-index:1}
.wrap{width:min(100%,1320px);margin:auto;padding:14px 24px}
.row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
h1{font:600 clamp(20px,2vw,28px)/1.15 Georgia,serif;margin:0 auto 0 0;min-width:0;overflow-wrap:anywhere}
button,select,input{font:inherit;accent-color:#81bfff;cursor:pointer}
button,select,input[type=number]{border:1px solid #50617a;background:#253952;color:white;border-radius:7px;padding:7px 11px;font-size:14px}
option,optgroup{background:white;color:#14253c}
button:hover,select:hover{border-color:#aec7eb}
button[aria-pressed=true]{background:#d4e6ff;color:#163a75;border-color:#d4e6ff}
#play{background:#326dea;font-weight:650;border-color:#6194ff;width:96px}
#play:hover{background:var(--blue)}
#seek{flex:1;min-width:70px;margin:0}
#clock{font-variant-numeric:tabular-nums;color:#d3e2f5;font-size:13px}
.transport{margin-top:14px}
label{display:flex;align-items:center;gap:6px;font-size:14px;color:#d3e2f5}
#tempo{width:68px;background:white;color:#14253c;cursor:text}
#mix{overflow:auto;max-height:36vh;flex-shrink:0;background:#fff;border-bottom:1px solid #bbc8db}
#mix .wrap{padding-block:8px}
.channel{padding:7px 0}
.channel+.channel{border-top:1px solid #e3e9ef}
.channel strong{flex:1;min-width:130px;overflow-wrap:anywhere}
.channel select,.channel button{background:white;border-color:#c6d1e0;color:#17283e}
.channel button[aria-pressed=true]{background:#215bd8;color:white}
.channel input{accent-color:var(--blue);width:120px}
.channel select{width:180px}
main{overflow:auto;flex:1;min-height:0;scroll-padding:24px}
#music{width:var(--zoom,100%);min-width:680px;max-width:calc(1320px * var(--scale,1));margin:16px auto}
#score,.page{background:white;box-shadow:0 2px 9px #14253c1c;color:black}
#score{padding:12px}
#score svg{display:block;overflow:visible}
.page{position:relative;margin-bottom:14px}
.page img,.page svg{position:absolute;inset:0;width:100%;height:100%}
[data-note]{cursor:pointer}
.page ellipse{fill:transparent;pointer-events:all}
.page ellipse.active,.page ellipse:hover{fill:var(--part);fill-opacity:.38;stroke:var(--part);stroke-width:2.5px;vector-effect:non-scaling-stroke}
#score .active path,#score [data-note]:hover path{fill:var(--part)!important;stroke:var(--part)!important}
#score .active{filter:drop-shadow(0 0 4px #ffcf19)}
.pnm{cursor:default!important}
#message:not(:empty){padding:6px 16px;color:#752100;background:#ffeed9}
@media(max-width:760px){
 .wrap{padding:10px}.row{gap:6px}h1{flex-basis:100%;margin-bottom:3px}
 button,select,input[type=number]{padding:7px 8px;font-size:13px}
 #music{margin:5px auto;min-width:0;max-width:none}
 #play{width:78px}.transport{margin-top:9px}
 .channel select{width:138px}.channel input{width:90px}
}
@media print{header,#mix,#message{display:none}body,main{height:auto;display:block;overflow:visible;background:white}#music{min-width:0;width:100%;margin:0}.page{box-shadow:none;break-after:page}.page svg{display:none}#score>div{break-inside:avoid}}
</style>
</head>
<body>
<header><div class="wrap">
  <div class="row">
    <h1>${esc(data.title)}</h1>
    ${original?'<select id="view" aria-label="Score view"><option value="pages">Original pages</option><option value="score">Notation</option></select>':''}
    <select id="zoom" aria-label="Zoom"><option value="1">Fit width</option><option value="1.25">125%</option><option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option></select>
    <button id="follow" aria-pressed="true">Follow</button>
    <button id="parts" aria-expanded="false" aria-controls="mix">Parts (${data.parts.length})</button>
  </div>
  <div class="row transport">
    <button id="play">▶ Play</button>
    <button id="rewind" title="Return to the start" aria-label="Return to the start">↤</button>
    <input type="range" id="seek" min="0" step="any" value="0" aria-label="Playback position">
    <span id="clock"></span>
    <label>Tempo <input id="tempo" type="number" min="30" max="240" aria-label="Tempo in quarter notes per minute"></label>
  </div>
</div></header>
<section id="mix" hidden><div class="wrap"><div id="channels"></div><button id="all">Everyone</button></div></section>
<div id="message" role="status"></div>
<main><div id="music">
  <div id="pages" ${data.original?'':'hidden'}>${original}</div>
  <div id="score" ${data.original?'hidden':''}>${notation}</div>
</div></main>
<script>${code}<\/script>
</body>
</html>`;
}

// This function runs inside the recipient's HTML document. The score, audio
// functions and instrument definitions above are its only dependencies.
function runPlayer(){
  const $=id=>document.getElementById(id),parts=sc.parts,events=sc.events;
  const byNote=new Map(),firstTime=new Map(),channels=[];
  const key=e=>[e.pi,e.second?1:0,e.i].join('-');
  const pitched=e=>e.m!=null&&(!e.x||e.second);
  for(const e of events)if(pitched(e)&&!firstTime.has(key(e)))firstTime.set(key(e),e.at);
  for(const n of document.querySelectorAll('[data-note]')){
    const id=n.dataset.note;
    if(!byNote.has(id))byNote.set(id,[]);
    byNote.get(id).push(n);
    n.style.setProperty('--part',parts[+id.split('-')[0]].colour);
  }
  const visibleNode=id=>byNote.get(id)?.find(n=>!n.closest('[hidden]'));
  let position=0,session=null,follow=true,lastLine=null,scrubbing=false;
  const active=new Set();
  const secondsPerTick=()=>60/sc.bpm/sc.tpq;
  const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  const heard=p=>(parts.some(q=>q.solo)?p.solo:!p.mute)&&p.vol>0;
  $('seek').max=sc.total;
  $('tempo').value=sc.bpm;
  function update(){
    if(!scrubbing)$('seek').value=position;
    $('clock').textContent=clock((scrubbing?+$('seek').value:position)*secondsPerTick())+' / '+clock(sc.total*secondsPerTick());
    $('play').textContent=session?'Ⅱ Pause':'▶ Play';
    $('message').textContent=parts.some(heard)?'':'All parts are silent. Open Parts to change the mix.';
  }
  function light(e,on){
    for(const n of byNote.get(key(e))||[])n.classList.toggle('active',on&&heard(parts[e.pi]));
  }
  function show(e){
    const node=visibleNode(key(e));
    if(!node)return;
    const line=node.closest('svg'),pane=document.querySelector('main');
    const b=pane.getBoundingClientRect(),r=node.getBoundingClientRect();
    const area=line.getBoundingClientRect();
    if(lastLine!==line&&area.height<b.height-12){
      if(area.top<b.top||area.bottom>b.bottom)pane.scrollTop+=area.top-b.top-6;
    }else if(r.top<b.top||r.bottom>b.bottom){
      pane.scrollTop+=r.top-b.top-b.height*.45;
    }
    if(r.left<b.left||r.right>b.right)pane.scrollLeft+=r.left-b.left-b.width*.2;
    lastLine=line;
  }
  function reveal(){
    lastLine=null;
    const e=events.find(e=>pitched(e)&&e.at+e.span>position&&visibleNode(key(e)));
    if(e)show(e);
  }
  function mix(){
    parts.forEach((p,i)=>{
      channels[i].mute.setAttribute('aria-pressed',p.mute);
      channels[i].solo.setAttribute('aria-pressed',p.solo);
      if(session)session.buses[i].gain.setTargetAtTime(heard(p)?p.vol:0,ac.currentTime,.02);
    });
    for(const e of active)light(e,true);
    update();
  }
  parts.forEach((p,i)=>{
    const row=document.createElement('div');row.className='row channel';
    const title=document.createElement('strong');title.textContent=p.name;title.style.color=p.colour;
    const select=document.createElement('select');select.setAttribute('aria-label',p.name+' sound');
    soundOptions(select,p.sound);
    select.onchange=()=>{p.sound=select.value;};
    const volume=document.createElement('input');volume.type='range';volume.min=0;volume.max=1;
    volume.step=.01;volume.value=p.vol;volume.setAttribute('aria-label',p.name+' volume');
    volume.oninput=()=>{p.vol=+volume.value;mix();};
    const toggle=(name,k)=>{
      const b=document.createElement('button');b.textContent=name;b.setAttribute('aria-label',name+' '+p.name);
      b.onclick=()=>{p[k]=!p[k];if(p[k])p[k==='mute'?'solo':'mute']=false;mix();};
      return b;
    };
    const mute=toggle('Mute','mute'),solo=toggle('Solo','solo');
    row.append(title,select,volume,mute,solo);
    channels.push({mute,solo});
    $('channels').append(row);
  });
  $('parts').onclick=()=>{
    $('mix').hidden=!$('mix').hidden;
    $('parts').setAttribute('aria-expanded',!$('mix').hidden);
    $('parts').setAttribute('aria-pressed',!$('mix').hidden);
    if(session&&follow)reveal();
  };
  $('all').onclick=()=>{for(const p of parts)p.mute=p.solo=false;mix();};

  function pause(){
    if(!session)return;
    const s=session;
    position=Math.min(sc.total,Math.max(position,(ac.currentTime-s.zero)/s.per));
    clearInterval(s.timer);
    s.out.gain.setTargetAtTime(0,ac.currentTime,.015);
    setTimeout(()=>s.out.disconnect(),180);
    for(const e of active)light(e,false);
    active.clear();
    session=null;update();
  }
  function start(){
    if(session)return;
    try{
      wakeAudio();
      if(position>=sc.total)position=0;
      const target=audioOut(),out=ac.createGain();
      out.connect(target);
      const buses=parts.map(p=>{
        const g=ac.createGain(),pan=ac.createStereoPanner();
        pan.pan.value=p.pan;g.gain.value=heard(p)?p.vol:0;
        g.connect(pan).connect(out);
        return g;
      });
      const per=secondsPerTick(),zero=ac.currentTime+.06-position*per;
      const s=session={zero,per,buses,out};
      let queued=0,shown=0;
      function pump(){
        const now=ac.currentTime;
        position=Math.min(sc.total,Math.max(position,(now-zero)/per));
        while(queued<events.length && zero+events[queued].at*per<=now+.36){
          const e=events[queued++];
          if(e.m==null||e.q)continue;
          const end=zero+(e.at+e.d*(e.st?.5:.97))*per;
          const begin=Math.max(now,zero+Math.max(position,e.at)*per);
          if(end-begin>.003)voice(e.m+sc.transpose,begin,end-begin,parts[e.pi].sound,buses[e.pi],e.v);
        }
        for(const e of active)if(e.at+e.span*(e.st?.5:1)<=position){light(e,false);active.delete(e);}
        let next=null;
        while(shown<events.length&&events[shown].at<=position){
          const e=events[shown++];
          if(!pitched(e)||e.at+e.span*(e.st?.5:1)<=position)continue;
          active.add(e);light(e,true);
          if(follow&&visibleNode(key(e))&&(!next||e.pi<next.pi))next=e;
        }
        if(next)show(next);
        if(position>=sc.total){pause();position=0;}
        update();
      }
      s.timer=setInterval(pump,40);pump();
    }catch(err){
      pause();
      $('message').textContent='Could not play audio. Open the file in a browser with Web Audio enabled.';
      console.error(err);
    }
  }
  function seek(t){
    const resume=!!session;
    pause();position=Math.min(sc.total,Math.max(0,t));
    if(position===0){const pane=document.querySelector('main');pane.scrollTop=pane.scrollLeft=0;}
    else reveal();
    update();if(resume)start();
  }
  $('play').onclick=()=>session?pause():start();
  $('rewind').onclick=()=>seek(0);
  $('seek').oninput=()=>{scrubbing=true;$('clock').textContent=clock(+$('seek').value*secondsPerTick())+' / '+clock(sc.total*secondsPerTick());};
  $('seek').onchange=()=>{scrubbing=false;seek(+$('seek').value);};
  $('seek').onpointercancel=()=>{scrubbing=false;update();};
  $('tempo').onchange=()=>{
    const resume=!!session;
    pause();sc.bpm=Math.max(30,Math.min(240,Math.round(+$('tempo').value||sc.bpm)));
    $('tempo').value=sc.bpm;
    update();if(resume)start();
  };
  function setFollow(on){
    follow=on;$('follow').setAttribute('aria-pressed',on);
    if(on)reveal();
  }
  $('follow').onclick=()=>setFollow(!follow);
  for(const event of ['wheel','touchmove'])document.querySelector('main').addEventListener(event,()=>{
    if(session&&follow)setFollow(false);
  },{passive:true});
  $('music').onclick=ev=>{
    const id=ev.target.closest('[data-note]')?.dataset.note;
    if(firstTime.has(id))seek(firstTime.get(id));
  };
  if($('view')){
    $('view').value=sc.original?'pages':'score';
    $('view').onchange=()=>{
      $('pages').hidden=$('view').value!=='pages';
      $('score').hidden=!$('pages').hidden;
      reveal();
    };
  }
  $('zoom').onchange=()=>{
    $('music').style.setProperty('--zoom',+$('zoom').value*100+'%');
    $('music').style.setProperty('--scale',$('zoom').value);
    reveal();
  };
  addEventListener('keydown',e=>{
    if(e.code==='Space'&&!e.repeat&&!e.target.closest('button,select,input')){
      e.preventDefault();$('play').click();
    }
  });
  addEventListener('pagehide',()=>{pause();silentEl?.pause();});
  mix();
}
