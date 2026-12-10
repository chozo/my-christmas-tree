// Headless logic tests for マイ・クリスマスツリー. Run: node tests/logic.test.js
// Extracts the <script id="core"> block from index.html and evaluates it in a VM sandbox.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const HTML_PATH = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');
const coreSrc = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const allScripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const sandbox = { Math, JSON, Object, Array, isFinite, parseInt };
vm.createContext(sandbox);
vm.runInContext(coreSrc + '\nthis.TreeCore = TreeCore;', sandbox);
const C = sandbox.TreeCore;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok  ' + name); }
  catch (e) { fail++; console.log('  NG  ' + name + '\n      ' + (e && e.message)); }
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/* ---------- mock canvas / context that records calls ---------- */
function mockCtx() {
  const calls = [];
  const grad = () => ({ addColorStop() {} });
  const target = {
    calls, canvas: null,
    createLinearGradient: () => grad(), createRadialGradient: () => grad(),
    measureText: (s) => ({ width: s.length * 7 }),
  };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      return (...args) => { calls.push({ fn: String(k), args }); };
    },
    set(t, k, v) { calls.push({ fn: 'set:' + String(k), args: [v] }); t['_' + String(k)] = v; return true; }
  });
}
function mockCanvasFactory(log) {
  return (w, h) => {
    const ctx = mockCtx();
    const c = { width: w, height: h, getContext: () => ctx, ctx };
    log && log.push({ w, h });
    return c;
  };
}

console.log('== bulbs ==');
test('straight line 180px -> bulbs every 18px (11 bulbs incl. both ends)', () => {
  const b = C.placeBulbs([{ x: 0, y: 0 }, { x: 180, y: 0 }]);
  assert.strictEqual(b.length, 11);
  b.forEach((p, i) => { assert.ok(near(p.x, i * 18), `bulb ${i} x=${p.x}`); assert.ok(near(p.y, 0)); });
});
test('BULB_SPACING constant is 18 (logical px)', () => assert.strictEqual(C.BULB_SPACING, 18));
test('spacing is measured along the path across many short segments', () => {
  // freehand-like polyline: 4px steps along a sine curve
  const pts = [];
  for (let x = 0; x <= 400; x += 4) pts.push({ x, y: 300 + Math.sin(x / 30) * 40 });
  const L = C.pathLength(pts);
  const b = C.placeBulbs(pts);
  assert.strictEqual(b.length, Math.floor(L / 18 + 1e-9) + 1);
  // consecutive bulbs: chord <= 18 and close to 18 (curve is gentle)
  for (let i = 1; i < b.length; i++) {
    const d = Math.hypot(b[i].x - b[i - 1].x, b[i].y - b[i - 1].y);
    assert.ok(d <= 18 + 1e-6 && d > 16.5, `gap ${i} = ${d}`);
  }
});
test('arc-length position of bulb k equals k*18 (L-shaped path)', () => {
  const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 50 }];
  const b = C.placeBulbs(pts);
  // total 60 -> bulbs at s=0,18,36,54
  assert.strictEqual(b.length, 4);
  assert.ok(near(b[1].x, 10) && near(b[1].y, 8));
  assert.ok(near(b[2].y, 26) && near(b[3].y, 44));
});
test('single tap point -> exactly one bulb; empty -> none; duplicate points ignored', () => {
  assert.strictEqual(C.placeBulbs([{ x: 5, y: 5 }]).length, 1);
  assert.strictEqual(C.placeBulbs([]).length, 0);
  assert.strictEqual(C.placeBulbs([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 36, y: 0 }]).length, 3);
});
test('custom spacing parameter honoured', () => {
  assert.strictEqual(C.placeBulbs([{ x: 0, y: 0 }, { x: 100, y: 0 }], 10).length, 11);
});
test('6 light colours exist: warm, colorful, red, gold, blue, white', () => {
  assert.deepStrictEqual(Array.from(C.LIGHT_COLORS), ['warm', 'colorful', 'red', 'gold', 'blue', 'white']);
});
test('colorful cycles colours along the wire; solid colours stay constant', () => {
  const seq = [0, 1, 2, 3, 4, 5, 6].map(i => C.bulbColor('colorful', i, 0));
  assert.strictEqual(new Set(seq.slice(0, 6)).size, 6);
  assert.strictEqual(seq[6], seq[0]);
  assert.notStrictEqual(C.bulbColor('colorful', 0, 1), C.bulbColor('colorful', 0, 0));
  ['warm', 'red', 'gold', 'blue', 'white'].forEach(c => assert.strictEqual(C.bulbColor(c, 0), C.bulbColor(c, 7)));
});

console.log('== catalogue ==');
test('12 charm types with the specified Japanese names', () => {
  assert.deepStrictEqual(Array.from(C.CHARMS, c => c.name),
    ['星', 'ボール', 'ベル', 'リボン', 'キャンディケイン', '靴下', '雪の結晶', 'ジンジャーマン', 'プレゼント', '松ぼっくり', 'トナカイ', 'ツリートップ星']);
});
test('ball has colour variants red/gold/silver/blue/pink', () => {
  assert.ok(C.CHARM_MAP.ball.colorable);
  ['red', 'gold', 'silver', 'blue', 'pink'].forEach(k => assert.ok(C.CHARM_COLORS[k], k));
});
test('sizes S<M<L (kept for old saves / tile icons)', () => assert.ok(C.SIZES.S < C.SIZES.M && C.SIZES.M < C.SIZES.L));
test('3 trees and 4 backgrounds', () => {
  assert.deepStrictEqual(Array.from(C.TREES), ['classic', 'snowy', 'white']);
  assert.deepStrictEqual(Array.from(C.BGS), ['night', 'room', 'snow', 'dusk']);
});
test('every charm type draws with Canvas paths (no fillText / emoji) in every colour & size', () => {
  C.CHARMS.forEach(m => C.COLOR_IDS.forEach(col => ['S', 'M', 'L'].forEach(sz => {
    const ctx = mockCtx();
    C.drawCharm(ctx, { type: m.id, color: col, size: sz, x: 100, y: 100 }, true);
    const fns = ctx.calls.map(c => c.fn);
    assert.ok(!fns.includes('fillText') && !fns.includes('strokeText'), m.id + ' uses text');
    assert.ok(fns.some(f => /arc|lineTo|ellipse|fillRect|bezierCurveTo|quadraticCurveTo/.test(f)), m.id + ' draws no path');
  })));
});

console.log('== hit tests ==');
test('isOnTree: centre of tree yes, sky corner no, tree-top spot yes', () => {
  assert.ok(C.isOnTree(270, 400));
  assert.ok(!C.isOnTree(20, 40));
  assert.ok(!C.isOnTree(520, 300));
  assert.ok(C.isOnTree(270, 85));
});
test('hitCharm returns topmost charm; findWireAt finds wire near the stroke', () => {
  const charms = [{ id: 1, type: 'ball', size: 'M', x: 100, y: 100 }, { id: 2, type: 'bell', size: 'M', x: 105, y: 100 }];
  assert.strictEqual(C.hitCharm(charms, 104, 100).id, 2);
  assert.strictEqual(C.hitCharm(charms, 300, 300), null);
  const wires = [{ id: 3, color: 'red', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }];
  assert.strictEqual(C.findWireAt(wires, 50, 8).id, 3);
  assert.strictEqual(C.findWireAt(wires, 50, 40), null);
});

console.log('== state save / load ==');
function sample() {
  const s = C.defaultState();
  s.tree = 'snowy'; s.bg = 'dusk'; s.lit = false; // v10: no snow / blink fields
  s.charms.push({ id: 1, type: 'ball', color: 'pink', size: 'L', x: 200.123, y: 300.456 });
  s.charms.push({ id: 2, type: 'topstar', color: 'gold', size: 'M', x: 270, y: 100 });
  s.wires.push({ id: 3, color: 'colorful', points: [{ x: 10, y: 20 }, { x: 30.55, y: 40.44 }, { x: 80, y: 90 }] });
  s.nextId = 4;
  return s;
}
test('serialize -> deserialize round trip preserves everything (coords rounded to 0.1)', () => {
  const s = sample();
  const r = C.deserialize(C.serialize(s));
  assert.strictEqual(r.tree, 'snowy'); assert.strictEqual(r.bg, 'dusk');
  assert.strictEqual(r.lit, false); assert.strictEqual(r.snow, undefined); assert.strictEqual(r.blink, undefined); // v10
  assert.strictEqual(r.charms.length, 2);
  assert.deepStrictEqual({ ...r.charms[0] }, { id: 1, type: 'ball', color: 'pink', size: 'L', x: 200.1, y: 300.5 });
  assert.strictEqual(r.wires.length, 1); assert.strictEqual(r.wires[0].color, 'colorful');
  assert.deepStrictEqual(Array.from(r.wires[0].points, p => [p.x, p.y]), [[10, 20], [30.6, 40.4], [80, 90]]);
  assert.strictEqual(r.nextId, 4);
  // second round trip is stable
  assert.strictEqual(C.serialize(C.deserialize(C.serialize(r))), C.serialize(r));
});
test('bulbs derived from restored wire match the original wire', () => {
  const s = sample();
  const pts = []; for (let x = 0; x <= 300; x += 5) pts.push({ x, y: 400 + x * 0.3 });
  s.wires[0].points = pts;
  const r = C.deserialize(C.serialize(s));
  assert.strictEqual(C.placeBulbs(r.wires[0].points).length, C.placeBulbs(pts).length);
});
test('saveTo / loadFrom with a localStorage-like store', () => {
  const mem = {};
  const store = { setItem: (k, v) => { mem[k] = String(v); }, getItem: k => (k in mem ? mem[k] : null) };
  assert.ok(C.saveTo(store, sample()));
  assert.ok(mem[C.STORAGE_KEY]);
  const r = C.loadFrom(store);
  assert.strictEqual(r.charms.length, 2); assert.strictEqual(r.bg, 'dusk');
});
test('missing / corrupt / hostile storage falls back to defaults safely', () => {
  const empty = { getItem: () => null };
  assert.deepStrictEqual(JSON.parse(JSON.stringify(C.loadFrom(empty))), JSON.parse(JSON.stringify(C.defaultState())));
  assert.strictEqual(C.deserialize('{not json').charms.length, 0);
  const thrower = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
  assert.strictEqual(C.loadFrom(thrower).tree, 'classic');
  assert.strictEqual(C.saveTo(thrower, sample()), false);
  const bad = C.deserialize(JSON.stringify({ tree: 'pink', bg: 1, charms: [{ type: 'bomb', x: 1, y: 1 }, { type: 'ball', x: 'a', y: 2 }, { type: 'ball', x: 9999, y: -5, size: 'XL', color: 'neon' }], wires: [{ color: 'purple', p: [1, 2] }, { color: 'red', p: [1, 2, 'x', 4, 5, 6] }] }));
  assert.strictEqual(bad.tree, 'classic'); assert.strictEqual(bad.bg, 'night');
  assert.strictEqual(bad.charms.length, 1);
  assert.deepStrictEqual([bad.charms[0].x, bad.charms[0].y, bad.charms[0].size, bad.charms[0].color], [540, 0, 'M', 'red']);
  assert.strictEqual(bad.wires.length, 1); assert.strictEqual(bad.wires[0].points.length, 2);
  assert.ok(bad.charms[0].id > 0 && bad.wires[0].id > 0 && bad.charms[0].id !== bad.wires[0].id);
});

console.log('== export & watermark ==');
test('renderExport produces a 1080x1920 canvas drawn at 2x logical scale', () => {
  const log = [];
  const c = C.renderExport(sample(), mockCanvasFactory(log));
  assert.strictEqual(c.width, 1080); assert.strictEqual(c.height, 1920);
  assert.deepStrictEqual(log, [{ w: 1080, h: 1920 }]);
  const st = c.ctx.calls.find(x => x.fn === 'setTransform');
  assert.deepStrictEqual(st.args, [2, 0, 0, 2, 0, 0]);
  assert.ok(c.ctx.calls.length > 200, 'scene actually redrawn');
});
test('export draws the watermark text bottom-right', () => {
  const c = C.renderExport(sample(), mockCanvasFactory());
  const ft = c.ctx.calls.filter(x => x.fn === 'fillText');
  assert.strictEqual(ft.length, 1);
  assert.strictEqual(ft[0].args[0], 'マイ・クリスマスツリー game.chozo.net');
  assert.ok(ft[0].args[1] > C.W * 0.9 && ft[0].args[2] > C.H * 0.95, 'position bottom-right');
  const align = c.ctx.calls.find(x => x.fn === 'set:textAlign');
  assert.strictEqual(align.args[0], 'right');
});
test('on-screen render (no watermark option) draws no watermark', () => {
  const ctx = mockCtx();
  C.drawScene(ctx, sample(), { t: 1 });
  assert.strictEqual(ctx.calls.filter(x => x.fn === 'fillText').length, 0);
});
test('lit vs unlit: glow uses additive blending only when lit', () => {
  const s = sample(); s.wires[0].points = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  s.lit = true; let ctx = mockCtx(); C.drawScene(ctx, s, { t: 0 });
  assert.ok(ctx.calls.some(x => x.fn === 'set:globalCompositeOperation' && x.args[0] === 'lighter'));
  s.lit = false; ctx = mockCtx(); C.drawScene(ctx, s, { t: 0 });
  assert.ok(!ctx.calls.some(x => x.fn === 'set:globalCompositeOperation' && x.args[0] === 'lighter'));
});
test('all tree x background combinations render without throwing', () => {
  C.TREES.forEach(t => C.BGS.forEach(b => {
    const s = sample(); s.tree = t; s.bg = b;
    C.renderExport(s, mockCanvasFactory());
  }));
});

console.log('== share decision ==');
test('navigator.share + canShare(files) -> share; otherwise download', () => {
  const file = { name: 'x.png' };
  assert.strictEqual(C.chooseShareMethod({ share() {}, canShare: () => true }, file), 'share');
  assert.strictEqual(C.chooseShareMethod({ share() {}, canShare: () => false }, file), 'download');
  assert.strictEqual(C.chooseShareMethod({ share() {} }, file), 'download');
  assert.strictEqual(C.chooseShareMethod({}, file), 'download');
  assert.strictEqual(C.chooseShareMethod({ share() {}, canShare: () => { throw new Error('x'); } }, file), 'download');
  assert.strictEqual(C.chooseShareMethod({ share() {}, canShare: () => true }, null), 'download');
});

