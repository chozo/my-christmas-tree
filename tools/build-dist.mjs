// 公開用ファイルを dist/my-christmas-tree/ に作る（`npm run build`）。
// index.html と public/ の中身（favicon.svg・ogp.png）だけをコピーする。毎回 dist/ を空にしてから出力する。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SLUG = 'my-christmas-tree';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist'), out = path.join(dist, SLUG);
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(path.join(root, 'index.html'), path.join(out, 'index.html'));
for (const f of fs.readdirSync(path.join(root, 'public'))) {
  if (f.startsWith('.')) continue;
  fs.copyFileSync(path.join(root, 'public', f), path.join(out, f));
}
for (const f of fs.readdirSync(out)) console.log(`dist/${SLUG}/${f}  ${fs.statSync(path.join(out, f)).size} bytes`);
