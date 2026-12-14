const fs = require('fs');
const p = 'uc/js/api.js';
let t = fs.readFileSync(p, 'utf8');
const re = /const search = new URLSearchParams\(params\)\.toString\(\);\s*return api\.get\(`([^`]*)`\);/g;
let n = 0;
t = t.replace(re, (m, path) => {
  n++;
  return 'return api.get(`' + path + '${qs(params)}`);';
});
fs.writeFileSync(p, t);
console.log('replaced', n);
console.log('remaining', (t.match(/URLSearchParams\(params\)/g) || []).length);
