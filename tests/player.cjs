// node tests/player.cjs <path to converter> <score file> <output HTML>
const {chromium}=require('playwright-core');
const path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const [html,file,dest]=process.argv.slice(2);
const local=f=>pathToFileURL(path.resolve(f)).href;
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const errors=[];
    function inspect(p){
      p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
      p.on('console',e=>{if(e.type()==='error')console.error(e.text().slice(0,250))});
    }
    const source=await browser.newPage({viewport:{width:1350,height:900}});
    inspect(source);
    // Use the browser's actual download path in this headless test.
    await source.addInitScript(()=>{window.showSaveFilePicker=undefined});
    await source.goto(local(html));
    await source.locator('#impFile').setInputFiles(file);
    if(file.endsWith('.pdf')){
      await source.waitForFunction(()=>$('scInfo').textContent.includes('staves,'));
      await source.click('#scAll');
    }
    await source.waitForFunction(()=>sc.parts.some(p=>p.items.length)&&!$('scanProgress').open,null,{timeout:60000});
    const state=await source.evaluate(()=>({
      bpm:sc.bpm,count:sc.parts.length,title:$('title').value,original:!!paper.key,
      sounds:$('soundPick').options.length,keys:Object.keys(INST).length,
      total:buildTimeline(0).total,pair:sc.parts.findIndex(p=>p.kb==='U'),
      sound:sc.parts.map(p=>p.sound)
    }));
    console.log(state);
    assert.equal(state.keys,state.sounds);
    assert(state.sounds>=40);
    if(state.pair>=0){
      await source.selectOption('#partSel',String(state.pair));
      await source.selectOption('#soundPick','churchOrgan');
      assert(await source.evaluate(()=>part().sound==='churchOrgan' && otherHand().sound==='churchOrgan'));
      await source.uncheck('#pairSound');
      await source.selectOption('#soundPick','clavinet');
      assert(await source.evaluate(()=>part().sound==='clavinet' && otherHand().sound==='churchOrgan'));
      await source.check('#pairSound');
      await source.selectOption('#soundPick',state.sound[state.pair]);
    }
    await source.click('#listenSound');
    await source.click('[data-p=pFile]');
    const download=source.waitForEvent('download',{timeout:20000});
    await source.click('#htmlBtn');
    const artifact=await download;
    assert(artifact.suggestedFilename().endsWith('.html'));
    await artifact.saveAs(path.resolve(dest));
    await source.close();

    const ctx=await browser.newContext({offline:true,viewport:{width:1200,height:810}});
    const p=await ctx.newPage();
    inspect(p);
    p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
    await p.goto(local(dest));
    assert.equal(await p.locator('#tempo').inputValue(),String(state.bpm));
    assert.equal(await p.locator('.channel').count(),state.count);
    assert.equal(await p.evaluate(()=>sc.total),state.total);
    assert(await p.locator('#score [data-note]').count()>0);
    if(state.original)assert(await p.locator('#pages [data-note]').count()>0);
    await p.click('#play');
    await p.waitForSelector('.active',{timeout:6000});
    const peak=await p.evaluate(async()=>{
      const analyser=ac.createAnalyser(),samples=new Float32Array(2048);
      master.connect(analyser);let peak=0;
      for(let i=0;i<12;i++){
        await new Promise(r=>setTimeout(r,50));analyser.getFloatTimeDomainData(samples);
        peak=Math.max(peak,...samples);
      }
      return peak;
    });
    console.log('audio peak',peak);
    assert(peak>.001);
    if(state.original){
      await p.selectOption('#view','score');
      await p.waitForSelector('#score .active',{timeout:5000});
    }
    await p.click('#play');
    const pos=Number(await p.inputValue('#seek'));
    assert(pos>0);
    await p.click('#parts');
    await p.locator('.channel button').nth(1).click();
    assert(await p.evaluate(()=>sc.parts[0].solo));
    await p.click('#all');
    await p.locator('.channel select').first().selectOption('churchOrgan');
    await p.fill('#tempo','132');await p.locator('#tempo').blur();
    await p.click('#parts');
    await p.click('#play');
    await p.waitForTimeout(400);
    assert(Number(await p.inputValue('#seek'))>pos);
    await p.click('#play');
    await p.click('#rewind');
    assert.equal(+await p.inputValue('#seek'),0);
    await p.setViewportSize({width:390,height:810});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('Offline playback, seeking, mix and tempo OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
