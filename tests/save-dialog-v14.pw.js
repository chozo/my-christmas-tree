// v14: computers with a save dialog (Chrome / Edge on Mac・Windows = window.showSaveFilePicker) choose where to save.
//  D1. GIF scene: the dialog opens at the tap (before the GIF is made, while the tap still counts), suggests a .gif name;
//      the GIF is written to the chosen file; preview 「〇〇に保存しました」; no download, no share sheet
//  D2. PNG scene (nothing moves): .png suggested, the PNG is written
//  D3. キャンセル: nothing is made (no GIF, no download, no share, no preview); the real headless dialog also cancels
//  D4. a second tap while the dialog is open does nothing
//  D5. the dialog cannot open (SecurityError) → as before (share sheet / download)
//  D6. writing fails → saved as a download instead, with a message
//  D7. after saving, the preview has no もう一度保存 button (only 閉じる)
// The dialog is stubbed: a fake file handle records what is written.
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require(require('./pw-resolve.js'));
const { decodeGif, imgSize } = require('./gif-decode.js');

const ROOT = path.join(__dirname, '..');
const URL = 'file://' + path.join(ROOT, 'index.html');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name + (extra ? '  (' + extra + ')' : '')); }
  else { fail++; console.log('  NG  ' + name + (extra ? '  (' + extra + ')' : '')); }
}
function wire(id, color, y, x0, x1) {
  const pts = []; for (let x = x0; x <= x1; x += 6) pts.push({ x, y: y + 10 * Math.sin((x - x0) / (x1 - x0) * Math.PI) });
  return { id, color, points: pts };
}
const WIRES = [wire(1, 'warm', 300, 170, 370), wire(2, 'blue', 520, 120, 420)];
const CHARMS = [{ id: 20, type: 'topstar', color: 'gold', size: 'M', x: 270, y: 92 }];
const saved = (bg, lit) => ({ v: 2, tree: 'classic', bg, lit, charms: CHARMS, wires: WIRES, nextId: 30 });

// stub: mode 'ok' | 'cancel' | 'security' | 'writefail' | 'real' (leave the browser's own dialog)
const STUB = (mode) => {
  window.__pick = { calls: [], writes: [], shares: 0, mode };
  navigator.canShare = (d) => !!(d && d.files && d.files.length);
  navigator.share = () => { window.__pick.shares++; return Promise.resolve(); };
  if (mode === 'real') return;
  window.showSaveFilePicker = (opts) => {
    const P = window.__pick;
    P.calls.push({ name: opts.suggestedName, accept: Object.keys(opts.types[0].accept)[0], ext: opts.types[0].accept[Object.keys(opts.types[0].accept)[0]][0],
      active: navigator.userActivation ? navigator.userActivation.isActive : null, busy: document.getElementById('btnExport').textContent });
    return new Promise((res, rej) => setTimeout(() => {
      if (P.mode === 'cancel') { const e = new Error('cancel'); e.name = 'AbortError'; rej(e); return; }
      if (P.mode === 'security') { const e = new Error('no'); e.name = 'SecurityError'; rej(e); return; }
      res({ name: 'my-tree-' + P.calls.length + opts.types[0].accept[Object.keys(opts.types[0].accept)[0]][0],
        createWritable: () => P.mode === 'writefail' ? Promise.reject(new Error('disk full')) : Promise.resolve({
          _c: [], write(b) { this._c.push(b); return Promise.resolve(); },
          close() { const b = new Blob(this._c); P.writes.push(b); return b.arrayBuffer().then(a => { let s = ''; const u = new Uint8Array(a); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); P.last = btoa(s); P.lastType = b.type; }); } }) });
    }, 300)); // the user takes a moment in the dialog
  };
};

async function openApp(browser, state, mode, errors) {
  const context = await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true });
  await context.addInitScript(STUB, mode);
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.__downloads = []; page.on('download', d => page.__downloads.push(d.suggestedFilename()));
  await page.goto(URL);
  await page.evaluate((o) => { localStorage.clear(); localStorage.setItem('my-xmas-tree.v1', JSON.stringify(o)); }, state);
  await page.reload(); await page.waitForTimeout(300);
  const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.waitForFunction(() => window.__app.targetsOpen());
  await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen());
  await page.waitForTimeout(300);
  return page;
}
const P = (page) => page.evaluate(() => ({ calls: window.__pick.calls, writes: window.__pick.writes.length, shares: window.__pick.shares, lastType: window.__pick.lastType,
  btn: document.getElementById('btnExport').textContent, preview: document.getElementById('previewModal').classList.contains('show'),
  info: document.getElementById('previewInfo').textContent, count: window.__app.exportCount() }));
