// v11 (SPEC_v11_BIGGER_TREE.md): charm tiles in ONE sideways-scrolling row, no charm colour choice, bigger scene.
// Playwright, headless Chromium. Run: node tests/ux-v11.pw.js
//  - かざる tab has no colour circles; the 12 tiles are one row that scrolls sideways (tile size kept from v10)
//  - every new charm gets its type's fixed colour; old saves keep their stored colours
//  - panel height follows each tab's content; the decorating scene is shown bigger than v10 (measured against
//    v10_backup/index.html in the same viewport), still fully between the top buttons and the panel
//  - console errors 0; screenshots: new かざる tab + a v10 / v11 side-by-side
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require(require('./pw-resolve.js'));

const ROOT = path.join(__dirname, '..');
const URL11 = 'file://' + path.join(ROOT, 'index.html');
const URL10 = 'file://' + path.join(ROOT, 'v10_backup', 'index.html');
const OUT = path.join(ROOT, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name + (extra ? '  (' + extra + ')' : '')); }
  else { fail++; console.log('  NG  ' + name + (extra ? '  (' + extra + ')' : '')); }
}
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;
const TARGETS = ['classic', 'snowy', 'white', 'snowman', 'reindeer', 'bonsai'];
// the same decorations for the v10 / v11 screenshots (types only: v11 has fixed colours)
const PLAN = [['topstar', 270, 96], ['ball', 232, 262], ['ball', 322, 380], ['ball', 196, 478], ['ball', 362, 598],
  ['star', 292, 200], ['bell', 208, 372], ['ribbon', 302, 300], ['candy', 382, 520], ['stocking', 170, 545],
  ['snowflake', 262, 442], ['gingerman', 330, 470], ['present', 242, 602], ['pinecone', 418, 640], ['reindeer', 150, 618]];

