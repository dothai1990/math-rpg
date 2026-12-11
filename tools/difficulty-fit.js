/* node tools/difficulty-fit.js [iterations=10] [samples=150] [grades=12345] [--write]
 * Fits MathGen's TARGET_U knots (js/math.js) so that the MEAN score of the mob questions rises in (nearly) equal steps from stage 0 to stage 7 of a grade.
 * Stage 0 and stage 7 keep the level the pool gives them (they are measured, not fitted).
 * Loop: set knots -> recalibrate (mob / boss floors depend on the target) -> measure the stage means -> move the knots toward the wanted means.
 * Reach limits: some stages cannot reach an even step because their pool is too small (e.g. G3 bàn 2 has only the x / : tables, all ~9 points).
 * The fitter (1) never puts a stage's target more than CAP steps above the mean it wants (no wind-up that would drag the next knots up), and
 * (2) after a few iterations ANCHORS a stage that is stuck at its knot bound to the mean it really gets, then spreads the other stages evenly between
 * the anchors. Output: the TARGET_U table (average of the last 3 iterations); --write puts it into js/math.js. Then run the CAL_BAKED step (tools/bake-cal.js).
 * Not run by the game or the tests. */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.resolve(__dirname, '..');
const lib = require('./difficulty-lib.js');
const args = process.argv.slice(2).filter(a => a[0] !== '-'), WRITE = process.argv.indexOf('--write') >= 0;
const ITER = +(args[0] || 10), N = +(args[1] || 150), GR = (args[2] || '12345').split('').map(Number);
const file = path.join(root, 'js', 'math.js');
const ctx = { console: console }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/balance.js'), 'utf8'), ctx, { filename: 'balance.js' });
vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: 'math.js' });
const MG = ctx.MathGen, BL = ctx.Balance, U = MG.targetU;
const CAP = 1.0, MINSTEP = 0.02, GAIN = 0.8;
function mean(g, k, n) { return lib.stats(lib.sample(MG, BL, g, k, 'mob', n, 100 * g + k, null)).score; }
function relinear(W, anchor) {                     // even steps between consecutive anchored stages
  const a = [0, 1, 2, 3, 4, 5, 6, 7].filter(k => anchor[k] !== undefined);
  for (let i = 0; i + 1 < a.length; i++) { for (let k = a[i]; k <= a[i + 1]; k++) { W[k] = anchor[a[i]] + (anchor[a[i + 1]] - anchor[a[i]]) * (k - a[i]) / (a[i + 1] - a[i]); } }
}
const W = {}, anchor = {}, hist = {}, stuck = {};
let snap = MG.recalibrate(true);
for (const g of GR) {
  for (let k = 0; k < 8; k++) { U[g][k] = k / 7; }   // start from the straight line
  snap = MG.recalibrate(true);
  anchor[g] = { 0: mean(g, 0, 400), 7: mean(g, 7, 400) }; W[g] = []; relinear(W[g], anchor[g]); hist[g] = []; stuck[g] = [0, 0, 0, 0, 0, 0, 0, 0];
  console.log('G' + g + ' ends ' + anchor[g][0].toFixed(2) + ' -> ' + anchor[g][7].toFixed(2));
}
for (let it = 0; it < ITER; it++) {
  snap = MG.recalibrate(true);
  const line = [];
  for (const g of GR) {
    const lo = snap.CAL[g].lo, range = snap.CAL[g].hi - lo, step = (anchor[g][7] - anchor[g][0]) / 7, A = [];
    let err = 0;
    for (let k = 1; k <= 6; k++) { A[k] = mean(g, k, N); }
    for (let k = 1; k <= 6; k++) {
      const e = W[g][k] - A[k], before = U[g][k];
      err += Math.abs(e);
      let u = U[g][k] + GAIN * e / range;
      u = Math.min(u, (W[g][k] + CAP * step - lo) / range);              // anti-wind-up: target at most CAP steps above the wanted mean
      U[g][k] = Math.max(-0.2, Math.min(1, u));
      // stuck = still far off although the knot sits at a bound (cap above, or no room below)
      stuck[g][k] = Math.abs(e) > 0.25 * step && (Math.abs(U[g][k] - before) < 0.5 * Math.abs(GAIN * e / range)) ? stuck[g][k] + 1 : 0;
    }
    for (let k = 1; k <= 6; k++) { U[g][k] = Math.max(U[g][k], U[g][k - 1] + MINSTEP); }
    for (let k = 6; k >= 1; k--) { U[g][k] = Math.min(U[g][k], U[g][k + 1] - MINSTEP); }
    if (it >= 2 && it <= ITER - 4) {                 // anchor stuck stages at what they really reach, respread the rest
      let changed = false;
      for (let k = 1; k <= 6; k++) { if (stuck[g][k] >= 2 && anchor[g][k] === undefined) { anchor[g][k] = A[k]; changed = true; } }
      if (changed) { relinear(W[g], anchor[g]); }
    }
    hist[g].push(U[g].slice());
    line.push('G' + g + ' err/step ' + (err / 6 / step).toFixed(2) + ' A ' + A.slice(1).map(x => x.toFixed(2)).join(' ') + (Object.keys(anchor[g]).length > 2 ? ' anchors ' + Object.keys(anchor[g]).join(',') : ''));
  }
  console.log('iter ' + (it + 1) + ':\n  ' + line.join('\n  '));
}
const final = {};
for (const g of GR) {
  const last = hist[g].slice(-3);
  final[g] = [0].concat([1, 2, 3, 4, 5, 6].map(k => +(last.reduce((s, h) => s + h[k], 0) / last.length).toFixed(4)), [1]);
  console.log('G' + g + ' want ' + W[g].map(x => x.toFixed(2)).join(' '));
}
const all = {}; for (let g = 1; g <= 5; g++) { all[g] = final[g] || U[g]; }
const block = '  var TARGET_U = {\n' + [1, 2, 3, 4, 5].map(g => '    ' + g + ': [' + all[g].map(x => +(+x).toFixed(4)).join(', ') + ']').join(',\n') + '\n  };';
console.log(block);
if (WRITE) {
  const src = fs.readFileSync(file, 'utf8'), a = src.indexOf('  var TARGET_U = {'), e = src.indexOf('};', a) + 2;
  fs.writeFileSync(file, src.slice(0, a) + block + src.slice(e));
  console.log('written to js/math.js (now refresh CAL_BAKED: tools/bake-cal.js)');
}
