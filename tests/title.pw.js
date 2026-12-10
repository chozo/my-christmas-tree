// v3 title screen verification (Playwright, headless Chromium). Run: node tests/title.pw.js
//  - title visible right after load (screenshots: just shown / animation advanced), covers the whole stage
//  - no how-to text, one button only; first visit shows a decorated sample tree behind it (not saved)
//  - canvas behind takes no input while the title is up; 「はじめる」 closes it, enables input, starts BGM (ON)
//  - reload shows the title again (user's own tree behind), BGM OFF respected, export excludes the title
//  - no console errors
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require(require('./pw-resolve.js'));
const FORBIDDEN = require('./title-forbidden.js');

const ROOT = path.join(__dirname, '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name + (extra ? '  (' + extra + ')' : '')); }
  else { fail++; console.log('  NG  ' + name + (extra ? '  (' + extra + ')' : '')); }
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2, hasTouch: true });
  await context.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); }); // v14: as a browser without the save dialog (iPhone / Android / Safari / headless)
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(300);

  const box = await page.locator('#cv').boundingBox();
  // v10: the title shows the full-size scene; the decorating screen draws it fitted above the panel -> use the app's view
  let V = { s: box.width / 540, ox: 0, oy: 0 };
  const P = (x, y) => ({ x: box.x + V.ox + x * V.s, y: box.y + V.oy + y * V.s });
  const syncView = async () => { V = await page.evaluate(() => window.__app.view()); };
  const tap = async (x, y) => { const p = P(x, y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(80); };
  const shot = async (name) => { await page.screenshot({ path: path.join(OUT, name) }); console.log('  [shot] screenshots/' + name); };
  const info = () => page.evaluate(() => window.__app.bgmInfo());
  const titleOpen = () => page.evaluate(() => window.__app.titleOpen());
  const titleVisible = () => page.evaluate(() => { const t = document.getElementById('title'); const cs = getComputedStyle(t); return cs.display !== 'none' && +cs.opacity > 0.9; });
  const charms = () => page.evaluate(() => window.__app.state().charms.length);
  const tapStart = async () => { const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); };
  const go = async () => { await page.waitForFunction(() => window.__app.targetsOpen()); await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); /* v8: title → 対象選択 → 決定 */ await page.waitForTimeout(60); await syncView(); };
  const px = (x, y) => page.evaluate(([x, y]) => { // canvas pixel (logical coords), 5x5 average
    const cv = document.getElementById('cv'), v = window.__app.view(), dpr = cv.width / cv.getBoundingClientRect().width;
    const d = cv.getContext('2d').getImageData(Math.round((v.ox + x * v.s) * dpr) - 2, Math.round((v.oy + y * v.s) * dpr) - 2, 5, 5).data;
    let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: g / n | 0, b: b / n | 0 };
  }, [x, y]);
  const ornamentAngle = () => page.evaluate(() => getComputedStyle(document.querySelector('.torn')).transform);

  console.log('== T1. title right after load ==');
  check('title open and fully visible on first load', (await titleOpen()) && (await titleVisible()));
  const sb = await page.locator('#stage').boundingBox(), tb = await page.locator('#title').boundingBox();
  check('title overlay covers the whole 9:16 stage', Math.abs(sb.x - tb.x) < 1 && Math.abs(sb.y - tb.y) < 1 && Math.abs(sb.width - tb.width) < 1 && Math.abs(sb.height - tb.height) < 1,
    `${tb.width.toFixed(0)}x${tb.height.toFixed(0)}`);
  await shot('title-01-shown.png');
  const ang1 = await ornamentAngle();
  const anims = await page.evaluate(() => document.getElementById('title').getAnimations({ subtree: true }).filter(a => a.playState === 'running').length);
  check('decorations are animating (CSS animations running)', anims >= 40, anims + ' running animations');
  await page.waitForTimeout(1300);
  await shot('title-02-animated.png');
  const ang2 = await ornamentAngle();
  const b1 = fs.readFileSync(path.join(OUT, 'title-01-shown.png')), b2 = fs.readFileSync(path.join(OUT, 'title-02-animated.png'));
  check('animation advanced between the two shots (ornament angle changed, images differ)', ang1 !== ang2 && !b1.equals(b2), `${ang1} → ${ang2}`);

  console.log('== T2. content: name, one catch line, one button, no how-to text ==');
  const tx = await page.evaluate(() => {
    const t = document.getElementById('title');
    return { text: t.innerText.replace(/\s+/g, ''), logo: document.getElementById('tLogo').innerText.replace(/\s+/g, ''),
      buttons: t.querySelectorAll('button').length, links: t.querySelectorAll('a,input,select,textarea,[href]').length,
      btn: document.getElementById('tStart').innerText.trim(),
      copyLines: (() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('tCopy')); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size; })() };
  });
  check('logo reads マイ・クリスマスツリー', tx.logo === 'マイ・クリスマスツリー', tx.logo);
  check('all visible text = logo + one catch line + button', tx.text === 'マイ・クリスマスツリーじぶんだけのツリーをかざろう！はじめる', tx.text);
  const hits = FORBIDDEN.filter(w => tx.text.includes(w));
  check(`no how-to wording (${FORBIDDEN.length} words checked)`, hits.length === 0, hits.join(','));
  check('catch copy is a single line', tx.copyLines === 1, tx.copyLines + ' rendered line(s)');
  check('exactly one button 「はじめる」, no links/inputs', tx.buttons === 1 && tx.btn === 'はじめる' && tx.links === 0);
  const bb = await page.locator('#tStart').boundingBox();
  check('「はじめる」 is big (≥ 44px tall, ≥ 45% of stage width)', bb.height >= 44 && bb.width >= sb.width * 0.45, `${bb.width.toFixed(0)}x${bb.height.toFixed(0)}`);

  console.log('== T3. sample tree behind the title on a first visit ==');
  const red = await px(232, 262), blue = await px(322, 380);
  check('sample ornaments are drawn on the canvas (red ball / blue ball pixels)', red.r > red.g + 60 && blue.b > blue.r + 40, `red=${JSON.stringify(red)} blue=${JSON.stringify(blue)}`);
  check('sample is not the user\'s data (state still empty, storage empty)', (await charms()) === 0 &&
    await page.evaluate(() => localStorage.length === 0 || JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY) || '{"charms":[]}').charms.length === 0));
  const exportTitle = await page.evaluate(() => window.__app.exportDataURL());

  console.log('== T4. no input to the canvas while the title is up ==');
  const topEl = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e.id || e.className || e.tagName; }, [P(270, 450).x, P(270, 450).y]);
  check('the tree area is covered by the title (elementFromPoint ≠ canvas)', topEl !== 'cv', 'top element: ' + topEl);
  await tap(270, 450); await tap(200, 560);
  { // emulated touch too
    const cdp = await context.newCDPSession(page); const q = P(300, 600);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: q.x, y: q.y, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(100);
  }
  check('taps/touches on the title do not place charms', (await charms()) === 0);
  check('title stays open and BGM does not start from a background tap', (await titleOpen()) && (await info()).ctx === 'none', 'ctx=' + (await info()).ctx);

  console.log('== T5. 「はじめる」 closes the title, starts BGM, enables decorating ==');
  await tapStart();
  await page.waitForTimeout(150);
  const midClose = await page.evaluate(() => document.getElementById('title').classList.contains('closing'));
  await shot('title-03-closing.png');
  await page.waitForFunction(() => !window.__app.titleOpen(), null, { timeout: 3000 });
  check('title fades/pops out and is removed (closing → display:none)', midClose && !(await titleVisible()) && !(await titleOpen()));
  const a = await info(); await page.waitForTimeout(1500); const b = await info();
  check('the same tap started the BGM: AudioContext running, scheduler advancing', b.ctx === 'running' && b.playing && b.scheduled - a.scheduled >= 2, `ctx=${b.ctx} +${b.scheduled - a.scheduled} beats`);
  let lv = 0; for (let k = 0; k < 8; k++) { lv = Math.max(lv, (await info()).level); await page.waitForTimeout(60); }
  check('BGM signal flows (AnalyserNode RMS > 0.002)', lv > 0.002, 'RMS=' + lv.toFixed(4));
  await go(); // v8: the title opens the target screen; 決定 leads to the decorating screen
  { const p = await px(322, 380); check('after closing, the canvas shows the user\'s (empty) tree, not the sample', !(p.b > p.r + 40) && (await charms()) === 0, JSON.stringify(p)); }
  check('export with the title open == export after closing (title/sample never exported)', exportTitle === await page.evaluate(() => window.__app.exportDataURL()));
  await tap(270, 450);
  check('canvas accepts input now: tap places a charm', (await charms()) === 1);
  await shot('title-04-after-start.png');

  console.log('== T6. reload → title again (own tree behind) ==');
  await page.waitForTimeout(400);
  await page.reload(); await page.waitForTimeout(400); await syncView();
  check('title is shown again after reload', (await titleOpen()) && (await titleVisible()));
  check('no "title seen" flag stored (only the v1/v2 save key)', await page.evaluate(() => localStorage.length === 1 && localStorage.key(0) === TreeCore.STORAGE_KEY));
  { const p = await px(322, 380), u = await px(270, 450);
    check('restored own tree is behind the title (own red ball drawn; sample\'s blue ball spot not blue)', (await charms()) === 1 && u.r > u.g + 60 && !(p.b > p.r + 40), `own=${JSON.stringify(u)} sampleSpot=${JSON.stringify(p)}`); }
  await shot('title-05-reload-own-tree.png');
  check('BGM still silent before 「はじめる」 after reload', (await info()).ctx === 'none');
  await tapStart(); await page.waitForFunction(() => !window.__app.titleOpen(), null, { timeout: 3000 });
  await page.waitForTimeout(800);
  check('「はじめる」 after reload starts BGM again', (await info()).playing);
  await go();

  // v10: T7 (BGM OFF saved -> 「はじめる」 stays silent) removed together with the ♪ button. BGM is always on.

  console.log('== T8. narrow phone (360x640) ==');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.reload(); await page.waitForTimeout(1200);
  const fit = await page.evaluate(() => {
    const s = document.getElementById('stage').getBoundingClientRect();
    return ['tLogo', 'tCopy', 'tStart'].every(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top && r.bottom <= s.bottom; });
  });
  check('logo, catch line and button fit inside the stage at 360px width', fit);
  await shot('title-06-360x640.png');

  check('no page / console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