async function openApp(browser, url, vp, errors) {
  const context = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true });
  await context.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); }); // v14: as a browser without the save dialog (iPhone / Android / Safari / headless)
  const page = await context.newPage();
  if (errors) {
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errors.push('request ' + r.url()); });
  }
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(300);
  return page;
}
async function start(page) {
  const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.waitForFunction(() => !window.__app.titleOpen()); await page.waitForFunction(() => window.__app.targetsOpen());
  await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(200);
}
async function chooseTarget(page, t) {
  await page.click((await page.$('#btnBack')) ? '#btnBack' : '#btnTarget'); await page.waitForFunction(() => window.__app.targetsOpen()); // v12: 「‹ もどる」 / v10: 「対象」
  await page.click(`.tgBtn[data-target="${t}"]`); await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(80);
}
// measured view: scene scale relative to the full-stage scale, and where the target box lands on screen
const viewInfo = (page, target) => page.evaluate((target) => {
  const v = window.__app.view(), stage = document.getElementById('stage'), base = stage.clientWidth / 540;
  // v12: no top bar in index.html — the fit starts at a small top margin (v10 still has its #top bar)
  const tEl = document.getElementById('top'), top = tEl ? tEl.offsetHeight : Math.max(6, stage.clientWidth / 540 * 8), panel = document.getElementById('panel').offsetHeight;
  const b = TreeCore.targetViewBox(target || TreeCore.targetOf(window.__app.state()));
  return { s: v.s, ratio: v.s / base, top, panel, free: stage.clientHeight - panel, boxTop: v.oy + b.y0 * v.s, boxBot: v.oy + b.y1 * v.s };
}, target);
async function tapLogical(page, x, y) {
  const p = await page.evaluate(([x, y]) => window.__app.toClient(x, y), [x, y]);
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(60);
}
async function decorate(page) {
  for (const [type, x, y] of PLAN) {
    await page.locator(`.tile[data-type="${type}"]`).click(); // Playwright scrolls the tile row into view when needed
    // v10 has colour circles: keep its default colour so both versions look alike
    await tapLogical(page, x, y);
  }
  await page.locator('.tile[data-type="ball"]').click(); // deselect (no selection ring)
  await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(300);
}
// one canvas pixel at a logical (540x960) point, read from the canvas backing store
const pxAt = (page, x, y) => page.evaluate(([x, y]) => {
  const cv = document.getElementById('cv'), r = cv.getBoundingClientRect(), p = window.__app.toClient(x, y);
  const k = cv.width / r.width, d = cv.getContext('2d').getImageData(Math.round((p.x - r.left) * k), Math.round((p.y - r.top) * k), 1, 1).data;
  return { r: d[0], g: d[1], b: d[2] };
}, [x, y]);

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  console.log('== V1. かざる tab: no colour circles, 12 tiles in one sideways row (405x720) ==');
  const page = await openApp(browser, URL11, { width: 405, height: 720 }, errors);
  await start(page);
  const noSw = await page.evaluate(() => ({
    sw: document.querySelectorAll('#swatches, .sw').length,
    others: [...document.querySelectorAll('#box-charm button')].filter(b => !b.classList.contains('tile') && b.id !== 'btnDelCharm').map(b => b.outerHTML.slice(0, 60)),
    round: [...document.querySelectorAll('#box-charm *')].filter(e => e.offsetParent !== null && getComputedStyle(e).borderRadius === '50%').length
  }));
  check('かざる: no colour circles (no #swatches / .sw, no round buttons; only tiles + 削除 in the tab)', noSw.sw === 0 && noSw.others.length === 0 && noSw.round === 0, JSON.stringify(noSw));
  const row = await page.evaluate(() => {
    const list = document.getElementById('charmList'), ts = [...list.querySelectorAll('.tile')], lr = list.getBoundingClientRect();
    const rects = ts.map(t => t.getBoundingClientRect());
    return { n: ts.length, tops: [...new Set(rects.map(r => Math.round(r.top)))], w: Math.min(...rects.map(r => r.width)), h: Math.min(...rects.map(r => r.height)),
      sw: list.scrollWidth, cw: list.clientWidth, ox: getComputedStyle(list).overflowX,
      visible: rects.filter(r => r.left >= lr.left - 0.5 && r.right <= lr.right + 0.5).length, canvases: list.querySelectorAll('.tile canvas').length,
      ordered: rects.every((r, i) => i === 0 || r.left > rects[i - 1].left) };
  });
  check('12 tiles, all on ONE row (same top), left to right', row.n === 12 && row.tops.length === 1 && row.ordered, `tops ${row.tops.join(',')}`);
  check('the row scrolls sideways (overflow-x auto, content wider than the row)', row.ox === 'auto' && row.sw > row.cw + 100, `scrollWidth ${row.sw} > clientWidth ${row.cw}; ${row.visible} tiles fully visible`);
  check('tile size kept from v10 (>= 64px wide, >= 66px tall; v10 was 64.5x66 at 405px)', row.w >= 64 && row.h >= 66 && row.canvases === 12, `${r1(row.w)}x${r1(row.h)}px`);
  check('a partly cut tile at the right edge hints that the row continues', row.visible >= 5 && row.visible < 12);
  // v12: the short hint (「横にスクロールで全12種」) and its row are gone — the tab holds only the tiles
  const boxText = await page.$eval('#box-charm', e => e.innerText.replace(/\s+/g, ''));
  const tileText = await page.$$eval('#charmList .tile', ts => ts.map(t => t.innerText.trim()).join(''));
  check('v12: no hint text in the かざる tab (only the 12 tile names)', (await page.$('#charmHint')) === null && boxText === tileText.replace(/\s+/g, ''), boxText);
  // touch swipe on the row (Chromium synthesized touch scroll gesture)
  const cdp = await page.context().newCDPSession(page);
  const lb = await page.locator('#charmList').boundingBox();
  // raw touch events (finger down on a tile, slide left, lift), twice — like swiping with a thumb
  const swipe = async () => {
    const y = lb.y + lb.height / 2; let x = lb.x + lb.width * 0.9;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 0; i < 20; i++) { x -= 15; await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(450);
  };
  const typeBefore = await page.$eval('.tile.on', t => t.dataset.type);
  await swipe();
  const sc1 = await page.evaluate(() => document.getElementById('charmList').scrollLeft);
  await swipe();
  const sc = await page.evaluate(() => { const l = document.getElementById('charmList'), lr = l.getBoundingClientRect(), t = l.querySelector('[data-type="topstar"]').getBoundingClientRect();
    return { left: l.scrollLeft, max: l.scrollWidth - l.clientWidth, lastIn: t.left >= lr.left - 0.5 && t.right <= lr.right + 0.5, on: document.querySelector('.tile.on').dataset.type }; });
  check('touch swipe to the left scrolls the row; the 12th tile (トップ星) comes fully into view', sc1 > 0 && sc.left > sc1 && sc.lastIn, `scrollLeft ${sc1} → ${sc.left}/${sc.max}`);
  check('a swipe that starts on a tile scrolls only (does not pick that tile)', sc.on === typeBefore, `selected tile: ${typeBefore} → ${sc.on}`);
  await page.locator('.tile[data-type="topstar"]').click();
  await tapLogical(page, 270, 96);
  let s = await page.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
  check('the 12th tile is usable after scrolling: トップ星 placed in its fixed gold', s.charms.length === 1 && s.charms[0].type === 'topstar' && s.charms[0].color === 'gold');
  await page.click('#btnUndo');
  await page.evaluate(() => { document.getElementById('charmList').scrollLeft = 0; });

  console.log('== V2. fixed colours for new charms; old saves keep theirs ==');
  const fixed = await page.evaluate(() => Object.fromEntries(TreeCore.CHARMS.map(m => [m.id, TreeCore.charmColorOf(m.id)])));
  for (const [type, x, y] of PLAN.slice(0, 12)) { await page.locator(`.tile[data-type="${type}"]`).click(); await tapLogical(page, x, y); }
  s = await page.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
  check('each new charm is placed in its type\'s fixed colour', s.charms.length === 12 && s.charms.every(c => c.color === fixed[c.type]),
    [...new Set(s.charms.map(c => c.type + ':' + c.color))].join(' '));
  await tapLogical(page, 232, 262); // select the ball
  const selState = await page.evaluate(() => ({ del: document.getElementById('btnDelCharm').classList.contains('show'), inPanel: document.getElementById('panel').contains(document.getElementById('btnDelCharm')) }));
  const vSel = await viewInfo(page);
  check('selecting a charm: 削除 appears (v12: floating over the scene, not in the panel), no colour UI appears', selState.del && !selState.inPanel && (await page.locator('.sw').count()) === 0, JSON.stringify(selState));
  await page.click('#btnDelCharm');
  const vDel = await viewInfo(page);
  check('削除 showing / hiding does not change the panel height or the scene scale', vSel.panel === vDel.panel && vSel.s === vDel.s, `panel ${vSel.panel} / ${vDel.panel}px`);
  // old save: pink ball + green star must stay pink / green
  const old = { v: 2, tree: 'classic', bg: 'night', lit: false, charms: [
    { id: 1, type: 'ball', color: 'pink', size: 'L', x: 270, y: 420 }, { id: 2, type: 'star', color: 'green', size: 'L', x: 270, y: 560 }], wires: [] };
  const p2 = await openApp(browser, URL11, { width: 405, height: 720 }, errors);
  await p2.evaluate((o) => localStorage.setItem('my-xmas-tree.v1', JSON.stringify(o)), old);
  await p2.reload(); await p2.waitForTimeout(300); await start(p2); await p2.waitForTimeout(200);
  const os = await p2.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
  check('old save: stored colours are kept (pink ball, green star)', os.charms.map(c => c.type + ':' + c.color).join(',') === 'ball:pink,star:green', os.charms.map(c => c.type + ':' + c.color).join(','));
  const pinkPx = await pxAt(p2, 270, 420), greenPx = await pxAt(p2, 270, 560);
  check('old save: they are drawn in those colours on screen (pink ball pixel, green star pixel)',
    pinkPx.r > 180 && pinkPx.b > 100 && pinkPx.g < pinkPx.b && greenPx.g > greenPx.r && greenPx.g > greenPx.b, `ball ${JSON.stringify(pinkPx)}, star ${JSON.stringify(greenPx)}`);
  await p2.locator('.tile[data-type="ball"]').click(); await tapLogical(p2, 230, 330);
  const ns = await p2.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
  check('…while a newly placed ball in the same tree is the fixed red', ns.charms.length === 3 && ns.charms[2].color === 'red' && ns.charms[0].color === 'pink');
  await p2.context().close();

  if (fs.existsSync(path.join(ROOT, 'v10_backup', 'index.html'))) {
    console.log('== V3. panel height per tab; scene scale vs v10 (measured) ==');
    const v10page = await openApp(browser, URL10, { width: 405, height: 720 }, null);
    await start(v10page);
    const m = { v10: {}, v11: {} };
    for (const [name, pg] of [['v10', v10page], ['v11', page]]) {
      for (const t of TARGETS) {
        await chooseTarget(pg, t);
        await pg.click('.tab[data-mode="charm"]'); await pg.waitForTimeout(60);
        const c = await viewInfo(pg, t);
        await pg.click('.tab[data-mode="wire"]'); await pg.waitForTimeout(60);
        const w = await viewInfo(pg, t);
        m[name][t] = { charm: c, wire: w };
      }
      await chooseTarget(pg, 'classic'); await pg.click('.tab[data-mode="charm"]');
    }
    const c10 = m.v10.classic.charm, c11 = m.v11.classic.charm, w11 = m.v11.classic.wire;
    console.log(`  (info) 405x720 panel: v10 ${c10.panel}px (both tabs) → v11 かざる ${c11.panel}px / でんきせん ${w11.panel}px`);
    check('かざる panel is lower than v10 by at least one tile row (v11: 61px; v12 also drops the hint row)', c10.panel - c11.panel >= 50, `${c10.panel} → ${c11.panel}px (−${c10.panel - c11.panel})`);
    const fitBox = await page.evaluate(() => ['box-charm', 'box-wire'].map(id => {
      const b = document.getElementById(id); b.style.display = 'block'; const r = b.getBoundingClientRect();
      const last = Math.max(...[...b.children].map(e => e.getBoundingClientRect().bottom)); b.style.display = ''; return { id, h: r.height, gap: r.bottom - last };
    }));
    await page.click('.tab[data-mode="charm"]');
    check('each tab box is as tall as its content (no empty space below the last row > 12px)', fitBox.every(b => b.gap <= 12), fitBox.map(b => `${b.id} ${r1(b.h)}px gap ${r1(b.gap)}`).join(', '));
    for (const t of TARGETS) {
      const a = m.v10[t].charm, b = m.v11[t].charm, bw = m.v11[t].wire;
      check(`${t}: scene bigger than v10 while decorating (かざる ${r3(a.ratio)}× → ${r3(b.ratio)}×, でんきせん ${r3(bw.ratio)}×)`, b.ratio > a.ratio + 0.05 && bw.ratio > a.ratio + 0.05);
      check(`${t}: whole target still between the top (v12: screen top) and the panel, both tabs`, [b, bw].every(v => v.boxTop >= v.top - 0.5 && v.boxBot <= v.free + 0.5 && v.ratio <= 1 + 1e-9),
        `かざる ${r1(b.boxTop)}..${r1(b.boxBot)} in ${b.top}..${b.free}; でんきせん ${r1(bw.boxTop)}..${r1(bw.boxBot)} in ${bw.top}..${bw.free}`);
    }
    check('as large as possible: the target box fills the free height (fit by height, < 1px slack)', Math.abs((c11.boxBot - c11.boxTop) - (c11.free - c11.top)) < 1,
      `${r1(c11.boxBot - c11.boxTop)} of ${c11.free - c11.top}px`);

    console.log('== V4. screenshots: new かざる tab, v10 / v11 side by side ==');
    // clear the V2 charms, then put the same plan on both versions
    await page.evaluate(() => { const s = window.__app.state(); s.charms.length = 0; s.wires.length = 0; });
    await decorate(page); await decorate(v10page);
    await page.waitForTimeout(400);
    const shot11 = path.join(OUT, 'ux-v11-01-kazaru.png');
    await page.screenshot({ path: shot11 }); console.log('  [shot] screenshots/ux-v11-01-kazaru.png');
    const buf10 = await v10page.screenshot(), buf11 = fs.readFileSync(shot11);
    const cmp = await browser.newPage({ viewport: { width: 860, height: 800 } });
    await cmp.setContent(`<body style="margin:0;background:#222;font:600 18px system-ui,sans-serif;color:#fff;display:flex;gap:20px;padding:10px">
      <div><div style="height:30px">v10（約${r3(c10.ratio)}倍）</div><img style="width:405px" src="data:image/png;base64,${buf10.toString('base64')}"></div>
      <div><div style="height:30px">現行 index.html（約${r3(c11.ratio)}倍）</div><img style="width:405px" src="data:image/png;base64,${buf11.toString('base64')}"></div></body>`);
    await cmp.waitForTimeout(200);
    await cmp.screenshot({ path: path.join(OUT, 'ux-v11-02-compare-v10.png') }); console.log('  [shot] screenshots/ux-v11-02-compare-v10.png');
    await cmp.close();
    const s11 = await page.evaluate(() => window.__app.state().charms.length), s10 = await v10page.evaluate(() => window.__app.state().charms.length);
    check('screenshots show the same 15 decorations in v10 and v11', s11 === 15 && s10 === 15, `v10 ${s10}, v11 ${s11}`);

    console.log('== V5. narrower phone (360x640) and photo target ==');
    await page.setViewportSize({ width: 360, height: 640 }); await page.waitForTimeout(300);
    await v10page.setViewportSize({ width: 360, height: 640 }); await v10page.waitForTimeout(300);
    const n11 = await viewInfo(page), n10 = await viewInfo(v10page);
    const nt = await page.evaluate(() => { const r = [...document.querySelectorAll('.tile')].map(t => t.getBoundingClientRect()); return { w: Math.min(...r.map(x => x.width)), h: Math.min(...r.map(x => x.height)), rows: new Set(r.map(x => Math.round(x.top))).size }; });
    check(`360x640: scene bigger than v10 (${r3(n10.ratio)}× → ${r3(n11.ratio)}×), tree fully visible`, n11.ratio > n10.ratio + 0.05 && n11.boxTop >= n11.top - 0.5 && n11.boxBot <= n11.free + 0.5);
    check('360x640: tiles still one row and >= 64px wide (v10: 57px there)', nt.rows === 1 && nt.w >= 64 && nt.h >= 66, `${r1(nt.w)}x${r1(nt.h)}px`);
    await page.setViewportSize({ width: 405, height: 720 }); await page.waitForTimeout(300);
    // photo target: 写真を動かす tab also follows its content
    const img = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#2a7fd8'; g.fillRect(0, 0, 600, 800); return c.toDataURL('image/png'); });
    await page.click('#btnBack'); await page.waitForFunction(() => window.__app.targetsOpen());
    const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click('.tgBtn[data-target="photo"]')]);
    await fc.setFiles({ name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(img.split(',')[1], 'base64') });
    await page.waitForFunction(() => !document.getElementById('tgGo').disabled, null, { timeout: 5000 });
    await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(150);
    // v10 reference for the photo target, at 405x720 (v10's fixed 327px panel with the same fit rule)
    await v10page.setViewportSize({ width: 405, height: 720 }); await v10page.waitForTimeout(300);
    const ph10 = await v10page.evaluate(() => { const st = document.getElementById('stage'), base = st.clientWidth / 540;
      return TreeCore.fitView(st.clientWidth, document.getElementById('top').offsetHeight, st.clientHeight - document.getElementById('panel').offsetHeight, TreeCore.targetViewBox('photo')).s / base; });
    const ph = {};
    for (const mode of ['charm', 'wire', 'photo']) { await page.click(`.tab[data-mode="${mode}"]`); await page.waitForTimeout(60); ph[mode] = await viewInfo(page, 'photo'); }
    const pfit = await page.evaluate(() => { const p = document.getElementById('panel'); return p.scrollHeight <= p.clientHeight; });
    check(`photo target: every tab bigger than v10 (${r3(ph10)}×), panel never scrolls`,
      Object.values(ph).every(v => v.ratio > ph10 + 0.05) && pfit, Object.entries(ph).map(([k, v]) => `${k} ${r3(v.ratio)}× panel ${v.panel}px`).join(', '));
  } else {
    console.log('  SKIP V3-V5: v10_backup/index.html が無いため v10 との比較を省略');
  }

  console.log('== V6. hygiene ==');
  check('console errors 0 (and no network requests)', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
