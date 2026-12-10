// v9 (SPEC_v9_INDOOR_SNOW.md): no snow falls on the 暖かい室内 background.
// v10 (SPEC_v10_UX.md): the 雪 ON/OFF button is gone — snow simply follows the background (outdoor = snow, room = none).
// Playwright, headless Chromium. Run: node tests/indoor-snow.pw.js
//  - outdoors (夜空 / 雪景色 / 夕暮れ): snow falls (moving pixels) without any switch; no 雪 button exists
//  - 暖かい室内: no flakes on the decorating screen (no moving pixels)
//  - every non-image target (shared background) behaves the same; the target-screen preview of a room target has no snow
//  - the exported PNG of the room has no snow (compared pixel by pixel with a no-flakes render); outdoors it does
//  - photo mode: always snowing (all photo backgrounds are outdoor); an old saved 雪 OFF is ignored; no errors / requests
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
const NON_IMAGE = ['classic', 'snowy', 'white', 'snowman', 'reindeer', 'bonsai'];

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

  const box = await page.locator('#cv').boundingBox();
  let V = { s: box.width / 540, ox: 0, oy: 0 }; // v10: logical -> screen via the app's fitted view
  const P = (x, y) => ({ x: box.x + V.ox + x * V.s, y: box.y + V.oy + y * V.s });
  const tap = async (x, y) => { const p = P(x, y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(70); };
  const st = () => page.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
  const shot = async (name) => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, name) }); console.log('  [shot] screenshots/' + name); };
  const tapStart = async () => { const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForFunction(() => !window.__app.titleOpen()); await page.waitForTimeout(80); };
  const go = async () => { await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(80); V = await page.evaluate(() => window.__app.view()); };
  const openTargets = async () => { await page.click('#btnBack'); await page.waitForFunction(() => window.__app.targetsOpen()); await page.waitForTimeout(60); };
  const selectBtn = async (id) => { await page.click(`.tgBtn[data-target="${id}"]`); await page.waitForTimeout(120); };
  const chooseTarget = async (id) => { await openTargets(); await selectBtn(id); await go(); };
  // v12: the background is chosen on the target screen (「‹ もどる」 → background button → 決定)
  const setBg = async (bg) => { await openTargets(); await page.click(`.bgBtn[data-bg="${bg}"]`); await go(); };
  // Moving pixels between two frames 350 ms apart (falling flakes are the only animation with 常灯).
  const motion = (sel) => page.evaluate(async (sel) => {
    const cv = document.getElementById(sel), g = cv.getContext('2d');
    const a = g.getImageData(0, 0, cv.width, cv.height).data;
    await new Promise(r => setTimeout(r, 350));
    const b = g.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++;
    return n;
  }, sel);
  // Downloaded PNG vs an in-page render of the same state WITHOUT flakes (v10: there is no snow-OFF state any more).
  const exportDiff = (b64) => page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const a = document.createElement('canvas'); a.width = img.width; a.height = img.height; const ga = a.getContext('2d'); ga.drawImage(img, 0, 0);
    const s = window.__app.state(), ref = document.createElement('canvas'); ref.width = TreeCore.EXPORT_W; ref.height = TreeCore.EXPORT_H;
    const rg = ref.getContext('2d'); rg.setTransform(TreeCore.EXPORT_W / TreeCore.W, 0, 0, TreeCore.EXPORT_H / TreeCore.H, 0, 0);
    TreeCore.drawScene(rg, s, { t: 0, exportFrame: true, watermark: true, flakes: [] });
    const da = ga.getImageData(0, 0, a.width, a.height).data, db = ref.getContext('2d').getImageData(0, 0, a.width, a.height).data;
    let n = 0; for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 30) n++;
    return n;
  }, b64);
  const save = async (name) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]); // v10: 画像にする
    const p = path.join(OUT, name); await dl.saveAs(p);
    await page.waitForTimeout(200);
    await page.click('#pvClose'); await page.waitForTimeout(100);
    return fs.readFileSync(p);
  };

  console.log('== S1. start, decorate the classic tree, outdoors ==');
  await tapStart(); await go();
  for (const [x, y] of [[270, 360], [220, 470], [320, 520], [250, 600]]) await tap(x, y);
  let s = await st();
  check('start: classic tree on 夜空, 4 charms placed, no snow field in the state (v10)', s.tree === 'classic' && s.bg === 'night' && !('snow' in s) && s.charms.length === 4);
  check('v10: there is no 雪 button (snow follows the background)', (await page.locator('#btnSnow').count()) === 0 && !(await page.evaluate(() => /雪 ON|雪 OFF/.test(document.body.innerText))));
  const mNight = await motion('cv');
  check('夜空: snow is falling (moving pixels)', mNight > 200, `${mNight} px moved`);

  console.log('== S2. 暖かい室内 → no snow ==');
  await setBg('room');
  s = await st();
  check('背景 → 暖かい室内 (chosen on the target screen)', s.bg === 'room' && (await page.$('#btnBg')) === null);
  await page.waitForTimeout(200);
  const mRoom = await motion('cv');
  check('室内: no snow drawn (no moving pixels)', mRoom === 0, `${mRoom} px moved`);
  await page.waitForTimeout(1900); // let the toast fade
  await shot('indoor-v9-01-room-snow-on-no-snow.png');

  console.log('== S3. export of 室内 has no snow ==');
  const roomPng = await save('indoor-v9-export-room-1080x1920.png');
  const rsz = pngSize(roomPng);
  check('室内 export: PNG 1080x1920', rsz.sig === 'PNG' && rsz.w === 1080 && rsz.h === 1920, `${rsz.w}x${rsz.h}`);
  const dRoom = await exportDiff(roomPng.toString('base64'));
  check('室内 export = the same scene rendered without flakes (no snow in the image)', dRoom === 0, `${dRoom} px differ`);

  console.log('== S4. back outdoors → snow again ==');
  await setBg('snow');
  s = await st();
  const mSnow = await motion('cv');
  check('背景 → 雪景色: snow falls again', s.bg === 'snow' && mSnow > 200, `${mSnow} px moved`);
  const outPng = await save('indoor-v9-export-snowscape-check.png');
  const dOut = await exportDiff(outPng.toString('base64'));
  check('outdoor export contains snow (differs from the no-flakes render)', dOut > 200, `${dOut} px differ`);
  fs.unlinkSync(path.join(OUT, 'indoor-v9-export-snowscape-check.png'));
  await setBg('dusk');
  check('背景 → 夕暮れ: snow falls', (await motion('cv')) > 200);

  console.log('== S5. every non-image target, and the target-screen preview ==');
  await setBg('room');
  for (const id of NON_IMAGE) {
    await chooseTarget(id);
    await page.waitForTimeout(150);
    const m = await motion('cv');
    check(`${id} on 室内: no snow on the decorating screen`, (await st()).bg === 'room' && m === 0, `${m} px moved`);
  }
  await openTargets();
  for (const id of NON_IMAGE) {
    await selectBtn(id);
    const m = await motion('tgPreview');
    check(`preview of ${id} (室内): no snow`, m === 0, `${m} px moved`);
  }
  await selectBtn('classic'); await go();
  await setBg('night');
  await openTargets();
  await selectBtn('snowman');
  const mPvOut = await motion('tgPreview');
  check('preview outdoors (夜空): snow falls in the preview', mPvOut > 50, `${mPvOut} px moved`);
  await selectBtn('classic'); await go();

  console.log('== S6. photo mode: always snowing; an old saved 雪 OFF is ignored ==');
  await setBg('room'); // tree background = room; photo mode has its own (outdoor) backgrounds
  await page.waitForTimeout(500);
  await page.evaluate(() => { const o = JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY)); o.snow = false; localStorage.setItem(TreeCore.STORAGE_KEY, JSON.stringify(o)); });
  await page.reload(); await page.waitForTimeout(400); await tapStart();
  await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#d86a2a'; g.fillRect(0, 0, 600, 800); window.__testPhoto = c.toDataURL('image/png'); });
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), selectBtn('photo')]);
  const dataUrl = await page.evaluate(() => window.__testPhoto);
  await fc.setFiles({ name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') });
  await page.waitForFunction(() => !document.getElementById('tgGo').disabled, null, { timeout: 5000 });
  await go(); await page.waitForTimeout(300);
  s = await st();
  const mPh = await motion('cv');
  check('photo mode (tree bg 室内, photo bg 雪景色, old save said 雪 OFF): snow falls', s.scene === 'photo' && mPh > 200, `${mPh} px moved`);

  console.log('== S7. hygiene ==');
  check('no network requests', requests.length === 0, requests.join(' | '));
  check('console errors: 0', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
