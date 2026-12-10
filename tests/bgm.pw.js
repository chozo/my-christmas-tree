// v2 BGM verification (Playwright, headless Chromium). Run: node tests/bgm.pw.js
//  A. on-screen: first tap -> AudioContext running + scheduler advancing, toggle stop/resume,
//     hidden-page pause, ON/OFF restored after reload, export unaffected, no console errors
//  B. audio render: OfflineAudioContext renders 2 full loops of the BGM; checks it is not silent
//     and that there is no dropout / click at the loop seam (numbers printed).
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require(require('./pw-resolve.js'));

const ROOT = path.join(__dirname, '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name + (extra ? '  (' + extra + ')' : '')); }
  else { fail++; console.log('  NG  ' + name + (extra ? '  (' + extra + ')' : '')); }
}
const { imgSize: pngSize } = require('./gif-decode.js'); // v14: PNG or GIF

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true });
  await context.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); }); // v14: as a browser without the save dialog (iPhone / Android / Safari / headless)
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);

  const box = await page.locator('#cv').boundingBox();
  let V = { s: box.width / 540, ox: 0, oy: 0 }; // v10: logical -> screen via the app's (fitted) view
  const P = (x, y) => ({ x: box.x + V.ox + x * V.s, y: box.y + V.oy + y * V.s });
  const tap = async (x, y) => { const p = P(x, y); await page.mouse.click(p.x, p.y); };
  const info = () => page.evaluate(() => window.__app.bgmInfo());
  // v3: every load starts on the title screen; tap 「はじめる」 to reach the decorating screen
  const dismissTitle = async () => { const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); /* real tap; the button pulses so it is never 'stable' for page.click */ await page.waitForFunction(() => !window.__app.titleOpen()); await page.waitForFunction(() => window.__app.targetsOpen()); await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); /* v8: title → 対象選択 → 決定 */ await page.waitForTimeout(520); V = await page.evaluate(() => window.__app.view()); };
  const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, name) }); console.log('  [shot] screenshots/' + name); };
  const setHidden = (hidden) => page.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true });
    Object.defineProperty(document, 'hidden', { value: h, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  // sample the scheduler twice, `ms` apart
  const advance = async (ms) => { const a = await info(); await page.waitForTimeout(ms); const b = await info(); return { a, b, d: b.scheduled - a.scheduled, dt: b.time - a.time }; };

  console.log('== A1. before any user action ==');
  let i0 = await info();
  check('no AudioContext before the first tap (autoplay policy respected)', i0.ctx === 'none' && !i0.playing, `ctx=${i0.ctx}`);
  check('v15: the ♪ button is back (「♪ ON」 by default), the state has music:true and no old bgm field', (await page.textContent('#btnBgm')) === '♪ ON'
    && await page.evaluate(() => window.__app.state().music === true && !('bgm' in window.__app.state())));

  console.log('== A2. first tap starts the BGM ==');
  await dismissTitle(); // v3: the 「はじめる」 tap is now the first user gesture
  await tap(270, 450); // a normal tap on the tree (places a ball, as in v1)
  await page.waitForTimeout(600);
  let r = await advance(1500);
  check('after first tap: AudioContext running and BGM bus active', r.b.ctx === 'running' && r.b.playing && r.b.timer, `ctx=${r.b.ctx}`);
  check('scheduler advances with the audio clock (~116 bpm)', r.d >= 2 && r.d <= 5 && r.dt > 1.2, `+${r.d} beats in ${r.dt.toFixed(2)}s audio time, nextBeat=${r.b.nextBeat}`);
  let lv = 0; for (let k = 0; k < 8; k++) { lv = Math.max(lv, (await info()).level); await page.waitForTimeout(60); }
  check('signal actually flows through the BGM bus (AnalyserNode RMS > 0.002)', lv > 0.002, `peak RMS=${lv.toFixed(4)}`);
  check('the first tap still did its v1 job (charm placed)', (await page.evaluate(() => window.__app.state().charms.length)) === 1);
  await shot('bgm-01-playing-on.png');

  console.log('== A3 (v15). ♪ OFF / ON ==');
  const bb = await page.locator('#btnBgm').boundingBox(), back = await page.locator('#btnBack').boundingBox(), stageW = await page.evaluate(() => document.getElementById('stage').clientWidth);
  check('♪ button sits top-right (>= 36px tall), not overlapping 「‹ もどる」', bb.height >= 36 && bb.x + bb.width > stageW - 20 && bb.x > back.x + back.width && Math.abs(bb.y - back.y) < 2,
    `♪ ${Math.round(bb.x)},${Math.round(bb.y)} ${Math.round(bb.width)}x${Math.round(bb.height)}`);
  await page.click('#btnBgm'); await page.waitForTimeout(500);
  r = await advance(1200);
  check('♪ OFF: label 「♪ OFF」 (aria-pressed=false), no beats scheduled, BGM bus silent', (await page.textContent('#btnBgm')) === '♪ OFF' && (await page.getAttribute('#btnBgm', 'aria-pressed')) === 'false'
    && !r.b.playing && r.d === 0 && (await info()).level < 0.0005, `+${r.d} beats, level ${(await info()).level.toFixed(5)}`);
  check('♪ OFF does not add a もどす step and leaves the decorations alone', (await page.evaluate(() => window.__app.history().length)) === 1 && (await page.evaluate(() => window.__app.state().charms.length)) === 1);
  await page.mouse.click(5, 300); await page.keyboard.press('Shift'); await page.waitForTimeout(500); // other gestures (a tap off the tree, a key)
  r = await advance(800);
  check('while ♪ OFF, other taps do not restart the BGM', !r.b.playing && r.d === 0);
  await shot('bgm-02-off.png');
  await page.waitForTimeout(400);
  check('♪ OFF is saved (music:false)', await page.evaluate(() => JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY)).music === false));
  await page.reload(); await page.waitForTimeout(500);
  await dismissTitle(); await page.waitForTimeout(400);
  r = await advance(800);
  check('reload with ♪ OFF: 「♪ OFF」 restored and 「はじめる」 stays silent', (await page.textContent('#btnBgm')) === '♪ OFF' && !r.b.playing && r.d === 0, `+${r.d}`);
  await page.click('#btnBgm'); await page.waitForTimeout(500);
  r = await advance(1200);
  check('♪ ON again: plays right away', (await page.textContent('#btnBgm')) === '♪ ON' && r.b.ctx === 'running' && r.b.playing && r.d >= 2, `+${r.d}`);
  await page.waitForTimeout(400);
  check('♪ ON is saved (music:true)', await page.evaluate(() => JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY)).music === true));
  const topAtBgm = () => page.evaluate(() => { const b = document.getElementById('btnBgm').getBoundingClientRect(), el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return el ? (el.id || el.className || el.tagName) : ''; });
  check('on the decorating screen the ♪ button is on top (tappable)', await page.evaluate(() => {
    const b = document.getElementById('btnBgm').getBoundingClientRect(), el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return el && el.id === 'btnBgm';
  }));

  console.log('== A4. page hidden → pause, visible → resume ==');
  await setHidden(true);
  await page.waitForTimeout(400);
  r = await advance(1200);
  check('hidden: AudioContext suspended, no beats scheduled', r.b.ctx === 'suspended' && !r.b.playing && r.d === 0, `ctx=${r.b.ctx} +${r.d}`);
  await setHidden(false);
  await page.waitForTimeout(400);
  r = await advance(1200);
  check('visible again: running and scheduling resumes', r.b.ctx === 'running' && r.b.playing && r.d >= 2, `ctx=${r.b.ctx} +${r.d}`);

  console.log('== A5. after reload: an old saved 「♪ OFF」 is ignored, BGM starts with はじめる (v10) ==');
  await page.evaluate(() => { const o = JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY)); o.bgm = false; localStorage.setItem(TreeCore.STORAGE_KEY, JSON.stringify(o)); });
  await page.reload(); await page.waitForTimeout(500);
  check('reload: nothing plays until 「はじめる」', (await info()).ctx === 'none');
  check('v15: on the title screen the ♪ button is covered (not tappable there)', (await topAtBgm()) !== 'btnBgm', await topAtBgm());
  check('other saved items restored as well (the charm)', (await page.evaluate(() => window.__app.state().charms.length)) === 1);
  await dismissTitle();
  await page.waitForTimeout(400);
  r = await advance(800);
  check('old save with bgm:false: 「はじめる」 still starts the BGM (setting ignored)', r.b.ctx === 'running' && r.b.playing && r.d >= 1, `ctx=${r.b.ctx} +${r.d}`);
  await tap(300, 520); await page.waitForTimeout(500); // any change triggers the (debounced) autosave
  check('the ignored field is not written back on the next save', await page.evaluate(() => !('bgm' in JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY)))));
  check('v15: …and the new switch is written as music:true', await page.evaluate(() => JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY)).music === true));

  console.log('== A6. export (v14: PNG, or animated GIF when something moves) while BGM plays ==');
  const want = (await page.evaluate(() => TreeCore.exportAnimates(window.__app.state())) ? 'GIF' : 'PNG');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]); // v10: 画像にする
  const dlPath = path.join(OUT, 'bgm-export-check.png');
  await dl.saveAs(dlPath);
  const sz = pngSize(fs.readFileSync(dlPath));
  await page.waitForSelector('#previewModal.show');
  await page.click('#pvClose');
  r = await advance(800);
  check(`画像にする still yields a 1080x1920 ${want} and BGM keeps running`, sz.sig === want && sz.w === 1080 && sz.h === 1920 && r.b.playing && r.d >= 1, `${sz.w}x${sz.h}, +${r.d}`);
  fs.unlinkSync(dlPath);

  console.log('== B. offline render of the BGM (2 loops) ==');
  const res = await page.evaluate(async () => {
    const B = TreeCore.BGM, sr = 23200, loops = 2, tail = 1.5; // 23200 Hz: one beat = 60/116 s = exactly 12000 samples
    const len = Math.ceil((B.LOOP_SEC * loops + tail) * sr);
    const oc = new OfflineAudioContext(1, len, sr);
    const master = B.createMaster(oc, oc.destination);
    B.scheduleRange(oc, master, 0, B.LOOP_BEATS * loops + 2, 0);
    const buf = await oc.startRendering();
    const d = buf.getChannelData(0);
    const rms = (a, b) => { let s = 0; a = Math.max(0, Math.floor(a * sr)); b = Math.min(d.length, Math.floor(b * sr)); for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
    const maxStep = (a, b) => { let m = 0; a = Math.floor(a * sr); b = Math.floor(b * sr); for (let i = a + 1; i < b; i++) m = Math.max(m, Math.abs(d[i] - d[i - 1])); return m; };
    let peak = 0; for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    const L = B.LOOP_SEC, W = 0.05;
    // min 50ms-window RMS over the whole music (after the first 50ms) and right around the seam
    let minAll = 1, minAllAt = 0; for (let t = 0.05; t + W <= 2 * L; t += W) { const v = rms(t, t + W); if (v < minAll) { minAll = v; minAllAt = t; } }
    let minSeam = 1; for (let t = L - 1; t + W <= L + 1; t += W) minSeam = Math.min(minSeam, rms(t, t + W));
    // compare: first 4 beats after the seam vs the first 4 beats of loop 1 (same events, loop 2 also carries tails)
    const head1 = rms(0, 4 * B.BEAT), head2 = rms(L, L + 4 * B.BEAT);
    // loop-1 and loop-2 bodies should be essentially the same audio (steady state, away from the very start)
    // per-beat loudness of loop 2 vs loop 1 (beats 4..63, past the tails of loop 1's last notes).
    // Not sample-for-sample: Chromium's renderer is not bit-identical for the same schedule at a later time
    // (measured ~8% sample diff even for the oscillators alone), so loudness per beat is what we compare.
    let bodyMaxDev = 0, bodyMaxAt = 0;
    for (let k = 4; k < B.LOOP_BEATS; k++) { const a = rms(k * B.BEAT, (k + 1) * B.BEAT), b = rms(L + k * B.BEAT, L + (k + 1) * B.BEAT); const dv = Math.abs(b / a - 1); if (dv > bodyMaxDev) { bodyMaxDev = dv; bodyMaxAt = k; } }
    return { sr, seconds: d.length / sr, L, overall: rms(0, 2 * L), peak, minAll, minAllAt, minSeam, head1, head2,
      bodyMaxDev, bodyMaxAt, stepSeam: maxStep(L - 0.25, L + 0.25), stepAll: maxStep(0.05, 2 * L), lastBeatRms: rms(L - B.BEAT, L) };
  });
  console.log('  render: ' + JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, typeof v === 'number' ? +v.toPrecision(4) : v]))));
  check('rendered 2 loops (≥ 66.2 s) offline', res.seconds >= 2 * res.L, res.seconds.toFixed(2) + 's');
  check('not silent: overall RMS > 0.01', res.overall > 0.01, 'RMS=' + res.overall.toFixed(4));
  check('no clipping, stays quiet: peak < 0.9', res.peak < 0.9, 'peak=' + res.peak.toFixed(3));
  check('never drops out: every 50 ms window over both loops has RMS > 0.002', res.minAll > 0.002, `min=${res.minAll.toFixed(4)} @${res.minAllAt.toFixed(2)}s`);
  check('no dropout at the loop seam (±1 s): min 50 ms RMS > 0.002', res.minSeam > 0.002, 'min=' + res.minSeam.toFixed(4));
  check('loop 2 starts with the same energy as loop 1 (ratio 0.8–1.5)', res.head2 / res.head1 > 0.8 && res.head2 / res.head1 < 1.5, `head1=${res.head1.toFixed(4)} head2=${res.head2.toFixed(4)}`);
  check('loop 2 repeats loop 1: loudness of every beat within ±10%', res.bodyMaxDev < 0.10, `max dev ${(res.bodyMaxDev * 100).toFixed(2)}% at beat ${res.bodyMaxAt}`);
  check('no click at the seam: max sample step there ≤ global max step', res.stepSeam <= res.stepAll + 1e-9, `seam=${res.stepSeam.toFixed(4)} global=${res.stepAll.toFixed(4)}`);

  check('no page / console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
