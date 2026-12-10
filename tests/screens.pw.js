// Playwright on-screen verification. Run: node tests/screens.pw.js
// Uses Playwright from ~/workspace/claude-code/tools. Drives the real UI with mouse + emulated touch,
// saves screenshots to screenshots/ and prints PASS/FAIL checks.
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
  // v10: while decorating, the scene is drawn scaled to fit above the bigger panel -> map logical coords via the app's view
  let V = { s: box.width / 540, ox: 0, oy: 0 };
  const refreshView = async () => { V = await page.evaluate(() => window.__app.view()); };
  const P = (x, y) => ({ x: box.x + V.ox + x * V.s, y: box.y + V.oy + y * V.s });
  const tap = async (x, y) => { const p = P(x, y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(60); };
  const st = () => page.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
  const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, name) }); console.log('  [shot] screenshots/' + name); };
  // v3: every load starts on the title screen; tap 「はじめる」 to reach the decorating screen
  const dismissTitle = async () => { const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); /* real tap; the button pulses so it is never 'stable' for page.click */ await page.waitForFunction(() => !window.__app.titleOpen()); await page.waitForFunction(() => window.__app.targetsOpen()); await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); /* v8: title → 対象選択 → 決定 */ await page.waitForTimeout(520); await refreshView(); };
  // v8: tree kinds are chosen on the target screen (「対象」 → button → 決定); the top-bar 「ツリー」 switch is gone
  // v12: the background is chosen on the same screen (「‹ もどる」 → target → background → 決定)
  const chooseTarget = async (t, bg) => { await page.click('#btnBack'); await page.waitForFunction(() => window.__app.targetsOpen()); await page.click(`.tgBtn[data-target="${t}"]`); if (bg) await page.click(`.bgBtn[data-bg="${bg}"]`); await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(60); await refreshView(); };
  const pickCharm = async (type) => { await page.click(`.tile[data-type="${type}"]`); await page.waitForTimeout(50); }; // v10: big tiles
  // v11: no charm colour circles (each charm type has one fixed colour)
  // v10: no size selection (new charms are always the standard size)

  console.log('== 1. initial ==');
  await dismissTitle();
  await shot('01-initial.png');
  let s = await st();
  check('initial state empty, classic tree / night sky', s.charms.length === 0 && s.wires.length === 0 && s.tree === 'classic' && s.bg === 'night');
  check('12 charm tiles rendered', (await page.locator('.tile').count()) === 12);

  console.log('== 2. charms ==');
  // tap outside the tree should not place
  await tap(40, 200);
  check('tap on sky does not place a charm', (await st()).charms.length === 0);
  const plan = [
    ['topstar', 'gold', 'M', 270, 96],
    ['ball', 'red', 'M', 230, 260], ['ball', 'blue', 'L', 320, 380], ['ball', 'pink', 'S', 200, 480],
    ['ball', 'silver', 'M', 360, 600], ['ball', 'gold', 'M', 150, 620],
    ['star', 'gold', 'M', 290, 200], ['bell', 'gold', 'M', 210, 370], ['ribbon', 'red', 'M', 300, 300],
    ['candy', 'red', 'M', 380, 520], ['stocking', 'green', 'M', 170, 540], ['snowflake', 'silver', 'M', 260, 440],
    ['gingerman', null, 'M', 330, 470], ['present', 'blue', 'L', 240, 600], ['pinecone', null, 'M', 420, 640],
    ['reindeer', null, 'M', 280, 540]
  ];
  for (const [type, , , x, y] of plan) { // v11: colour column ignored (fixed colour per type)
    await pickCharm(type);
    await tap(x, y);
  }
  s = await st();
  check('16 charms placed by tapping on the tree', s.charms.length === 16, 'count=' + s.charms.length);
  check('all 12 charm types present', new Set(s.charms.map(c => c.type)).size === 12);
  const fixed = await page.evaluate(() => Object.fromEntries(TreeCore.CHARMS.map(m => [m.id, TreeCore.charmColorOf(m.id)])));
  check('v11: every new charm has its type\'s fixed colour (ball red, star gold, present blue, snowflake silver …) and the standard size M',
    s.charms.every(c => c.color === fixed[c.type] && c.size === 'M') && fixed.ball === 'red' && fixed.star === 'gold' && fixed.present === 'blue' && fixed.snowflake === 'silver',
    [...new Set(s.charms.map(c => c.type + ':' + c.color))].join(' '));
  // drag the last placed charm (reindeer) to a new spot
  {
    const a = P(280, 540), b = P(300, 560);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
    await page.mouse.up();
    const r = (await st()).charms.find(c => c.type === 'reindeer');
    check('drag moves a charm', Math.abs(r.x - 300) < 2 && Math.abs(r.y - 560) < 2, `→ (${r.x},${r.y})`);
  }
  // v10: select a placed charm -> the big 削除 appears. v11: no recolouring (no colour circles)
  await pickCharm('star'); // nothing selected -> no 削除
  check('削除 is hidden while no placed charm is selected', !(await page.locator('#btnDelCharm').isVisible()));
  await tap(230, 260);
  check('tapping a placed charm shows the big 削除', await page.locator('#btnDelCharm').isVisible());
  check('v11: no colour circles; the selected ball keeps its fixed red', (await page.locator('#swatches, .sw').count()) === 0 &&
    (await st()).charms.some(c => c.type === 'ball' && Math.abs(c.x - 230) < 1 && c.color === 'red'));
  await shot('02-charms-placed.png');
  // delete selected via 削除
  await pickCharm('ball'); await tap(330, 230);
  const before = (await st()).charms.length;
  await page.click('#btnDelCharm');
  check('削除 button removes the selected charm', (await st()).charms.length === before - 1);
  check('削除 hides again after deleting', !(await page.locator('#btnDelCharm').isVisible()));

  console.log('== 3. wires ==');
  await page.click('.tab[data-mode="wire"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  await page.click('#btnLit'); // lit OFF to show unlit bulbs first
  check('lit toggled OFF', (await st()).lit === false);
  async function swipe(color, pts, steps = 6) {
    await page.click(`.lsw[data-color="${color}"]`);
    let p = P(pts[0][0], pts[0][1]);
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    for (let k = 1; k < pts.length; k++) {
      const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
      for (let i = 1; i <= steps; i++) { p = P(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await page.mouse.move(p.x, p.y); }
    }
    await page.mouse.up(); await page.waitForTimeout(50);
  }
  // garland-like swags across the tiers
  await swipe('warm', [[200, 190], [240, 215], [290, 215], [335, 195]]);
  await swipe('colorful', [[150, 330], [210, 365], [290, 370], [380, 335], [405, 320]]);
  await swipe('red', [[115, 470], [190, 505], [290, 512], [390, 490], [440, 460]]);
  await swipe('gold', [[90, 590], [170, 625], [280, 640], [380, 625], [460, 590]]);
  await swipe('blue', [[230, 150], [270, 165], [310, 150]], 4);
  // the 6th colour (white) via emulated TOUCH swipe through CDP (pointerType=touch)
  await page.click('.lsw[data-color="white"]');
  {
    const cdp = await context.newCDPSession(page);
    const pts = [[175, 420], [230, 440], [300, 445], [365, 425]];
    const tp = (x, y) => { const q = P(x, y); return [{ x: q.x, y: q.y, id: 1 }]; };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(...pts[0]) });
    for (let k = 1; k < pts.length; k++) for (let i = 1; i <= 6; i++) {
      const x = pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * i / 6, y = pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * i / 6;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(x, y) });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(80);
  }
  s = await st();
  check('6 wires drawn (5 mouse + 1 emulated touch), one per colour', s.wires.length === 6 && new Set(s.wires.map(w => w.color)).size === 6, 'n=' + s.wires.length);
  const bulbCounts = await page.evaluate(() => window.__app.state().wires.map(w => TreeCore.placeBulbs(w.points).length));
  const gaps = await page.evaluate(() => {
    const out = [];
    window.__app.state().wires.forEach(w => { const b = TreeCore.placeBulbs(w.points); for (let i = 1; i < b.length; i++) out.push(Math.hypot(b[i].x - b[i - 1].x, b[i].y - b[i - 1].y)); });
    return { min: Math.min(...out), max: Math.max(...out) };
  });
  check('bulbs auto-placed along drawn wires, chord gaps ≤ 18px', gaps.max <= 18.0001 && gaps.min > 12, `bulbs/wire=${bulbCounts.join(',')} gap=${gaps.min.toFixed(1)}..${gaps.max.toFixed(1)}`);
  await shot('03-wires-unlit.png');

  console.log('== 4. lights ==');
  await page.click('#btnLit');
  check('lit ON', (await st()).lit === true);
  await shot('04-lit-on.png');
  // v10: no blink modes (05-lit-twinkle.png removed). Pixel brightness lit vs unlit near the gold wire (canvas pixels).
  const lum = async () => page.evaluate(() => {
    const cv = document.getElementById('cv'), c = cv.getContext('2d'), v = window.__app.view(), dpr = cv.width / cv.getBoundingClientRect().width;
    const X = (x) => Math.round((v.ox + x * v.s) * dpr), Y = (y) => Math.round((v.oy + y * v.s) * dpr);
    const d = c.getImageData(X(150), Y(600), X(410) - X(150), Y(660) - Y(600)).data;
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4);
  });
  await page.waitForTimeout(150); const lOn = await lum();
  await page.click('#btnLit'); await page.waitForTimeout(150); const lOff = await lum();
  await page.click('#btnLit');
  check('canvas around the gold wire is brighter when lit (glow rendered)', lOn > lOff * 1.15, `on=${lOn.toFixed(0)} off=${lOff.toFixed(0)}`);

  console.log('== 5. undo wire (v10: one もどす) ==');
  await page.click('#btnUndo');
  check('もどす removes only the last wire', (await st()).wires.length === 5 && !(await st()).wires.some(w => w.color === 'white'));

  console.log('== 6. tree / background (v8: tree kind via 対象選択; each tree keeps its own decorations) ==');
  await chooseTarget('snowy', 'room');
  s = await st(); check('tree → snowy, bg → room', s.tree === 'snowy' && s.bg === 'room');
  await shot('06-snowy-room.png');
  await chooseTarget('white', 'snow');
  s = await st(); check('tree → white, bg → snow', s.tree === 'white' && s.bg === 'snow');
  await shot('07-white-snowscape.png');
  await chooseTarget('classic', 'dusk');
  s = await st(); check('tree → classic, bg → dusk', s.tree === 'classic' && s.bg === 'dusk');
  await shot('08-classic-dusk.png'); // v10: no snow switch (dusk is outdoor -> snowing)
  await chooseTarget('classic', 'night'); // back to night

  console.log('== 7. autosave / restore ==');
  await page.waitForTimeout(400);
  const saved = await st();
  await page.reload(); await page.waitForTimeout(500);
  const restored = await st();
  await dismissTitle();
  check('after reload, state restored from localStorage', JSON.stringify(saved) === JSON.stringify(restored),
    `charms=${restored.charms.length} wires=${restored.wires.length} bg=${restored.bg}`);
  await shot('09-after-reload.png');

  console.log('== 8-9. 画像にする (v10: 保存 + 共有 in one button) ==');
  const env = await page.evaluate(() => ({ share: typeof navigator.share, canShare: typeof navigator.canShare }));
  const want = (await page.evaluate(() => TreeCore.exportAnimates(window.__app.state())) ? 'GIF' : 'PNG'); // v14
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]);
  const dlPath = path.join(OUT, 'export-1080x1920.' + want.toLowerCase());
  await dl.saveAs(dlPath);
  const buf = fs.readFileSync(dlPath), sz = pngSize(buf);
  await page.waitForSelector('#previewModal.show');
  const info = await page.textContent('#previewInfo');
  check(`画像にする in headless Chromium (no file share) falls back to a 1080x1920 ${want} download`, sz.sig === want && dl.suggestedFilename().endsWith('.' + want.toLowerCase()) && sz.w === 1080 && sz.h === 1920,
    `navigator.share=${env.share}, canShare=${env.canShare}; ${dl.suggestedFilename()} ${sz.w}x${sz.h} ${buf.length}B; "${info}"`);
  await shot('10-save-preview.png');
  await page.click('#pvClose');
  // stub Web Share Level 2 and verify the files payload
  await page.evaluate(() => {
    window.__shared = null;
    navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = (d) => { window.__shared = { n: d.files.length, type: d.files[0].type, size: d.files[0].size, name: d.files[0].name, title: d.title }; return Promise.resolve(); };
  });
  await page.click('#btnExport');
  await page.waitForFunction(() => window.__shared, null, { timeout: 30000 }).catch(() => {}); // v3: poll (was a fixed 1.2 s wait)
  const shared = await page.evaluate(() => window.__shared);
  check(`with (stubbed) navigator.share+canShare, a ${want} File is passed to share()`, shared && shared.n === 1 && shared.type === 'image/' + want.toLowerCase() && shared.size > 10000, JSON.stringify(shared));

  console.log('== 10. delete + もどす (v10: replaces 消す・直す / 全消し) ==');
  await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  const n0 = (await st()).charms.length;
  const target = (await st()).charms.find(c => c.type === 'present');
  await tap(target.x, target.y); await page.click('#btnDelCharm');
  check('select + 削除 deletes the charm', (await st()).charms.length === n0 - 1 && !(await st()).charms.some(c => c.id === target.id));
  await page.click('#btnUndo');
  s = await st(); check('もどす restores the deleted charm (same id and place)', s.charms.length === n0 && s.charms.some(c => c.id === target.id && c.x === target.x && c.y === target.y));

  console.log('== 11. layout at another phone size ==');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload(); await page.waitForTimeout(300);
  const sb = await page.locator('#stage').boundingBox();
  check('stage keeps 9:16 on a 390x844 viewport', Math.abs(sb.width / sb.height - 9 / 16) < 0.01, `${sb.width.toFixed(0)}x${sb.height.toFixed(0)}`);

  check('no page / console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