console.log('== file hygiene ==');
test('no "<a href=" anywhere in the JS (or the whole file)', () => {
  allScripts.forEach(s => assert.ok(!/<a\s+href\s*=/i.test(s)));
  assert.ok(!/<a\s+href\s*=/i.test(html));
});
test('single file: no external src/href, no @import, no web fonts, no ES modules', () => {
  assert.ok(!/<script[^>]+src=/i.test(html));
  // v15: the only <link> is the favicon, served next to index.html (public/favicon.svg → ./favicon.svg)
  const links = html.match(/<link[^>]*>/gi) || [];
  assert.deepStrictEqual(links, ['<link rel="icon" href="./favicon.svg" type="image/svg+xml">']);
  assert.ok(!/@import|@font-face|url\(\s*['"]?https?:/i.test(html));
  assert.ok(!/type=["']module["']/i.test(html));
  // v15: absolute URLs only for game.chozo.net (OGP meta tags need absolute URLs)
  assert.ok(!/https?:\/\//i.test(html.replace(/https:\/\/game\.chozo\.net\//g, '').replace(/game\.chozo\.net/g, '')));
});
test('all inline scripts parse', () => {
  allScripts.forEach(s => new vm.Script(s));
});


/* ===================== v2: BGM ===================== */
console.log('== v2 BGM: melody / loop ==');
const B = C.BGM;
// The table from SPEC_v2_BGM.md, typed in independently of index.html
const SPEC_V1 = 'E4:1 E4:1 E4:2 | E4:1 E4:1 E4:2 | E4:1 G4:1 C4:1 D4:1 | E4:4 | F4:1 F4:1 F4:1 F4:1 | F4:1 E4:1 E4:1 E4:1 | E4:1 D4:1 D4:1 E4:1 | D4:2 G4:2';
const SPEC_V2 = 'E4:1 E4:1 E4:2 | E4:1 E4:1 E4:2 | E4:1 G4:1 C4:1 D4:1 | E4:4 | F4:1 F4:1 F4:1 F4:1 | F4:1 E4:1 E4:1 E4:1 | G4:1 G4:1 F4:1 D4:1 | C4:4';
const parseBars = (t) => t.split('|').map(bar => bar.trim().split(/\s+/).map(x => { const [n, b] = x.split(':'); return [n, Number(b)]; }));
const melody = Array.from(B.MELODY, n => [n[0], n[1]]);
test('verse 1 melody (notes + beats) equals the SPEC table', () => {
  assert.deepStrictEqual(melody.slice(0, parseBars(SPEC_V1).flat().length), parseBars(SPEC_V1).flat());
});
test('verse 2 melody equals the SPEC table (only the last line differs from verse 1)', () => {
  const n1 = parseBars(SPEC_V1).flat().length;
  assert.deepStrictEqual(melody.slice(n1), parseBars(SPEC_V2).flat());
  assert.strictEqual(melody.length, n1 + parseBars(SPEC_V2).flat().length);
});
test('every bar is exactly 4 beats (4/4) and each verse is 8 bars = 32 beats', () => {
  [SPEC_V1, SPEC_V2].forEach(v => { const bars = parseBars(v); assert.strictEqual(bars.length, 8); bars.forEach(b => assert.strictEqual(b.reduce((a, n) => a + n[1], 0), 4)); });
  // and the implementation's timeline never lets a note cross a bar line
  Array.from(B.TIMELINE).forEach(e => assert.ok(Math.floor(e.beat / 4) === Math.floor((e.beat + e.beats - 1) / 4), 'note crosses bar at beat ' + e.beat));
});
test('loop total = 64 beats; at ♩=116 the loop is 64*60/116 = 33.103 s', () => {
  assert.strictEqual(B.TEMPO, 116);
  assert.strictEqual(B.LOOP_BEATS, 64);
  assert.ok(near(B.BEAT, 60 / 116));
  assert.ok(near(B.LOOP_SEC, 64 * 60 / 116), 'loop sec ' + B.LOOP_SEC);
  assert.ok(near(B.LOOP_SEC, 33.1034, 1e-4));
});
test('note frequencies are equal-tempered C-major pitches (A4=440)', () => {
  assert.ok(near(B.noteFreq('A4'), 440));
  assert.ok(near(B.noteFreq('C4'), 261.6256, 1e-3));
  assert.ok(near(B.noteFreq('E4'), 329.6276, 1e-3));
  assert.ok(near(B.noteFreq('G4'), 391.9954, 1e-3));
  melody.forEach(n => assert.ok(/^[CDEFGAB]4$/.test(n[0]), 'C-major natural note in octave 4: ' + n[0]));
});
test('chords: one per bar, only C / F / G, bass on beats 1 & 3 = chord root, light chord on 2 & 4', () => {
  assert.strictEqual(B.CHORDS.length, 16);
  Array.from(B.CHORDS).forEach(c => assert.ok(['C', 'F', 'G'].includes(c)));
  assert.strictEqual(B.CHORDS[15], 'C'); // ends home
  for (let b = 0; b < 64; b++) {
    const ev = Array.from(B.eventsAt(b)), chord = B.CHORDS[Math.floor(b / 4)], pos = b % 4;
    const bass = ev.filter(e => e.kind === 'bass'), ch = ev.filter(e => e.kind === 'chord');
    if (pos === 0 || pos === 2) {
      assert.strictEqual(bass.length, 1); assert.strictEqual(ch.length, 0);
      assert.strictEqual(bass[0].note.replace(/\d/, ''), chord, 'bass root at beat ' + b);
      assert.ok(bass[0].freq < 140, 'bass is low');
    } else {
      assert.strictEqual(ch.length, 1); assert.strictEqual(bass.length, 0);
      assert.strictEqual(ch[0].notes.length, 3);
      assert.ok(ch[0].notes.some(n => n.replace(/\d/, '') === chord), 'triad contains root');
    }
    assert.strictEqual(ev.filter(e => e.kind === 'jingle').length, 1, 'sleigh bell on every beat');
  }
});
test('melody events land on the right beats and loop every 64 beats', () => {
  let b = 0;
  melody.forEach(([n, len]) => {
    const m = Array.from(B.eventsAt(b)).filter(e => e.kind === 'melody');
    assert.strictEqual(m.length, 1); assert.strictEqual(m[0].note, n); assert.ok(near(m[0].dur, len * 60 / 116));
    for (let k = 1; k < len; k++) assert.strictEqual(Array.from(B.eventsAt(b + k)).filter(e => e.kind === 'melody').length, 0);
    b += len;
  });
  for (let k = 0; k < 64; k++) assert.strictEqual(JSON.stringify(B.eventsAt(k)), JSON.stringify(B.eventsAt(k + 64)));
});

/* mock (Offline)AudioContext that records node starts — scheduler runs in Node */
function mockAudio() {
  const starts = [];
  const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, value: 0 });
  const node = (kind, extra) => Object.assign({ kind, connect() {}, disconnect() {} }, extra);
  const ctx = {
    sampleRate: 8000, currentTime: 0, destination: node('dest'), starts,
    createGain: () => node('gain', { gain: param() }),
    createOscillator: () => node('osc', { frequency: param(), type: '', start(t) { starts.push({ kind: 'osc', t, f: this.frequency._f }); }, stop() {} }),
    createBiquadFilter: () => node('biquad', { frequency: param(), Q: param(), type: '' }),
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => node('src', { buffer: null, start(t) { starts.push({ kind: 'noise', t }); } }),
  };
  return ctx;
}
test('scheduler: two loops back to back — loop 2 is loop 1 shifted by exactly LOOP_SEC (no gap at the seam)', () => {
  const a = mockAudio(), m = B.createMaster(a);
  B.scheduleRange(a, m, 0, 128, 1.0);
  const t1 = a.starts.filter(s => s.t < 1.0 + B.LOOP_SEC - 1e-9).map(s => s.t - 1.0);
  const t2 = a.starts.filter(s => s.t >= 1.0 + B.LOOP_SEC - 1e-9).map(s => s.t - 1.0 - B.LOOP_SEC);
  assert.strictEqual(t1.length, t2.length);
  t1.forEach((t, i) => assert.ok(near(t, t2[i], 1e-9)));
  // every beat (incl. the one right after the seam) has sound starting on it
  for (let k = 0; k < 128; k++) assert.ok(a.starts.some(s => near(s.t, 1.0 + k * B.BEAT, 1e-9)), 'beat ' + k);
  assert.ok(a.starts.some(s => near(s.t, 1.0 + B.LOOP_SEC, 1e-9) && s.kind === 'osc'), 'downbeat of loop 2');
});
test('master gain is modest (0.15..0.25)', () => assert.ok(B.MASTER_GAIN >= 0.15 && B.MASTER_GAIN <= 0.25, String(B.MASTER_GAIN)));

console.log('== v2 BGM (v10: always on, no saved ON/OFF) ==');
test('PNG export is unaffected by the BGM setting (identical draw calls)', () => {
  const calls = (bgm) => { const s = sample(); s.bgm = bgm; return JSON.stringify(C.renderExport(s, mockCanvasFactory()).ctx.calls); };
  assert.strictEqual(calls(true), calls(false));
});

console.log('== v2 BGM: file hygiene ==');
test('BGM code has no external URL / audio file / fetch, and no "<a href="', () => {
  const core = html.match(/\/\* ---- BGM ----[\s\S]*?\/\* ---- end BGM ---- \*\//);
  const app = html.match(/\/\* ---------- BGM \(v2\) ---------- \*\/[\s\S]*?\/\* ---------- persistence ---------- \*\//);
  assert.ok(core && app, 'BGM sections found');
  [core[0], app[0]].forEach(src => {
    assert.ok(src.length > 1000);
    assert.ok(!/https?:|\/\/[a-z0-9.-]+\.[a-z]{2,}\//i.test(src), 'no URL');
    assert.ok(!/\.(mp3|ogg|wav|m4a|aac|flac|mid)\b/i.test(src), 'no audio file names');
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|new\s+Audio\s*\(|decodeAudioData|<audio/i.test(src), 'no loading of audio');
    assert.ok(!/<a\s+href\s*=/i.test(src));
  });
  assert.ok(!/<audio|<source/i.test(html));
});

console.log('== v3 title screen ==');
const FORBIDDEN = require('./title-forbidden.js');
const titleHtml = (html.match(/<div id="title"[\s\S]*?\n  <\/div>\n<\/div>/) || [''])[0];
const titleJs = (html.match(/\/\* ---------- title screen \(v3\) ---------- \*\/[\s\S]*?\/\* ---------- boot ---------- \*\//) || [''])[0];
test('title markup and title JS sections found', () => { assert.ok(titleHtml.length > 200 && titleJs.length > 1000); });
test('title has exactly one button (「はじめる」) and no links / inputs / other choices', () => {
  assert.strictEqual((titleHtml.match(/<button/g) || []).length, 1);
  assert.ok(/<button id="tStart"[^>]*>はじめる<\/button>/.test(titleHtml));
  assert.ok(!/<a[\s>]|<input|<select|<textarea|href=|onclick=/i.test(titleHtml));
  assert.ok(!/createElement\(\s*['"](a|button|input|select)['"]\s*\)/.test(titleJs), 'JS adds no buttons/links');
});
test('title text: service name + one catch line only; no how-to words (static source)', () => {
  const visible = titleHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.strictEqual(visible, 'じぶんだけのツリーを かざろう！ はじめる');
  const jsStrings = (titleJs.match(/'[^'\n]*'/g) || []).join(' ');
  FORBIDDEN.forEach(w => { assert.ok(!titleHtml.includes(w), 'html has ' + w); assert.ok(!jsStrings.includes(w), 'js has ' + w); });
  assert.ok(/\['マイ・', \d+\], \['クリスマス', \d+\], \['ツリー', \d+\]/.test(titleJs), 'logo letters = マイ・クリスマスツリー');
});
test('title is not remembered: no extra localStorage key / "seen" flag', () => {
  assert.ok(!/localStorage|setItem|getItem|store\./.test(titleJs));
  // v2_backup/index.html（旧版）があればそれと比較。無い環境では v13 時点の数（1か所）と比較する。
  const v2 = path.join(__dirname, '..', 'v2_backup', 'index.html');
  const expected = fs.existsSync(v2) ? (fs.readFileSync(v2, 'utf8').match(/setItem\(/g) || []).length : 1;
  assert.strictEqual((html.match(/setItem\(/g) || []).length, expected);
});
test('title: no external assets / fonts, no "<a href=" (font = system stack only)', () => {
  const css = (html.match(/\/\* ---------- v3 title screen ---------- \*\/[\s\S]*?<\/style>/) || [''])[0];
  assert.ok(css.length > 1000);
  assert.ok(!/url\(|@import|@font-face|https?:/i.test(css + titleHtml + titleJs));
  assert.ok(!/<a\s+href\s*=/i.test(titleJs));
});
test('sampleState: valid scene (sanitize round-trip is lossless)', () => {
  const s = C.sampleState();
  const back = C.deserialize(C.serialize(s));
  assert.strictEqual(C.serialize(back), C.serialize(s));
  assert.ok(s.charms.length >= 10 && s.wires.length >= 3);
});
test('sampleState: every charm sits on the tree, garlands use valid light colours, ids unique', () => {
  const s = C.sampleState();
  s.charms.forEach(c => assert.ok(C.isOnTree(c.x, c.y) || c.type === 'topstar', c.type + ' on tree'));
  s.wires.forEach(w => { assert.ok(C.LIGHT_COLORS.includes(w.color)); assert.ok(C.placeBulbs(w.points).length >= 5); });
  const ids = s.charms.concat(s.wires).map(o => o.id);
  assert.strictEqual(new Set(ids).size, ids.length);
});
test('sampleState returns a fresh object each call (never mutates / aliases saved state)', () => {
  const a = C.sampleState(); a.charms.length = 0;
  assert.ok(C.sampleState().charms.length >= 10);
  assert.strictEqual(C.defaultState().charms.length, 0);
});
test('isEmptyState: empty default → true; any charm or wire → false', () => {
  const s = C.defaultState(); assert.strictEqual(C.isEmptyState(s), true);
  s.charms.push({ id: 1, type: 'ball', color: 'red', size: 'M', x: 270, y: 400 }); assert.strictEqual(C.isEmptyState(s), false);
  const t = C.defaultState(); t.wires.push({ id: 1, color: 'warm', points: [{ x: 1, y: 1 }] }); assert.strictEqual(C.isEmptyState(t), false);
});
test('PNG export draws only the scene state (sample/title never part of renderExport)', () => {
  const e = C.defaultState();
  const a = JSON.stringify(C.renderExport(e, mockCanvasFactory()).ctx.calls);
  const b = JSON.stringify(C.renderExport(C.deserialize(C.serialize(e)), mockCanvasFactory()).ctx.calls);
  assert.strictEqual(a, b);
  assert.ok(!/sampleState|titleOpen/.test(html.match(/function renderExport[\s\S]*?\n  }\n/)[0]));
});

console.log('== v4 photo mode ==');
const ids = (list) => Array.from(list, o => o.id);
const photoState = () => {
  const s = C.defaultState();
  s.charms.push({ id: 1, type: 'ball', color: 'red', size: 'M', x: 270, y: 400 });
  s.wires.push({ id: 2, color: 'warm', points: [{ x: 200, y: 300 }, { x: 340, y: 300 }] });
  s.nextId = 3;
  C.setScene(s, 'photo');
  s.charms.push({ id: 3, type: 'star', color: 'gold', size: 'L', x: 20, y: 30 });
  s.wires.push({ id: 4, color: 'blue', points: [{ x: 10, y: 900 }, { x: 530, y: 900 }] });
  s.nextId = 5; s.photoSig = '1200x900:abc123'; s.photo = { z: 1.5, x: -20, y: 35 };
  return s;
};
test('fitWithin: long side capped at 2048, aspect ratio kept (landscape / portrait / square)', () => {
  assert.strictEqual(C.PHOTO_MAX, 2048);
  let r = C.fitWithin(4032, 3024); assert.deepStrictEqual([r.w, r.h], [2048, 1536]);
  r = C.fitWithin(3000, 4000); assert.deepStrictEqual([r.w, r.h], [1536, 2048]);
  r = C.fitWithin(5000, 5000); assert.deepStrictEqual([r.w, r.h], [2048, 2048]);
  r = C.fitWithin(12000, 1000); assert.strictEqual(r.w, 2048); assert.ok(near(r.w / r.h, 12, 0.05), 'ratio ' + r.w / r.h);
  [[4032, 3024], [1179, 2556], [8000, 6000], [2049, 1000]].forEach(([w, h]) => {
    const f = C.fitWithin(w, h); assert.ok(Math.max(f.w, f.h) <= 2048); assert.ok(Math.abs(f.w / f.h - w / h) < 0.01 * (w / h));
  });
});
test('fitWithin: images already <= 2048 are never upscaled', () => {
  assert.deepStrictEqual({ ...C.fitWithin(1200, 900) }, { w: 1200, h: 900, scale: 1 });
  assert.deepStrictEqual({ ...C.fitWithin(2048, 100) }, { w: 2048, h: 100, scale: 1 });
});
// v5 (spec v5): cover-fit replaced by contain x 0.92 — the v4 "covers the view" check is updated to "whole photo visible".
test('fitRect (v5, was coverRect): whole photo visible inside the view, centred, ratio kept (never cropped at zoom 1)', () => {
  [[1200, 900], [900, 1600], [1080, 1920], [3000, 1000], [500, 2000]].forEach(([pw, ph]) => {
    const r = C.fitRect(pw, ph);
    assert.ok(r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= 540 + 1e-9 && r.y + r.h <= 960 + 1e-9, 'inside ' + pw + 'x' + ph);
    assert.ok(near(r.w, 540 * 0.92) || near(r.h, 960 * 0.92), 'tight (92%) on one axis');
    assert.ok(near(r.w / r.h, pw / ph, 1e-9));
    assert.ok(near(r.x + r.w / 2, 270) && near(r.y + r.h / 2, 480));
  });
});
// v5: margins are no longer a dark solid colour — the snowscape scene is drawn first (spec v5 変更2).
test('fitRect: zoom and offset; margins show the snowscape drawn first by drawPhotoLayer (no dark fill)', () => {
  const r = C.fitRect(1200, 900, { z: 2, x: 30, y: -40 });
  assert.ok(near(r.w, 540 * 0.92 * 2) && near(r.x + r.w / 2, 300) && near(r.y + r.h / 2, 440));
  const m = C.fitRect(1200, 900, { z: 0.8, x: 0, y: 0 });
  assert.ok(m.y > 0 && m.y + m.h < 960 && m.x > 0, 'margins all round');
  const ctx = mockCtx();
  C.drawPhotoLayer(ctx, { width: 1200, height: 900 }, 1200, 900, { z: 0.8, x: 0, y: 0 });
  const fill = ctx.calls.find(c => c.fn === 'fillRect');
  assert.deepStrictEqual(fill.args, [0, 0, 540, 960], 'full-view backdrop first');
  assert.ok(ctx.calls.findIndex(c => c.fn === 'fillRect') < ctx.calls.findIndex(c => c.fn === 'drawImage'), 'backdrop before the photo');
  const ref = mockCtx(); C.drawBackground(ref, 'snow');
  const nBg = ref.calls.length;
  assert.deepStrictEqual(JSON.stringify(ctx.calls.slice(0, nBg)), JSON.stringify(ref.calls), 'backdrop = the snowscape scene');
  assert.ok(!ctx.calls.some(c => c.fn === 'set:fillStyle' && c.args[0] === '#0e1120'), 'no v4 dark solid fill');
});
test('clampAdjust: zoom limited to 0.5..4, photo cannot be pushed out of view', () => {
  let a = C.clampAdjust({ z: 99, x: 0, y: 0 }, 1200, 900); assert.strictEqual(a.z, 4);
  a = C.clampAdjust({ z: 0.01, x: 0, y: 0 }, 1200, 900); assert.strictEqual(a.z, 0.5);
  a = C.clampAdjust({ z: 1, x: 99999, y: -99999 }, 1200, 900);
  const r = C.fitRect(1200, 900, a);
  assert.ok(r.x <= 540 - 60 + 1e-6 && r.y + r.h >= 60 - 1e-6, 'at least 60px still visible');
  a = C.clampAdjust({ z: NaN, x: 'a', y: null }, 1200, 900); assert.deepStrictEqual({ ...a }, { z: 1, x: 0, y: 0 });
});
test('charm placement: photo mode accepts the whole view; tree mode keeps the tree-shape check', () => {
  const t = C.defaultState(), p = C.defaultState(); p.scene = 'photo';
  let offTree = 0;
  for (let x = 0; x <= 540; x += 30) for (let y = 0; y <= 960; y += 30) {
    assert.ok(C.canPlaceCharm(p, x, y), `photo (${x},${y})`);
    assert.strictEqual(C.canPlaceCharm(t, x, y), C.isOnTree(x, y));
    if (!C.isOnTree(x, y)) offTree++;
  }
  assert.ok(offTree > 300, 'most of the grid is off the tree');
  assert.ok(C.canPlaceCharm(p, 0, 0) && C.canPlaceCharm(p, 540, 960));
  assert.ok(!C.canPlaceCharm(p, -1, 10) && !C.canPlaceCharm(p, 10, 961));
});
test('tree / photo keep separate decorations (setScene swaps, ids stay unique)', () => {
  const s = photoState();
  assert.strictEqual(s.scene, 'photo');
  assert.deepStrictEqual(ids(s.charms), [3]); assert.deepStrictEqual(ids(s.decos.classic.charms), [1]); // v8: alt -> decos[<tree kind>]
  C.setScene(s, 'tree');
  assert.deepStrictEqual([ids(s.charms), ids(s.wires)], [[1], [2]]);
  C.setScene(s, 'tree'); assert.deepStrictEqual(ids(s.charms), [1], 'no-op when already there');
  C.setScene(s, 'bogus'); assert.strictEqual(s.scene, 'tree');
  C.setScene(s, 'photo'); assert.deepStrictEqual([ids(s.charms), ids(s.wires)], [[3], [4]]);
});
test('replacing the photo resets ONLY the photo decorations + adjustment (from either scene)', () => {
  const s = photoState();
  assert.ok(C.photoChangeNeedsConfirm(s, '640x480:ffff'), 'different photo with decorations -> confirm');
  assert.ok(!C.photoChangeNeedsConfirm(s, '1200x900:abc123'), 'same photo -> no confirm');
  C.resetPhotoDeco(s, '640x480:ffff');
  assert.strictEqual(s.charms.length + s.wires.length, 0);
  assert.deepStrictEqual({ ...s.photo }, { z: 1, x: 0, y: 0 }); assert.strictEqual(s.photoSig, '640x480:ffff');
  assert.deepStrictEqual([ids(s.decos.classic.charms), ids(s.decos.classic.wires)], [[1], [2]], 'tree decorations kept'); // v8: alt -> decos
  const t = photoState(); C.setScene(t, 'tree');
  C.resetPhotoDeco(t, 'x');
  assert.strictEqual(C.photoDeco(t).charms.length + C.photoDeco(t).wires.length, 0); assert.deepStrictEqual(ids(t.charms), [1]); // v8: alt -> photoDeco
  const e = C.defaultState(); e.photoSig = 'a'; assert.ok(!C.photoChangeNeedsConfirm(e, 'b'), 'no decorations -> nothing to lose');
});
test('save data: photo pixels are never included — only decorations, adjustment and a short fingerprint', () => {
  const s = photoState();
  s.photoImage = { data: new Array(5000).fill(255) }; s.img = 'data:image/png;base64,AAAA'; // stray fields must not leak
  const json = C.serialize(s), o = JSON.parse(json);
  assert.deepStrictEqual(Object.keys(o).sort(), ['decos', 'bg', 'charms', 'lit', 'music', 'photo', 'photoBg', 'photoSig', 'scene', 'tree', 'v', 'wires'].sort()); // v6: + photoBg; v8: alt -> decos; v10: - snow / blink / bgm; v15: + music
  assert.deepStrictEqual(Object.keys(o.photo).sort(), ['x', 'y', 'z']);
  assert.ok(!/data:|base64|image|blob/i.test(json)); assert.ok(json.length < 1000, json.length + ' chars');
  assert.ok(typeof o.photoSig === 'string' && o.photoSig.length <= 64);
  const mem = {}; const store = { setItem: (k, v) => { mem[k] = v; }, getItem: (k) => (k in mem ? mem[k] : null) };
  C.saveTo(store, s); assert.deepStrictEqual(Object.keys(mem), [C.STORAGE_KEY]);
  assert.ok(!/data:|base64/.test(html.match(/function serialize[\s\S]*?\n  }\n/)[0]));
});
test('save / load round trip keeps scene, both decoration sets, adjustment and fingerprint', () => {
  const s = photoState(), back = C.deserialize(C.serialize(s));
  assert.strictEqual(C.serialize(back), C.serialize(s));
  assert.strictEqual(back.scene, 'photo'); assert.deepStrictEqual({ ...back.photo }, { z: 1.5, x: -20, y: 35 });
  assert.strictEqual(back.nextId, 5);
});
test('v1-v3 saves load as tree mode with empty photo set; junk photo fields are sanitised', () => {
  const v3 = JSON.stringify({ v: 1, tree: 'snowy', bg: 'room', snow: true, lit: true, blink: 'steady', bgm: false, charms: [{ id: 1, type: 'ball', color: 'red', size: 'M', x: 270, y: 400 }], wires: [] });
  const r = C.deserialize(v3);
  assert.strictEqual(r.scene, 'tree'); assert.strictEqual(r.charms.length, 1); assert.strictEqual(C.decoOf(r, 'photo').charms.length, 0); // v8: alt -> decoOf
  assert.deepStrictEqual({ ...r.photo }, { z: 1, x: 0, y: 0 }); assert.strictEqual(r.photoSig, '');
  const j = C.deserialize(JSON.stringify({ scene: 'video', photo: { z: 50, x: 1e9, y: 'a' }, photoSig: '<img src=x>', alt: { charms: [{ id: 1, type: 'ball', x: 1, y: 1 }] }, charms: [{ id: 1, type: 'bell', x: 5, y: 5 }] }));
  assert.strictEqual(j.scene, 'tree'); assert.strictEqual(j.photo.z, C.ZOOM_MAX); assert.strictEqual(j.photo.x, 4000); assert.strictEqual(j.photo.y, 0);
  assert.strictEqual(j.photoSig, '');
  assert.notStrictEqual(j.charms[0].id, j.decos.photo.charms[0].id, 'duplicate id across scenes renumbered'); // v8: legacy alt -> decos.photo
});
test('photoSignature: deterministic, includes size, differs for different pixels', () => {
  const a = new Uint8Array(1024).map((_, i) => i * 7), b = a.slice(); b[100] ^= 0xf0;
  assert.strictEqual(C.photoSignature(1200, 900, a), C.photoSignature(1200, 900, a));
  assert.ok(/^1200x900:[0-9a-f]+$/.test(C.photoSignature(1200, 900, a)));
  assert.notStrictEqual(C.photoSignature(1200, 900, a), C.photoSignature(1200, 900, b));
  assert.notStrictEqual(C.photoSignature(1200, 900, a), C.photoSignature(900, 1200, a));
});
// v5 (spec v5 書き出しの変更): photo export = the screen as seen, 1080x1920 (v4: photo aspect ratio).
test('photo export (v5): 1080x1920 = snowscape + fitted photo + decorations + watermark; tree export unchanged', () => {
  const s = photoState(), log = [];
  const c = C.renderExport(s, mockCanvasFactory(log), { img: { width: 1200, height: 900 }, w: 1200, h: 900 });
  assert.deepStrictEqual(log, [{ w: 1080, h: 1920 }]); assert.deepStrictEqual([c.width, c.height], [1080, 1920]);
  const calls = c.ctx.calls;
  assert.deepStrictEqual(calls.find(x => x.fn === 'setTransform').args, [2, 0, 0, 2, 0, 0], 'view scaled x2 like the tree export');
  const iBg = calls.findIndex(x => x.fn === 'fillRect'), iImg = calls.findIndex(x => x.fn === 'drawImage');
  const iCharm = calls.findIndex(x => x.fn === 'translate' && x.args[0] === 20 && x.args[1] === 30);
  const iWm = calls.findIndex(x => x.fn === 'fillText' && x.args[0] === C.WATERMARK);
  assert.ok(iBg >= 0 && iBg < iImg && iImg < iCharm && iCharm < iWm, `order backdrop ${iBg} < photo ${iImg} < charm ${iCharm} < watermark ${iWm}`);
  const r = C.fitRect(1200, 900, s.photo);
  assert.deepStrictEqual(calls[iImg].args.slice(1).map(v => Math.round(v * 1000) / 1000), [r.x, r.y, r.w, r.h].map(v => Math.round(v * 1000) / 1000), 'photo at the on-screen rect');
  assert.ok(near(calls[iWm].args[1], 540 - 14) && near(calls[iWm].args[2], 960 - 12), 'watermark bottom-right');
  const log2 = []; C.renderExport(s, mockCanvasFactory(log2)); assert.deepStrictEqual(log2, [{ w: 1080, h: 1920 }], 'no photo -> 1080x1920');
  const t = photoState(); C.setScene(t, 'tree'); const log3 = [];
  const ct = C.renderExport(t, mockCanvasFactory(log3), { img: {}, w: 1200, h: 900 }); assert.deepStrictEqual(log3, [{ w: 1080, h: 1920 }], 'tree mode ignores photo');
  assert.ok(!ct.ctx.calls.some(x => x.fn === 'drawImage'), 'tree export draws no photo');
});
test('photo export (v5) is the same drawing as the screen (export calls = on-screen drawScene calls)', () => {
  const s = photoState(); s.photo = { z: 1, x: 0, y: 0 };
  const ph = { img: { width: 1200, height: 900 }, w: 1200, h: 900 };
  const c = C.renderExport(s, mockCanvasFactory(), ph);
  const scr = mockCtx(); C.drawScene(scr, s, { t: 0, exportFrame: true, watermark: true, photo: ph });
  const strip = (cs) => JSON.stringify(cs.filter(x => x.fn !== 'setTransform'));
  assert.strictEqual(strip(c.ctx.calls), strip(scr.calls));
});
// v5: snow falls in photo mode too (spec v5: 写真モードの下地は雪景色、降雪も従来どおり). v4 checked "no snow".
test('photo mode (v5/v10): snowscape backdrop, snow always falls (no 雪 switch), no tree; decorations still drawn', () => {
  const s = photoState();
  const ctx = mockCtx(); C.drawScene(ctx, s, { t: 1, photo: { img: {}, w: 1200, h: 900 } });
  const arcs = ctx.calls.filter(c => c.fn === 'arc').length;
  const ctx2 = mockCtx(); const s2 = photoState(); C.drawScene(ctx2, s2, { t: 1, photo: { img: {}, w: 1200, h: 900 }, flakes: [] });
  assert.strictEqual(arcs - ctx2.calls.filter(c => c.fn === 'arc').length, 120, 'the 120 static flakes are drawn');
  const pl = mockCtx(); C.drawPhotoLayer(pl, {}, 1200, 900, s2.photo);
  const tr = mockCtx(); C.drawTree(tr, s2.tree);
  assert.strictEqual(JSON.stringify(ctx2.calls.slice(0, pl.calls.length)), JSON.stringify(pl.calls), 'background = photo layer only');
  assert.notStrictEqual(JSON.stringify(ctx2.calls.slice(pl.calls.length, pl.calls.length + 3)), JSON.stringify(tr.calls.slice(0, 3)), 'no tree after it');
  assert.ok(ctx.calls.some(c => c.fn === 'translate' && c.args[0] === 20 && c.args[1] === 30), 'photo charm drawn');
  const ctx3 = mockCtx(); C.drawScene(ctx3, s, { t: 1, hideDeco: true });
  assert.ok(!ctx3.calls.some(c => c.fn === 'translate'), 'hideDeco (no photo yet): no decorations');
  const bg = mockCtx(); C.drawBackground(bg, 'snow');
  assert.strictEqual(JSON.stringify(ctx3.calls.slice(0, bg.calls.length)), JSON.stringify(bg.calls), 'placeholder also on the snowscape');
});
test('photo code: no network APIs, no "<a href=", pixels never go to storage', () => {
  const app = (html.match(/\/\* ---------- v4 photo mode \(app\) ---------- \*\/[\s\S]*?function refreshUI/) || [''])[0];
  const core = (html.match(/\/\* ---------- v4 photo mode: pure helpers ---------- \*\/[\s\S]*?function deserialize/) || [''])[0];
  assert.ok(app.length > 3000 && core.length > 1500, 'sections found');
  const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  [app, core].map(noComments).forEach(src => {
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|FormData|\.submit\(/.test(src), 'no network');
    assert.ok(!/https?:\/\//.test(src), 'no URL');
    assert.ok(!/localStorage|setItem|toDataURL|toBlob/.test(src), 'no storage / encoding of the photo');
    assert.ok(!/<a\s+href\s*=/i.test(src));
  });
  assert.ok(/<input type="file" id="photoInput" accept="image\/\*"/.test(html));
  assert.ok(/imageOrientation:\s*'from-image'/.test(app), 'EXIF orientation honoured');
  assert.ok(!/<a\s+href\s*=/i.test(allScripts.join('\n')), 'no "<a href=" in any JS');
});

console.log('== v5 photo fit / transparency ==');
const fitCheck = (pw, ph, expW, expH) => {
  const r = C.fitRect(pw, ph);
  assert.ok(near(r.w, expW, 1e-6) && near(r.h, expH, 1e-6), `${pw}x${ph} -> ${r.w}x${r.h} (expected ${expW}x${expH})`);
  assert.ok(near(r.x, (540 - expW) / 2) && near(r.y, (960 - expH) / 2), 'centred');
  return r;
};
test('v5 constants: contain x 0.92 on the snowscape', () => {
  assert.strictEqual(C.PHOTO_FIT, 0.92); assert.strictEqual(C.PHOTO_BACKDROP, 'snow');
});
test('fitRect landscape 1200x900: width = 92% of 540, height by ratio, snowscape above/below and at the sides', () => {
  const r = fitCheck(1200, 900, 496.8, 372.6);
  assert.ok(near(r.scale, 0.414)); assert.ok(r.x > 20 && r.y > 290);
  fitCheck(4000, 1000, 496.8, 124.2);
});
test('fitRect portrait: 1080x1920 (9:16) -> 92% of both axes; 1536x2048 (3:4) -> width-limited; 500x2000 -> height-limited', () => {
  fitCheck(1080, 1920, 496.8, 883.2);
  fitCheck(1536, 2048, 496.8, 662.4);
  fitCheck(500, 2000, 220.8, 883.2);
});
test('fitRect square 2048x2048 / 300x300: 496.8 square, same size regardless of pixel count', () => {
  fitCheck(2048, 2048, 496.8, 496.8);
  fitCheck(300, 300, 496.8, 496.8);
});
test('fitRect: zoom scales the contain x 0.92 base (z=1/0.92*... can fill or overflow the view like v4)', () => {
  const r = C.fitRect(1080, 1920, { z: 1 / 0.92, x: 0, y: 0 });
  assert.ok(near(r.w, 540) && near(r.h, 960) && near(r.x, 0) && near(r.y, 0), 'z = 1/0.92 fills a 9:16 view exactly');
  const big = C.fitRect(1200, 900, { z: 3, x: 0, y: 0 });
  assert.ok(big.h > 960 && big.w > 540, 'zoomed in: larger than the view (cropped like v4 cover)');
  const a = C.clampAdjust({ z: 1, x: 0, y: 0 }, 1200, 900);
  assert.deepStrictEqual({ ...a }, { z: 1, x: 0, y: 0 }, 'default is accepted as-is');
});
test('hasTransparency: detects transparent / semi-transparent pixels; opaque buffers are false', () => {
  const opaque = new Uint8ClampedArray(64 * 4).fill(255);
  assert.strictEqual(C.hasTransparency(opaque), false);
  const one = opaque.slice(); one[4 * 37 + 3] = 0; assert.strictEqual(C.hasTransparency(one), true, 'one fully transparent pixel');
  const semi = opaque.slice(); semi[4 * 5 + 3] = 128; assert.strictEqual(C.hasTransparency(semi), true, 'semi-transparent');
  const almost = opaque.slice(); almost[3] = 252; assert.strictEqual(C.hasTransparency(almost), false, 'JPEG-ish rounding (>=250) counts as opaque');
  assert.strictEqual(C.hasTransparency(new Uint8ClampedArray(0)), false);
});
test('transparent photo -> composited over the snowscape: backdrop first, photo drawn source-over, no fill under the photo', () => {
  const ctx = mockCtx();
  C.drawPhotoLayer(ctx, { width: 800, height: 800 }, 800, 800, C.defaultPhotoAdj());
  const iImg = ctx.calls.findIndex(c => c.fn === 'drawImage');
  const bg = mockCtx(); C.drawBackground(bg, 'snow');
  assert.ok(iImg >= bg.calls.length, 'snowscape completely drawn before the photo');
  const between = ctx.calls.slice(bg.calls.length, iImg);
  assert.ok(!between.some(c => c.fn === 'fillRect' || c.fn === 'fill' || c.fn === 'clearRect'), 'nothing painted under the photo after the backdrop: ' + JSON.stringify(between.map(c => c.fn)));
  const op = between.filter(c => c.fn === 'set:globalCompositeOperation').map(c => c.args[0]);
  assert.deepStrictEqual(op, ['source-over'], 'normal alpha compositing');
  assert.ok(!ctx.calls.slice(iImg + 1).some(c => c.fn === 'fillRect'), 'nothing painted over the photo either');
});
test('the app checks transparency on decode and uses it only for the message (same drawing path for every photo)', () => {
  const app = (html.match(/\/\* ---------- v4 photo mode \(app\) ---------- \*\/[\s\S]*?function refreshUI/) || [''])[0];
  assert.ok(/C\.hasTransparency\(/.test(app) && /alpha: alpha/.test(app));
  assert.ok(/'透過画像を' \+ C\.PHOTO_BG_NAMES\[C\.photoBgOf\(state\)\] \+ 'に重ねました'/.test(app)); // v6: names the chosen background (v5: fixed 「雪景色」)
  assert.ok(!/alpha/.test(html.match(/function drawPhotoLayer[\s\S]*?\n  }\n/)[0]), 'drawPhotoLayer has no alpha special-case');
});

console.log('== v6 photo background selection ==');
const drawCalls = (fn) => { const c = mockCtx(); fn(c); return JSON.stringify(c.calls); };
test('v7 constants: 3 photo backgrounds in order 雪景色 → 夜景 → 夕暮れ (家の中 removed); default stays the snowscape', () => {
  assert.deepStrictEqual([...C.PHOTO_BGS], ['snow', 'night', 'dusk']);
  assert.deepStrictEqual({ ...C.PHOTO_BG_NAMES }, { snow: '雪景色', night: '夜景', dusk: '夕暮れ' });
  assert.ok(!Object.values(C.PHOTO_BG_NAMES).includes('家の中'), 'no 家の中 among the photo names');
  assert.strictEqual(C.defaultState().photoBg, 'snow'); assert.strictEqual(C.PHOTO_BACKDROP, 'snow');
  assert.deepStrictEqual({ ...C.BG_NAMES }, { night: '夜空', room: '暖かい室内', snow: '雪景色', dusk: '夕暮れ' }, 'tree-mode names unchanged');
});
test('v6/v7 save data: photoBg is saved / restored; older saves, junk and a saved 家の中 (v6 room) fall back to the snowscape', () => {
  const s = photoState(); s.photoBg = 'dusk';
  const back = C.deserialize(C.serialize(s));
  assert.strictEqual(back.photoBg, 'dusk'); assert.strictEqual(C.serialize(back), C.serialize(s));
  const v6room = JSON.parse(C.serialize(photoState())); v6room.photoBg = 'room';
  const rb = C.deserialize(JSON.stringify(v6room));
  assert.strictEqual(rb.photoBg, 'snow', 'v7: saved room -> snowscape'); assert.strictEqual(C.photoBgOf({ photoBg: 'room' }), 'snow');
  assert.strictEqual(JSON.parse(C.serialize(Object.assign(photoState(), { photoBg: 'room' }))).photoBg, 'snow', 'room is never written back');
  const v5 = JSON.parse(C.serialize(photoState())); delete v5.photoBg;
  assert.strictEqual(C.deserialize(JSON.stringify(v5)).photoBg, 'snow', 'v5 save -> snowscape');
  ['tree', 'NIGHT', 3, null, '<a>'].forEach(j => assert.strictEqual(C.deserialize(JSON.stringify({ ...v5, photoBg: j })).photoBg, 'snow', String(j)));
  C.PHOTO_BGS.forEach(b => assert.strictEqual(C.deserialize(JSON.stringify({ ...v5, photoBg: b })).photoBg, b));
  const t = C.defaultState(); t.photoBg = 'dusk'; t.bg = 'room';
  const tb = C.deserialize(C.serialize(t)); assert.strictEqual(tb.bg, 'room'); assert.strictEqual(tb.photoBg, 'dusk', 'tree bg and photo bg kept apart');
});
test('v6 drawPhotoLayer: each background is drawn first (= drawBackground), then the photo; no fill under the photo', () => {
  ['snow', 'night', 'dusk'].forEach(bg => {
    const ref = mockCtx(); C.drawBackground(ref, bg);
    const ctx = mockCtx(); C.drawPhotoLayer(ctx, { width: 800, height: 800 }, 800, 800, C.defaultPhotoAdj(), bg, 1.3);
    assert.strictEqual(JSON.stringify(ctx.calls.slice(0, ref.calls.length)), JSON.stringify(ref.calls), bg + ': backdrop = scene');
    const iImg = ctx.calls.findIndex(c => c.fn === 'drawImage');
    assert.ok(iImg >= ref.calls.length, bg);
    assert.ok(!ctx.calls.slice(ref.calls.length, iImg).some(c => c.fn === 'fillRect' || c.fn === 'fill' || c.fn === 'clearRect'), bg + ': nothing painted between backdrop and photo');
  });
  assert.strictEqual(drawCalls(c => C.drawPhotoLayer(c, {}, 10, 10, C.defaultPhotoAdj())), drawCalls(c => C.drawPhotoLayer(c, {}, 10, 10, C.defaultPhotoAdj(), 'snow')), 'no bg -> snowscape (v5 behaviour)');
  assert.strictEqual(drawCalls(c => C.drawPhotoLayer(c, {}, 10, 10, C.defaultPhotoAdj(), 'bogus')), drawCalls(c => C.drawPhotoLayer(c, {}, 10, 10, C.defaultPhotoAdj(), 'snow')), 'unknown bg -> snowscape');
});
test('v7 photo mode never draws 家の中: a room request is drawn as the snowscape; fireplace code kept; tree-mode room unchanged', () => {
  const room = mockCtx(); C.drawBackground(room, 'room');
  const fp = mockCtx(); C.drawFireplace(fp);
  const fl = mockCtx(); C.drawFireFlames(fl, 2.5);
  const nR = room.calls.length, nF = fp.calls.length, nL = fl.calls.length;
  assert.ok(nF > 30 && nL > 20, `fireplace code kept: fireplace ${nF} calls, flames ${nL} calls`);
  const img = { width: 800, height: 800 };
  assert.strictEqual(drawCalls(c => C.drawPhotoLayer(c, img, 800, 800, C.defaultPhotoAdj(), 'room', 2.5)), drawCalls(c => C.drawPhotoLayer(c, img, 800, 800, C.defaultPhotoAdj(), 'snow', 2.5)), 'photo layer: room -> snowscape');
  assert.strictEqual(drawCalls(c => C.drawPhotoBackdrop(c, 'room')), drawCalls(c => C.drawBackground(c, 'snow')), 'backdrop: room -> snowscape, no fireplace');
  const tr = mockCtx(); C.drawScene(tr, C.defaultState(), {}); const tRoom = C.defaultState(); tRoom.bg = 'room';
  const tr2 = mockCtx(); C.drawScene(tr2, tRoom, {});
  assert.strictEqual(JSON.stringify(tr2.calls.slice(0, nR)), JSON.stringify(room.calls), 'tree mode 暖かい室内 still drawn');
  assert.notStrictEqual(JSON.stringify(tr2.calls.slice(nR, nR + nF)), JSON.stringify(fp.calls), 'tree room: no fireplace after the room');
});
test('v6 fireplace geometry: lower part of the room, firebox ends above the control panel (y < 740), wide', () => {
  const F = C.FIRE;
  assert.ok(F.top >= 400 && F.boxBot <= 735 && F.hearthY === F.boxBot, JSON.stringify(F));
  assert.ok(F.w >= 340 && F.boxW >= 200 && F.boxBot - F.boxTop >= 160);
  assert.ok(F.x >= 0 && F.x + F.w <= 540 && near(F.x + F.w / 2, 270), 'centred');
});
test('v6 flames animate: deterministic per t, different between t values; the static backdrop does not depend on t', () => {
  const a = drawCalls(c => C.drawFireFlames(c, 0)), b = drawCalls(c => C.drawFireFlames(c, 0)), d = drawCalls(c => C.drawFireFlames(c, 0.37));
  assert.strictEqual(a, b); assert.notStrictEqual(a, d);
  // v13: lit bulbs twinkle with t, so the backdrop comparison is done with the lights OFF (lit:false)
  const f1 = drawCalls(c => C.drawScene(c, Object.assign(photoState(), { photoBg: 'room', lit: false }), { t: 0, staticLayer: {}, photoLayer: {} }));
  const f2 = drawCalls(c => C.drawScene(c, Object.assign(photoState(), { photoBg: 'room', lit: false }), { t: 1.1, staticLayer: {}, photoLayer: {} }));
  assert.strictEqual(f1, f2, 'v7: a saved room (-> snowscape) has no flames; nothing animated in the backdrop');
  const n1 = drawCalls(c => C.drawScene(c, Object.assign(photoState(), { photoBg: 'night', lit: false }), { t: 0, staticLayer: {}, photoLayer: {} }));
  const n2 = drawCalls(c => C.drawScene(c, Object.assign(photoState(), { photoBg: 'night', lit: false }), { t: 1.1, staticLayer: {}, photoLayer: {} }));
  assert.strictEqual(n1, n2, 'other backgrounds: nothing animated in the backdrop');
});
test('v7 on-screen photo frame (static path): backdrop layer → photo layer → decorations; no flames for any photo background', () => {
  const SL = { tag: 'static' }, PL = { tag: 'photo' };
  C.PHOTO_BGS.concat(['room']).forEach(bg => {
    const s = Object.assign(photoState(), { photoBg: bg });
    const ctx = mockCtx(); C.drawScene(ctx, s, { t: 0.5, staticLayer: SL, photoLayer: PL });
    const di = ctx.calls.map((c, i) => [c, i]).filter(([c]) => c.fn === 'drawImage');
    assert.strictEqual(di[0][0].args[0], SL, bg); assert.strictEqual(di[0][1], 0, bg);
    assert.strictEqual(di[1][0].args[0], PL, bg); assert.strictEqual(di[1][1], 1, bg + ': photo layer right after the backdrop (no flames)');
    const iCharm = ctx.calls.findIndex(x => x.fn === 'translate' && x.args[0] === 20 && x.args[1] === 30);
    assert.ok(iCharm > di[1][1], bg + ': decorations above the photo');
  });
  const t = C.defaultState(); const tc = mockCtx(); C.drawScene(tc, t, { staticLayer: SL, photoLayer: PL });
  assert.strictEqual(tc.calls.filter(c => c.fn === 'drawImage').length, 1, 'tree mode: only the static layer (photo layer ignored)');
});
test('v6 export: 1080x1920 with the chosen background (= the screen drawing at t = 0)', () => {
  C.PHOTO_BGS.forEach(bg => {
    const s = Object.assign(photoState(), { photoBg: bg });
    const ph = { img: { width: 1000, height: 1000 }, w: 1000, h: 1000 };
    const log = [], c = C.renderExport(s, mockCanvasFactory(log), ph);
    assert.deepStrictEqual(log, [{ w: 1080, h: 1920 }]);
    const ref = mockCtx(); C.drawPhotoLayer(ref, ph.img, 1000, 1000, s.photo, bg, 0);
    const calls = c.ctx.calls.filter(x => x.fn !== 'setTransform');
    assert.strictEqual(JSON.stringify(calls.slice(0, ref.calls.length)), JSON.stringify(ref.calls), bg + ': export starts with the chosen backdrop + photo');
  });
});
test('v6 app wiring (v12: chosen on the target screen): photo uses PHOTO_BGS + photo names, trees BGS; no "<a href=" in JS', () => {
  const app = allScripts.join('\n');
  assert.ok(/id === 'photo' \? \{ list: C\.PHOTO_BGS, names: C\.PHOTO_BG_NAMES, key: 'photoBg' \} : \{ list: C\.BGS, names: C\.BG_NAMES, key: 'bg' \}/.test(app));
  assert.ok(/state\.photoBg = pick\.photoBg/.test(app) && /state\.bg = pick\.bg/.test(app), '決定 applies the chosen background (photo: its own)');
  assert.ok(!/id="btnBg"/.test(html) && !/\$\('btnBg'\)/.test(app), 'v12: no 背景 button on the decorating screen');
  assert.ok(!allScripts.some(x => x.includes('<a href=')), 'no <a href= in JS');
});

console.log('== v8 targets (SPEC_v8_TARGETS.md) ==');
const ch = (id, x, y, type) => ({ id, type: type || 'ball', color: 'red', size: 'M', x, y });
test('v8: 7 targets in the spec order with the spec button names; 3 trees + 3 figures are drawn targets', () => {
  assert.deepStrictEqual(Array.from(C.TARGETS), ['classic', 'snowy', 'white', 'snowman', 'reindeer', 'bonsai', 'photo']);
  assert.deepStrictEqual(Array.from(C.TARGETS, t => C.TARGET_NAMES[t]), ['ツリー（クラシック）', 'ツリー（雪化粧）', '白ツリー', '雪だるま', 'トナカイ', '盆栽（松）', '画像アップロード']);
  assert.deepStrictEqual(Array.from(C.TREES), ['classic', 'snowy', 'white']);
  assert.deepStrictEqual(Array.from(C.DRAWN), ['classic', 'snowy', 'white', 'snowman', 'reindeer', 'bonsai']);
});
test('v8 対象内: snowman accepts both snowballs only (not arms / sky / ground)', () => {
  const S = C.SNOWMAN;
  [[S.top.x, S.top.y], [S.bot.x, S.bot.y], [S.top.x + S.top.r - 2, S.top.y], [S.bot.x - S.bot.r + 2, S.bot.y], [270, 445]].forEach(([x, y]) => assert.ok(C.isOnTarget('snowman', x, y), `in ${x},${y}`));
  [[50, 418], [492, 410], [40, 100], [270, S.top.y - S.top.r - 12], [100, 760], [S.bot.x + S.bot.r + 10, S.bot.y]].forEach(([x, y]) => assert.ok(!C.isOnTarget('snowman', x, y), `out ${x},${y}`));
});
test('v8 対象内: reindeer accepts body, neck and head (incl. snout); not antlers / legs / tail tip / sky', () => {
  const R = C.REINDEER;
  [[R.body.x, R.body.y], [R.body.x + R.body.rx - 3, R.body.y], [R.head.x, R.head.y], [R.snout.x - 20, R.snout.y], [195, 385]].forEach(([x, y]) => assert.ok(C.isOnTarget('reindeer', x, y), `in ${x},${y}`));
  [[230, 112], [150, 184], [214, 650], [424, 700], [214, 730], [40, 80], [500, 300], [480, 600]].forEach(([x, y]) => assert.ok(!C.isOnTarget('reindeer', x, y), `out ${x},${y}`));
});
test('v8 対象内: bonsai accepts the 5 foliage pads and the pot; not the bare trunk / sky / ground', () => {
  C.BONSAI.pads.forEach(p => { assert.ok(C.isOnTarget('bonsai', p.x, p.y)); assert.ok(C.isOnTarget('bonsai', p.x + p.rx - 3, p.y)); });
  [[270, 700], [140, 655], [395, 660], [200, 730]].forEach(([x, y]) => assert.ok(C.isOnTarget('bonsai', x, y), `pot ${x},${y}`));
  [[262, 600], [290, 452], [40, 120], [500, 160], [270, 790], [120, 720], [480, 650]].forEach(([x, y]) => assert.ok(!C.isOnTarget('bonsai', x, y), `out ${x},${y}`));
});
test('v8 対象内: trees keep isOnTree exactly; image target = whole view; canPlaceCharm follows the active target', () => {
  for (let x = 0; x <= 540; x += 18) for (let y = 0; y <= 960; y += 24) {
    C.TREES.forEach(t => assert.strictEqual(C.isOnTarget(t, x, y), C.isOnTree(x, y)));
    assert.ok(C.isOnTarget('photo', x, y));
  }
  assert.ok(!C.isOnTarget('photo', -1, 5) && !C.isOnTarget('bogus', 270, 400));
  const s = C.defaultState();
  C.TARGETS.forEach(t => { C.setTarget(s, t); assert.strictEqual(C.canPlaceCharm(s, 50, 418), C.isOnTarget(t, 50, 418), t); });
  C.setTarget(s, 'snowman'); assert.ok(C.canPlaceCharm(s, 270, 590) && !C.canPlaceCharm(s, 40, 100));
});
test('v8: every target keeps its own decorations across switches; ids stay unique; save/load keeps all 7 sets', () => {
  const s = C.defaultState(); let id = 1;
  C.TARGETS.forEach((t, k) => {
    C.setTarget(s, t);
    assert.strictEqual(C.targetOf(s), t); assert.strictEqual(s.charms.length, 0, t + ' starts empty');
    for (let i = 0; i <= k; i++) s.charms.push(ch(id++, 270, 400 + i));
    if (k % 2) s.wires.push({ id: id++, color: 'warm', points: [{ x: 10, y: 10 }, { x: 100, y: 10 }] });
  });
  s.nextId = id;
  C.TARGETS.forEach((t, k) => { C.setTarget(s, t); assert.strictEqual(s.charms.length, k + 1, t); assert.strictEqual(s.wires.length, k % 2, t); });
  C.setTarget(s, 'reindeer');
  assert.strictEqual(s.scene, 'tree'); assert.strictEqual(s.tree, 'reindeer');
  const back = C.deserialize(C.serialize(s));
  assert.strictEqual(C.serialize(back), C.serialize(s));
  assert.strictEqual(C.targetOf(back), 'reindeer'); assert.strictEqual(back.charms.length, 5);
  C.TARGETS.forEach((t, k) => assert.strictEqual(C.decoOf(back, t).charms.length, k + 1, t));
  const all = []; C.TARGETS.forEach(t => { const d = C.decoOf(back, t); d.charms.concat(d.wires).forEach(o => all.push(o.id)); });
  assert.strictEqual(new Set(all).size, all.length, 'unique ids');
  const o = JSON.parse(C.serialize(back));
  assert.ok(!('reindeer' in o.decos), 'active target lives in charms/wires, not in decos');
  C.setTarget(back, 'photo'); assert.strictEqual(back.scene, 'photo'); assert.strictEqual(back.tree, 'reindeer', 'last drawn target remembered');
  C.setScene(back, 'tree'); assert.strictEqual(C.targetOf(back), 'reindeer', 'v4 setScene(tree) -> last drawn target');
  C.setTarget(back, 'nope'); assert.strictEqual(C.targetOf(back), 'reindeer');
});
test('v8: empty targets are not written; a fresh state saves decos = {}', () => {
  const s = C.defaultState(); C.setTarget(s, 'snowman'); C.setTarget(s, 'bonsai');
  assert.deepStrictEqual(JSON.parse(C.serialize(s)).decos, {});
  assert.deepStrictEqual(JSON.parse(C.serialize(C.defaultState())).decos, {});
});
test('v8 migration: a v7 tree-mode save -> its tree kind keeps the tree decorations, the photo set goes to 画像アップロード', () => {
  const v7 = { v: 1, tree: 'white', bg: 'snow', snow: true, lit: true, blink: 'steady', bgm: true, scene: 'tree',
    charms: [ch(1, 270, 400), ch(2, 300, 500)], wires: [{ id: 3, color: 'red', p: [10, 10, 50, 50] }],
    alt: { charms: [ch(4, 20, 30, 'star')], wires: [] }, photo: { z: 1.2, x: 5, y: 6 }, photoSig: '1200x900:abc', photoBg: 'night' };
  const r = C.deserialize(JSON.stringify(v7));
  assert.strictEqual(C.targetOf(r), 'white'); assert.deepStrictEqual(ids(r.charms), [1, 2]); assert.deepStrictEqual(ids(r.wires), [3]);
  assert.deepStrictEqual(ids(C.decoOf(r, 'photo').charms), [4]);
  ['classic', 'snowy', 'snowman', 'reindeer', 'bonsai'].forEach(t => assert.strictEqual(C.decoOf(r, t).charms.length, 0, t));
  assert.strictEqual(r.photoSig, '1200x900:abc'); assert.strictEqual(r.photoBg, 'night'); assert.strictEqual(r.photo.z, 1.2);
  const o = JSON.parse(C.serialize(r));
  assert.ok(!('alt' in o) && o.v === 2 && o.decos.photo.charms.length === 1, 'written back in the v8 format');
});
test('v8 migration: a v7 photo-mode save -> photo set stays on 画像アップロード, tree set goes to the saved tree kind', () => {
  const v7 = { v: 1, tree: 'snowy', bg: 'night', scene: 'photo', charms: [ch(1, 20, 30, 'star')], wires: [],
    alt: { charms: [ch(2, 270, 400), ch(3, 270, 500)], wires: [{ id: 4, color: 'warm', p: [1, 2, 3, 4] }] }, photoSig: 'x' };
  const r = C.deserialize(JSON.stringify(v7));
  assert.strictEqual(C.targetOf(r), 'photo'); assert.deepStrictEqual(ids(r.charms), [1]);
  assert.deepStrictEqual(ids(C.decoOf(r, 'snowy').charms), [2, 3]); assert.deepStrictEqual(ids(C.decoOf(r, 'snowy').wires), [4]);
  assert.strictEqual(C.decoOf(r, 'classic').charms.length, 0);
  const v1 = C.deserialize(JSON.stringify({ tree: 'classic', charms: [ch(1, 270, 400)] })); // v1-v3: no scene / alt
  assert.strictEqual(C.targetOf(v1), 'classic'); assert.strictEqual(v1.charms.length, 1); assert.deepStrictEqual(Object.keys(v1.decos), []);
});
test('v8: junk in decos is ignored safely (unknown targets, prototype keys, bad sets, active target duplicates)', () => {
  const j = C.deserialize('{"tree":"snowman","charms":[{"id":1,"type":"ball","x":270,"y":590}],"decos":{"bogus":{"charms":[{"type":"ball","x":1,"y":1}]},"__proto__":{"charms":[{"type":"ball","x":2,"y":2}]},"snowman":{"charms":[{"id":9,"type":"bell","x":3,"y":3}]},"bonsai":5,"reindeer":{"charms":"x","wires":[{"color":"neon","p":[1,2]}]},"photo":{"charms":[{"id":1,"type":"star","x":4,"y":4}]}}}');
  assert.strictEqual(C.targetOf(j), 'snowman'); assert.deepStrictEqual(ids(j.charms), [1]);
  assert.deepStrictEqual(Object.keys(j.decos).sort(), ['photo']);
  assert.notStrictEqual(j.decos.photo.charms[0].id, 1, 'duplicate id renumbered');
  assert.strictEqual(C.deserialize('{"tree":"unicorn"}').tree, 'classic');
});
test('v8 viewOf: shows a target with its own decorations without touching the state', () => {
  const s = C.defaultState(); s.charms.push(ch(1, 270, 400)); s.nextId = 2;
  C.setTarget(s, 'bonsai'); s.charms.push(ch(2, 268, 228)); C.setTarget(s, 'classic');
  const before = C.serialize(s);
  const v = C.viewOf(s, 'bonsai');
  assert.strictEqual(v.tree, 'bonsai'); assert.strictEqual(v.scene, 'tree'); assert.deepStrictEqual(ids(v.charms), [2]);
  assert.deepStrictEqual(ids(C.viewOf(s, 'classic').charms), [1]); assert.strictEqual(C.viewOf(s, 'photo').scene, 'photo');
  assert.strictEqual(C.viewOf(s, 'snowman').charms.length, 0);
  assert.strictEqual(C.serialize(s), before, 'state unchanged');
});
test('v8 drawing: figures are Canvas paths only (no text / images), deterministic, and differ from each other and the trees', () => {
  const d = {};
  C.DRAWN.forEach(t => { d[t] = drawCalls(c => C.drawTarget(c, t)); assert.strictEqual(d[t], drawCalls(c => C.drawTarget(c, t)), t + ' deterministic'); });
  C.FIGURES.forEach(t => {
    const ctx = mockCtx(); C.drawTarget(ctx, t);
    assert.ok(ctx.calls.length > 80, t + ' has real drawing (' + ctx.calls.length + ' calls)');
    assert.ok(!ctx.calls.some(x => /fillText|strokeText|drawImage/.test(x.fn)), t + ': paths only');
  });
  assert.strictEqual(new Set(Object.values(d)).size, 6, 'all six drawn targets look different');
  C.TREES.forEach(t => assert.strictEqual(d[t], drawCalls(c => C.drawTree(c, t)), t + ': trees drawn by the v1-v7 drawTree'));
});
test('v8 scene: figure = chosen background (4 kinds) + figure + decorations; every figure x background renders', () => {
  C.FIGURES.forEach(t => C.BGS.forEach(bg => {
    const s = C.defaultState(); C.setTarget(s, t); s.bg = bg; s.snow = false; s.charms.push(ch(1, 270, 470)); s.nextId = 2;
    const ref = mockCtx(); C.drawBackground(ref, bg); const fig = mockCtx(); C.drawTarget(fig, t);
    const ctx = mockCtx(); C.drawScene(ctx, s, {});
    assert.strictEqual(JSON.stringify(ctx.calls.slice(0, ref.calls.length + fig.calls.length)), JSON.stringify(ref.calls.concat(fig.calls)), t + '/' + bg);
    assert.ok(ctx.calls.some(x => x.fn === 'translate' && x.args[0] === 270 && x.args[1] === 470), 'charm drawn');
  }));
});
test('v8 export: figures export at 1080x1920 = the on-screen drawing (+ watermark)', () => {
  C.FIGURES.forEach(t => {
    const s = C.defaultState(); C.setTarget(s, t); s.snow = false; s.charms.push(ch(1, 270, 470));
    const log = [], c = C.renderExport(s, mockCanvasFactory(log));
    assert.deepStrictEqual(log, [{ w: 1080, h: 1920 }]);
    const scr = mockCtx(); C.drawScene(scr, s, { t: 0, exportFrame: true, watermark: true });
    assert.strictEqual(JSON.stringify(c.ctx.calls.filter(x => x.fn !== 'setTransform')), JSON.stringify(scr.calls), t);
  });
});
test('v8 app wiring (static): 「ツリー」 switch replaced by 「対象」; target screen outside the title; no new storage key', () => {
  assert.ok(!/id="btnTree"/.test(html) && !/id="btnTarget"/.test(html) && /<button id="btnBack" type="button"[^>]*>‹ もどる<\/button>/.test(html)); // v12: 「‹ もどる」 replaces 「対象」
  assert.ok(/<div id="targets"[^>]*>/.test(html) && /<button id="tgGo" type="button">決定<\/button>/.test(html));
  assert.ok(!/id="targets"|tgGo|tgList/.test(titleHtml), 'title markup unchanged (one button)');
  assert.ok(html.indexOf('id="targets"') < html.indexOf('<div id="title"'), 'target screen sits under the title');
  assert.strictEqual((html.match(/setItem\(/g) || []).length, 1, 'still one save path');
  assert.ok(!allScripts.some(x => x.includes('<a href=')), 'no <a href= in JS');
});

console.log('== v9 no snow indoors (v10: no 雪 switch, snow follows the background) ==');
// v10: there is no snow setting any more. "Snow drawn" = the live flakes passed in o.flakes are painted.
const v9State = (target, bg) => {
  const s = C.defaultState();
  C.setTarget(s, target);
  s.bg = bg;
  s.charms.push({ id: s.nextId++, type: 'ball', color: 'red', size: 'M', x: 270, y: 500 });
  return s;
};
const v9Draw = (s, o) => drawCalls(c => C.drawScene(c, s, Object.assign({ t: 0.7 }, o || {})));
const NON_IMAGE = ['classic', 'snowy', 'white', 'snowman', 'reindeer', 'bonsai'];
const FLAKES = [{ x: 100, y: 100, r: 2, a: 0.8 }, { x: 300, y: 517, r: 1.5, a: 0.6 }];
const flakeArcs = (st, o) => JSON.parse(v9Draw(st, Object.assign({ flakes: FLAKES }, o || {}))).filter(c => c.fn === 'arc' && c.args[0] === 300 && c.args[1] === 517).length;
test('v9/v10: 暖かい室内 draws no snow, for every non-image target (even with flakes passed in)', () => {
  NON_IMAGE.forEach(t => {
    assert.strictEqual(flakeArcs(v9State(t, 'room')), 0, t);
    assert.strictEqual(v9Draw(v9State(t, 'room'), { flakes: FLAKES }), v9Draw(v9State(t, 'room'), { flakes: [] }), t + ' flakes ignored indoors');
    assert.strictEqual(C.snowFalls(v9State(t, 'room')), false, t);
    assert.strictEqual(C.isIndoor(v9State(t, 'room')), true, t);
  });
});
test('v10: outdoor backgrounds (夜空/雪景色/夕暮れ) always snow, for every non-image target', () => {
  NON_IMAGE.forEach(t => ['night', 'snow', 'dusk'].forEach(bg => {
    assert.strictEqual(flakeArcs(v9State(t, bg)), 1, t + '/' + bg + ' draws the flakes');
    assert.strictEqual(C.snowFalls(v9State(t, bg)), true, t + '/' + bg);
  }));
});
test('v10: an old saved 雪 OFF is ignored — outdoors it snows; old 雪 ON indoors still does not', () => {
  const off = C.deserialize(JSON.stringify({ v: 2, tree: 'classic', bg: 'night', snow: false, charms: [], wires: [] }));
  assert.strictEqual(off.snow, undefined); assert.strictEqual(C.snowFalls(off), true);
  const on = C.deserialize(JSON.stringify({ v: 2, tree: 'classic', bg: 'room', snow: true, charms: [], wires: [] }));
  assert.strictEqual(C.snowFalls(on), false);
  assert.ok(!('snow' in JSON.parse(C.serialize(off))), 'snow is no longer written');
});
test('v9/v10: export (1080x1920) indoors has no snow; outdoors the export has the 120 flakes', () => {
  const arcs = (calls) => calls.filter(x => x.fn === 'arc').length;
  NON_IMAGE.forEach(t => {
    const room = v9State(t, 'room'), snow = v9State(t, 'snow');
    const ref = (st) => { const m = mockCtx(); C.drawScene(m, st, { t: 0, exportFrame: true, watermark: true, flakes: [] }); return arcs(m.calls); };
    assert.strictEqual(arcs(C.renderExport(room, mockCanvasFactory()).ctx.calls), ref(room), t + ' room export: no flakes');
    assert.strictEqual(arcs(C.renderExport(snow, mockCanvasFactory()).ctx.calls) - ref(snow), 120, t + ' snowscape export has the 120 flakes');
  });
});
test('v9/v10: target-screen preview view (viewOf) of a room target has no snow; the image target snows', () => {
  const s = v9State('classic', 'room');
  NON_IMAGE.forEach(t => {
    const v = C.viewOf(s, t);
    assert.strictEqual(C.snowFalls(v), false, t);
    assert.strictEqual(flakeArcs(v), 0, t + ' preview draws no flakes');
  });
  const ph = C.viewOf(s, 'photo');
  assert.strictEqual(C.snowFalls(ph), true, 'photo mode has no room background');
  assert.strictEqual(s.bg, 'room'); assert.strictEqual(s.scene, 'tree', 'viewOf leaves the state alone');
});
test('v10: photo mode — snow on all three photo backgrounds (even with a stale tree bg=room)', () => {
  ['snow', 'night', 'dusk'].forEach(pb => {
    const st = Object.assign(photoState(), { photoBg: pb, bg: 'room' });
    assert.strictEqual(C.snowFalls(st), true, pb);
    assert.strictEqual(flakeArcs(st, { staticLayer: {}, photoLayer: {} }), 1, pb);
  });
});

console.log('== v10 UX simplification (SPEC_v10_UX.md) ==');
const appSrc = html.match(/<script id="app">([\s\S]*?)<\/script>/)[1];
// v13: the v10 「点灯ONは常灯」 check became 「点灯ONは波のようにチカチカ」 (SPEC_v13_TWINKLE_WIRES.md); the old
// blink modes still load as lit, and there is still no blink setting.
test('v10→v13: lit bulbs twinkle (drawing changes with t); old blink modes load as lit; no blink setting', () => {
  const s = sample(); s.lit = true; s.wires[0].color = 'red';
  const at = (t) => drawCalls(c => C.drawScene(c, s, { t, flakes: [] }));
  assert.notStrictEqual(at(0.2), at(1.0)); assert.notStrictEqual(at(0.2), at(1.7));
  assert.strictEqual(typeof C.bulbBrightness, 'function'); assert.strictEqual(C.BLINKS, undefined);
  ['steady', 'slow', 'twinkle'].forEach(b => {
    const old = C.deserialize(JSON.stringify({ v: 2, lit: true, blink: b, charms: [], wires: [] }));
    assert.strictEqual(old.lit, true, b + ': ON stays ON'); assert.strictEqual(old.blink, undefined);
  });
  assert.strictEqual(C.deserialize(JSON.stringify({ lit: false, blink: 'twinkle' })).lit, false);
});
test('v10: old saves (snow / blink / bgm fields, S/L sizes) load; settings ignored, charm sizes kept', () => {
  const old = JSON.stringify({ v: 2, tree: 'white', bg: 'dusk', snow: false, lit: true, blink: 'slow', bgm: false,
    charms: [{ id: 1, type: 'ball', color: 'blue', size: 'L', x: 270, y: 400 }, { id: 2, type: 'bell', color: 'gold', size: 'S', x: 250, y: 300 }], wires: [] });
  const r = C.deserialize(old);
  assert.strictEqual(r.tree, 'white'); assert.strictEqual(r.bg, 'dusk'); assert.strictEqual(r.lit, true);
  assert.deepStrictEqual([...r.charms].map(c => c.size), ['L', 'S'], 'saved sizes kept');
  assert.ok(!('bgm' in r) && !('snow' in r) && !('blink' in r));
  const o = JSON.parse(C.serialize(r));
  assert.ok(!('bgm' in o) && !('snow' in o) && !('blink' in o)); assert.deepStrictEqual(o.charms.map(c => c.size), ['L', 'S']);
  assert.strictEqual(C.DEFAULT_SIZE, 'M');
});
test('v10 history: place / move / wire / delete are undone in reverse order (v11: recolour op removed)', () => {
  const s = C.defaultState(), h = [];
  const a = { id: 1, type: 'ball', color: 'red', size: 'M', x: 270, y: 400 }, b = { id: 2, type: 'bell', color: 'gold', size: 'M', x: 250, y: 300 };
  s.charms.push(a); C.pushHistory(h, { k: 'add', item: a });
  s.charms.push(b); C.pushHistory(h, { k: 'add', item: b });
  C.pushHistory(h, { k: 'move', id: 1, x: 270, y: 400 }); a.x = 300; a.y = 450;
  const w = { id: 3, color: 'warm', points: [{ x: 1, y: 1 }, { x: 50, y: 1 }] }; s.wires.push(w); C.pushHistory(h, { k: 'wire', id: 3 });
  C.pushHistory(h, { k: 'del', item: a, index: 0 }); s.charms.splice(0, 1);
  assert.strictEqual(C.undoLast(s, h).k, 'del'); assert.deepStrictEqual([...s.charms].map(c => c.id), [1, 2], 'deleted charm back at its index');
  assert.strictEqual(C.undoLast(s, h).k, 'wire'); assert.strictEqual(s.wires.length, 0);
  assert.strictEqual(C.undoLast(s, h).k, 'move'); assert.deepStrictEqual([a.x, a.y], [270, 400]);
  assert.strictEqual(C.undoLast(s, h).k, 'add'); assert.deepStrictEqual([...s.charms].map(c => c.id), [1]);
  assert.strictEqual(C.undoLast(s, h).k, 'add'); assert.strictEqual(s.charms.length, 0);
  assert.strictEqual(C.undoLast(s, h), null, 'empty history -> null'); assert.strictEqual(h.length, 0);
});
test('v10 history: capped at 50 (oldest dropped); stale ops (item already gone) are skipped', () => {
  const h = [];
  for (let i = 0; i < 70; i++) C.pushHistory(h, { k: 'wire', id: i });
  assert.strictEqual(C.HISTORY_MAX, 50); assert.strictEqual(h.length, 50); assert.strictEqual(h[0].id, 20);
  const s = C.defaultState(); s.wires.push({ id: 7, color: 'red', points: [{ x: 0, y: 0 }] });
  const h2 = [{ k: 'wire', id: 7 }, { k: 'move', id: 99, x: 1, y: 1 }, { k: 'add', item: { id: 98 } }];
  assert.strictEqual(C.undoLast(s, h2).id, 7, 'two stale ops skipped, the wire is removed'); assert.strictEqual(s.wires.length, 0);
  assert.strictEqual(C.undoOp(s, null), false); assert.strictEqual(C.undoOp(s, { k: 'bogus' }), false);
  assert.strictEqual(C.undoOp(s, { k: 'color', id: 7, color: 'red' }), false, 'v11: the old recolour op no longer exists');
});
test('v10 view fit: the whole target fits between the top buttons and the panel; never larger than full size', () => {
  C.TARGETS.forEach(t => {
    const box = C.targetViewBox(t), v = C.fitView(405, 58, 393, box);
    assert.ok(v.s <= 405 / 540 + 1e-9, t);
    assert.ok(v.oy + box.y0 * v.s >= 58 - 1e-6 && v.oy + box.y1 * v.s <= 393 + 1e-6, t + ' box inside the window');
    assert.ok(Math.abs(v.ox + 270 * v.s - 202.5) < 1e-6, t + ' centred');
  });
  const big = C.fitView(405, 0, 720, { y0: 0, y1: 960 });
  assert.ok(big.full && big.s === 405 / 540 && big.oy === 0 && big.ox === 0, 'room enough -> normal full-stage view');
  const tb = C.targetViewBox('classic');
  assert.ok(tb.y0 <= C.TREE.tiers[0].topY - 20 && tb.y1 >= C.TREE.pot.y + C.TREE.pot.h, 'tree box covers top star .. pot');
});
test('v10 HTML: removed UI is gone (size / blink / snow / ♪ / erase tab / separate save+share / clear-all / hide / photo button)', () => {
  ['sizeSeg', 'data-size=', 'btnBlink', 'btnSnow', /* v15: btnBgm is back (user request) */ 'data-mode="erase"', 'btnSave', 'btnShare', 'pvShare', 'btnClearAll', 'btnClearWires',
    'btnRestore', 'btnUndoWire', 'btnHide', 'showPanel', 'id="btnPhoto"'].forEach(k => assert.ok(!html.includes(k), k));
  const noComments = html.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(!/ゆっくり点滅|キラキラ|消す・直す|全消し/.test(noComments), 'no leftover labels (outside comments)');
});
test('v10 HTML (v12: no top bar): tabs チャーム/イルミネーション(+写真を動かす; v14 rename), 12 tiles, bottom 点灯/もどす/画像にする', () => {
  assert.ok(!/id="top"/.test(html) && !/class="topbtn"/.test(html), 'v12: the top bar is gone');
  assert.deepStrictEqual([...html.matchAll(/<button class="tab" data-mode="(\w+)"/g)].map(m => m[1]), ['charm', 'wire', 'photo']);
  assert.ok(/data-mode="charm">チャーム</.test(html) && /data-mode="wire">イルミネーション</.test(html) && /id="tabPhoto">写真を動かす</.test(html));
  const act = html.match(/<div class="row actions">([\s\S]*?)<\/div>/)[1];
  assert.deepStrictEqual([...act.matchAll(/id="(\w+)">([^<]+)</g)].map(m => m[1] + ':' + m[2]), ['btnLit:点灯', 'btnUndo:もどす', 'btnExport:画像にする']);
  assert.ok(/\$\('btnExport'\)\.onclick = doShare;/.test(appSrc), '画像にする = share, falling back to download');
  assert.ok(/size: C\.DEFAULT_SIZE/.test(appSrc), 'new charms use the standard size');
  assert.ok(/bgmStart\(\); \/\/ the scheduler waits/.test(appSrc) && !/state\.bgm/.test(appSrc), 'BGM always starts on the first gesture');
  assert.strictEqual((html.match(/setItem\(/g) || []).length, 1, 'still one save path');
  assert.ok(!allScripts.some(x => x.includes('<a href=')), 'no <a href= in JS');
});

/* ---------- v11 (SPEC_v11_BIGGER_TREE.md): one row of tiles, no charm colour choice, bigger scene ---------- */
test('v11: every charm type has one fixed colour (its representative colour = the old default)', () => {
  assert.strictEqual(C.CHARMS.length, 12);
  C.CHARMS.forEach(m => { assert.strictEqual(C.charmColorOf(m.id), m.def, m.id); assert.ok(C.CHARM_COLORS[C.charmColorOf(m.id)], m.id + ' colour exists'); });
  assert.strictEqual(C.charmColorOf('ball'), 'red'); assert.strictEqual(C.charmColorOf('star'), 'gold');
  assert.strictEqual(C.charmColorOf('snowflake'), 'silver'); assert.strictEqual(C.charmColorOf('present'), 'blue');
});
test('v11: old saves keep their stored charm colours (only new charms use the fixed colour)', () => {
  const old = JSON.stringify({ v: 2, tree: 'classic', bg: 'night', lit: false,
    charms: [{ id: 1, type: 'ball', color: 'pink', size: 'M', x: 270, y: 400 }, { id: 2, type: 'star', color: 'green', size: 'M', x: 250, y: 300 },
      { id: 3, type: 'bell', color: 'nonsense', size: 'M', x: 260, y: 500 }], wires: [] });
  const r = C.deserialize(old);
  assert.deepStrictEqual([...r.charms].map(c => c.color), ['pink', 'green', 'gold'], 'stored colours kept; an unknown one falls back to the fixed colour');
  assert.deepStrictEqual(JSON.parse(C.serialize(r)).charms.map(c => c.color), ['pink', 'green', 'gold'], 'and saved back unchanged');
  const ctx = mockCtx(); C.drawCharm(ctx, r.charms[0], false); // old colours still draw
});
test('v11 HTML: no charm colour circles; tiles in one scrolling row; new charms use charmColorOf', () => {
  assert.ok(!html.includes('id="swatches"') && !/class="sw"|className = 'sw'|\.sw[\s{.:,]/.test(html), 'no colour circles (markup, code or CSS)');
  assert.ok(!/charmColor\b/.test(appSrc), 'no ui.charmColor state');
  assert.ok(/<div class="charm-row" id="charmList">/.test(html), 'tiles live in .charm-row');
  const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.ok(/\.charm-row \{[^}]*display: flex;[^}]*overflow-x: auto;/.test(css), 'one flex row, scrolls sideways');
  assert.ok(/\.tile \{[^}]*flex: 0 0 auto; width: max\(64px, calc\(var\(--u\)\*86\)\)/.test(css), 'tile width kept at v10 size (64.5px at 405px wide, never below 64px)');
  assert.ok(/height: max\(66px, calc\(var\(--u\)\*88\)\)/.test(css), 'tile height kept (66px)');
  assert.ok(!/\.modebox \{[^}]*height/.test(css), 'tab boxes have no fixed height (panel follows the content)');
  assert.ok(/color: C\.charmColorOf\(ui\.charmType\)/.test(appSrc), 'placement uses the fixed colour');
  assert.ok(/id="lightColors"/.test(html) && /className = 'lsw'/.test(appSrc), 'でんきせん keeps its 6 light colours');
});


/* ---------- v12 (SPEC_v12_BIGGER_SCENE.md): no top bar / hint text, background on the target screen, bigger charms ---------- */
console.log('== v12 bigger scene ==');
const appSrc12 = allScripts.join('\n');
const deco12 = (html.match(/<div id="panel">([\s\S]*?)<!-- v4 photo mode/) || [])[1] || '';
test('v12: decorating screen has no top bar, no 対象/背景 buttons, no hint / instruction text', () => {
  assert.ok(!/id="(top|btnTarget|btnBg|charmHint|charmOpts)"/.test(html));
  assert.ok(!/class="hint"/.test(html) && !/\.hint\s*\{/.test(html), 'no .hint markup / CSS');
  ['横にスクロール', '指でなぞ', 'ドラッグで動かせます', 'ドラッグで移動', '2本指'].forEach(k => assert.ok(!html.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '').includes(k), k));
  assert.ok(deco12.includes('data-mode="charm"') && !/<div[^>]*>[^<]*[。]/.test(deco12), 'panel: names only');
});
test('v12: 「‹ もどる」 is the only way back (opens the target screen); 削除 floats outside the panel', () => {
  assert.ok(/\$\('btnBack'\)\.onclick = function \(\) \{ showTargets\(\);/.test(appSrc12));
  assert.ok(!deco12.includes('btnDelCharm'), '削除 is not inside the panel');
  assert.ok(/<button id="btnDelCharm" type="button">削除<\/button>/.test(html));
  assert.ok(/#btnDelCharm \{ position: absolute;/.test(html), '削除 floats over the scene');
  assert.ok(/var top = Math\.max\(6, w \/ W \* 8\)/.test(appSrc12), 'scene fit starts near the top of the screen');
});
test('v12: target screen has the background buttons under the preview (4 for normal targets, 3 for the photo)', () => {
  const tg = html.match(/<div id="targets"[\s\S]*?<button id="tgGo"/)[0];
  assert.ok(tg.indexOf('id="tgPvWrap"') < tg.indexOf('id="tgBgs"') && tg.indexOf('id="tgBgs"') < tg.indexOf('id="tgList"'));
  assert.deepStrictEqual(Array.from(C.BGS, b => C.BG_NAMES[b]), ['夜空', '暖かい室内', '雪景色', '夕暮れ']);
  assert.deepStrictEqual(Array.from(C.PHOTO_BGS, b => C.PHOTO_BG_NAMES[b]), ['雪景色', '夜景', '夕暮れ']);
  assert.ok(/pick\.bg = state\.bg; pick\.photoBg = C\.photoBgOf\(state\)/.test(appSrc12), 'opens with the saved backgrounds');
  assert.ok(/view\.bg = pick\.bg; view\.photoBg = pick\.photoBg/.test(appSrc12), 'the preview shows the background being chosen');
});
test('v12: one bigger placed-charm size = 1.4x the old standard; saved S/L no longer change the drawn size', () => {
  assert.ok(near(C.CHARM_R, C.SIZES.M * 1.4) && near(C.CHARM_SCALE, 1.4));
  ['S', 'M', 'L', undefined, 'XX'].forEach(sz => {
    assert.ok(near(C.charmRadius({ type: 'ball', size: sz }), 26.6), 'ball ' + sz);
    assert.ok(near(C.charmRadius({ type: 'topstar', size: sz }), 39.9), 'topstar ' + sz);
  });
  assert.ok(near(C.charmRadius({ type: 'ball', size: 'M' }) / (19), 1.4), 'vs the v11 standard M');
});
test('v12: hit area grows with the drawn size (old saves too)', () => {
  const r = C.charmRadius({ type: 'ball' }) * 1.15 + 4; // 34.59
  ['S', 'M', 'L'].forEach(sz => {
    const cs = [{ id: 1, type: 'ball', color: 'red', size: sz, x: 200, y: 300 }];
    assert.ok(C.hitCharm(cs, 200 + r - 0.1, 300), sz + ' inside the new reach');
    assert.ok(!C.hitCharm(cs, 200 + r + 0.1, 300), sz + ' outside');
    assert.ok(C.hitCharm(cs, 200 + 30, 300), sz + ' 30 units away is a grab (v11 M reach was 25.85)');
  });
});
test('v12: old saves keep their size field in the data but draw at the new size; export uses the new size', () => {
  const r = C.deserialize(JSON.stringify({ v: 2, tree: 'classic', bg: 'night', lit: false,
    charms: [{ id: 1, type: 'ball', color: 'red', size: 'S', x: 270, y: 400 }, { id: 2, type: 'ball', color: 'red', size: 'L', x: 270, y: 500 }], wires: [] }));
  assert.deepStrictEqual([...r.charms].map(c => c.size), ['S', 'L'], 'size kept in the data');
  const arcs = (c) => { const m = mockCtx(); C.drawCharm(m, c, false); return m.calls.filter(x => x.fn === 'arc').map(x => x.args[2]); };
  assert.deepStrictEqual(arcs(r.charms[0]), arcs(r.charms[1]), 'S and L draw identically');
  const arcsR = (r) => { const m = mockCtx(); C.drawCharm(m, { type: 'ball', color: 'red', x: 0, y: 0 }, false, r); return m.calls.filter(x => x.fn === 'arc').map(x => x.args[2]); };
  assert.ok(arcs(r.charms[0]).every((v, i) => near(v, arcsR(26.6)[i], 1e-9)) && arcs(r.charms[0]).length === arcsR(26.6).length, 'drawn at radius 26.6');
  assert.ok(near(Math.max(...arcsR(26.6)) / Math.max(...arcsR(19)), 1.4), 'explicit radius (tile icons) still works; 1.4x the M drawing');
  assert.ok(/C\.drawCharm\(ictx, \{ type: m\.id, color: m\.def, x: 20, y: 21 \}, false, m\.id === 'topstar' \? C\.SIZES\.S \* 1\.5 : C\.SIZES\.M\)/.test(appSrc12), 'tile icons keep their v11 size');
  // export = drawScene, which draws charms through drawCharm -> charmRadius (the new size)
  const s = C.defaultState(); s.charms.push({ id: 1, type: 'ball', color: 'red', size: 'S', x: 270, y: 400 });
  const ex = C.renderExport(s, mockCanvasFactory([]));
  const big = Math.max(...arcsR(26.6));
  assert.ok(ex.ctx.calls.some(x => x.fn === 'arc' && near(x.args[2], big)) && !ex.ctx.calls.some(x => x.fn === 'arc' && near(x.args[2], Math.max(...arcsR(13)))), 'export draws the charm at the new size, not S');
});

const LIGHTS_ALL = C.LIGHT_COLORS;
console.log('== v13 twinkle wires (SPEC_v13_TWINKLE_WIRES.md) ==');
// bulb core = the 4.6-radius arc; its fill is set just before. Collect [fillStyle, x] for every lit bulb core.
function bulbCores(state, o) {
  const m = mockCtx(); C.drawScene(m, state, Object.assign({ flakes: [] }, o));
  const out = []; let fill = null;
  m.calls.forEach(c => { if (c.fn === 'set:fillStyle') fill = c.args[0]; if (c.fn === 'arc' && c.args[2] === 4.6) out.push(fill); });
  return out;
}
function wireState(color, lit) {
  const s = C.defaultState(); s.lit = lit;
  s.wires.push({ id: 7, color, points: [{ x: 100, y: 400 }, { x: 440, y: 400 }] }); // 340px -> 19 bulbs
  return s;
}
const alphaOf = (rgba) => +rgba.match(/,([\d.]+)\)$/)[1];
test('v13: constants — period 2.4 s, wave length 8 bulbs, min brightness 0.3 (gentle, not a strobe)', () => {
  assert.strictEqual(C.LIGHT_PERIOD, 2.4); assert.strictEqual(C.LIGHT_WAVE, 8); assert.strictEqual(C.LIGHT_MIN, 0.3);
  assert.ok(C.LIGHT_PERIOD >= 1.5, 'no fast flashing (< 1 cycle per 1.5 s per bulb)');
});
test('v13: bulbBrightness stays in [0.3, 1], reaches both ends, repeats every period', () => {
  let lo = 9, hi = -9;
  for (let i = 0; i < 16; i++) for (let t = 0; t < 5; t += 0.01) {
    const b = C.bulbBrightness(i, t, 3); lo = Math.min(lo, b); hi = Math.max(hi, b);
    assert.ok(near(b, C.bulbBrightness(i, t + C.LIGHT_PERIOD, 3), 1e-9), 'periodic');
  }
  assert.ok(lo >= 0.3 - 1e-9 && lo < 0.301 && hi <= 1 + 1e-9 && hi > 0.999, `range ${lo}..${hi}`);
});
test('v13: the phase travels along the wire (bulb i+1 repeats bulb i one step later) = a flowing wave', () => {
  const dt = C.LIGHT_PERIOD / C.LIGHT_WAVE;
  for (let i = 0; i < 12; i++) for (const t of [0, 0.37, 1.1, 2.05]) assert.ok(near(C.bulbBrightness(i + 1, t + dt, 5), C.bulbBrightness(i, t, 5), 1e-9));
  // neighbouring bulbs are NOT in step (it is a wave, not all bulbs blinking together)
  assert.ok(Math.abs(C.bulbBrightness(0, 0, 0) - C.bulbBrightness(4, 0, 0)) > 0.5);
});
test('v13: gentle — brightness of one bulb changes at most ~1.4 per second (asserted < 1.7) (no hard on/off flashing)', () => {
  let maxRate = 0;
  for (let t = 0; t < C.LIGHT_PERIOD; t += 0.005) maxRate = Math.max(maxRate, Math.abs(C.bulbBrightness(2, t + 0.005, 1) - C.bulbBrightness(2, t, 1)) / 0.005);
  assert.ok(maxRate < 1.7, 'max rate ' + maxRate.toFixed(2) + '/s');
});
test('v13: lit single-colour wires (warm/red/gold/blue/white) change brightness over time, colour unchanged', () => {
  ['warm', 'red', 'gold', 'blue', 'white'].forEach(col => {
    const s = wireState(col, true);
    const a = bulbCores(s, { t: 0.3 }), b = bulbCores(s, { t: 1.1 });
    assert.strictEqual(a.length, 19, col);
    assert.notDeepStrictEqual(a, b, col + ': changes with t');
    const rgb = (x) => x.replace(/,[\d.]+\)$/, '');
    const want = 'rgba(' + C.LIGHT_HEX[col].slice(1).match(/../g).map(h => parseInt(h, 16)).join(',');
    a.concat(b).forEach(x => assert.strictEqual(rgb(x), want, col + ': colour stays ' + C.LIGHT_HEX[col]));
    const al = a.map(alphaOf); assert.ok(Math.max(...al) - Math.min(...al) > 0.25, col + ': bright and dim bulbs at the same time');
  });
});
test('v13: colorful still shifts colours over time (and also gets the brightness wave)', () => {
  const s = wireState('colorful', true);
  const rgb = (x) => x.replace(/,[\d.]+\)$/, '');
  const a = bulbCores(s, { t: 0.1 }), b = bulbCores(s, { t: 1.0 });
  assert.notDeepStrictEqual(a.map(rgb), b.map(rgb), 'colour order moved');
  const al = a.map(alphaOf); assert.ok(Math.max(...al) - Math.min(...al) > 0.25, 'brightness wave too');
});
test('v13: lit OFF — nothing changes with time (all bulbs stay unlit)', () => {
  LIGHTS_ALL.forEach(col => {
    const s = wireState(col, false);
    const at = (t) => drawCalls(c => C.drawScene(c, s, { t, flakes: [] }));
    assert.strictEqual(at(0.3), at(1.1), col); assert.strictEqual(at(0.3), at(7.77), col);
    assert.ok(!at(0.3).includes('"lighter"'), col + ': no glow');
  });
});
test('v13: export frame draws every bulb at full brightness, at any t (never a dim moment)', () => {
  LIGHTS_ALL.forEach(col => {
    const s = wireState(col, true);
    [0, 0.6, 1.33, 2.0].forEach(t => {
      const a = bulbCores(s, { t, exportFrame: true });
      assert.ok(a.length === 19 && a.every(x => alphaOf(x) === 1), col + ' t=' + t);
    });
    // renderExport itself
    const ex = C.renderExport(s, mockCanvasFactory());
    const cores = []; let fill = null;
    ex.ctx.calls.forEach(c => { if (c.fn === 'set:fillStyle') fill = c.args[0]; if (c.fn === 'arc' && c.args[2] === 4.6) cores.push(fill); });
    assert.ok(cores.length === 19 && cores.every(x => alphaOf(x) === 1), col + ': renderExport all bright');
    const hl = ex.ctx.calls.filter(c => c.fn === 'set:fillStyle' && /^rgba\(255,255,250,/.test(c.args[0]));
    assert.ok(hl.length === 19 && hl.every(c => alphaOf(c.args[0]) === 0.95), col + ': highlights full');
  });
});
test('v13: no new setting — no blink / twinkle UI or saved field', () => {
  assert.ok(!/id="btnBlink"|id="btnTwinkle"|チカチカ ON|点滅 ON/.test(html));
  const o = JSON.parse(C.serialize(wireState('red', true)));
  assert.ok(!('blink' in o) && !('twinkle' in o));
});

console.log('== v14 animated GIF (SPEC_v14_GIF.md) ==');
const { decodeGif, lzwDecode } = require('./gif-decode.js');
const gifBytes = (chunks) => Buffer.concat(chunks.map(c => Buffer.from(c)));
test('v14: constants — loop = 2 twinkle periods (4.8 s), 50 frames x 0.06 s (plays at 1.6x = 4.8 s in 3.0 s), 120 flakes', () => {
  assert.ok(near(C.GIF_LOOP, 2 * C.LIGHT_PERIOD)); assert.strictEqual(C.GIF_FRAMES, 50); assert.strictEqual(C.GIF_DELAY_CS, 6);
  assert.ok(near(C.GIF_FRAMES * C.GIF_DELAY_CS / 100, 3.0), 'one loop plays in 3.0 s (80% of the former 2.4 s speed)');
  assert.strictEqual(C.GIF_FLAKES, 120);
  assert.ok(near(C.gifFrameTime(0), 0) && near(C.gifFrameTime(C.GIF_FRAMES), C.GIF_LOOP));
});
test('v14: exportAnimates — GIF only when something moves (snow outdoors, or lit wires with bulbs)', () => {
  const s = C.defaultState(); s.bg = 'room'; s.lit = false;
  assert.strictEqual(C.exportAnimates(s), false, 'indoor, unlit, no wires');
  s.lit = true; assert.strictEqual(C.exportAnimates(s), false, 'indoor, lit, no wires');
  s.wires.push({ id: 1, color: 'warm', points: [{ x: 100, y: 400 }] }); assert.strictEqual(C.exportAnimates(s), C.placeBulbs(s.wires[0].points).length > 0, 'a wire without bulbs does not count');
  s.wires.push({ id: 2, color: 'red', points: [{ x: 100, y: 400 }, { x: 300, y: 400 }] }); assert.strictEqual(C.exportAnimates(s), true, 'indoor, lit, wires');
  s.lit = false; assert.strictEqual(C.exportAnimates(s), false, 'indoor, unlit wires');
  ['night', 'snow', 'dusk'].forEach(bg => { s.bg = bg; assert.strictEqual(C.exportAnimates(s), true, bg + ': snow falls'); });
  const p = C.defaultState(); p.scene = 'photo'; p.bg = 'room'; assert.strictEqual(C.exportAnimates(p), true, 'photo mode is outdoor = snow');
});
test('v14: looping snow — same flakes at t and t + loop, they fall (y grows) and fade in/out, sway stays small', () => {
  const a = C.gifFlakes(0), b = C.gifFlakes(C.GIF_LOOP), c = C.gifFlakes(0.1);
  assert.strictEqual(a.length, C.GIF_FLAKES);
  a.forEach((f, i) => { assert.ok(near(f.x, b[i].x, 1e-6) && near(f.y, b[i].y, 1e-6) && near(f.a, b[i].a, 1e-9) && f.r === b[i].r, 'flake ' + i); });
  let fell = 0; a.forEach((f, i) => { if (c[i].y > f.y) fell++; });
  assert.ok(fell >= C.GIF_FLAKES - 15, fell + ' flakes moved down in 0.1 s (the rest restart their life)');
  const speeds = a.map((f, i) => c[i].y - f.y).filter(d => d > 0).map(d => d / 0.1);
  assert.ok(Math.min(...speeds) > 5 && Math.max(...speeds) < 90, 'live-snow speeds (px/s): ' + Math.min(...speeds).toFixed(1) + '..' + Math.max(...speeds).toFixed(1));
  for (let k = 0; k < C.GIF_FRAMES; k++) C.gifFlakes(C.gifFrameTime(k)).forEach(f => { assert.ok(f.a >= 0 && f.a <= 0.95 + 1e-9 && f.x >= 0 && f.x < C.W); });
  const visible = a.filter(f => f.a > 0.3 && f.y > 0 && f.y < C.H).length;
  assert.ok(visible > 50, visible + ' flakes clearly visible on screen at t=0');
});
test('v14: GIF frame look — twinkle (not full brightness), colorful shift periodic in the loop, watermark, no selection ring', () => {
  const s = wireState('colorful', true);
  const colorsAt = (t) => { const m = mockCanvasFactory()(C.EXPORT_W, C.EXPORT_H); C.renderGifFrame(s, m, null, t); const out = []; let fill = null;
    m.ctx.calls.forEach(c => { if (c.fn === 'set:fillStyle') fill = c.args[0]; if (c.fn === 'arc' && c.args[2] === 4.6) out.push(fill); }); return { out, calls: m.ctx.calls }; };
  const f0 = colorsAt(0), fL = colorsAt(C.GIF_LOOP), fh = colorsAt(C.GIF_LOOP / 2);
  assert.deepStrictEqual(f0.out, fL.out, 'frame at t = loop = frame 0 (colours + brightness)');
  assert.notDeepStrictEqual(f0.out, fh.out, 'half a loop later the bulbs differ');
  assert.ok(f0.out.some(x => alphaOf(x) < 0.9), 'GIF frames twinkle (some bulbs dim), unlike the PNG');
  assert.ok(f0.calls.some(c => c.fn === 'fillText' && c.args[0] === C.WATERMARK), 'watermark');
  assert.ok(!f0.calls.some(c => c.fn === 'setLineDash'), 'no selection ring');
  // colorful: 6 colour steps per loop
  const shiftAt = (t) => { const m = mockCtx(); C.drawScene(m, s, { t, gifLoop: true, flakes: [] }); let fill = null, first = null;
    m.calls.forEach(c => { if (c.fn === 'set:fillStyle') fill = c.args[0]; if (first === null && c.fn === 'arc' && c.args[2] === 4.6) first = fill; }); return first.replace(/,[\d.]+\)$/, ''); };
  const steps = new Set(); for (let k = 0; k < C.GIF_FRAMES; k++) steps.add(shiftAt(C.gifFrameTime(k)));
  assert.strictEqual(steps.size, C.COLORFUL.length, 'first bulb shows each colorful colour once per loop');
});
test('v14: the PNG export is unchanged (renderExport still draws every bulb at full brightness, static snow)', () => {
  const s = wireState('red', true); s.bg = 'night';
  const ex = C.renderExport(s, mockCanvasFactory());
  const cores = []; let fill = null;
  ex.ctx.calls.forEach(c => { if (c.fn === 'set:fillStyle') fill = c.args[0]; if (c.fn === 'arc' && c.args[2] === 4.6) cores.push(fill); });
  assert.ok(cores.length === 19 && cores.every(x => alphaOf(x) === 1));
  const flakeArcs = ex.ctx.calls.filter(c => c.fn === 'arc' && c.args[2] < 3.5 && c.args[2] >= 0.8).length;
  assert.ok(flakeArcs >= 120, 'static flakes drawn');
});
test('v14: LZW round trip (random, runs, mostly-transparent, single pixel, > 4096 codes with table resets)', () => {
  let seed = 5; const r = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
  const cases = [Uint8Array.from({ length: 200000 }, () => r() * 256 | 0), Uint8Array.from({ length: 100000 }, (_, i) => (i >> 5) % 9),
    Uint8Array.from({ length: 300000 }, () => r() < 0.97 ? 0 : r() * 256 | 0), new Uint8Array(1), new Uint8Array(70000).fill(200)];
  cases.forEach((arr, n) => {
    const sink = new C.ByteSink(); C.gifLzw(sink, arr, arr.length, 8);
    const b = gifBytes(sink.chunks()); assert.strictEqual(b[0], 8, 'min code size');
    let p = 1, d = [], k; while ((k = b[p++])) { assert.ok(k <= 255); for (let i = 0; i < k; i++) d.push(b[p + i]); p += k; }
    assert.strictEqual(p, b.length, 'ends with the 0 block');
    const out = lzwDecode(d, 8, arr.length);
    assert.ok(out.every((v, i) => v === arr[i]), 'case ' + n);
  });
});
test('v14: palette — index 0 reserved, ≤ 255 colours, close to the source colours', () => {
  const w = 64, h = 64, px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; px[o] = x * 4; px[o + 1] = y * 4; px[o + 2] = 128; px[o + 3] = 255; }
  const pal = C.buildGifPalette([px], 1);
  assert.strictEqual(pal.length, 768); assert.ok(pal.count <= 256 && pal.count > 100, 'count ' + pal.count);
  const map = C.gifMapper(pal); let worst = 0;
  for (let i = 0; i < px.length; i += 4) { const k = map(px[i], px[i + 1], px[i + 2]); assert.ok(k >= 1 && k < pal.count);
    worst = Math.max(worst, Math.abs(pal[k * 3] - px[i]) + Math.abs(pal[k * 3 + 1] - px[i + 1]) + Math.abs(pal[k * 3 + 2] - px[i + 2])); }
  assert.ok(worst < 40, 'worst colour error ' + worst);
  const two = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]); const p2 = C.buildGifPalette([two], 1);
  assert.strictEqual(p2.count, 3, 'two colours → 2 entries + transparent');
});
test('v14: GifWriter — valid GIF89a, loops forever, frame 1 full, later frames = cropped transparent deltas, decodes back', () => {
  const w = 40, h = 30, frames = [];
  for (let f = 0; f < 3; f++) { const px = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { px[i * 4] = 20; px[i * 4 + 1] = 40; px[i * 4 + 2] = 90; px[i * 4 + 3] = 255; }
    if (f > 0) for (let y = 10; y < 14; y++) for (let x = 5 + f * 5; x < 9 + f * 5; x++) { const o = (y * w + x) * 4; px[o] = 255; px[o + 1] = 230; px[o + 2] = 120; }
    frames.push(px); }
  const pal = C.buildGifPalette(frames, 1), gw = new C.GifWriter(w, h, pal, 10);
  frames.forEach(f => gw.addFrame(f));
  const g = decodeGif(gifBytes(gw.finish()));
  assert.strictEqual(g.w, w); assert.strictEqual(g.h, h); assert.strictEqual(g.loop, 0); assert.strictEqual(g.frames.length, 3);
  assert.ok(!g.frames[0].gce.transparent && g.frames[0].w === w && g.frames[0].h === h, 'first frame full, opaque');
  assert.ok(g.frames[1].gce.transparent && g.frames[1].gce.ti === 0 && g.frames[1].w === 4 && g.frames[1].h === 4 && g.frames[1].x === 10, 'frame 2 = 4x4 changed box');
  assert.ok(g.frames[2].w === 9 && g.frames[2].x === 10, 'frame 3 covers the old and new square (old one restored)');
  assert.ok(g.frames.every(f => f.gce.delay === 10 && f.gce.disposal === 1));
  // composite pixels: close to the source (dither ±3)
  g.frames.forEach((f, k) => { for (let i = 0; i < w * h * 4; i += 4) for (let c = 0; c < 3; c++) assert.ok(Math.abs(f.rgba[i + c] - frames[k][i + c]) <= 12, `frame ${k} px ${i / 4}`); });
  // identical frame → 1x1 transparent frame
  const gw2 = new C.GifWriter(w, h, pal, 10); gw2.addFrame(frames[0]); gw2.addFrame(frames[0]);
  const g2 = decodeGif(gifBytes(gw2.finish())); assert.ok(g2.frames[1].w === 1 && g2.frames[1].h === 1 && g2.frames[1].indices[0] === 0);
});
test('v14: no extra UI — 画像にする stays the only export button; no 共有 button in the preview; no new saved field', () => {
  assert.ok(!/id="pvShare"|id="btnGif"|id="btnShare"/.test(html));
  assert.strictEqual((html.match(/<button class="act"/g) || []).length, 3, '点灯 / もどす / 画像にする');
  const o = JSON.parse(C.serialize(wireState('red', true)));
  assert.ok(!('gif' in o) && !('format' in o));
});

console.log('== v15 BGM ON/OFF, favicon, OGP ==');
test('v15: BGM switch — default ON; ♪ OFF is saved as music:false and restored; old `bgm` fields stay ignored', () => {
  assert.strictEqual(C.defaultState().music, true);
  const s = C.defaultState(); s.music = false;
  const o = JSON.parse(C.serialize(s)); assert.strictEqual(o.music, false);
  assert.strictEqual(C.deserialize(C.serialize(s)).music, false);
  assert.strictEqual(C.deserialize(C.serialize(C.defaultState())).music, true);
  assert.strictEqual(C.deserialize(JSON.stringify({ v: 2, bgm: false })).music, true, 'v2-v9 bgm:false is still ignored');
  assert.strictEqual(C.deserialize(JSON.stringify({ v: 2, music: 'no' })).music, true, 'only a real false turns it off');
  assert.strictEqual(C.deserialize(JSON.stringify({ v: 2 })).music, true, 'older saves: ON');
});
test('v15: ♪ button top-right; it stops / starts the BGM and is not part of もどす; PNG export ignores it', () => {
  assert.ok(/<button id="btnBgm" type="button" aria-label="BGM" aria-pressed="true">♪ ON<\/button>/.test(html));
  assert.ok(/state\.music === false\) return; \/\/ v15/.test(appSrc), 'bgmStart stays silent while ♪ OFF');
  const h = appSrc.match(/\$\('btnBgm'\)\.onclick = function \(\) \{[\s\S]*?\n  \};/)[0];
  assert.ok(/bgmStop\(\)/.test(h) && /unlockAudio\(\)/.test(h) && /changed\(\)/.test(h) && !/pushHistory|history/.test(h));
  const on = wireState('red', true), off = wireState('red', true); off.music = false;
  assert.strictEqual(drawCalls(c => C.drawScene(c, on, { exportFrame: true })), drawCalls(c => C.drawScene(c, off, { exportFrame: true })));
});
test('v15: favicon + OGP meta (absolute URLs on game.chozo.net/my-christmas-tree/), files exist in public/', () => {
  const fs = require('fs'), path = require('path');
  const meta = (p) => { const m = html.match(new RegExp('<meta property="' + p + '" content="([^"]+)">')); return m && m[1]; };
  assert.strictEqual(meta('og:url'), 'https://game.chozo.net/my-christmas-tree/');
  assert.strictEqual(meta('og:image'), 'https://game.chozo.net/my-christmas-tree/ogp.png');
  assert.strictEqual(meta('og:image:width'), '1200'); assert.strictEqual(meta('og:image:height'), '630');
  assert.strictEqual(meta('og:title'), 'マイ・クリスマスツリー');
  assert.ok(/<meta name="twitter:card" content="summary_large_image">/.test(html));
  const pub = path.join(__dirname, '..', 'public');
  const svg = fs.readFileSync(path.join(pub, 'favicon.svg'), 'utf8');
  assert.ok(/^<svg[^>]+viewBox="0 0 64 64"/.test(svg) && !/https?:\/\/(?!www\.w3\.org)/.test(svg) && !/<script|href=/.test(svg));
  const png = fs.readFileSync(path.join(pub, 'ogp.png'));
  assert.strictEqual(png.toString('latin1', 1, 4), 'PNG');
  assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
process.exit(fail ? 1 : 0);
