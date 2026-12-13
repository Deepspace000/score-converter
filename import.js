// Browser-only import. Each source staff has timed events in shared measures.
// Keep the written bar boundaries, even in pickups and when a part is silent.
function importedParts(staves, bars) {
  const parts = [];
  for (const staff of staves) {
    const lanes = [],
      preferred = new Map();
    for (let bi = 0; bi < bars.length; bi++) {
      const ends = [];
      const events = staff.bars[bi] || [];
      events.sort((a, b) => a.t - b.t || a.voice.localeCompare(b.voice, 'en', { numeric: true }));
      // On a piano staff, simultaneous pitches with equal lengths are
      // a chord even if the engraver gave each one a different voice.
      const together = new Map();
      for (const e of events) {
        if (staff.keyboard && e.it.hid) continue;
        if (staff.keyboard && e.it.m != null) {
          const id = e.t + ':' + e.it.d;
          const old = together.get(id);
          if (old) {
            const pitches = [old.m, ...(old.ch || []), e.it.m, ...(e.it.ch || [])].sort((a, b) => b - a);
            old.m = pitches.shift();
            old.ch = pitches;
            if (e.it.sp) Object.assign((old.sp ||= {}), e.it.sp);
            if (e.it.tn) (old.tn ||= []).push(...e.it.tn);
            continue;
          }
          together.set(id, e.it);
        }
        const free = (i) => (ends[i] || 0) <= e.t + 1e-6;
        let i = preferred.get(e.voice);
        if (i == null || !free(i)) i = lanes.findIndex((_, j) => free(j));
        if (i < 0) i = lanes.length;
        if (!lanes[i]) lanes[i] = [];
        (lanes[i][bi] ||= []).push(e);
        ends[i] = e.t + e.it.d;
        preferred.set(e.voice, i);
      }
    }
    // Additional independent lines get their own editable part. Two keyboard
    // voices can share a staff. Never drop a third simultaneous line.
    const stride = staff.keyboard ? 2 : 1;
    const live = lanes.filter((l) => l.some((es) => es.some((e) => e.it.m != null)));
    if (!live.length) live.push(lanes[0] || []);
    const make = (lane, second) => {
      const items = [];
      for (let bi = 0; bi < bars.length; bi++) {
        const b = bars[bi],
          start = items.length;
        let t = 0;
        const gap = (end) => {
          if (end > t + 1e-6) items.push({ m: null, d: end - t, ...(second ? { hid: true } : {}) });
        };
        for (const e of lane[bi] || []) {
          gap(e.t);
          items.push(e.it);
          t = e.t + e.it.d;
        }
        gap(b.len);
        const first = items[start],
          last = items[items.length - 1];
        first.bar = 'music-' + b.line;
        first.bx = bi;
        if (second) continue;
        if (staff.clefs[bi]) first.cl = staff.clefs[bi];
        if (bi && (b.ts || b.key != null)) first.sec = { ts: b.ts, k: b.key, change: true };
        if (b.rs) first.rs = true;
        if (b.re) last.re = true;
        if (b.v) for (let k = start; k < items.length; k++) items[k].v = b.v;
      }
      return items;
    };
    for (let i = 0; i < live.length; i += stride) {
      const name = staff.name + (live.length > stride ? ' ' + (1 + i / stride) : '');
      const p = newPart(name, staff.clef, staff.sound, 0);
      p.mainClef = staff.clef;
      p.pb = true;
      p.kb = i === 0 ? staff.kb : null;
      p.items = make(live[i], false);
      if (stride === 2 && live[i + 1]) p.v2 = make(live[i + 1], true);
      parts.push(p);
    }
  }
  const singers = parts.filter((p) => p.sound.startsWith('choir'));
  if (singers.length > 1)
    singers.forEach((p, i) => (p.pan = +(i / (singers.length - 1) - 0.5).toFixed(2)));
  return parts;
}

function scoreSound(name, program, lyrics) {
  if (/piano|klavier|keyboard|^upper$|^lower$/i.test(name)) return 'piano';
  if (
    lyrics ||
    /sopran|alto|tenor|bariton|^bass$|basso\b|choir|voice|chorus|chant|stimme|cantus|^([satb]|sa|tb|satb)\b/i.test(
      name,
    )
  )
    return 'choirAah';
  return Object.keys(GM_PROG).find((k) => GM_PROG[k] === program) || 'piano';
}

