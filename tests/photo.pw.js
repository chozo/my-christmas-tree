// v4 photo mode verification (Playwright, headless Chromium). Run: node tests/photo.pw.js
// v5 (SPEC_v5_PHOTO_FIT.md): photo shown contain x 0.92 on the snowscape scene; transparent PNGs show the snowscape
// through; export = the screen as seen at 1080x1920. Checks that encoded the v4 behaviour (cover crop, dark margins,
// photo-ratio export, 雪 greyed out) are updated in place and marked "v5:"; new v5 checks are in section F12.
// Test photos are generated inside the test (drawn on a <canvas> in the page -> data URL -> Buffer); no external files.
//  - title → 「はじめる」 → 「写真」 → file chooser → photo mode
//    v8 (SPEC_v8_TARGETS.md): the photo is now the 「画像アップロード」 target: title → 対象選択 → 画像アップロード →
//    file chooser → preview → 決定. Checks that used the removed top-bar 「ツリー」/「写真」 switch are updated in place
//    and marked "v8:"; 「写真を変える」 (photo replacement inside photo mode) is unchanged.
//  - charms anywhere on the photo, wires drawn + lit ON/OFF (screenshots), photo move/zoom saved
//  - export PNG = screen as seen, 1080x1920 (v5; v4 kept the photo's aspect ratio)
//  - tree/photo keep separate decorations; replacing the photo asks first and resets the photo decorations
//  - undecodable file -> short notice, app keeps working; reload -> 「写真をえらんでね」, re-pick restores decorations
//  - no network requests, nothing image-like in localStorage, no console errors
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
const hex = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });

