// All playback and exports use quarter notes per minute, even when the
// conductor's beat is a minim or a dotted crotchet.
const tempoGuide = (() => {
  const clamp = n => Math.max(30, Math.min(240, Math.round(n)));
  const units = {
    whole:4, semibreve:4, '𝅝':4, half:2, minim:2, h:2, '𝅗𝅥':2,
    quarter:1, crotchet:1, q:1, '♩':1, '𝅘𝅥':1,
    eighth:.5, quaver:.5, e:.5, '♪':.5, '𝅘𝅥𝅮':.5, '16th':.25, '32nd':.125,
  };
  const exact = (n,label) => Number.isFinite(n) && n>0
    ? {bpm:clamp(n),label,estimated:false} : null;
  function metronome(unit,dots,rate) {
    const weight = units[unit?.toLowerCase()];
    const n = parseFloat(rate);
    if (!weight || !n) return null;
    return exact(n * weight * (2 - Math.pow(.5,dots)), 'Metronome');
  }
  // A music-font note may be missing in a PDF's text layer. A bare "= 96"
  // is useful as an estimate, but its original beat unit is unknown.
  function numeric(text) {
    const m = /(?:(dotted\s+)?(quarter|half|eighth|crotchet|minim|quaver|[♩♪𝅗𝅥𝅘𝅥𝅘𝅥𝅮]|\b[qhe])\s*([.·•]?)\s*)?(?:=|≈|\bbpm\b\s*:?\s*|\bm\.?\s*m\.?\s*)\s*(?:ca\.?\s*)?(\d{2,3})(?!\d)/iu.exec(text);
    if (m) {
      if (m[2]) return metronome(m[2],m[1]||m[3]?1:0,m[4]);
      if (+m[4]>=30 && +m[4]<=240)
        return {bpm:+m[4],label:'Printed',estimated:/[=≈]/.test(m[0])};
    }
    const bpm = /\b(\d{2,3})\s*bpm\b/i.exec(text);
    return bpm && exact(+bpm[1],'Printed');
  }
  // Rehearsal starting points, not fixed definitions of these words.
  const words = [
    [/allegro\s+(?:ma\s+)?(?:non troppo|moderato)/i,116],
    [/andante\s+(?:con moto|mosso)/i,92],
    [/molto allegro|allegro vivace/i,146],
    [/grave/i,52], [/largo|lentissimo/i,66], [/larghetto/i,72],
    [/adagio|lento|langsam|lent|slow(?:ly)?/i,70],
    [/andantino/i,90], [/andante|walking pace|gehend/i,84],
    [/maestoso|solemn(?:ly)?|feierlich/i,88],
    [/moderato|moderately|moderate|mäßig|mässig|modéré/i,108],
    [/animato|con moto|beweg[t]|etwas geschwind/i,116],
    [/allegretto|brisk(?:ly)?/i,116], [/allegro|schnell|vite|fast/i,132],
    [/vivace|vivo|lebhaft|lively/i,144], [/prestissimo/i,192], [/presto/i,172],
  ].map(([pattern,n])=>[new RegExp('(?:^|[^\\p{L}])('+pattern.source+')(?!\\p{L})','iu'),n]);
  function verbal(text) {
    for (const [pattern,bpm] of words) {
      const hit = pattern.exec(text);
      if (hit) return {bpm,label:hit[1],estimated:true};
    }
    return null;
  }
  function guess(parts,ts) {
    // Prefer singing rhythm to busy keyboard figuration. Ignore rests,
    // chord size and held continuations when estimating the pace.
    const singers=parts.filter(p=>!p.kb && (/^choir/.test(p.sound)||p.items.some(i=>i.ly)));
    const durations=[];
    for (const p of singers.length?singers:parts) {
      let count=0,prev;
      for (const it of p.items) {
        if (it.m!=null && !prev?.tn?.includes(it.m) && it.d>0) {
          durations.push(it.d/16);
          if (++count>=48) break;
        }
        prev=it;
      }
    }
    durations.sort((a,b)=>a-b);
    const median=durations[Math.floor(durations.length/2)]||1;
    const [n,d]=ts||[4,4];
    const base=d===8 && n>3 && n%3===0 ? 120 : d===2 ? 116 : 96;
    const adjustment=median<=.25?-16:median<=.5?-8:median>=2?12:0;
    return {bpm:base+adjustment,label:'Suggested',estimated:true};
  }
  function choose(parts,ts,texts=[]) {
    const labels = texts.filter(t=>typeof t==='string').map(t=>t.replace(/\s+/g,' ').trim());
    return labels.map(numeric).find(Boolean)||labels.map(verbal).find(Boolean)||guess(parts,ts);
  }
  function scanned(pages,parts,ts) {
    const pg=pages.find(p=>p.staves.length);
    const texts=[];
    if (pg) {
      // The initial tempo sits above the opening system, sometimes above
      // the piano. Rejoin fragments on one baseline, e.g. "♩" "=" "112".
      const first=pg.staves[0];
      for (const staff of pg.staves.filter(s=>s.sys===first.sys && (s===first||s.kb==='U'))) {
        const rows=[];
        const hits=(pg.texts||[]).filter(t=>t.y>=staff.top-9*staff.p && t.y<=staff.top+.2*staff.p &&
          t.x>=staff.left-2*staff.p && t.x<=staff.left+(staff.right-staff.left)*.7);
        for (const t of hits.sort((a,b)=>a.x-b.x)) {
          let row=rows.find(r=>Math.abs(r.y-t.y)<staff.p*.65);
          if(!row){row={y:t.y,items:[]};rows.push(row);}
          row.items.push(t.str);
        }
        for(const row of rows)texts.push(row.items.join(' '));
      }
    }
    for (const p of parts) {
      let bars=0;
      for (const it of p.items) {
        if (it.bar!=null && ++bars>2)break;
        if (it.tx) texts.push(it.tx);
      }
    }
    return choose(parts,ts,texts);
  }
  function show() {
    const t=sc.tempo;
    $('bpm').value=sc.bpm;
    const btn=$('tempoHint'),changed=sc.bpm!==t.bpm;
    btn.textContent=(changed?'↺ ':'')+(t.estimated?'≈ ':'')+t.label+(changed?' '+t.bpm:'');
    btn.title=(t.estimated?'Estimated rehearsal tempo':'Tempo from the score')+
      ' · '+t.bpm+' quarter notes per minute. '+(changed?'Click to restore.':'Edit the number to change it.');
  }
  function install(hint,saved) {
    const valid=hint && Number.isFinite(hint.bpm) && hint.bpm>0 && typeof hint.label==='string';
    sc.tempo=valid?{bpm:clamp(hint.bpm),label:hint.label.slice(0,32),estimated:!!hint.estimated}:guess(sc.parts,sc.ts);
    sc.bpm=saved>0 && Number.isFinite(saved)?clamp(saved):sc.tempo.bpm;
    show();
  }
  function change(value) {
    const next=clamp(+value||sc.tempo.bpm);
    if (playing && sc.bpm!==next) playing.retime(next);
    sc.bpm=next;
    show();
  }
  function init() {
    install(null);
    $('bpm').onchange=()=>change($('bpm').value);
    $('tempoHint').onclick=()=>change(sc.tempo.bpm);
  }
  return {init,install,scanned,choose,exact,metronome};
})();