const lastBytes = async (page) => Buffer.from(await page.evaluate(() => window.__pick.last), 'base64');

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  console.log('== D1. GIF scene (夜空 = snow, 点灯 ON) ==');
  let page = await openApp(browser, saved('night', true), 'ok', errors);
  await page.click('#btnExport');
  await page.waitForTimeout(100);
  let r = await P(page);
  check('the save dialog opens right at the tap, while the tap still counts (before the GIF is made)',
    r.calls.length === 1 && r.calls[0].active === true && r.calls[0].busy === '画像にする' && r.count === 0, JSON.stringify(r.calls[0]));
  check('…suggesting a .gif name (my-xmas-tree-YYYYMMDD-HHMM.gif, image/gif)', /^my-xmas-tree-\d{8}-\d{4}\.gif$/.test(r.calls[0].name) && r.calls[0].accept === 'image/gif' && r.calls[0].ext === '.gif', r.calls[0].name);
  await page.waitForFunction(() => document.getElementById('previewModal').classList.contains('show'), null, { timeout: 30000 });
  r = await P(page);
  let buf = await lastBytes(page), g = decodeGif(buf);
  check('after the dialog the GIF is made and written to the chosen file (1080x1920, GIF_FRAMES frames)', r.writes === 1 && g.w === 1080 && g.h === 1920 && g.frames.length === (await page.evaluate(() => TreeCore.GIF_FRAMES)),
    `${r.writes} write, ${(buf.length / 1e6).toFixed(2)} MB`);
  check('preview says where: 「my-tree-1.gif」に保存しました（1080×1920 アニメGIF）', r.info === '「my-tree-1.gif」に保存しました（1080×1920 アニメGIF）', r.info);
  check('no download and no share sheet on this path', page.__downloads.length === 0 && r.shares === 0, `${page.__downloads.length} downloads, ${r.shares} shares`);

  console.log('== D7. no もう一度保存 ==');
  const pvBtns = await page.$$eval('#previewModal button', bs => bs.filter(b => getComputedStyle(b).display !== 'none').map(b => b.innerText.trim()).join('|'));
  check('after saving, the preview shows only 「閉じる」 (もう一度保存 removed)', pvBtns === '閉じる' && !(await page.evaluate(() => document.body.innerText.includes('もう一度保存'))), pvBtns);
  await page.click('#pvClose');
  await page.context().close();

  console.log('== D2. PNG scene (暖かい室内, 点灯 OFF = nothing moves) ==');
  page = await openApp(browser, saved('room', false), 'ok', errors);
  await page.click('#btnExport');
  await page.waitForFunction(() => document.getElementById('previewModal').classList.contains('show'), null, { timeout: 30000 });
  r = await P(page);
  buf = await lastBytes(page);
  const sz = imgSize(buf);
  check('.png suggested (image/png) and the 1080x1920 PNG written', r.calls.length === 1 && r.calls[0].ext === '.png' && r.calls[0].accept === 'image/png' && sz.sig === 'PNG' && sz.w === 1080 && sz.h === 1920,
    `${r.calls[0].name} → ${sz.sig} ${sz.w}x${sz.h}`);
  check('preview: 「my-tree-1.png」に保存しました（1080×1920 PNG）', r.info === '「my-tree-1.png」に保存しました（1080×1920 PNG）' && page.__downloads.length === 0 && r.shares === 0, r.info);
  await page.context().close();

  console.log('== D3. キャンセル ==');
  page = await openApp(browser, saved('night', true), 'cancel', errors);
  await page.click('#btnExport'); await page.waitForTimeout(1500);
  r = await P(page);
  check('cancelled: nothing is made (not counted, button stays, no preview, no download, no share)',
    r.calls.length === 1 && r.count === 0 && r.btn === '画像にする' && !r.preview && page.__downloads.length === 0 && r.shares === 0, JSON.stringify({ count: r.count, btn: r.btn, preview: r.preview }));
  await page.click('#btnExport'); await page.waitForTimeout(500);
  check('…and the button works again right away (the dialog opens again)', (await P(page)).calls.length === 2);
  await page.context().close();
  page = await openApp(browser, saved('night', true), 'real', errors);
  check('(headless Chromium has the real save dialog)', await page.evaluate(() => typeof window.showSaveFilePicker === 'function'));
  await page.click('#btnExport'); await page.waitForTimeout(1500);
  r = await P(page);
  check('the real dialog (headless answers キャンセル) → nothing happens, no error', r.count === 0 && r.btn === '画像にする' && !r.preview && page.__downloads.length === 0 && r.shares === 0);
  await page.context().close();

  console.log('== D4. second tap while the dialog is open ==');
  page = await openApp(browser, saved('night', true), 'ok', errors);
  await page.click('#btnExport');
  await page.evaluate(() => document.getElementById('btnExport').click()); // within the 300 ms the dialog is open
  await page.waitForFunction(() => document.getElementById('previewModal').classList.contains('show'), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  r = await P(page);
  check('only one dialog, one GIF, one write', r.calls.length === 1 && r.writes === 1 && r.count === 1, `${r.calls.length} dialogs, ${r.writes} writes`);
  await page.context().close();

  console.log('== D5. the dialog cannot open ==');
  page = await openApp(browser, saved('night', true), 'security', errors);
  await page.evaluate(() => { delete navigator.share; delete navigator.canShare; }); // like headless: no Web Share → download
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), page.click('#btnExport')]);
  await page.waitForSelector('#previewModal.show', { timeout: 30000 }).catch(() => {});
  r = await P(page);
  check('SecurityError → falls back to the previous way (here: the GIF is downloaded + preview)', dl && /\.gif$/.test(dl.suggestedFilename()) && r.preview && r.count === 1, r.info);
  await page.context().close();
  page = await openApp(browser, saved('night', true), 'security', errors);
  await page.click('#btnExport');
  await page.waitForFunction(() => window.__pick.shares === 1, null, { timeout: 30000 }).catch(() => {});
  check('…and with Web Share available it opens the share sheet as before', (await P(page)).shares === 1);
  await page.context().close();

  console.log('== D6. writing fails ==');
  page = await openApp(browser, saved('night', true), 'writefail', errors);
  const [dl6] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), page.click('#btnExport')]);
  await page.waitForSelector('#previewModal.show', { timeout: 30000 }).catch(() => {});
  r = await P(page);
  check('the file cannot be written → the GIF is saved as a download, and the preview says so', dl6 && /\.gif$/.test(dl6.suggestedFilename()) &&
    r.info.startsWith('選んだ場所に保存できなかったので、ダウンロードに保存しました'), r.info);
  await page.context().close();

  console.log('== D8. hygiene ==');
  check('console errors 0', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
