// v8 (SPEC_v8_TARGETS.md): target screen (対象選択) + new targets 雪だるま / トナカイ / 盆栽（松）.
// Playwright, headless Chromium. Run: node tests/targets.pw.js
//  - title → 「はじめる」 → target screen; 7 buttons in the spec order; each button switches the live preview
//  - 決定 → decorating screen; 「対象」 in the top bar returns to the target screen
//  - snowman / reindeer / bonsai: charms land only inside the silhouette (対象内), refused outside; wires + lit
//    (one screenshot per figure), decorations kept per target (also after a reload)
//  - 画像アップロード: select → file chooser → preview → 決定 → photo mode (決定 disabled until a photo is loaded)
//  - v7 save migrated on screen; export of a figure = 1080x1920; no console errors, no network requests
// Test images are generated in the page (canvas → data URL); no external files.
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

const NAMES = ['ツリー（クラシック）', 'ツリー（雪化粧）', '白ツリー', '雪だるま', 'トナカイ', '盆栽（松）', '画像アップロード'];
const IDS = ['classic', 'snowy', 'white', 'snowman', 'reindeer', 'bonsai', 'photo'];

// Per figure: background, charms placed inside the silhouette, taps outside (must be refused), wires, refusal hint
const FIG = {
  snowman: {
    bg: 'night', hint: '雪だるまの上をタップして飾ってね',
    inside: [['ball', 'red', 'M', 210, 560], ['ball', 'gold', 'L', 330, 620], ['star', 'gold', 'M', 230, 400], ['bell', 'gold', 'M', 335, 515],
      ['ribbon', 'red', 'M', 250, 252], ['snowflake', 'silver', 'M', 180, 640], ['present', 'blue', 'M', 360, 680]],
    outside: [[50, 418], [40, 260], [480, 700]], // arm tip, sky, ground (v10: sky spot moved into the fitted view)
    wires: [['colorful', [[140, 520], [200, 556], [270, 572], [340, 556], [400, 520]]], ['warm', [[176, 668], [226, 696], [270, 704], [314, 696], [364, 668]]]]
  },
  reindeer: {
    bg: 'dusk', hint: 'トナカイの体か頭の上をタップして飾ってね',
    inside: [['ball', 'red', 'M', 300, 455], ['ball', 'gold', 'M', 380, 485], ['star', 'gold', 'M', 250, 500], ['bell', 'gold', 'S', 175, 318],
      ['ribbon', 'green', 'M', 205, 395], ['present', 'pink', 'M', 425, 450]],
    outside: [[230, 112], [214, 650], [480, 150]], // antler tip, leg, sky
    wires: [['colorful', [[190, 420], [260, 400], [330, 394], [400, 400], [460, 422]]], ['warm', [[200, 520], [280, 546], [360, 548], [440, 520]]]]
  },
  bonsai: {
    bg: 'room', hint: '盆栽の葉か鉢の上をタップして飾ってね',
    inside: [['star', 'gold', 'M', 268, 205], ['ball', 'red', 'M', 120, 322], ['ball', 'blue', 'M', 405, 392], ['ball', 'pink', 'M', 162, 482],
      ['bell', 'gold', 'S', 380, 526], ['present', 'red', 'M', 270, 700]],
    outside: [[262, 600], [500, 200], [40, 700]], // bare trunk, sky, beside the pot (v10: sky spot moved into the fitted view)
    wires: [['colorful', [[184, 238], [236, 252], [300, 252], [352, 236]]], ['warm', [[290, 410], [340, 422], [400, 422], [468, 406]]], ['gold', [[78, 498], [150, 510], [232, 494]]]]
  }
};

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
  // v10: the decorating screen draws the scene fitted above the bigger panel (per target) -> map via the app's view
  let V = { s: box.width / 540, ox: 0, oy: 0 };
  const P = (x, y) => ({ x: box.x + V.ox + x * V.s, y: box.y + V.oy + y * V.s });
  const tap = async (x, y) => { const p = P(x, y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(70); };
  const drag = async (pts) => {
    const a = P(pts[0][0], pts[0][1]); await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (const [x, y] of pts.slice(1)) { const q = P(x, y); await page.mouse.move(q.x, q.y, { steps: 8 }); }
    await page.mouse.up(); await page.waitForTimeout(80);
  };
  const st = () => page.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
  const target = () => page.evaluate(() => TreeCore.targetOf(window.__app.state()));
  const shot = async (name) => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, name) }); console.log('  [shot] screenshots/' + name); };
  const tapStart = async () => { const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForFunction(() => !window.__app.titleOpen()); await page.waitForTimeout(80); };
  const targetsOpen = () => page.evaluate(() => window.__app.targetsOpen());
  const go = async () => { await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(80); V = await page.evaluate(() => window.__app.view()); };
  const openTargets = async () => { await page.click('#btnBack'); await page.waitForFunction(() => window.__app.targetsOpen()); await page.waitForTimeout(60); };
  const selectBtn = async (id) => { await page.click(`.tgBtn[data-target="${id}"]`); await page.waitForTimeout(120); };
  const toastText = () => page.textContent('#toast');
  const covers = (sel) => page.evaluate((sel) => { // is the element really on top (hit-testable) at its centre?
    const el = document.querySelector(sel), r = el.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!t && (t === el || el.contains(t));
  }, sel);
  // v10: snow can no longer be switched off, so a pixel is the per-channel median of 3 samples 120ms apart
  // (a falling flake covers a spot in at most one of them)
  const median3 = async (fn) => { const a = []; for (let i = 0; i < 3; i++) { a.push(await fn()); if (i < 2) await page.waitForTimeout(120); }
    const m = (k) => a.map(c => c[k]).sort((p, q) => p - q)[1]; return { r: m('r'), g: m('g'), b: m('b') }; };
  const px = (x, y) => median3(() => page.evaluate(([x, y]) => {
    const cv = document.getElementById('cv'), v = window.__app.view(), dpr = cv.width / cv.getBoundingClientRect().width;
    const d = cv.getContext('2d').getImageData(Math.round((v.ox + x * v.s) * dpr) - 2, Math.round((v.oy + y * v.s) * dpr) - 2, 5, 5).data;
    let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: g / n | 0, b: b / n | 0 };
  }, [x, y]));
  const pvPx = (x, y) => median3(() => page.evaluate(([x, y]) => {
    const cv = document.getElementById('tgPreview'), k = cv.width / 540, d = cv.getContext('2d').getImageData(Math.round(x * k) - 2, Math.round(y * k) - 2, 5, 5).data;
    let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: g / n | 0, b: b / n | 0 };
  }, [x, y]));
  const pvHash = () => page.evaluate(() => { // coarse fingerprint of the preview image
    const cv = document.getElementById('tgPreview'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let h = 0; for (let i = 0; i < d.length; i += 4 * 97) h = (h * 31 + (d[i] >> 3) + (d[i + 1] >> 3) * 7 + (d[i + 2] >> 3) * 13) >>> 0; return h;
  });
  // reference pixel of the plain background at screen scale (what you would see without the figure)
  const bgRef = (bg, x, y) => page.evaluate(([bg, x, y]) => {
    const cv = document.getElementById('cv'), k = window.__app.view().s * cv.width / cv.getBoundingClientRect().width, c = document.createElement('canvas'); c.width = Math.round(540 * k); c.height = Math.round(960 * k);
    const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); TreeCore.drawBackground(g, bg);
    const d = g.getImageData(Math.round(x * k) - 2, Math.round(y * k) - 2, 5, 5).data;
    let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return { r: r / n | 0, g: gg / n | 0, b: b / n | 0 };
  }, [bg, x, y]);
  // v12: the background is chosen on the target screen (「‹ もどる」 → background button → 決定)
  const setBg = async (bg) => { await openTargets(); await page.click(`.bgBtn[data-bg="${bg}"]`); await go(); };

  console.log('== V1. title → 「はじめる」 → target screen ==');
  check('title is up on load, target screen not yet', (await page.evaluate(() => window.__app.titleOpen())) && !(await targetsOpen()));
  await tapStart();
  await page.waitForTimeout(500);
  const sb = await page.locator('#stage').boundingBox(), tb = await page.locator('#targets').boundingBox();
  check('target screen is shown and covers the whole 9:16 stage', (await targetsOpen()) && (await page.isVisible('#targets')) &&
    Math.abs(sb.x - tb.x) < 1 && Math.abs(sb.y - tb.y) < 1 && Math.abs(sb.width - tb.width) < 1 && Math.abs(sb.height - tb.height) < 1);
  check('title is gone; the target screen is on top (決定 hit-testable), decorating panel is underneath', !(await page.isVisible('#title')) && (await covers('#tgGo')) && !(await covers('#btnExport')));
  const btns = await page.$$eval('.tgBtn', bs => bs.map(b => ({ id: b.dataset.target, text: b.textContent.trim(), w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height })));
  check('7 target buttons in the spec order with the spec names', btns.length === 7 && btns.map(b => b.text).join('|') === NAMES.join('|') && btns.map(b => b.id).join('|') === IDS.join('|'), btns.map(b => b.text).join(' / '));
  check('buttons are touch-sized (≥ 44px tall) and all inside the stage', btns.every(b => b.h >= 44) && (await page.$$eval('.tgBtn', (bs) => { const s = document.getElementById('stage').getBoundingClientRect(); return bs.every(b => { const r = b.getBoundingClientRect(); return r.left >= s.left && r.right <= s.right && r.bottom <= s.bottom; }); })));
  check('first launch: current target (ツリー（クラシック）) pre-selected, name shown, 決定 enabled',
    (await page.evaluate(() => window.__app.targetSel())) === 'classic' && (await page.textContent('#tgName')) === 'ツリー（クラシック）' && !(await page.isDisabled('#tgGo')) &&
    (await page.$eval('.tgBtn[data-target="classic"]', b => b.classList.contains('on'))));
  const pvBox = await page.locator('#tgPreview').boundingBox();
  check('preview is a 9:16 canvas', Math.abs(pvBox.width / pvBox.height - 9 / 16) < 0.01, `${pvBox.width.toFixed(0)}x${pvBox.height.toFixed(0)}`);
  await shot('targets-v8-01-select-preview.png');

  console.log('== V2. each button switches the preview ==');
  const hashes = {};
  for (const id of IDS) {
    if (id === 'photo') {
      const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), selectBtn(id)]);
      check('画像アップロード opens the file chooser (image/*, single)', !fc.isMultiple() && (await page.getAttribute('#photoInput', 'accept')) === 'image/*');
      await page.waitForTimeout(150);
    } else await selectBtn(id);
    hashes[id] = await pvHash();
    const on = await page.$$eval('.tgBtn.on', bs => bs.map(b => b.dataset.target));
    check(`select ${id}: highlighted alone, name 「${NAMES[IDS.indexOf(id)]}」`, on.length === 1 && on[0] === id && (await page.textContent('#tgName')) === NAMES[IDS.indexOf(id)]);
  }
  check('7 different previews (one per target)', new Set(Object.values(hashes)).size === 7, JSON.stringify(hashes));
  check('画像アップロード without a photo: preview says 「写真をえらんでね」, 決定 disabled, state unchanged',
    (await page.textContent('#tgPvMsg')) === '写真をえらんでね' && (await page.isDisabled('#tgGo')) && (await target()) === 'classic');
  await selectBtn('classic');
  check('choosing a target only changes the preview (state still ツリー（クラシック）), 決定 enabled again', (await target()) === 'classic' && !(await page.isDisabled('#tgGo')));

  console.log('== V3. 決定 → decorating screen; 「‹ もどる」 → back to the target screen ==');
  await go();
  check('決定 → target screen closed, decorating panel usable, 「‹ もどる」 over the scene (v12: no top bar)', !(await targetsOpen()) && (await covers('#btnExport')) && (await covers('#btnBack')) && (await page.textContent('#btnBack')) === '‹ もどる' && (await page.$('#top')) === null,
    await page.textContent('#btnBack'));
  check('the old 「ツリー」 switch is gone; no 写真 button in the decorating screen (v10: none at all)', (await page.$('#btnTree')) === null && (await page.$('#btnPhoto')) === null);
  await openTargets();
  check('「対象」 → target screen again, current target pre-selected', (await targetsOpen()) && (await page.evaluate(() => window.__app.targetSel())) === 'classic');
  // a figure-specific spot shows the figure's colours (median of 3 samples, so falling snow does not matter)
  await selectBtn('snowman'); const pS = [await pvPx(205, 610), await pvPx(310, 300)]; // body + head, away from the coal buttons / face
  await selectBtn('reindeer'); const pR = [await pvPx(330, 450), await pvPx(150, 300)];
  await selectBtn('bonsai'); const pB = [await pvPx(268, 222), await pvPx(380, 392)];
  check('preview draws the real figures: snowman body white, reindeer body/head brown, bonsai pads green',
    pS.every(c => c.r > 200 && c.g > 200 && c.b > 200) && pR.every(c => c.r > c.b + 40 && c.r > 100) && pB.every(c => c.g > c.r + 15 && c.g > c.b),
    [...pS, ...pR, ...pB].map(rgb).join(' / '));
  await selectBtn('classic'); await go();

  console.log('== V4. figures: charms inside the silhouette only, wires, lit ==');
  const counts = {};
  for (const fig of ['snowman', 'reindeer', 'bonsai']) {
    const F = FIG[fig];
    await openTargets(); await selectBtn(fig); await go();
    check(`${fig}: 決定 → active target is ${fig}, starts empty`, (await target()) === fig && (await st()).charms.length === 0 && (await toastText()) === NAMES[IDS.indexOf(fig)] + 'をかざろう');
    await setBg(F.bg);
    await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
    await page.waitForTimeout(150);
    // what you see is what accepts: every accepted spot shows the figure (not the bare background)
    const seen = []; for (const c of F.inside) { const a = await px(c[3], c[4]), b = await bgRef(F.bg, c[3], c[4]); seen.push(dist(a, b)); }
    check(`${fig}: every spot used below is drawn by the figure (pixel ≠ plain ${F.bg} background)`, seen.every(d => d > 30), seen.map(d => d.toFixed(0)).join(','));
    for (const [x, y] of F.outside) {
      const before = (await st()).charms.length;
      await tap(x, y);
      check(`${fig}: tap outside at (${x},${y}) is refused with a hint`, (await st()).charms.length === before && (await toastText()) === F.hint, await toastText());
    }
    for (const [type, color, size, x, y] of F.inside) {
      await page.click(`.tile[data-type="${type}"]`);
      // v11: no colour circles (fixed colour per charm type)
      void size; // v10: no size selection (standard size)
      await tap(x, y);
    }
    let s = await st();
    check(`${fig}: all ${F.inside.length} charms inside the silhouette were placed`, s.charms.length === F.inside.length &&
      s.charms.every((c, i) => Math.abs(c.x - F.inside[i][3]) < 2 && Math.abs(c.y - F.inside[i][4]) < 2), `charms=${s.charms.length}`);
    const inZone = await page.evaluate(([fig, pts]) => pts.map(([x, y]) => TreeCore.isOnTarget(fig, x, y)), [fig, F.inside.map(c => [c[3], c[4]]).concat(F.outside)]);
    check(`${fig}: core 対象内 test agrees (inside spots true, outside spots false)`, inZone.slice(0, F.inside.length).every(Boolean) && inZone.slice(F.inside.length).every(v => !v));
    await page.click('.tab[data-mode="wire"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
    for (const [color, pts] of F.wires) { await page.click(`.lsw[data-color="${color}"]`); await drag(pts); }
    await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
    await page.click(`.tile[data-type="ball"]`); // deselect (no dashed selection ring in the shot)
    s = await st();
    check(`${fig}: ${F.wires.length} wires drawn, lit ON`, s.wires.length === F.wires.length && s.lit === true);
    const b0 = await page.evaluate(() => TreeCore.placeBulbs(window.__app.state().wires[0].points)[2]);
    await page.waitForTimeout(150);
    const onPx = await px(b0.x, b0.y);
    await page.click('#btnLit'); await page.waitForTimeout(150);
    const offPx = await px(b0.x, b0.y);
    await page.click('#btnLit'); await page.waitForTimeout(100);
    const lum = (c) => c.r + c.g + c.b;
    check(`${fig}: a bulb is bright when lit and dark when off`, lum(onPx) > 550 && lum(onPx) - lum(offPx) > 150, `ON ${rgb(onPx)} OFF ${rgb(offPx)}`);
    await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 4000 }).catch(() => {}); // hint toast faded
    await page.waitForTimeout(400);
    await shot(`targets-v8-0${2 + ['snowman', 'reindeer', 'bonsai'].indexOf(fig)}-${fig}-decorated-lit.png`);
    counts[fig] = [s.charms.length, s.wires.length];
  }

  console.log('== V5. decorations are kept per target ==');
  await openTargets(); await selectBtn('classic'); await go();
  check('ツリー（クラシック） is still empty (figures\' decorations did not leak)', (await st()).charms.length === 0 && (await st()).wires.length === 0);
  await page.click('.tile[data-type="ball"]'); await tap(270, 400);
  for (const fig of ['snowman', 'reindeer', 'bonsai']) {
    await openTargets(); await selectBtn(fig);
    const h1 = await pvHash();
    await go();
    const s = await st();
    check(`back to ${fig}: its ${counts[fig][0]} charms / ${counts[fig][1]} wires are back`, s.charms.length === counts[fig][0] && s.wires.length === counts[fig][1]);
    void h1;
  }
  await openTargets(); await selectBtn('classic'); await go();
  check('ツリー（クラシック） kept its own 1 charm', (await st()).charms.length === 1);
  const saved = await page.evaluate(() => new Promise(r => setTimeout(() => r(JSON.parse(localStorage.getItem(TreeCore.STORAGE_KEY))), 500)));
  check('autosave holds every target (active in charms, others in decos)', saved.tree === 'classic' && saved.charms.length === 1 &&
    ['snowman', 'reindeer', 'bonsai'].every(f => saved.decos[f] && saved.decos[f].charms.length === counts[f][0] && saved.decos[f].wires.length === counts[f][1]));
  await page.reload(); await page.waitForTimeout(400);
  await tapStart();
  check('after reload: title → target screen again, last target pre-selected', (await targetsOpen()) && (await page.evaluate(() => window.__app.targetSel())) === 'classic');
  const empty = await page.evaluate(() => { const s = window.__app.state(); return TreeCore.decoOf(s, 'snowman').charms.length; });
  await selectBtn('snowman');
  await page.waitForTimeout(200);
  const decoPx = await pvPx(210, 560); // red ball on the snowman, visible in the preview
  check('after reload: snowman decorations restored and shown in its preview (red ball)', empty === counts.snowman[0] && decoPx.r > decoPx.g + 60, rgb(decoPx));
  await shot('targets-v8-05-select-preview-decorated.png');
  await go();
  check('after reload: 決定 → snowman with its decorations', (await target()) === 'snowman' && (await st()).charms.length === counts.snowman[0]);

  console.log('== V6. export a figure ==');
  const want = (await page.evaluate(() => TreeCore.exportAnimates(window.__app.state())) ? 'GIF' : 'PNG'); // v14
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]); // v10: 画像にする
  const dlPath = path.join(OUT, 'targets-v8-export-snowman-1080x1920.' + want.toLowerCase());
  await dl.saveAs(dlPath);
  const sz = pngSize(fs.readFileSync(dlPath));
  check(`snowman export: ${want} 1080x1920`, sz.sig === want && sz.w === 1080 && sz.h === 1920, `${sz.w}x${sz.h}`);
  await page.waitForSelector('#previewModal.show'); await page.click('#pvClose');

  console.log('== V7. 画像アップロード: select → preview → 決定 → photo mode ==');
  const img = Buffer.from((await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d');
    g.fillStyle = '#1f8a8a'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#ff8c1a'; g.beginPath(); g.arc(400, 300, 150, 0, Math.PI * 2); g.fill();
    return c.toDataURL('image/png');
  })).split(',')[1], 'base64');
  const bad = { name: 'x.heic', mimeType: 'image/heic', buffer: Buffer.from('not-an-image') };
  await openTargets();
  let [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), selectBtn('photo')]);
  await fc.setFiles(bad);
  await page.waitForSelector('#notice.show', { timeout: 8000 });
  check('undecodable file: notice shown above the target screen, 決定 stays disabled', (await covers('#notice')) && (await page.isDisabled('#tgGo')) &&
    (await page.textContent('#notice')) === 'この画像は読み込めませんでした。スクリーンショットやJPEGで試してください');
  await page.click('#notice');
  [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), selectBtn('photo')]);
  await fc.setFiles({ name: 'p.png', mimeType: 'image/png', buffer: img });
  await page.waitForFunction(() => window.__app.photoInfo(), null, { timeout: 5000 });
  await page.waitForTimeout(200);
  const pc = await pvPx(270, 480), pe = await pvPx(270, 120);
  check('photo loaded: preview shows the photo (orange centre) on the snowscape (above the photo), message gone, 決定 enabled',
    dist(pc, { r: 255, g: 140, b: 26 }) < 50 && pe.b > 180 && pe.r > 120 && (await page.textContent('#tgPvMsg')) === '' && !(await page.isDisabled('#tgGo')), `${rgb(pc)} / ${rgb(pe)}`);
  check('…state not switched yet (still snowman)', (await target()) === 'snowman');
  await shot('targets-v8-06-select-photo-preview.png');
  await go();
  check('決定 → photo mode: 「写真を動かす」 tab shown, 背景 = 雪景色, no 「写真を変える」 on the decorating screen (v10)', (await target()) === 'photo' &&
    (await page.isVisible('#tabPhoto')) && (await st()).photoBg === 'snow' && !(await page.locator('text=写真を変える').count()));
  await page.click('.tile[data-type="star"]'); await tap(40, 120);
  check('image target: a charm can go anywhere (corner of the view)', (await st()).charms.length === 1);
  await openTargets();
  check('「対象」 from photo mode → target screen with 画像アップロード pre-selected and 決定 enabled', (await page.evaluate(() => window.__app.targetSel())) === 'photo' && !(await page.isDisabled('#tgGo')));
  await selectBtn('reindeer'); await go();
  check('→ トナカイ: its decorations are back; photo decoration kept separately', (await st()).charms.length === counts.reindeer[0] && (await st()).decos.photo.charms.length === 1);

  console.log('== V8. v7 save migrated on screen ==');
  await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.setItem(TreeCore.STORAGE_KEY, JSON.stringify({
    v: 1, tree: 'white', bg: 'snow', snow: false, lit: true, blink: 'steady', bgm: false, scene: 'tree',
    charms: [{ id: 1, type: 'ball', color: 'red', size: 'L', x: 270, y: 400 }, { id: 2, type: 'bell', color: 'gold', size: 'M', x: 230, y: 520 }], wires: [],
    alt: { charms: [{ id: 3, type: 'star', color: 'gold', size: 'L', x: 40, y: 60 }], wires: [] }, photo: { z: 1, x: 0, y: 0 }, photoSig: '1x1:0', photoBg: 'night' })));
  await page.reload(); await page.waitForTimeout(400);
  await tapStart();
  check('v7 tree-mode save (白ツリー) → 白ツリー pre-selected', (await page.evaluate(() => window.__app.targetSel())) === 'white');
  await go();
  let s = await st();
  check('…its 2 charms are on 白ツリー; the photo-side charm moved to 画像アップロード; others empty', s.tree === 'white' && s.charms.length === 2 &&
    s.decos.photo && s.decos.photo.charms.length === 1 && Object.keys(s.decos).length === 1);
  const red = await px(270, 400);
  check('…and drawn on screen (red ball on the white tree)', red.r > red.g + 60, rgb(red));

  console.log('== V9. hygiene ==');
  check('no network requests', requests.length === 0, requests.join(' | '));
  check('console errors: 0', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
