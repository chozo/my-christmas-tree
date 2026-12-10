// v10 (SPEC_v10_UX.md): simplified, big decorating screen. Playwright, headless Chromium. Run: node tests/ux-v10.pw.js
//  - measured sizes: tabs + bottom buttons >= 52px tall, top buttons >= 44px, tiles >= 64px (v11: charm colour circles removed);
//    main UI text >= 16px (tile names / light names are the only 14px notes)
//  - removed UI is not on screen (size, blink, snow, ♪, 消す・直す, separate 保存/共有, 全消し, 隠す, 写真を変える)
//  - もどす undoes placing / moving / deleting a charm and drawing a wire; 画像にする exports; console errors 0
//  - screenshots: かざる tab, でんきせん tab, lit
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
const r1 = (v) => Math.round(v * 10) / 10;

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
  let V = { s: box.width / 540, ox: 0, oy: 0 };
  const P = (x, y) => ({ x: box.x + V.ox + x * V.s, y: box.y + V.oy + y * V.s });
  const tap = async (x, y) => { const p = P(x, y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(70); };
  const drag = async (pts) => {
    const a = P(pts[0][0], pts[0][1]); await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (const [x, y] of pts.slice(1)) { const q = P(x, y); await page.mouse.move(q.x, q.y, { steps: 8 }); }
    await page.mouse.up(); await page.waitForTimeout(80);
  };
  const st = () => page.evaluate(() => JSON.parse(TreeCore.serialize(window.__app.state())));
  const shot = async (name) => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, name) }); console.log('  [shot] screenshots/' + name); };
  const start = async () => {
    const bb = await page.locator('#tStart').boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.waitForFunction(() => !window.__app.titleOpen()); await page.waitForFunction(() => window.__app.targetsOpen());
    await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(150);
    V = await page.evaluate(() => window.__app.view());
  };
  // size + font of every visible element matching sel
  const measure = (sel) => page.$$eval(sel, (els) => els.filter(e => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden').map(e => {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    return { id: e.id || e.dataset.mode || e.dataset.type || e.dataset.color || e.className, w: r.width, h: r.height, fs: parseFloat(cs.fontSize), text: e.innerText.trim() };
  }), sel);
  // every visible text node inside the decorating UI, with its rendered font size
  const textSizes = () => page.evaluate(() => {
    const out = [], roots = [document.getElementById('btnBack'), document.getElementById('btnDelCharm'), document.getElementById('panel')]; // v12: no top bar
    roots.forEach(root => {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const el = n.parentElement, t = n.textContent.trim();
        if (!t || el.offsetParent === null || getComputedStyle(el).visibility === 'hidden') continue;
        let aux = false; for (let e = el; e && e !== root; e = e.parentElement) if (e.classList.contains('tile') || e.classList.contains('lopt')) aux = true;
        out.push({ t, fs: parseFloat(getComputedStyle(el).fontSize), aux });
      }
    });
    return out;
  });

  console.log('== U1. decorating screen at 405x720: measured sizes ==');
  await start();
  const tabs = await measure('.tab'), acts = await measure('.act'), tops = await measure('#btnBack');
  check('tabs: exactly 2 visible in tree mode, 「チャーム」「イルミネーション」 (v14 rename), names not cut off', tabs.length === 2 && tabs.map(t => t.text).join('|') === 'チャーム|イルミネーション' && (await page.$$eval('.tab', ts => ts.filter(t => t.offsetParent).every(t => t.scrollWidth <= t.clientWidth + 0.5))), tabs.map(t => t.text).join(' / '));
  check('tabs: height >= 52px and text >= 18px', tabs.every(t => t.h >= 52 && t.fs >= 18), tabs.map(t => `${t.text} ${r1(t.h)}px/${t.fs}px`).join(', '));
  check('bottom: exactly 3 buttons 「点灯 ON」「もどす」「画像にする」', acts.length === 3 && acts.map(a => a.text).join('|') === '点灯 ON|もどす|画像にする', acts.map(a => a.text).join(' / '));
  check('bottom buttons: height >= 52px and text >= 18px', acts.every(a => a.h >= 52 && a.fs >= 18), acts.map(a => `${a.text} ${r1(a.h)}px/${a.fs}px`).join(', '));
  // v12: the top bar (対象 / 背景) is gone; the only control at the top is the small 「‹ もどる」 text button
  check('v12 top: no top bar; only 「‹ もどる」', tops.length === 1 && tops[0].text === '‹ もどる' && (await page.$('#top')) === null && (await page.locator('.topbtn').count()) === 0, tops.map(t => t.text).join(' / '));
  check('v12 「‹ もどる」: height >= 36px and text >= 16px', tops.every(t => t.h >= 36 && t.fs >= 16), tops.map(t => `${t.text} ${r1(t.h)}px/${t.fs}px`).join(', '));
  const tiles = await measure('.tile');
  const tileRows = new Set(await page.$$eval('.tile', ts => ts.map(t => Math.round(t.getBoundingClientRect().top)))).size;
  check('かざる: 12 charm tiles (v11: in 1 scrolling row)', tiles.length === 12 && tileRows === 1, `${tiles.length} tiles, ${tileRows} rows`);
  check('tiles: >= 64px (width and height), picture + name', tiles.every(t => t.w >= 64 && t.h >= 64 && t.text.length > 0) && (await page.locator('.tile canvas').count()) === 12,
    `min ${r1(Math.min(...tiles.map(t => t.w)))}x${r1(Math.min(...tiles.map(t => t.h)))}px`);
  // v11: the 6 charm colour circles were removed (check deleted; see ux-v11.pw.js)
  let texts = await textSizes();
  const small = texts.filter(x => x.fs < (x.aux ? 14 : 16));
  check('all text on the decorating screen >= 16px (tile names >= 14px as notes)', small.length === 0 && texts.length > 15,
    `${texts.length} texts; main min ${Math.min(...texts.filter(x => !x.aux).map(x => x.fs))}px, notes min ${Math.min(...texts.filter(x => x.aux).map(x => x.fs))}px` + (small.length ? ' SMALL: ' + JSON.stringify(small) : ''));
  const fit = await page.evaluate(() => {
    const s = document.getElementById('stage').getBoundingClientRect(), p = document.getElementById('panel');
    // v11: the tile row scrolls sideways on purpose, so its tiles are left out; the row box itself must be inside
    const all = [...document.querySelectorAll('#btnBack, #panel button, #charmList')].filter(b => b.offsetParent !== null && !b.classList.contains('tile'));
    return { inside: all.every(b => { const r = b.getBoundingClientRect(); return r.left >= s.left - 0.5 && r.right <= s.right + 0.5 && r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5; }),
      scroll: p.scrollHeight - p.clientHeight, hscroll: [...p.querySelectorAll('*')].some(e => e.id !== 'charmList' && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') };
  });
  check('everything fits on screen without scrolling (all buttons inside the 9:16 stage, panel not scrollable; v11: except the sideways tile row)', fit.inside && fit.scroll <= 0 && !fit.hscroll, JSON.stringify(fit));
  const vw = await page.evaluate(() => { const v = window.__app.view(), top = 0 /* v12: no top bar */, pt = document.getElementById('stage').clientHeight - document.getElementById('panel').offsetHeight;
    const b = TreeCore.targetViewBox('classic'); return { topY: v.oy + b.y0 * v.s, botY: v.oy + b.y1 * v.s, top, pt, s: v.s }; });
  check('the whole tree (top star .. pot) is drawn between the top of the screen and the panel (scaled view)', vw.topY >= vw.top - 0.5 && vw.botY <= vw.pt + 0.5,
    `tree ${r1(vw.topY)}..${r1(vw.botY)}px, free area ${vw.top}..${r1(vw.pt)}px, scale ${r1(vw.s * 1000) / 1000}`);

  console.log('== U2. removed UI is not on screen ==');
  const gone = await page.evaluate(() => {
    const vis = (sel) => [...document.querySelectorAll(sel)].some(e => e.offsetParent !== null);
    const txt = document.getElementById('stage').innerText;
    return {
      size: vis('#sizeSeg, [data-size]') || /(^|\n)\s*小\s*\n?\s*中\s*\n?\s*大/.test(txt),
      blink: vis('#btnBlink') || /常灯|ゆっくり点滅|キラキラ|点滅/.test(txt),
      snow: vis('#btnSnow') || /雪 ON|雪 OFF/.test(txt),
      erase: vis('.tab[data-mode="erase"]') || /消す・直す|消したものを戻す|線を1本戻す/.test(txt),
      saveShare: vis('#btnSave, #btnShare, #pvShare') || [...document.querySelectorAll('#panel button, #btnBack')].some(b => /^(保存|共有)$/.test(b.innerText.trim())),
      clearAll: vis('#btnClearAll, #btnClearWires') || /全消し/.test(txt),
      hide: vis('#btnHide, #showPanel') || /隠す|パネルを表示/.test(txt),
      photoBtn: vis('#btnPhoto') || txt.includes('写真を変える')
    };
  });
  check('no size selection (小/中/大)', !gone.size);
  check('no blink mode button', !gone.blink);
  check('no snow button', !gone.snow);
  check('v15: one small ♪ button (the BGM switch is back by user request)', (await page.$$eval('#btnBgm', bs => bs.filter(b => b.offsetParent).length)) === 1);
  check('no 消す・直す tab (nor its buttons)', !gone.erase);
  check('no separate 保存 / 共有 buttons (one 画像にする)', !gone.saveShare);
  check('no 全消し, no 隠す, no 写真を変える', !gone.clearAll && !gone.hide && !gone.photoBtn, JSON.stringify(gone));

  console.log('== U3. place / select / delete; もどす undoes place, move, delete and wires ==');
  check('もどす is disabled while there is nothing to undo', await page.isDisabled('#btnUndo'));
  await page.click('.tile[data-type="ball"]'); // v11: ball is always red
  await tap(270, 420);
  await page.click('.tile[data-type="bell"]'); await tap(210, 520);
  let s = await st();
  check('2 charms placed (standard size M)', s.charms.length === 2 && s.charms.every(c => c.size === 'M'));
  check('a just-placed charm is selected -> the big 削除 is shown', await page.locator('#btnDelCharm').isVisible());
  const del = (await measure('#btnDelCharm'))[0];
  check('削除: >= 44px tall, text >= 18px, inside the panel', del && del.h >= 44 && del.fs >= 18, del ? `${r1(del.w)}x${r1(del.h)}px/${del.fs}px` : 'not visible');
  await page.click('#btnUndo');
  s = await st();
  check('もどす #1: the last placed charm (bell) is removed', s.charms.length === 1 && s.charms[0].type === 'ball');
  check('…and 削除 hides (its charm is gone)', !(await page.locator('#btnDelCharm').isVisible()));
  // move
  { const a = P(270, 420), b = P(320, 470); await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await page.mouse.up(); await page.waitForTimeout(80); }
  s = await st();
  check('drag moved the ball', Math.abs(s.charms[0].x - 320) < 2 && Math.abs(s.charms[0].y - 470) < 2, `(${s.charms[0].x},${s.charms[0].y})`);
  await page.click('#btnUndo');
  s = await st();
  check('もどす #2: the move is undone (ball back at 270,420)', Math.abs(s.charms[0].x - 270) < 1 && Math.abs(s.charms[0].y - 420) < 1, `(${s.charms[0].x},${s.charms[0].y})`);
  // delete
  await tap(270, 420); await page.click('#btnDelCharm');
  check('select + 削除 removes it', (await st()).charms.length === 0);
  await page.click('#btnUndo');
  s = await st();
  check('もどす #3: the deleted charm comes back', s.charms.length === 1 && s.charms[0].type === 'ball' && s.charms[0].color === 'red');
  // wires
  await page.click('.tab[data-mode="wire"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  await page.click('.lsw[data-color="gold"]');
  await drag([[120, 560], [200, 590], [290, 600], [380, 585], [440, 560]]);
  await page.click('.lsw[data-color="colorful"]');
  await drag([[170, 340], [230, 365], [300, 368], [370, 345]]);
  s = await st();
  check('2 wires drawn', s.wires.length === 2);
  await page.click('#btnUndo');
  s = await st();
  check('もどす #4: the last wire (colorful) is removed, the first stays', s.wires.length === 1 && s.wires[0].color === 'gold');
  const toastMsg = await page.textContent('#toast');
  check('もどす explains what was undone (toast)', toastMsg === '電気線を1本もどしました', toastMsg);
  await page.click('#btnUndo'); await page.click('#btnUndo');
  s = await st();
  check('もどす #5/#6: the first wire, then the first ball placement are undone; button disabled again', s.wires.length === 0 && s.charms.length === 0 && (await page.isDisabled('#btnUndo')));

  console.log('== U4. でんきせん tab: only 6 big colour circles (v12: no sentence) ==');
  const lsw = await measure('.lsw');
  const wireTexts = (await textSizes()).filter(x => true);
  check('でんきせん: 6 light-colour circles, diameter >= 36px', lsw.length === 6 && lsw.every(c => c.w >= 36 && Math.abs(c.w - c.h) < 0.5), `${r1(lsw[0].w)}px`);
  check('でんきせん: no instruction sentence (v12), no extra buttons in the tab', (await page.$eval('#box-wire', e => e.innerText.replace(/\s+/g, ''))) === '暖色カラフル赤金青白' && (await page.$$eval('#box-wire button', bs => bs.filter(b => !b.classList.contains('lsw')).length)) === 0);
  check('でんきせん: text sizes OK (main >= 16px, colour names >= 14px)', wireTexts.every(x => x.fs >= (x.aux ? 14 : 16)));

  console.log('== U5. screenshots: かざる / でんきせん / 点灯 ==');
  await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  const plan = [['topstar', 'gold', 270, 96], ['ball', 'red', 232, 262], ['ball', 'blue', 322, 380], ['ball', 'pink', 196, 478], ['ball', 'silver', 362, 598],
    ['star', 'gold', 292, 200], ['bell', 'gold', 208, 372], ['ribbon', 'red', 302, 300], ['candy', 'red', 382, 520], ['stocking', 'green', 170, 545],
    ['snowflake', 'silver', 262, 442], ['gingerman', null, 330, 470], ['present', 'blue', 242, 602], ['pinecone', null, 418, 640], ['reindeer', null, 150, 618]];
  for (const [type, , x, y] of plan) { await page.click(`.tile[data-type="${type}"]`); await tap(x, y); } // v11: fixed colours
  await page.click('#btnLit'); // OFF for the two tab screenshots
  check('点灯 OFF: button says 「点灯 OFF」 in a dark colour', (await page.textContent('#btnLit')) === '点灯 OFF' && (await page.getAttribute('#btnLit', 'aria-pressed')) === 'false');
  await page.click('.tile[data-type="ball"]');
  await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 4000 }).catch(() => {});
  await shot('ux-v10-01-kazaru.png');
  await page.click('.tab[data-mode="wire"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  for (const [color, pts] of [['warm', [[200, 190], [240, 215], [290, 215], [335, 195]]], ['colorful', [[150, 330], [210, 365], [290, 370], [380, 335], [405, 320]]],
    ['red', [[115, 470], [190, 505], [290, 512], [390, 490], [440, 460]]], ['gold', [[90, 590], [170, 625], [280, 640], [380, 625], [460, 590]]]]) {
    await page.click(`.lsw[data-color="${color}"]`); await drag(pts);
  }
  check('4 wires drawn for the screenshots', (await st()).wires.length === 4);
  await shot('ux-v10-02-denkisen.png');
  const litBg = async () => page.$eval('#btnLit', b => getComputedStyle(b).backgroundImage + ' ' + getComputedStyle(b).backgroundColor);
  const offBg = await litBg();
  await page.click('#btnLit');
  const onBg = await litBg();
  check('点灯 ON: label 「点灯 ON」, aria-pressed, and the button colour changes (state readable by colour)',
    (await page.textContent('#btnLit')) === '点灯 ON' && (await page.getAttribute('#btnLit', 'aria-pressed')) === 'true' && onBg !== offBg, `${offBg.slice(0, 40)} → ${onBg.slice(0, 40)}`);
  await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab await page.click('.tile[data-type="ball"]');
  await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 4000 }).catch(() => {});
  await shot('ux-v10-03-lit.png');

  console.log('== U6. 画像にする ==');
  const n0 = await page.evaluate(() => window.__app.exportCount());
  const want = (await page.evaluate(() => TreeCore.exportAnimates(window.__app.state())) ? 'GIF' : 'PNG'); // v14
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#btnExport')]);
  const p = path.join(OUT, 'ux-v10-export-1080x1920.' + want.toLowerCase()); await dl.saveAs(p);
  const sz = pngSize(fs.readFileSync(p));
  await page.waitForSelector('#previewModal.show');
  const pv = await page.evaluate(() => ({ info: document.getElementById('previewInfo').textContent, btns: [...document.querySelectorAll('#previewModal button')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.innerText.trim()) }));
  check(`画像にする → (headless: no Web Share) ${want} 1080x1920 downloaded + preview`, sz.sig === want && sz.w === 1080 && sz.h === 1920 && (await page.evaluate(() => window.__app.exportCount())) === n0 + 1,
    `${sz.w}x${sz.h}; ${pv.info}`);
  check('preview has no separate 共有 button and no もう一度保存 (only 閉じる)', pv.btns.join('|') === '閉じる', pv.btns.join(' / '));
  await page.click('#pvClose');
  await page.evaluate(() => { window.__shared = null; navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = (d) => { window.__shared = { n: d.files.length, type: d.files[0].type, size: d.files[0].size }; return Promise.resolve(); }; });
  await page.click('#btnExport');
  await page.waitForFunction(() => window.__shared, null, { timeout: 30000 }).catch(() => {});
  const shared = await page.evaluate(() => window.__shared);
  check(`with (stubbed) Web Share: 画像にする passes the ${want} file to navigator.share`, shared && shared.n === 1 && shared.type === 'image/' + want.toLowerCase() && shared.size > 10000, JSON.stringify(shared));

  console.log('== U7. photo target: 「写真を動かす」 is the 3rd tab; sizes hold ==');
  const img = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#2a7fd8'; g.fillRect(0, 0, 800, 600); return c.toDataURL('image/png'); });
  await page.click('#btnBack'); await page.waitForFunction(() => window.__app.targetsOpen());
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click('.tgBtn[data-target="photo"]')]);
  await fc.setFiles({ name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(img.split(',')[1], 'base64') });
  await page.waitForFunction(() => !document.getElementById('tgGo').disabled, null, { timeout: 5000 });
  await page.click('#tgGo'); await page.waitForFunction(() => !window.__app.targetsOpen()); await page.waitForTimeout(150);
  const tabs3 = await measure('.tab');
  check('photo target: 3 tabs 「チャーム」「イルミネーション」「写真を動かす」, each >= 52px / 18px, names not cut off', tabs3.length === 3 && tabs3.map(t => t.text).join('|') === 'チャーム|イルミネーション|写真を動かす' && tabs3.every(t => t.h >= 52 && t.fs >= 18) && (await page.$$eval('.tab', ts => ts.filter(t => t.offsetParent).every(t => t.scrollWidth <= t.clientWidth + 0.5))),
    tabs3.map(t => `${t.text} ${r1(t.h)}px/${t.fs}px`).join(', '));
  await page.click('.tab[data-mode="photo"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  const pb = await measure('#box-photo button');
  texts = await textSizes();
  check('写真を動かす: buttons >= 44px tall, all text >= 16px, nothing scrolls', pb.length === 3 && pb.every(b => b.h >= 44) && texts.every(x => x.fs >= (x.aux ? 14 : 16)) &&
    (await page.evaluate(() => { const p = document.getElementById('panel'); return p.scrollHeight <= p.clientHeight; })), pb.map(b => `${b.text} ${r1(b.h)}px`).join(', '));

  console.log('== U8. narrower phone (360x640): px floors keep the sizes ==');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(300);
  await page.click('.tab[data-mode="charm"]'); V = await page.evaluate(() => window.__app.view()); // v11: panel height differs per tab
  const t2 = await measure('.tab'), a2 = await measure('.act'), p2 = await measure('#btnBack'), tl2 = await measure('.tile');
  texts = await textSizes();
  check('360x640: tabs / bottom >= 52px, もどる >= 36px, text >= 16px (notes >= 14px)', t2.every(t => t.h >= 52) && a2.every(a => a.h >= 52) && p2.length === 1 && p2.every(t => t.h >= 36) && texts.every(x => x.fs >= (x.aux ? 14 : 16)),
    `tab ${r1(Math.min(...t2.map(t => t.h)))} / act ${r1(Math.min(...a2.map(t => t.h)))} / top ${r1(Math.min(...p2.map(t => t.h)))}px`);
  const fit2 = await page.evaluate(() => { const s = document.getElementById('stage').getBoundingClientRect(), p = document.getElementById('panel');
    return [...document.querySelectorAll('#btnBack, #panel button, #charmList')].filter(b => b.offsetParent !== null && !b.classList.contains('tile')).every(b => { const r = b.getBoundingClientRect(); return r.left >= s.left - 0.5 && r.right <= s.right + 0.5 && r.bottom <= s.bottom + 0.5; }) && p.scrollHeight <= p.clientHeight; });
  check('360x640: everything still fits without scrolling', fit2);
  console.log(`  (info) 360x640 tile size: ${r1(Math.min(...tl2.map(t => t.w)))}x${r1(Math.min(...tl2.map(t => t.h)))}px (v11: one scrolling row, so the 64px floor holds on narrow phones too)`);

  console.log('== U9. hygiene ==');
  check('no network requests', requests.length === 0, requests.join(' | '));
  check('console errors: 0', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed (${pass + fail} total)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
