// v14 (SPEC_v14_GIF.md): 「画像にする」 → looping animated GIF of the twinkling lights and falling snow.
//  G1. PNG or GIF: GIF only when something moves (lit wires with bulbs, or snow = outdoor background)
//  G2. snow GIF: flakes fall between frames, seamless loop, the decoded first frame matches the app's own frame
//  G3. while it is made: 「作成中 NN%」, button disabled, a second tap does nothing; label restored afterwards
//  G4. share: the GIF file goes to navigator.share; after a "needs a new tap" refusal the preview button becomes 「共有・保存」
//  G5. the picture is fixed at the tap (changes during the making are not in the GIF); hygiene
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require(require('./pw-resolve.js'));
const { decodeGif, imgSize } = require('./gif-decode.js');

const ROOT = path.join(__dirname, '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name + (extra ? '  (' + extra + ')' : '')); }
  else { fail++; console.log('  NG  ' + name + (extra ? '  (' + extra + ')' : '')); }
}
const r2 = (v) => Math.round(v * 100) / 100;
function wire(id, color, y, x0, x1) {
  const pts = []; for (let x = x0; x <= x1; x += 6) pts.push({ x, y: y + 10 * Math.sin((x - x0) / (x1 - x0) * Math.PI) });
  return { id, color, points: pts };
}
const WIRES = [wire(1, 'warm', 300, 170, 370), wire(2, 'colorful', 450, 130, 410), wire(3, 'blue', 600, 100, 440)];
const CHARMS = [{ id: 20, type: 'topstar', color: 'gold', size: 'M', x: 270, y: 92 }, { id: 21, type: 'ball', color: 'red', size: 'M', x: 300, y: 380 }];
const saved = (bg, lit, wires) => ({ v: 2, tree: 'classic', bg, lit, charms: CHARMS, wires: wires || WIRES, nextId: 30 });