function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Not valid XML.');
  const root = doc.documentElement;
  const txt = (el, sel) => el.querySelector(sel)?.textContent.trim() || '';
  const title = txt(root, 'movement-title') || txt(root, 'work-title');
  const definitions = new Map(Array.from(root.querySelectorAll('score-part'), (p) => [p.id, p]));
  const sources = new Map();
  if (root.localName === 'score-timewise') {
    Array.from(root.querySelectorAll(':scope > measure')).forEach((m, i) => {
      for (const p of m.querySelectorAll(':scope > part')) {
        if (!sources.has(p.id)) sources.set(p.id, []);
        sources.get(p.id)[i] = p;
      }
    });
  } else {
    for (const p of root.querySelectorAll(':scope > part'))
      sources.set(p.id, Array.from(p.querySelectorAll(':scope > measure')));
  }
  if (!sources.size) throw new Error('No MusicXML parts found.');
  const staves = [],
    bars = [];
  const tempoWords = [];
  let tempo = null, grace = 0;
  const readClef = (c) => {
    const sign = txt(c, 'sign');
    if (sign === 'F') return 'bass';
    if (sign === 'C') return txt(c, 'line') === '4' ? 'tenor' : 'alto';
    return txt(c, 'clef-octave-change') === '-1' ? 'treble8' : 'treble';
  };
  for (const [id, measures] of sources) {
    const def = definitions.get(id) || root;
    const name = (txt(def, 'part-name') || txt(def, 'instrument-name') || 'Part ' + (staves.length + 1))
      .replace(/\s+/g, ' ')
      .slice(0, 60);
    const own = new Map(),
      staff = (n) => {
        if (!own.has(n)) own.set(n, { name, bars: [], clefs: [], lyrics: false });
        return own.get(n);
      };
    let divisions = 1,
      ending = 0,
      meter = 64;
    measures.forEach((meas, bi) => {
      const b = (bars[bi] ||= { len: 0 });
      let cursor = 0,
        last = null;
      const pending = new Map();
      if (
        (
          meas.querySelector('print') ||
          (root.localName === 'score-timewise' && meas.parentElement.querySelector(':scope > print')) ||
          null
        )?.matches('[new-system="yes"],[new-page="yes"]')
      )
        b.newLine = true;
      for (const c of meas.children) {
        const tag = c.localName;
        if (tag === 'attributes') {
          const div = +txt(c, 'divisions');
          if (div > 0 && Number.isFinite(div)) divisions = div;
          const beats = txt(c, 'time > beats')
              .split('+')
              .reduce((sum, n) => sum + +n, 0),
            unit = +txt(c, 'time > beat-type');
          if (
            Number.isInteger(beats) &&
            beats > 0 &&
            beats <= 32 &&
            [1, 2, 4, 8, 16, 32].includes(unit)
          ) {
            b.ts = [beats, unit];
            meter = (beats * 64) / unit;
          }
          const key = txt(c, 'key > fifths');
          if (key && KEYS.some((k) => k[0] === +key)) b.key = +key;
          for (const clef of c.querySelectorAll('clef')) {
            const s = staff(+clef.getAttribute('number') || 1);
            s.clefs[bi] = readClef(clef);
            s.clef ||= s.clefs[bi];
          }
          continue;
        }
        if (tag === 'barline') {
          for (const r of c.querySelectorAll('repeat'))
            b[r.getAttribute('direction') === 'forward' ? 'rs' : 're'] = true;
          const v = c.querySelector('ending');
          if (v) {
            if (v.getAttribute('type') === 'start') ending = parseInt(v.getAttribute('number'), 10);
            b.v = ending;
            if (v.getAttribute('type') !== 'start') ending = 0;
          }
          continue;
        }
        const n = +txt(c, 'staff') || 1;
        if (tag === 'direction' || tag === 'sound') {
          const sound = tag === 'sound' ? c : c.querySelector('sound');
          const speed = +sound?.getAttribute('tempo');
          if (bi < 2 && speed > 0 && tempo?.label !== 'MusicXML')
            tempo = tempoGuide.exact(speed, 'MusicXML');
          const dyn = c.querySelector('dynamics > *')?.localName;
          const marks = pending.get(n) || {};
          if (dyn && Object.hasOwn(DYNV, dyn)) marks.dyn = dyn;
          const words = [...c.querySelectorAll('direction-type > words, direction-type > rehearsal')]
            .map((el) => el.textContent.trim()).filter(Boolean);
          const metronome = c.querySelector('metronome');
          if (metronome) {
            const unit = txt(metronome, 'beat-unit');
            const rate = txt(metronome, 'per-minute');
            const dots = metronome.querySelectorAll('beat-unit-dot').length;
            if (bi < 2 && !tempo) tempo = tempoGuide.metronome(unit, dots, rate);
            if (rate) words.push((unit === 'quarter' ? '♩' : unit) + '.'.repeat(dots) + ' = ' + rate);
          }
          if (bi < 2) tempoWords.push(...words);
          if (words.length) marks.tx = [marks.tx, ...words].filter(Boolean).join(' ');
          const wedge = c.querySelector('wedge')?.getAttribute('type');
          if (wedge === 'crescendo' || wedge === 'diminuendo') marks.hs = wedge[0];
          if (wedge === 'stop') marks.he = 1;
          if (Object.keys(marks).length) pending.set(n, marks);
          continue;
        }
        if (!['backup', 'forward', 'note'].includes(tag)) continue;
        if (c.querySelector('grace')) {
          grace++;
          continue;
        }
        const d =
          (+txt(c, 'duration') * TPQ) / divisions ||
          (c.querySelector('rest[measure="yes"]') ? meter : 0);
        if (!(d > 0)) continue;
        if (!Number.isFinite(d) || d > 65536) throw new Error('Invalid MusicXML duration.');
        if (tag === 'backup') {
          cursor = Math.max(0, cursor - d);
          last = null;
          continue;
        }
        const chord = !!c.querySelector('chord') && last;
        const t = chord ? last.t : cursor;
        if (!chord) cursor += d;
        b.len = Math.max(b.len, t + d);
        if (tag === 'forward') {
          last = null;
          continue;
        }
        const s = staff(n),
          voice = txt(c, 'voice') || '1';
        const step = txt(c, 'pitch > step'),
          alt = Math.round(+txt(c, 'pitch > alter'));
        const m = Object.hasOwn(BASE, step)
          ? 12 * (1 + +txt(c, 'pitch > octave')) + BASE[step] + alt
          : null;
        const join =
          chord &&
          last.staff === s &&
          last.voice === voice &&
          Math.abs(last.it.d - d) < 1e-6 &&
          m != null &&
          last.it.m != null;
        const it = join ? last.it : { m, d };
        if (join) {
          const pitches = [it.m, ...(it.ch || []), m].sort((a, b) => b - a);
          it.m = pitches.shift();
          it.ch = pitches;
        } else {
          last = { staff: s, voice, t, it };
          (s.bars[bi] ||= []).push(last);
          if (c.getAttribute('print-object') === 'no' && m == null) it.hid = true;
          if (txt(c, 'time-modification > actual-notes') === '3') it.tu = 3;
          if (pending.has(n)) {
            Object.assign(it, pending.get(n));
            pending.delete(n);
          }
        }
        if (m == null) continue;
        if (alt) (it.sp ||= {})[m] = alt;
        if (c.querySelector('tie[type="start"], tied[type="start"]')) (it.tn ||= []).push(m);
        if (c.querySelector('slur[type="start"]')) it.ss = 1;
        if (c.querySelector('slur[type="stop"]')) it.se = 1;
        for (const [tag, code] of [
          ['staccato', 'st'],
          ['accent', 'ac'],
          ['tenuto', 'te'],
          ['fermata', 'fe'],
        ])
          if (c.querySelector(tag)) (it.art ||= []).push(code);
        const verses = [];
        for (const ly of c.querySelectorAll('lyric')) {
          const line = +ly.getAttribute('number');
          const idx = Number.isInteger(line) && line > 0 && line <= 32 ? line - 1 : verses.length;
          const words = Array.from(ly.querySelectorAll('text'), (x) => x.textContent.trim()).join(' ');
          if (words) verses[idx] = words + (/^(begin|middle)$/.test(txt(ly, 'syllabic')) ? '-' : '');
        }
        if (verses.length) {
          it.ly = verses.join('\n');
          s.lyrics = true;
        }
      }
      if (ending) b.v = ending;
    });
    const label = name + ' ' + txt(def, 'instrument-name'),
      program = +txt(def, 'midi-program') - 1;
    const keyboard =
      /piano|klavier|keyboard|organ|clavecin|harpsichord/i.test(label) ||
      (own.size === 2 && ![...own.values()].some((s) => s.lyrics) && program <= 7);
    for (const [n, s] of [...own].sort((a, b) => a[0] - b[0])) {
      s.clef ||= n === 2 ? 'bass' : 'treble';
      s.sound = scoreSound(label.trim(), program, s.lyrics);
      s.keyboard = keyboard;
      if (own.size > 1) {
        if (keyboard && n <= 2) {
          s.kb = n === 1 ? 'U' : 'L';
          s.name += n === 1 ? ' right hand' : ' left hand';
        } else s.name += ' ' + n;
      } else if (/right hand|left hand/i.test(name) && keyboard)
        s.kb = /right hand/i.test(name) ? 'U' : 'L';
      staves.push(s);
    }
  }
  const ts = bars[0]?.ts || [4, 4],
    key = bars[0]?.key ?? 0;
  let line = 0,
    cap = (ts[0] * 64) / ts[1];
  for (const b of bars) {
    if (!b) throw new Error('Empty measure in MusicXML.');
    if (b.ts) cap = (b.ts[0] * 64) / b.ts[1];
    if (b.newLine) line++;
    b.line = line;
    b.len ||= cap;
  }
  const parts = importedParts(staves, bars);
  tempo ||= tempoGuide.choose(parts, ts, tempoWords);
  return { parts, title, bpm: tempo.bpm, tempo, ts, key, grace };
}

