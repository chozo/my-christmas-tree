// テスト用の最小 GIF デコーダ（v14）。GIF89a を読み、各フレームを合成した RGBA（透明は前フレームを残す）を返す。
'use strict';
function decodeGif(bytes) {
  let p = 0;
  const u8 = () => bytes[p++], u16 = () => { const v = bytes[p] | (bytes[p + 1] << 8); p += 2; return v; };
  const sig = String.fromCharCode(...bytes.slice(0, 6)); p = 6;
  if (sig !== 'GIF89a') throw new Error('bad signature ' + sig);
  const w = u16(), h = u16(), packed = u8(); u8(); u8();
  let gct = null;
  if (packed & 0x80) { const n = 2 << (packed & 7); gct = bytes.slice(p, p + n * 3); p += n * 3; }
  const canvas = new Uint8Array(w * h * 4), frames = []; let loop = null, gce = null;
  while (p < bytes.length) {
    const b = u8();
    if (b === 0x3B) break;
    if (b === 0x21) {
      const label = u8();
      if (label === 0xF9) { u8(); const pk = u8(); gce = { disposal: (pk >> 2) & 7, transparent: (pk & 1) ? true : false, delay: u16(), ti: u8() }; u8(); continue; }
      if (label === 0xFF) { const n = u8(); const app = String.fromCharCode(...bytes.slice(p, p + n)); p += n;
        let s; while ((s = u8())) { if (app === 'NETSCAPE2.0' && s === 3) { u8(); loop = u16(); } else p += s; } continue; }
      let s; while ((s = u8())) p += s; continue;
    }
    if (b !== 0x2C) throw new Error('unexpected block 0x' + b.toString(16) + ' at ' + (p - 1));
    const fx = u16(), fy = u16(), fw = u16(), fh = u16(), ipk = u8();
    if (ipk & 0x80) throw new Error('local colour table not expected');
    const minCode = u8(); const data = [];
    let s; while ((s = u8())) { for (let i = 0; i < s; i++) data.push(bytes[p + i]); p += s; }
    const idx = lzwDecode(data, minCode, fw * fh);
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const c = idx[y * fw + x]; if (gce && gce.transparent && c === gce.ti) continue;
      const o = ((fy + y) * w + fx + x) * 4; canvas[o] = gct[c * 3]; canvas[o + 1] = gct[c * 3 + 1]; canvas[o + 2] = gct[c * 3 + 2]; canvas[o + 3] = 255;
    }
    frames.push({ x: fx, y: fy, w: fw, h: fh, gce, indices: idx, rgba: canvas.slice() });
    gce = null;
  }
  return { w, h, gct, loop, frames };
}
function lzwDecode(data, minCode, n) {
  // prefix/suffix tables (fast enough for 1080x1920 frames)
  const clear = 1 << minCode, eoi = clear + 1, out = new Uint8Array(n);
  const prefix = new Int32Array(4096), suffix = new Uint8Array(4096), first = new Uint8Array(4096), len = new Int32Array(4096);
  for (let i = 0; i < clear; i++) { prefix[i] = -1; suffix[i] = i; first[i] = i; len[i] = 1; }
  let size = minCode + 1, next = eoi + 1, prev = -1, bitPos = 0, o = 0;
  const total = data.length * 8;
  while (true) {
    if (bitPos + size > total) throw new Error('ran out of data');
    let code = 0; for (let i = 0; i < size; i++, bitPos++) code |= ((data[bitPos >> 3] >> (bitPos & 7)) & 1) << i;
    if (code === clear) { size = minCode + 1; next = eoi + 1; prev = -1; continue; }
    if (code === eoi) break;
    let c;
    if (code < next) c = code;
    else if (code === next && prev >= 0) c = -1;
    else throw new Error('bad code ' + code + ' next ' + next);
    if (c >= 0) {
      const L = len[c]; if (o + L > n) throw new Error('too many pixels');
      let k = c; for (let i = L - 1; i >= 0; i--) { out[o + i] = suffix[k]; k = prefix[k]; }
      o += L;
      if (prev >= 0 && next < 4096) { prefix[next] = prev; suffix[next] = first[c]; first[next] = first[prev]; len[next] = len[prev] + 1; next++; }
    } else {
      // KwKwK: entry = prev + first(prev)
      prefix[next] = prev; suffix[next] = first[prev]; first[next] = first[prev]; len[next] = len[prev] + 1;
      const L = len[next]; if (o + L > n) throw new Error('too many pixels');
      let k = next; for (let i = L - 1; i >= 0; i--) { out[o + i] = suffix[k]; k = prefix[k]; }
      o += L; next++;
    }
    if (next === (1 << size) && size < 12) size++;
    prev = code;
  }
  if (o !== n) throw new Error('pixel count ' + o + ' != ' + n);
  return out;
}
// 書き出しファイル（PNG / GIF）の種類と寸法
function imgSize(buf) {
  if (buf.slice(0, 6).toString() === 'GIF89a') return { sig: 'GIF', w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
  return { sig: buf.slice(1, 4).toString(), w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
module.exports = { decodeGif, lzwDecode, imgSize };
