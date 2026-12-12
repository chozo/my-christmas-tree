// 告知動画の BGM（tools/promo/bgm.wav）を作る。ゲームと同じ「ジングルベル」（TreeCore.BGM、パブリックドメインの曲を
// WebAudio で合成）を、index.html の TreeCore で OfflineAudioContext に鳴らして WAV に書き出す。
// 長さは 1ループ（64拍 ≈ 33.1秒）。動画（約30秒）より長いので、途中で継ぎ目はできない。
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({ channel: process.env.PROMO_CHROME_PATH ? undefined : 'chrome', executablePath: process.env.PROMO_CHROME_PATH, headless: true });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
  const b64 = await page.evaluate(async () => {
    const B = window.TreeCore.BGM, sr = 44100, tail = 1.2;
    const len = Math.ceil((B.LOOP_SEC + tail) * sr);
    const oc = new OfflineAudioContext(2, len, sr);
    const master = B.createMaster(oc, oc.destination); // ゲームと同じ音量バランス（マスター 0.2）
    B.scheduleRange(oc, master, 0, B.LOOP_BEATS, 0.05);
    const buf = await oc.startRendering();
    const ch = [buf.getChannelData(0), buf.getChannelData(1)], n = buf.length;
    let peak = 0; for (const c of ch) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(c[i]));
    const k = peak > 0 ? 0.89 / peak : 1; // -1 dBFS に正規化（動画側の volume で下げる）
    const dv = new DataView(new ArrayBuffer(44 + n * 4));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true); dv.setUint32(24, sr, true);
    dv.setUint32(28, sr * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 4, true);
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) { dv.setInt16(o, Math.max(-1, Math.min(1, ch[c][i] * k)) * 0x7fff, true); o += 2; }
    const bytes = new Uint8Array(dv.buffer); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  });
  const out = path.join(here, 'bgm.wav');
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
  console.log(`BGM: ${path.relative(root, out)}（ジングルベル 1ループ）`);
} finally {
  await browser.close();
}