function parseMidi(buf) {
  const dv = new DataView(buf),
    decoder = new TextDecoder(),
    tracks = [],
    lyricTracks = [],
    meters = new Map();
  let pos = 0,
    tempo = null,
    ts = null,
    key = 0;
  const byte = () => dv.getUint8(pos++);
  const read = (n) => {
    const a = new Uint8Array(buf, pos, n);
    pos += n;
    return decoder.decode(a);
  };
  const word = () => byte() * 256 + byte(),
    long = () => word() * 65536 + word();
  const variable = () => {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const b = byte();
      value = value * 128 + (b & 127);
      if (b < 128) return value;
    }
    throw new Error('Invalid MIDI event length.');
  };
  if (read(4) !== 'MThd') throw new Error('Not a MIDI file.');
  const header = long(),
    format = word(),
    ntr = word(),
    div = word();
  if (!div || div & 0x8000) throw new Error('Unsupported MIDI time division.');
  if (format > 1) throw new Error('This MIDI contains separate sequences.');
  pos = 8 + header;
  for (let tr = 0; tr < ntr && pos + 8 <= dv.byteLength; tr++) {
    const id = read(4),
      len = long(),
      end = pos + len;
    if (end > dv.byteLength) throw new Error('Incomplete MIDI track.');
    if (id !== 'MTrk') {
      pos = end;
      continue;
    }
    const channels = new Map(),
      lyrics = [];
    let tick = 0,
      run = 0,
      name = '';
    while (pos < end) {
      tick += variable();
      let status = byte();
      if (status < 128) {
        pos--;
        status = run;
      }
      if (status < 128) throw new Error('Missing MIDI status.');
      if (status === 255) {
        const type = byte(),
          size = variable(),
          next = pos + size;
        if (type === 3)
          name = read(size)
            .replace(/^[:\s]+|[:\s]+$/g, '')
            .slice(0, 60);
        if (type === 5) lyrics.push({ tick, text: read(size).trim() });
        if (type === 81 && size === 3 && !tempo) tempo = byte() * 65536 + word();
        if (type === 88 && size >= 2) {
          const beats = byte(),
            unit = 2 ** byte();
          if (beats > 0 && beats <= 32 && unit <= 32) {
            meters.set(tick, [beats, unit]);
            if (!tick) ts = [beats, unit];
          }
        }
        if (type === 89 && size >= 2 && tick === 0) key = dv.getInt8(pos);
        pos = next;
        continue;
      }
      if (status === 240 || status === 247) {
        const size = variable();
        pos += size;
        continue;
      }
      run = status;
      const hi = status & 240,
        ch = status & 15,
        a = byte(),
        v = hi === 192 || hi === 208 ? 0 : byte();
      if (ch === 9) continue;
      if (!channels.has(ch)) channels.set(ch, { on: new Map(), notes: [], program: 0 });
      const stream = channels.get(ch);
      if (hi === 192) stream.program = a;
      if (hi === 144 && v) {
        if (!stream.on.has(a)) stream.on.set(a, []);
        stream.on.get(a).push(tick);
      } else if (hi === 128 || hi === 144) {
        const start = stream.on.get(a)?.shift();
        if (start != null && tick > start) stream.notes.push({ start, end: tick, m: a });
      }
    }
    pos = end;
    const live = [...channels.values()].filter((s) => s.notes.length);
    if (!live.length && lyrics.length) lyricTracks.push(lyrics);
    live.forEach((s, i) =>
      tracks.push({
        ...s,
        name: (name || 'Part ' + (tracks.length + 1)) + (name && live.length > 1 ? ' ' + (i + 1) : ''),
        lyrics: i ? [] : lyrics,
      }),
    );
  }
  if (!tracks.length) throw new Error('No pitched notes found in this MIDI file.');
  // Some sequencers store words on separate, otherwise silent tracks.
  // Match syllable times to unused note tracks, keeping source order on ties.
  const candidates = tracks
    .filter((t) => !t.lyrics.length)
    .map((track) => ({ track, starts: new Set(track.notes.map((n) => n.start)) }));
  for (const lyrics of lyricTracks) {
    let best = null,
      matches = 0;
    for (const c of candidates) {
      if (c.track.lyrics.length) continue;
      const n = lyrics.reduce((v, l) => v + Number(c.starts.has(l.tick)), 0);
      if (n > matches) {
        matches = n;
        best = c;
      }
    }
    if (best && matches >= lyrics.length * 0.75) best.track.lyrics = lyrics;
  }
  ts ||= [4, 4];
  const bars = [],
    staves = [];
  const quant = (t) => Math.round((t * TPQ) / div / 2) * 2;
  const changes = [...meters].map(([t, m]) => [quant(t), m]).sort((a, b) => a[0] - b[0]);
  const finish = tracks.reduce(
    (max, t) => t.notes.reduce((a, n) => Math.max(a, quant(n.end), quant(n.start) + 2), max),
    0,
  );
  let meter = ts;
  for (let t = 0; t < finish;) {
    if (bars.length >= 10000) throw new Error('MIDI file exceeds 10,000 bars.');
    let change;
    while (changes.length && changes[0][0] <= t) change = meter = changes.shift()[1];
    const end = Math.min(t + (meter[0] * 64) / meter[1], changes[0]?.[0] ?? Infinity);
    bars.push({ start: t, end, len: end - t, line: 0, ts: change });
    t = end;
  }
  for (const track of tracks) {
    const { program, notes, lyrics } = track;
    const name =
      new Map([
        ['sopstaff', 'Soprano'],
        ['altstaff', 'Alto'],
        ['tenstaff', 'Tenor'],
        ['basstaff', 'Bass'],
      ]).get(track.name.toLowerCase()) || track.name;
    const average = notes.reduce((sum, n) => sum + n.m, 0) / notes.length;
    const clef = /tenor/i.test(name) && average < 64 ? 'treble8' : average < 57 ? 'bass' : 'treble';
    const kb = /right hand|^upper$/i.test(name) ? 'U' : /left hand|^lower$/i.test(name) ? 'L' : null;
    const sound = scoreSound(name, program, lyrics.length);
    const staff = { name, clef, kb, sound, keyboard: sound === 'piano' || !!kb, clefs: [], bars: [] };
    const words = new Map(lyrics.map((l) => [quant(l.tick), l.text]));
    notes.sort((a, b) => a.start - b.start || b.m - a.m);
    const starts = [...new Set(notes.map((n) => quant(n.start)))],
      next = new Map(starts.map((s, i) => [s, starts[i + 1]]));
    const groups = new Map();
    let barIndex = 0;
    for (const n of notes) {
      const start = quant(n.start);
      while (start >= bars[barIndex].end) barIndex++;
      let end = Math.max(start + 2, quant(n.end));
      const following = next.get(start);
      // Recover small articulation gaps left by sequencers and our MIDI exporter.
      if (following && end <= following && following - end <= Math.min(4, (following - start) * 0.13))
        end = following;
      else if (end < bars[barIndex].end && bars[barIndex].end - end <= Math.min(4, (end - start) * 0.13))
        end = bars[barIndex].end;
      const id = start + ':' + end;
      if (!groups.has(id)) groups.set(id, { start, end, barIndex, pitches: [] });
      groups.get(id).pitches.push(n.m);
    }
    for (const { start, end, pitches, barIndex } of groups.values()) {
      for (let t = start, i = barIndex; t < end; i++) {
        const stop = Math.min(end, bars[i].end);
        const [m, ...ch] = pitches.sort((a, b) => b - a),
          it = { m, d: stop - t };
        if (ch.length) it.ch = ch;
        if (stop < end) it.tn = pitches;
        if (t === start && words.get(t)) it.ly = words.get(t);
        (staff.bars[i] ||= []).push({ t: t - bars[i].start, voice: '1', it });
        t = stop;
      }
    }
    staves.push(staff);
  }
  const lines = staves.filter((s) => !s.kb);
  if (lines.length === 4 && lines.filter((s) => s.sound === 'choirAah').length >= 3)
    lines.forEach((s) => {
      if (s.sound === 'piano') s.sound = 'choirAah';
    });
  const hint = tempo ? tempoGuide.exact(60000000 / tempo, 'MIDI')
    : { bpm: 120, label: 'MIDI default', estimated: true };
  return { parts: importedParts(staves, bars), ts, key, bpm: hint.bpm, tempo: hint };
}

