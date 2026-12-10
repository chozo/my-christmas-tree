// v12 (SPEC_v12_BIGGER_SCENE.md): no top bar / hint text while decorating, background chosen on the target screen,
// bigger scene and bigger placed charms. Playwright, headless Chromium. Run: node tests/ux-v12.pw.js
//  - decorating screen: no top bar (対象 / 背景), no hint / instruction sentences, only a small 「‹ もどる」 top-left,
//    削除 floats over the scene's bottom-right (panel height unchanged)
//  - target screen: background buttons under the preview (4 / photo 3), preview updates at once, 決定 applies it,
//    the decorating screen shows it, saved backgrounds re-open, tree and photo backgrounds stay separate
//  - measured: decorating scene scale and on-screen charm size vs v11 (v11_backup/index.html, same viewport)
//  - hit area grows with the size; old saves (size S / L) draw at the new size; console errors 0
//  - screenshots: decorating screen with charms; target screen with the background row; v11 / v12 side by side
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require(require('./pw-resolve.js'));

const ROOT = path.join(__dirname, '..');
const URL12 = 'file://' + path.join(ROOT, 'index.html');
const URL11 = 'file://' + path.join(ROOT, 'v11_backup', 'index.html');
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
const PLAN = [['topstar', 270, 92], ['ball', 228, 262], ['ball', 326, 384], ['ball', 192, 486], ['ball', 368, 604],
  ['star', 300, 196], ['bell', 204, 376], ['ribbon', 306, 300], ['candy', 392, 520], ['stocking', 160, 560],
  ['snowflake', 262, 446], ['gingerman', 300, 500], ['present', 246, 612], ['pinecone', 430, 660], ['reindeer', 120, 650]];
const EMPTY_ROOM = { v: 2, tree: 'classic', bg: 'room', lit: false, charms: [], wires: [], nextId: 1 };

