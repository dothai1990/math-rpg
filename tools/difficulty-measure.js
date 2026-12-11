/* node tools/difficulty-measure.js <out.md> [samples=400]
 * Loads js/balance.js + js/math.js in a vm (fake window), measures the difficulty ramp (see tools/difficulty-lib.js) and writes a markdown report.
 * Needs a Node (the one on this machine: D:\Users\thaidv\AppData\Local\qwen-code\node\node.exe). ~2.5 min for 400 samples. */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.resolve(__dirname, '..');
const lib = require('./difficulty-lib.js');
const out = process.argv[2] || path.join(root, 'docs', 'difficulty-report.md');
const N = +(process.argv[3] || 400);
const ctx = { console: console }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['js/balance.js', 'js/math.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const K0 = {}; { const re = /T\('(g\d\.\w+)', (\d)/g; let m; const src = fs.readFileSync(path.join(root, 'js/math.js'), 'utf8'); while ((m = re.exec(src))) K0[m[1]] = +m[2]; }
console.log('calibration source: ' + ctx.MathGen.calSource);
const R = lib.measure(ctx.MathGen, ctx.Balance, N, K0, g => console.log('grade ' + g + ' done'));
const ev = lib.evaluate(R);
fs.writeFileSync(out, lib.markdown(R, ev, N));
console.log('wrote ' + out + '  bar: ' + (ev.bar.length - ev.fails) + '/' + ev.bar.length);
['score', 'effort'].forEach(l => console.log(l + ' ' + [1, 2, 3, 4, 5].map(g => `G${g} ratio ${ev.summary[l][g].ratio.toFixed(2)} gap ${ev.summary[l][g].gapNext === undefined ? '-' : ev.summary[l][g].gapNext.toFixed(2)}`).join(' | ')));
ev.bar.filter(b => !b.ok).forEach(b => console.log('FAIL ' + b.name + ' :: ' + b.detail));
fs.writeFileSync(out.replace(/\.md$/, '.json'), JSON.stringify(R));
