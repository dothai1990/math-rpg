/* node tools/bake-cal.js
 * Recomputes MathGen's calibration (CAL / MOBFLOOR / FLOOR / MEDF / template mids) from the current sources and rewrites the CAL_BAKED block in js/math.js
 * (same as opening tests.html?nocal=1 and pasting the printed snapshot, but one step). Run it after ANY change of templates, scoring, GRADE_BASE, TARGET_U, BOSS_*. */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const file = path.resolve(__dirname, '..', 'js', 'math.js');
const src = fs.readFileSync(file, 'utf8');
const ctx = { console: console }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(src, ctx, { filename: 'math.js' });
// argument = a file holding the "CALSNAP {...}" line of tools/cal-snapshot.html (browser numbers: use this for the committed table, Node's Math
// functions can differ from the browser's in the last bit and tests.html then fails "CAL_BAKED equals a fresh recalibration").  No argument = Node.
let snap;
if (process.argv[2]) {
  const t = fs.readFileSync(process.argv[2], 'utf8'), i = t.lastIndexOf('CALSNAP {"sig"');
  if (i < 0) { throw new Error('no CALSNAP line in ' + process.argv[2]); }
  const line = t.slice(i + 8).split('\n')[0];
  snap = JSON.parse(line.slice(0, line.lastIndexOf('}') + 1));
  if (snap.sig !== ctx.MathGen.calSnapshot().sig) { throw new Error('snapshot sig ' + snap.sig + ' does not match the current sources ' + ctx.MathGen.calSnapshot().sig); }
} else { snap = ctx.MathGen.recalibrate(); }      // fresh calibration from the sources (not the baked table)
const J = JSON.stringify;
let b = '  var CAL_BAKED = {\n    sig: ' + J(snap.sig) + ',\n    CAL: ' + J(snap.CAL) + ',\n    MOBFLOOR: ' + J(snap.MOBFLOOR) + ',\n    FLOOR: ' + J(snap.FLOOR) + ',\n    MEDF: ' + J(snap.MEDF) + ',\n    tp: {\n';
b += Object.keys(snap.tp).map(g => '      ' + g + ': ' + J(snap.tp[g])).join(',\n') + '\n    }\n  };   // CAL_BAKED (generated)';
const a = src.indexOf('  var CAL_BAKED = {'), e = src.indexOf('};   // CAL_BAKED (generated)') + '};   // CAL_BAKED (generated)'.length;
if (a < 0 || e < a) { throw new Error('CAL_BAKED block not found'); }
fs.writeFileSync(file, src.slice(0, a) + b + src.slice(e));
console.log('CAL_BAKED rewritten, sig ' + snap.sig + ' (calSource was ' + ctx.MathGen.calSource + ')');