async function openApp(browser, url, vp, errors, saved) {
  const context = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true });
  await context.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); }); // v14: as a browser without the save dialog (iPhone / Android / Safari / headless)
  const page = await context.newPage();
  if (errors) {
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errors.push('request ' + r.url()); });
  }
  await page.goto(url);
  await page.evaluate((o) => { localStorage.clear(); if (o) localStorage.setItem('my-xmas-tree.v1', JSON.stringify(o)); }, saved || null);
  await page.reload();
  await page.waitForTimeout(300);
  return page;
}
async function start(page) { // title → target screen → 決定
  const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.waitForFunction(() => !window.__app.titleOpen()); await page.waitForFunction(() => window.__app.targetsOpen());
  await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(200);
}
const openTargets = async (page) => { await page.click((await page.$('#btnBack')) ? '#btnBack' : '#btnTarget'); await page.waitForFunction(() => window.__app.targetsOpen()); await page.waitForTimeout(80); };
const go = async (page) => { await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(120); };
async function chooseTarget(page, t) { await openTargets(page); await page.click(`.tgBtn[data-target="${t}"]`); await go(page); }
const st = (page) => page.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
const viewInfo = (page, target) => page.evaluate((target) => {
  const v = window.__app.view(), stage = document.getElementById('stage'), base = stage.clientWidth / 540;
  const panel = document.getElementById('panel').offsetHeight, tEl = document.getElementById('top');
  const b = TreeCore.targetViewBox(target || TreeCore.targetOf(window.__app.state()));
  return { s: v.s, ratio: v.s / base, panel, free: stage.clientHeight - panel, topBar: tEl ? tEl.offsetHeight : 0,
    boxTop: v.oy + b.y0 * v.s, boxBot: v.oy + b.y1 * v.s, boxL: v.ox + 0 * v.s, cx: v.ox + 270 * v.s };
}, target);
async function tapLogical(page, x, y) {
  const p = await page.evaluate(([x, y]) => window.__app.toClient(x, y), [x, y]);
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(60);
}
async function decorate(page) {
  for (const [type, x, y] of PLAN) { await page.locator(`.tile[data-type="${type}"]`).click(); await tapLogical(page, x, y); }
  await page.locator('.tile[data-type="ball"]').click(); // deselect (no selection ring)
  await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(300);
}
// pixel diff done inside the page: snapshot the canvas, later return the CSS-px bounding box of what changed
const snap = (page) => page.evaluate(() => { const cv = document.getElementById('cv'); window.__snap = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; });
const diffBox = (page) => page.evaluate(() => {
  const cv = document.getElementById('cv'), w = cv.width, k = cv.width / cv.getBoundingClientRect().width;
  const a = window.__snap, b = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    if (d > 60) { const p = i / 4, x = p % w, y = (p - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k };
});
// on-screen size of one charm placed at (x, y) on the plain room background (no snow, lights off)
async function measureCharm(page, type, x, y) {
  await page.locator(`.tile[data-type="${type}"]`).click();
  await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(200);
  await snap(page);
  await tapLogical(page, x, y);
  await page.locator(`.tile[data-type="${type}"]`).click(); // deselect: no ring
  await page.waitForTimeout(250);
  const box = await diffBox(page);
  await page.click('#btnUndo'); await page.waitForTimeout(150);
  return box;
}
const pvHash = (page) => page.evaluate(() => {
  const cv = document.getElementById('tgPreview'), d = cv.getContext('2d').getImageData(0, 0, cv.width, Math.round(cv.height * 0.12)).data; // sky band (above every target)
  let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 13) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return { r: r / n | 0, g: g / n | 0, b: b / n | 0 };
});
// the same sky band of the plain background, drawn by the app's own function (reference)
const bgBand = (page, bg, photo) => page.evaluate(([bg, photo]) => {
  const c = document.createElement('canvas'); c.width = 540; c.height = 960; const g = c.getContext('2d');
  if (photo) TreeCore.drawPhotoBackdrop(g, bg); else TreeCore.drawBackground(g, bg);
  const d = g.getImageData(0, 0, 540, Math.round(960 * 0.12)).data;
  let r = 0, gg = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 13) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; } return { r: r / n | 0, g: gg / n | 0, b: b / n | 0 };
}, [bg, photo]);
const dist = (a, b) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
const rgb = (c) => `${c.r},${c.g},${c.b}`;
// a canvas pixel at logical (x, y) of the decorating screen, median of 3 samples (falling snow)
const scenePx = async (page, x, y) => {
  const one = () => page.evaluate(([x, y]) => {
    const cv = document.getElementById('cv'), r = cv.getBoundingClientRect(), p = window.__app.toClient(x, y), k = cv.width / r.width;
    const d = cv.getContext('2d').getImageData(Math.round((p.x - r.left) * k) - 2, Math.round((p.y - r.top) * k) - 2, 5, 5).data;
    let R = 0, G = 0, B = 0; for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; } return { r: R / 25 | 0, g: G / 25 | 0, b: B / 25 | 0 };
  }, [x, y]);
  const a = []; for (let i = 0; i < 3; i++) { a.push(await one()); if (i < 2) await page.waitForTimeout(120); }
  const m = (k) => a.map(c => c[k]).sort((p, q) => p - q)[1]; return { r: m('r'), g: m('g'), b: m('b') };
};
const bgPx = (page, bg, x, y) => page.evaluate(([bg, x, y]) => {
  const c = document.createElement('canvas'); c.width = 540; c.height = 960; const g = c.getContext('2d'); TreeCore.drawBackground(g, bg);
  const d = g.getImageData(x - 2, y - 2, 5, 5).data; let R = 0, G = 0, B = 0; for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; } return { r: R / 25 | 0, g: G / 25 | 0, b: B / 25 | 0 };
}, [bg, x, y]);

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  console.log('== W1. decorating screen: no top bar, no hint text, only 「‹ もどる」 (405x720) ==');
  const page = await openApp(browser, URL12, { width: 405, height: 720 }, errors);
  await start(page);
  const ui = await page.evaluate(() => {
    const st = document.getElementById('stage').getBoundingClientRect(), vis = (e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden';
    const outside = [...document.querySelectorAll('#stage > button, #stage > div')].filter(e => vis(e) && e.id !== 'panel' && !['targets', 'title', 'toast', 'notice', 'photoPick'].includes(e.id) && !e.classList.contains('modal'));
    const back = document.getElementById('btnBack').getBoundingClientRect();
    return { top: !!document.getElementById('top'), topbtn: document.querySelectorAll('.topbtn, #btnTarget, #btnBg').length,
      overScene: outside.map(e => e.id), backText: document.getElementById('btnBack').textContent,
      back: { l: back.left - st.left, t: back.top - st.top, w: back.width, h: back.height }, stageW: st.width };
  });
  check('no top bar and no 対象 / 背景 buttons on the decorating screen', !ui.top && ui.topbtn === 0, JSON.stringify(ui));
  check('the only controls over the scene are the small 「‹ もどる」 text button at the top-left (+ v15: the ♪ switch at the top-right)', ui.overScene.join(',') === 'btnBack,btnBgm' && ui.backText === '‹ もどる' &&
    ui.back.l < 12 && ui.back.t < 12 && ui.back.w < ui.stageW * 0.3 && ui.back.h <= 40, `${r1(ui.back.w)}x${r1(ui.back.h)}px at ${r1(ui.back.l)},${r1(ui.back.t)}`);
  // every text on the decorating screen is a button / tab / tile / colour name (no sentences)
  const texts = {};
  for (const mode of ['charm', 'wire']) {
    await page.click(`.tab[data-mode="${mode}"]`); await page.waitForTimeout(60);
    texts[mode] = await page.evaluate(() => {
      const out = [], w = document.createTreeWalker(document.getElementById('stage'), NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const el = n.parentElement, t = n.textContent.trim();
        if (!t || el.closest('#targets, #title, #toast, .modal, #notice') || el.offsetParent === null) continue;
        out.push({ t, ctl: !!el.closest('button, .lopt') }); // .lopt = a light-colour circle and its name
      }
      return out;
    });
  }
  const loose = Object.values(texts).flat().filter(x => !x.ctl);
  const allT = Object.values(texts).flat().map(x => x.t).join(' ');
  check('かざる / でんきせん: every visible text is a button / tab / tile / light-colour name (no hint / instruction text)', loose.length === 0, loose.map(x => x.t).join(' | ') || `${Object.values(texts).flat().length} texts`);
  check('…and none of the v11 sentences remain', !/横にスクロール|指でなぞ|ドラッグ|2本指|タップして/.test(allT), allT.slice(0, 80) + '…');
  await page.click('.tab[data-mode="charm"]');

  console.log('== W2. 削除 floats over the scene (panel height unchanged) ==');
  await page.locator('.tile[data-type="ball"]').click(); await tapLogical(page, 270, 450);
  const vA = await viewInfo(page);
  const del = await page.evaluate(() => {
    const st = document.getElementById('stage').getBoundingClientRect(), b = document.getElementById('btnDelCharm'), r = b.getBoundingClientRect(), p = document.getElementById('panel').getBoundingClientRect();
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { show: b.classList.contains('show'), inPanel: document.getElementById('panel').contains(b), right: st.right - r.right, gapAbovePanel: p.top - r.bottom, onTop: t === b, w: r.width, h: r.height, fs: parseFloat(getComputedStyle(b).fontSize) };
  });
  check('selecting a charm shows 削除 at the bottom-right of the scene, just above the panel (not inside it), tappable', del.show && !del.inPanel && del.right < 16 && del.gapAbovePanel >= 4 && del.gapAbovePanel < 24 && del.onTop && del.h >= 44 && del.fs >= 18,
    `${r1(del.w)}x${r1(del.h)}px, ${r1(del.right)}px from the right, ${r1(del.gapAbovePanel)}px above the panel`);
  await page.click('#btnDelCharm'); await page.waitForTimeout(80);
  const vB = await viewInfo(page);
  check('削除 removes the charm and hides itself; panel height and scene scale unchanged', (await st(page)).charms.length === 0 && !(await page.isVisible('#btnDelCharm')) && vA.panel === vB.panel && vA.s === vB.s, `panel ${vA.panel} / ${vB.panel}px`);

  console.log('== W3. target screen: background buttons under the preview ==');
  await openTargets(page);
  const lay = await page.evaluate(() => {
    const R = (id) => document.getElementById(id).getBoundingClientRect(), st = R('stage');
    const pv = R('tgPvWrap'), bgs = R('tgBgs'), list = R('tgList'), goB = R('tgGo');
    return { below: bgs.top >= pv.bottom - 0.5, beforeList: bgs.bottom <= list.top + 0.5, goBelow: goB.top >= list.bottom - 0.5, inside: goB.bottom <= st.bottom + 0.5,
      names: [...document.querySelectorAll('.bgBtn')].map(b => b.textContent), on: [...document.querySelectorAll('.bgBtn.on')].map(b => b.dataset.bg),
      h: Math.min(...[...document.querySelectorAll('.bgBtn')].map(b => b.getBoundingClientRect().height)), label: document.getElementById('tgBgLabel').textContent };
  });
  check('normal target: 4 background buttons 夜空/暖かい室内/雪景色/夕暮れ, the saved one (default 夜空) highlighted', lay.names.join('/') === '夜空/暖かい室内/雪景色/夕暮れ' && lay.on.join() === 'night', `${lay.names.join('/')} on=${lay.on}`);
  check('layout: preview → background row → target buttons → 決定, all inside the 9:16 screen', lay.below && lay.beforeList && lay.goBelow && lay.inside, JSON.stringify(lay));
  const bfs = await page.$$eval('.bgBtn', bs => Math.min(...bs.map(b => parseFloat(getComputedStyle(b).fontSize))));
  const clip = await page.$$eval('.bgBtn', bs => bs.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent));
  check('background buttons: >= 40px tall, text >= 13px, no name cut off', lay.h >= 40 && bfs >= 13 && clip.length === 0, `${r1(lay.h)}px / ${bfs}px` + (clip.length ? ' cut: ' + clip : ''));
  const pvNight = await pvHash(page);
  for (const bg of ['dusk', 'snow', 'room']) {
    await page.click(`.bgBtn[data-bg="${bg}"]`); await page.waitForTimeout(150);
    const pv = await pvHash(page), ref = await bgBand(page, bg, false);
    check(`choosing ${bg} updates the preview at once (sky band = that background), state not changed yet`, dist(pv, ref) < 30 && (await st(page)).bg === 'night', `${rgb(pv)} vs ${rgb(ref)}`);
  }
  check('…the preview really changed from 夜空', dist(await pvHash(page), pvNight) > 40);
  await page.click('.tgBtn[data-target="snowy"]'); await page.waitForTimeout(100);
  check('switching the target keeps the chosen background (暖かい室内 still highlighted)', (await page.$$eval('.bgBtn.on', bs => bs.map(b => b.dataset.bg).join())) === 'room');
  await page.click('.bgBtn[data-bg="dusk"]');
  await go(page);
  let s = await st(page);
  check('決定 → decorating screen with the chosen target and background (雪化粧 + 夕暮れ)', s.tree === 'snowy' && s.bg === 'dusk', `${s.tree} ${s.bg}`);
  const scDusk = await scenePx(page, 40, 140), refDusk = await bgPx(page, 'dusk', 40, 140);
  check('the decorating screen shows 夕暮れ (pixel in the sky = the 夕暮れ background)', dist(scDusk, refDusk) < 40, `${rgb(scDusk)} vs ${rgb(refDusk)}`);
  await openTargets(page);
  check('opening the target screen again highlights the saved background (夕暮れ)', (await page.$$eval('.bgBtn.on', bs => bs.map(b => b.dataset.bg).join())) === 'dusk');
  await page.click('.bgBtn[data-bg="snow"]'); await go(page);
  const scSnow = await scenePx(page, 40, 140), refSnow = await bgPx(page, 'snow', 40, 140);
  check('雪景色 chosen → decorating screen shows 雪景色', (await st(page)).bg === 'snow' && dist(scSnow, refSnow) < 40, `${rgb(scSnow)} vs ${rgb(refSnow)}`);
  await page.waitForTimeout(400);
  await page.reload(); await page.waitForTimeout(300); await start(page);
  check('after reload the saved background is kept (雪景色) and re-opens highlighted', (await st(page)).bg === 'snow' &&
    (await (async () => { await openTargets(page); const on = await page.$$eval('.bgBtn.on', bs => bs.map(b => b.dataset.bg).join()); await go(page); return on; })()) === 'snow');

  console.log('== W4. photo target: its own 3 backgrounds ==');
  const img = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#2a7fd8'; g.fillRect(0, 0, 600, 800); return c.toDataURL('image/png'); });
  await openTargets(page);
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click('.tgBtn[data-target="photo"]')]);
  await fc.setFiles({ name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(img.split(',')[1], 'base64') });
  await page.waitForFunction(() => !document.getElementById('tgGo').disabled, null, { timeout: 5000 });
  const tov = await page.evaluate(() => { const t = document.getElementById('toast'), a = t.getBoundingClientRect(), b = document.getElementById('tgBgs').getBoundingClientRect(), l = document.getElementById('tgList').getBoundingClientRect();
    return { show: t.classList.contains('show'), text: t.textContent, clear: a.bottom <= b.top + 0.5 || a.top >= l.bottom }; });
  check('the photo-loaded toast on the target screen does not cover the background / target buttons', tov.show && tov.clear, JSON.stringify(tov));
  const phNames = await page.$$eval('.bgBtn', bs => bs.map(b => b.textContent).join('/')), phOn = await page.$$eval('.bgBtn.on', bs => bs.map(b => b.dataset.bg).join());
  check('画像アップロード: 3 background buttons 雪景色/夜景/夕暮れ, its own saved value (雪景色) highlighted', phNames === '雪景色/夜景/夕暮れ' && phOn === 'snow', `${phNames} on=${phOn}`);
  await page.click('.bgBtn[data-bg="night"]'); await page.waitForTimeout(150);
  const pvPh = await pvHash(page), refPh = await bgBand(page, 'night', true);
  check('choosing 夜景 updates the photo preview at once', dist(pvPh, refPh) < 30, `${rgb(pvPh)} vs ${rgb(refPh)}`);
  await go(page);
  s = await st(page);
  check('決定 → photo mode with 夜景; the tree background (雪景色) is untouched', s.scene === 'photo' && s.photoBg === 'night' && s.bg === 'snow', `${s.scene} photoBg=${s.photoBg} bg=${s.bg}`);
  await openTargets(page); await page.click('.tgBtn[data-target="classic"]'); await page.waitForTimeout(80);
  check('back to a tree on the target screen: the 4 tree backgrounds return with 雪景色 highlighted', (await page.$$eval('.bgBtn', bs => bs.length)) === 4 && (await page.$$eval('.bgBtn.on', bs => bs.map(b => b.dataset.bg).join())) === 'snow');
  await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, 'ux-v12-02-targets-bg.png') }); console.log('  [shot] screenshots/ux-v12-02-targets-bg.png');
  await go(page);
  check('…決定: tree mode, background 雪景色, photo background 夜景 kept', (await st(page)).scene === 'tree' && (await st(page)).bg === 'snow' && (await st(page)).photoBg === 'night');

  if (fs.existsSync(path.join(ROOT, 'v11_backup', 'index.html'))) {
    console.log('== W5. scene scale vs v11 (measured, 405x720) ==');
    const v11page = await openApp(browser, URL11, { width: 405, height: 720 }, null);
    await start(v11page);
    const m = { v11: {}, v12: {} };
    for (const [name, pg] of [['v11', v11page], ['v12', page]]) {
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
    const backBox = await page.evaluate(() => { const st = document.getElementById('stage').getBoundingClientRect(), r = document.getElementById('btnBack').getBoundingClientRect(); return { r: r.right - st.left, b: r.bottom - st.top }; });
    for (const t of TARGETS) {
      const a = m.v11[t].charm, b = m.v12[t].charm, bw = m.v12[t].wire;
      check(`${t}: scene clearly bigger than v11 (かざる ${r3(a.ratio)}× → ${r3(b.ratio)}×, でんきせん ${r3(m.v11[t].wire.ratio)}× → ${r3(bw.ratio)}×)`,
        (b.ratio > a.ratio + 0.1 || b.ratio >= 1 - 1e-9) && (bw.ratio > m.v11[t].wire.ratio + 0.1 || bw.ratio >= 1 - 1e-9) && b.ratio > a.ratio && bw.ratio > m.v11[t].wire.ratio);
      check(`${t}: whole target on screen, above the panel, both tabs`, [b, bw].every(v => v.boxTop >= -0.5 && v.boxBot <= v.free + 0.5 && v.ratio <= 1 + 1e-9),
        `かざる ${r1(b.boxTop)}..${r1(b.boxBot)} / free 0..${b.free}; でんきせん ${r1(bw.boxTop)}..${r1(bw.boxBot)} / 0..${bw.free}`);
    }
    const ts = await page.evaluate(() => { const v = window.__app.view(); return v.oy + (96 - TreeCore.charmRadius({ type: 'topstar' })) * v.s; });
    check('a トップ星 at the tree tip (y=96) is fully on screen at the new size', ts >= 0, `top edge ${r1(ts)}px`);
    check('「‹ もどる」 stays clear of the tree top (top star is at the centre, the button at the left)', m.v12.classic.charm.cx - 30 > backBox.r, `button right edge ${r1(backBox.r)}px, tree centre ${r1(m.v12.classic.charm.cx)}px`);
    console.log(`  (info) 405x720 tree scale: v10 0.638× → v11 ${r3(m.v11.classic.charm.ratio)}× → v12 ${r3(m.v12.classic.charm.ratio)}× (かざる); でんきせん ${r3(m.v12.classic.wire.ratio)}×; panel ${m.v11.classic.charm.panel} → ${m.v12.classic.charm.panel}px`);

    console.log('== W6. placed charm size vs v11 (pixels measured on screen) and hit area ==');
    const roomV11 = await openApp(browser, URL11, { width: 405, height: 720 }, null, EMPTY_ROOM); await start(roomV11);
    const roomV12 = await openApp(browser, URL12, { width: 405, height: 720 }, errors, EMPTY_ROOM); await start(roomV12);
    const sizes = {};
    for (const type of ['ball', 'star', 'present', 'topstar']) {
      const [x, y] = type === 'topstar' ? [270, 92] : [270, 460];
      const a = await measureCharm(roomV11, type, x, y), b = await measureCharm(roomV12, type, x, y);
      sizes[type] = { a, b, screen: b.w / a.w, scene: (b.w / m.v12.classic.charm.s) / (a.w / m.v11.classic.charm.s) };
    }
    for (const [type, z] of Object.entries(sizes)) {
      check(`${type}: drawn bigger on screen than v11 (${r1(z.a.w)}x${r1(z.a.h)} → ${r1(z.b.w)}x${r1(z.b.h)}px = ${r3(z.screen)}×; relative to the tree ${r3(z.scene)}×)`,
        z.screen > 1.4 && z.scene > 1.25 && z.scene < 1.55);
    }
    const hit = await roomV12.evaluate(() => TreeCore.charmRadius({ type: 'ball' }) * 1.15 + 4);
    await roomV12.locator('.tile[data-type="ball"]').click(); await tapLogical(roomV12, 270, 460);
    await roomV12.locator('.tile[data-type="ball"]').click(); // deselect
    await tapLogical(roomV12, 270 + 31, 460); // 31 units away: outside the v11 reach (19*1.15+4 = 25.85), inside v12 (34.59)
    s = await st(roomV12);
    check(`hit area follows the size: a tap 31 units from the centre grabs the ball (v12 reach ${r1(hit)}, v11 25.9)`,
      s.charms.length === 1 && (await roomV12.evaluate(() => window.__app.ui.selectedId)) === s.charms[0].id, `${s.charms.length} charms`);
    // drag from the edge of the grab area moves the charm
    const p0 = await roomV12.evaluate(() => window.__app.toClient(270 + 30, 460)), p1 = await roomV12.evaluate(() => window.__app.toClient(270 + 30, 520));
    await roomV12.mouse.move(p0.x, p0.y); await roomV12.mouse.down(); await roomV12.mouse.move(p1.x, p1.y, { steps: 6 }); await roomV12.mouse.up(); await roomV12.waitForTimeout(80);
    s = await st(roomV12);
    check('dragging from the edge of the bigger grab area moves the charm', s.charms.length === 1 && Math.abs(s.charms[0].y - 520) < 2, `y=${s.charms[0].y}`);
    await roomV11.context().close();

    // old save: S and L charms are drawn at the same new size
    const oldSave = { ...EMPTY_ROOM, charms: [{ id: 1, type: 'ball', color: 'red', size: 'S', x: 180, y: 520 }, { id: 2, type: 'ball', color: 'red', size: 'L', x: 360, y: 520 }], nextId: 3 };
    const oldPg = await openApp(browser, URL12, { width: 405, height: 720 }, errors, oldSave); await start(oldPg);
    const half = await oldPg.evaluate(() => {
      const cv = document.getElementById('cv'), g = cv.getContext('2d'), r = cv.getBoundingClientRect(), k = cv.width / r.width;
      // width of the red run through each ball's centre row
      const run = (x, y) => { const p = window.__app.toClient(x, y), py = Math.round((p.y - r.top) * k), px = Math.round((p.x - r.left) * k), d = g.getImageData(0, py, cv.width, 1).data;
        const red = (i) => d[i * 4] > 150 && d[i * 4 + 1] < 90 && d[i * 4 + 2] < 90; let a = px, b = px; while (a > 0 && red(a - 1)) a--; while (b < cv.width - 1 && red(b + 1)) b++; return (b - a + 1) / k; };
      return { S: run(180, 520), L: run(360, 520) };
    });
    const st12 = await st(oldPg);
    check('old save: size S and L balls are drawn at the same new size (size field kept in the data, not used for drawing)',
      Math.abs(half.S - half.L) <= 1.5 && half.S > 8 && st12.charms.map(c => c.size).join() === 'S,L', `S ${r1(half.S)}px / L ${r1(half.L)}px wide (red core of the ball)`);
    const ex = await oldPg.evaluate(() => { const c = TreeCore.renderExport(window.__app.state(), (w, h) => { const x = document.createElement('canvas'); x.width = w; x.height = h; return x; }, null);
      const g = c.getContext('2d'), k = 2, run = (x, y) => { const d = g.getImageData(0, y * k, c.width, 1).data, red = (i) => d[i * 4] > 150 && d[i * 4 + 1] < 90 && d[i * 4 + 2] < 90; let a = x * k, b = x * k; while (a > 0 && red(a - 1)) a--; while (b < c.width - 1 && red(b + 1)) b++; return (b - a + 1) / k; };
      return { w: c.width, S: run(180, 520), L: run(360, 520) }; });
    check('export (1080x1920) draws the old S / L charms at one size too', ex.w === 1080 && Math.abs(ex.S - ex.L) <= 1.5 && ex.S > 8, `S ${r1(ex.S)} / L ${r1(ex.L)} logical px (red core)`);
    await oldPg.context().close();
    await roomV12.context().close();

    console.log('== W7. screenshots: decorating screen with charms, v11 / v12 side by side ==');
    await chooseTarget(page, 'classic'); await page.click('.tab[data-mode="charm"]');
    await page.evaluate(() => { const s = window.__app.state(); s.charms.length = 0; s.wires.length = 0; window.__app.refreshUI(); });
    await decorate(page);
    await page.evaluate(() => { document.getElementById('charmList').scrollLeft = 0; });
    // select one charm so the floating 削除 is visible in the screenshot
    await tapLogical(page, 326, 384); await page.waitForTimeout(150);
    const shot12 = path.join(OUT, 'ux-v12-01-kazaru.png');
    await page.screenshot({ path: shot12 }); console.log('  [shot] screenshots/ux-v12-01-kazaru.png');
    const n12 = (await st(page)).charms.length;
    check('screenshot: 15 charms on the tree, 削除 showing for the selected one', n12 === 15 && (await page.isVisible('#btnDelCharm')), `${n12} charms`);
    await page.locator('.tile[data-type="ball"]').click(); await page.waitForTimeout(200);
    await v11page.evaluate(() => { const s = window.__app.state(); s.charms.length = 0; s.wires.length = 0; });
    await decorate(v11page);
    const buf11 = await v11page.screenshot(), buf12 = await page.screenshot();
    const cmp = await browser.newPage({ viewport: { width: 860, height: 800 } });
    await cmp.setContent(`<body style="margin:0;background:#222;font:600 18px system-ui,sans-serif;color:#fff;display:flex;gap:20px;padding:10px">
      <div><div style="height:30px">v11（シーン約${r3(m.v11.classic.charm.ratio)}倍）</div><img style="width:405px" src="data:image/png;base64,${buf11.toString('base64')}"></div>
      <div><div style="height:30px">v12（シーン約${r3(m.v12.classic.charm.ratio)}倍・チャーム1.4倍）</div><img style="width:405px" src="data:image/png;base64,${buf12.toString('base64')}"></div></body>`);
    await cmp.waitForTimeout(200);
    await cmp.screenshot({ path: path.join(OUT, 'ux-v12-03-compare-v11.png') }); console.log('  [shot] screenshots/ux-v12-03-compare-v11.png');
    await cmp.close();
  } else {
    console.log('  SKIP W5-W7: v11_backup/index.html が無いため v11 との比較を省略');
  }

  console.log('== W8. narrower phone (360x640) ==');
  await page.setViewportSize({ width: 360, height: 640 }); await page.waitForTimeout(300);
  const nv = await viewInfo(page);
  check(`360x640: tree fully on screen above the panel (${r3(nv.ratio)}×)`, nv.boxTop >= -0.5 && nv.boxBot <= nv.free + 0.5 && nv.ratio > 0.85);
  await openTargets(page);
  const nl = await page.evaluate(() => {
    const R = (id) => document.getElementById(id).getBoundingClientRect(), st = R('stage');
    return { inside: R('tgGo').bottom <= st.bottom + 0.5, order: R('tgBgs').top >= R('tgPvWrap').bottom - 0.5 && R('tgList').top >= R('tgBgs').bottom - 0.5 && R('tgGo').top >= R('tgList').bottom - 0.5,
      fs: Math.min(...[...document.querySelectorAll('.bgBtn')].map(b => parseFloat(getComputedStyle(b).fontSize))) };
  });
  const clip2 = await page.$$eval('.bgBtn', bs => bs.filter(b => b.scrollWidth > b.clientWidth + 1).length);
  check('360x640: target screen still fits (preview → backgrounds → targets → 決定), background text >= 13px, not cut off', nl.inside && nl.order && nl.fs >= 13 && clip2 === 0, JSON.stringify(nl));
  await go(page);

  console.log('== W9. hygiene ==');
  check('console errors 0 (and no network requests)', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
