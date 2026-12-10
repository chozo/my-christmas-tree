// OGP 画像（public/ogp.png、1200×630）を作る。`npm run ogp`
// 1. index.html の TreeCore で、タイトル画面と同じ見本のツリー（チャーム15個・電気線4本・点灯）を描く
// 2. ポップな台紙（ピンク→オレンジ、水玉、星）にタイトル・一言・URL と並べて撮る
// 同じ入力からは毎回同じ絵になる（時刻 t と雪の乱数は固定）。
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = require(require('../../tests/pw-resolve.js'));
const out = path.join(root, 'public', 'ogp.png');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
// 見本のツリーを 1080×1920 で描き、ツリーの部分（論理 y 30〜780）を切り出す
const treePng = await page.evaluate(() => {
  const C = window.TreeCore, s = C.sampleState();
  s.lit = true; s.bg = 'night'; s.tree = 'classic'; s.scene = 'tree';
  const big = C.renderGifFrame(s, document.createElement('canvas'), null, 0.55);
  const k = big.width / 540, sy = 30 * k, sh = 750 * k, sw = 540 * k;
  const c = document.createElement('canvas'); c.width = 720; c.height = Math.round(720 * sh / sw);
  c.getContext('2d').drawImage(big, 0, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
});
await page.close();

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body { font-family: "Hiragino Maru Gothic ProN", "Hiragino Sans", sans-serif; position: relative;
    background: linear-gradient(120deg, #ff4f9a 0%, #ff6f6f 45%, #ffa23a 100%); }
  .dots { position: absolute; inset: 0;
    background-image: radial-gradient(rgba(255,255,255,.22) 9px, transparent 10px);
    background-size: 56px 56px; background-position: 0 0; }
  .star { position: absolute; color: #fff36b; text-shadow: 0 3px 0 rgba(160,30,60,.35); font-size: 44px; }
  .copy { position: absolute; left: 60px; top: 58px; width: 700px; white-space: nowrap; }
  .badge { display: inline-block; background: #fff; color: #ff3d7f; font-weight: 900; font-size: 30px;
    padding: 8px 24px; border-radius: 999px; box-shadow: 0 6px 0 rgba(150,20,60,.25); transform: rotate(-3deg); }
  h1 { margin: 22px 0 0; font-size: 80px; line-height: 1.12; font-weight: 900; color: #fff; letter-spacing: 1px;
    -webkit-text-stroke: 0; text-shadow: 0 6px 0 #c4245f, 0 10px 18px rgba(120,10,50,.35); }
  h1 .y { color: #fff36b; }
  .lead { margin-top: 22px; font-size: 34px; font-weight: 900; color: #fff; line-height: 1.45;
    text-shadow: 0 3px 0 rgba(170,30,70,.45); }
  .url { position: absolute; left: 64px; bottom: 44px; font-size: 28px; font-weight: 800; color: #fff;
    background: rgba(120,10,60,.28); padding: 8px 20px; border-radius: 14px; letter-spacing: .5px; }
  .card { position: absolute; right: 70px; top: 34px; width: 390px; height: 562px; border-radius: 34px;
    background: #fff; padding: 12px; box-sizing: border-box; transform: rotate(4deg);
    box-shadow: 0 14px 0 rgba(150,20,60,.25), 0 24px 40px rgba(100,0,40,.35); }
  .card img { width: 100%; height: 100%; object-fit: cover; border-radius: 24px; display: block; }
  .gif { position: absolute; right: 36px; bottom: 40px; width: 150px; height: 150px; border-radius: 50%;
    background: #fff36b; color: #e8336f; font-weight: 900; font-size: 30px; line-height: 1.15; text-align: center;
    display: flex; align-items: center; justify-content: center; transform: rotate(10deg);
    box-shadow: 0 8px 0 rgba(150,20,60,.3); }
</style></head><body>
  <div class="dots"></div>
  <div class="star" style="left:600px;top:40px">★</div>
  <div class="star" style="left:690px;top:470px;font-size:34px">★</div>
  <div class="star" style="left:30px;top:20px;font-size:30px">★</div>
  <div class="star" style="left:350px;top:250px;font-size:40px">✦</div>
  <div class="copy">
    <div class="badge">スマホでかんたん！</div>
    <h1>マイ・<span class="y">クリスマス</span><br>ツリー</h1>
    <div class="lead">チャームとイルミネーションで<br>自分だけのツリーを飾ろう！</div>
  </div>
  <div class="url">game.chozo.net/my-christmas-tree</div>
  <div class="card"><img src="${treePng}"></div>
  <div class="gif">キラキラ<br>GIFで<br>保存</div>
</body></html>`;

const p2 = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p2.setContent(html);
await p2.evaluate(() => document.fonts.ready);
await p2.screenshot({ path: out });
await browser.close();
console.log('wrote ' + path.relative(root, out));