async function openApp(browser, state, errors) {
  const context = await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true });
  await context.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); }); // v14: as a browser without the save dialog (iPhone / Android / Safari / headless)
  const page = await context.newPage();
  if (errors) {
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errors.push('request ' + r.url()); });
  }
  await page.goto(URL);
  await page.evaluate((o) => { localStorage.clear(); localStorage.setItem('my-xmas-tree.v1', JSON.stringify(o)); }, state);
  await page.reload(); await page.waitForTimeout(300);
  const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.waitForFunction(() => window.__app.targetsOpen());
  await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen());
  await page.waitForTimeout(300);
  return page;
}
async function exportFile(page, name) {
  const t0 = Date.now();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]);
  const p = path.join(OUT, name + path.extname(dl.suggestedFilename())); await dl.saveAs(p);
  await page.waitForSelector('#previewModal.show');
  const info = await page.textContent('#previewInfo');
  await page.click('#pvClose');
  return { p, ms: Date.now() - t0, file: dl.suggestedFilename(), buf: fs.readFileSync(p), info };
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  console.log('== G1. PNG or GIF ==');
  for (const [bg, lit, wires, want, why] of [
    ['room', false, WIRES, 'PNG', '暖かい室内 + 点灯 OFF: nothing moves'],
    ['room', true, [], 'PNG', '暖かい室内 + 点灯 ON but no wires: nothing moves'],
    ['room', true, WIRES, 'GIF', '暖かい室内 + 点灯 ON with wires: lights twinkle'],
    ['night', false, WIRES, 'GIF', '夜空 + 点灯 OFF: snow falls'],
  ]) {
    const pg = await openApp(browser, saved(bg, lit, wires), errors);
    const r = await exportFile(pg, `gif-v14-g1-${bg}-${lit ? 'on' : 'off'}-${wires.length}`);
    const sz = imgSize(r.buf);
    check(`${why} → ${want}`, sz.sig === want && sz.w === 1080 && sz.h === 1920 && r.file.endsWith('.' + want.toLowerCase()) &&
      r.info.includes(want === 'GIF' ? 'アニメGIF' : 'PNG'), `${r.file} ${sz.sig} ${sz.w}x${sz.h} ${(r.buf.length / 1e6).toFixed(2)}MB ${r.ms}ms "${r.info}"`);
    await pg.context().close();
  }

  console.log('== G2. snow GIF (夜空, 点灯 ON) ==');
  const page = await openApp(browser, saved('night', true), errors);
  const r = await exportFile(page, 'gif-v14-night-lit');
  const gif = decodeGif(r.buf);
  console.log(`  (info) ${r.file}: ${(r.buf.length / 1e6).toFixed(2)} MB, made in ${r.ms} ms (headless desktop)`);
  check('GIF 1080x1920, GIF_FRAMES (50) frames, loops forever, size < 8 MB', gif.w === 1080 && gif.h === 1920 && gif.frames.length === (await page.evaluate(() => TreeCore.GIF_FRAMES)) && gif.loop === 0 && r.buf.length < 8e6,
    `${gif.frames.length} frames, ${(r.buf.length / 1e6).toFixed(2)} MB`);
  check('frames after the first only carry what changed (transparent, cropped deltas)', gif.frames.slice(1).every(f => f.gce.transparent && f.gce.disposal === 1));
  // snow moves: pixels in the sky (above the tree, away from bulbs) change between consecutive frames
  const sky = (rgba) => { const a = []; for (let y = 20; y < 180; y += 1) for (let x = 20; x < 1060; x += 1) { const o = (y * 1080 + x) * 4; a.push(rgba[o] + rgba[o + 1] + rgba[o + 2]); } return a; };
  let movedFrames = 0;
  for (let i = 1; i < gif.frames.length; i++) {
    const a = sky(gif.frames[i - 1].rgba), b = sky(gif.frames[i].rgba); let n = 0;
    for (let j = 0; j < a.length; j++) if (Math.abs(a[j] - b[j]) > 60) n++;
    if (n > 20) movedFrames++;
  }
  check('snow falls: the sky changes from frame to frame (bright flakes move)', movedFrames >= gif.frames.length - 2, `${movedFrames}/${gif.frames.length - 1} frame steps`);
  // decoded frame 0 ≈ the app's own frame at t=0 (palette + dither error only)
  const ref0 = await page.evaluate(() => { const c = document.createElement('canvas'); TreeCore.renderGifFrame(window.__app.state(), c, null, 0);
    return Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.filter((_, i) => i % 4 !== 3 && (i >> 2) % 37 === 0)); });
  let err = 0, n = 0, big = 0;
  for (let i = 0, j = 0; i < gif.frames[0].rgba.length; i += 4) {
    if ((i >> 2) % 37) continue;
    for (let c = 0; c < 3; c++, j++) { const d = Math.abs(gif.frames[0].rgba[i + c] - ref0[j]); err += d; n++; if (d > 40) big++; }
  }
  check('first frame = the app\'s frame at t=0 (mean colour error < 6 of 255, < 1% far off)', err / n < 6 && big / n < 0.01, `mean ${r2(err / n)}, far ${(100 * big / n).toFixed(2)}%`);
  const seam = await page.evaluate(() => { const s = window.__app.state(), a = document.createElement('canvas'), b = document.createElement('canvas');
    TreeCore.renderGifFrame(s, a, null, 0); TreeCore.renderGifFrame(s, b, null, TreeCore.GIF_LOOP); return a.toDataURL() === b.toDataURL(); });
  check('seamless loop with snow + colorful wire: frame at t = loop = frame 0', seam);
  const pv = await page.evaluate(() => new Promise(res => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.onerror = () => res(null); im.src = document.getElementById('previewImg').src; }));
  check('the browser opens the GIF (preview image 1080x1920)', pv && pv[0] === 1080 && pv[1] === 1920, JSON.stringify(pv));
  // contact sheet of 4 frames for the record
  const sheet = await browser.newPage({ viewport: { width: 1080, height: 480 } });
  await sheet.setContent('<body style="margin:0;background:#000"><canvas id=c width=1080 height=480></canvas></body>');
  for (const [i, f] of [0, 12, 24, 36].entries()) {
    await sheet.evaluate(([i, b64]) => new Promise(res => { const d = Uint8ClampedArray.from(atob(b64), c => c.charCodeAt(0));
      const t = document.createElement('canvas'); t.width = 1080; t.height = 1920; t.getContext('2d').putImageData(new ImageData(d, 1080, 1920), 0, 0);
      document.getElementById('c').getContext('2d').drawImage(t, i * 270, 0, 270, 480); res(); }), [i, Buffer.from(gif.frames[f].rgba).toString('base64')]);
  }
  await sheet.screenshot({ path: path.join(OUT, 'gif-v14-01-frames.png') }); console.log('  [shot] screenshots/gif-v14-01-frames.png (frames 0 / 12 / 24 / 36)');
  await sheet.close();

  console.log('== G3. while the GIF is being made ==');
  const n0 = await page.evaluate(() => window.__app.exportCount());
  let downloads = 0; page.on('download', () => downloads++);
  await page.click('#btnExport');
  await page.waitForFunction(() => /作成中 \d+%/.test(document.getElementById('btnExport').textContent), null, { timeout: 5000 }).catch(() => {});
  const busy = await page.evaluate(() => ({ text: document.getElementById('btnExport').textContent, disabled: document.getElementById('btnExport').disabled }));
  await page.screenshot({ path: path.join(OUT, 'gif-v14-02-making.png') }); console.log('  [shot] screenshots/gif-v14-02-making.png');
  check('the button shows 「作成中 NN%」 and is disabled', /^作成中 \d+%$/.test(busy.text) && busy.disabled, JSON.stringify(busy));
  await page.evaluate(() => document.getElementById('btnExport').click()); // a second tap while busy (forced)
  await page.waitForSelector('#previewModal.show', { timeout: 30000 });
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => ({ text: document.getElementById('btnExport').textContent, disabled: document.getElementById('btnExport').disabled }));
  check('a second tap while busy makes nothing extra (1 download, counted once)', downloads === 1 && (await page.evaluate(() => window.__app.exportCount())) === n0 + 1, `${downloads} downloads`);
  check('afterwards the button is 「画像にする」 again and enabled', after.text === '画像にする' && !after.disabled, JSON.stringify(after));
  await page.screenshot({ path: path.join(OUT, 'gif-v14-03-preview.png') }); console.log('  [shot] screenshots/gif-v14-03-preview.png');
  const btns = await page.$$eval('#previewModal button', bs => bs.filter(b => getComputedStyle(b).display !== 'none').map(b => b.innerText.trim()).join('|'));
  check('after saving, the preview shows only 「閉じる」 (no もう一度保存, no separate 共有 button)', btns === '閉じる', btns);
  await page.click('#pvClose');

  console.log('== G4. share ==');
  await page.evaluate(() => { window.__shares = []; navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = (d) => { window.__shares.push({ n: d.files.length, type: d.files[0].type, size: d.files[0].size, name: d.files[0].name }); return Promise.resolve(); }; });
  await page.click('#btnExport');
  await page.waitForFunction(() => window.__shares.length === 1, null, { timeout: 30000 }).catch(() => {});
  let sh = await page.evaluate(() => window.__shares);
  check('Web Share: one image/gif file (.gif) is passed to navigator.share', sh.length === 1 && sh[0].n === 1 && sh[0].type === 'image/gif' && /\.gif$/.test(sh[0].name) && sh[0].size > 1e5, JSON.stringify(sh));
  // browser refuses because the tap is too old → preview with 「共有・保存」, which shares on a new tap
  await page.evaluate(() => { window.__shares = []; let first = true;
    navigator.share = (d) => { if (first) { first = false; const e = new Error('needs activation'); e.name = 'NotAllowedError'; return Promise.reject(e); }
      window.__shares.push({ type: d.files[0].type }); return Promise.resolve(); }; });
  const dlBefore = downloads;
  await page.click('#btnExport');
  await page.waitForSelector('#previewModal.show', { timeout: 30000 });
  const pv2 = await page.evaluate(() => ({ info: document.getElementById('previewInfo').textContent, btn: document.getElementById('pvSave').textContent, shown: getComputedStyle(document.getElementById('pvSave')).display !== 'none' }));
  check('NotAllowedError → preview 「できあがりました」 with the button 「共有・保存」 (no download yet)', pv2.btn === '共有・保存' && pv2.shown && pv2.info.startsWith('できあがりました') && downloads === dlBefore, JSON.stringify(pv2));
  await page.screenshot({ path: path.join(OUT, 'gif-v14-04-share-again.png') }); console.log('  [shot] screenshots/gif-v14-04-share-again.png');
  await page.click('#pvSave'); await page.waitForTimeout(300);
  sh = await page.evaluate(() => window.__shares);
  check('「共有・保存」 opens the share sheet with the same GIF', sh.length === 1 && sh[0].type === 'image/gif', JSON.stringify(sh));
  // if that share also fails → download instead, and the button disappears (only 閉じる)
  await page.evaluate(() => { navigator.share = () => { const e = new Error('x'); e.name = 'NotAllowedError'; return Promise.reject(e); }; });
  const [dl3] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#pvSave')]);
  await page.waitForTimeout(200);
  check('…and if sharing fails again, the GIF is saved (download) and only 「閉じる」 remains', dl3 && /\.gif$/.test(dl3.suggestedFilename()) && (await page.$$eval('#previewModal button', bs => bs.filter(b => getComputedStyle(b).display !== 'none').map(b => b.innerText.trim()).join('|'))) === '閉じる');
  await page.click('#pvClose');
  await page.evaluate(() => { delete navigator.share; delete navigator.canShare; });

  console.log('== G5. the picture is fixed at the tap ==');
  await page.evaluate(() => { window.__shares = []; navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = (d) => { window.__shares.push(d.files[0]); return Promise.resolve(); }; });
  await page.click('#btnExport');
  await page.waitForTimeout(150);
  await page.evaluate(() => { const s = window.__app.state(); s.charms.length = 0; s.wires.length = 0; window.__app.refreshUI(); }); // change while making
  await page.waitForFunction(() => window.__shares.length === 1, null, { timeout: 30000 }).catch(() => {});
  const gb = Buffer.from(await page.evaluate(async () => { const b = new Uint8Array(await window.__shares[0].arrayBuffer()); let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s); }), 'base64');
  const g5 = decodeGif(gb);
  const starPx = (rgba) => { const o = (Math.round(92 * 2) * 1080 + 270 * 2) * 4; return [rgba[o], rgba[o + 1], rgba[o + 2]]; }; // top star at (270, 92)
  const sp = starPx(g5.frames[g5.frames.length - 1].rgba);
  check('decorations removed during the making are still in the GIF (top star gold in the last frame)', sp[0] > 200 && sp[1] > 150 && sp[0] - sp[2] > 80, sp.join(','));
  await page.context().close();

  console.log('== G6. hygiene ==');
  check('console errors 0 (and no network requests)', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
