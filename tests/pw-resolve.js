// Playwright の場所を解決する: まずこのリポジトリの node_modules（npm install）、
// 無ければ旧環境の ../../tools/node_modules/playwright を使う。
const path = require('path');
try { module.exports = require.resolve('playwright'); }
catch (e) { module.exports = path.join(__dirname, '..', '..', 'tools', 'node_modules', 'playwright'); }
