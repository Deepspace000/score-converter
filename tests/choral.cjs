const { chromium } = require('playwright-core'),
  fs = require('fs'),
  path = require('path'),
  url = require('url'),
  assert = require('node:assert/strict');
// Run with node tests/choral.cjs <directory of example scores> [standalone HTML]
const samples = path.resolve(process.argv[2] || 'examples');
const target = path.resolve(process.argv[3] || path.join(__dirname, '../index.html'));
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    const p = await b.newPage({ viewport: { width: 1350, height: 900 } });
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('Sing- | La') : d.accept()));
    await p.goto(url.pathToFileURL(target).href);
    await p.evaluate(()=>{
      window.steps=[];
      new MutationObserver(()=>{
        if($('scanProgress').open)steps.push([$('scanTitle').textContent,$('scanMeter').value,$('scanPct').textContent]);
      }).observe($('scanPct'),{childList:true});
    });
    const load = async (name) => {
      await p.evaluate(() => {
        $('recstat').textContent = $('scInfo').textContent = '';
      });
      await p.locator('#impFile').setInputFiles(path.join(samples, name));
      await p.waitForFunction(
        () =>
          /failed|Imported|No staves|staves,/.test(
            $('recstat').textContent + ' ' + $('scInfo').textContent,
          ),
        null,
        { timeout: 60000 },
      );
      if (name.endsWith('.pdf')) {
        await p.click('#scAll');
        await p.waitForFunction(() => !$('pdfref').classList.contains('open'), null, { timeout: 60000 });
      }
      await p.waitForFunction(()=>!$('scanProgress').open);
      console.log(await p.evaluate(() => $('recstat').textContent));
      assert(!/failed/.test(await p.innerText('#recstat')));
    };
    const check = async (fn) => assert(await p.evaluate(fn), fn.toString());
    await check(() => {
      // An unbarred choir line can end on a partial measure. The closing
      // rule must not cause the rest of the line to be fitted into 4/4.
      const staff = (ds, barX = []) => {
        let t = 0;
        const pe = ds.map(d => {
          const e = { x: 10+t, d, kind: t===64?'rest':'note' };
          t += d;
          return e;
        });
        return { sys:0, p:4, barX, barRep:[], musicStart:0, right:370, pieceTs:[4,4], pe };
      };
      const line = Array(22).fill(16);
      const read = staves => omrPolySystems({choir:true,staves},64)[0].bars;
      const staves = [staff(line,[370]),staff([8,8,...line.slice(1)],[370]),staff(line),staff(line)];
      const [bar] = read(staves);
      const [second] = read(staves);
      const [uneven] = read([staff(line),staff(line),staff([...line,16])]);
      const regular = read([staff(line.slice(0,8),[70]),staff(line.slice(0,8),[70])]);
      return bar.unbarred && !bar.bad && bar.L===352 && second.L===352 &&
        bar.evs.every(es=>es.at(-1).t===336 && es.every(e=>e.pd===e.d)) &&
        uneven.bad && uneven.L===368 && uneven.evs[2].at(-1).pd===16 &&
        regular.length===2 && regular.every(b=>!b.unbarred && !b.bad && b.L===64);
    });
    await check(() => sc.bpm === 96 && sc.tempo.estimated);
    await check(() => {
      const read = (mark) => parseXml(
        '<score-partwise><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list>' +
        '<part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes>' +
        '<direction><direction-type>' + mark + '</direction-type></direction>' +
        '<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note>' +
        '</measure></part></score-partwise>').bpm;
      const dotted = '<metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>72</per-minute></metronome>';
      const guess = (d, ts) => tempoGuide.choose([{items:[{m:60,d}]}],ts).bpm;
      return read(dotted)===108 && read('<words>Allegro</words>')===132 &&
        read('<words>Andante</words>')===84 && read('<words>♩ = 112</words>')===112 &&
        tempoGuide.choose([], [4,4], ['𝅗𝅥 = 66']).bpm===132 &&
        guess(16,[4,4])===96 && guess(16,[6,8])===120 && guess(4,[4,4])<96;
    });
    await load('Schubert - Mignon und der Harfner.mxl');
    await check(()=>sc.bpm===62 && !sc.tempo.estimated);
    await check(
      () =>
        sc.parts.length === 4 &&
        sc.parts[2].v2 &&
        sc.parts[2].kb === 'U' &&
        sc.parts[3].kb === 'L' &&
        barMap().length === 50,
    );
    await p.selectOption('#partSel', '1');
    await p.click('[data-p=pParts]');
    await p.click('[data-mix=piano]');
    await check(() => sc.parts.map(audible).join() === 'false,true,true,true');

    await p.click('[data-mix=others]');
    await check(() => sc.parts.map(audible).join() === 'true,false,true,true');
    await p.click('[data-mix=all]');
    await p.click('[data-p=pParts]');
    await p.click('#playBtn');
    await check(() => playing && playing.buses.length === 4 && ac.state === 'running');
    const peak = await p.evaluate(async () => {
      const node = ac.createAnalyser();
      master.connect(node);
      const buf = new Float32Array(2048);
      let max = 0;
      for (let i = 0; i < 16; i++) {
        await new Promise((r) => setTimeout(r, 50));
        node.getFloatTimeDomainData(buf);
        max = Math.max(max, ...buf);
      }
      master.disconnect(node);
      return max;
    });
    await check(()=>{
      const running=playing, before=playing.t0;
      $('bpm').value=120;
      $('bpm').onchange();
      const changed=sc.bpm===120 && playing===running && playing.t0>before;
      $('tempoHint').click();
      return changed && sc.bpm===62 && playing===running;
    });
    console.log('audio peak', peak);
    assert(peak > 0.001);
    await p.click('#playBtn');
    await p.evaluate(() => {
      window.testOld = sc.items.find((i) => i.m != null).m;
      setSel(sc.items.findIndex((i) => i.m != null));
      $('pShBtn').click();
    });
    await check(() => sc.items[sc.sel].m === testOld + 1);
    await p.evaluate(() => {
      $('undoBtn').click();
      setSel(sc.items.findIndex((i) => i.m != null));
      $('lyricBtn').click();
    });
    await check(() => sc.items[sc.sel].ly === 'Sing-\nLa');
    await p.evaluate(() => {
      $('bpm').value = 108;
      $('bpm').onchange();
      $('trGo').click();
      bmAddRange(1, 3);
      $('namesChk').click();
      $('solfaChk').click();
    });
    await check(
      () => sc.bm.length === 1 && sc.bpm === 108 && sc.items.find((i) => i.m != null).m === testOld + 2,
    );
    await p.evaluate(() => {
      $('lpBtn').click();
    });
    await check(() => playing.round && playing.ev.some((e) => e.click));
    await p.evaluate(() => {
      $('lpBtn').click();
      $('midPiano').click();
    });
    await check(() => sc.parts.map((p) => p.inMidi === true).join() === 'false,false,true,true');
    await p.evaluate(async () => {
      const data = scoreData();
      clearScore();
      await loadFile(new File([JSON.stringify(data)], 'test.json'));
    });
    await check(
      () =>
        sc.parts.length === 4 &&
        sc.bm.length === 1 &&
        sc.pi === 1 &&
        sc.bpm === 108 &&
        sc.items.some((i) => i.ly === 'Sing-\nLa') &&
        sc.parts[2].v2,
    );
    await check(()=>sc.tempo.bpm===62 && parseXml(musicXml()).bpm===108 && parseMidi(midiBytes().buffer).bpm===108);
    console.log('save, edit, loop, transpose, mix OK');
    for (const file of [
      'Bach - BWV 269.mxl',
      'Schubert - Mignon und der Harfner.mxl',
      'Schubert - Die Sterne.mxl',
      'Root - There is Music in the Air.mid',
      'Naujalis - Caligaverunt.mid',
    ]) {
      await load(file);
      console.log('Tempo', await p.evaluate(()=>sc.tempo));
      const result = await p.evaluate(() => {
        const count = (parts) =>
          parts.map((p) => [
            p.items
              .concat(p.v2 || [])
              .reduce((n, e) => n + (e.m == null ? 0 : 1 + (e.ch?.length || 0)), 0),
            p.items.reduce((n, i) => n + i.d, 0),
            p.items.filter((i) => i.ly).length,
          ]);
        let xml = musicXml(),
          r = parseXml(xml),
          m = parseMidi(midiBytes().buffer);
        return { base: count(sc.parts), xml: count(r.parts), midi: m.parts.length };
      });
      console.log(result);
      assert.deepEqual(result.xml, result.base);
      const expected = {
        'Bach - BWV 269.mxl': 229,
        'Schubert - Mignon und der Harfner.mxl': 1189,
        'Schubert - Die Sterne.mxl': 3018,
        'Naujalis - Caligaverunt.mid': 383,
      };
      if (expected[file])
        assert.equal(
          result.base.reduce((a, b) => a + b[0], 0),
          expected[file],
        );
      assert(result.midi >= result.base.length);
    }
    await check(() => barMap().length === 39 && barMap().at(-1).bar === 39);
    await p.evaluate(() => {
      clearScore();
      $('namesChk').checked = $('solfaChk').checked = false;
    });
    await load('Naujalis - Caligaverunt.pdf');
    await check(()=>sc.bpm===66 && sc.tempo.label==='Largo' && sc.tempo.estimated);
    await check(
      () =>
        sc.parts.map((p) => p.name).join() === 'Soprano,Alto,Tenor,Bass' &&
        sc.parts[2].clef === 'treble8' &&
        st.key === 1 &&
        barMap().length === 39 &&
        barMap().at(-1).bar === 39,
    );

    const stats = await p.evaluate(
      async (data) => {
        const midi = parseMidi(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
        const notes = (p) => {
          let t = 0;
          return p.items.flatMap((i) => {
            const start = t;
            t += i.d;
            return i.m == null ? [] : [i.m, ...(i.ch || [])].map((m) => [start, m, i.d].join('/'));
          });
        };
        return sc.parts.map((p, i) => [
          notes(p).length,
          notes(midi.parts[i]).length,
          notes(p).filter((n) => notes(midi.parts[i]).includes(n)).length,
        ]);
      },
      fs.readFileSync(path.join(samples, 'Naujalis - Caligaverunt.mid'), 'base64'),
    );
    console.log('SATB PDF, MIDI, exact', stats);
    assert(stats.every(([a, b, c]) => a === b && a === c));
    await check(() => {
      const [hi, lo] = omrSeparateVoices({
        items: [
          { m: 72, ch: [64], d: 32, bar: 'a', bx: 0 },
          { m: 71, d: 32 },
          { m: 70, d: 64, bar: 'b', bx: 1 },
        ],
        v2: [
          { m: null, d: 64, hid: true, bar: 'a' },
          { m: 63, d: 32, bar: 'b' },
          { m: 62, d: 32 },
        ],
      });
      return (
        hi.items.map((x) => x.m).join() === '72,71,70' &&
        lo.items.map((x) => x.m).join() === '64,71,63,62' &&
        lo.items[2].bx === 1
      );
    });

    await p.click('#playBtn');
    await check(() => playing.ev.filter((e) => e.m != null).length >= 382);
    await p.waitForSelector('.sheet .sounding', { timeout: 6000 });
    await check(()=>paper.only() && document.querySelectorAll('.sheet .printedNote').length===383);
    await p.click('#playBtn');
    await p.emulateMedia({ media: 'print' });
    await check(
      () =>
        !!document.querySelector('.sheet img') && getComputedStyle(document.querySelector('.sheet svg')).display==='none' && getComputedStyle($('topbar')).display === 'none',
    );
    await p.emulateMedia({ media: 'screen' });
    await check(()=>!document.querySelector('.sounding'));
    await p.selectOption('#paperView','compare');
    await check(()=>!!document.querySelector('#recscore svg') && !$('paperPane').hidden);
    await p.evaluate(async()=>{
      const data={...scoreData(),original:await paper.exportPages()};
      clearScore();
      await loadFile(new File([JSON.stringify(data)], 'test.json'));
    });
    await check(()=>paper.only() && document.querySelectorAll('.sheet .printedNote').length===383);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(400);
    await check(() => document.documentElement.scrollWidth <= innerWidth);

    await p.setViewportSize({ width: 1350, height: 900 });
    await p.evaluate(() => clearScore());
    await load('Root - There is Music in the Air.pdf');
    await check(()=>sc.bpm===108 && sc.tempo.label==='Moderato' && sc.tempo.estimated);
    await check(
      () =>
        sc.parts.length === 6 &&
        sc.parts.slice(0, 4).every((p) => p.sound === 'choirAah') &&
        sc.parts[4].kb === 'U' &&
        sc.parts[5].kb === 'L',
    );
    await check(() =>
      sc.parts.slice(0, 4).every((p) => partTicks(p)[p.items.findIndex((i) => i.m != null)] === 512),
    );
    await check(()=>!sc.badBars.length && document.querySelectorAll('.printedNote').length===569);
    await check(()=>sc.parts[2].items.some(it=>it.tx==='2nd time pp'));
    await check(()=>scan.pages[1].page.staves.at(-1).clefCh.map(c=>c.t).join()==='treble,bass,treble,bass,treble,bass,treble');
    await check(()=>sc.parts.slice(0,4).every(p=>p.items[barStarts(p.items)[24]].d===64&&p.items[barStarts(p.items)[24]].m!=null));
    await check(()=>sc.parts[4].items.slice(...barStarts(sc.parts[4].items).slice(21,23)).filter(i=>i.m!=null).length===8);
    await p.evaluate(()=>{
      const items=sc.parts[4].items;
      items[barStarts(items)[21]].m=null;
      drawRecording();
    });
    await p.click('#paperAudit');
    await p.waitForFunction(()=>$('paperAudit').textContent==='Check scan',null,{timeout:90000});
    console.log(await p.innerText('#recstat'));
    await check(()=>document.querySelector('.suspect')&&$('paperView').value==='compare'&&$('paperDetected').checked);
    await check(()=>[...document.querySelectorAll('.suspect')].some(n=>Math.abs(+n.getAttribute('cx')-1949)<5));
    await p.waitForFunction(()=>!$('scanProgress').open);
    await check(()=>['Opening score','Reading preview','Scanning score','Checking scan'].every(title=>
      steps.some(([t,n,pct])=>t===title&&n>0&&n<100&&pct===n+'%') &&
      steps.some(([t,n])=>t===title&&n===100)));
    assert.deepEqual(errors, []);
    console.log('OK');
  } finally {
    console.log(errors);
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