// Test photo A: 1200x900 landscape, colour blocks + shapes (view centre = orange circle).
// Test photo B: 3000x4000 portrait JPEG (forces the 2048 downscale).
const COL = { bg: '#1f8a8a', blue: '#2244cc', magenta: '#cc2288', orange: '#ff8c1a', green: '#33bb44', yellow: '#ffd400', purple: '#552288' };
function drawTestImage(w, h, kind, mime, COL) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), sx = w / 1200, sy = h / 900;
  if (kind === 'A') {
    g.fillStyle = COL.bg; g.fillRect(0, 0, w, h);
    g.fillStyle = COL.blue; g.fillRect(300 * sx, 0, 120 * sx, h);
    g.fillStyle = COL.magenta; g.fillRect(780 * sx, 0, 120 * sx, h);
    g.fillStyle = COL.yellow; g.fillRect(540 * sx, 60 * sy, 120 * sx, 120 * sy);
    g.fillStyle = COL.orange; g.beginPath(); g.arc(600 * sx, 450 * sy, 160 * sx, 0, Math.PI * 2); g.fill();
    g.fillStyle = COL.green; g.beginPath(); g.moveTo(600 * sx, 640 * sy); g.lineTo(480 * sx, 860 * sy); g.lineTo(720 * sx, 860 * sy); g.fill();
  } else {
    g.fillStyle = COL.purple; g.fillRect(0, 0, w, h);
    g.fillStyle = COL.yellow; g.beginPath(); g.arc(w / 2, h / 2, w * 0.3, 0, Math.PI * 2); g.fill();
    g.fillStyle = COL.green; g.fillRect(0, h * 0.85, w, h * 0.15);
  }
  return c.toDataURL(mime, 0.9);
}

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

  // ---- generate the test photos in the page ----
  const toBuf = (d) => Buffer.from(d.split(',')[1], 'base64');
  const imgA = toBuf(await page.evaluate(([f, C]) => (new Function('return ' + f)())(1200, 900, 'A', 'image/png', C), [drawTestImage.toString(), COL]));
  const imgB = toBuf(await page.evaluate(([f, C]) => (new Function('return ' + f)())(3000, 4000, 'B', 'image/jpeg', C), [drawTestImage.toString(), COL]));
  const fileA = { name: 'test-a.png', mimeType: 'image/png', buffer: imgA };
  const fileB = { name: 'test-b.jpg', mimeType: 'image/jpeg', buffer: imgB };
  const fileBad = { name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: Buffer.from('ftypheic-this-is-not-a-decodable-image-for-chromium') };
  console.log(`  (test photos generated in-page: A ${imgA.length}B PNG 1200x900, B ${imgB.length}B JPEG 3000x4000)`);

  const box = await page.locator('#cv').boundingBox();
  // v10: the decorating screen draws the scene fitted above the bigger panel -> map logical coords via the app's view
  let V = { s: box.width / 540, ox: 0, oy: 0 };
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
  // v10: snow always falls in photo mode now (no 雪 switch), so a pixel is the per-channel median of 3 samples 120ms apart
  const median3 = async (fn) => { const a = []; for (let i = 0; i < 3; i++) { a.push(await fn()); if (i < 2) await page.waitForTimeout(120); }
    const m = (k) => a.map(c => c[k]).sort((p, q) => p - q)[1]; return { r: m('r'), g: m('g'), b: m('b') }; };
  const px = (x, y) => median3(() => page.evaluate(([x, y]) => { // on-screen canvas pixel at logical (x, y), 5x5 average
    const cv = document.getElementById('cv'), v = window.__app.view(), dpr = cv.width / cv.getBoundingClientRect().width;
    const d = cv.getContext('2d').getImageData(Math.round((v.ox + x * v.s) * dpr) - 2, Math.round((v.oy + y * v.s) * dpr) - 2, 5, 5).data;
    let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: g / n | 0, b: b / n | 0 };
  }, [x, y]));
  // v10: falling snow over the top of the view = pixels that change between two frames (no wires / charms up there)
  const snowMotion = () => page.evaluate(() => new Promise(res => {
    const cv = document.getElementById('cv'), v = window.__app.view(), dpr = cv.width / cv.getBoundingClientRect().width, c = cv.getContext('2d');
    const x0 = Math.round(v.ox * dpr), y0 = Math.round((v.oy + 70 * v.s) * dpr), w = Math.round(540 * v.s * dpr), h = Math.round(130 * v.s * dpr);
    const a = c.getImageData(x0, y0, w, h).data;
    setTimeout(() => { const b = c.getImageData(x0, y0, w, h).data; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; res(n); }, 350);
  }));
  const exportPx = (pts) => page.evaluate((pts) => new Promise(res => { // decode the export PNG and sample pixels (export px coords)
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      res({ w: img.width, h: img.height, px: pts.map(([x, y]) => { const d = g.getImageData(x, y, 1, 1).data; return { r: d[0], g: d[1], b: d[2] }; }) }); };
    img.src = window.__app.exportDataURL();
  }), pts);
  // v5: reference snowscape pixel (same 5x5 average as px) drawn by the app's own drawBackground at screen scale
  const bgRef = (x, y, scale) => page.evaluate(([x, y, scale]) => {
    const cv = document.getElementById('cv'), k = scale || window.__app.view().s * cv.width / cv.getBoundingClientRect().width, c = document.createElement('canvas'); c.width = Math.round(540 * k); c.height = Math.round(960 * k);
    const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); TreeCore.drawBackground(g, 'snow');
    const d = g.getImageData(Math.round(x * k) - 2, Math.round(y * k) - 2, 5, 5).data;
    let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: gg / n | 0, b: b / n | 0 };
  }, [x, y, scale || 0]);
  const toastText = () => page.textContent('#toast');
  // v8 helpers: target screen
  const targetsOpen = () => page.evaluate(() => window.__app.targetsOpen());
  const go = async () => { await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(80); V = await page.evaluate(() => window.__app.view()); };
  const openTargets = async () => { await page.click('#btnBack'); await page.waitForFunction(() => window.__app.targetsOpen()); };
  const chooseTarget = async (t) => { await openTargets(); await page.click(`.tgBtn[data-target="${t}"]`); await go(); };
  const PHOTO_BTN = '.tgBtn[data-target="photo"]';
  const pvMsg = () => page.textContent('#tgPvMsg');
  const goDisabled = () => page.isDisabled('#tgGo');
  const stored = () => page.evaluate(() => ({ keys: Object.keys(localStorage), raw: localStorage.getItem(TreeCore.STORAGE_KEY) || '' }));

  console.log('== F1. title → 「はじめる」 → 「写真」 → photo mode ==');
  check('title is up on load', await page.evaluate(() => window.__app.titleOpen()));
  await tapStart();
  check('v8: title → target screen; tree mode by default; 「‹ もどる」 (v12, no top bar) and no 写真 button outside photo mode',
    (await targetsOpen()) && (await st()).scene === 'tree' && (await page.textContent('#btnBack')) === '‹ もどる' && (await page.$('#btnTarget')) === null && (await page.$('#btnPhoto')) === null);
  const fc = await choose(PHOTO_BTN, fileA);
  check('v8: 「画像アップロード」 opens a file chooser for image/* (single file)', !fc.isMultiple() && (await page.getAttribute('#photoInput', 'accept')) === 'image/*');
  await page.waitForFunction(() => window.__app.photoInfo(), null, { timeout: 5000 });
  const loadToast = await toastText();
  check('v8: photo previewed on the target screen; 決定 enabled; target switches only on 決定', !(await goDisabled()) && (await st()).scene === 'tree' && (await pvMsg()) === '');
  await go();
  await page.waitForFunction(() => window.__app.state().scene === 'photo', null, { timeout: 5000 });
  let pi = await info();
  check('photo A loaded → photo mode, kept at 1200x900 (already under 2048)', pi && pi.w === 1200 && pi.h === 900, JSON.stringify(pi));
  const ui1 = await page.evaluate(() => ({ bg: !!document.getElementById('btnBg'),
    tab: getComputedStyle(document.getElementById('tabPhoto')).display, pick: getComputedStyle(document.getElementById('photoPick')).display,
    photoBtn: !!document.getElementById('btnPhoto'), text: document.getElementById('stage').innerText }));
  // v6: photo background starts at 雪景色. v10: no 雪 switch, no 「写真を変える」. v12: no 背景 button (chosen on the target screen)
  check('v6/v10/v12: photo mode UI: background 雪景色, 「写真を動かす」 tab shown, no 背景 / 「写真を変える」 on the decorating screen',
    !ui1.bg && ui1.tab !== 'none' && !ui1.photoBtn && !ui1.text.includes('写真を変える') && (await st()).photoBg === 'snow', JSON.stringify({ ...ui1, text: undefined }));
  check('v5: opaque photo A: no transparency detected, normal message', pi.alpha === false && loadToast === '写真を読み込みました', String(pi.alpha) + ' ' + loadToast);
  { const n = await snowMotion(); check('v10: snow falls over the photo without any switch (moving pixels at the top of the view)', n > 100, n + ' px moved in 350ms'); }
  // v5: contain x 0.92: 1200x900 -> 496.8x372.6 at (21.6, 293.7). Bands land at the computed spots (photo not cropped).
  const cC = await px(270, 480), cL = await px(170, 480), cR = await px(370, 480), cT = await px(270, 343), cE = await px(40, 480);
  check('v5: photo drawn contain x 0.92 (centre orange, blue / magenta bands, yellow square, photo edge teal at x=40)',
    dist(cC, hex(COL.orange)) < 40 && dist(cL, hex(COL.blue)) < 40 && dist(cR, hex(COL.magenta)) < 40 && dist(cT, hex(COL.yellow)) < 40 && dist(cE, hex(COL.bg)) < 40,
    [cC, cL, cR, cT, cE].map(c => `${c.r},${c.g},${c.b}`).join(' / '));
  {
    const pts = [[270, 150], [270, 250], [270, 720], [270, 900], [10, 480], [530, 480]];
    const got = [], ref = [];
    for (const [x, y] of pts) { got.push(await px(x, y)); ref.push(await bgRef(x, y)); }
    const worst = Math.max(...got.map((c, i) => dist(c, ref[i])));
    check('v5 NEW: snowscape visible all around the shrunk photo (above / below / left / right match the 雪景色 scene)', worst < 10,
      'worst diff ' + worst.toFixed(1) + ' | ' + got.map(c => `${c.r},${c.g},${c.b}`).join(' / '));
  }
  await shot('photo-01-loaded.png');

  console.log('== F2. charms anywhere on the photo ==');
  const spots = [[60, 160], [480, 170], [270, 300], [30, 560], [510, 560], [270, 600]];
  const offTree = await page.evaluate((s) => s.filter(([x, y]) => !TreeCore.isOnTree(x, y)).length, spots);
  const plan = [['star', 'gold', 'L'], ['ball', 'red', 'L'], ['ribbon', 'red', 'L'], ['bell', 'gold', 'M'], ['ball', 'blue', 'L'], ['present', 'pink', 'M']];
  for (let i = 0; i < spots.length; i++) {
    await page.click(`.tile[data-type="${plan[i][0]}"]`);
    // v11: no colour circles (fixed colour per charm type)
    // v10: no size selection (plan[i][2] ignored; standard size)
    await tap(spots[i][0], spots[i][1]);
  }
  let s = await st();
  check(`all ${spots.length} charms placed, ${offTree} of them where tree mode would refuse (off the tree)`, s.charms.length === spots.length && offTree >= 3, `charms=${s.charms.length}`);

  console.log('== F3. wires: draw, light ON / OFF ==');
  await page.click('.tab[data-mode="wire"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  await page.click('.lsw[data-color="colorful"]');
  await drag([[40, 380], [140, 420], [270, 440], [400, 420], [500, 380]]);
  await page.click('.lsw[data-color="warm"]');
  await drag([[60, 250], [180, 230], [270, 225], [360, 230], [480, 250]]);
  s = await st();
  check('2 wires drawn on the photo', s.wires.length === 2, s.wires.map(w => w.color + ':' + w.p.length / 2 + 'pts').join(' '));
  check('lit is ON', s.lit === true);
  const bulb = await page.evaluate(() => TreeCore.placeBulbs(window.__app.state().wires[1].points)[3]);
  await page.waitForTimeout(200);
  const onPx = await px(bulb.x, bulb.y);
  await shot('photo-02-decorated-lit-on.png');
  await page.click('#btnLit');
  await page.waitForTimeout(200);
  const offPx = await px(bulb.x, bulb.y);
  check('点灯 OFF', (await st()).lit === false);
  await shot('photo-03-decorated-lit-off.png');
  const lum = (c) => c.r + c.g + c.b;
  check('a bulb on the photo is bright when ON and dark when OFF', lum(onPx) > 600 && lum(onPx) - lum(offPx) > 200, `ON ${onPx.r},${onPx.g},${onPx.b} / OFF ${offPx.r},${offPx.g},${offPx.b}`);
  await page.click('#btnLit');
  // v10: blink modes removed (the 「blink mode still cycles in photo mode」 check is gone)

  console.log('== F4. 「写真を動かす」: drag + zoom, saved ==');
  await page.click('.tab[data-mode="photo"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  const before = (await st()).photo;
  await drag([[270, 480], [230, 450]]);
  let a = (await st()).photo;
  check('dragging moves the photo (decorations stay put)', Math.abs(a.x - (before.x - 40)) < 3 && Math.abs(a.y - (before.y - 30)) < 3 && (await st()).charms.length === 6, JSON.stringify(a));
  await page.click('#btnZoomIn');
  a = (await st()).photo;
  check('＋ zooms in (×1.15)', Math.abs(a.z - 1.15) < 0.01, 'z=' + a.z);
  await page.$eval('#zoomRange', (el) => { el.value = '80'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  a = (await st()).photo;
  check('slider sets zoom (0.8 → zoomed out, margins)', Math.abs(a.z - 0.8) < 0.001, 'z=' + a.z);
  await page.waitForTimeout(150);
  // v12: the scene now starts near the top of the screen, so logical y=40 (above the photo view box) is off-screen;
  // sample the bottom margin instead (photo bottom edge at y~834 for z=0.8, y=-30; view box ends at 900)
  const margin = await px(270, 870);
  const marginRef = await bgRef(270, 870);
  check('v5: margins around a zoomed-out photo show the snowscape (v4: dark solid colour)', dist(margin, marginRef) < 10, `${margin.r},${margin.g},${margin.b} vs ${marginRef.r},${marginRef.g},${marginRef.b}`);
  await shot('photo-04-moved-zoomed-out.png');
  await page.waitForTimeout(400);
  let sv = JSON.parse((await stored()).raw);
  check('photo position / zoom are saved', sv.photo && Math.abs(sv.photo.z - 0.8) < 0.001 && Math.abs(sv.photo.x + 40) < 3, JSON.stringify(sv.photo));
  await page.click('#btnPhotoReset');
  a = (await st()).photo;
  check('元の位置 resets to fit (contain x 0.92) / centre', a.z === 1 && a.x === 0 && a.y === 0);
  await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab

  console.log('== F5. export (v5): the screen as seen, 1080x1920 ==');
  let want = (await page.evaluate(() => TreeCore.exportAnimates(window.__app.state())) ? 'GIF' : 'PNG'); // v14
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]); // v10: 画像にする (no share in headless -> download)
  const dlPath = path.join(OUT, 'photo-export-1080x1920-a.' + want.toLowerCase());
  await dl.saveAs(dlPath);
  let sz = pngSize(fs.readFileSync(dlPath));
  check(`v5: 画像にする → ${want} 1080x1920 (v4: photo ratio 1920x1440; v14: snow falls in photo mode → GIF)`, want === 'GIF' && sz.sig === want && sz.w === 1080 && sz.h === 1920, `${sz.w}x${sz.h}`);
  await page.waitForSelector('#previewModal.show');
  const pinfo = await page.textContent('#previewInfo');
  check('preview shows the size', pinfo.includes('1080×1920'), pinfo);
  await page.click('#pvClose');
  // v5 mapping: export px = view px x 2. Photo A (z=1) occupies view (21.6..518.4, 293.7..666.3).
  const ch0 = (await st()).charms[2]; // ribbon at view (270, 300), over the photo's teal top strip
  const ex = await exportPx([[80, 960], [Math.round(ch0.x * 2), Math.round(ch0.y * 2)], [540, 100], [540, 1700]]);
  const exRef = [await bgRef(270, 50, 2), await bgRef(270, 850, 2)];
  check('v5: export contains the whole fitted photo (photo edge at view x=40 is teal)', dist(ex.px[0], hex(COL.bg)) < 30, JSON.stringify(ex.px[0]));
  check('export has the charm at the mapped position', dist(ex.px[1], hex(COL.bg)) > 60 && dist(ex.px[1], hex(COL.orange)) > 60, JSON.stringify(ex.px[1]));
  check('v5 NEW: export shows the snowscape above and below the photo', dist(ex.px[2], exRef[0]) < 12 && dist(ex.px[3], exRef[1]) < 12, JSON.stringify(ex.px.slice(2)));
  const wmDiff = () => page.evaluate(() => new Promise(res => { // pixels in the bottom-right watermark box that differ from the plain snowscape
    const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const r = document.createElement('canvas'); r.width = 1080; r.height = 1920; const rg = r.getContext('2d'); rg.setTransform(2, 0, 0, 2, 0, 0); TreeCore.drawBackground(rg, 'snow');
      const a = g.getImageData(560, 1856, 500, 48).data, b = rg.getImageData(560, 1856, 500, 48).data; let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++; res(n); };
    img.src = window.__app.exportDataURL(); }));
  const wmN = await wmDiff();
  check('v5: watermark drawn bottom-right (text pixels differ from the snowscape there)', wmN > 300, wmN + ' px');

  console.log('== F6. nothing image-like is saved ==');
  let so = await stored();
  check('localStorage: still one key; small; no image data', so.keys.length === 1 && so.keys[0] === 'my-xmas-tree.v1' && so.raw.length < 20000 && !/data:|base64|blob:|image\//i.test(so.raw), `${so.raw.length} chars`);
  sv = JSON.parse(so.raw);
  check('saved: scene=photo, photo decorations, fingerprint', sv.scene === 'photo' && sv.charms.length === 6 && sv.wires.length === 2 && /^1200x900:[0-9a-f]+$/.test(sv.photoSig), sv.photoSig);

  console.log('== F7. tree ⇄ photo keep separate decorations (v8: switched on the target screen) ==');
  await chooseTarget('classic');
  s = await st();
  check('v8: 対象 → ツリー（クラシック） → tree mode, tree decorations (none yet), tree background kept', s.scene === 'tree' && s.charms.length === 0 && s.wires.length === 0 && s.bg === 'night');
  check('「写真を動かす」 tab hidden in tree mode', (await page.evaluate(() => getComputedStyle(document.getElementById('tabPhoto')).display)) === 'none');
  await page.click('.tile[data-type="ball"]');
  await tap(270, 400);
  await tap(40, 200); // sky: refused in tree mode
  check('tree mode still uses the tree-shape check (1 placed on tree, sky refused)', (await st()).charms.length === 1);
  await chooseTarget('snowy');
  check('v8: tree kind chosen on the target screen (was: ツリー button cycles); snowy has its own (empty) set', (await st()).tree === 'snowy' && (await st()).charms.length === 0);
  await openTargets();
  { const [fc2] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click(PHOTO_BTN)]); void fc2; } // chooser opened, then cancelled
  check('v8: 画像アップロード with the chooser cancelled: session photo kept in the preview, 決定 enabled', !(await goDisabled()) && (await pvMsg()) === '');
  await go();
  s = await st();
  check('v8: 決定 (photo already loaded) → back to the photo with its 6 charms / 2 wires', s.scene === 'photo' && s.charms.length === 6 && s.wires.length === 2 && (await info()) !== null);

  console.log('== F8. replace photo (v10: via 対象 → 画像アップロード): confirm, then reset photo decorations ==');
  await openTargets(); await choose(PHOTO_BTN, fileB);
  await page.waitForSelector('#confirmModal.show', { timeout: 8000 });
  const ct = await page.evaluate(() => [document.getElementById('confirmTitle').textContent, document.getElementById('confirmText').textContent, document.getElementById('confirmYes').textContent]);
  check('different photo → confirm dialog (count of decorations to be reset)', ct[0] === '写真を差し替えますか？' && ct[1].includes('6個') && ct[1].includes('2本') && ct[2] === '差し替える', ct.join(' | '));
  await shot('photo-05-replace-confirm.png');
  await page.click('#confirmNo');
  pi = await info(); s = await st();
  check('やめる → old photo and its decorations kept', pi.w === 1200 && s.charms.length === 6 && s.wires.length === 2);
  await choose(PHOTO_BTN, fileB);
  await page.waitForSelector('#confirmModal.show', { timeout: 8000 });
  await page.click('#confirmYes');
  await page.waitForFunction(() => window.__app.photoInfo().srcW === 3000);
  await go();
  pi = await info(); s = await st();
  check('差し替える → 3000x4000 JPEG held at 1536x2048 (long side 2048, ratio kept)', pi.w === 1536 && pi.h === 2048 && pi.srcH === 4000, JSON.stringify(pi));
  check('photo decorations + adjustment reset', s.charms.length === 0 && s.wires.length === 0 && s.photo.z === 1 && s.photo.x === 0);
  check('v8: tree decorations untouched (1 charm on ツリー（クラシック）; last tree kind snowy)', s.decos.classic.charms.length === 1 && s.tree === 'snowy');
  // v10: 「confirm button label restored for other dialogs」 removed — 全消し is gone, photo replacement is the only dialog
  await page.click('.tile[data-type="star"]'); await tap(270, 200);
  await page.click('.tile[data-type="bell"]'); await tap(120, 500);
  want = (await page.evaluate(() => TreeCore.exportAnimates(window.__app.state())) ? 'GIF' : 'PNG');
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]);
  const dl2Path = path.join(OUT, 'photo-export-1080x1920-b.' + want.toLowerCase()); await dl2.saveAs(dl2Path);
  sz = pngSize(fs.readFileSync(dl2Path));
  check(`v5: portrait photo export → 1080x1920 ${want} too (v4: 1440x1920)`, sz.sig === want && sz.w === 1080 && sz.h === 1920, `${sz.w}x${sz.h}`);
  await page.waitForSelector('#previewModal.show'); await page.click('#pvClose');
  // share flow unchanged (stubbed Web Share Level 2)
  await page.evaluate(() => { window.__shared = null; navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = (d) => { window.__shared = { n: d.files.length, type: d.files[0].type, size: d.files[0].size }; return Promise.resolve(); }; });
  await page.click('#btnExport');
  await page.waitForFunction(() => window.__shared, null, { timeout: 30000 }).catch(() => {});
  const shared = await page.evaluate(() => window.__shared);
  check(`画像にする passes the photo ${want} to navigator.share (stubbed)`, shared && shared.n === 1 && shared.type === 'image/' + want.toLowerCase() && shared.size > 10000, JSON.stringify(shared));

  console.log('== F9. undecodable file (HEIC-like) ==');
  await openTargets(); await choose(PHOTO_BTN, fileBad); // v10: via the target screen
  await page.waitForSelector('#notice.show', { timeout: 8000 });
  const nt = await page.textContent('#notice');
  check('short notice shown', nt === 'この画像は読み込めませんでした。スクリーンショットやJPEGで試してください', nt);
  await shot('photo-06-load-failed.png');
  pi = await info(); s = await st();
  check('current photo + decorations unchanged', pi.w === 1536 && s.charms.length === 2 && s.scene === 'photo');
  await page.click('#notice');
  await go(); // the loaded photo is still there -> 決定 enabled
  await page.click('.tile[data-type="candy"]'); await tap(420, 300);
  check('app keeps working after the failure (charm placed)', (await st()).charms.length === 3);

  console.log('== F10. reload: photo is not kept → 「写真をえらんでね」; same photo restores decorations ==');
  await page.waitForTimeout(400);
  await page.reload(); await page.waitForTimeout(400);
  check('title shown again after reload', await page.evaluate(() => window.__app.titleOpen()));
  await tapStart();
  s = await st();
  check('v8: remembers the 画像アップロード target (pre-selected), but no photo → preview placeholder 「写真をえらんでね」, 決定 disabled',
    s.scene === 'photo' && (await info()) === null && (await page.evaluate(() => window.__app.targetSel())) === 'photo' && (await pvMsg()) === '写真をえらんでね' && (await goDisabled()));
  check('photo decorations are still in the save (3 charms)', s.charms.length === 3);
  await shot('photo-07-reload-placeholder.png');
  await tap(100, 550);
  check('no decorating without the photo (tap places nothing)', (await st()).charms.length === 3);
  await choose(PHOTO_BTN, fileBad);
  await page.waitForSelector('#notice.show', { timeout: 8000 });
  check('v8: failure with no photo: notice (above the target screen), placeholder stays, 決定 still disabled, no crash',
    (await info()) === null && (await pvMsg()) === '写真をえらんでね' && (await goDisabled()) && (await page.evaluate(() => document.elementFromPoint(...(() => { const r = document.getElementById('notice').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()).id === 'notice')));
  await page.click('#notice');
  await choose(PHOTO_BTN, fileB);
  await page.waitForFunction(() => window.__app.photoInfo() !== null);
  check('re-picking the same photo: no confirm, preview shows it, 決定 enabled', !(await page.isVisible('#confirmModal')) && (await pvMsg()) === '' && !(await goDisabled()));
  await go();
  s = await st();
  check('…決定 → its 3 charms come back (photo mode, no placeholder)', s.charms.length === 3 && s.scene === 'photo' && !(await page.isVisible('#photoPick')));
  await page.reload(); await page.waitForTimeout(400); await tapStart();
  await choose(PHOTO_BTN, fileA);
  await page.waitForSelector('#confirmModal.show', { timeout: 8000 });
  check('after reload, picking a DIFFERENT photo asks before resetting (dialog above the target screen)', (await page.textContent('#confirmTitle')) === '写真を差し替えますか？' &&
    (await page.evaluate(() => { const r = document.getElementById('confirmNo').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).id === 'confirmNo'; })));
  await page.click('#confirmNo');
  check('…やめる keeps the saved decorations and the placeholder', (await st()).charms.length === 3 && (await info()) === null && (await pvMsg()) === '写真をえらんでね');
  await page.click('.tgBtn[data-target="classic"]'); await go();
  s = await st();
  check('v8: ツリー（クラシック） from the target screen → tree mode with the tree decorations', s.scene === 'tree' && s.charms.length === 1);

  console.log('== F12 (v5). transparent PNG over the snowscape; export composite ==');
  // Test photo T: 1000x1000 PNG, fully transparent except a red disc (centre), a green bar (bottom) and a
  // half-transparent blue square (top-left). Generated in the page, no files.
  const imgT = toBuf(await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1000; c.height = 1000; const g = c.getContext('2d');
    g.fillStyle = '#e02020'; g.beginPath(); g.arc(500, 500, 220, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#20a040'; g.fillRect(100, 820, 800, 120);
    g.fillStyle = 'rgba(0,0,255,0.5)'; g.fillRect(80, 80, 200, 200);
    return c.toDataURL('image/png');
  }));
  const fileT = { name: 'test-transparent.png', mimeType: 'image/png', buffer: imgT };
  await openTargets(); await choose(PHOTO_BTN, fileT); // v8: tree mode → 対象 → 画像アップロード (no session photo) → chooser
  await page.waitForSelector('#confirmModal.show', { timeout: 8000 });
  await page.click('#confirmYes');
  await page.waitForFunction(() => window.__app.photoInfo() && window.__app.photoInfo().w === 1000, null, { timeout: 5000 });
  pi = await info();
  const tToast = await toastText();
  await go();
  check('v5 NEW: transparent PNG loaded → transparency detected, message 「透過画像を雪景色に重ねました」', pi.alpha === true && tToast === '透過画像を雪景色に重ねました' && (await st()).scene === 'photo', JSON.stringify(pi) + ' ' + tToast);
  await page.waitForTimeout(150);
  // T fitted: 1000x1000 -> 496.8 square at (21.6, 231.6); k = 0.4968. photo(500,500) = view (270,480).
  const T = (x, y) => [21.6 + x * 0.4968, 231.6 + y * 0.4968];
  const tPts = { clear1: T(500, 150), clear2: T(150, 600), clear3: T(850, 400), disc: T(500, 500), bar: T(500, 880), half: T(180, 180) };
  const tGot = {}, tRef = {};
  for (const k of Object.keys(tPts)) { tGot[k] = await px(...tPts[k]); tRef[k] = await bgRef(...tPts[k]); }
  const clearDiff = Math.max(dist(tGot.clear1, tRef.clear1), dist(tGot.clear2, tRef.clear2), dist(tGot.clear3, tRef.clear3));
  check('v5 NEW: the transparent parts of the PNG show the snowscape (not a dark fill)', clearDiff < 10, 'worst diff ' + clearDiff.toFixed(1) + ' ' + JSON.stringify([tGot.clear1, tRef.clear1]));
  check('v5 NEW: opaque parts of the PNG are drawn as-is (red disc, green bar)', dist(tGot.disc, hex('#e02020')) < 30 && dist(tGot.bar, hex('#20a040')) < 30, JSON.stringify([tGot.disc, tGot.bar]));
  const hr = tRef.half, expHalf = { r: hr.r * 0.5, g: hr.g * 0.5, b: hr.b * 0.5 + 127.5 };
  check('v5 NEW: half-transparent square is blended with the snowscape (alpha 0.5)', dist(tGot.half, expHalf) < 14, JSON.stringify([tGot.half, expHalf]));
  const tSpots = [[270, 250, 'star', 'gold', 'L'], [150, 420, 'ball', 'red', 'L'], [390, 420, 'ball', 'blue', 'L'], [270, 560, 'bell', 'gold', 'M'], [110, 640, 'present', 'pink', 'M'], [430, 640, 'candy', 'red', 'M']];
  await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  for (const [x, y, ty, co, si] of tSpots) {
    await page.click(`.tile[data-type="${ty}"]`);
    // v11: no colour circles (fixed colour per charm type)
    void si; // v10: standard size
    await tap(x, y);
  }
  await page.click('.tab[data-mode="wire"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  await page.click('.lsw[data-color="colorful"]');
  await drag([[50, 330], [150, 370], [270, 385], [390, 370], [490, 330]]);
  await page.click('.lsw[data-color="warm"]');
  await drag([[60, 640], [170, 610], [270, 600], [370, 610], [480, 640]]);
  await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  s = await st();
  check('v5: transparent photo decorated (6 charms, 2 wires) and lit', s.charms.length === 6 && s.wires.length === 2 && s.lit === true, `${s.charms.length}/${s.wires.length}/${s.lit}`);
  want = (await page.evaluate(() => TreeCore.exportAnimates(window.__app.state())) ? 'GIF' : 'PNG');
  const [dl3] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]);
  const dl3Path = path.join(OUT, 'photo-v5-export-transparent-1080x1920.' + want.toLowerCase()); await dl3.saveAs(dl3Path);
  sz = pngSize(fs.readFileSync(dl3Path));
  await page.waitForSelector('#previewModal.show'); await page.click('#pvClose');
  const E = (p) => [Math.round(p[0] * 2), Math.round(p[1] * 2)];
  const c0 = s.charms[0];
  const ex3 = await exportPx([E(tPts.clear1), E(tPts.clear3), E(tPts.disc), E(tPts.bar), [Math.round(c0.x * 2), Math.round(c0.y * 2)], [540, 60]]);
  const r3 = [await bgRef(tPts.clear1[0], tPts.clear1[1], 2), await bgRef(tPts.clear3[0], tPts.clear3[1], 2), await bgRef(c0.x, c0.y, 2), await bgRef(270, 30, 2)];
  check(`v5 NEW: export ${want} 1080x1920 = snowscape (through transparency + margins) + photo + decorations`,
    sz.sig === want && sz.w === 1080 && sz.h === 1920 && dist(ex3.px[0], r3[0]) < 12 && dist(ex3.px[1], r3[1]) < 12 && dist(ex3.px[5], r3[3]) < 12 &&
    dist(ex3.px[2], hex('#e02020')) < 30 && dist(ex3.px[3], hex('#20a040')) < 30 && dist(ex3.px[4], r3[2]) > 60,
    `${sz.w}x${sz.h} ` + JSON.stringify(ex3.px));
  const wmT = await wmDiff();
  check('v5: watermark bottom-right on the transparent-photo export', wmT > 300, wmT + ' px');
  { const n = await snowMotion(); check('v5/v10: snow falls over the transparent photo too (no switch)', n > 100, n + ' px moved'); }
  await page.waitForTimeout(600);
  await shot('photo-v5-01-transparent-decorated-lit.png');
  await openTargets(); await choose(PHOTO_BTN, fileA);
  await page.waitForSelector('#confirmModal.show', { timeout: 8000 });
  await page.click('#confirmYes');
  await page.waitForFunction(() => window.__app.photoInfo().w === 1200);
  await go();
  await page.waitForTimeout(300);
  await shot('photo-v5-02-opaque-fit.png');
  check('v5: opaque photo A back, alpha false', (await info()).alpha === false);

  console.log('== F11. hygiene ==');
  check('no network requests at all (photo stays on the device)', requests.length === 0, requests.join(' | '));
  check('no page / console errors', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
