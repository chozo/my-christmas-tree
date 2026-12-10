// Photo-mode background selection. v6 (SPEC_v6_PHOTO_BG.md), updated for v7 (SPEC_v7_REMOVE_ROOM.md).
// Playwright, headless Chromium. Run: node tests/photo-bg.pw.js
//  - v7: 背景 in photo mode cycles 雪景色 → 夜景 → 夕暮れ (→ 雪景色); 家の中 never shows up
//  - the transparent parts of a transparent test PNG (and the margins) show each chosen background
//  - the choice is saved and restored after a reload; the export PNG (1080x1920) contains the chosen background
//  - v7: a save holding 家の中 (v6 'room') loads as 雪景色 (no fireplace)
//  - tree mode background is untouched (暖かい室内 still there); no network requests, no console errors
//  v8 (SPEC_v8_TARGETS.md): the photo is chosen on the target screen (対象選択 → 画像アップロード → 決定) and the tree via
//  対象 → ツリー（クラシック）; the "placeholder on 雪景色" check now reads the target-screen preview. Marked "v8:".
// The test PNG is generated inside the page (canvas → data URL); no external files.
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
const dist = (a, b) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
const rgb = (c) => `${c.r},${c.g},${c.b}`;

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true });
  await context.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); }); // v14: as a browser without the save dialog (iPhone / Android / Safari / headless)
  const page = await context.newPage();
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) requests.push(r.method() + ' ' + u); });

  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(300);

  // Test photo T6: 1000x1000 PNG, transparent except a red disc (upper centre), a green bar (middle) and a
  // half-transparent blue square (top-left). The lower part is fully transparent, so the fireplace under it shows.
  const toBuf = (d) => Buffer.from(d.split(',')[1], 'base64');
  const imgT = toBuf(await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1000; c.height = 1000; const g = c.getContext('2d');
    g.fillStyle = '#e02020'; g.beginPath(); g.arc(500, 400, 200, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#20a040'; g.fillRect(100, 640, 800, 50);
    g.fillStyle = 'rgba(0,0,255,0.5)'; g.fillRect(80, 80, 200, 200);
    return c.toDataURL('image/png');
  }));
  const fileT = { name: 'test-transparent.png', mimeType: 'image/png', buffer: imgT };

  let box = await page.locator('#cv').boundingBox();
  // v10: the decorating screen draws the scene fitted above the bigger panel -> map logical coords via the app's view
  let V = { s: box.width / 540, ox: 0, oy: 0 };
  const syncView = async () => { V = await page.evaluate(() => window.__app.view()); };
  const P = (x, y) => ({ x: box.x + V.ox + x * V.s, y: box.y + V.oy + y * V.s });
  const tap = async (x, y) => { const p = P(x, y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(70); };
  const drag = async (pts) => {
    const a = P(pts[0][0], pts[0][1]); await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (const [x, y] of pts.slice(1)) { const q = P(x, y); await page.mouse.move(q.x, q.y, { steps: 8 }); }
    await page.mouse.up(); await page.waitForTimeout(80);
  };
  const st = () => page.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
  const info = () => page.evaluate(() => window.__app.photoInfo());
  const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, name) }); console.log('  [shot] screenshots/' + name); };
  const tapStart = async () => { const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForFunction(() => !window.__app.titleOpen()); await page.waitForTimeout(80); };
  const choose = async (clickSel, file) => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click(clickSel)]);
    await fc.setFiles(file);
    return fc;
  };
  // v12: no 背景 button on the decorating screen. The background is chosen on the target screen (「‹ もどる」).
  // label(): open the target screen, read the highlighted background button (= the saved value it opens with), 決定.
  const openTg = async () => { await page.click('#btnBack'); await page.waitForFunction(() => window.__app.targetsOpen()); await page.waitForTimeout(60); };
  const closeTg = async () => { await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(80); await syncView(); };
  const label = async () => {
    const wasOpen = await page.evaluate(() => window.__app.targetsOpen());
    if (!wasOpen) await openTg();
    const t = await page.evaluate(() => { const b = document.querySelectorAll('.bgBtn.on'); return b.length === 1 ? '背景：' + b[0].textContent : 'n=' + b.length; });
    if (!wasOpen) await closeTg();
    return t;
  };
  // bgStep(n): on the target screen, press the background button n places to the right (wrapping), then 決定
  const bgStep = async (n) => {
    const before = await page.evaluate(() => { const s = window.__app.state(); return s.scene + s.photoBg + s.bg; });
    await openTg();
    for (let i = 0; i < (n || 1); i++) {
      const next = await page.evaluate(() => { const bs = [...document.querySelectorAll('.bgBtn')], k = bs.findIndex(b => b.classList.contains('on')); return bs[(k + 1) % bs.length].dataset.bg; });
      await page.click(`.bgBtn[data-bg="${next}"]`);
    }
    await closeTg();
    if ((n || 1) % 3 && (n || 1) % 4) await page.waitForFunction((b) => { const s = window.__app.state(); return s.scene + s.photoBg + s.bg !== b; }, before, { timeout: 3000 });
    await page.waitForTimeout(150);
  };
  const toastText = () => page.textContent('#toast');
  // v8 helpers: target screen
  const PHOTO_BTN = '.tgBtn[data-target="photo"]';
  const go = async () => { await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(80); await syncView(); };
  const chooseTarget = async (t) => { await page.click('#btnBack'); await page.waitForFunction(() => window.__app.targetsOpen()); await page.click(`.tgBtn[data-target="${t}"]`); await go(); };
  const pvPx = (x, y) => page.evaluate(([x, y]) => { // target-screen preview pixel at logical (x, y), 5x5 average
    const cv = document.getElementById('tgPreview'), k = cv.width / 540, d = cv.getContext('2d').getImageData(Math.round(x * k) - 2, Math.round(y * k) - 2, 5, 5).data;
    let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: g / n | 0, b: b / n | 0 };
  }, [x, y]);
  const pvMsgText = () => page.textContent('#tgPvMsg');
  const pvScale = () => page.evaluate(() => document.getElementById('tgPreview').width / 540);
  // on-screen canvas pixel at logical (x, y), 5x5 average
  // v10: snow always falls outdoors (no 雪 switch) -> per-channel median of 3 samples 120ms apart; coords via the fitted view
  const median3 = async (fn) => { const a = []; for (let i = 0; i < 3; i++) { a.push(await fn()); if (i < 2) await page.waitForTimeout(120); }
    const m = (k) => a.map(c => c[k]).sort((p, q) => p - q)[1]; return { r: m('r'), g: m('g'), b: m('b') }; };
  const px = (x, y) => median3(() => page.evaluate(([x, y]) => {
    const cv = document.getElementById('cv'), v = window.__app.view(), dpr = cv.width / cv.getBoundingClientRect().width;
    const d = cv.getContext('2d').getImageData(Math.round((v.ox + x * v.s) * dpr) - 2, Math.round((v.oy + y * v.s) * dpr) - 2, 5, 5).data;
    let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: g / n | 0, b: b / n | 0 };
  }, [x, y]));
  // reference pixel(s) drawn by the app's own code at the given scale (default: screen scale), 5x5 average.
  // kind: 'backdrop' = drawPhotoBackdrop(bg) (photo-mode background), 'plain' = drawBackground(bg),
  //       'v6room' = the v6 家の中 (room + fireplace + flames at t = 0), built from the kept drawing functions
  const ref = (bg, pts, scale, kind) => page.evaluate(([bg, pts, scale, kind]) => {
    const cv = document.getElementById('cv'), k = scale || window.__app.view().s * cv.width / cv.getBoundingClientRect().width, c = document.createElement('canvas'); c.width = Math.round(540 * k); c.height = Math.round(960 * k);
    const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0);
    if (kind === 'plain') TreeCore.drawBackground(g, bg);
    else if (kind === 'v6room') { TreeCore.drawBackground(g, 'room'); TreeCore.drawFireplace(g); TreeCore.drawFireFlames(g, 0); } // what v6 drew for 家の中
    else TreeCore.drawPhotoBackdrop(g, bg);
    return pts.map(([x, y]) => {
      const d = g.getImageData(Math.round(x * k) - 2, Math.round(y * k) - 2, 5, 5).data;
      let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: gg / n | 0, b: b / n | 0 };
    });
  }, [bg, pts, scale || 0, kind || 'backdrop']);
  // export PNG decoded in the page; 5x5 averages at export px coords
  const exportPx = (pts) => page.evaluate((pts) => new Promise(res => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      res({ w: img.width, h: img.height, px: pts.map(([x, y]) => { const d = g.getImageData(x - 2, y - 2, 5, 5).data;
        let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: gg / n | 0, b: b / n | 0 }; }) }); };
    img.src = window.__app.exportDataURL();
  }), pts);
  // T fitted: 1000x1000 -> 496.8 square at (21.6, 231.6); k = 0.4968.
  const T = (x, y) => [21.6 + x * 0.4968, 231.6 + y * 0.4968];
  // transparent parts of T + the margin above the photo (all away from the firebox and its glow)
  const clearPts = [T(500, 120), T(150, 380), T(850, 380), [270, 120]];
  const BRICK = [98, 650]; // where v6's fireplace brick was (outside the stone surround, below the stocking)

  console.log('== G1. photo mode: 背景 cycles 雪景色 → 夜景 → 夕暮れ (家の中 removed) ==');
  await tapStart();
  await choose(PHOTO_BTN, fileT); // v8: title → 対象選択 → 画像アップロード
  await page.waitForFunction(() => window.__app.photoInfo() && window.__app.photoInfo().w === 1000, null, { timeout: 5000 });
  const g1Toast = await toastText();
  await go();
  check('transparent PNG loaded in photo mode (alpha detected), 背景 starts at 雪景色',
    (await info()).alpha === true && (await st()).photoBg === 'snow' && (await label()) === '背景：雪景色' && g1Toast === '透過画像を雪景色に重ねました',
    `${(await st()).photoBg} / ${await label()} / ${g1Toast}`);
  await openTg();
  check('v12: target screen shows the 3 photo backgrounds (雪景色/夜景/夕暮れ) under the preview; no 背景 button while decorating',
    (await page.$$eval('.bgBtn', bs => bs.map(b => b.textContent).join('/'))) === '雪景色/夜景/夕暮れ' && (await page.$('#btnBg')) === null);
  await closeTg();
  await page.waitForTimeout(150);
  const treeBg0 = (await st()).bg;

  const order = [['snow', '雪景色'], ['night', '夜景'], ['dusk', '夕暮れ']];
  const seen = {};
  for (let i = 0; i < order.length; i++) {
    const [bg, name] = order[i];
    if (i > 0) await bgStep(1);
    const s = await st();
    check(`step ${i}: 背景 → ${name} (state.photoBg=${bg}, label 「背景：${name}」)`, s.photoBg === bg && (await label()) === '背景：' + name, `${s.photoBg} / ${await label()}`);
    const got = []; for (const p of clearPts) got.push(await px(...p));
    const want = await ref(bg, clearPts);
    const worst = Math.max(...got.map((g, j) => dist(g, want[j])));
    check(`${name}: transparent parts of the PNG and the margin show the ${name} background`, worst < 10, 'worst diff ' + worst.toFixed(1) + ' ' + got.map(rgb).join(' / '));
    const disc = await px(...T(500, 400));
    check(`${name}: opaque red disc of the PNG stays on top`, dist(disc, { r: 224, g: 32, b: 32 }) < 30, rgb(disc));
    seen[bg] = got[0];
  }
  const keys = Object.keys(seen); let minPair = 1e9;
  for (let a = 0; a < keys.length; a++) for (let b = a + 1; b < keys.length; b++) minPair = Math.min(minPair, dist(seen[keys[a]], seen[keys[b]]));
  check('the 3 backgrounds look different through the transparent area (min colour distance > 40)', minPair > 40, minPair.toFixed(1));
  await bgStep(1);
  check('after 夕暮れ, 背景 wraps back to 雪景色 (3 choices)', (await st()).photoBg === 'snow' && (await label()) === '背景：雪景色');
  check('tree-mode background is not changed by the photo background choice', (await st()).bg === treeBg0, treeBg0);

  console.log('== G2. v7: 家の中 never shows up ==');
  const labels = [], bgs = [];
  for (let i = 0; i < 7; i++) { await bgStep(1); labels.push(await label()); bgs.push((await st()).photoBg); }
  check('7 more presses (2+ rounds): only 夜景 / 夕暮れ / 雪景色 in that order, never 家の中 / room',
    labels.join(',') === '背景：夜景,背景：夕暮れ,背景：雪景色,背景：夜景,背景：夕暮れ,背景：雪景色,背景：夜景' && !bgs.includes('room') && !labels.some(l => l.includes('家の中')), labels.join(' → '));
  check('no 家の中 text anywhere on the page', !(await page.evaluate(() => document.body.innerText.includes('家の中'))));
  await bgStep(2); // night → dusk → snow

  // decorate + light over the background
  const spots = [[270, 210, 'star', 'gold', 'L'], [130, 380, 'ball', 'red', 'L'], [410, 380, 'ball', 'blue', 'L'], [270, 420, 'bell', 'gold', 'M'], [60, 700, 'present', 'pink', 'L'], [480, 700, 'present', 'green', 'M']];
  await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  for (const [x, y, ty, co, si] of spots) {
    await page.click(`.tile[data-type="${ty}"]`);
    // v11: no colour circles (fixed colour per charm type)
    void si; // v10: standard size
    await tap(x, y);
  }
  await page.click('.tab[data-mode="wire"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  await page.click('.lsw[data-color="colorful"]');
  await drag([[50, 290], [150, 320], [270, 332], [390, 320], [490, 290]]);
  await page.click('.lsw[data-color="warm"]');
  await drag([[66, 448], [160, 466], [270, 474], [380, 466], [474, 448]]);
  await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  let s = await st();
  check('transparent photo on 雪景色 decorated (6 charms, 2 wires) and lit', s.charms.length === 6 && s.wires.length === 2 && s.lit === true && s.photoBg === 'snow', `${s.charms.length}/${s.wires.length}/${s.lit}/${s.photoBg}`);
  await page.waitForTimeout(400);
  await shot('photo-v7-01-snow-decorated-lit.png');
  await page.waitForTimeout(700);
  await shot('photo-v7-02-snow-snowing.png'); // v10: it always snows here (no switch)

  console.log('== G3. export PNG contains the chosen background ==');
  const E = (p) => [Math.round(p[0] * 2), Math.round(p[1] * 2)];
  const exPts = clearPts.slice(0, 3).concat([clearPts[3]]);
  for (const [bg, name, steps] of [['snow', '雪景色', 0], ['night', '夜景', 1], ['dusk', '夕暮れ', 1]]) {
    if (steps) await bgStep(steps);
    check(`背景 = ${name}`, (await st()).photoBg === bg && (await label()) === '背景：' + name);
    if (bg !== 'snow') await shot(`photo-v7-0${bg === 'night' ? 3 : 4}-${bg}-decorated-lit.png`);
    const want = (await page.evaluate(() => TreeCore.exportAnimates(window.__app.state())) ? 'GIF' : 'PNG'); // v14: photo backgrounds are outdoor = snow → GIF
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]); // v10: 画像にする
    const dlPath = path.join(OUT, `photo-v7-export-${bg}-1080x1920.${want.toLowerCase()}`); await dl.saveAs(dlPath);
    const sz = pngSize(fs.readFileSync(dlPath));
    await page.waitForSelector('#previewModal.show'); await page.click('#pvClose');
    const ex = await exportPx(exPts.map(E)), exRef = await ref(bg, exPts, 2);
    check(`${name} export: 1080x1920 ${want} (v14: snow falls → GIF); transparent parts and margin = the ${name} background`,
      want === 'GIF' && sz.sig === want && sz.w === 1080 && sz.h === 1920 && ex.px.every((p, i) => dist(p, exRef[i]) < 12), `${sz.w}x${sz.h} ` + ex.px.map(rgb).join(' / ') + ' ref ' + exRef.map(rgb).join(' / '));
  }

  console.log('== G4. the choice is saved and restored after a reload ==');
  // currently 夕暮れ. The app saves 250 ms after the last change (debounced) -> wait for it
  await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY)).photoBg === 'dusk'; } catch (e) { return false; } }, null, { timeout: 3000 }).catch(() => {});
  check('saved data has photoBg = dusk', JSON.parse(await page.evaluate(() => localStorage.getItem(TreeCore.STORAGE_KEY))).photoBg === 'dusk');
  await page.reload(); await page.waitForTimeout(400);
  box = await page.locator('#cv').boundingBox();
  await tapStart();
  s = await st();
  check('after reload: photo mode, photoBg = 夕暮れ, label 「背景：夕暮れ」', s.scene === 'photo' && s.photoBg === 'dusk' && (await label()) === '背景：夕暮れ', `${s.scene} ${s.photoBg} ${await label()}`);
  await choose(PHOTO_BTN, fileT); // v8: re-pick on the target screen, then 決定
  await page.waitForFunction(() => window.__app.photoInfo() && window.__app.photoInfo().w === 1000, null, { timeout: 5000 });
  await go();
  await page.waitForTimeout(200);
  s = await st();
  const rg = await px(...clearPts[0]), [rgRef] = await ref('dusk', [clearPts[0]]);
  check('same photo re-picked: decorations back, still 夕暮れ, transparent part shows 夕暮れ',
    s.charms.length === 6 && s.wires.length === 2 && s.photoBg === 'dusk' && dist(rg, rgRef) < 10, `${s.charms.length}/${s.wires.length} ${s.photoBg} ${rgb(rg)}`);

  console.log('== G4b. v7: a save holding 家の中 (v6 room) loads as 雪景色 ==');
  await page.waitForTimeout(800); // let the app's pending (debounced) save land first, so it cannot overwrite the edit
  await page.evaluate(() => { const o = JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY)); o.photoBg = 'room'; localStorage.setItem(TreeCore.STORAGE_KEY, JSON.stringify(o)); });
  check('stored data now has photoBg = room (as a v6 save would)', JSON.parse(await page.evaluate(() => localStorage.getItem(TreeCore.STORAGE_KEY))).photoBg === 'room');
  await page.reload(); await page.waitForTimeout(400);
  box = await page.locator('#cv').boundingBox();
  await tapStart();
  s = await st();
  check('after reload: photo mode, photoBg = snow, label 「背景：雪景色」, decorations kept', s.scene === 'photo' && s.photoBg === 'snow' && (await label()) === '背景：雪景色' && s.charms.length === 6 && s.wires.length === 2, `${s.scene} ${s.photoBg} ${await label()} ${s.charms.length}/${s.wires.length}`);
  { // v8: the placeholder is now seen in the target-screen preview (snow may be falling there -> median of 5 spots)
    const k = await pvScale(), spots = [[0, 0], [-8, -6], [8, -6], [-8, 6], [8, 6]].map(([dx, dy]) => [BRICK[0] + dx, BRICK[1] + dy]);
    const got = []; for (const p of spots) got.push(await pvPx(...p));
    const sn = await ref('snow', spots, k), rm = await ref(null, spots, k, 'v6room');
    const dS = got.map((g, i) => dist(g, sn[i])).sort((a, b) => a - b), dR = got.map((g, i) => dist(g, rm[i]));
    check('v8: placeholder (photo not re-picked) sits on 雪景色 in the preview: no room / fireplace at the old brick spot',
      (await pvMsgText()) === '写真をえらんでね' && dS[2] < 12 && Math.min(...dR) > 60, `median ${dS[2].toFixed(1)} vs snow, min ${Math.min(...dR).toFixed(1)} vs v6room ` + got.map(rgb).join(' / '));
  }
  await choose(PHOTO_BTN, fileT);
  await page.waitForFunction(() => window.__app.photoInfo() && window.__app.photoInfo().w === 1000, null, { timeout: 5000 });
  await go();
  await page.waitForTimeout(250);
  const got = []; for (const p of clearPts) got.push(await px(...p));
  const want = await ref('snow', clearPts);
  s = await st();
  check('same photo re-picked: decorations back (6/2), transparent parts show 雪景色', got.every((g, j) => dist(g, want[j]) < 10) && s.charms.length === 6 && s.wires.length === 2 && s.photoBg === 'snow', got.map(rgb).join(' / ') + ` ${s.charms.length}/${s.wires.length} ${s.photoBg}`);
  await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY)).photoBg === 'snow'; } catch (e) { return false; } }, null, { timeout: 3000 }).catch(() => {});
  check('the next save writes photoBg = snow (room is gone from the save data)', JSON.parse(await page.evaluate(() => localStorage.getItem(TreeCore.STORAGE_KEY))).photoBg === 'snow');
  await bgStep(1);
  check('from there 背景 → 夜景 (no 家の中 step)', (await st()).photoBg === 'night' && (await label()) === '背景：夜景');
  await bgStep(2); // night → dusk → snow
  await page.waitForTimeout(150);
  await shot('photo-v7-05-room-save-loaded-as-snow.png');

  console.log('== G5. tree mode unchanged ==');
  await chooseTarget('classic'); await page.waitForTimeout(200);
  s = await st();
  check('v8: 対象 → ツリー（クラシック） → tree mode; 背景 label shows the tree background (夜空), photoBg kept', s.scene === 'tree' && (await label()) === '背景：夜空' && s.photoBg === 'snow', await label());
  await bgStep(1);
  s = await st();
  const FP2 = [90, 700]; // below the tree's lowest tier, beside the trunk
  const tb = await px(...FP2), [tbPlain] = await ref('room', [FP2], 0, 'plain');
  check('tree mode 背景 still cycles the tree backgrounds (夜空 → 暖かい室内) and draws the room as before, photoBg untouched',
    s.bg === 'room' && (await label()) === '背景：暖かい室内' && s.photoBg === 'snow' && dist(tb, tbPlain) < 12, `${s.bg} ${await label()} ${rgb(tb)} vs plain ${rgb(tbPlain)}`);
  await shot('photo-v7-06-tree-mode-warm-room.png');
  await bgStep(3); // back to 夜空
  check('tree mode full cycle back to 夜空', (await st()).bg === 'night' && (await label()) === '背景：夜空');

  console.log('== G6. hygiene ==');
  check('no network requests', requests.length === 0, requests.join(' | '));
  check('console errors: 0', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
