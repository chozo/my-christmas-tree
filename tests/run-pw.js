// tests/*.pw.js（Playwright 画面テスト）を1つずつ順に実行し、最後に合計を表示する。
// 使い方: npm run test:screens  または  node tests/run-pw.js [ファイル名の一部]
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const filter = process.argv[2] || '';
const files = fs.readdirSync(__dirname).filter(f => f.endsWith('.pw.js') && f.includes(filter)).sort();
let pass = 0, fail = 0, broken = [];
for (const f of files) {
  console.log(`\n### ${f}`);
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  process.stdout.write(r.stdout);
  const m = r.stdout.match(/(\d+) passed, (\d+) failed/g);
  if (m) { const [, p, n] = m[m.length - 1].match(/(\d+) passed, (\d+) failed/); pass += +p; fail += +n; }
  if (r.status !== 0) broken.push(f);
}
console.log(`\n=== 画面テスト合計: ${pass} passed, ${fail} failed（${files.length} ファイル）`);
if (broken.length) { console.log('失敗したファイル: ' + broken.join(', ')); process.exit(1); }
