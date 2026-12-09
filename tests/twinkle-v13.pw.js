// v13 (SPEC_v13_TWINKLE_WIRES.md): every lit wire twinkles — a gentle brightness wave runs along the wire.
// Playwright, headless Chromium (405x720 @2x, hasTouch). Run: node tests/twinkle-v13.pw.js
//  - lit ON: single-colour wires (warm / red / gold / blue / white) change brightness between two moments,
//    their colour stays; per-bulb brightness on screen follows TreeCore.bulbBrightness (the travelling wave)
//  - colorful: colours still move (and brightness too)
//  - lit OFF: nothing on the canvas changes over time
//  - 画像にする (downloaded PNG): every bulb is at full brightness (no dim moment is exported)
//  - charms look the same as v12 (lit / unlit) — only the bulbs changed
//  - screenshots: lit single-colour wires at two different moments (phase difference visible); console errors 0
// Background = 暖かい室内 so no snow moves (the only animation on the canvas is the bulbs).
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.join(__dirname, '..', '..', 'tools', 'node_modules', 'playwright'));

const ROOT = path.join(__dirname, '..');
const URL13 = 'file://' + path.join(ROOT, 'index.html');
const URL12 = 'file://' + path.join(ROOT, 'v12_backup', 'index.html');
const OUT = path.join(ROOT, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name + (extra ? '  (' + extra + ')' : '')); }
  else { fail++; console.log('  NG  ' + name + (extra ? '  (' + extra + ')' : '')); }
}
const r2 = (v) => Math.round(v * 100) / 100;
const SINGLE = ['warm', 'red', 'gold', 'blue', 'white'];
// horizontal-ish wires across the classic tree (logical 540x960 coords)
function wire(id, color, y, x0, x1) {
  const pts = []; for (let x = x0; x <= x1; x += 6) pts.push({ x, y: y + 10 * Math.sin((x - x0) / (x1 - x0) * Math.PI) });
  return { id, color, points: pts };
}
const W_SINGLE = [wire(1, 'warm', 250, 205, 335), wire(2, 'red', 340, 170, 370), wire(3, 'gold', 430, 140, 400),
  wire(4, 'blue', 520, 120, 420), wire(5, 'white', 610, 100, 440)];
const CHARMS = [{ id: 20, type: 'topstar', color: 'gold', size: 'M', x: 270, y: 92 }, { id: 21, type: 'ball', color: 'red', size: 'M', x: 300, y: 300 },
  { id: 22, type: 'bell', color: 'gold', size: 'M', x: 220, y: 480 }];
const saved = (wires, lit) => ({ v: 2, tree: 'classic', bg: 'room', lit, charms: CHARMS, wires, nextId: 30 });