function openEnsemble(result, filename) {
  const { parts, ts, key, grace } = result;
  const count = parts.reduce(
    (n, p) =>
      n +
      p.items.concat(p.v2 || []).reduce((a, i) => a + (i.m == null ? 0 : 1 + (i.ch?.length || 0)), 0),
    0,
  );
  if (!count) throw new Error('No pitched notes found.');
  stopPlay();
  paper.clear();
  rsUndo.length = 0;
  rsState.clear();
  lp.on = false;
  $('lpBtn').classList.remove('on');
  Object.assign(sc, {
    parts,
    pi: 0,
    neckPart: 0,
    sel: -1,
    cur: parts[0].items.length,
    full: parts.length > 1,
    ts,
    tr: 0,
    trS: 0,
    bm: [],
    bmSel: -1,
    badBars: [],
    scanName: '',
  });
  st.key = KEYS.some((k) => k[0] === key) ? key : 0;
  $('key').value = st.key;
  $('tsn').value = ts[0];
  $('tsd').value = ts[1];
  tempoGuide.install(result.tempo, result.bpm);
  $('title').value = result.title || filename.replace(/\.[^.]+$/, '');
  $('fromBar').value = $('lpFrom').value = $('lpTo').value = '';
  $('fromSel').value = 'start';
  $('rsUndo').style.display = 'none';
  keep('score-conv-full', sc.full ? '1' : null);
  buildParts();
  drawRecording();
  buildFrom();
  $('scoreBox').scrollTop = 0;
  stat(
    'Imported ' +
      count +
      ' notes in ' +
      parts.length +
      ' part' +
      (parts.length === 1 ? '' : 's') +
      ' from ' +
      filename +
      '.' +
      (grace ? ' Skipped ' + grace + ' grace notes.' : '') +
      (parts.length > 1 ? ' Use Parts to solo a line or change its sound.' : ''),
  );
}
