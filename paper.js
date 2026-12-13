// A page image never changes. Note anchors use the scanner's pixel coordinates,
// so they scale with the page even after the editable score has reflowed.
const paper = (() => {
  const colours = ['#0061cf','#bc2167','#00775e','#7038bb','#ba4a00','#007b9e','#8b4040','#52680e'];
  const colour = (pi,base) => ({...base,paper:colours[pi%colours.length]});
  let sheets=[], maps=[], key=null, review=-1, findings=[], checking=null;
  const mode=()=>sheets.length ? $('paperView').value : 'notes';
  const only=()=>mode()==='paper';
  const svgNode=(name,attrs)=>{
    const n=document.createElementNS('http://www.w3.org/2000/svg',name);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    return n;
  };
  // Cache one document per browser. An explicit Save embeds its pages, so the
  // saved file can be used on a second computer without this cache.
  function cache(data){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('score-converter-pages',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('pages');
      req.onerror=reject;
      req.onsuccess=()=>{
        const db=req.result,tx=db.transaction('pages',data?'readwrite':'readonly');
        const store=tx.objectStore('pages');
        const job=data?store.put(data,'current'):store.get('current');
        tx.oncomplete=()=>{db.close();resolve(job.result);};
        tx.onabort=()=>{db.close();reject(tx.error);};
      };
    });
  }
  function clear(){
    sheets.forEach(s=>URL.revokeObjectURL(s.url));
    sheets=[];maps=[];key=null;review=-1;findings=[];checking=null;
    $("paperAudit").textContent="Check scan";
    $('paperPane').replaceChildren();
  }
  function install(pages){
    sheets=pages.map(s=>({...s,url:URL.createObjectURL(s.blob)}));
    $('paperView').value='paper';
    $('paperZoom').value='1';
    $('paperDetected').checked=false;
    drawRecording();
    $('paperPane').scrollTop=$('paperPane').scrollLeft=$('scoreBox').scrollTop=0;
  }
  function remember(pages){
    key=Date.now()+'-'+Math.random();
    cache({key,pages}).catch(()=>{});
  }
  function attach(list,fresh,old){
    const pages=fresh?[]:sheets.map(({url,...s})=>s);
    clear();
    const ids=new Map();
    for(const {page,blob} of list){
      if(!blob)continue;
      const {no,W,H,staves}=page, lines=[];
      for(const staff of staves){
        const {sys,top,bot,p,left,right}=staff;
        if(lines.at(-1)?.sys===sys)lines.at(-1).bot=bot;
        else lines.push({sys,top,bot,p,left,right});
      }
      ids.set(no,pages.length);
      pages.push({no,W,H,lines,blob,heads:headsOf(page,W,H)});
    }
    for(const part of sc.parts)for(const items of [part.items,part.v2||[]]){
      let sheet;
      for(const it of items){
        if(old.has(it)||it.sheet!=null)continue;
        if(it.bar!=null)sheet=ids.get(+it.bar.split('.')[0]);
        if(sheet!=null&&(it.bar!=null||it.ink?.length))it.sheet=sheet;
      }
    }
    remember(pages);install(pages);
  }
  const exportPages=()=>sheets.length?Promise.all(sheets.map(({blob,url,...meta})=>new Promise((res,rej)=>{
    const reader=new FileReader();
    reader.onload=()=>res({...meta,image:reader.result});
    reader.onerror=rej;reader.readAsDataURL(blob);
  }))):undefined;
  async function restore(d,local){
    sc.badBars=Array.isArray(d.badBars)?d.badBars.filter(Number.isInteger):[];
    let pages;
    if(Array.isArray(d.original)&&d.original.length){
      if(!d.original.every(s=>typeof s.image==='string'&&s.image.startsWith('data:image/jpeg;base64,')))return;
      pages=d.original.map(({no,W,H,lines,image,heads})=>{
        const bytes=Uint8Array.from(atob(image.split(',')[1]),c=>c.charCodeAt(0));
        return {no,W,H,lines,heads,blob:new Blob([bytes],{type:'image/jpeg'})};
      });
    }else if(local&&d.pageKey){
      const parts=sc.parts,stored=await cache().catch(()=>null);
      if(stored?.key!==d.pageKey||sc.parts!==parts||key)return;
      pages=stored.pages;
    }
    if(!pages?.every(s=>s.W>0&&s.H>0&&Array.isArray(s.lines)&&s.lines.every(l=>l?.p>0)))return;
    remember(pages);install(pages);
  }
  function prepare(){
    const notes=mode()==='notes';
    $('workspace').classList.toggle('compare',mode()==='compare');
    $('paperControls').hidden=!sheets.length;
    $('paperPane').hidden=$('paperZoom').hidden=$('paperCheck').hidden=notes;
    $('scoreBox').hidden=only();
    updateReview();
  }
  const flagged=()=>[...new Set([...(sc.badBars||[]),...findings.map(f=>f.k)])].sort((a,b)=>a-b);
  function updateReview(){
    const count=flagged().length;
    $('paperNext').hidden=!count;
    $('paperNext').textContent='Review bars ('+count+')';
  }
  // Carry out a fresh visual pass over the image, independent of duration
  // fitting. Two resamplings must agree before suggesting an extra note.
  function headsOf(page,W,H){
    const heads=[];
    for(const st of page.staves){
      for(const e of st.pe||st.elems||[]){
        if(e.kind!=='note')continue;
        for(const [x,y] of omrPositions(e))heads.push([Math.round(x*W/page.W),Math.round(y*H/page.H)]);
      }
    }
    return heads;
  }
  async function resample(s,width){
    const c=document.createElement('canvas'),img=new Image();
    img.src=s.url;await img.decode();
    c.width=width;c.height=Math.round(width*s.H/s.W);
    const g=c.getContext('2d',{willReadFrequently:true});
    try{
      g.drawImage(img,0,0,c.width,c.height);
      const page=omrReadPage(g.getImageData(0,0,c.width,c.height),true);
      return headsOf(page,s.W,s.H);
    }finally{freeCanvas(c);}
  }
  function differences(){
    findings=[];review=-1;
    for(const [j,s] of sheets.entries()){
      const copy=[];
      for(const p of sc.parts)for(const it of p.items.concat(p.v2||[])){
        if(it.sheet===j&&it.m!=null&&Array.isArray(it.ink))copy.push(...it.ink);
      }
      for(const [x,y] of s.check||[]){
        const line=s.lines.find(l=>y>=l.top-5*l.p&&y<=l.bot+5*l.p);
        if(!line)continue;
        const near=a=>a.some(pt=>pt&&Math.abs(pt[0]-x)<.64*line.p&&Math.abs(pt[1]-y)<.38*line.p);
        if(near(copy))continue;
        const tag=s.no+'.'+line.sys;
        let k=-1,bar=-1;
        for(const it of sc.items)if(it.bar!=null){
          k++;
          if(it.sheet===j&&it.bar===tag&&it.bx*line.p<=x)bar=k;
        }
        if(bar>=0)findings.push({id:j+'.'+tag,x,y,k:bar});
      }
    }
    updateReview();
  }
  function reviewBar(){
    const bars=flagged();if(!bars.length)return;
    stopPlay();$('paperDetected').checked=true;
    if(mode()!=='compare')change('compare');
    $('paperPane').classList.add('detected');
    review=(review+1)%bars.length;
    const k=bars[review],i=barStarts(sc.items)[k];
    if(i!=null)setSel(i);
    $('workspace').querySelectorAll('.reviewBar').forEach(n=>n.remove());
    for(const q of barBoxes)if(q.k===k){
      const vb=q.svg.viewBox.baseVal;
      const box=svgNode('rect',{class:'reviewBar',x:q.x,y:vb.y+5,width:q.w,height:vb.height-10,'stroke-width':2,'vector-effect':'non-scaling-stroke'});
      q.svg.prepend(box);
    }
    reveal(k);
    const n=findings.filter(f=>f.k===k).length;
    stat('Check bar '+(k+1)+' · '+(review+1)+' of '+bars.length+'. '+(n?'Orange rings show '+n+' possible missing note'+(n===1?'':'s')+'.':'Check the rhythm against the original.')+' Bar numbers include the pickup.');
  }
  async function audit(){
    if(checking)return;
    await withProgress('Checking scan',runAudit,()=>{
      checking=null;$('paperAudit').textContent='Check scan';stat('Check stopped.');
    });
  }
  async function runAudit(job){
    const btn=$('paperAudit');
    if(!sheets.some(s=>s.lines.length)){stat('No staves recognised. Check the image orientation and scan settings.');return;}
    stopPlay();
    const token=checking={};btn.textContent='Cancel check';
    try{
      for(const [j,s] of sheets.entries()){
        if(!s.check){
          const sizes=[.82,1.08],passes=[];
          for(const scale of sizes){
            stat('Checking page '+(j+1)+' of '+sheets.length+' · pass '+(passes.length+1)+' of 2…');
            await job.step((j+passes.length/2)/sheets.length,'Page '+(j+1)+' of '+sheets.length+' · Pass '+(passes.length+1)+' of 2');
            if(token!==checking)return;
            const width=Math.round(Math.min(s.W,TOUCH?2100:2900,Math.sqrt(9000000*s.W/s.H))*scale);
            passes.push(await resample(s,width));
            if(token!==checking)return;
          }
          const step=s.lines[0]?.p||10;
          const near=([x,y],list)=>list.some(pt=>pt&&Math.abs(x-pt[0])<step*.6&&Math.abs(y-pt[1])<step*.36);
          const first=Array.isArray(s.heads)?s.heads.filter(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(Number.isFinite)):[];
          s.check=first.slice();
          for(const pt of passes[0])if(near(pt,passes[1])&&!near(pt,s.check))s.check.push(pt);
        }
      }
      job.lock();await job.step(.96,'Comparing noteheads');
      differences();
      $('paperDetected').checked=true;change('compare');
      if(flagged().length)reviewBar();
      else if(sheets.some(s=>!s.lines.length||!s.check.length))stat('Some pages have no detected notes. Check those pages manually.');
      else stat('No unmatched noteheads or flagged rhythms found. Check pitches, words and markings by ear and eye.');
    }catch(e){if(token===checking)stat('Could not finish checking the pages. Use Compare to review them.');console.error(e);}
    finally{if(token===checking){checking=null;btn.textContent='Check scan';}}
  }
  function render(){
    maps=[];
    const pane=$('paperPane');
    if(mode()==='notes'){
      if(playing)for(const [pi,i] of Object.entries(playing.lit))markNote(+pi,i,true);
      return;
    }
    const lines=new Map(),frag=document.createDocumentFragment();
    sheets.forEach((s,j)=>{
      const div=document.createElement('div'),img=new Image();
      div.className='sheet';
      div.style.aspectRatio=s.W+' / '+s.H;
      img.alt='Original score, page '+(s.no+1);img.loading='lazy';img.src=s.url;
      div.append(img);frag.append(div);
      s.lines.forEach((l,i)=>{
        const prev=s.lines[i-1],next=s.lines[i+1];
        const top=Math.max(l.top-4*l.p,prev?(prev.bot+l.top)/2:0);
        const bottom=Math.min(l.bot+4*l.p,next?(l.bot+next.top)/2:s.H);
        const svg=svgNode('svg',{viewBox:[0,top,s.W,bottom-top].join(' '),preserveAspectRatio:'none'});
        svg.style.top=100*top/s.H+'%';svg.style.height=100*(bottom-top)/s.H+'%';
        div.append(svg);lines.set(j+'.'+s.no+'.'+l.sys,{...l,svg});
      });
    });
    sc.parts.forEach((part,pi)=>{
      maps[pi]=[new Map(),new Map()];
      [part.items,part.v2||[]].forEach((items,v)=>{
        let line,k=-1,box;
        items.forEach((it,i)=>{
          if(it.bar!=null){
            k++;
            line=lines.get(it.sheet+'.'+it.bar);
            if(line&&!v&&pi===sc.pi){
              const x=it.bx?it.bx*line.p:line.left;
              if(box?.svg===line.svg)box.w=x-box.x;
              box={k,x,w:line.right-x,svg:line.svg};
              barBoxes.push(box);
            }
          }
          if(!line||it.m==null||!Array.isArray(it.ink))return;
          const points=[];
          for(const pt of it.ink){
            if(!Array.isArray(pt)||!pt.every(Number.isFinite)||pt.length!==2)continue;
            const n=svgNode('ellipse',{class:'printedNote',cx:pt[0],cy:pt[1],rx:line.p*.94,ry:line.p*.79,'stroke-width':line.p*.18});
            n.style.color=colOfPart(pi).paper;
            n.dataset.pi=pi;n.dataset.idx=i;n.dataset.voice=v;
            const title=svgNode('title',{});title.textContent=part.name+' · Bar '+(k+1);n.append(title);
            line.svg.append(n);points.push(n);
          }
          if(points.length)maps[pi][v].set(i,points);
        });
      });
    });
    for(const {id,x,y} of findings){
      const line=lines.get(id);
      if(line)line.svg.append(svgNode('ellipse',{class:'suspect',cx:x,cy:y,rx:line.p*1.1,ry:line.p,'stroke-width':line.p*.25}));
    }
    pane.replaceChildren(frag);
    pane.classList.toggle('detected',$('paperDetected').checked);
    pane.style.setProperty('--width',100*Number($('paperZoom').value)+'%');
    if(only()){
      noteElsAll=maps.map(m=>m[0]);noteEls=noteElsAll[sc.pi];selEl=noteEls?.get(sc.sel)?.[0]||null;
    }
    select(false);refresh();
    if(playing&&!only())for(const [pi,i] of Object.entries(playing.lit))markNote(+pi,i,true);
  }
  function select(scroll=true){
    $('paperPane').querySelectorAll('.chosen').forEach(n=>n.classList.remove('chosen'));
    const nodes=maps[sc.pi]?.[0].get(sc.sel);
    nodes?.forEach(n=>n.classList.add('chosen'));
    if(scroll&&nodes)nodes[0].scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function reveal(k){
    for(const q of barBoxes)if(q.k===k){
      const pane=q.svg.closest('#paperPane,#scoreBox'),r=q.svg.getBoundingClientRect(),b=pane.getBoundingClientRect();
      pane.scrollTop+=r.top-b.top-(mode()==='compare'?32:8);
      pane.scrollLeft+=r.left-b.left+(q.x+q.w/2)*r.width/q.svg.viewBox.baseVal.width-b.width/2;
    }
  }
  function change(to){
    const anchor=playing?.lit[sc.pi]??sc.sel;
    const hit=barBoxes.find(q=>{
      const r=q.svg.getBoundingClientRect(),b=q.svg.closest('#paperPane,#scoreBox').getBoundingClientRect();
      return r.bottom>b.top+30&&r.top<b.bottom;
    });
    const k=anchor>=0?barStarts(sc.items).filter(i=>i<=anchor).length-1:hit?.k;
    $('paperView').value=to;drawRecording();
    if(k!=null)reveal(k);
  }
  function editing(){if(only())change('compare');}
  function show(e,on){
    const part=sc.parts[e.pi];
    const nodes=maps[e.pi]?.[+!!e.second].get(e.i);
    if(nodes)for(const n of nodes)n.classList.toggle('sounding',!!(on&&part&&audible(part)&&part.vol>0));
  }
  function refresh(){playing?.paperActive?.forEach(e=>show(e,true));}
  function follow(pi,i){
    if(!playing||!maps.length)return;
    const n=maps[pi]?.[0].get(i)?.[0];
    if(!n){
      // The selected singer may be silent through an entire piano introduction.
      const item=sc.parts[pi]?.items[i];
      if(playing.follow&&item?.bar!=null){
        const k=barStarts(sc.parts[pi].items).indexOf(i);
        const q=barBoxes.find(b=>b.k===k&&b.svg.closest('#paperPane'));
        if(q){
          const b=$('paperPane').getBoundingClientRect(),r=q.svg.getBoundingClientRect();
          if(r.top<b.top-2||r.bottom>b.bottom+2)$('paperPane').scrollTop+=r.top-b.top;
        }
      }
      return;
    }
    const pane=$('paperPane'),r=n.getBoundingClientRect(),b=pane.getBoundingClientRect(),s=n.closest('svg').getBoundingClientRect();
    const inView=r.top>=b.top&&r.bottom<=b.bottom&&r.left>=b.left&&r.right<=b.right;
    if(!playing.follow&&only()&&inView&&st.follow&&performance.now()-lastUserScroll>1500){playing.follow=true;followUI();}
    if(!playing.follow)return;
    if(s.height<=pane.clientHeight&&(s.top<b.top-2||s.bottom>b.bottom+2))pane.scrollTop+=s.top-b.top;
    else if(r.top<b.top||r.bottom>b.bottom)pane.scrollTop+=r.top-b.top-b.height*.45;
    if(r.left<b.left||r.right>b.right)pane.scrollLeft+=r.left-b.left-b.width*.25;
  }
  function schedule(p,e,at,per){
    if(!sheets.length||e.m==null)return;
    const live=p.paperActive??=new Set();
    const when=(t,fn)=>p.timers.push(setTimeout(()=>{if(playing===p)fn();},Math.max(0,(t-ac.currentTime)*1000)));
    when(at,()=>{live.add(e);show(e,true);});
    when(at+Math.min(e.span,e.d*(e.st?.5:1))*per,()=>{live.delete(e);show(e,false);});
  }
  function stop(){playing?.paperActive?.forEach(e=>show(e,false));}
  async function ready(){
    if(only())await Promise.all([...$('paperPane').querySelectorAll('img')].map(img=>{img.loading='eager';return img.decode().catch(()=>{});}));
  }
  function init(){
    $('paperView').onchange=e=>change(e.target.value);
    $('paperDetected').onchange=e=>$('paperPane').classList.toggle('detected',e.target.checked);
    $('paperZoom').onchange=()=>change(mode());
    $('paperPane').onclick=e=>{
      const n=e.target.closest('.printedNote');if(!n||bmPick)return;
      const {pi,idx,voice}=n.dataset;
      usePart(+pi);
      if(+voice){const it=part().v2[+idx];play(it.m);stat(part().name+' · second voice');return;}
      selectItem(+idx);
    };
    $('paperNext').onclick=reviewBar;
    $('paperAudit').onclick=audit;
  }
  return {init,colour,only,attach,prepare,render,select,editing,follow,stop,schedule,refresh,exportPages,clear,restore,ready,get key(){return key;}};
})();
