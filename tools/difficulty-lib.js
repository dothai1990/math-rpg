/* difficulty-lib.js - shared by tools/difficulty-measure.js (node) and tests.html (browser).
 * Two independent difficulty metrics for a question stream and the acceptance bar of the "smooth ramp" rule (SPEC v5):
 *   score  = MathGen's own score (scoreOf + grade base + bonus)
 *   effort = text-only proxy in "seconds of mental work" (digit operations, carries/borrows, table facts, decimals, reading); it never calls scoreOf.
 */
(function (root) {
  'use strict';
  function parseNum(s) { return parseFloat(s.replace(',', '.')); }
  function digs(s) { var p = s.split(','); return p[0].replace(/^0+(?=\d)/, '').length + (p[1] ? p[1].length : 0); }
  function carryCount(a, b, sub) {
    var c = 0, k = 0, s, x, y;
    a = Math.round(a); b = Math.round(b);
    while (a > 0 || b > 0) {
      if (!sub) { s = a % 10 + b % 10 + k; k = s >= 10 ? 1 : 0; } else { x = a % 10 - k; y = b % 10; k = x < y ? 1 : 0; }
      c += k; a = Math.floor(a / 10); b = Math.floor(b / 10);
    }
    return c;
  }
  var EASY = { 10: 1, 100: 1, 1000: 1 }, HALF = { 20: 1, 25: 1, 30: 1, 40: 1, 50: 1 };
  var UNITS = ' km h s m dm cm mm g kg l ml ha giờ phút giây ngày năm tháng tuần thế kỉ tấn tạ yến lần π của với là ';
  function analyzeText(text) {
    var t = text.replace(/(\d) (\d{3})(?!\d)/g, '$1$2').replace(/(\d) (\d{3})(?!\d)/g, '$1$2');   // "45 000" -> "45000"
    var nums = t.match(/\d+(?:,\d+)?/g) || [], carry = 0, work = 0, ops = 0, m, a, b, da, db, dec, sc, c, cost;
    var re = /(\d+(?:,\d+)?)\s*([+−×:])\s*(?=(\d+(?:,\d+)?))/g;
    while ((m = re.exec(t))) {
      a = parseNum(m[1]); b = parseNum(m[3]); da = digs(m[1]); db = digs(m[3]); ops++;
      dec = (m[1].indexOf(',') >= 0 || m[3].indexOf(',') >= 0) ? 1.5 : 1;
      if (m[2] === '+' || m[2] === '−') {
        sc = dec > 1 ? 100 : 1; c = carryCount(a * sc, b * sc, m[2] === '−'); carry += c;
        cost = m[2] === '+' ? 1.0 + 0.7 * (Math.max(da, db) - 1) + 1.3 * c : 1.2 + 0.8 * (Math.max(da, db) - 1) + 1.6 * c;
        if (a % 10 === 0 && b % 10 === 0 && a > 10 && b > 10) { cost *= 0.7; }              // round numbers
      } else if (m[2] === '×') {
        if (EASY[a] || EASY[b]) { cost = 0.6; }
        else if (da === 1 && db === 1) { cost = 1.5 + (a >= 6 && b >= 6 ? 1.8 : (a >= 6 || b >= 6 ? 0.8 : 0)); }
        else { cost = 1.5 * da * db + 1.0; if (HALF[a] || HALF[b]) { cost *= 0.6; } }
      } else {
        if (EASY[b]) { cost = 0.8; }
        else { cost = 2.0 + 1.2 * db * Math.max(1, da - db + 1); if (b === 2 || b === 5) { cost *= 0.7; } }
      }
      work += cost * dec;
    }
    var frac = (t.match(/\d+\/\d+/g) || []).length;
    var words = t.replace(/[0-9,.;:()?=+−×÷\/%²³-]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 2 && UNITS.indexOf(' ' + w.toLowerCase() + ' ') < 0; }).length;
    if (!ops && nums.length >= 2) { work += 2.5 * (nums.length - 1); }                    // formula / word item: one implicit operation per extra number
    work += 2.0 * frac + 0.25 * Math.min(words, 12) + 0.3 * Math.max(0, nums.length - 1) + 1.0 * (t.match(/\(/g) || []).length + (t.indexOf('?') >= 0 ? 1.5 : 0) + (t.indexOf('%') >= 0 ? 1.5 : 0);
    return { work: work, carry: carry, nums: nums.length, digits: nums.reduce(function (s, x) { return s + digs(x); }, 0), ops: Math.max(ops, nums.length - 1) };
  }
  function quant(a, p) { var s = a.slice().sort(function (x, y) { return x - y; }), pos = p * (s.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos); return s[lo] + (s[hi] - s[lo]) * (pos - lo); }
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) { s += a[i]; } return s / a.length; }

  // one cell of the table: n questions at stage k (0..7) of grade g, drawn like game.js does (mob: d = k/7 +/- 0.04; bàn 4 = mini, bàn 8 = boss)
  // k0of: optional {templateId: k0} to measure the share of the newest template
  function sample(MG, BL, g, k, kind, n, seed, k0of) {
    var rng = BL.rng(seed), s = (g - 1) * 8 + k, recent = [], rows = [], i, df, p, a, adv;
    for (i = 0; i < n; i++) {
      df = BL.difficultyFor(s, kind, rng);
      p = MG.generate(df.grade, df.d, { rng: rng, boss: kind !== 'mob', recent: recent });
      recent.push({ text: p.text, kind: p.kind }); if (recent.length > 12) { recent.shift(); }
      a = analyzeText(p.text); adv = /\.adv/.test(p.kind);
      rows.push({ score: p.score, work: a.work, carry: a.carry > 0 ? 1 : 0, nums: a.nums, digits: a.digits, newest: (!adv && k0of && k0of[p.kind] === k) ? 1 : 0, adv: adv ? 1 : 0 });
    }
    return rows;
  }
  function stats(rows) {
    var sc = rows.map(function (r) { return r.score; }), w = rows.map(function (r) { return r.work; });
    function mm(key) { return mean(rows.map(function (r) { return r[key]; })); }
    return { score: mean(sc), s10: quant(sc, 0.1), s90: quant(sc, 0.9), eff: mean(w), e10: quant(w, 0.1), e90: quant(w, 0.9), carry: mm('carry'), nums: mm('nums'), dig: mm('digits'), newest: mm('newest'), adv: mm('adv') };
  }
  // R[g][k] = { mob: stats, boss?: stats (k = 3 mini, k = 7 boss) }
  function measure(MG, BL, n, k0of, onGrade) {
    var R = {}, g, k, e;
    for (g = 1; g <= 5; g++) {
      R[g] = [];
      for (k = 0; k < 8; k++) {
        e = { mob: stats(sample(MG, BL, g, k, 'mob', n, 100 * g + k, k0of)) };
        if (k === 3) { e.boss = stats(sample(MG, BL, g, k, 'mini', n, 900 + 100 * g + k, k0of)); }
        if (k === 7) { e.boss = stats(sample(MG, BL, g, k, 'boss', n, 900 + 100 * g + k, k0of)); }
        R[g].push(e);
      }
      if (onGrade) { onGrade(g); }
    }
    return R;
  }
  // acceptance bar -> { bar: [{name, ok, detail}], fails, summary }
  function evaluate(R) {
    var bar = [], fails = 0, summary = {}, specs = [['score', 'score', 's90'], ['effort', 'eff', 'e90']], si, g, i;
    function chk(name, ok, detail) { bar.push({ name: name, ok: ok, detail: detail }); if (!ok) { fails++; } }
    for (si = 0; si < specs.length; si++) {
      var label = specs[si][0], key = specs[si][1], p90key = specs[si][2];
      summary[label] = {};
      for (g = 1; g <= 5; g++) {
        var m = R[g].map(function (e) { return e.mob[key]; }), p9 = R[g].map(function (e) { return e.mob[p90key]; });
        // p90 of 150-400 samples wobbles by ~0.05, so a dip of up to 10% of the step is allowed
        var steps = [], dec = true, bd = [], bossOk = true;
        for (i = 1; i < 8; i++) { steps.push(m[i] - m[i - 1]); if (p9[i] < p9[i - 1] - 0.1 * Math.abs(steps[i - 1])) { dec = false; } }
        var med = quant(steps, 0.5), mx = Math.max.apply(null, steps);
        if (label === 'score') {
          chk('G' + g + ' score: stage means strictly increase', steps.every(function (x) { return x > 0; }), steps.map(function (x) { return x.toFixed(2); }).join(' '));
          chk('G' + g + ' score: biggest step <= 1.6 x median step', mx <= 1.6 * med + 1e-9, 'ratio ' + (mx / med).toFixed(2) + ' (' + mx.toFixed(2) + ' vs median ' + med.toFixed(2) + ')');
          chk('G' + g + ' score: p90 non-decreasing', dec, p9.map(function (x) { return x.toFixed(2); }).join(' '));
        } else {   // the text-only proxy is a sanity check (it cannot read every topic: rounding, units, shapes look cheap): no step > 2.5x the median step, no fall > 1 median step
          var mn = Math.min.apply(null, steps);
          chk('G' + g + ' effort: median step > 0, biggest step <= 2.5 x median, no fall > 1 median step', med > 0 && mx <= 2.5 * med + 1e-9 && mn >= -med - 1e-9,
              'steps ' + steps.map(function (x) { return x.toFixed(2); }).join(' ') + ' (median ' + med.toFixed(2) + ', max ' + (mx / med).toFixed(2) + 'x, min ' + (mn / med).toFixed(2) + 'x)');
        }
        [3, 7].forEach(function (k) { var d = R[g][k].boss[key] - m[k]; bd.push((d / med).toFixed(2)); if (!(d > 0 && d <= 2 * med + 1e-9)) { bossOk = false; } });
        if (label === 'score') { chk('G' + g + ' score: boss harder than that stage\'s mobs by <= 2 median steps', bossOk, 'mini/boss = ' + bd.join(' / ') + ' median steps'); }   // the effort proxy cannot read the boss-only puzzle items: listed in the table, not judged
        summary[label][g] = { med: med, ratio: mx / med, first: m[0], last: m[7], s5: m[5] };
        if (g < 5 && label === 'score') {
          var n1 = R[g + 1][0].mob[key], gap = n1 - m[7];
          chk('G' + g + '->G' + (g + 1) + ' ' + label + ': next grade starts in [stage 5, last + 1 median step]', n1 <= m[7] + med + 1e-9 && n1 >= m[5], 'gap ' + gap.toFixed(2) + ' = ' + (gap / med).toFixed(2) + ' median steps');
          summary[label][g].gapNext = gap / med;
        }
      }
    }
    return { bar: bar, fails: fails, summary: summary };
  }
  function markdown(R, ev, n) {
    var f = function (x, d) { return x.toFixed(d === undefined ? 2 : d); }, pc = function (x) { return Math.round(x * 100) + '%'; }, md, g, k, label, s;
    md = '# Difficulty ramp report (' + n + ' samples per cell)\n\nGenerated by `tools/difficulty-measure.js`. Mobs use d = k/7 +/-0.04 (Balance.difficultyFor); bàn 4 (mini) and bàn 8 (boss) use the boss path. **score** = MathGen score; **effort** = text-only proxy in "seconds of mental work" (digit operations, carries/borrows, table facts, decimals, reading) that does not use scoreOf.\n';
    for (g = 1; g <= 5; g++) {
      md += '\n## Grade ' + g + '\n\n| k | mob score mean | p10 | p90 | mob effort mean | p10 | p90 | carry/borrow | terms | digits | newest tpl | boss score | boss effort |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n';
      for (k = 0; k < 8; k++) {
        var e = R[g][k], m = e.mob;
        md += '| ' + k + ' | ' + f(m.score) + ' | ' + f(m.s10) + ' | ' + f(m.s90) + ' | ' + f(m.eff, 1) + ' | ' + f(m.e10, 1) + ' | ' + f(m.e90, 1) + ' | ' + pc(m.carry) + ' | ' + f(m.nums, 1) + ' | ' + f(m.dig, 1) + ' | ' + pc(m.newest) + ' | ' + (e.boss ? f(e.boss.score) + ' (' + (k === 3 ? 'mini' : 'boss') + ', adv ' + pc(e.boss.adv) + ')' : '') + ' | ' + (e.boss ? f(e.boss.eff, 1) : '') + ' |\n';
      }
    }
    md += '\n## Step summary\n\n| grade | metric | median step | biggest step / median | first | last | gap to next grade (median steps) |\n|---|---|---|---|---|---|---|\n';
    ['score', 'effort'].forEach(function (lb) { for (g = 1; g <= 5; g++) { s = ev.summary[lb][g]; md += '| G' + g + ' | ' + lb + ' | ' + f(s.med) + ' | ' + f(s.ratio) + ' | ' + f(s.first) + ' | ' + f(s.last) + ' | ' + (s.gapNext === undefined ? '' : f(s.gapNext)) + ' |\n'; } });
    md += '\n## Acceptance bar (' + (ev.bar.length - ev.fails) + '/' + ev.bar.length + ' pass)\n\n| check | result | detail |\n|---|---|---|\n' + ev.bar.map(function (b) { return '| ' + b.name + ' | ' + (b.ok ? 'PASS' : '**FAIL**') + ' | ' + b.detail + ' |'; }).join('\n') + '\n';
    return md;
  }
  var lib = { analyzeText: analyzeText, quant: quant, sample: sample, stats: stats, measure: measure, evaluate: evaluate, markdown: markdown };
  if (typeof module !== 'undefined' && module.exports) { module.exports = lib; } else { root.DiffLib = lib; }
})(typeof window !== 'undefined' ? window : this);
