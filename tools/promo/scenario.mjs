// 告知動画の台本（npm run promo）。縦型 1080×1920、約30秒。
// 見せること: ① チャームとイルミネーションで飾る ② 自分の画像（ここではオリジナルのねこのイラスト）も飾れる
// ③ 出来上がりをアニメGIFで保存できる。BGM はゲームと同じ「ジングルベル」（make-bgm.mjs が TreeCore.BGM から作る）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// 「自分の画像」の例。差し替えるときは PROMO_PHOTO=/path/to/picture.png（PNG / JPEG / SVG）
const photoFile = process.env.PROMO_PHOTO || path.join(here, 'my-cat.svg');

export const config = {
  slug: 'my-christmas-tree',
  url: 'https://game.chozo.net/my-christmas-tree/',
  game: { width: 405, height: 720 },
  serveDir: '.',
  gamePath: '/',
  music: { file: 'tools/promo/bgm.wav', volume: 0.054 }, // 効果音（4倍で -25.9 LUFS）より 12 dB 小さく
};

// ゲームの論理座標（540×960）。__game.touchDown などはこの座標を受け取る
const swag = (x0, x1, y0, sag, n = 14) => Array.from({ length: n + 1 }, (_, i) => {
  const u = i / n, x = x0 + (x1 - x0) * u, yc = y0 + sag;
  return [x, (1 - u) * (1 - u) * y0 + 2 * u * (1 - u) * yc + u * u * (y0 + 6)];
});

export default async function (p) {
  const press = (sel) => p.call('press', sel);
  const tile = (type) => press(`#charmList [data-type="${type}"]`);
  const place = async (type, x, y, hold = 0.08) => { await tile(type); await p.tap(x, y, hold); };

  // ---- 準備（撮らない）: タイトル → 対象選択 → 決定 ----
  await press('#tStart');
  await p.skip(0.7);
  await press('#tgGo');
  await p.skip(0.4);
  // 写真をあらかじめ PNG にしておく（SVG なら透明背景のまま描き直す）
  const src = fs.readFileSync(photoFile);
  const ext = path.extname(photoFile).toLowerCase();
  const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : 'image/jpeg';
  const photoUrl = await p.eval(async (a, w) => {
    const img = new w.Image(); img.src = a.url; await img.decode();
    const c = w.document.createElement('canvas'); c.width = img.naturalWidth || 900; c.height = img.naturalHeight || 1100;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }, { url: `data:${mime};base64,${src.toString('base64')}` });

  // ---- 0〜2.4秒 つかみ: 飾ったツリーがパッと点灯 ----
  const sample = await p.call('sampleScene');
  await p.call('setScene', { ...sample, lit: false });
  p.zoom(1.12, 0.01, { y: 0.42 });
  await p.wait(0.5);
  await press('#btnLit');
  p.flash({ strength: 0.8 });
  p.fx('ピカッ！', { y: 0.2, size: 84 });
  p.zoom(1.0, 1.6, { y: 0.42 });
  await p.wait(1.9);

  // ---- 2.4〜5.0秒 タイトル ----
  p.title({ title: 'マイ・\nクリスマス\nツリー', sub: 'スマホで かんたん\nツリーも写真も デコれる！', dur: 2.8 });
  await p.wait(2.8);

  // ---- 5.0〜11秒 チャームとイルミネーション ----
  await p.call('setScene', { v: 2, tree: 'classic', bg: 'night', lit: false, charms: [], wires: [] });
  await press('.tab[data-mode="charm"]');
  p.caption('タップで\nチャームを飾る', { y: 0.1, dur: 2.6 });
  await place('topstar', 270, 98);
  await p.wait(0.45);
  await place('ball', 230, 300);
  await p.wait(0.4);
  await place('bell', 318, 380);
  await p.wait(0.4);
  await place('ribbon', 205, 470);
  await p.wait(0.4);
  await place('gingerman', 340, 520);
  await p.wait(0.4);
  await place('present', 250, 610);
  await p.wait(0.3);
  await press('.tab[data-mode="wire"]');
  await press('#lightColors [data-color="colorful"]');
  p.caption('なぞって\nイルミネーション', { y: 0.1, dur: 2.4 });
  await p.drag(swag(196, 344, 220, 52), 0.6);
  await press('#lightColors [data-color="warm"]');
  await p.drag(swag(150, 400, 330, 60), 0.6);
  await press('#lightColors [data-color="red"]');
  await p.drag(swag(115, 440, 440, 70), 0.6);
  await press('#lightColors [data-color="gold"]');
  await p.drag(swag(92, 462, 560, 70), 0.6);
  await p.wait(0.15);
  await press('#btnLit');
  p.flash({ strength: 0.6 });
  p.fx('点灯！', { y: 0.36, size: 80 });
  await p.wait(1.6);

  // ---- 11〜19秒 自分の画像も飾れる ----
  p.caption('自分の写真や\nイラストもデコれる！', { y: 0.1, dur: 3.2, color: '#ffe14d' });
  await press('#btnBack');
  await p.wait(0.8);
  await press('.tgBtn[data-target="photo"]');
  await p.call('loadPhoto', photoUrl, 'my-cat.png');
  await p.until((s) => s.photo, { max: 3 });
  await p.wait(1.4);
  await press('#tgGo');
  await press('.tab[data-mode="charm"]');
  await p.wait(0.4);
  p.speed(1.15, { badge: false });
  // ねこの位置（論理座標）: 頭の中心 (270, 397)、耳 (160, 229) / (380, 229)、マフラー (270, 530)、足 y≈734
  await place('topstar', 270, 262);
  await place('ribbon', 178, 262);
  await place('bell', 270, 548);
  await place('gingerman', 92, 560);
  await place('present', 425, 745);
  await place('candy', 452, 470);
  await place('snowflake', 95, 400);
  await press('.tab[data-mode="wire"]');
  await press('#lightColors [data-color="colorful"]');
  await p.drag(swag(140, 400, 640, 50), 0.5);
  await press('#lightColors [data-color="warm"]');
  await p.drag(swag(150, 392, 330, -70), 0.5);
  p.speed(1);
  p.flash({ strength: 0.5 });
  p.fx('かわいい！', { y: 0.3, size: 76 });
  await p.wait(1.8);

  // ---- 19〜26.5秒 アニメGIFで保存 ----
  // パソコンの Chrome の保存ダイアログの代わり（選んだことにして、書き込みは捨てる）
  await p.eval((a, w) => {
    w.showSaveFilePicker = () => Promise.resolve({ name: 'my-cat-tree.gif', createWritable: () => Promise.resolve({ write: () => Promise.resolve(), close: () => Promise.resolve() }) });
  });
  p.caption('「画像にする」で', { y: 0.1, dur: 2.0 });
  await p.wait(0.6);
  await press('#btnExport');
  await p.until((s) => s.previewOpen, { max: 8 });
  await p.eval((a, w) => w.__game.prepareGif());
  p.zoom(1.14, 0.4, { y: 0.4 });
  p.caption('キラキラ動く\nアニメGIFで保存！', { y: 0.09, dur: 4.4, color: '#ffe14d' });
  p.fx('GIF', { x: 0.8, y: 0.3, size: 70, dur: 1.2 });
  await p.wait(5.6);
  p.zoom(1, 0.2);

  // ---- エンドカード ----
  p.endCard({ title: 'マイ・\nクリスマス\nツリー', sub: 'ツリーも写真もデコって\nアニメGIFで保存！', dur: 3.8 });
  await p.wait(3.8);
}