async function openApp(browser, url, state, errors) {
  const context = await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true });
  const page = await context.newPage();
  if (errors) {
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errors.push('request ' + r.url()); });
  }
  await page.goto(url);
  await page.evaluate((o) => { localStorage.clear(); localStorage.setItem('my-xmas-tree.v1', JSON.stringify(o)); }, state);
  await page.reload(); await page.waitForTimeout(300);
  const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.waitForFunction(() => !window.__app.titleOpen()); await page.waitForFunction(() => window.__app.targetsOpen());
  await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen());
  await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);
  return page;
}
// Read the canvas right after the app has drawn a frame (our rAF callback runs after the app's in the same tick),
// returning that frame's time t (s) and, per wire, per bulb: 5x5 device-px average [r,g,b] at the bulb centre.
const sampleBulbs = (page) => page.evaluate(() => new Promise(res => requestAnimationFrame(now => {
  const cv = document.getElementById('cv'), g = cv.getContext('2d'), v = window.__app.view();
  const k = cv.width / cv.getBoundingClientRect().width;
  const out = window.__app.state().wires.map(w => ({ id: w.id, color: w.color, bulbs: TreeCore.placeBulbs(w.points).map(b => {
    const X = Math.round((v.ox + b.x * v.s) * k), Y = Math.round((v.oy + b.y * v.s) * k);
    const d = g.getImageData(X - 2, Y - 2, 5, 5).data; let r = 0, gg = 0, bl = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; bl += d[i + 2]; }
    return { i: b.i, rgb: [r / 25, gg / 25, bl / 25] };
  }) }));
  res({ t: now / 1000, wires: out });
})));
const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const canvasDiff = (page, ms) => page.evaluate((ms) => new Promise(res => requestAnimationFrame(() => {
  const cv = document.getElementById('cv'), g = cv.getContext('2d'), a = g.getImageData(0, 0, cv.width, cv.height).data;
  setTimeout(() => requestAnimationFrame(() => {
    const b = g.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++;
    res(n);
  }), ms);
})), ms);
function pearson(a, b) {
  const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return sab / Math.sqrt(saa * sbb);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  console.log('== T1. lit ON, single-colour wires (warm / red / gold / blue / white) ==');
  const page = await openApp(browser, URL13, saved(W_SINGLE, true), errors);
  const s0 = await page.evaluate(() => window.__app.state());
  check('decorating screen: 暖かい室内, lit ON, 5 single-colour wires', s0.bg === 'room' && s0.lit === true && s0.wires.length === 5);
  const A = await sampleBulbs(page);
  await page.screenshot({ path: path.join(OUT, 'twinkle-v13-01-phase-a.png') }); console.log('  [shot] screenshots/twinkle-v13-01-phase-a.png  t=' + r2(A.t));
  await page.waitForTimeout(1100); // ~ half a period later (period 2.4 s) -> bright and dim bulbs swap
  const B = await sampleBulbs(page);
  await page.screenshot({ path: path.join(OUT, 'twinkle-v13-02-phase-b.png') }); console.log('  [shot] screenshots/twinkle-v13-02-phase-b.png  t=' + r2(B.t));
  for (let w = 0; w < 5; w++) {
    const col = A.wires[w].color, la = A.wires[w].bulbs.map(b => lum(b.rgb)), lb = B.wires[w].bulbs.map(b => lum(b.rgb));
    const maxD = Math.max(...la.map((v, i) => Math.abs(v - lb[i])));
    check(`${col}: bulb brightness changes between two moments (${r2(B.t - A.t)} s apart)`, maxD > 25, `max Δlum=${r2(maxD)} over ${la.length} bulbs`);
    const spread = Math.max(...la) - Math.min(...la);
    check(`${col}: bright and dim bulbs on the same wire at one moment (a wave, not all together)`, spread > 25, `spread=${r2(spread)}`);
    // the screen follows the model wave: per-bulb luminance correlates with TreeCore.bulbBrightness at that frame
    const model = await page.evaluate(([n, t, id]) => Array.from({ length: n }, (_, i) => TreeCore.bulbBrightness(i, t, id)), [la.length, A.t, A.wires[w].id]);
    const ra = pearson(la, model);
    const modelB = await page.evaluate(([n, t, id]) => Array.from({ length: n }, (_, i) => TreeCore.bulbBrightness(i, t, id)), [lb.length, B.t, B.wires[w].id]);
    const rb = pearson(lb, modelB);
    check(`${col}: on-screen brightness follows the travelling wave (correlation with the model at both moments)`, ra > 0.8 && rb > 0.8, `r=${r2(ra)} / ${r2(rb)}`);
  }
  // colour stays: per wire, the mean bulb colour (normalised chromaticity) is the same at both moments, and the
  // hue family matches the wire colour (blue: b > r; red / gold / warm: r > b; white: near-neutral)
  const chroma = (w) => { const m = [0, 1, 2].map(c => w.bulbs.reduce((s, b) => s + b.rgb[c], 0)); const t = m[0] + m[1] + m[2]; return m.map(v => v / t); };
  const famOk = { blue: (c) => c[2] > c[0] + 0.03, red: (c) => c[0] > c[2] + 0.05 && c[0] > c[1] + 0.05, gold: (c) => c[0] > c[2] + 0.05, warm: (c) => c[0] > c[2] + 0.04, white: (c) => Math.abs(c[0] - c[2]) < 0.08 };
  const colInfo = A.wires.map((w, k) => { const a = chroma(w), b = chroma(B.wires[k]); return { col: w.color, a, d: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), ok: famOk[w.color](a) && famOk[w.color](b) }; });
  check('single colours keep their colour while twinkling (same chromaticity at both moments, right hue family)', colInfo.every(c => c.ok && c.d < 0.04),
    colInfo.map(c => `${c.col} Δ${r2(c.d)} rgb${c.a.map(r2).join('/')}${c.ok ? '' : ' (hue?)'}`).join(' '));
  // crest moves along the wire: argmax(model) moves in the +i direction for a short dt
  const C1 = await sampleBulbs(page); await page.waitForTimeout(250); const C2 = await sampleBulbs(page);
  const red1 = C1.wires[1].bulbs.map(b => lum(b.rgb)), red2 = C2.wires[1].bulbs.map(b => lum(b.rgb));
  const step = (C2.t - C1.t) * 8 / 2.4; // bulbs travelled
  const shifted = red1.map((_, i) => { const j = i - step, j0 = Math.floor(j), f = j - j0; const at = (q) => red1[((q % red1.length) + red1.length) % red1.length]; return at(j0) * (1 - f) + at(j0 + 1) * f; });
  const rShift = pearson(red2.slice(2, -2), shifted.slice(2, -2));
  check('the bright part flows from the start of the wire towards its end (frame B ≈ frame A shifted forward)', rShift > 0.8, `shift=${r2(step)} bulbs, r=${r2(rShift)}`);
  const dLit = await canvasDiff(page, 500);
  check('lit ON: the canvas keeps changing (moving pixels over 0.5 s)', dLit > 200, dLit + ' px');

  console.log('== T2. colorful still changes colour ==');
  const pc = await openApp(browser, URL13, saved([wire(1, 'colorful', 430, 140, 400)], true), errors);
  const P1 = await sampleBulbs(pc); await pc.waitForTimeout(1700); const P2 = await sampleBulbs(pc);
  const hue = (c) => { const [r, g, b] = c, mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx - mn < 8) return -1; let h; if (mx === r) h = ((g - b) / (mx - mn)) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4; return (h * 60 + 360) % 360; };
  const changed = P1.wires[0].bulbs.filter((b, i) => { const h1 = hue(b.rgb), h2 = hue(P2.wires[0].bulbs[i].rgb); const d = Math.abs(h1 - h2); return Math.min(d, 360 - d) > 25; }).length;
  check('colorful: most bulbs show a different colour 1.7 s later (colour shift kept)', changed >= P1.wires[0].bulbs.length * 0.6, `${changed}/${P1.wires[0].bulbs.length} bulbs changed hue (t ${r2(P1.t)} → ${r2(P2.t)})`);
  const lc = P1.wires[0].bulbs.map(b => lum(b.rgb));
  const modelC = await pc.evaluate(([n, t]) => Array.from({ length: n }, (_, i) => TreeCore.bulbBrightness(i, t, 1)), [lc.length, P1.t]);
  check('colorful: also has bright and dim bulbs at one moment (the same brightness wave)', Math.max(...lc) - Math.min(...lc) > 25 && Math.max(...modelC) - Math.min(...modelC) > 0.5, `spread=${r2(Math.max(...lc) - Math.min(...lc))}`);
  await pc.context().close();

  console.log('== T3. lit OFF: nothing moves ==');
  await page.click('#btnLit'); await page.waitForTimeout(300);
  check('点灯 OFF', (await page.evaluate(() => window.__app.state().lit)) === false);
  const dOff = await canvasDiff(page, 700);
  check('lit OFF: no pixel changes over 0.7 s (bulbs stay unlit, no twinkle)', dOff === 0, dOff + ' px');
  const O1 = await sampleBulbs(page); await page.waitForTimeout(900); const O2 = await sampleBulbs(page);
  const offD = Math.max(...O1.wires.flatMap((w, k) => w.bulbs.map((b, i) => Math.abs(lum(b.rgb) - lum(O2.wires[k].bulbs[i].rgb)))));
  const offMax = Math.max(...O1.wires.flatMap(w => w.bulbs.map(b => lum(b.rgb)))), onMax = Math.max(...A.wires.flatMap(w => w.bulbs.map(b => lum(b.rgb))));
  check('lit OFF: every bulb identical at two moments and darker than lit bulbs', offD === 0 && offMax < onMax - 40, `Δ=${offD} offMax=${r2(offMax)} onMax=${r2(onMax)}`);
  await page.click('#btnLit'); await page.waitForTimeout(300);

  console.log('== T4. 画像にする: every bulb at full brightness ==');
  const exportBulbs = async (b64) => page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const k = img.width / TreeCore.W;
    return { w: img.width, h: img.height, wires: window.__app.state().wires.map(w => TreeCore.placeBulbs(w.points).map(b => {
      const d = g.getImageData(Math.round(b.x * k) - 3, Math.round(b.y * k) - 3, 7, 7).data; let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      return s / 49;
    })) };
  }, b64);
  // reference at the same scale: brightest (exportFrame) vs. a live (non-export) frame at t where bulbs are dim
  const refBulbs = (exportFrame, t) => page.evaluate(([exportFrame, t]) => {
    const s = window.__app.state(), c = document.createElement('canvas'); c.width = TreeCore.EXPORT_W; c.height = TreeCore.EXPORT_H;
    const g = c.getContext('2d'); g.setTransform(TreeCore.EXPORT_W / TreeCore.W, 0, 0, TreeCore.EXPORT_H / TreeCore.H, 0, 0);
    TreeCore.drawScene(g, s, { t, exportFrame, flakes: [] }); g.setTransform(1, 0, 0, 1, 0, 0);
    const k = c.width / TreeCore.W;
    return s.wires.map(w => TreeCore.placeBulbs(w.points).map(b => {
      const d = g.getImageData(Math.round(b.x * k) - 3, Math.round(b.y * k) - 3, 7, 7).data; let q = 0;
      for (let i = 0; i < d.length; i += 4) q += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      return q / 49;
    }));
  }, [exportFrame, t]);
  for (const when of [0, 1]) {
    if (when) await page.waitForTimeout(1300); // export at a different twinkle phase -> still all bright
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('#btnExport')]);
    const p = path.join(OUT, `twinkle-v13-export-${when ? 'b' : 'a'}-1080x1920.png`); await dl.saveAs(p);
    await page.waitForTimeout(200); await page.click('#pvClose'); await page.waitForTimeout(150);
    const ex = await exportBulbs(fs.readFileSync(p).toString('base64'));
    const bright = await refBulbs(true, 0);
    let worst = 0, n = 0;
    ex.wires.forEach((w, k) => w.forEach((v, i) => { n++; worst = Math.max(worst, bright[k][i] - v); }));
    check(`export ${when ? 'B (1.3 s later)' : 'A'}: PNG ${ex.w}x${ex.h}; all ${n} bulbs as bright as the brightest phase`, ex.w === 1080 && ex.h === 1920 && worst < 3, `worst shortfall ${r2(worst)} lum`);
    if (!when) {
      // a live frame does have dim bulbs; the export does not
      let dimLive = 0, dimMax = 0;
      for (const t of [0.4, 1.0, 1.6]) { const live = await refBulbs(false, t); live.forEach((w, k) => w.forEach((v, i) => { const d = bright[k][i] - v; if (d > 15) dimLive++; dimMax = Math.max(dimMax, d); })); }
      check('a live (non-export) frame has visibly dimmer bulbs than the export (so the export check is meaningful)', dimLive > 10 && dimMax > 30, `${dimLive} dim bulb samples, max ${r2(dimMax)} lum darker`);
    }
  }

  console.log('== T5. charms unchanged vs v12 ==');
  // same saved state, lights OFF (no bulb glow): charm pixels in v12 and v13 are identical
  const charmPix = async (url, lit) => {
    const pg = await openApp(browser, url, saved([], lit), null);
    const px = await pg.evaluate(() => new Promise(res => requestAnimationFrame(() => res(document.getElementById('cv').toDataURL('image/png')))));
    await pg.context().close(); return px;
  };
  for (const lit of [false, true]) {
    const a = await charmPix(URL12, lit), b = await charmPix(URL13, lit);
    // same PNG encoding of the canvas = identical pixels; otherwise count differing pixels in the page
    const d = a === b ? 0 : await page.evaluate(async ([a, b]) => {
      const load = async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
      const x = await load(a), y = await load(b); let n = 0;
      for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 30) n++;
      return n;
    }, [a, b]);
    check(`charms (no wires, lit ${lit ? 'ON' : 'OFF'}) are pixel-identical to v12`, d === 0, d + ' px differ');
  }

  console.log('== T6. hygiene ==');
  const settingUI = await page.evaluate(() => /チカチカ|点滅|常灯|キラキラ/.test(document.body.innerText) || !!document.querySelector('#btnBlink, #btnTwinkle'));
  check('no new setting on screen (no twinkle / blink switch)', !settingUI);
  check('console errors 0 (and no network requests)', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
