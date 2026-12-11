/* math.js - window.MathGen : kids' math question generator (grades 1..5).
 *
 * Every question is an expression tree.  Values are stored as integers scaled by 100
 * ("hundredths") so decimals (grade 5) are exact.  The text, the answer and the
 * difficulty features are all derived from the tree, so they can never disagree.
 *
 *   MathGen.generate(grade, d, opts) -> { text, answer, answerText, score, kind }
 *   MathGen.check(problem, input)    -> boolean
 *   MathGen.target(grade, d)         -> target difficulty score
 *
 * Content follows the Vietnamese school year (CT GDPT 2018, Toan 1-5): world N = grade N, stage k = 0..7 is the k-th eighth of
 * the year.  Every template has a first stage k0 (see TEMPLATES); it can only appear from d = k0/7 - 0.05, so early stages never
 * use topics taught later.  A boss only raises the target score (d + 0.12), never the set of unlocked topics.
 */
(function (global) {
  'use strict';

  var SC = 100;                       // fixed-point scale (hundredths)
  var MINUS = '−';
  var TIMES = '×';
  var SYM = { '+': '+', '-': MINUS, '*': TIMES, '/': ':' };
  var PREC = { '+': 1, '-': 1, '*': 2, '/': 2 };
  var MAXV = { 1: 100, 2: 1000, 3: 99999, 4: 1000000, 5: 10000 };   // max value of any number shown / answer (G4: round numbers only above 1000)
  var CANDIDATES = 60;
  var MAX_LEN = 44;                  // the battle UI shrinks long questions: at most 44 characters (almost all are <= 30; only the two-vehicle boss item is about 42)
  var SEL_SIGMA = 0.15;              // selection sigma as a fraction of the grade's score range
  var PULL = 0.1;                      // how far (0..1) a recently taught topic is judged against its own typical score instead of the target
  var BOSS_SHIFT = 0.12;
  // a boss question scores at least the BOSS_FLOOR_Q quantile of its stage's mob questions, and every "nâng cao" template is calibrated to sit
  // just above that floor (v5, SPEC §0a: was 0.9 and raise-only, which put bosses 2-4 stage steps above their mobs; now <= 2 steps)
  var BOSS_FLOOR_Q = 0.75, BOSS_MED_Q = 0.55;
  // curriculum-year offset added to every score so that a harder grade is harder across the whole scale.
  // v5: chosen so that the first stage of grade n+1 sits just above the last stage of grade n (about 0.9 of a median step), measured with tools/difficulty-measure.js
  // (the offset only moves the reported score: selection, target and floors are all relative to the calibrated scores, so it never changes which questions are asked).
  var GRADE_BASE = { 1: 0, 2: 2.2, 3: 5.1, 4: 8.9, 5: 14.2 };

  // ------------------------------------------------------------------ random helpers
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function ri(r, a, b) { return a + Math.floor(r() * (b - a + 1)); }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
  function chance(r, p) { return r() < p; }
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }

  // ------------------------------------------------------------------ expression tree
  function N(n) { return { t: 'n', v: n * SC }; }          // integer leaf
  function H(h) { return { t: 'n', v: h }; }               // leaf given in hundredths
  function Q(n) { return { t: 'q', v: n * SC }; }          // the missing number (integer), v = its true value
  function B(o, l, r) { return { t: 'o', o: o, l: l, r: r, v: 0 }; }
  function EQ(tree) { return { eq: true, tree: tree }; }   // "tree = value"

  // Evaluate bottom-up in exact integer arithmetic. null = invalid (negative or inexact).
  function ev(n) {
    if (n.t !== 'o') { return n.v; }
    var a = ev(n.l), b = ev(n.r), v = null;
    if (a !== null && b !== null) {
      if (n.o === '+') { v = a + b; }
      else if (n.o === '-') { v = a - b; if (v < 0) { v = null; } }
      else if (n.o === '*') { v = a * b; v = (v % SC === 0) ? v / SC : null; }
      else if (b !== 0) { v = a * SC; v = (v % b === 0) ? v / b : null; }
    }
    n.v = v;
    return v;
  }

  function validTree(n, grade) {
    if (n.v === null || n.v === undefined || n.v < 0) { return false; }
    if (n.v / SC > MAXV[grade]) { return false; }
    if (grade < 5 && n.v % SC !== 0) { return false; }
    if (n.t === 'o') { return validTree(n.l, grade) && validTree(n.r, grade); }
    return true;
  }

  var GROUP = false;                   // true while a G3/G4 question with a number >= 10 000 is being written: thousands get a space ("45 000")
  var CTX = { triv: false, hk2: false };           // G1 only: set by generate() from bàn2 on (no operand 0 or 1)
  function grp(i) { return String(i).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function num(v) {                    // scaled int -> VN text, decimal comma
    var i = Math.floor(v / SC), f = v % SC;
    if (f === 0) { return GROUP ? grp(i) : String(i); }
    var s = (f < 10 ? '0' : '') + f;
    if (s.charAt(1) === '0') { s = s.charAt(0); }
    return i + ',' + s;
  }

  function needParens(child, parentOp, isRight) {
    if (child.t !== 'o' || !parentOp) { return false; }
    var cp = PREC[child.o], pp = PREC[parentOp];
    return cp < pp || (cp === pp && isRight && (parentOp === '-' || parentOp === '/'));
  }

  function show(n, parentOp, isRight) {
    if (n.t === 'n') { return num(n.v); }
    if (n.t === 'q') { return '?'; }
    var s = show(n.l, n.o, false) + ' ' + SYM[n.o] + ' ' + show(n.r, n.o, true);
    return needParens(n, parentOp, isRight) ? '(' + s + ')' : s;
  }

  // ------------------------------------------------------------------ difficulty features and score
  var TABLE_HARD = [0, 0, 0.1, 0.35, 0.4, 0.15, 0.6, 0.85, 0.9, 0.85, 0.1, 0.5, 0.6];  // by factor 0..12
  var OP_W = { '+': 0.4, '-': 0.6, '*': 1.0, '/': 1.2 };

  function digitCount(i) { return String(i).length; }
  function decPlaces(v) { return v % SC === 0 ? 0 : (v % 10 === 0 ? 1 : 2); }
  function isPow10(n) { return n === 10 || n === 100 || n === 1000; }

  function carries(a, b) {
    var c = 0, k = 0;
    while (a > 0 || b > 0) {
      var s = (a % 10) + (b % 10) + k;
      k = s >= 10 ? 1 : 0; c += k;
      a = Math.floor(a / 10); b = Math.floor(b / 10);
    }
    return c;
  }
  function borrows(a, b) {
    var c = 0, k = 0;
    while (a > 0 || b > 0) {
      var x = (a % 10) - k, y = b % 10;
      if (x < y) { c++; k = 1; } else { k = 0; }
      a = Math.floor(a / 10); b = Math.floor(b / 10);
    }
    return c;
  }
  function factorHard(v) {             // v is scaled
    if (v % SC !== 0) { return 0.3; }
    var n = v / SC;
    if (isPow10(n)) { return 0.05; }
    return n > 12 ? 0 : TABLE_HARD[n];
  }
  function digs(v) { return digitCount(Math.floor(v / SC)) + decPlaces(v); }

  function analyze(root) {
    var f = {
      ops: [], leafDigits: 0, carries: 0, tableMax: 0, mulCost: 0, parens: 0,
      hasLow: false, hasHigh: false, maxV: 0, dec: 0, missing: 0
    };
    (function walk(n, parentOp, isRight, parent) {
      if (n.v > f.maxV) { f.maxV = n.v; }
      var dp = decPlaces(n.v);
      if (dp > f.dec) { f.dec = dp; }
      if (n.t === 'q') { f.missing = (parent && (parent.o === '*' || parent.o === '/')) ? 1.6 : 1.0; }
      if (n.t !== 'o') { f.leafDigits += digitCount(Math.floor(n.v / SC)); return; }
      f.ops.push(n.o);
      if (PREC[n.o] === 1) { f.hasLow = true; } else { f.hasHigh = true; }
      if (n.o === '+') { f.carries += carries(n.l.v, n.r.v); }
      else if (n.o === '-') { f.carries += borrows(n.l.v, n.r.v); }
      else {
        var x = n.l.v, y = n.r.v;                 // '*': factors; '/': dividend, divisor
        var h, c;
        if (n.o === '*') {
          h = Math.max(factorHard(x), factorHard(y));
          c = (isPow10(x / SC) || isPow10(y / SC)) ? 0 : Math.max(0, digs(x) * digs(y) - 1);
        } else {
          h = Math.max(factorHard(y), factorHard(n.v));
          c = (isPow10(y / SC)) ? 0 : Math.max(0, digs(y) * digs(n.v) - 1);
        }
        if (h > f.tableMax) { f.tableMax = h; }
        f.mulCost += c;
      }
      if (needParens(n, parentOp, isRight)) { f.parens++; }
      walk(n.l, n.o, false, n);
      walk(n.r, n.o, true, n);
    })(root, null, false, null);
    return f;
  }

  function scoreOf(f) {
    var s = 0, i;
    for (i = 0; i < f.ops.length; i++) { s += OP_W[f.ops[i]]; }
    s += 0.8 * (f.ops.length - 1);                         // number of terms
    s += 0.9 * Math.log(f.maxV / SC + 1) / Math.LN10;      // magnitude of the biggest number
    s += 0.12 * f.leafDigits;                              // digits per operand
    s += 0.45 * Math.min(f.carries, 6);                    // carries / borrows
    s += 1.4 * f.tableMax;                                 // multiplication-table hardness
    s += 0.3 * f.mulCost;                                  // multi-digit multiplication / division effort
    if (f.hasLow && f.hasHigh) { s += 0.9; }               // mixed precedence
    s += 0.8 * Math.min(f.parens, 2);                      // parentheses
    s += 2.2 * f.missing;                                  // missing operand
    s += 2.6 * f.dec;                                      // decimal places
    return s;
  }

  // ------------------------------------------------------------------ candidate builder
  function holeValue(n) {
    if (n.t === 'q') { return n.v; }
    if (n.t !== 'o') { return null; }
    var a = holeValue(n.l);
    return a !== null ? a : holeValue(n.r);
  }

  // Mental-math cap (grades 4 and 5).  The player has 15 s or less to compute AND type the answer,
  // so a candidate is rejected unless it is solvable in about 10 s:
  //   - at most 3 terms (2 operators);
  //   - a product needs an easy factor: <= 12, or 20/25/30/40/50/100/1000 (decimal x decimal: one factor < 1, or both < 10);
  //   - a divisor is a whole number that is easy in the same sense (no decimal divisor);
  //   - G4: division answers <= 999 (3 digits); every number <= 9999 (MAXV);
  //   - G5: every number has <= 4 significant digits; in a 3-term decimal expression every
  //     intermediate (non-final) result has <= 3 significant digits.
  var EASY_FACTORS = [20, 25, 30, 40, 50, 100, 1000];
  function easyInt(n) { return n <= 12 || EASY_FACTORS.indexOf(n) >= 0; }
  function sigDigits(v) {                                  // v scaled; leading "0," does not count
    if (v % SC === 0) { return digitCount(v / SC); }
    return (v >= SC ? digitCount(Math.floor(v / SC)) : 0) + decPlaces(v);
  }
  function mulOk(x, y) {                                   // scaled factors
    var xi = x % SC === 0, yi = y % SC === 0;
    if (x === 10 || y === 10) { return true; }              // x 0,1 is a place-value shift
    if (xi && yi) { return easyInt(x / SC) || easyInt(y / SC); }
    if (xi || yi) { return easyInt((xi ? x : y) / SC); }
    return x < SC || y < SC || (x < 10 * SC && y < 10 * SC);
  }
  function mentalOk(grade, root) {
    if (grade < 4) { return true; }
    var ops = 0, decimal = false, midSig = 0, good = true;
    (function walk(n, isRoot) {
      if (!good) { return; }
      if (n.v % SC !== 0) { decimal = true; }
      if (grade === 5 && sigDigits(n.v) > 4) { good = false; return; }
      if (n.t !== 'o') { return; }
      ops++;
      if (!isRoot && sigDigits(n.v) > midSig) { midSig = sigDigits(n.v); }
      if (n.o === '*' && !mulOk(n.l.v, n.r.v)) { good = false; }
      if (n.o === '*' && grade === 5 && (n.l.v % SC !== 0 || n.r.v % SC !== 0) && !isPow10(n.l.v / SC) && !isPow10(n.r.v / SC) &&
          sigDigits(n.l.v) + sigDigits(n.r.v) > 3) { good = false; }   // decimal products: at most 3 significant digits in total
      if (n.o === '/') {
        if (n.r.v % SC !== 0 || !easyInt(n.r.v / SC)) { good = false; }
        if (grade === 4 && n.v / SC > 999) { good = false; }
      }
      walk(n.l, false); walk(n.r, false);
    })(root, true);
    if (!good || ops > 2) { return false; }
    return !(grade === 5 && decimal && ops === 2 && midSig > 3);
  }

  function walkNodes(n, fn) { fn(n); if (n.t === 'o') { walkNodes(n.l, fn); walkNodes(n.r, fn); } }
  // Extra quality rules on a tree: no cancelling patterns (a - a, x + b - b), G1 trivia, G4 no +/- one-digit, G4 x25 only with a
  // multiple of 4, G3 HK2 no +/- 1000 steps.
  function extraOk(grade, tpl, root) {
    var good = true;
    walkNodes(root, function (n) {
      if (!good) { return; }
      if (n.t !== 'o') { if (grade === 1 && CTX.triv && n.v <= SC) { good = false; } return; }
      var pm = n.o === '+' || n.o === '-';
      if (n.o === '-' && n.l.v === n.r.v) { good = false; return; }
      if (pm && n.l.t === 'o' && (n.l.o === '+' || n.l.o === '-') && n.l.o !== n.o && (n.l.r.v === n.r.v || (n.l.o === '+' && n.l.l.v === n.r.v))) { good = false; return; }
      if (grade === 4 && pm && (n.l.v < 10 * SC || n.r.v < 10 * SC)) { good = false; return; }
      if (grade === 3 && tpl.k0 >= 4 && pm && (n.l.v === 1000 * SC || n.r.v === 1000 * SC || n.l.v === 10000 * SC || n.r.v === 10000 * SC)) { good = false; return; }
      if (grade === 4 && n.o === '*' && tpl.id !== 'g4.smartmul') {
        if ((n.l.v === 25 * SC && n.r.v % (4 * SC) !== 0) || (n.r.v === 25 * SC && n.l.v % (4 * SC) !== 0)) { good = false; }
      }
    });
    return good;
  }

  function finalize(grade, tpl, res) {
    if (!res) { return null; }
    if (res.pct || res.cx) {                               // custom text (percent / word-style question): own text, real or proxy tree for the score
      var pv = ev(res.tree);
      if (pv === null || res.ans < 0 || res.ans / SC > MAXV[grade] || res.text.length > MAX_LEN + (res.unit ? 4 : 0)) { return null; }
      if (grade === 1 && res.ans <= SC) { return null; }
      return { text: res.text, unit: res.unit, answer: res.ans / SC, answerText: num(res.ans), score: (res.flat !== undefined ? res.flat : scoreOf(analyze(res.tree))) + GRADE_BASE[grade] + tpl.bonus + res.bonus, kind: tpl.id, _multi: res.tree.t === 'o' && res.tree.l.t === 'o' };
    }
    var eq = !!res.eq, root = eq ? res.tree : res;
    var v = ev(root);
    if (v === null || !validTree(root, grade) || !mentalOk(grade, root) || !ruleOk(grade, root, tpl.big ? 2 : tpl.k0 >= 4)) { return null; }
    var ans = v;
    if (eq) { ans = holeValue(root); }
    if (ans === null || ans < 0) { return null; }
    if (grade === 1 && (ans <= SC || (eq && CTX.triv && v <= SC))) { return null; }
    if (!extraOk(grade, tpl, root)) { return null; }
    var mx = 0;
    walkNodes(root, function (n) { if (n.v > mx) { mx = n.v; } });
    GROUP = (grade === 3 || grade === 4) && mx >= 10000 * SC;
    var text = show(root, null, false);
    if (eq) { text += ' = ' + num(v); }
    GROUP = false;
    if (text.length > MAX_LEN) { return null; }
    var f = analyze(root);
    return {
      text: text,
      answer: ans / SC,
      answerText: num(ans),
      score: scoreOf(f) + GRADE_BASE[grade] + tpl.bonus,
      kind: tpl.id,
      _multi: f.ops.length >= 2
    };
  }

  // ------------------------------------------------------------------ shared pieces for templates
  function chain(r, start, steps, lo, hi, minStep, maxStep) {   // +/- chain that stays inside [lo, hi]
    var cur = start, node = N(start);
    for (var i = 0; i < steps; i++) {
      var canAdd = cur + minStep <= hi, canSub = cur - minStep >= lo;
      if (!canAdd && !canSub) { return null; }
      var add = canAdd && (!canSub || chance(r, 0.5));
      var mx = add ? Math.min(maxStep, hi - cur) : Math.min(maxStep, cur - lo);
      var s = ri(r, minStep, mx);
      node = B(add ? '+' : '-', node, N(s));
      cur += add ? s : -s;
    }
    return node;
  }
  function split(r, total, minPart) {                    // total = a + b
    var a = ri(r, minPart, total - minPart);
    return [a, total - a];
  }
  function dec(r, intMax, dp, intMin) {                  // random decimal, result in hundredths
    var ip = ri(r, intMin || 0, intMax), frac = 0;
    if (dp === 1) { frac = ri(r, 1, 9) * 10; }
    else if (dp === 2) { do { frac = ri(r, 1, 99); } while (frac % 10 === 0); }
    var h = ip * SC + frac;
    return h <= 0 ? 10 : h;
  }
  function rnd(r, lo, hi) { return ri(r, lo, hi); }
  function swapMaybe(r, op, a, b) { return chance(r, 0.5) ? B(op, a, b) : B(op, b, a); }

  // ------------------------------------------------------------------ custom (word-style) questions
  // cx(text, answer, tree, bonus): a question with its own text.  `tree` is a real or proxy expression tree used ONLY for the score.
  // `unit` (optional) = the unit of the ANSWER (cm, cm², m³, km/h ...): shown with the answer in the feedback; the text asks "S = ? cm²" too.
  function cx(text, ans, tree, bonus, unit) { return { cx: true, text: text, ans: Math.round(ans * SC), tree: tree, bonus: bonus || 0, unit: unit }; }
  function cxH(text, ansH, tree, bonus, unit) { return { cx: true, text: text, ans: ansH, tree: tree, bonus: bonus || 0, unit: unit }; }
  // v4.4 unit questions: a sum / difference of quantities written with units ("1 dm 5 cm + 7 cm = ? cm"), never a bare "1 m = ? cm" copy.
  // a, b = [[number text, unit], ...]; ta, tb = the two quantities as trees in the ANSWER unit (they give the score and the answer).
  // The whole text stays <= 32 characters, so Story.splitQ puts the full equation in the orb.
  function uq(parts) { return parts.map(function (x) { return x[0] + ' ' + x[1]; }).join(' '); }
  function uop(a, op, b, unit, ta, tb, whole) {          // whole (optional) = the full tree when the answer unit is the bigger one (sum first, then : 60 / : 100)
    var text = uq(a) + ' ' + SYM[op] + ' ' + uq(b) + ' = ? ' + unit, tree = whole || B(op, ta, tb), v = ev(tree);
    return (text.length > 32 || v === null || v <= 0) ? null : cxH(text, v, tree, 0, unit);
  }
  // Geometry units: one random length unit per question, every side in that unit, area in its square, volume in its cube.
  var LUNITS = ['cm', 'dm', 'm'];
  function lenU(r) { return pick(r, LUNITS); }
  function sq2(u) { return u + '²'; }
  function cu3(u) { return u + '³'; }

  // ------------------------------------------------------------------ GRADE 1
  // HK1 in textbook order: bàn1 (k0) addition with sums <= 6 + 7 - 3 / 3 + ? = 7 (formerly tách số); bàn2 (k1) addition <= 10; bàn3 (k2) subtraction <= 10
  // and ? + a = b; bàn4 (k3) 3-term chains and ? - a = b.  HK2 (k4-7) = within 20, tens, 2-digit +/- 2-digit WITHOUT carrying or
  // borrowing, số liền trước/sau, missing number.  Never crosses a ten.  No operand 0/1 from bàn2 on, no answers
  // 0/1, no a - a / x + b - b (see extraOk and finalize).
  function g1AddTo(r, maxSum) {
    var a = ri(r, 1, maxSum - 1), b = ri(r, 1, maxSum - a);
    return B('+', N(a), N(b));
  }
  function g1Add6(r) { return g1AddTo(r, 6); }
  function g1Add10(r) { return g1AddTo(r, 10); }
  function g1Basic(r) {                                  // 7 - 3 = ?   3 + ? = 7   ? + 3 = 7   (the old "7 gồm 3 và ?", as plain arithmetic in the same range)
    var n = ri(r, 4, 7), a = ri(r, 2, n - 2), f = r();
    if (f < 0.4) { return B('-', N(n), N(a)); }
    return f < 0.7 ? EQ(B('+', N(a), Q(n - a))) : EQ(B('+', Q(n - a), N(a)));
  }
  function g1Sub10(r) {
    var a = ri(r, 3, 10), b = ri(r, 1, a - 2);
    return B('-', N(a), N(b));
  }
  function g1MissAdd(r) {                                 // ? + 3 = 7, 3 + ? = 7
    var c = ri(r, 4, 10), a = ri(r, 2, c - 2), b = c - a;
    return chance(r, 0.5) ? EQ(B('+', Q(a), N(b))) : EQ(B('+', N(b), Q(a)));
  }
  function g1MissSub(r) {                                 // ? - 3 = 4
    var c = ri(r, 4, 10), a = ri(r, 2, c - 2);
    return EQ(B('-', Q(c), N(a)));
  }
  function g1Add20(r) {                                   // 13 + 4
    var a = ri(r, 10, 18), b = ri(r, 1, 9 - (a % 10));
    return chance(r, 0.35) ? B('+', N(b), N(a)) : B('+', N(a), N(b));
  }
  function g1Sub20(r) {                                   // 17 - 5, 15 - 10
    var a = ri(r, 11, 20), u = a % 10;
    var b = (u === 0 || chance(r, 0.12)) ? 10 : ri(r, 1, u);
    return B('-', N(a), N(b));
  }
  function g1Decade(r) {                                  // 30 + 20, 70 - 40, 40 + 5, 45 - 5
    var f = ri(r, 0, 4), t, u;
    if (f <= 1) { t = ri(r, 1, 8); return B('+', N(t * 10), N(ri(r, 1, 9 - t) * 10)); }
    if (f <= 3) { t = ri(r, 2, 9); return B('-', N(t * 10), N(ri(r, 1, t - 1) * 10)); }
    t = ri(r, 1, 9); u = ri(r, 1, 9);
    return chance(r, 0.5) ? B('+', N(t * 10), N(u)) : B('-', N(t * 10 + u), N(u));
  }
  function g1Chain10(r) { return chain(r, ri(r, 2, 9), 2, 1, 10, 1, 9); }
  function g1Chain20(r) { return chain(r, ri(r, 10, 19), 2, 10, 19, 1, 9); }
  function g1Tens(r) {                                    // 34 + 25, 78 - 35: 2-digit +/- 2-digit, no carrying / borrowing
    var at = ri(r, 1, 8), au = chance(r, 0.25) ? 0 : ri(r, 0, 9), add = chance(r, 0.5), bt, bu;
    if (add) { bt = ri(r, 1, 9 - at); bu = ri(r, 0, 9 - au); } else { bt = ri(r, 1, at); bu = ri(r, 0, au); }
    return B(add ? '+' : '-', N(at * 10 + au), N(bt * 10 + bu));
  }
  function g1Neighbor(r) {                                // Số liền sau của 39 là ?
    var n = ri(r, 11, 98), t = n - (n % 10) || 10;
    return chance(r, 0.5) ? cx('Số liền sau của ' + n + ' là ?', n + 1, B('+', N(t), N(2))) : cx('Số liền trước của ' + n + ' là ?', n - 1, B('-', N(t), N(2)));
  }
  function g1Missing(r) {                                 // 14 + ? = 17, 60 - ? = 20 ... (HK2) - never crosses a ten
    var a, b, c, form = ri(r, 0, 3), w = 0.2 + 0.8 * r(), t;
    if (w < 0.45) { c = ri(r, 4, 10); a = ri(r, 2, c - 2); b = c - a; }
    else if (w < 0.75) { a = 10 + ri(r, 1, 7); b = ri(r, 2, 9 - (a % 10)); c = a + b; }
    else { t = ri(r, 1, 8); a = t * 10; b = ri(r, 1, 9 - t) * 10; c = a + b; }
    if (chance(r, 0.5)) { t = a; a = b; b = t; }
    if (form === 0) { return EQ(B('+', Q(a), N(b))); }
    if (form === 1) { return EQ(B('+', N(a), Q(b))); }
    if (form === 2) { return EQ(B('-', N(c), Q(a))); }
    return EQ(B('-', Q(c), N(a)));
  }

  // ------------------------------------------------------------------ GRADE 2
  // Toan 2: crossing ten within 20 -> +/- with carry within 100 -> 3 terms -> tables 2 and 5 -> numbers to 1000.
  function g2Add20(r) {                                   // 8 + 5
    var a = ri(r, 2, 9), b = ri(r, 11 - a, 9);
    return chance(r, 0.5) ? B('+', N(a), N(b)) : B('+', N(b), N(a));
  }
  function g2Sub20(r) {                                   // 13 - 7
    var a = ri(r, 11, 18), b = ri(r, (a % 10) + 1, 9);
    return B('-', N(a), N(b));
  }
  function g2Review(r) {                                  // revision of Grade 1: 2-digit +/- 1-digit, no carry (34 + 5, 47 - 3)
    var a = ri(r, 11, 98), u = a % 10, b;
    if (chance(r, 0.5) && u <= 7) { b = ri(r, 2, 9 - u); return B("+", N(a), N(b)); }
    if (u < 2) { return null; }
    b = ri(r, 2, u);
    return B('-', N(a), N(b));
  }
  function g2Add100(r) {                                  // 38 + 47 (mostly with a carry)
    var a, b, i;
    for (i = 0; i < 8; i++) {
      a = ri(r, 12, 90); b = ri(r, 10, 100 - a);
      if ((a % 10) + (b % 10) >= 10 || chance(r, 0.12)) { break; }
    }
    return B('+', N(a), N(b));
  }
  function g2Sub100(r) {                                  // 62 - 27 (mostly with a borrow)
    var a, b, i;
    for (i = 0; i < 8; i++) {
      a = ri(r, 21, 100); b = ri(r, 10, a - 1);
      if ((a % 10) < (b % 10) || chance(r, 0.12)) { break; }
    }
    return B('-', N(a), N(b));
  }
  function g2Chain3(r) { return chain(r, ri(r, 10, 80), 2, 0, 100, 5, 40); }
  function g2MulF(r, f) { return swapMaybe(r, '*', N(f), N(ri(r, 2, 10))); }              // 2 x 7, 9 x 5
  function g2DivF(r, f) { return B('/', N(f * ri(r, 2, 10)), N(f)); }                       // 14 : 2, 45 : 5
  // 3-digit +/- with AT MOST maxC carries / borrows (a borrow that runs through a zero counts twice, so 600 - 136 never appears);
  // otherwise round tens / hundreds (450 + 30, 700 - 250).
  function g2Big(r, maxC) {
    var a, b, i, add = chance(r, 0.5), form = ri(r, 0, 2);
    for (i = 0; i < 30; i++) {
      if (form <= 1) {                                    // round: multiples of 10 (or a round hundred and a multiple of 10)
        a = (chance(r, 0.4) ? ri(r, 1, 9) * 100 : ri(r, 11, 99) * 10);
        b = chance(r, 0.5) ? ri(r, 1, 9) * 10 : ri(r, 1, 9) * 50;
        if (b > 500 || b < 10) { continue; }
        if (add) { if (a + b > 1000) { continue; } } else if (a <= b) { continue; }
      } else if (add) { a = ri(r, 101, 899); b = ri(r, 11, 999 - a); }
      else { a = ri(r, 111, 999); b = ri(r, 11, a - 1); }
      if ((add ? carries(a, b) : borrows(a, b)) <= maxC) { return B(add ? '+' : '-', N(a), N(b)); }
    }
    return null;
  }
  function g2Carry1(r) {                                  // 356 + 27, 452 - 38: exactly ONE carry / borrow
    var a, b, i, add = chance(r, 0.5);
    for (i = 0; i < 40; i++) {
      a = ri(r, 101, 989); b = ri(r, 11, 99);
      if (a % 10 === 0 || b % 10 === 0) { continue; }
      if (add ? (a + b <= 1000 && carries(a, b) === 1) : (a > b && borrows(a, b) === 1)) { return B(add ? '+' : '-', N(a), N(b)); }
    }
    return null;
  }
  function g2NoCarry1000(r) { return g2Big(r, 0); }       // 345 + 123, 685 - 42, 450 + 30
  function g2AddSub1000(r) { return g2Big(r, 1); }        // 358 + 47, 700 - 250 (one carry / borrow at most)
  function g2Units(r) {                                   // 1 dm 5 cm + 7 cm = ? cm   3 dm − 12 cm = ? cm   1 m − 35 cm = ? cm   1 km − 350 m = ? m
    var f = ri(r, 0, 4), a = ri(r, 1, 4), b = ri(r, 1, 9), c = ri(r, 2, 9), d;
    if (f === 0) { return b + c < 10 ? null : uop([[a, 'dm'], [b, 'cm']], '+', [[c, 'cm']], 'cm', N(10 * a + b), N(c)); }
    if (f === 1) { a = ri(r, 2, 9); d = ri(r, 11, 10 * a - 1); return d % 10 === 0 ? null : uop([[a, 'dm']], '-', [[d, 'cm']], 'cm', N(10 * a), N(d)); }
    if (f === 2) { d = 5 * ri(r, 3, 19); return uop([[1, 'm']], '-', [[d, 'cm']], 'cm', N(100), N(d)); }
    if (f === 3) { return b + c < 10 ? null : uop([[a, 'm'], [b, 'dm']], '+', [[c, 'dm']], 'dm', N(10 * a + b), N(c)); }
    d = 50 * ri(r, 2, 19); return d % 100 === 0 ? null : uop([[1, 'km']], '-', [[d, 'm']], 'm', N(1000), N(d));
  }

  function g2Mixed(r) {                                   // 5 x 4 + 12, 5 x 4 - 8: reading left to right gives the right answer
    var f = pick(r, [2, 5]), n = ri(r, 2, 10), p = f * n;   // (order of operations is a Grade 3 topic: no "12 + 5 x 4", no "50 - 5 x 4")
    var prod = swapMaybe(r, '*', N(f), N(n)), quo = B('/', N(p), N(f));
    var t = chance(r, 0.5) ? prod : quo, tv = t === prod ? p : n;
    if (chance(r, 0.55) && 99 - p >= 3) { return B('+', t, N(ri(r, 3, 99 - p))); }
    return B('-', t, N(ri(r, 1, tv)));
  }
  function g2Missing(r) {                                 // tables 2 and 5 (? x 5 = 30, 45 : ? ... no: finding a divisor is Grade 3) or +/-
    var x, a, c, f, q;
    if (chance(r, 0.3)) {
      var form = ri(r, 0, 3);
      c = ri(r, 20, 100);
      if (form <= 1) {
        a = ri(r, 5, c - 5); x = c - a;
        return EQ(form === 0 ? B('+', Q(x), N(a)) : B('+', N(a), Q(x)));
      }
      if (form === 2) { x = ri(r, 5, c - 5); return EQ(B('-', N(c), Q(x))); }
      x = ri(r, 20, 100); a = ri(r, 5, x - 5);
      return EQ(B('-', Q(x), N(a)));
    }
    f = pick(r, [2, 5]); q = ri(r, 2, 10);
    var k = ri(r, 0, 2);
    if (k === 0) { return EQ(B('*', Q(q), N(f))); }
    if (k === 1) { return EQ(B('*', N(f), Q(q))); }
    return EQ(B('/', Q(f * q), N(f)));
  }

  // ------------------------------------------------------------------ MENTAL-MATH RULE (grades 3-5)
  // This is a speed game: every question must be solvable in the head within ~40 s, not a paper "dat tinh" exercise.
  //  - In every single operation at most ONE operand has more than one non-zero digit.  The other one is a single digit, a
  //    "round" number with exactly one non-zero digit (20, 300, 5000) or - for x and : in grades 4-5 - 25 or 125.
  //    Exceptions (grade 4): 12 x 15 (both factors <= 20) and 360 : 12 (divisor <= 25, quotient <= 50).  Grade 5 adds and
  //    subtracts decimals column-wise, so the rule is only applied to x and : there.
  //  - Size of every number (operands, intermediate results, answer):
  //      G3 HK1 <= 100 (quotient <= 30); G3 HK2 <= 10000 and <= 2 non-zero digits above 1000;
  //      G4 <= 1000 unless round (<= 2 non-zero digits); quotient <= 100 (or round), by a 2-digit divisor <= 50;
  //      G5 whole part <= 100 (place-value shifts x10/x100/x1000 and :10/:100 are exempt).
  function nzOf(v) {                                      // non-zero digits of a scaled value = of the displayed number
    var s = String(Math.round(v)), c = 0, i;
    for (i = 0; i < s.length; i++) { if (s.charAt(i) !== '0') { c++; } }
    return c;
  }
  function simpleV(grade, op, v) {
    return nzOf(v) <= 1 || (grade >= 4 && (op === '*' || op === '/') && (v === 25 * SC || v === 125 * SC));
  }
  function boundOk(grade, hk2, v, wide) {
    var x = v / SC;
    if (grade === 3) { return hk2 ? (x <= (hk2 === 2 ? 99999 : 10000) && (x <= 1000 || nzOf(v) <= 2)) : x <= 100; }
    if (grade === 4) { return x <= 1000 || (nzOf(v) <= 2 && x <= 1000000); }
    return wide ? x < 10000 : Math.floor(x + 1e-9) <= 100;
  }
  function shiftNum(n) { return n.t === 'n' && n.v % SC === 0 && isPow10(n.v / SC); }
  function shiftOp(n) {                                   // x10, x100, x1000, :10, :100
    return (n.o === '*' && (shiftNum(n.l) || shiftNum(n.r))) || (n.o === '/' && (n.r.v === 10 * SC || n.r.v === 100 * SC));
  }
  // Grade 3 = the times tables (bảng cửu chương) only: every multiplication is a x b with 1 <= a, b <= 10, or - HK2 "nhân nhẩm số tròn" -
  // a round number x 1 digit whose non-zero part is a table fact (300 x 4, 2000 x 5, 40 x 6).  A division is the inverse fact:
  // divisor <= 10 and the quotient (without its trailing zeros) <= 10 (56 : 7, 8000 : 4, 80 : 4), never 84 : 4.
  function stripZ(x) { while (x >= 10 && x % 10 === 0) { x /= 10; } return x; }
  function g3MulFact(x, y) {                              // plain integers
    if (x < 1 || y < 1 || x % 1 !== 0 || y % 1 !== 0) { return false; }
    if (x <= 10 && y <= 10) { return true; }
    return (y <= 9 && x > 10 && stripZ(x) <= 9) || (x <= 9 && y > 10 && stripZ(y) <= 9);
  }
  function g3DivFact(a, b) {
    var q = a / b;
    return b >= 1 && b <= 10 && b % 1 === 0 && q >= 1 && q % 1 === 0 && stripZ(q) <= 10;
  }
  function ruleOk(grade, root, hk2) {
    if (grade < 3) { return true; }
    var good = true;
    (function walk(n, wide) {
      if (!good) { return; }
      var sh = grade === 5 && n.t === 'o' && shiftOp(n);
      if (!boundOk(grade, hk2, n.v, wide || sh)) { good = false; return; }
      if (n.t !== 'o') { return; }
      if (grade === 3 && ((n.o === '*' && !g3MulFact(n.l.v / SC, n.r.v / SC)) || (n.o === '/' && !g3DivFact(n.l.v / SC, n.r.v / SC)))) { good = false; return; }
      var a = n.l.v, b = n.r.v, op = n.o, ca = !simpleV(grade, op, a), cb = !simpleV(grade, op, b);
      if (grade === 5 && (op === '+' || op === '-')) { ca = false; }
      if (ca && cb) {
        if (op === '*' && grade === 4 && a % SC === 0 && b % SC === 0 && a <= 20 * SC && b <= 20 * SC) { ca = false; }
        else if (op === '/' && grade === 4 && b % SC === 0 && b <= 25 * SC && n.v <= 9 * SC) { ca = false; }
        else if ((op === '+' || op === '-') && grade === 4 && a >= 1000 * SC && b >= 1000 * SC && nzOf(a) <= 2 && nzOf(b) <= 2) { ca = false; }   // 45 000 + 30 000
        else { good = false; return; }
      }
      if (op === '/') {
        if (grade === 3 && !hk2 && n.v > 30 * SC) { good = false; return; }
        if (grade === 4) {
          // a 2-digit divisor must be round (900 : 20, quotient <= 50) or give a 1-digit quotient (96 : 12); : 10/100/1000 is a place-value shift
          if (b >= 10 * SC && !isPow10(b / SC)) { if (nzOf(b) > 1 ? n.v > 9 * SC : n.v > 50 * SC) { good = false; return; } }
          if (n.v > 100 * SC && nzOf(n.v) > 1) { good = false; return; }
        }
      }
      walk(n.l, sh && (op === '/' || shiftNum(n.l)));
      walk(n.r, sh && shiftNum(n.r));
    })(root, false);
    return good;
  }
  // first sample of fn() that evaluates, is valid and obeys the rule (null if none after `tries` samples)
  function rej(r, grade, hk2, fn, tries) {
    for (var i = 0; i < (tries || 16); i++) {
      var t = fn(), root = t && t.eq ? t.tree : t;
      if (root && ev(root) !== null && validTree(root, grade) && mentalOk(grade, root) && ruleOk(grade, root, hk2)) { return t; }
    }
    return null;
  }
  function simples(lo, hi) {                              // single digit or round numbers (d x 10^e) in [lo, hi]
    var out = [], e, d, v;
    for (e = 0; e <= 5; e++) { for (d = 1; d <= 9; d++) { v = d * Math.pow(10, e); if (v >= lo && v <= hi) { out.push(v); } } }
    return out;
  }
  function sp(r, lo, hi) { var l = simples(lo, hi); return l.length ? pick(r, l) : null; }
  function twoNz(r, scale) {                              // x.y x scale  (two non-zero digits, e.g. 3500 / 350)
    return ri(r, 1, 9) * scale + ri(r, 1, 9) * scale / 10;
  }

  // ------------------------------------------------------------------ GRADE 3
  // Toan 3.  HK1 (k0-3): tables 2-9, x / : by one digit, order of operations - EVERYTHING <= 100 (quotients <= 30).
  // HK2 (k4-7): numbers to 10000 with ROUND numbers only (4000 + 3500, 9000 - 2500, 1200 x 3, 8000 : 4), missing number.
  function g3MulTable(r) { return B('*', N(ri(r, 2, 9)), N(ri(r, 2, 9))); }
  function g3DivTable(r) {
    var b = ri(r, 2, 9), q = ri(r, 2, 9);
    return B('/', N(b * q), N(b));
  }
  function g3MulBig(r) {                                  // round tens x 1 digit, product <= 100 (table fact x 10):  20 x 4, 30 x 3
    var m = ri(r, 2, 9), top = Math.floor(10 / m), d = ri(r, 1, Math.max(top, 1)), n = d * 10;
    return chance(r, 0.8) ? B('*', N(n), N(m)) : B('*', N(m), N(n));
  }
  function g3DivBig(r) {                                  // round tens : 1 digit, a table fact x 10 (quotient 10..30):  80 : 4, 90 : 3
    var m = ri(r, 2, 9), q = ri(r, 1, Math.min(3, Math.floor(10 / m))) * 10;
    return B('/', N(m * q), N(m));
  }
  function g3AddSub10000(r) {                             // 4000 + 3500, 9000 - 2500, 7500 - 3000
    return rej(r, 3, true, function () {
      var s = chance(r, 0.7) ? 1000 : 100, f = ri(r, 0, 2), A, C;
      if (f === 0) { return swapMaybe(r, '+', N(ri(r, 1, 9) * s), N(twoNz(r, s))); }
      if (f === 1) { A = ri(r, 2, 10) * s; C = twoNz(r, s); return A > C ? B('-', N(A), N(C)) : null; }
      A = twoNz(r, s); C = ri(r, 1, 9) * s;
      return A > C ? B('-', N(A), N(C)) : null;
    });
  }
  function g3MulBig4(r) {                                 // round number x 1 digit:  300 x 4, 2000 x 3
    return rej(r, 3, true, function () {
      var m = ri(r, 2, 9), n = sp(r, 20, Math.floor(10000 / m));
      return n === null ? null : (chance(r, 0.8) ? B('*', N(n), N(m)) : B('*', N(m), N(n)));
    });
  }
  function g3Mul5(r) {                                    // a table fact inside a 2-step expression with a round number:  7 x 8 + 300, 2000 - 6 x 9, 4000 + 5 x 6
    return rej(r, 3, true, function () {
      var b = ri(r, 2, 9), c = ri(r, 2, 9), a = pick(r, [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000]), mul = B('*', N(b), N(c)), f = ri(r, 0, 3);
      if (f === 0) { return B('+', N(a), mul); }
      if (f === 1) { return B('+', mul, N(a)); }
      if (f === 2) { return B('-', N(a), mul); }
      return b * c > a ? null : B('-', mul, N(a));
    }, 24);
  }
  function g3Div5(r) {                                    // 8000 : 4, 2400 : 6
    return rej(r, 3, true, function () {
      var m = ri(r, 2, 9), q = sp(r, 20, Math.floor(10000 / m));
      return q === null ? null : B('/', N(m * q), N(m));
    });
  }
  function g3AddSub100000(r) {                            // three round numbers:  3000 + 2000 + 1500, 8000 - 3000 + 500
    return rej(r, 3, true, function () {
      var s = pick(r, [100, 1000]), a = ri(r, 1, 9) * pick(r, [s, s]), node = N(a), cur = a, i, v, add;
      for (i = 0; i < 2; i++) {
        v = ri(r, 1, 9) * pick(r, [100, 1000]); add = chance(r, 0.5) || cur - v < 0;
        node = B(add ? '+' : '-', node, N(v)); cur += add ? v : -v;
      }
      return node;
    }, 30);
  }
  function g3Order(r) {                                   // 30 + 7 x 8, 90 - 7 x 8, 8 x 9 - 2   (all <= 100, the other operand is single digit or round)
    return rej(r, 3, false, function () {
      var f = ri(r, 0, 7), b = ri(r, 2, 9), c = ri(r, 2, 10), q = ri(r, 2, 10), bc = b * c, cq = c * q;
      var mul = B('*', N(b), N(c)), quo = B('/', N(cq), N(c)), a;
      switch (f) {
        case 0: a = sp(r, 1, 100 - bc); return a === null ? null : B('+', N(a), mul);
        case 1: a = sp(r, bc + 1, 100); return a === null ? null : B('-', N(a), mul);
        case 2: a = sp(r, 1, 100 - bc); return a === null ? null : B('+', mul, N(a));
        case 3: a = sp(r, 1, bc - 1); return a === null ? null : B('-', mul, N(a));
        case 4: a = sp(r, 1, 100 - q); return a === null ? null : B('+', N(a), quo);
        case 5: a = sp(r, q + 1, 100); return a === null ? null : B('-', N(a), quo);
        case 6: a = sp(r, 1, 100 - q); return a === null ? null : B('+', quo, N(a));
        default: a = sp(r, 1, q - 1); return a === null ? null : B('-', quo, N(a));
      }
    });
  }
  function g3Paren(r) {                                   // (23 + 7) x 3, (45 - 5) : 8
    return rej(r, 3, false, function () {
      var f = ri(r, 0, 4), c = ri(r, 2, 9), q = ri(r, 2, 10), t, b, s;
      var tt = function (lo) { return chance(r, 0.7) ? ri(r, lo, Math.min(10, Math.floor(100 / c))) : sp(r, Math.max(lo, 20), Math.floor(100 / c)); };   // a table factor or a round tens number
      switch (f) {
        case 0: s = c * q; b = sp(r, 1, s - 1); return b === null ? null : B('/', B('+', N(s - b), N(b)), N(c));
        case 1: t = tt(2); b = t === null ? null : sp(r, 1, 100 - t); return b === null ? null : B('*', B('-', N(t + b), N(b)), N(c));
        case 2: t = tt(3); b = t === null ? null : sp(r, 1, t - 1); return b === null ? null : B('*', B('+', N(t - b), N(b)), N(c));
        case 3: t = tt(2); b = t === null ? null : sp(r, 1, 100 - t); return b === null ? null : B('*', N(c), B('-', N(t + b), N(b)));
        default: b = sp(r, 1, 100 - c * q); return b === null ? null : B('/', B('-', N(c * q + b), N(b)), N(c));
      }
    });
  }
  function g3Missing(r) {                                 // ? x 7 = 56, 8000 : ? = 4, 4000 + ? = 7500
    return rej(r, 3, true, function () {
      var f = ri(r, 0, 8), m = ri(r, 2, 9), q = ri(r, 2, 10), x = sp(r, 20, Math.floor(10000 / m)), s = chance(r, 0.7) ? 1000 : 100, A, C;
      switch (f) {
        case 0: return EQ(B('*', Q(q), N(m)));
        case 1: return EQ(B('*', N(m), Q(q)));
        case 2: return EQ(B('/', N(m * q), Q(m)));
        case 3: return EQ(B('/', Q(m * q), N(m)));
        case 4: return x === null ? null : EQ(B('*', Q(x), N(m)));
        case 5: return x === null ? null : EQ(B('/', Q(x * m), N(m)));
        case 6: return x === null ? null : EQ(B('/', N(x * m), Q(m)));
        case 7: A = ri(r, 1, 9) * s; C = twoNz(r, s); return chance(r, 0.5) ? EQ(B('+', N(A), Q(C))) : EQ(B('+', Q(C), N(A)));
        default: A = ri(r, 2, 10) * s; C = twoNz(r, s); return A > C ? EQ(B('-', N(A), Q(C))) : null;
      }
    });
  }
  // ---- Grade 3 word-style / extra topics (own text, own validators in tests.html)
  function mulCarries(a, m) {                              // carries when multiplying a (any digits) by a single digit m
    var c = 0, k = 0, p;
    while (a > 0) { p = (a % 10) * m + k; k = Math.floor(p / 10); if (k > 0) { c++; } a = Math.floor(a / 10); }
    return c;
  }
  function g3Frac(r) {                                    // 1/4 của 36 = ?   (một phần mấy)
    var n = ri(r, 2, 9), q = ri(r, 2, 10);
    return cx('1/' + n + ' của ' + n * q + ' = ?', q, B('/', N(n * q), N(n)));
  }
  function g3Units(r) {                                   // 1 kg − 250 g = ? g   1 l − 370 ml = ? ml   (HK1: answers below 1000; "1 kg = 1000 g" is the definition)
    var d = chance(r, 0.5) ? 50 * ri(r, 1, 19) : 10 * ri(r, 11, 99);
    if (d % 100 === 0) { return null; }
    return chance(r, 0.5) ? uop([[1, 'kg']], '-', [[d, 'g']], 'g', N(1000), N(d)) : uop([[1, 'l']], '-', [[d, 'ml']], 'ml', N(1000), N(d));
  }

  function g3Mul3d(r) {                                   // round hundreds x 1 digit (300 x 3) or a table fact + a 3-digit number (7 x 8 + 125, 300 - 6 x 9); everything < 1000
    var f = ri(r, 0, 3), m = ri(r, 2, 9), b = ri(r, 2, 9), c = ri(r, 2, 9), a;
    if (f === 0) { a = ri(r, 1, Math.floor(9 / m)) * 100; return cx(chance(r, 0.85) ? a + ' × ' + m : m + ' × ' + a, a * m, B('*', N(a), N(m))); }
    a = ri(r, 101, 899);
    if (a % 10 === 0) { return null; }
    if (f === 1) { return cx(b + ' × ' + c + ' + ' + a, b * c + a, B('+', B('*', N(b), N(c)), N(a))); }
    if (f === 2) { return cx(a + ' + ' + b + ' × ' + c, b * c + a, B('+', N(a), B('*', N(b), N(c)))); }
    return cx(a + ' − ' + b + ' × ' + c, a - b * c, B('-', N(a), B('*', N(b), N(c))));
  }
  function g3Round(r) {                                   // Làm tròn 4567 đến hàng trăm
    var f = ri(r, 0, 2), unit = [10, 100, 1000][f], n = ri(r, 1001, 9999);
    if (n % unit === 0) { return null; }
    return cx('Làm tròn ' + n + ' đến hàng ' + ['chục', 'trăm', 'nghìn'][f], Math.floor((n + unit / 2) / unit) * unit, B('+', N(n - (n % unit)), N(unit)));
  }
  function g3Shape(r) {                                   // HCN dài 8 rộng 5, S = ?   Hình vuông cạnh 7, P = ?   (sides <= 10; P = 2 x (a + b) needs a + b <= 10)
    var f = ri(r, 0, 3), a = ri(r, 4, 10), b = ri(r, 2, Math.min(9, a - 1)), s = ri(r, 2, 10), u = (f === 1 || f === 2) ? lenU(r) : 'cm', d = ' ' + u;   // Toán 3 teaches cm2 only: every area question is in cm / cm2, perimeter-only may use dm / m
    if (f === 0) { return cx('HCN dài ' + a + d + ' rộng ' + b + d + ', S = ? ' + sq2(u), a * b, B('*', N(a), N(b)), 0, sq2(u)); }
    if (f === 1) { a = ri(r, 3, 8); b = ri(r, 2, Math.min(10 - a, a - 1)); return b < 2 ? null : cx('HCN dài ' + a + d + ' rộng ' + b + d + ', P = ? ' + u, 2 * (a + b), B('*', B('+', N(a), N(b)), N(2)), 0, u); }
    if (f === 2) { return cx('Hình vuông cạnh ' + s + d + ', P = ? ' + u, 4 * s, B('*', N(s), N(4)), 0, u); }
    return cx('Hình vuông cạnh ' + s + d + ', S = ? ' + sq2(u), s * s, B('*', N(s), N(s)), 0, sq2(u));
  }
  function g3Time(r) {                                    // 1 giờ − 15 phút = ? phút   1 năm 3 tháng + 4 tháng = ? tháng   (only "1 giờ / 1 năm / 1 ngày": no 12 x n)
    var f = ri(r, 0, 5), b, c;
    if (f === 0) { c = 5 * ri(r, 1, 11); return uop([[1, 'giờ']], '-', [[c, 'phút']], 'phút', N(60), N(c)); }
    if (f === 1) { b = 5 * ri(r, 1, 8); c = 5 * ri(r, 2, 11); return uop([[1, 'giờ'], [b, 'phút']], '+', [[c, 'phút']], 'phút', N(60 + b), N(c)); }
    if (f === 2) { c = ri(r, 2, 11); return uop([[1, 'năm']], '-', [[c, 'tháng']], 'tháng', N(12), N(c)); }
    if (f === 3) { c = ri(r, 2, 22); return uop([[1, 'ngày']], '-', [[c, 'giờ']], 'giờ', N(24), N(c)); }
    if (f === 4) { c = 5 * ri(r, 1, 11); return uop([[1, 'phút']], '-', [[c, 'giây']], 'giây', N(60), N(c)); }
    b = ri(r, 1, 11); c = ri(r, 2, 11); return uop([[1, 'năm'], [b, 'tháng']], '+', [[c, 'tháng']], 'tháng', N(12 + b), N(c));
  }

  function g3Round5(r) {                                  // 45 000 - 5 000, 12 000 x 3, 48 000 : 6
    return rej(r, 3, 2, function () {
      var f = ri(r, 0, 3), m = ri(r, 2, 9), A, C, x;
      if (f === 0) { A = twoNz(r, 10000); C = ri(r, 1, 9) * 1000; return A + C <= 99999 ? swapMaybe(r, '+', N(A), N(C)) : null; }
      if (f === 1) { A = twoNz(r, 10000); C = ri(r, 1, 9) * 1000 * (chance(r, 0.3) ? 10 : 1); return A > C ? B('-', N(A), N(C)) : null; }
      if (f === 2) { x = ri(r, 1, Math.floor(9 / m)) * 10000; return chance(r, 0.8) ? B('*', N(x), N(m)) : B('*', N(m), N(x)); }   // 20 000 x 4 (table fact x 10 000)
      x = ri(r, 1, 9); return x * m >= 10 ? B('/', N(x * m * 1000), N(m)) : null;
    }, 24);
  }


  // ------------------------------------------------------------------ GRADE 4
  // Mental-math: every operation has ONE hard operand at most (see the rule above), <= 3 terms, x only with an easy factor,
  // numbers <= 1000 unless round (the generator stays <= 9999).
  // Semesters (Toan 4): HK1 (k0-3) = multi-digit +/- with round numbers, addition properties, +/- with x : by ONE digit (review).
  // HK2 (k4-7) = x by 1 then 2 digits (12 x 15, 25 x 16, 30 x 14), multiplication properties, : by 2 digits (360 : 12, 750 : 25),
  // mixed expressions, parentheses, missing number.
  function p10(e) { return Math.pow(10, e); }
  function g4AddSub(r) {                                  // 45 000 + 30 000, 250 000 + 750 000, 7 500 - 3 000, 758 + 40 (never +/- a one-digit number)
    return rej(r, 4, false, function () {
      var f = ri(r, 0, 2), e = ri(r, 3, 5), e2 = ri(r, 3, 5), a, b;
      if (f === 0) { a = twoNz(r, p10(e)); b = twoNz(r, p10(e2)); return swapMaybe(r, '+', N(a), N(b)); }
      if (f === 1) { a = twoNz(r, p10(e)); b = chance(r, 0.5) ? twoNz(r, p10(e2)) : ri(r, 1, 9) * p10(e2); return a > b ? B('-', N(a), N(b)) : null; }
      if (f === 2) { a = ri(r, 1, 9) * p10(e); b = ri(r, 1, 9) * p10(e2); return chance(r, 0.5) ? swapMaybe(r, '+', N(a), N(b)) : (a > b ? B('-', N(a), N(b)) : null); }
      a = ri(r, 101, 999); b = sp(r, 10, 900);
      if (b === null) { return null; }
      if (chance(r, 0.5)) { return a + b <= 1000 ? swapMaybe(r, '+', N(a), N(b)) : null; }
      return a > b ? B('-', N(a), N(b)) : null;
    }, 24);
  }
  function g4Nines(r) {                                   // 1 000 000 - 1, 100 000 - 10
    var p = p10(ri(r, 4, 6)), s = pick(r, [1, 1, 10, 100]);
    return cx(grp(p) + ' − ' + s, p - s, B('-', N(p), N(s)));
  }
  function g4SmartAdd(r) {                                // tính thuận tiện: 37 + 245 + 63, 835 - 40 - 60, 48 + 375 + 625
    var f = ri(r, 0, 2), a, b, c, t;
    if (f === 1) {
      b = ri(r, 1, 9) * 10; c = 100 - b; a = ri(r, 150, 999);
      if (chance(r, 0.5)) { t = b; b = c; c = t; }
      return cx(a + ' − ' + b + ' − ' + c, a - 100, B('-', B('-', N(a), N(b)), N(c)));
    }
    if (f === 0) { b = ri(r, 11, 89); if (b === 50) { return null; } c = 100 - b; a = ri(r, 101, 899); }
    else { b = ri(r, 101, 899); if (b % 100 === 0) { return null; } c = 1000 - b; a = ri(r, 11, 99); }
    var parts = [a, b, c], i, j;
    for (i = 2; i > 0; i--) { j = ri(r, 0, i); t = parts[i]; parts[i] = parts[j]; parts[j] = t; }
    return cx(parts.join(' + '), a + b + c, B('+', B('+', N(parts[0]), N(parts[1])), N(parts[2])));
  }
  function g4Letter(r) {                                  // a + 15 với a = 30
    var A = pick(r, [12, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200]), b = ri(r, 11, 99), m = ri(r, 2, 9), f = ri(r, 0, 4), q;
    if (f === 0) { return cx('a + ' + b + ' với a = ' + A, A + b, B('+', N(A), N(b))); }
    if (f === 1) { return A > b ? cx('a − ' + b + ' với a = ' + A, A - b, B('-', N(A), N(b))) : null; }
    if (f === 2) { return cx(b + ' + a với a = ' + A, A + b, B('+', N(b), N(A))); }
    if (f === 3) { return A <= 125 ? cx(m + ' × a với a = ' + A, m * A, B('*', N(m), N(A))) : null; }
    q = ri(r, 11, 60);
    return cx('a : ' + m + ' với a = ' + (m * q), q, B('/', N(m * q), N(m)));
  }
  function g4Units(r) {                                   // 3 tấn 2 tạ − 15 tạ = ? tạ   2 tấn − 350 kg = ? kg   3 thế kỉ − 25 năm = ? năm   2 phút 5 giây − 50 giây = ? giây
    var f = ri(r, 0, 5), a = ri(r, 2, 9), b = ri(r, 1, 9), c;
    if (f === 0) { c = ri(r, 11, 10 * a + b - 1); return c % 10 === 0 ? null : uop([[a, 'tấn'], [b, 'tạ']], '-', [[c, 'tạ']], 'tạ', N(10 * a + b), N(c)); }
    if (f === 1) { a = ri(r, 1, 5); c = 10 * ri(r, 11, 99); return c % 100 === 0 ? null : uop([[a, 'tấn']], '-', [[c, 'kg']], 'kg', N(1000 * a), N(c)); }
    if (f === 2) { c = ri(r, 11, 99); return c % 10 === 0 ? null : uop([[a, 'thế kỉ']], '-', [[c, 'năm']], 'năm', N(100 * a), N(c)); }
    if (f === 3) { a = ri(r, 1, 4); b = ri(r, 5, 40); c = ri(r, b + 5, 59); return uop([[a, 'phút'], [b, 'giây']], '-', [[c, 'giây']], 'giây', N(60 * a + b), N(c)); }
    if (f === 4) { c = ri(r, 11, 10 * a - 1); return c % 10 === 0 ? null : uop([[a, 'yến']], '-', [[c, 'kg']], 'kg', N(10 * a), N(c)); }
    c = ri(r, 11, 99); return c % 10 === 0 ? null : uop([[a, 'tạ']], '-', [[c, 'kg']], 'kg', N(100 * a), N(c));
  }

  function g4Sqm(r) {                                     // 3 m² − 45 dm² = ? dm²   2 dm² 30 cm² + 85 cm² = ? cm²
    var f = ri(r, 0, 3), a = ri(r, 1, 9), b = ri(r, 10, 90), c = ri(r, 11, 99);
    if (c % 10 === 0) { return null; }
    if (f === 0) { return uop([[a, 'm²']], '-', [[c, 'dm²']], 'dm²', N(100 * a), N(c)); }
    if (f === 1) { return uop([[a, 'dm²']], '-', [[c, 'cm²']], 'cm²', N(100 * a), N(c)); }
    if (f === 2) { return b + c < 100 ? null : uop([[a, 'dm²'], [b, 'cm²']], '+', [[c, 'cm²']], 'cm²', N(100 * a + b), N(c)); }
    return c <= b ? null : uop([[a, 'm²'], [b, 'dm²']], '-', [[c, 'dm²']], 'dm²', N(100 * a + b), N(c));
  }

  function g4SumDiff(r) {                                 // Tổng 50, hiệu 10. Số lớn = ?
    var s = ri(r, 3, 20) * 10, d = ri(r, 1, s / 10 - 1) * 10, big = chance(r, 0.5);
    return cx('Tổng ' + s + ', hiệu ' + d + '. Số ' + (big ? 'lớn' : 'bé') + ' = ?', (big ? s + d : s - d) / 2, B('/', B(big ? '+' : '-', N(s), N(d)), N(2)));
  }
  function g4Round(r) {                                   // Làm tròn 456 789 đến hàng trăm nghìn
    var f = pick(r, [0, 1, 2, 2]), u = [1000, 10000, 100000][f], n = ri(r, 100001, 999999);
    if (n % u === 0) { return null; }
    return cx('Làm tròn ' + grp(n) + ' đến hàng ' + ['nghìn', 'chục nghìn', 'trăm nghìn'][f], Math.floor((n + u / 2) / u) * u, B('+', N(n - (n % u)), N(u)));
  }
  function g4Mul1(r) {                                    // 234 x 4, 25 x 7, 125 x 3, 1200 x 3
    return rej(r, 4, true, function () {
      var m = ri(r, 2, 9), f = ri(r, 0, 4), n;
      if (f <= 1) { n = ri(r, 11, Math.floor(1000 / m)); }
      else if (f === 2) { n = pick(r, [25, 125]); m = n === 25 ? pick(r, [4, 8]) : pick(r, [2, 4, 8]); }
      else if (f === 3) { n = ri(r, 11, 99) * pick(r, [10, 100]); }
      else { n = sp(r, 100, Math.floor(9999 / m)); }
      return n === null ? null : (chance(r, 0.8) ? B('*', N(n), N(m)) : B('*', N(m), N(n)));
    });
  }
  function mul2Pair(r) {                                  // x by a 2-digit number: one factor easy (<= 12 / 20..50) and the rule holds
    var f = ri(r, 0, 3), x, y;
    if (f === 0) { x = pick(r, [11, 12]); y = ri(r, 13, 20); }
    else if (f === 1) { x = pick(r, [25, 50]); y = x === 25 ? 4 * ri(r, 3, 9) : ri(r, 11, 39); }
    else if (f === 2) { x = pick(r, [20, 30, 40, 50]); y = ri(r, 11, 49); }
    else { x = pick(r, [20, 30, 40, 50]); y = sp(r, 20, 300); }
    return chance(r, 0.5) ? [x, y] : [y, x];
  }
  function g4Mul2(r) {                                    // 12 x 15, 25 x 16, 30 x 14, 40 x 200
    return rej(r, 4, true, function () { var p = mul2Pair(r); return B('*', N(p[0]), N(p[1])); }, 24);
  }
  function div2Pair(r) {                                  // [divisor, quotient]:  7, 84   /  12, 30  /  25, 24  /  40, 25
    var f = ri(r, 0, 3), b, q;
    if (f === 0) { b = ri(r, 2, 9); q = ri(r, 11, Math.min(100, Math.floor(1000 / b))); }
    else if (f === 1) { b = pick(r, [11, 12, 25]); q = ri(r, 4, 9); }
    else if (f === 2) { b = pick(r, [20, 30]); q = ri(r, 4, 33); }
    else { b = pick(r, [40, 50]); q = ri(r, 4, 20); }
    return [b, q];
  }
  function g4Div(r) {                                     // 360 : 12, 750 : 25, 84 : 4
    return rej(r, 4, true, function () { var p = div2Pair(r); return p[0] * p[1] >= 100 ? B('/', N(p[0] * p[1]), N(p[0])) : null; }, 24);
  }
  function g4Combine(r, t, tv) {                          // a +/- product-or-quotient where `a` is a single digit or round number
    var f = ri(r, 0, 3), a;
    if (f === 0) { a = sp(r, 10, 1000 - tv); return a === null ? null : B('+', N(a), t); }
    if (f === 1) { a = sp(r, tv + 1, 1000); return a === null ? null : B('-', N(a), t); }
    if (f === 2) { a = sp(r, 10, 1000 - tv); return a === null ? null : B('+', t, N(a)); }
    a = sp(r, 1, tv - 1);
    return a === null ? null : B('-', t, N(a));
  }
  function g4Order(r) {                                   // 40 + 38 x 4, 700 - 3 x 25  (x by one digit, HK1 review)
    return rej(r, 4, false, function () {
      var m = ri(r, 2, 9), n = ri(r, 11, 99), t = chance(r, 0.5) ? B('*', N(n), N(m)) : B('*', N(m), N(n));
      return g4Combine(r, t, n * m);
    }, 24);
  }
  function g4OrderDiv(r) {                                // 200 + 744 : 8  (: by one digit, HK1 review)
    return rej(r, 4, false, function () {
      var s = ri(r, 2, 9), q = ri(r, 11, Math.min(100, Math.floor(900 / s)));
      return g4Combine(r, B('/', N(s * q), N(s)), q);
    }, 24);
  }
  function g4Expr(r) {                                    // 12 x 15 + 40, 500 - 360 : 12
    return rej(r, 4, true, function () {
      var p, t, tv;
      if (chance(r, 0.5)) { p = mul2Pair(r); t = B('*', N(p[0]), N(p[1])); tv = p[0] * p[1]; }
      else { p = div2Pair(r); t = B('/', N(p[0] * p[1]), N(p[0])); tv = p[1]; }
      return tv <= 900 ? g4Combine(r, t, tv) : null;
    }, 30);
  }
  function g4Paren(r) {                                   // (40 + 35) x 4, (60 + 24) : 4, 500 - (40 + 25)
    return rej(r, 4, true, function () {
      var f = ri(r, 0, 6), s = ri(r, 2, 9), t, b, a;
      switch (f) {
        case 0: t = ri(r, 12, Math.floor(1000 / s)); b = sp(r, 10, t - 1); return b === null ? null : B('*', B('+', N(t - b), N(b)), N(s));
        case 1: t = ri(r, 12, Math.floor(1000 / s)); b = sp(r, 10, 1000 - t); return b === null ? null : B('*', B('-', N(t + b), N(b)), N(s));
        case 2: t = ri(r, 12, Math.floor(1000 / s)); b = sp(r, 10, t - 1); return b === null ? null : B('*', N(s), B('+', N(t - b), N(b)));
        case 3: t = s * ri(r, 11, Math.min(100, Math.floor(1000 / s))); b = sp(r, 10, t - 1); return b === null ? null : B('/', B('+', N(t - b), N(b)), N(s));
        case 4: t = s * ri(r, 11, Math.min(100, Math.floor(900 / s))); b = sp(r, 10, 1000 - t); return b === null ? null : B('/', B('-', N(t + b), N(b)), N(s));
        case 5: b = sp(r, 10, 200); a = ri(r, 11, 200); t = sp(r, a + b + 1, 1000); return (b === null || t === null) ? null : B('-', N(t), B('+', N(a), N(b)));
        default: t = ri(r, 12, Math.floor(1000 / s)); b = sp(r, 10, 1000 - t); return b === null ? null : B('*', N(s), B('-', N(t + b), N(b)));
      }
    }, 30);
  }
  function g4SmartMul(r) {                                // multiplication properties: 25 x 7 x 4, 125 x 8 x 3
    return rej(r, 4, true, function () {
      var f = ri(r, 0, 1), pr = pick(r, [[25, 4], [125, 8], [50, 2], [20, 5], [250, 4], [5, 2]]);
      var o = ri(r, 3, 9), x;
      if (chance(r, 0.15)) { return B('*', N(pr[0]), N(pr[1])); }
      x = f === 0 ? B('*', N(pr[0]), N(o)) : B('*', N(o), N(pr[0]));
      return B('*', x, N(pr[1]));
    }, 24);
  }
  function g4Missing(r) {                                 // ? x 6 = 240, 360 : ? = 12... ? + 40 = 258
    return rej(r, 4, true, function () {
      var k = ri(r, 0, 9), b = chance(r, 0.7) ? ri(r, 2, 9) : pick(r, [12, 20, 25, 50]), q, x, a;
      q = b <= 9 ? ri(r, 11, Math.min(100, Math.floor(1000 / b))) : (b === 20 || b === 50 ? ri(r, 11, 39) : ri(r, 4, 9));
      if (k <= 1) { return EQ(B('*', Q(q), N(b))); }
      if (k === 2) { return EQ(B('*', N(b), Q(q))); }
      if (k <= 4) { return b <= 9 ? EQ(B('/', N(b * q), Q(b))) : null; }
      if (k <= 6) { return EQ(B('/', Q(b * q), N(b))); }
      a = sp(r, 10, 800); x = ri(r, 100, 999 - a);
      if (a === null) { return null; }
      if (k === 7) { return EQ(B('+', Q(x), N(a))); }
      if (k === 8) { return EQ(B('-', N(x + a), Q(a))); }
      return EQ(B('-', Q(x + a), N(a)));
    }, 30);
  }
  function g4Pow10(r) {                                   // 46 x 100, 380 x 1000, 4600 : 100, 37 000 : 1000
    return rej(r, 4, true, function () {
      var f = pick(r, [10, 100, 1000]), n = chance(r, 0.6) ? ri(r, 11, 99) : twoNz(r, 100);
      if (chance(r, 0.55)) { return chance(r, 0.8) ? B('*', N(n), N(f)) : B('*', N(f), N(n)); }
      return B('/', N(n * f), N(f));
    }, 24);
  }
  function g4Distrib(r) {                                 // 27 x 6 + 27 x 4, 63 x 17 - 63 x 7
    var a = ri(r, 12, 99), b, c;
    if (a % 10 === 0) { return null; }
    if (chance(r, 0.65)) { b = ri(r, 1, 9); c = 10 - b; return cx(a + ' × ' + b + ' + ' + a + ' × ' + c, a * 10, B('+', B('*', N(a), N(b)), B('*', N(a), N(c)))); }
    c = ri(r, 1, 9); b = c + 10;
    return cx(a + ' × ' + b + ' − ' + a + ' × ' + c, a * 10, B('-', B('*', N(a), N(b)), B('*', N(a), N(c))));
  }
  function g4Mean(r) {                                    // TBC của 24 và 36 = ?   TBC của 12, 15 và 18 = ?
    var m = ri(r, 10, 80), d1 = ri(r, 2, 9), d2 = ri(r, 2, 9), x, y, z;
    if (chance(r, 0.5)) { x = m - d1; y = m + d1; return cx('TBC của ' + x + ' và ' + y + ' = ?', m, B('/', B('+', N(x), N(y)), N(2))); }
    if (d1 === d2) { return null; }
    x = m - d1; y = m + d2; z = m + d1 - d2;
    return cx('TBC của ' + x + '; ' + y + ' và ' + z + ' = ?', m, B('/', B('+', B('+', N(x), N(y)), N(z)), N(3)));
  }
  function g4FracAdd(r) {                                 // 2/5 + 1/5 = ?/5   (reduced fractions only)
    var d = ri(r, 3, 12), a = ri(r, 1, d - 2), b = ri(r, 1, d - 1 - a), add = chance(r, 0.6);
    if (gcd(a, d) !== 1 || gcd(b, d) !== 1 || gcd(a + b, d) !== 1) { return null; }
    if (add) { return cx(a + '/' + d + ' + ' + b + '/' + d + ' = ?/' + d, a + b, B('+', N(a), N(b))); }
    return cx((a + b) + '/' + d + ' − ' + b + '/' + d + ' = ?/' + d, a, B('-', N(a + b), N(b)));
  }
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  function g4FracEq(r) {                                  // 6/8 = 3/?   3/4 = 6/?   6/8 = ?/4
    var b = ri(r, 2, 9), a = ri(r, 1, b - 1), f = ri(r, 2, 5), form = ri(r, 0, 2);
    if (gcd(a, b) !== 1) { return null; }
    if (form === 0) { return cx(a * f + '/' + b * f + ' = ' + a + '/?', b, B('/', N(a * f), N(f))); }
    if (form === 1) { return cx(a + '/' + b + ' = ' + a * f + '/?', b * f, B('*', N(b), N(f))); }
    return cx(a * f + '/' + b * f + ' = ?/' + b, a, B('/', N(a * f), N(f)));
  }
  function g4FracOf(r) {                                  // 3/4 của 20 = ?   (reduced fraction n/d, 2 <= n < d)
    var d = ri(r, 3, 10), n = ri(r, 2, d - 1), q = ri(r, 2, Math.min(12, Math.floor(100 / d)));
    return gcd(n, d) !== 1 ? null : cx(n + '/' + d + ' của ' + d * q + ' = ?', n * q, B('*', B('/', N(d * q), N(d)), N(n)));
  }

  // ------------------------------------------------------------------ GRADE 5
  // Cap: whole parts <= 100, <= 4 significant digits, <= 2 decimal places, no decimal divisor, <= 3 terms, x and : obey the
  // one-hard-operand rule, and 3-term decimal expressions keep every intermediate result within 3 significant digits.
  // Semesters (Toan 5): HK1 (k0-3) = decimals and all four operations with decimals (k0 also a short whole-number review):
  // k0-1 decimal +/- (1 then 2 dp), k2 decimal x whole / x10,100,1000 / x decimal, k3 decimal : whole / :10,100.
  // HK2 (k4-7) = percentages (ti so phan tram) of ROUND numbers <= 500, then mixed decimal expressions and review.
  function sd(r) {                                        // simple amount in hundredths: 5, 20, 0,4
    return chance(r, 0.6) ? sp(r, 1, 60) * SC : ri(r, 1, 9) * 10;
  }
  function g5DecAdd1(r) {                                 // 1 decimal place
    var ip = pick(r, [9, 49, 9]);
    var a = dec(r, ip, 1, 0), b = dec(r, ip, 1, 1);
    if (chance(r, 0.5)) { return B('+', H(a), H(b)); }
    if (a < b) { var t = a; a = b; b = t; }
    return a === b ? null : B('-', H(a), H(b));
  }
  function g5DecAdd2(r) {                                 // up to 2 decimal places
    var ip = pick(r, [9, 9, 49]);
    var a = dec(r, ip, 2, 0), b = dec(r, ip, pick(r, [0, 1, 2]), 1);
    if (chance(r, 0.5)) { return B('+', H(a), H(b)); }
    if (a < b) { var t = a; a = b; b = t; }
    return a === b ? null : B('-', H(a), H(b));
  }
  function g5Pow10(r) {                                   // x 10, 100, 1000
    var f = pick(r, [10, 100, 1000]);
    return B('*', H(dec(r, f === 1000 ? 9 : 99, pick(r, [1, 2]), 0)), N(f));
  }
  function g5Pow10Div(r) { return B('/', N(ri(r, 11, 999)), N(pick(r, [10, 100]))); }   // : 10, 100
  function g5DecMulInt(r) {                               // 2,5 x 8
    return rej(r, 5, false, function () {
      var c = pick(r, [[0, 2], [9, 1], [9, 1]]), a = dec(r, c[0], c[1], 0), m = ri(r, 2, 9);
      return chance(r, 0.8) ? B('*', H(a), N(m)) : B('*', N(m), H(a));
    });
  }
  function g5DecMulDec(r) {                               // 12,5 x 0,6   (one factor is a simple decimal)
    return rej(r, 5, false, function () {
      var c = pick(r, [9, 9, 9]), a = chance(r, 0.3) ? pick(r, [12, 20, 25, 30, 40, 50]) * SC : dec(r, c, 1, 0), b = ri(r, 1, 9) * 10;
      return chance(r, 0.5) ? B('*', H(a), H(b)) : B('*', H(b), H(a));
    });
  }
  function g5DecDivInt(r) {                               // 4,5 : 3
    return rej(r, 5, false, function () {
      var c = pick(r, [[9, 2], [9, 1], [20, 1], [11, 1]]), b = ri(r, 2, 9), q = dec(r, c[0], c[1], 0);
      return B('/', H(q * b), N(b));
    });
  }
  function g5DecMixed(r) {                                // 1,5 x 4 + 0,5
    return rej(r, 5, true, function () {
      var f = ri(r, 0, 5), b = ri(r, 2, 9), a = dec(r, pick(r, [3, 9, 9]), 1, 0), c = sd(r), ph = a * b, q;
      switch (f) {
        case 0: return B('+', B('*', H(a), N(b)), H(c));
        case 1: return B('-', H(ph + c), B('*', H(a), N(b)));
        case 2: q = dec(r, 9, pick(r, [1, 2]), 0); return B('+', B('/', H(q * b), N(b)), H(c));
        case 3: q = dec(r, 9, pick(r, [1, 2]), 0); return B('+', H(c), B('/', H(q * b), N(b)));
        case 4: return ph > c ? B('-', B('*', H(a), N(b)), H(c)) : null;
        default: return B('+', H(c), B('*', H(a), N(b)));
      }
    }, 24);
  }
  // ---- Grade 5 word-style / extra topics (own text, own validators in tests.html)
  function g5Read(r) {                                    // 7/10 = ?   2 3/10 = ?   0,7 = ?/10
    var f = ri(r, 0, 4), a, w;
    if (f === 0) { a = ri(r, 1, 9); return cxH(a + '/10 = ?', a * 10, B('/', N(a), N(10))); }
    if (f === 1) { a = ri(r, 11, 99); return a % 10 === 0 ? null : cxH(a + '/100 = ?', a, B('/', N(a), N(100))); }
    if (f === 2) { w = ri(r, 1, 9); a = ri(r, 1, 9); return cxH(w + ' ' + a + '/10 = ?', w * 100 + a * 10, B('+', N(w), H(a * 10))); }
    if (f === 3) { a = ri(r, 1, 9); return cx('0,' + a + ' = ?/10', a, B('/', N(a), N(10))); }
    a = ri(r, 11, 99);
    return a % 10 === 0 ? null : cx('0,' + a + ' = ?/100', a, B('/', N(a), N(100)));
  }
  function g5Units1(r) {                                  // 3,5 m + 40 cm = ? cm   2,5 kg − 800 g = ? g   1,2 km + 350 m = ? m
    var f = ri(r, 0, 3), d = ri(r, 1, 9), x = ri(r, 1, 9), h = d * 100 + x * 10, tx = d + ',' + x, c;
    if (f === 0) { c = ri(r, 11, 95); return c % 10 === 0 ? null : uop([[tx, 'm']], '+', [[c, 'cm']], 'cm', B('*', H(h), N(100)), N(c)); }
    if (f === 1) { c = ri(r, 11, 10 * (10 * d + x) - 1); return c % 10 === 0 ? null : uop([[tx, 'm']], '-', [[c, 'cm']], 'cm', B('*', H(h), N(100)), N(c)); }
    if (f === 2) { c = 50 * ri(r, 3, 19); return c % 100 === 0 || c >= 1000 * d + 100 * x ? null : uop([[tx, 'kg']], '-', [[c, 'g']], 'g', B('*', H(h), N(1000)), N(c)); }
    c = 50 * ri(r, 3, 19); return c % 100 === 0 ? null : uop([[tx, 'km']], '+', [[c, 'm']], 'm', B('*', H(h), N(1000)), N(c));
  }

  function g5Units2(r) {                                  // 2 m 35 cm + 1,4 m = ? m   4 kg 250 g − 1,5 kg = ? kg   1 ha − 2500 m² = ? m²
    var f = ri(r, 0, 3), a = ri(r, 1, 5), b, c = ri(r, 1, 3), x = ri(r, 1, 9), y = c * 100 + x * 10;
    if (f === 0) { b = ri(r, 11, 95); return b % 10 === 0 ? null : uop([[a, 'm'], [b, 'cm']], '+', [[c + ',' + x, 'm']], 'm', H(a * 100 + b), H(y)); }
    if (f === 1) { a = ri(r, 2, 6); b = 50 * ri(r, 1, 19); return b % 100 === 0 || a * 100 + b / 10 <= y ? null : uop([[a, 'kg'], [b, 'g']], '-', [[c + ',' + x, 'kg']], 'kg', H(a * 100 + b / 10), H(y)); }
    if (f === 2) { b = 100 * ri(r, 5, 95); a = ri(r, 1, 3); return b % 1000 === 0 ? null : uop([[a, 'ha']], '-', [[b, 'm²']], 'm²', N(10000 * a), N(b)); }
    b = ri(r, 5, 95); a = ri(r, 1, 3); return b % 10 === 0 ? null : uop([[a, 'km²']], '-', [[b, 'ha']], 'ha', N(100 * a), N(b));
  }

  function g5Shift01(r) {                                 // 35 x 0,1   4,2 x 0,1   4,2 : 10
    return rej(r, 5, false, function () {
      var f = ri(r, 0, 2);
      if (f === 0) { return chance(r, 0.5) ? B('*', N(ri(r, 11, 99)), H(10)) : B('*', H(10), N(ri(r, 11, 99))); }
      if (f === 1) { return B('*', H(dec(r, 9, 1, 1)), H(10)); }
      return B('/', H(dec(r, 9, 1, 1)), N(10));
    });
  }
  function g5Tri(r) {                                     // Tam giác đáy 6, cao 4, S = ?   Hình thang ...   Hình tròn r = 5, S = ? (π = 3,14)
    var f = ri(r, 0, 3), b = ri(r, 3, 20), h = ri(r, 3, 20), c = ri(r, 2, 10), rr = ri(r, 2, 10), pi = H(314), u = lenU(r), d = ' ' + u;
    if (f === 0) { return (b * h) % 2 ? null : cx('Tam giác đáy ' + b + d + ', cao ' + h + d + ', S = ? ' + sq2(u), b * h / 2, B('/', B('*', N(b), N(h)), N(2)), 0, sq2(u)); }
    if (f === 1) { return ((b + c) * h) % 2 || b === c ? null : cx('Hình thang đáy ' + b + ' và ' + c + d + ', cao ' + h + d + ', S = ? ' + sq2(u), (b + c) * h / 2, B('/', B('*', B('+', N(b), N(c)), N(h)), N(2)), 0, sq2(u)); }
    if (f === 2) { return cxH('Hình tròn r = ' + rr + d + ', S = ? ' + sq2(u) + ' (π = 3,14)', 314 * rr * rr, B('*', B('*', N(rr), N(rr)), pi), 0, sq2(u)); }
    return cxH('Hình tròn r = ' + rr + d + ', C = ? ' + u + ' (π = 3,14)', 628 * rr, B('*', B('*', N(2), N(rr)), pi), 0, u);
  }
  function g5Time(r) {                                    // 1,5 giờ + 20 phút = ? phút   2 giờ 15 phút + 50 phút = ? phút   45 phút + 30 phút = ? giờ
    var f = ri(r, 0, 2), c;
    if (f === 0) { var v = ri(r, 1, 4) * 100 + pick(r, [25, 50, 50, 75]); c = 5 * ri(r, 2, 11); return uop([[num(v), 'giờ']], '+', [[c, 'phút']], 'phút', B('*', H(v), N(60)), N(c)); }
    if (f === 1) { var hh = ri(r, 1, 5), mm = pick(r, [10, 15, 20, 30, 40, 45]); c = 5 * ri(r, 3, 11); return mm + c < 60 ? null : uop([[hh, 'giờ'], [mm, 'phút']], '+', [[c, 'phút']], 'phút', N(hh * 60 + mm), N(c)); }
    var tot = pick(r, [30, 45, 75, 90, 105, 135, 150, 165]), a = 5 * ri(r, 2, tot / 5 - 2);
    return uop([[a, 'phút']], '+', [[tot - a, 'phút']], 'giờ', null, null, B('/', B('+', N(a), N(tot - a)), N(60)));
  }

  function g5Speed(r) {                                   // s = 120 km, t = 2 giờ, v = ?
    var v = ri(r, 2, 18) * 5, t = ri(r, 2, 6), f = ri(r, 0, 2), s = v * t, tr = B('*', N(v), N(t));
    if (f === 0) { return cx('s = ' + s + ' km, t = ' + t + ' giờ, v = ? km/h', v, tr, 0, 'km/h'); }
    if (f === 1) { return cx('v = ' + v + ' km/h, t = ' + t + ' giờ, s = ? km', s, tr, 0, 'km'); }
    return cx('s = ' + s + ' km, v = ' + v + ' km/h, t = ? giờ', t, tr, 0, 'giờ');
  }
  function g5Cube(r) {                                    // Lập phương cạnh 3, V = ?   HHCN dài 5 rộng 3 cao 2, V = ?   2 dm³ − 350 cm³ = ? cm³
    var f = ri(r, 0, 5), e = ri(r, 2, 9), n = ri(r, 1, 5), a = ri(r, 3, 12), b = ri(r, 2, 8), c = ri(r, 2, 6), u = lenU(r), d = ' ' + u;
    if (f <= 1) { return cx('Lập phương cạnh ' + e + d + ', V = ? ' + cu3(u), e * e * e, B('*', B('*', N(e), N(e)), N(e)), 0, cu3(u)); }
    if (f <= 3) { return cx('HHCN dài ' + a + d + ' rộng ' + b + d + ' cao ' + c + d + ', V = ? ' + cu3(u), a * b * c, B('*', B('*', N(a), N(b)), N(c)), 0, cu3(u)); }
    var cc = 50 * ri(r, 3, 19);                            // v4.4: 2 dm³ − 350 cm³ = ? cm³ (was the bare copy 2 dm³ = ? cm³)
    if (cc % 100 === 0) { return null; }
    if (f === 4) { return uop([[n, 'dm³']], '-', [[cc, 'cm³']], 'cm³', N(1000 * n), N(cc)); }
    return uop([[n, 'm³']], '-', [[cc, 'dm³']], 'dm³', N(1000 * n), N(cc));
  }
  function g5SumRatio(r) {                                // Tổng 35, bé = 2/5 lớn. Số bé = ?
    var b = ri(r, 3, 9), a = ri(r, 2, b - 1), p = ri(r, 2, 12), small = chance(r, 0.6);
    if (gcd(a, b) !== 1) { return null; }
    return cx('Tổng ' + p * (a + b) + ', bé = ' + a + '/' + b + ' lớn. Số ' + (small ? 'bé' : 'lớn') + ' = ?', p * (small ? a : b), B('*', B('/', N(p * (a + b)), N(a + b)), N(small ? a : b)));
  }
  function g5Map(r) {                                     // Tỉ lệ 1 : 1000, 5 cm = ? m
    var sc = pick(r, [100, 200, 500, 1000, 2000, 5000, 10000]), cm = ri(r, 2, 9);
    return cx('Tỉ lệ 1 : ' + sc + ' thì ' + cm + ' cm = ? m', cm * sc / 100, B('*', N(cm), N(sc / 100)));
  }


  // ---- percentages (Toan 5 HK2).  The question text is custom, the difficulty score comes from a proxy expression tree.
  // Only friendly percents of ROUND numbers <= 500 (20, 30, ... 100, 200 ... 500), whole or 1-dp results.
  var PCT_EASY = [10, 20, 25, 50], PCT_ALL = [10, 20, 25, 30, 40, 50, 75];
  var PCT_BASE = [20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400, 500];
  function pctRes(text, ansH, tree, bonus) { return { pct: true, text: text, ans: ansH, tree: tree, bonus: bonus || 0 }; }
  function pctPart(p, w) { return p * w / 100; }
  function pctOfPair(r, list) {                           // p% of w with a whole or 1-dp result
    var p, w, i;
    for (i = 0; i < 14; i++) {
      p = pick(r, list); w = pick(r, PCT_BASE);
      if ((p * w) % 100 === 0 || (chance(r, 0.25) && (p * w) % 10 === 0)) { return [p, w]; }
    }
    return [50, 40];
  }
  function g5PctOf(r) {                                   // 25% của 80 = ?
    var q = pctOfPair(r, chance(r, 0.5) ? PCT_EASY : PCT_ALL), p = q[0], w = q[1];
    return pctRes(p + '% của ' + w + ' = ?', pctPart(p, w) * SC, B('*', N(w), H(p)));
  }
  function g5PctRatio(r) {                                // 18 : 24 = ?%   (answer 75)
    var p = pick(r, chance(r, 0.5) ? PCT_EASY.concat([75]) : PCT_ALL.concat([60, 80])), b, a, i;
    for (i = 0; i < 20; i++) {
      b = pick(r, [10, 20, 25, 40, 50, 100, 200]); a = p * b / 100;
      if (a >= 1 && a === Math.floor(a) && a !== b) { return pctRes(a + ' : ' + b + ' = ?%', Math.round(p * SC), B('/', N(a * 100), N(b))); }
    }
    return pctRes('1 : 4 = ?%', 25 * SC, B('/', N(100), N(4)));
  }
  function g5PctUnknown(r) {                              // ?% của 50 = 10   (answer 20)
    var q = pctOfPair(r, chance(r, 0.4) ? PCT_EASY : PCT_ALL), p = q[0], w = q[1], part = pctPart(p, w);
    if (part !== Math.floor(part) || part < 1) { return null; }
    return pctRes(part + ' là ?% của ' + w, p * SC, B('/', N(part * 100), Q(w)));
  }
  function g5PctMix(r) {                                  // 20% của 50 + 5 = ?   /   80 − 25% của 80 = ?
    var q = pctOfPair(r, PCT_ALL), p = q[0], w = q[1], part = pctPart(p, w), f = ri(r, 0, 2), c, base = B('*', N(w), H(p));
    if (part !== Math.floor(part)) { return null; }
    if (f === 2) { return pctRes(w + ' − (' + p + '% của ' + w + ') = ?', (w - part) * SC, B('-', N(w), base)); }
    c = sp(r, 2, 100);
    if (c === null) { return null; }
    if (f === 0) { return pctRes('(' + p + '% của ' + w + ') + ' + c + ' = ?', (part + c) * SC, B('+', base, N(c))); }
    return pctRes(c + ' + (' + p + '% của ' + w + ') = ?', (part + c) * SC, B('+', N(c), base));
  }
  function g5DecParen(r) {                                // (2,5 + 3,5) x 4, 4,8 : (...)
    return rej(r, 5, true, function () {
      var f = ri(r, 0, 5), c = ri(r, 2, 9), a = dec(r, pick(r, [4, 9]), 1, 0), b = dec(r, pick(r, [4, 9]), 1, 0), t;
      switch (f) {
        case 0: return B('*', B('+', H(a), H(b)), N(c));
        case 1: if (a < b) { t = a; a = b; b = t; } return B('*', B('-', H(a), H(b)), N(c));
        case 2:
          t = dec(r, pick(r, [3, 9]), pick(r, [1, 2]), 0) * c;
          if (t < 30) { return null; }
          a = ri(r, 10, t - 10);
          return B('/', B('+', H(a), H(t - a)), N(c));
        case 3: return B('*', N(c), B('+', H(a), H(b)));
        case 4: t = dec(r, pick(r, [3, 9]), pick(r, [1, 2]), 0); return B('/', B('-', H(t * c + b), H(b)), N(c));
        default: return B('-', H(a + b + dec(r, 9, 1, 0)), B('+', H(a), H(b)));
      }
    }, 24);
  }

  // ------------------------------------------------------------------ "TOÁN NÂNG CAO" (boss-only templates)
  // Used ONLY when boss = true (mini boss at bàn4 of HK1 = k3, main boss at bàn4 of HK2 = k7): topics already taught IN THAT SEMESTER (HK1 bosses never
  // use HK2 topics), but each question needs one more reasoning step or a trick.  Grade 2 never needs precedence (a single x or : comes FIRST).
  // Own text, own validators in tests.html.
  function a2Comp(r) {                                    // 47 + ? = 100
    var a = ri(r, 12, 88);
    return a % 10 === 0 ? null : EQ(B('+', N(a), Q(100 - a)));
  }
  function a2Eq(r) {                                      // ? + 18 = 45 − 7
    var a = ri(r, 11, 30), c = ri(r, 41, 99), d = ri(r, 5, 9), x = c - d - a;
    return x < 2 ? null : cx('? + ' + a + ' = ' + c + ' − ' + d, x, B('+', Q(x), N(a)));
  }
  function a3Dist(r) {                                    // 8 x 7 + 8 x 3
    var a = ri(r, 2, 9), b = ri(r, 2, 8), c = 10 - b;
    return cx(a + ' × ' + b + ' + ' + a + ' × ' + c, a * 10, B('+', B('*', N(a), N(b)), B('*', N(a), N(c))));
  }
  function a3Step(r) {                                    // ? x 4 + 5 = 37
    var m = ri(r, 2, 9), x = ri(r, 3, 10), c = ri(r, 2, 9);
    return chance(r, 0.65) ? EQ(B('+', B('*', Q(x), N(m)), N(c))) : (x * m > c ? EQ(B('-', B('*', Q(x), N(m)), N(c))) : null);
  }
  function a3Frac(r) {                                    // 1/3 của 1/2 của 60
    var a = ri(r, 2, 5), b = ri(r, 2, 9), q = ri(r, 2, Math.floor(10 / a));            // both steps are division facts: (a x q) <= 10, b x (a x q) <= 90
    return cx('1/' + a + ' của 1/' + b + ' của ' + a * b * q, q, B('/', B('/', N(a * b * q), N(b)), N(a)));
  }
  function a3Quick(r) {                                   // 25 + 37 + 75
    var p = ri(r, 11, 89), b = ri(r, 11, 89), t = [p, b, 100 - p], i, j, x;
    if (p === 50) { return null; }
    for (i = 2; i > 0; i--) { j = ri(r, 0, i); x = t[i]; t[i] = t[j]; t[j] = x; }
    return cx(t.join(' + '), 100 + b, B('+', B('+', N(t[0]), N(t[1])), N(t[2])));
  }
  function a3Year(r) {                                    // 1 năm 3 tháng − 7 tháng = ? tháng   1 giờ 10 phút − 25 phút = ? phút   2 giờ − 1 giờ 25 phút = ? phút
    var f = ri(r, 0, 4), b, c;                           // only "1 năm" (1 x 12 is the definition); "n giờ" = n x 60 is a round-number table fact
    if (f === 0) { b = ri(r, 1, 10); c = ri(r, b + 1, 11); return uop([[1, 'năm'], [b, 'tháng']], '-', [[c, 'tháng']], 'tháng', N(12 + b), N(c)); }
    if (f === 1) { b = 5 * ri(r, 1, 9); c = 5 * ri(r, b / 5 + 1, 11); return uop([[1, 'giờ'], [b, 'phút']], '-', [[c, 'phút']], 'phút', N(60 + b), N(c)); }
    if (f === 2) { b = 5 * ri(r, 1, 18); c = 5 * ri(r, b / 5 + 1, 19); return uop([[1, 'm'], [b, 'cm']], '-', [[c, 'cm']], 'cm', N(100 + b), N(c)); }
    if (f === 3) { b = 100 * ri(r, 1, 8); c = 50 * ri(r, b / 50 + 1, 19); return uop([[1, 'kg'], [b, 'g']], '-', [[c, 'g']], 'g', N(1000 + b), N(c)); }
    b = ri(r, 2, 4); c = 5 * ri(r, 1, 11); return uop([[b, 'giờ']], '-', [[b - 1, 'giờ'], [c, 'phút']], 'phút', N(60 * b), N(60 * (b - 1) + c));
  }

  function a4Almost(r) {                                  // 43 x 99 + 43   36 x 101 - 36   (HK2: nhân một số với một tổng)
    var a = ri(r, 12, 99), f = ri(r, 0, 2);
    if (f === 0) { return cx(a + ' × 99 + ' + a, a * 100, B('+', B('*', N(a), N(99)), N(a))); }
    if (f === 1) { return cx(a + ' × 101 − ' + a, a * 100, B('-', B('*', N(a), N(101)), N(a))); }
    return cx(a + ' × 9 + ' + a, a * 10, B('+', B('*', N(a), N(9)), N(a)));
  }
  function a4SumDiff(r) {                                 // Tổng 640, hiệu 180. Số lớn = ?
    var s = ri(r, 10, 99) * 10, d = ri(r, 1, s / 10 - 1) * 10, big = chance(r, 0.5);
    return cx('Tổng ' + s + ', hiệu ' + d + '. Số ' + (big ? 'lớn' : 'bé') + ' = ?', (big ? s + d : s - d) / 2, B('/', B(big ? '+' : '-', N(s), N(d)), N(2)));
  }
  function a4Trick(r) {                                   // 48 + 37 + 52 + 63  (HK1: addition properties, 4 terms)
    var p = ri(r, 11, 89), q = ri(r, 11, 89), t = [p, 100 - p, q, 100 - q], i, j, x;
    if (p === 50 || q === 50) { return null; }
    for (i = 3; i > 0; i--) { j = ri(r, 0, i); x = t[i]; t[i] = t[j]; t[j] = x; }
    return cx(t.join(' + '), 200, B('+', B('+', B('+', N(t[0]), N(t[1])), N(t[2])), N(t[3])));
  }
  function a4Round3(r) {                                  // 450 000 + 250 000 - 300 000  (multi-digit round numbers)
    var a = ri(r, 2, 19) * 50000, b = ri(r, 2, 19) * 50000, c = ri(r, 1, 19) * 50000;
    if (a + b > 1000000 || c >= a + b) { return null; }
    return cx(grp(a) + ' + ' + grp(b) + ' − ' + grp(c), a + b - c, B('-', B('+', N(a), N(b)), N(c)));
  }
  function a4Units2(r) {                                  // 5 tấn 2 tạ − 1 tấn 8 tạ = ? tạ   3 phút − 1 phút 40 giây = ? giây   2 m² 15 dm² + 85 dm² = ? m²   3 thế kỉ − 125 năm = ? năm
    var f = ri(r, 0, 3), a = ri(r, 2, 9), b = ri(r, 1, 8), c, d;
    if (f === 0) { c = ri(r, 1, a - 1); d = ri(r, b + 1, 9); return uop([[a, 'tấn'], [b, 'tạ']], '-', [[c, 'tấn'], [d, 'tạ']], 'tạ', N(10 * a + b), N(10 * c + d)); }
    if (f === 1) { c = ri(r, 1, a - 1); d = 5 * ri(r, 2, 11); return uop([[a, 'phút']], '-', [[c, 'phút'], [d, 'giây']], 'giây', N(60 * a), N(60 * c + d)); }
    if (f === 2) { b = ri(r, 11, 89); return b % 10 === 0 ? null : uop([[a, 'm²'], [b, 'dm²']], '+', [[100 - b, 'dm²']], 'm²', null, null, B('/', B('+', N(100 * a + b), N(100 - b)), N(100))); }
    c = 100 + 5 * ri(r, 1, 19); return uop([[a, 'thế kỉ']], '-', [[c, 'năm']], 'năm', N(100 * a), N(c));
  }

  function a4FracMean(r) {                                // TBC của 3/4 của 20 và 25 = ?
    var d = ri(r, 3, 8), n = ri(r, 2, d - 1), q = ri(r, 2, 12), x = n * q, y = ri(r, 10, 60);
    return (gcd(n, d) !== 1 || (x + y) % 2) ? null : cx('TBC của ' + n + '/' + d + ' của ' + d * q + ' và ' + y + ' = ?', (x + y) / 2, B('/', B('+', N(x), N(y)), N(2)));
  }
  function a4Twist(r) {                                   // 3 số liên tiếp có tổng 96. Số lớn?
    var n = pick(r, [3, 5]), m = ri(r, 10, 60);
    return cx(n + ' số liên tiếp có tổng ' + n * m + '. Số lớn?', m + (n - 1) / 2, B('+', N(m), N((n - 1) / 2)));
  }
  function a4Div(r) {                                     // ? : 7 + 13 = 20
    var m = ri(r, 3, 9), q = ri(r, 4, 30), c = ri(r, 10, 40);
    return EQ(B('+', B('/', Q(q * m), N(m)), N(c)));
  }
  function a5Tri(r) {                                     // Tam giác S = 24, đáy 8, cao = ?
    var b = ri(r, 3, 15), h = ri(r, 3, 15);
    var u = lenU(r);
    return (b * h) % 2 ? null : cx('Tam giác S = ' + b * h / 2 + ' ' + sq2(u) + ', đáy ' + b + ' ' + u + ', cao = ? ' + u, h, B('/', B('*', N(b * h / 2), N(2)), N(b)), 0, u);
  }
  function a1Chain(r) {                                   // ? − 3 + 4 = 9   or tens: ? − 20 + 40 = 80   (forward AND inverse steps never cross a ten)
    var x, a, b;
    if (chance(r, 0.6)) { x = ri(r, 5, 10); a = ri(r, 2, x - 2); b = ri(r, 2, 10 - (x - a)); return (a === b || x - a + b > 10) ? null : EQ(B('+', B('-', Q(x), N(a)), N(b))); }
    x = ri(r, 4, 9) * 10; a = ri(r, 1, x / 10 - 2) * 10; b = ri(r, 1, 9 - (x - a) / 10) * 10;
    return (a === b || b < 10) ? null : EQ(B('+', B('-', Q(x), N(a)), N(b)));
  }
  function a2Seq(r) {                                     // 3, 7, 12, 18, ?   (growing steps)   98, 89, 80, ?   (descending)
    var a, d, t;
    if (chance(r, 0.5)) { a = ri(r, 2, 10); d = ri(r, 3, 5); t = [a, a + d, a + 2 * d + 1, a + 3 * d + 3]; return cx('Dãy ' + t.join(', ') + ', ?', a + 4 * d + 6, B('+', N(t[3]), N(d + 3))); }
    d = ri(r, 7, 9); a = ri(r, 80, 99); t = [a, a - d, a - 2 * d];
    return cx('Dãy ' + t.join(', ') + ', ?', a - 3 * d, B('-', N(t[2]), N(d)));
  }
  function a2Len(r) {                                     // 2 m 30 cm + 1 m 45 cm = ? cm   5 m − 2 m 35 cm = ? cm   1 m − 2 dm 5 cm = ? cm   3 m 2 dm − 15 dm = ? dm
    var f = ri(r, 0, 3), a = ri(r, 1, 4), b = 5 * ri(r, 1, 19), c = ri(r, 1, 4), d = 5 * ri(r, 1, 19);
    if (f === 0) { return b % 10 + d % 10 === 0 ? null : uop([[a, 'm'], [b, 'cm']], '+', [[c, 'm'], [d, 'cm']], 'cm', N(100 * a + b), N(100 * c + d)); }
    if (f === 1) { a = ri(r, 2, 9); c = ri(r, 1, a - 1); return uop([[a, 'm']], '-', [[c, 'm'], [d, 'cm']], 'cm', N(100 * a), N(100 * c + d)); }
    if (f === 2) { c = ri(r, 1, 8); d = ri(r, 1, 9); return uop([[1, 'm']], '-', [[c, 'dm'], [d, 'cm']], 'cm', N(100), N(10 * c + d)); }
    a = ri(r, 2, 9); b = ri(r, 0, 8); c = ri(r, b + 2, 9) + 10; return uop(b ? [[a, 'm'], [b, 'dm']] : [[a, 'm']], '-', [[c, 'dm']], 'dm', N(10 * a + b), N(c));
  }

  function a4Mean(r) {                                    // 3 số có TBC 20: 15; 25 và ?
    var n = ri(r, 3, 4), m = ri(r, 12, 60), t = [], s = 0, i, x;
    for (i = 0; i < n - 1; i++) { x = ri(r, Math.max(5, m - 12), m + 12); t.push(x); s += x; }
    return n * m - s < 2 ? null : cx(n + ' số có TBC ' + m + ': ' + t.join('; ') + ' và ?', n * m - s, B('-', N(n * m), N(s)));
  }
  function a5Meet(r) {                                    // Ngược chiều 40; 50 km/h, 180 km. Gặp sau ?
    var v1 = ri(r, 3, 8) * 10, v2 = ri(r, 3, 8) * 10, t = ri(r, 2, 4);
    return cx('Ngược chiều ' + v1 + '; ' + v2 + ' km/h, ' + (v1 + v2) * t + ' km. Gặp sau ? giờ', t, B('/', N((v1 + v2) * t), B('+', N(v1), N(v2))), 0, 'giờ');
  }
  function a5MeanSum(r) {                                 // TBC 2 số là 20, bé = 3/5 lớn. Lớn = ?
    var b = ri(r, 3, 9), a = ri(r, 2, b - 1), p = ri(r, 2, 12);
    if (gcd(a, b) !== 1 || (p * (a + b)) % 2) { return null; }
    return cx('TBC 2 số là ' + p * (a + b) / 2 + ', bé = ' + a + '/' + b + ' lớn. Lớn = ?', p * b, B('*', B('/', N(p * (a + b)), N(a + b)), N(b)));
  }
  function a5Dist(r) {                                    // 4,5 x 3,7 + 4,5 x 6,3
    var a = ri(r, 11, 99), b = ri(r, 11, 89), c = 100 - b;
    return (a % 10 === 0 || b % 10 === 0) ? null : cxH(num(a * 10) + ' × ' + num(b * 10) + ' + ' + num(a * 10) + ' × ' + num(c * 10), a * 100, B('*', H(a * 10), N(10)));
  }
  function a5Sum4(r) {                                    // 1,2 + 2,3 + 3,4 + 4,5
    var a = ri(r, 5, 25) * 10, s = ri(r, 5, 15) * 10, t = [a, a + s, a + 2 * s, a + 3 * s];
    return cxH(t.map(num).join(' + '), 4 * a + 6 * s, B('+', B('+', H(t[0]), H(t[1])), H(t[2])));
  }
  function a5PctPct(r) {                                  // 25% của 25% của 160
    var p = pick(r, [10, 20, 25, 50]), q = pick(r, [10, 20, 25, 50]), w = pick(r, [40, 80, 100, 160, 200, 240, 320, 400, 500]), v = w * p * q / 10000;
    return v === Math.floor(v) && v >= 2 ? cx(p + '% của ' + q + '% của ' + w, v, B('*', N(w), H(p))) : null;
  }
  function a5Speed(r) {                                   // s = 150 km, 2,5 giờ, v = ?
    var v = ri(r, 4, 20) * 4, t = ri(r, 1, 4) * 100 + 50, s = v * t / 100, f = ri(r, 0, 2), tr = B('*', N(v), H(t));
    if (f === 0) { return cx('s = ' + s + ' km, ' + num(t) + ' giờ, v = ? km/h', v, tr, 0, 'km/h'); }
    if (f === 1) { return cx('v = ' + v + ' km/h, ' + num(t) + ' giờ, s = ? km', s, tr, 0, 'km'); }
    return cxH('s = ' + s + ' km, v = ' + v + ' km/h, t = ? giờ', t, tr, 0, 'giờ');
  }
  function a5DiffRatio(r) {                               // Hiệu 12, bé = 1/3 lớn. Số lớn = ?
    var b = ri(r, 3, 9), a = ri(r, 1, b - 1), p = ri(r, 2, 12), big = chance(r, 0.6);
    return gcd(a, b) !== 1 ? null : cx('Hiệu ' + p * (b - a) + ', bé = ' + a + '/' + b + ' lớn. Số ' + (big ? 'lớn' : 'bé') + ' = ?', p * (big ? b : a), B('*', B('/', N(p * (b - a)), N(b - a)), N(big ? b : a)));
  }
  function a5Undo(r) {                                    // Giảm 20% còn 80. Ban đầu = ?
    var p = pick(r, [10, 20, 25, 50]), o = pick(r, [40, 60, 80, 100, 120, 150, 200, 240, 400, 500]), down = chance(r, 0.6);
    if ((o * p) % 100) { return null; }
    return cx((down ? 'Giảm ' : 'Tăng ') + p + '% ' + (down ? 'còn ' : 'thành ') + (o + (down ? -1 : 1) * o * p / 100) + '. Ban đầu = ?', o, B('*', N(o), H(p)));
  }


  // ------------------------------------------------------------------ v4: parameterised boss families
  // Each rewritten boss template is a FAMILY (random start / step / rule / frame) so a child who replays a boss keeps meeting new questions.
  // Custom-text variants carry a FLAT score (cf/cfH): every variant of a family has the same difficulty, so the boss floor never drops half
  // of a family and every variant is drawn about equally often.  Texts stay <= 38 characters.
  function cf(text, ans, unit) { return text.length > (unit ? 44 : 38) ? null : { cx: true, text: text, ans: Math.round(ans * SC), tree: N(ans), flat: 3, bonus: 0, unit: unit }; }
  function cfH(text, ansH, unit) { return text.length > (unit ? 44 : 38) ? null : { cx: true, text: text, ans: ansH, tree: H(ansH), flat: 3, bonus: 0, unit: unit }; }
  function shuffle(r, a) { for (var i = a.length - 1; i > 0; i--) { var j = ri(r, 0, i), x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  function okAdd1(a, b) { return a + b <= 10 || ((a >= 10 || b >= 10) && (a % 10) + (b % 10) <= 9); }   // G1: within 10, or two-digit with no carry
  function okSub1(a, b) { return a >= b && (a <= 10 || (a % 10) >= (b % 10)); }                          // G1: within 10, or two-digit with no borrow
  function seqPlace(r, t, sep, minHole) {                  // hide one term (index >= minHole): "Dãy 3, 7, ?, 15, 19"
    var h = ri(r, minHole, t.length - 1);
    return cf('Dãy ' + t.map(function (x, i) { return i === h ? '?' : x; }).join(sep), t[h]);
  }
  function arith(a, d, n) { var t = [], i; for (i = 0; i < n; i++) { t.push(a + i * d); } return t; }
  function geo(a, m, n) { var t = [], i, v = a; for (i = 0; i < n; i++) { t.push(v); v *= m; } return t; }
  function squares(s, n) { var t = [], i; for (i = 0; i < n; i++) { t.push((s + i) * (s + i)); } return t; }
  function growing(a, d, e, n) { var t = [a], i; for (i = 1; i < n; i++) { t.push(t[i - 1] + d + (i - 1) * e); } return t; }   // steps d, d+e, d+2e ...
  function altSeq(a, p, q, n) { var t = [a], i; for (i = 1; i < n; i++) { t.push(t[i - 1] + (i % 2 ? p : -q)); } return t; }   // +p -q +p -q ...

  // ---- Grade 1
  function g1Triple(r) {                                   // three numbers whose sum never carries: all tens (20 30 40) or tens + two units (23 4 2)
    var t, u1, u2, u3;
    if (chance(r, 0.5)) { return [ri(r, 1, 4) * 10, ri(r, 1, 3) * 10, ri(r, 1, 3) * 10]; }
    t = ri(r, 1, 8) * 10; u1 = ri(r, 2, 5); u2 = ri(r, 2, 7 - u1); u3 = ri(r, 2, 9 - u1 - u2);
    return [t + u1, u2, u3];
  }
  function a1Eq(r) {                                       // HK1: ? + ? = 8, hai số bằng nhau   ? + ? = 9, hơn kém nhau 3. Số bé = ?   (numbers within 10)
    var f = ri(r, 0, 4), n, a, b, k;
    if (CTX.hk2 && chance(r, 0.5)) { n = ri(r, 1, 4) * 20; return cf('? + ? = ' + n + ', hai số bằng nhau', n / 2); }
    if (f === 0) { n = pick(r, [8, 10]); return cf('? + ? = ' + n + ', hai số bằng nhau', n / 2); }
    if (f === 1) { n = pick(r, [4, 6, 8, 10]); return cf('Hai số bằng nhau, tổng ' + n + '. Số đó = ?', n / 2); }
    if (f === 2) { n = pick(r, [6, 9]); return n === 9 && chance(r, 0.5) ? cf('? + ? + ? = 9, ba số bằng nhau', 3) : cf('Ba số bằng nhau, tổng ' + n + '. Mỗi số = ?', n / 3); }
    a = ri(r, 2, 4); b = ri(r, a + 1, 10 - a); k = b - a;
    return k < 1 || a + b < 7 ? null : cf('? + ? = ' + (a + b) + ', hơn kém nhau ' + k + '. Số ' + (f === 3 ? 'bé' : 'lớn') + ' = ?', f === 3 ? a : b);
  }
  function a1Max(r) {                                      // within 0-10: Số lớn nhất có 1 chữ số − 4   Số nằm giữa 5 và 7   Số bé nhất trong 6, 3, 9
    var x = r(), k, a, t, big, n;
    if (x < 0.2) { k = ri(r, 2, 7); return cf('Số lớn nhất có 1 chữ số − ' + k, 9 - k); }
    if (x < 0.25) { return cf('Số lớn nhất có 1 chữ số + 1', 10); }
    if (x < 0.45) { a = ri(r, 2, 8); return cf('Số nằm giữa ' + a + ' và ' + (a + 2), a + 1); }
    t = shuffle(r, [2, 3, 4, 5, 6, 7, 8, 9, 10]).slice(0, ri(r, 3, 4)); big = chance(r, 0.5);
    n = big ? Math.max.apply(null, t) : Math.min.apply(null, t);
    return cf('Số ' + (big ? 'lớn' : 'bé') + ' nhất trong ' + t.join(', ') + ' là ?', n);
  }
  function a1Mid(r) {                                      // 3 + ? + 2 = 9   ? + 3 + 2 = 9   3 + 2 + ? = 9   3 + ? − 2 = 8   (HK2: tens and two-digit, no carry)
    var f = ri(r, 0, 3), a, b, x, p;
    if (CTX.hk2 && chance(r, 0.65)) { p = shuffle(r, g1Triple(r)); a = p[0]; b = p[1]; x = p[2]; f = ri(r, 0, 2); }
    else if (f === 3) { a = ri(r, 2, 6); x = ri(r, 2, 10 - a); b = ri(r, 2, a + x - 2); }
    else { a = ri(r, 2, 6); b = ri(r, 2, 8 - a); x = ri(r, 2, 10 - a - b); }
    if (f === 0) { return EQ(B('+', B('+', N(a), Q(x)), N(b))); }
    if (f === 1) { return EQ(B('+', B('+', Q(x), N(a)), N(b))); }
    if (f === 2) { return EQ(B('+', B('+', N(a), N(b)), Q(x))); }
    return EQ(B('-', B('+', N(a), Q(x)), N(b)));
  }
  function a1Step(r) {                                     // 3 + ? = 10 − 2   2 + 3 + ? = 9   3 + 4 = ? + 2   (every step stays within 10; HK2 two-digit without carry)
    var a, b, c, x, p, T, f = ri(r, 0, 3);
    if (CTX.hk2 && chance(r, 0.65)) {
      p = shuffle(r, g1Triple(r)); a = p[0]; b = p[1]; x = p[2]; T = a + x;
      if (f >= 2) { return cx(a + ' + ' + b + ' + ? = ' + (a + b + x), x, B('+', B('+', N(a), N(b)), Q(x))); }
      c = ri(r, 2, 9);
      if ((T % 10) + c > 9 || T + c > 100) { return null; }
      return f === 0 ? cx(a + ' + ? = ' + (T + c) + ' − ' + c, x, B('+', N(a), Q(x))) : cx('? + ' + a + ' = ' + (T + c) + ' − ' + c, x, B('+', Q(x), N(a)));
    }
    if (f === 0) { c = ri(r, 2, 5); b = ri(r, 7, 10); a = ri(r, 2, 5); x = b - c - a; return x < 2 ? null : cx(a + ' + ? = ' + b + ' − ' + c, x, B('+', N(a), Q(x))); }
    if (f === 1) { c = ri(r, 2, 5); b = ri(r, 7, 10); a = ri(r, 2, 5); x = b - c - a; return x < 2 ? null : cx('? + ' + a + ' = ' + b + ' − ' + c, x, B('+', Q(x), N(a))); }
    if (f === 2) { a = ri(r, 2, 4); b = ri(r, 2, 4); x = ri(r, 2, 10 - a - b); return cx(a + ' + ' + b + ' + ? = ' + (a + b + x), x, B('+', B('+', N(a), N(b)), Q(x))); }
    a = ri(r, 2, 6); b = ri(r, 2, 10 - a); c = ri(r, 2, 4); x = a + b - c;
    return x < 2 || a + b < 6 ? null : (chance(r, 0.5) ? cx(a + ' + ' + b + ' = ? + ' + c, x, B('+', Q(x), N(c))) : cx('? + ' + c + ' = ' + a + ' + ' + b, x, B('+', Q(x), N(c))));
  }
  function a1Seq(r) {                                      // Dãy 24, 27, ?, 33, 36   (random start / step, up or down, hole anywhere, no carry / borrow)
    var d = pick(r, [2, 3, 4, 5, 6, 10, 20]), up = chance(r, 0.7), a = up ? ri(r, 2, 98 - 4 * d) : ri(r, 4 * d + 2, 99), t = [], i;
    for (i = 0; i < 5; i++) {
      t.push(up ? a + i * d : a - i * d);
      if (i && !(up ? okAdd1(t[i - 1], d) : okSub1(t[i - 1], d))) { return null; }
    }
    return seqPlace(r, t, ', ', 1);
  }
  function a1Hun(r) {                                      // two-digit number tricks (no carry / borrow)
    var f = pick(r, [0, 0, 1, 1, 2, 3, 3, 4, 4, 5]), k, n, d, big, t, fx;
    if (f === 0) { k = ri(r, 2, 80); return cf('Số lớn nhất có 2 chữ số − ' + k, 99 - k); }
    if (f === 1) { k = ri(r, 2, 80); return cf('Số bé nhất có 2 chữ số + ' + k, 10 + k); }
    if (f === 2) { k = ri(r, 2, 78); return k % 10 === 9 ? null : (chance(r, 0.5) ? cf('Số lớn nhất 2 chữ số khác nhau − ' + k, 98 - k) : cf('Số bé nhất 2 chữ số khác nhau + ' + k, 10 + k)); }
    if (f === 3) { n = ri(r, 3, 14); big = chance(r, 0.5); t = big ? Math.min(9, n) : n - Math.min(9, n - 1); return cf('2 chữ số có tổng ' + n + '. Số ' + (big ? 'lớn' : 'bé') + ' nhất = ?', t * 10 + n - t); }
    if (f === 4) {
      d = ri(r, 2, 9); big = chance(r, 0.5);
      return chance(r, 0.5) ? cf('Số 2 chữ số ' + (big ? 'lớn' : 'bé') + ' nhất, hàng chục là ' + d, big ? d * 10 + 9 : d * 10)
                            : cf('Số 2 chữ số ' + (big ? 'lớn' : 'bé') + ' nhất, hàng đơn vị là ' + d, big ? 90 + d : 10 + d);
    }
    fx = pick(r, [['Số tròn chục lớn nhất có 2 chữ số', 90], ['Số lớn nhất có 2 chữ số + 1', 100], ['Số lớn nhất 2 chữ số khác nhau', 98],
                  ['Số bé nhất có 2 chữ số giống nhau', 11], ['Số lớn nhất có 2 chữ số giống nhau', 99], ['Số tròn chục bé nhất có 2 chữ số', 10]]);
    return cf(fx[0], fx[1]);
  }

  // ---- Grade 2
  function a2Big(r) {                                      // 3-digit number tricks
    var f = pick(r, [0, 0, 1, 1, 2, 3, 3, 4, 4, 5]), k, n, big, d, pos, h, t, rest, fx;
    if (f === 0) { k = ri(r, 11, 899); return cf('Số lớn nhất có 3 chữ số − ' + k, 999 - k); }
    if (f === 1) { k = ri(r, 11, 889); return cf('Số bé nhất có 3 chữ số + ' + k, 100 + k); }
    if (f === 2) { return chance(r, 0.5) ? cf('Số lớn nhất có 3 chữ số khác nhau', 987) : cf('Số bé nhất có 3 chữ số khác nhau', 102); }
    if (f === 3) {
      n = ri(r, 4, 24); big = chance(r, 0.5);
      if (big) { h = Math.min(9, n); t = Math.min(9, n - h); return cf('3 chữ số có tổng ' + n + '. Số lớn nhất = ?', h * 100 + t * 10 + (n - h - t)); }
      h = Math.max(1, n - 18); rest = n - h; t = Math.max(0, rest - 9);
      return cf('3 chữ số có tổng ' + n + '. Số bé nhất = ?', h * 100 + t * 10 + (rest - t));
    }
    if (f === 4) {
      d = ri(r, 2, 8); big = chance(r, 0.5); pos = ri(r, 0, 2);
      if (pos === 0) { return cf('Số 3 chữ số ' + (big ? 'lớn' : 'bé') + ' nhất, hàng trăm là ' + d, big ? d * 100 + 99 : d * 100); }
      if (pos === 1) { return cf('Số 3 chữ số ' + (big ? 'lớn' : 'bé') + ' nhất, hàng chục là ' + d, big ? 900 + d * 10 + 9 : 100 + d * 10); }
      return cf('Số 3 chữ số ' + (big ? 'lớn' : 'bé') + ' nhất, hàng đơn vị là ' + d, big ? 990 + d : 100 + d);
    }
    fx = pick(r, [['Số lớn nhất có 3 chữ số + 1', 1000], ['Số bé nhất có 3 chữ số − 1', 99], ['Số tròn trăm lớn nhất có 3 chữ số', 900],
                  ['Số tròn chục bé nhất có 3 chữ số', 100], ['Số lớn nhất có 3 chữ số giống nhau', 999], ['Số bé nhất có 3 chữ số giống nhau', 111]]);
    return cf(fx[0], fx[1]);
  }
  function a2Mul(r) {                                      // 5 × 6 − 5 = ?   2 × 8 + 7 = ?   40 : 5 + 3 = ?   5 × ? + 5 = 40   (the × or : always comes FIRST: no precedence)
    var f = pick(r, [0, 1, 1, 2, 3, 4]), m = pick(r, [2, 5]), b = ri(r, 3, 10), up = chance(r, 0.5), c, q, z;
    if (f === 0) { return cf(m + ' × ' + b + (up ? ' + ' : ' − ') + m + ' = ?', m * (b + (up ? 1 : -1))); }
    if (f === 1 || f === 2) {
      c = ri(r, 2, 40);
      if (!up && c > m * b) { return null; }
      return cf((f === 1 ? m + ' × ' + b : b + ' × ' + m) + (up ? ' + ' : ' − ') + c + ' = ?', m * b + (up ? c : -c));
    }
    if (f === 3) { q = ri(r, 3, 10); c = ri(r, 2, 30); return up ? cf(m * q + ' : ' + m + ' + ' + c + ' = ?', q + c) : (c > q ? null : cf(m * q + ' : ' + m + ' − ' + c + ' = ?', q - c)); }
    c = ri(r, 2, 30); z = m * b + (up ? c : -c);
    return z < 0 || (!up && c > m * b) ? null : cf(m + ' × ? ' + (up ? '+' : '−') + ' ' + c + ' = ' + z, b);
  }
  function a2Geo(r) {                                      // Dãy ×2 / half / ×5 / steps 5, 10, 20...   Gấp đôi 35 rồi thêm 8 = ?   ? + ? = 40, hơn kém nhau 6. Số bé = ?
    var f = pick(r, [0, 0, 1, 1, 2, 3, 3, 4, 5, 6, 6]), a, d, up, n, k;
    if (f === 0) { return seqPlace(r, geo(ri(r, 2, 60), 2, 5), ', ', 1); }
    if (f === 1) { return seqPlace(r, geo(ri(r, 2, 60), 2, 5).reverse(), ', ', 1); }
    if (f === 2) { return seqPlace(r, geo(ri(r, 1, 8), 5, 4), ', ', 1); }
    if (f === 3) {
      d = pick(r, [2, 5, 10, 20, 50]); up = chance(r, 0.6);
      return seqPlace(r, up ? arith(ri(r, 2, 999 - 4 * d), d, 5) : arith(ri(r, 4 * d, 999), -d, 5), ', ', 1);
    }
    if (f === 4) {
      a = ri(r, 12, 240); k = ri(r, 3, Math.min(60, 2 * a - 2)); up = chance(r, 0.5);
      return cf('Gấp đôi ' + a + ' rồi ' + (up ? 'thêm ' : 'bớt ') + k + ' = ?', 2 * a + (up ? k : -k));
    }
    if (f === 5) {
      a = ri(r, 6, 150) * 2; k = ri(r, 3, Math.min(60, a / 2)); up = chance(r, 0.5);
      return cf('Một nửa của ' + a + ' rồi ' + (up ? 'thêm ' : 'bớt ') + k + ' = ?', a / 2 + (up ? k : -k));
    }
    if (chance(r, 0.35)) { n = ri(r, 10, 100) * 2; return cf('? + ? = ' + n + ', hai số bằng nhau', n / 2); }
    a = ri(r, 5, 99); d = ri(r, 1, 30); up = chance(r, 0.5);
    return cf('? + ? = ' + (2 * a + d) + ', hơn kém nhau ' + d + '. Số ' + (up ? 'lớn' : 'bé') + ' = ?', up ? a + d : a);
  }

  // ---- Grade 3
  function a3Seq(r) {                                      // Dãy 1, 4, 9, 16, ?   Dãy 2, 6, ?, 54, 162   Dãy 5, 8, 14, 20, 23, ?  (hole may be in the middle)
    var f = pick(r, [0, 1, 2, 3, 3, 4, 5, 5, 6, 6]), s, d, m, p, q, t;
    // Grade 3 = times tables only: squares need roots <= 10, n(n+1) needs n + 1 <= 10, and there is no x m (doubling / tripling)
    // sequence (a x m step with a > 10 is not a table fact): the sequences are +d, growing steps, multiples of a table number, +p -q.
    if (f === 0) { return seqPlace(r, squares(ri(r, 1, 6), 5), ', ', 3); }
    if (f === 1) { s = ri(r, 1, 5); t = [0, 1, 2, 3, 4].map(function (i) { return (s + i) * (s + i + 1); }); return seqPlace(r, t, ', ', 3); }
    if (f === 2) { return seqPlace(r, growing(ri(r, 1, 60), ri(r, 2, 9), ri(r, 1, 4), 5), ', ', 3); }
    if (f === 3 || f === 4) {                                // multiples of a table number: 7, 14, 21, ?, 35   /   45, 36, 27, ?, 9
      d = ri(r, 3, 10); p = ri(r, 1, 3);
      return seqPlace(r, f === 3 ? arith(d * p, d, 5) : arith(d * (p + 4), -d, 5), ', ', 1);
    }
    if (f === 5) {
      d = pick(r, [6, 7, 8, 9, 12, 15, 25, 50, 75, 125, 250, 500]);
      return seqPlace(r, chance(r, 0.65) ? arith(ri(r, 2, 9999 - 4 * d), d, 5) : arith(ri(r, 4 * d + 2, 9999), -d, 5), ', ', 1);
    }
    p = ri(r, 5, 30); q = ri(r, 2, p - 2);
    return seqPlace(r, altSeq(ri(r, 2, 200), p, q, 6), ', ', 3);
  }
  function digitsAns(len, sum, big) {                      // largest / smallest len-digit number with that digit sum (null if impossible)
    var d = [], rem = sum, i;
    if (sum > 9 * len || sum < 1) { return null; }
    if (big) { for (i = 0; i < len; i++) { d.push(Math.min(9, rem)); rem -= d[i]; } return +d.join(''); }
    for (i = len - 1; i > 0; i--) { d[i] = Math.min(9, rem - 1); rem -= d[i]; }
    d[0] = rem;
    return d[0] > 9 ? null : +d.join('');
  }
  function gn(k) { return k >= 10000 ? grp(k) : String(k); }       // thousands are only grouped from 10 000 on (as everywhere else)
  var POSN = ['hàng đơn vị', 'hàng chục', 'hàng trăm', 'hàng nghìn', 'hàng chục nghìn'];
  function a3Big(r) {                                      // 4- and 5-digit number tricks
    var f = pick(r, [0, 0, 1, 1, 2, 2, 3, 3, 4, 5]), len = ri(r, 4, 5), k, n, big, pos, d, v, i, fx, ds;
    if (f === 0) { k = len === 5 ? ri(r, 11, 998) * pick(r, [10, 100]) : ri(r, 11, 998) * pick(r, [1, 10]); return cf('Số lớn nhất có ' + len + ' chữ số − ' + gn(k), Math.pow(10, len) - 1 - k); }
    if (f === 1) { k = len === 5 ? ri(r, 11, 998) * pick(r, [10, 100]) : ri(r, 11, 998) * pick(r, [1, 10]); return cf('Số bé nhất có ' + len + ' chữ số + ' + gn(k), Math.pow(10, len - 1) + k); }
    if (f === 2) { n = ri(r, 4, 9 * len - 2); big = chance(r, 0.5); v = digitsAns(len, n, big); return v === null ? null : cf(len + ' chữ số có tổng ' + n + '. Số ' + (big ? 'lớn' : 'bé') + ' nhất = ?', v); }
    if (f === 3) {
      pos = ri(r, 0, len - 1); d = ri(r, 2, 8); big = chance(r, 0.5); ds = [];
      for (i = len - 1; i >= 0; i--) { ds.push(i === pos ? d : (big ? 9 : (i === len - 1 ? 1 : 0))); }
      return cf('Số ' + len + ' chữ số ' + (big ? 'lớn' : 'bé') + ' nhất, ' + POSN[pos] + ' là ' + d, +ds.join(''));
    }
    if (f === 4) { k = ri(r, 1, 99) * 100; return len === 5 ? cf('Số bé nhất có 5 chữ số − ' + gn(k), 10000 - k) : cf('Số bé nhất có 4 chữ số − ' + (k / 10), 1000 - k / 10); }
    fx = pick(r, [['Số lớn nhất có 4 chữ số + 1', 10000], ['Số bé nhất có 5 chữ số − 1', 9999], ['Số bé nhất có 4 chữ số − 1', 999],
                  ['Số tròn nghìn lớn nhất có 4 chữ số', 9000], ['Số lớn nhất có 5 chữ số giống nhau', 99999], ['Số bé nhất có 5 chữ số giống nhau', 11111]]);
    return cf(fx[0], fx[1]);
  }
  function a3Shape(r) {                                    // rectangle / square puzzles (perimeter <-> area)
    // Grade 3 = times tables only: every side <= 10 (so S = a x b is a table fact), a square's S <= 100, and a perimeter 2 x (l + w) has l + w <= 10
    var f = ri(r, 0, 8), w = ri(r, 2, 5), s = ri(r, 3, 10), l, d, u = f === 5 ? lenU(r) : 'cm', e = ' ' + u, q = sq2(u);   // area given or asked -> cm / cm2 (Toán 3); only f = 5 is perimeter-only
    if (f === 0) { return cf('HCN P = ' + 6 * w + e + ', dài = 2 rộng. S = ? ' + q, 2 * w * w, q); }
    if (f === 1) { return cf('Hình vuông P = ' + 4 * s + e + ', S = ? ' + q, s * s, q); }
    if (f === 2) { return cf('Hình vuông S = ' + s * s + ' ' + q + ', P = ? ' + u, 4 * s, u); }
    if (f === 3) { return cf('HCN S = ' + 2 * w * w + ' ' + q + ', dài = 2 rộng. P = ? ' + u, 6 * w, u); }
    if (f === 4) { d = ri(r, 2, 6); w = ri(r, 2, 4); return 2 * w + d > 10 ? null : cf('HCN P = ' + (4 * w + 2 * d) + e + ', dài hơn rộng ' + d + e + '. S = ? ' + q, w * (w + d), q); }
    if (f === 5) { w = ri(r, 2, 4); l = ri(r, w + 1, 10 - w); return l <= w ? null : cf('HCN P = ' + 2 * (l + w) + e + ', rộng ' + w + e + '. Dài = ? ' + u, l, u); }
    if (f === 6) { w = ri(r, 2, 4); l = ri(r, w + 1, 10 - w); return l <= w ? null : cf('HCN S = ' + l * w + ' ' + q + ', rộng ' + w + e + '. P = ? ' + u, 2 * (l + w), u); }
    if (f === 7) { l = ri(r, 3, 10); w = ri(r, 2, l - 1); return cf('HCN S = ' + l * w + ' ' + q + ', dài ' + l + e + ', rộng = ? ' + u, w, u); }
    return cf('Hình vuông S = ' + s * s + ' ' + q + ', cạnh = ? ' + u, s, u);
  }

  // ---- Grade 4
  function a4Mul(r) {                                      // 125 × 8 × 7   7 × 25 × 4 × 13   48 × 125
    var f = pick(r, [0, 0, 0, 1, 1, 2, 3]), pr, o, t, o2, k;
    if (f === 0) {
      pr = pick(r, [[25, 4], [125, 8], [250, 4], [50, 2], [500, 2], [25, 8], [125, 4], [20, 5], [75, 4], [250, 8], [5, 20]]);
      o = ri(r, 3, 30); t = shuffle(r, [pr[0], pr[1], o]);
      return cf(t.join(' × '), pr[0] * pr[1] * o);
    }
    if (f === 1) { k = ri(r, 3, 40); return chance(r, 0.5) ? cf(k * 4 + ' × 25', k * 100) : cf('25 × ' + k * 4, k * 100); }
    if (f === 2) { k = ri(r, 2, 24); return chance(r, 0.5) ? cf(k * 8 + ' × 125', k * 1000) : cf('125 × ' + k * 8, k * 1000); }
    o = ri(r, 3, 19); o2 = ri(r, 3, 19);
    return chance(r, 0.5) ? cf(o + ' × 4 × ' + o2 + ' × 25', o * o2 * 100) : cf(o + ' × 2 × ' + o2 + ' × 5', o * o2 * 10);
  }
  function a4Seq(r) {                                      // Dãy 2; 5; 11; ?; 47   (× m ± c)   halving   Fibonacci-like   growing steps   squares
    var f = pick(r, [0, 0, 1, 1, 2, 3, 3, 4, 5]), m, c, a, t, i, d;
    if (f <= 1) {
      m = ri(r, 2, 3); c = pick(r, [-2, -1, 1, 2, 3]); a = ri(r, 2, 9); t = [a];
      for (i = 0; i < 4; i++) { t.push(t[i] * m + c); }
      if (t[1] <= t[0] || t[4] > 2500) { return null; }
      return seqPlace(r, f === 0 ? t : t.reverse(), '; ', 1);
    }
    if (f === 2) { a = ri(r, 1, 8); d = ri(r, a + 1, 9); t = [a, d]; for (i = 2; i < 6; i++) { t.push(t[i - 1] + t[i - 2]); } return seqPlace(r, t, '; ', 3); }
    if (f === 3) { return seqPlace(r, growing(ri(r, 5, 60), ri(r, 2, 9), ri(r, 2, 6), 5), '; ', 3); }
    if (f === 4) { d = pick(r, [12, 15, 25, 35, 45, 125, 150, 250]); return seqPlace(r, chance(r, 0.65) ? arith(ri(r, 5, 9999 - 4 * d), d, 5) : arith(ri(r, 4 * d + 5, 9999), -d, 5), '; ', 1); }
    return seqPlace(r, squares(ri(r, 5, 25), 5), '; ', 3);
  }

  // ---- Grade 5
  // The "nice pair" multiplies to 1, 10, 100 or 1000 (4 x 25, 2 x 5, 8 x 125, 0,25 x 4, 0,5 x 2, 1,25 x 8), the third factor has <= 2 significant
  // digits, so the answer has <= 2 significant digits (never 32 x 0,35 x 20).  Pairs in hundredths.
  var QPAIRS = [[400, 2500], [200, 500], [800, 12500], [2000, 500], [5000, 200], [25000, 400], [4000, 2500], [50000, 200], [20000, 500], [5000, 2000],
                [25, 400], [50, 200], [20, 500], [125, 800], [250, 400], [40, 2500], [5, 2000], [250, 4000]];
  function a5Quick(r) {                                    // 4,7 × 25 × 4   0,25 × 7 × 4   2,5 × 4 × 13   (a pair of factors makes 1, 10, 100 or 1000)
    var pr = pick(r, QPAIRS), P = pr[0] * pr[1] / 10000, x = r(), oH, t;
    if (x < 0.6) { oH = ri(r, 3, 9) * 100; } else if (x < 0.85) { oH = ri(r, 11, 39) * 100; } else { oH = ri(r, 11, 99) * 10; if (oH % 100 === 0) { return null; } }
    if (P * oH > 999900) { return null; }                    // answer <= 9999
    t = shuffle(r, [pr[0], pr[1], oH]);                      // hundredths; the first product must not need a 3rd decimal place
    if ((t[0] * t[1]) % 100 !== 0) { return null; }
    return cfH(t.map(function (v) { return num(v); }).join(' × '), P * oH);
  }
  function a5UpDown(r) {                                   // Giá 200, tăng 20% rồi giảm 25% = ?   giảm rồi tăng   tăng rồi tăng
    var w = ri(r, 2, 50) * 20, pc = [10, 20, 25, 30, 40, 50], p = pick(r, pc), q = pick(r, pc), f = ri(r, 0, 2), up1 = f !== 1, up2 = f !== 0, v;
    v = w * (100 + (up1 ? p : -p)) * (100 + (up2 ? q : -q)) / 10000;
    if (v !== Math.floor(v) || v === w || v > 10000 || v < 2) { return null; }
    return cf('Giá ' + w + ', ' + (up1 ? 'tăng ' : 'giảm ') + p + '% rồi ' + (up2 ? 'tăng ' : 'giảm ') + q + '% = ?', v);
  }
  function a5Cube(r) {                                     // cube / box scaling puzzles
    var f = ri(r, 0, 5), k = ri(r, 2, 5), a = ri(r, 2, 6), b = ri(r, 2, 5), c = ri(r, 2, 5), m = pick(r, [2, 2, 3]), v, u = lenU(r), e = ' ' + u;
    if (f === 0) { return cf('Cạnh lập phương gấp ' + k + '. V gấp ? lần', k * k * k); }
    if (f === 1) { return cf('Cạnh lập phương gấp ' + k + '. S 1 mặt gấp ? lần', k * k); }
    if (f === 2) { a = ri(r, 2, 10); return cf('Lập phương V = ' + a * a * a + ' ' + cu3(u) + '. Cạnh = ? ' + u, a, u); }
    if (f === 3) { v = m * m * m * a * b * c; return v > 2000 ? null : cf('HHCN ' + a + ' × ' + b + ' × ' + c + e + ', cạnh gấp ' + (m === 2 ? 'đôi' : m) + '. V = ? ' + cu3(u), v, cu3(u)); }
    if (f === 4) { return cf('HHCN ' + a + ' × ' + b + ' × ' + c + e + ', cao gấp ' + (m === 2 ? 'đôi' : m) + '. V = ? ' + cu3(u), a * b * c * m, cu3(u)); }
    return cf('Cạnh lập phương gấp ' + k + '. S toàn phần gấp ? lần', k * k);
  }

  // ------------------------------------------------------------------ template tables
  // k0 = the first stage of the world (0..7) at which the template is taught; it is unlocked from d = k0/7 - 0.05
  // (a little before, so the +/-0.04 jitter of Balance.difficultyFor can never pull a later topic forward).
  // Templates stay in the pool after they unlock (revision), but the target score keeps rising so the newest dominate.
  // multi = prefers multi-term (boss questions).
  var BAND_LEAD = 0.05;
  // bonus = calibration offset added to the template's score where the plain score model under-rates a semester's topic
  // (e.g. numbers to 100 in Grade 1 HK2, x / : by 2 digits in Grade 4 HK2), so that a new semester never scores below the one before.
  function BOSS(t) { t.boss = true; return t; }                // "toán nâng cao": boss-only template
  function KM(t, kmax) { t.end = (kmax + 1) / 7 - BAND_LEAD; return t; }   // last stage (0..7) at which the template is still drawn
  function CAP(t, n) { t.cap = n; return t; }                // at most n of these in any 8 consecutive questions (default 2)
  function BIG(t) { t.big = true; return t; }                  // G3 HK2 template that may reach 99 999
  function T(id, k0, gen, multi, bonus, wt) { return { id: id, k0: k0, u: k0 === 0 ? 0 : k0 / 7 - BAND_LEAD, gen: gen, multi: !!multi, bonus: bonus || 0, wt: wt || 1 }; }

  var TEMPLATES = {
    1: [
      T('g1.add6', 0, g1Add6), KM(T('g1.basic', 0, g1Basic, false, -0.8, 0.7), 2),
      T('g1.add10', 1, g1Add10), T('g1.sub10', 2, g1Sub10), T('g1.missing10', 2, g1MissAdd, false, -1.0),
      T('g1.chain10', 3, g1Chain10, true), T('g1.missing10b', 3, g1MissSub, false, -0.6),
      T('g1.add20', 4, g1Add20, false, 0.8), T('g1.sub20', 4, g1Sub20, false, 0.8), T('g1.chain20', 4, g1Chain20, true, 0.8),
      T('g1.decade', 5, g1Decade, false, 0.8),
      T('g1.tens', 6, g1Tens, false, 0.8), T('g1.neighbor', 6, g1Neighbor, false, 1.4),
      T('g1.missing', 7, g1Missing, false, 0.8),
      BOSS(T('g1.advTwin', 3, a1Eq)), BOSS(T('g1.advGap', 3, a1Mid)), BOSS(T('g1.advTop', 3, a1Max)), BOSS(T('g1.advStep', 3, a1Step)),
      BOSS(T('g1.advRun', 7, a1Seq)), BOSS(T('g1.advBack', 7, a1Chain)), BOSS(T('g1.advHundred', 7, a1Hun))
    ],
    2: [
      KM(T('g2.add20', 0, g2Add20), 1), KM(T('g2.sub20', 0, g2Sub20), 1), KM(T('g2.review', 0, g2Review), 1),
      T('g2.add100', 1, g2Add100), T('g2.sub100', 1, g2Sub100),
      T('g2.chain3', 3, g2Chain3, true),
      T('g2.mul2', 4, function (r) { return g2MulF(r, 2); }, false, 1.9, 6), T('g2.mul5', 4, function (r) { return g2MulF(r, 5); }, false, 1.9, 6), T('g2.div2', 4, function (r) { return g2DivF(r, 2); }, false, 1.7, 6), T('g2.div5', 4, function (r) { return g2DivF(r, 5); }, false, 1.7, 6), T('g2.units', 4, g2Units, false, 1.2, 0.4),
      T('g2.nocarry1000', 6, g2NoCarry1000, false, 1.8, 0.4), T('g2.mixed', 6, g2Mixed, true, 0, 6), T('g2.carry1', 6, g2Carry1, false, 2.0, 0.4),
      T('g2.addsub1000', 7, g2AddSub1000, false, 2.2, 0.4), T('g2.missing', 7, g2Missing, false, 0, 3.5),
      BOSS(T('g2.advLadder', 3, a2Seq)), BOSS(T('g2.advFill', 3, a2Comp)), BOSS(T('g2.advBal', 3, a2Eq)),
      BOSS(T('g2.advDigits2', 7, a2Big)), BOSS(T('g2.advLen', 7, a2Len)), BOSS(T('g2.advTable', 7, a2Mul)), BOSS(T('g2.advDouble', 7, a2Geo))
    ],
    3: [
      T('g3.multable', 0, g3MulTable), T('g3.divtable', 0, g3DivTable),
      T('g3.mulbig', 1, g3MulBig), T('g3.divbig', 2, g3DivBig),
      T('g3.order', 2, g3Order, true), T('g3.fraction', 2, g3Frac, false, 0.5, 0.7), T('g3.paren', 3, g3Paren, true),
      T('g3.units', 3, g3Units, false, 0.4, 0.5), T('g3.mul3d', 3, g3Mul3d, false, 0.8, 0.8),
      T('g3.addsub10000', 4, g3AddSub10000, false, 1.3), T('g3.time', 4, g3Time, false, 3.2, 0.5),
      T('g3.mulbig4', 5, g3MulBig4, false, 1.5), T('g3.round', 5, g3Round, false, 1.6, 0.8), T('g3.shape', 5, g3Shape, false, 2.2, 0.8),
      T('g3.addsub100000', 6, g3AddSub100000, true, 0.6), T('g3.mul5', 6, g3Mul5, false, 1.0), T('g3.div5', 6, g3Div5, false, 1.2),
      BIG(T('g3.round5', 6, g3Round5, false, 1.4)),
      T('g3.missing', 7, g3Missing, false, 0.3),
      BOSS(T('g3.advShare', 3, a3Dist)), BOSS(T('g3.advTwo', 3, a3Step)), BOSS(T('g3.advPart', 3, a3Frac)),
      CAP(BOSS(T('g3.advPair', 7, a3Quick)), 1), BOSS(T('g3.advPattern', 7, a3Seq)), BOSS(T('g3.advPerim', 7, a3Shape)), BOSS(T('g3.advDigits5', 7, a3Big)), BOSS(T('g3.advYears', 7, a3Year))
    ],
    4: [
      T('g4.addsub', 0, g4AddSub, false, -1.2), T('g4.nines', 0, g4Nines, false, -2.5, 0.5),
      T('g4.smartadd', 1, g4SmartAdd, true), T('g4.letter', 1, g4Letter, false, 1.6),
      T('g4.order', 2, g4Order, true), T('g4.units', 2, g4Units, false, 0.8, 0.7),
      T('g4.orderdiv', 3, g4OrderDiv, true), T('g4.sumdiff', 3, g4SumDiff, false, -0.2), T('g4.round', 3, g4Round, false, 0, 0.8), T('g4.sqm', 3, g4Sqm, false, 2.0, 0.5),
      T('g4.pow10', 4, g4Pow10, false, 2.5), T('g4.mul1', 4, g4Mul1, false, 2.8), T('g4.fracadd', 4, g4FracAdd, false, 6.3, 0.8),
      T('g4.mul2', 5, g4Mul2, false, 2.5), T('g4.smartmul', 5, g4SmartMul, true, 1.0), T('g4.distrib', 5, g4Distrib, false, -1.0),
      T('g4.mean', 5, g4Mean, false, 1.2), T('g4.fraceq', 5, g4FracEq, false, 6.0, 0.8),
      T('g4.div', 6, g4Div, false, 3.5), T('g4.expr', 6, g4Expr, true, 1.0), T('g4.fracof', 6, g4FracOf, false, 4.0, 0.8),
      T('g4.paren', 7, g4Paren, true, 0.8), T('g4.missing', 7, g4Missing, false, 1.0),
      BOSS(T('g4.advSumDiff', 3, a4SumDiff)), BOSS(T('g4.advAddTrick', 3, a4Trick)), BOSS(T('g4.advRound4', 3, a4Round3)), BOSS(T('g4.advUnit4', 3, a4Units2)),
      BOSS(T('g4.advAvg', 7, a4Mean)), BOSS(T('g4.advFracAvg', 7, a4FracMean)), BOSS(T('g4.advAlmost', 7, a4Almost)), BOSS(T('g4.advMul4', 7, a4Mul)), BOSS(T('g4.advRecur', 7, a4Seq)), BOSS(T('g4.advConsec', 7, a4Twist)), BOSS(T('g4.advDivStep', 7, a4Div))
    ],
    5: [
      KM(T('g5.read', 0, g5Read, false, -1.0), 0), T('g5.units1', 0, g5Units1, false, -5.5), T('g5.decadd1', 0, g5DecAdd1),
      T('g5.decadd2', 1, g5DecAdd2),
      T('g5.decmulint', 2, g5DecMulInt), T('g5.pow10', 2, g5Pow10), T('g5.decmuldec', 2, g5DecMulDec), T('g5.units2', 2, g5Units2, false, 0, 0.7),
      T('g5.decdivint', 3, g5DecDivInt), T('g5.pow10div', 3, g5Pow10Div), T('g5.shift01', 3, g5Shift01, false, -0.7), T('g5.tri', 3, g5Tri, false, 0.5, 0.8),
      T('g5.pctof', 4, g5PctOf, false, 1.0, 1.8), T('g5.time', 4, g5Time, false, -2.9, 0.7),
      T('g5.pctratio', 5, g5PctRatio, false, 2.0), T('g5.speed', 5, g5Speed, false, 4.3, 0.8),
      KM(T('g5.pctunknown', 6, g5PctUnknown), 6), T('g5.decmixed', 6, g5DecMixed, true),
      T('g5.cube', 6, g5Cube, false, 4.0, 0.8), T('g5.sumratio', 6, g5SumRatio, false, 3.3, 0.8),
      T('g5.decparen', 7, g5DecParen, true), T('g5.pctmix', 7, g5PctMix, true), T('g5.map', 7, g5Map, false, 6.5, 0.8),
      BOSS(T('g5.advDist5', 3, a5Dist)), BOSS(T('g5.advQuick5', 3, a5Quick)), BOSS(T('g5.advSum4', 3, a5Sum4)), BOSS(T('g5.advTri', 3, a5Tri)),
      CAP(BOSS(T('g5.advPct', 7, a5PctPct)), 1), CAP(BOSS(T('g5.advSpeed', 7, a5Speed)), 1), CAP(BOSS(T('g5.advDiff', 7, a5DiffRatio)), 1), CAP(BOSS(T('g5.advUndo5', 7, a5Undo)), 1), CAP(BOSS(T('g5.advMeet', 7, a5Meet)), 1), CAP(BOSS(T('g5.advUpDown', 7, a5UpDown)), 1), CAP(BOSS(T('g5.advMeanSum', 7, a5MeanSum)), 1), CAP(BOSS(T('g5.advCube', 7, a5Cube)), 1)
    ]
  };
  // HK1 topics fade a little once the second semester starts (revision weight), so the new semester's topics take their share of the questions
  var FADE = { 1: 0.6, 2: 0.25, 3: 0.8, 4: 0.6, 5: 0.35 };
  (function () {
    for (var g = 1; g <= 5; g++) { TEMPLATES[g].forEach(function (t) { if (t.k0 < 4 && !t.boss) { t.fade = FADE[g]; } }); }
  })();


  // ------------------------------------------------------------------ target calibration
  // The target curve is calibrated from the REAL score distribution of every grade:
  // sample every template, take low/high percentiles, and interpolate linearly in d.
  var CAL_Q_LO = 0.05, CAL_Q_HI = 0.95, CAL_SAMPLES = 300;
  var CAL = {};

  function quantile(sorted, q) {
    var pos = q * (sorted.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }

  function calibrate() {
    for (var g = 1; g <= 5; g++) {
      var r = mulberry32(1000 + g), scores = [], starters = [], tpls = TEMPLATES[g];
      for (var i = 0; i < tpls.length; i++) {
        var got = 0, tries = 0, own = [];
        while (got < CAL_SAMPLES && tries < CAL_SAMPLES * 6) {
          tries++;
          var c = finalize(g, tpls[i], tpls[i].gen(r));
          if (c) { if (!tpls[i].boss) { scores.push(c.score); } own.push(c.score); if (tpls[i].k0 === 0) { starters.push(c.score); } got++; }
        }
        own.sort(function (x, y) { return x - y; });
        tpls[i].mid = own.length ? quantile(own, 0.5) : 0;                    // the template's own typical score
      }
      scores.sort(function (x, y) { return x - y; });
      starters.sort(function (x, y) { return x - y; });
      // easy end = a low percentile of the templates taught at stage 0; hard end = a high percentile of everything
      CAL[g] = { lo: quantile(starters, CAL_Q_LO), hi: quantile(scores, CAL_Q_HI), n: scores.length };
    }
  }

  // v5 smooth ramp: the target is NOT a straight line in d any more.  TARGET_U[g][k] = how far (0 = easy end lo, 1 = hard end hi) the target sits
  // at stage k (d = k/7); between the knots it is linear.  The knots are fitted (tools/difficulty-fit.js) so that the MEAN score a kid really gets
  // rises in equal steps from stage 0 to stage 7 of every grade; the pool of unlocked templates bends a straight target (flat early, jumps when a new
  // semester's topic arrives), so the target has to bend the other way.  Linear knots (k/7) = the old curve.
  // A knot may exceed 1 (target above the grade's 95% score) where the last stage needs it to keep its step.  G4/G5 are the fitter's output (G4 lightly
  // hand-tuned); G1-G3 were hand-tuned from it (tools/difficulty-fit.js + per-variant measurement), because a stage whose small pool cannot reach an even
  // step (G1 bàn 2-4 with its bàn-4 mob floor, G2 bàn 2-4, G3 bàn 2) forces the next knot up and the fitter alone leaves a jump there.
  var TARGET_U = {
    1: [0, 0.35, 0.45, 0.455, 0.59, 0.8, 0.99, 1.03],
    2: [0, 0.2723, 0.3613, 0.4855, 0.54, 0.8, 0.95, 1.15],
    3: [0, 0.2888, 0.36, 0.38, 0.52, 0.74, 0.88, 1.05],
    4: [0, 0.34, 0.515, 0.525, 0.68, 0.75, 0.88, 1],
    5: [0, 0.1406, 0.3044, 0.4546, 0.6363, 0.7704, 0.8722, 1]
  };
  function uOf(grade, d) {
    var u = TARGET_U[grade], x = clamp(+d || 0, 0, 1) * 7, i = Math.min(6, Math.floor(x));
    return u[i] + (u[i + 1] - u[i]) * (x - i);
  }
  function target(grade, d) {
    var g = clamp(Math.round(grade), 1, 5), c = CAL[g];
    return c.lo + (c.hi - c.lo) * uOf(g, d);
  }

  // ------------------------------------------------------------------ generate / check
  // v5 phase-in: a newly unlocked topic does not jump to full weight (3x) at once; its weight rises over the first ~0.12 of d (about 1 stage), then fades as before
  function freshOf(t, d) { return t.u === 0 ? 0 : Math.min(1, Math.max(0, (d - t.u) / 0.12)) * Math.max(0, 1 - (d - t.u) / 0.3); }   // stage-0 topics are never "new"
  // recency of a topic: 1 while it is this stage or the previous one, fading to 0 two bands later
  function recencyOf(t, d) {
    if (t.k0 === 0) { return 0; }
    var age = d * 7 - t.k0;
    return age <= 1 ? 1 : Math.max(0, 1 - (age - 1) / 1.5);
  }
  function templateWeights(tpls, d, boss) {
    var out = [];
    for (var i = 0; i < tpls.length; i++) {
      var t = tpls[i];
      if (t.u > d + 1e-9 || t.boss || (t.end !== undefined && d >= t.end)) { continue; }
      var fresh = freshOf(t, d);                               // newest unlocked get up to 3x weight
      var w = (1 + 2 * fresh) * t.wt * (t.fade && d >= 4 / 7 - BAND_LEAD ? t.fade : 1);
      if (boss && t.multi) { w *= 2.5; }
      out.push({ t: t, w: w });
    }
    return out;
  }

  function weightedPick(r, list, total) {
    var x = r() * total;
    for (var i = 0; i < list.length; i++) {
      x -= list[i].w;
      if (x < 0) { return list[i].t; }
    }
    return list[list.length - 1].t;
  }

  function histOf(h) {                                     // array / Set of past question texts -> lookup object
    var o = Object.create(null);
    if (h) { (typeof h.forEach === 'function' ? h : []).forEach(function (e) { o[recText(e)] = true; }); }
    return o;
  }
  var KIND_OF = {}, kindN = 0, WORLD = {};          // text -> template kind (so a plain-text recent list is enough for the per-set cap); texts seen per grade
  // G1 addition fact of a question text, as the sorted triple {addend, addend, sum}: "5 − 2", "3 + ? = 5", "2 + 3" are all {2, 3, 5}; "2 + 4" is {2, 4, 6}, "4 − 2" is {2, 2, 4}
  function factOf(t) {
    var m = /^(\d+) \+ (\d+)$/.exec(t), a, b, c;
    if (m) { a = +m[1]; b = +m[2]; c = a + b; }
    else if ((m = /^(\d+) − (\d+)$/.exec(t))) { c = +m[1]; a = +m[2]; b = c - a; }
    else if ((m = /^(\d+) \+ \? = (\d+)$/.exec(t))) { a = +m[1]; c = +m[2]; b = c - a; }
    else if ((m = /^\? \+ (\d+) = (\d+)$/.exec(t))) { a = +m[1]; c = +m[2]; b = c - a; }
    else { return null; }
    return [a, b, c].sort(function (x, y) { return x - y; }).join(',');
  }
  function sameFact(a, b) { var f = factOf(a); return f !== null && f === factOf(b); }   // the same fact is not asked twice in one battle (only a preference: see _stale)
  function recText(e) { return typeof e === 'object' && e ? e.text : e; }
  // v4.4: a WORD problem = the question is a sentence, not a pure equation: at least two real words after units ("cm", "giờ", "thế kỉ"...),
  // one-letter variables ("a", "s = ", "v = "), π and the operator words "của" / "với" / "là" are removed.  "3/4 của 20 = ?", "a + 15 với a = 30", "s = 120 km, t = 2 giờ, v = ?",
  // "2 giờ 15 phút + 50 phút = ? phút" are equations; "Tổng 50, hiệu 10. Số lớn = ?", "Tam giác đáy 6 cm, cao 4 cm, S = ? cm²" are word problems.
  // Plain token test (no \p{L} regex: old WebViews).  Balance.answerTime gives grade 4-5 word problems a longer limit.
  var WORD_UNIT = {};
  'km h s m dm cm mm g kg l ml ha giờ phút giây ngày năm tháng tuần thế kỉ tấn tạ yến lần π của với là'.split(' ').forEach(function (u) { WORD_UNIT[u] = 1; });
  function isWord(text) {
    var tk = String(text || '').replace(/[²³]/g, ' ').split(/[\s,.;:()?=+−×÷\/%0-9-]+/), n = 0, i;
    for (i = 0; i < tk.length; i++) { if (tk[i].length >= 2 && !WORD_UNIT[tk[i].toLowerCase()]) { n++; } }
    return n >= 2;
  }
  function generate(grade, d, opts) {
    opts = opts || {};
    var r = opts.rng || Math.random;
    grade = clamp(Math.round(+grade || 1), 1, 5);
    d = clamp(+d || 0, 0, 1);
    var boss = !!opts.boss;
    // Which topics may appear is decided by the UNshifted d (school-year order: a boss at stage k never uses content
    // taught later in the year); the boss shift only raises the target difficulty inside that content.
    var dUnlock = d;
    if (boss) { d = Math.min(1, d + BOSS_SHIFT); }
    var recent = opts.recent || [], recTexts = recent.map(recText), recKinds = recent.slice(-7).map(function (e) { return typeof e === 'object' && e && e.kind ? e.kind : KIND_OF[recText(e)]; }), kcount = {}, world = WORLD[grade] = WORLD[grade] || [];
    recKinds.forEach(function (k) { if (k) { kcount[k] = (kcount[k] || 0) + 1; } });
    var list = templateWeights(TEMPLATES[grade], dUnlock, boss), total = 0, i;
    for (i = 0; i < list.length; i++) { total += list[i].w; }
    var adv = [];                                            // boss-only "toán nâng cao" templates unlocked at this stage
    if (boss) { TEMPLATES[grade].forEach(function (t) { if (t.boss && t.u <= dUnlock + 1e-9 && (t.end === undefined || dUnlock < t.end)) { adv.push(t); } }); }
    var advOnly = boss && grade === 5 && dUnlock >= 1 - BAND_LEAD;       // G5 HK2 final boss: only HK2 nâng cao templates, never a mob template
    if (advOnly) { adv = adv.filter(function (t) { return t.k0 >= 4; }); }
    var floor = boss ? bossFloor(grade, dUnlock) : 0, medf = boss ? bossFloor(grade, dUnlock, true) : 0, mfloor = boss ? 0 : mobFloor(grade, dUnlock);

    var cands = [], seen = {}, tries = 0, seenCands = [], hist = histOf(opts.seen);   // opts.seen = texts asked in earlier sessions: avoided whenever any other candidate exists
    CTX.triv = grade === 1 && dUnlock >= 0.07; CTX.hk2 = dUnlock > 0.5;               // G1: no operand 0 or 1 from bàn2 on
    try {
      while (cands.length < CANDIDATES && tries < CANDIDATES * 12) {
        tries++;
        var isAdv = adv.length > 0 && (advOnly || chance(r, 0.6));
        var tpl = isAdv ? pick(r, adv) : weightedPick(r, list, total);
        var c = finalize(grade, tpl, tpl.gen(r));
        if (!c || seen[c.text]) { continue; }
        seen[c.text] = true;
        c._pull = recencyOf(tpl, dUnlock) * PULL; c._mid = tpl.mid; c._adv = isAdv; c._stale = recTexts.indexOf(c.text) >= 0; c._fact = (c.kind === 'g1.basic' || c.kind === 'g1.add6') && recTexts.slice(-7).some(function (t) { return sameFact(t, c.text); }); c._old = world.indexOf(c.text) >= 0; c._capped = (kcount[c.kind] || 0) >= (tpl.cap || 2);
        (hist[c.text] ? seenCands : cands).push(c);
      }
    } finally { CTX.triv = false; CTX.hk2 = false; }
    if (!cands.length) { cands = seenCands; }
    if (!cands.length) { return { text: '1 + 1', answer: 2, answerText: '2', score: 1, kind: 'fallback' }; }
    var usable = cands;
    if (floor) {                                             // a boss question is never easier than the typical bàn4 mob question
      usable = cands.filter(function (x) { return x.score >= floor; });
      if (!usable.length) { usable = cands.slice().sort(function (x, y) { return y.score - x.score; }).slice(0, Math.max(1, Math.ceil(cands.length / 3))); }
    }
    if (mfloor) { var hard = usable.filter(function (x) { return x.score >= mfloor; }); if (hard.length >= 5) { usable = hard; } }   // bàn4 mobs are not easier than the easier bàn3 mobs
    var freshU = usable.filter(function (x) { return !x._stale; });           // a duplicate inside the battle is worse than a repeated kind
    if (freshU.length) { usable = freshU; }
    var uncapped = usable.filter(function (x) { return !x._capped; });       // per-set cap: one kind at most twice in 8 consecutive questions
    if (!uncapped.length) { uncapped = cands.filter(function (x) { return !x._capped && !x._stale && (!floor || x.score >= medf); }); }   // rather a little easier boss than a third copy of a template
    if (uncapped.length) { usable = uncapped; }
    var factU = usable.filter(function (x) { return !x._fact; });             // same G1 fact (5 − 2 / 3 + ? = 5) twice in a battle: only a preference, never blocks
    if (factU.length) { usable = factU; }
    var pool = usable.filter(function (x) { return !x._stale && !x._old; });      // not in this battle and not seen earlier in this world
    if (pool.length < 6) { pool = usable.filter(function (x) { return !x._stale; }); }
    if (!pool.length) { pool = usable; }
    if (boss && adv.length) {                                // >= 70% of the boss questions come from the advanced templates
      var ap = pool.filter(function (x) { return x._adv; }), rp = pool.filter(function (x) { return !x._adv; });
      if (ap.length && (!rp.length || r() < 0.95)) { pool = ap; } else if (rp.length) { pool = rp; }
    }

    // Pick the candidate nearest to the target: weight = Gaussian of the distance (sigma = SEL_SIGMA * score range),
    // so the nearest ones almost always win but there is real variety.  Recently taught templates are judged partly against their own typical score (PULL), so the current topic of the school year shows up.
    var cal = CAL[grade], range = cal.hi - cal.lo, tg = target(grade, d), sigma = SEL_SIGMA * range * (1 + 1.0 * Math.pow(1 - d, 8));   // wider at the easy end, where the pool of problems is small
    var wts = [], wsum = 0;
    for (i = 0; i < pool.length; i++) {
      var tgi = pool[i]._mid > tg ? tg + pool[i]._pull * (pool[i]._mid - tg) : tg;   // recent topics are judged nearer to their own level
      var dist = (pool[i].score - tgi) / sigma;
      var wt = Math.exp(-0.5 * dist * dist) + 1e-9;
      wts.push(wt); wsum += wt;
    }
    var x = r() * wsum, ch = pool[pool.length - 1];
    for (i = 0; i < pool.length; i++) { x -= wts[i]; if (x < 0) { ch = pool[i]; break; } }
    if (KIND_OF[ch.text] !== undefined) { delete KIND_OF[ch.text]; kindN--; }   // re-insert = newest
    KIND_OF[ch.text] = ch.kind;
    if (++kindN > 4000) { var ko = Object.keys(KIND_OF), ki; for (ki = 0; ki < 2000; ki++) { delete KIND_OF[ko[ki]]; } kindN = Math.max(0, ko.length - 2000); }   // drop the OLDEST half (a full wipe lost the kinds of the very last questions, which the per-set cap reads)
    world.push(ch.text); if (world.length > 80) { world.shift(); }
    return { text: ch.text, answer: ch.answer, answerText: ch.answerText, score: ch.score, kind: ch.kind, unit: ch.unit, word: isWord(ch.text) };
  }

  // Boss floor: the 90th percentile of the score of normal (mob) questions at bàn4 of each semester (d = 3/7 and d = 1).  Every boss question
  // at that stage scores at least this much.  The boss-only templates get a calibration bonus so that they reach it.
  var FLOOR = {}, MEDF = {};
  function bossFloor(grade, dUnlock, med) {
    var f = (med ? MEDF : FLOOR)[grade];
    if (!f) { return 0; }
    return dUnlock >= 1 - BAND_LEAD ? f[1] : (dUnlock >= 3 / 7 - BAND_LEAD ? f[0] : 0);
  }
  var MOBFLOOR = {};
  function mobFloor(grade, dUnlock) {
    var f = MOBFLOOR[grade];
    if (!f) { return 0; }
    return dUnlock >= 1 - BAND_LEAD ? f[1] : (Math.abs(dUnlock - 3 / 7) <= 0.05 ? f[0] : 0);
  }
  function calibrateMobFloor() {
    for (var g = 1; g <= 5; g++) {
      MOBFLOOR[g] = [0, 0];
      for (var sem = 0; sem < 2; sem++) {
        var rng = mulberry32(6000 + 10 * g + sem), sc = [], i;
        for (i = 0; i < 300; i++) { sc.push(generate(g, (sem ? 6 : 2) / 7, { rng: rng }).score); }
        sc.sort(function (x, y) { return x - y; });
        MOBFLOOR[g][sem] = quantile(sc, 0.2);
      }
    }
  }
  function calibrateBoss() {
    for (var g = 1; g <= 5; g++) {
      FLOOR[g] = [0, 0]; MEDF[g] = [0, 0];
      for (var sem = 0; sem < 2; sem++) {
        var rng = mulberry32(5000 + 10 * g + sem), sc = [], i, p, rec = [];
        // v5: with a battle's recent list, as the game draws mobs (without it the per-kind cap is off and one hard template, e.g. G1 bàn 8 "số còn thiếu", fills the top quantiles)
        for (i = 0; i < 300; i++) { p = generate(g, sem ? 1 : 3 / 7, { rng: rng, recent: rec }); sc.push(p.score); rec.push({ text: p.text, kind: p.kind }); if (rec.length > 12) { rec.shift(); } }
        sc.sort(function (x, y) { return x - y; });
        FLOOR[g][sem] = quantile(sc, BOSS_FLOOR_Q); MEDF[g][sem] = quantile(sc, BOSS_MED_Q);
      }
      TEMPLATES[g].forEach(function (t) {
        if (!t.boss) { return; }
        // v5: both ways (was raise-only): a puzzle whose plain score model rates it far above the floor (e.g. G1 "số ở giữa" ~1.6 points above) is placed at the boss level too
        var need = FLOOR[g][t.k0 >= 4 ? 1 : 0] + 0.25 - t.mid;
        t.bonus += need; t.mid += need;
      });
    }
  }

  function check(problem, input) {
    if (!problem || input === null || input === undefined) { return false; }
    var s = String(input).replace(/\s+/g, '').replace(/%$/, '');   // "75%" and "45 000" are accepted too
    if (/^\d{1,3}(\.\d{3})+$/.test(s) && problem.answer >= 1000 && problem.answer === Math.floor(problem.answer)) { s = s.replace(/\./g, ''); }   // "45.000"
    s = s.replace(',', '.');
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) { return false; }
    var v = parseFloat(s);
    return isFinite(v) && Math.abs(v - problem.answer) < 1e-9;
  }

  /* Start-up cost: the three calibrations above run ~2800 seeded generate() calls = ~1.4 s on a desktop, i.e. 10-20 s of blank screen on a phone.
     Their result is deterministic, so it is baked in (CAL_BAKED) and used when its signature (hash of the sources that decide the scores:
     every template generator, finalize, scoreOf, the calibration code) still matches; otherwise it is computed as before.  To refresh CAL_BAKED after editing the question templates: open tests.html?nocal=1 (it prints a new
     CAL_BAKED line in the "calibration" test) and paste it here. */
  function calSig() {
    var src = [finalize, scoreOf, calibrate, calibrateMobFloor, calibrateBoss, quantile, mulberry32, ri, pick, chance, clamp, ev, validTree, num, grp, needParens, show, digitCount, decPlaces, carries, borrows, factorHard,
      digs, analyze, holeValue, sigDigits, mulOk, mentalOk, extraOk, ruleOk, boundOk, simpleV, rej, chain, split, dec].map(String).join('|'), g, i, t;
    src += JSON.stringify([SC, MAXV, MAX_LEN, CANDIDATES, SEL_SIGMA, PULL, BOSS_SHIFT, BOSS_FLOOR_Q, BOSS_MED_Q, TARGET_U, GRADE_BASE, OP_W, TABLE_HARD, CAL_Q_LO, CAL_Q_HI, CAL_SAMPLES, SYM, PREC]);
    for (g = 1; g <= 5; g++) { for (i = 0; i < TEMPLATES[g].length; i++) { t = TEMPLATES[g][i]; src += '|' + t.id + t.k0 + t.u + t.multi + t.bonus + t.wt + (t.boss ? 'B' : '') + (t.end || '') + (t.fade || '') + String(t.gen); } }
    var h = 5381;
    for (i = 0; i < src.length; i++) { h = ((h << 5) + h + src.charCodeAt(i)) | 0; }
    return (h >>> 0).toString(36) + '.' + src.length;
  }
  var CAL_SIG = calSig();   // taken before the calibration changes t.bonus
  Object.keys(TEMPLATES).forEach(function (g) { TEMPLATES[g].forEach(function (t) { t.bonus0 = t.bonus; }); });
  function calSnapshot() {
    var tp = {}, g;
    for (g = 1; g <= 5; g++) { tp[g] = TEMPLATES[g].map(function (t) { return [t.mid, t.bonus]; }); }
    return { sig: CAL_SIG, CAL: CAL, MOBFLOOR: MOBFLOOR, FLOOR: FLOOR, MEDF: MEDF, tp: tp };
  }
  function calRestore(b) {
    var g;
    CAL = b.CAL; MOBFLOOR = b.MOBFLOOR; FLOOR = b.FLOOR; MEDF = b.MEDF;
    for (g = 1; g <= 5; g++) { TEMPLATES[g].forEach(function (t, i) { t.mid = b.tp[g][i][0]; t.bonus = b.tp[g][i][1]; }); }
  }
  /* test hook: run the three calibrations again from a clean state and return the snapshot; the live state is put back afterwards */
  function recalibrate(permanent) {      // permanent = true: keep the new tables (used by tools/difficulty-fit.js after it changed TARGET_U / GRADE_BASE)
    var keep = calSnapshot(), ko = KIND_OF, kn = kindN, wo = WORLD, g;
    KIND_OF = {}; kindN = 0; WORLD = {}; CAL = {}; MOBFLOOR = {}; FLOOR = {}; MEDF = {};
    for (g = 1; g <= 5; g++) { TEMPLATES[g].forEach(function (t) { t.bonus = t.bonus0; }); }
    calibrate(); calibrateMobFloor(); calibrateBoss();
    var out = calSnapshot();
    if (permanent) { return out; }
    calRestore(JSON.parse(JSON.stringify(keep)));
    KIND_OF = ko; kindN = kn; WORLD = wo;
    return out;
  }
  var CAL_BAKED = {
    sig: "k7e4bv.94758",
    CAL: {"1":{"lo":0.6690730039024166,"hi":4.8184821331501135,"n":4200},"2":{"lo":4.2612631214428625,"hi":8.663269264475815,"n":4800},"3":{"lo":7.729999999999999,"hi":13.981216919247382,"n":5700},"4":{"lo":12.460383155112472,"hi":19.087741674551722,"n":6900},"5":{"lo":17.242885142421432,"hi":25.667787501036344,"n":6900}},
    MOBFLOOR: {"1":[1.600588236012831,3.5224424320291785],"2":[5.117786465953247,7.777682247550703],"3":[8.908482133150113,12.130920727294814],"4":[14.623335699053227,17.302427920633594],"5":[19.36829982062652,22.824186913007797]},
    FLOOR: {"1":[3.205145741633471,4.54],"2":[6.523488031051275,8.869132834936721],"3":[10.978818258495393,13.927404029240446],"4":[16.310137221161007,18.96399159370151],"5":[21.872867394895447,25.512775278738296]},
    MEDF: {"1":[2.920588236012831,4.250926996097583],"2":[6.103889236404378,8.51873638652202],"3":[10.430361926036532,13.50337197706474],"4":[15.942949707025452,18.603134482855527],"5":[21.350043076526205,24.932732233052715]},
    tp: {
      1: [[1.3403361253452792,0],[2.740336125345279,-0.8],[1.54,0],[1.652780988292749,0],[2.652780988292749,-1],[3.06,0],[3.252780988292749,-0.6],[2.7108782408575456,0.8],[2.867404029240446,0.8],[4.230878240857546,0.8],[3.360118857377536,0.8],[3.416645095815503,0.8],[3.931634653698542,1.4],[4.9309269960975834,0.8],[3.455145741633471,0.455145741633471],[3.455145741633471,-2.092107675008932],[3.455145741633471,0.455145741633471],[3.455145741633471,-0.2848542583665292],[4.79,1.79],[4.79,-0.9572534166424029],[4.79,1.79]],
      2: [[4.292549017076153,0],[4.693707984390333,0],[4.609258021435613,0],[5.252432467145345,0],[5.336796851509691,0],[6.642103468123246,0],[6.789997365260527,1.9],[7.206813158488142,1.9],[7.089997365260527,1.7],[7.506813158488142,1.7],[6.596132513847168,1.2],[7.710661067198633,1.8],[8.302887935094311,0],[8.225728040861732,2],[8.210175596584651,2.2],[8.410588236012831,0],[6.773488031051275,1.9738267911360268],[6.773488031051275,-1.2104012053531035],[6.773488031051275,-0.2653302274441174],[9.119132834936721,3.919132834936721],[9.119132834936721,3.0152435985323427],[9.119132834936721,3.919132834936721],[9.119132834936721,3.919132834936721]],
      3: [[8.738180412739986,0],[9.10531132047399,0],[8.90679685150969,0],[9.40679685150969,0],[11.561464682678428,0],[9.558180412739985,0.5],[12.200287370105242,0],[10.540390669731387,0.4],[13.032755356545064,0.8],[11.250195454097746,1.3],[10.986796851509691,3.2],[11.929252311881156,1.5],[11.338404199956532,1.6],[11.046158198109062,2.2],[12.193766663676016,0.6],[13.570455385988447,1],[11.99002642331972,1.2],[13.266120301321019,1.4],[13.005344317097364,0.3],[11.228818258495393,-2.34268721255237],[11.228818258495393,-3.6222940027424073],[11.228818258495393,-0.23766379001802385],[14.177404029240446,3.9094864590344525],[14.177404029240446,6.077404029240446],[14.177404029240446,6.077404029240446],[14.177404029240446,6.077404029240446],[14.177404029240446,5.429306750004397]],
      4: [[14.190593819759144,-1.2],[14.590003908630791,-2.5],[14.831956276225988,0],[14.108938052036772,1.6],[16.493662411459695,0],[14.03070984603446,0.8],[16.64845261817423,0],[16.146143288428664,-0.2],[15.838083027229356,0],[15.342829935358164,2],[16.705276854461346,2.5],[16.76985395328052,2.8],[16.581853992195168,6.3],[16.514959002031468,2.5],[16.98282993535816,1],[18.415543086829665,-1],[18.121226487798488,1.2],[17.6072534166424,6],[17.626172226566936,3.5],[17.868475340281357,1],[19.04012161002163,4],[18.037816801930127,0.8],[17.709932038788814,1],[16.560137221161007,-0.7538336319026833],[16.560137221161007,0.027260769482566616],[16.560137221161007,-1.6798144350356168],[16.560137221161007,3.389150196358541],[19.21399159370151,6.953537038138798],[19.21399159370151,3.4661272115401136],[19.21399159370151,1.531489487059556],[19.21399159370151,7.313991593701511],[19.21399159370151,7.313991593701511],[19.21399159370151,8.122033447377662],[19.21399159370151,-0.249973497371073]],
      5: [[18.7172534166424,-1],[18.891166941379957,-5.5],[18.961887620940253,0],[21.62170807668882,0],[20.90849445276296,0],[22.408535693561152,0],[22.310168062672638,0],[20.838855242386174,0],[20.966273420569724,0],[21.63787169274528,0],[21.617253416642402,-0.7],[25.667787501036344,0.5],[22.197636516990784,1],[22.18710825282642,-2.9],[21.720390669731387,2],[22.64809727923605,4.3],[23.52065291346897,0],[23.077855176824805,0],[24.086561636027255,4],[23.850083037907638,3.3],[23.40761996134237,0],[24.100064624031624,0],[24.39287645167844,6.5],[22.122867394895447,1.9837130110547783],[22.122867394895447,4.922867394895448],[22.122867394895447,2.120135161842736],[22.122867394895447,1.361690922869787],[25.762775278738296,3.306920749573912],[25.762775278738296,4.348478077348453],[25.762775278738296,5.576112732848198],[25.762775278738296,3.6016960261744444],[25.762775278738296,3.2699453433801295],[25.762775278738296,8.562775278738297],[25.762775278738296,5.126213734760505],[25.762775278738296,8.562775278738297]]
    }
  };   // CAL_BAKED (generated)
  var calSource = 'computed';
  if (CAL_BAKED && CAL_BAKED.sig === CAL_SIG && !(typeof location !== 'undefined' && /[?&]nocal=1/.test(location.search))) {
    calRestore(CAL_BAKED);
    calSource = 'baked';
  } else {
    calibrate();
    calibrateMobFloor();
    calibrateBoss();
  }

  // ------------------------------------------------------------------ MENTAL-MATH SOLUTION STEPS
  /* MathGen.steps(prob) -> { lines: [2-4 short Vietnamese steps], answer: "63" / "22 cm", hint?: [...] }
     The steps are rebuilt from the question TEXT (+ kind / answer), so no generator, finalize() or calibration source is touched (calSig stays valid).
     lines[last] reaches the result; lines.slice(0, -1) never contains the answer as a standalone number unless the question already shows it
     (steps.hint, when present, replaces that slice).  Numbers are written like the question (thousands grouped in G3/G4 once >= 10 000). */
  var STEPS = (function () {
    var ML = 60;                                           // soft maximum length of a line
    function nt(h) { return num(h); }                      // hundredths -> text (honours GROUP)
    function I(n) { return num(Math.round(n * SC)); }      // plain number -> text
    function isI(h) { return h % SC === 0; }
    function iv(h) { return h / SC; }
    function hp(s) { return Math.round(parseFloat(String(s).replace(/ /g, '').replace(',', '.')) * SC); }   // text -> hundredths
    function tzs(n) { var c = 0; while (n >= 10 && n % 10 === 0) { n = n / 10; c++; } return c; }          // trailing zeros
    function pz(n) { var k = 0; while (n > 1 && n % 10 === 0) { n = n / 10; k++; } return n === 1 ? k : 0; }   // n = 10^k (k >= 1) -> k, else 0
    function lead(n) { var p = Math.pow(10, String(n).length - 1); return Math.floor(n / p) * p; }          // 345 -> 300
    function ex(a, op, b, c) { return nt(a) + ' ' + SYM[op] + ' ' + nt(b) + ' = ' + nt(c); }               // hundredths
    function exI(a, op, b, c) { return I(a) + ' ' + SYM[op] + ' ' + I(b) + ' = ' + I(c); }                  // plain numbers
    function ZN(k) { return ['', 'chục', 'trăm', 'nghìn', 'chục nghìn', 'trăm nghìn', 'triệu'][k] || ('10^' + k); }
    function tail(a, k) { return a.slice(Math.max(0, a.length - k)); }
    function p10(k) { return Math.pow(10, k); }

    function unitPair(a, op, b, c, pr, name) {            // "45 nghìn + 30 nghìn = ? nghìn" then the result (the first line never shows it)
      return [I(a / pr) + ' ' + name + ' ' + SYM[op] + ' ' + I(b / pr) + ' ' + name + ' = ? ' + name, I(a / pr) + ' ' + SYM[op] + ' ' + I(b / pr) + ' = ' + I(c / pr) + ' ' + name + ' nên ' + exI(a, op, b, c)];
    }
    // ---- addition
    function addInt(a, b) {                                // plain integers, a >= b >= 1
      var c = a + b, u, s, r, z, zu, pr, k, y2, yt, yr;
      if (a <= 10 && b <= 10 && c <= 10) { return [b === 1 ? 'Cộng 1 là số liền sau của ' + a : 'Lấy ' + a + ', đếm thêm ' + b + ' số', exI(a, '+', b, c)]; }
      if (a <= 9 && b <= 9) { s = 10 - a; return ['Tách ' + b + ' = ' + s + ' + ' + (b - s) + ' để ' + a + ' lên 10', exI(a, '+', s, 10), exI(10, '+', b - s, c)]; }
      if (b <= 9) {
        u = a % 10;
        if (u === 0) { return ['Số tròn chục cộng số có một chữ số: ghép lại', exI(a, '+', b, c)]; }
        if (u + b >= 10) {
          s = 10 - u; r = b - s;
          return r === 0 ? ['Thêm ' + s + ' để ' + I(a) + ' lên số tròn', exI(a, '+', b, c)] : ['Tách ' + b + ' = ' + s + ' + ' + r + ' (lên số tròn chục)', exI(a, '+', s, a + s), exI(a + s, '+', r, c)];
        }
        return ['Giữ ' + I(a - u) + ', cộng đơn vị: ' + u + ' + ' + b + ' = ' + (u + b), exI(a, '+', b, c)];
      }
      z = tzs(b);
      if (a >= 10000 && a % 1000 === 0 && b % 1000 === 0 && lead(b) !== b) { return unitPair(a, '+', b, c, 1000, 'nghìn'); }
      if (z >= 1 && lead(b) === b) {                       // b is round (one non-zero digit)
        zu = Math.min(z, 3); pr = p10(zu);
        if (a % pr === 0) { return unitPair(a, '+', b, c, pr, ZN(zu)); }
        return ['Cộng ' + I(b / p10(z)) + ' ' + ZN(z) + ': chỉ đổi chữ số hàng ' + ZN(z), exI(a, '+', b, c)];
      }
      if (b % 10 >= 8) { k = 10 - b % 10; y2 = b + k; return ['Coi ' + I(b) + ' = ' + I(y2) + ' − ' + k, exI(a, '+', y2, a + y2), exI(a + y2, '-', k, c)]; }
      yt = lead(b); yr = b - yt;
      return ['Tách ' + I(b) + ' = ' + I(yt) + ' + ' + I(yr), exI(a, '+', yt, a + yt), exI(a + yt, '+', yr, c)];
    }
    function noComma(a, b, op) {                           // decimals: drop the comma, work with whole numbers, put it back
      var c = op === '+' ? a + b : a - b, dp = Math.max(decPlaces(a), decPlaces(b), decPlaces(c)), sc = p10(2 - dp);
      return ['Bỏ dấu phẩy (nhân cả hai số với ' + p10(dp) + '): ' + I(a / sc) + ' ' + SYM[op] + ' ' + I(b / sc) + ' = ' + I(c / sc), 'Đặt lại dấu phẩy (' + dp + ' chữ số): ' + nt(c)];
    }
    function addDec(a, b) {                                // hundredths, a >= b, at least one is not whole
      var c = a + b, ai = a - a % SC, af = a % SC, bi = b - b % SC, bf = b % SC;
      if (bi === 0) { return af === 0 ? ['Ghép phần nguyên ' + nt(a) + ' với phần thập phân ' + nt(b), ex(a, '+', b, c)] : noComma(a, b, '+'); }
      if (bf === 0) { return ['Cộng phần nguyên trước: ' + ex(ai, '+', b, ai + b), nt(ai + b) + ' + ' + nt(af) + ' = ' + nt(c)]; }
      if (af > 0) {
        return ['Cộng phần nguyên: ' + nt(ai) + ' + ' + nt(bi) + ' = ' + nt(ai + bi), 'Cộng phần thập phân: ' + nt(af) + ' + ' + nt(bf) + ' = ' + nt(af + bf), nt(ai + bi) + ' + ' + nt(af + bf) + ' = ' + nt(c)];
      }
      return ['Tách ' + nt(b) + ' = ' + nt(bi) + ' + ' + nt(bf), ex(a, '+', bi, a + bi), ex(a + bi, '+', bf, c)];
    }
    function addL(a, b) { var t; if (a < b) { t = a; a = b; b = t; } return (isI(a) && isI(b)) ? addInt(iv(a), iv(b)) : addDec(a, b); }

    // ---- subtraction
    function subInt(a, b) {                                // plain integers, a > b >= 1
      var c = a - b, u, r, z, zu, pr, k, y2, yt, yr;
      if (a <= 10) { return [b === 1 ? 'Số liền trước của ' + a : 'Từ ' + a + ' đếm lùi ' + b + ' số', exI(a, '-', b, c)]; }
      if (a <= 20 && b <= 10) {
        u = a % 10;
        if (b === 10) { return ['Trừ 10 là bớt đi một chục', exI(a, '-', b, c)]; }
        if (u >= b) { return ['Chỉ trừ ở hàng đơn vị: ' + u + ' − ' + b + ' = ' + (u - b), exI(a, '-', b, c)]; }
        if (u > 0) { r = b - u; return ['Tách ' + b + ' = ' + u + ' + ' + r + ' (lùi về 10)', exI(a, '-', u, 10), exI(10, '-', r, c)]; }
      }
      z = tzs(b);
      if (a >= 10000 && a % 1000 === 0 && b % 1000 === 0 && lead(b) !== b) { return unitPair(a, '-', b, c, 1000, 'nghìn'); }
      if (z >= 1 && lead(b) === b) {                       // b is round
        zu = Math.min(z, 3); pr = p10(zu);
        if (a % pr === 0) { return unitPair(a, '-', b, c, pr, ZN(zu)); }
        return ['Trừ ' + I(b / p10(z)) + ' ' + ZN(z) + ': chỉ đổi chữ số hàng ' + ZN(z), exI(a, '-', b, c)];
      }
      if (b <= 9) {
        u = a % 10;
        if (u >= b) { return ['Giữ ' + I(a - u) + ', trừ đơn vị: ' + u + ' − ' + b + ' = ' + (u - b), exI(a, '-', b, c)]; }
        if (u > 0) { r = b - u; return ['Tách ' + b + ' = ' + u + ' + ' + r + ' (về số tròn chục)', exI(a, '-', u, a - u), exI(a - u, '-', r, c)]; }
        return ['Mượn 1 chục: 10 − ' + b + ' = ' + (10 - b), exI(a - 10, '+', 10 - b, c)];
      }
      if (b % 10 >= 8) {
        k = 10 - b % 10; y2 = b + k;
        if (a >= y2) { return [exI(a, '-', y2, a - y2), 'Bớt nhiều hơn ' + k + ' nên cộng lại ' + k + ': ' + exI(a - y2, '+', k, c)]; }
      }
      yt = lead(b); yr = b - yt;
      return ['Tách ' + I(b) + ' = ' + I(yt) + ' + ' + I(yr), exI(a, '-', yt, a - yt), exI(a - yt, '-', yr, c)];
    }
    function subDec(a, b) {                                // hundredths, a > b, at least one is not whole
      var c = a - b, ai = a - a % SC, af = a % SC, bi = b - b % SC, bf = b % SC;
      if (bi === 0) { return noComma(a, b, '-'); }
      if (bf === 0) { return ['Trừ phần nguyên trước: ' + ex(ai, '-', b, ai - b), nt(ai - b) + ' + ' + nt(af) + ' = ' + nt(c)]; }
      if (af === bf) { return ['Hai số cùng phần thập phân ' + nt(af) + ': chỉ trừ phần nguyên', ex(ai, '-', bi, c)]; }
      if (af >= bf && af > 0) {
        return ['Trừ phần nguyên: ' + nt(ai) + ' − ' + nt(bi) + ' = ' + nt(ai - bi), 'Trừ phần thập phân: ' + nt(af) + ' − ' + nt(bf) + ' = ' + nt(af - bf), nt(ai - bi) + ' + ' + nt(af - bf) + ' = ' + nt(c)];
      }
      return ['Tách ' + nt(b) + ' = ' + nt(bi) + ' + ' + nt(bf), ex(a, '-', bi, a - bi), ex(a - bi, '-', bf, c)];
    }
    function subL(a, b) { return (isI(a) && isI(b)) ? subInt(iv(a), iv(b)) : subDec(a, b); }

    // ---- multiplication
    var MPRI = [10, 5, 9, 2, 4, 8, 6, 3, 7];               // which factor of a table fact is used for the trick (first in this list wins)
    function mulTable(m, f) {                              // m x f, both <= 10
      var c = m * f;
      switch (f) {
        case 1: return ['Nhân với 1 thì giữ nguyên số đó', exI(m, '*', f, c)];
        case 2: return ['Nhân 2 là gấp đôi', I(m) + ' + ' + I(m) + ' = ' + I(c)];
        case 3: return ['Nhân 3 = gấp đôi rồi cộng thêm 1 lần', exI(m, '*', 2, 2 * m), I(2 * m) + ' + ' + I(m) + ' = ' + I(c)];
        case 4: return [I(m) + ' × 4 = ' + I(m) + ' × 2 × 2', exI(m, '*', 2, 2 * m), exI(2 * m, '*', 2, c)];
        case 5: return m % 2 === 0 ? ['Nhân 5: lấy một nửa của ' + m + ' rồi nhân 10', I(m) + ' : 2 = ' + I(m / 2), exI(m / 2, '*', 10, c)] : ['Nhân 5: nhân 10 rồi chia 2', exI(m, '*', 10, 10 * m), I(10 * m) + ' : 2 = ' + I(c)];
        case 6: return [I(m) + ' × 6 = ' + I(m) + ' × 3 × 2', exI(m, '*', 3, 3 * m), exI(3 * m, '*', 2, c)];
        case 7: return [I(m) + ' × 7 = ' + I(m) + ' × 5 + ' + I(m) + ' × 2', exI(m, '*', 5, 5 * m) + ' và ' + exI(m, '*', 2, 2 * m), I(5 * m) + ' + ' + I(2 * m) + ' = ' + I(c)];
        case 8: return [I(m) + ' × 8 = ' + I(m) + ' × 4 × 2', exI(m, '*', 4, 4 * m), exI(4 * m, '*', 2, c)];
        case 9: return [I(m) + ' × 9 = ' + I(m) + ' × 10 − ' + I(m), exI(m, '*', 10, 10 * m), I(10 * m) + ' − ' + I(m) + ' = ' + I(c)];
        default: return ['Nhân 10: thêm một chữ số 0 vào bên phải', exI(m, '*', 10, c)];
      }
    }
    function mulInner(x, y) { var t; if (x < y) { t = x; x = y; y = t; } return ((x <= 10 && y <= 10) || (y <= 3 && x <= 100) || (x === 25 && y === 4) || (x === 125 && y === 8)) ?[exI(x, '*', y, x * y)] : tail(mulInt(x, y), 2); }
    function mulInt(a, b) {                                // plain integers, a >= b >= 1
      var c = a * b, k, f, m, z1, z2, z, xs, ys, i, yt, yr, r, q, h;
      if (b === 1) { return ['Nhân với 1 thì giữ nguyên số đó', exI(a, '*', b, c)]; }
      k = pz(b) || pz(a);
      if (k) { return ['Nhân với ' + I(p10(k)) + ': thêm ' + k + ' chữ số 0 vào số kia', pz(b) ? exI(a, '*', b, c) : exI(b, '*', a, c)]; }
      z1 = tzs(a); z2 = tzs(b); z = z1 + z2;
      if (z >= 1) {
        xs = a / p10(z1); ys = b / p10(z2);
        return ['Bỏ ' + z + ' chữ số 0 ở cuối: ' + I(xs) + ' × ' + I(ys)].concat(mulInner(xs, ys), ['Thêm lại ' + z + ' chữ số 0: ' + I(c)]);
      }
      f = 0;
      if (a === 25 || a === 50 || a === 125) { f = a; m = b; } else if (b === 25 || b === 50 || b === 125) { f = b; m = a; }
      if (f === 25) {
        if (m === 4) { return ['Nhớ: 4 lần 25 là 100', exI(25, '*', 4, 100)]; }
        if (m % 4 === 0) { q = m / 4; return [I(m) + ' = 4 × ' + I(q), '25 × 4 = 100', exI(100, '*', q, c)]; }
        return ['25 = 100 : 4, nên lấy ' + I(m) + ' × 100 : 4', exI(m, '*', 100, 100 * m), I(100 * m) + ' : 4 = ' + I(c)];
      }
      if (f === 50) { return ['50 là một nửa của 100', exI(m, '*', 100, 100 * m), I(100 * m) + ' : 2 = ' + I(c)]; }
      if (f === 125) {
        if (m === 8) { return ['Nhớ: 125 là một phần tám của 1000', '125 × 8 = 1000']; }
        if (m % 8 === 0) { q = m / 8; return [I(m) + ' = 8 × ' + I(q), '125 × 8 = 1000', exI(1000, '*', q, c)]; }
        if (m === 2 || m === 4) { return ['Nhớ: 125 × 8 = 1000', '125 × ' + m + ' = 1000 : ' + (8 / m) + ' = ' + I(c)]; }
        return ['Tách 125 = 100 + 25', exI(m, '*', 100, 100 * m) + ' và ' + exI(m, '*', 25, 25 * m), I(100 * m) + ' + ' + I(25 * m) + ' = ' + I(c)];
      }
      if (a <= 10) {
        for (i = 0; i < MPRI.length; i++) { if (MPRI[i] === a || MPRI[i] === b) { f = MPRI[i]; break; } }
        if (f) { return mulTable(f === a && f !== b ? b : a === b ? a : (f === a ? b : a), f); }
      }
      if (b <= 9) { yt = lead(a); yr = a - yt; return ['Tách ' + I(a) + ' = ' + I(yt) + ' + ' + I(yr), exI(yt, '*', b, yt * b) + ' và ' + exI(yr, '*', b, yr * b), I(yt * b) + ' + ' + I(yr * b) + ' = ' + I(c)]; }
      if (b >= 11 && b <= 19) { r = b - 10; return ['Tách ' + b + ' = 10 + ' + r, I(a) + ' × 10 = ' + I(10 * a) + ' và ' + exI(a, '*', r, a * r), I(10 * a) + ' + ' + I(a * r) + ' = ' + I(c)]; }
      yt = lead(b); yr = b - yt;
      return ['Tách ' + I(b) + ' = ' + I(yt) + ' + ' + I(yr), exI(a, '*', yt, a * yt) + ' và ' + exI(a, '*', yr, a * yr), I(a * yt) + ' + ' + I(a * yr) + ' = ' + I(c)];
    }
    function mulDec(a, b) {                                // hundredths, a >= b, at least one is not whole
      var c = Math.round(a * b / SC), d, m, di, df, da, db, A, B, k, dp;
      if (b === 10 || b === 1) { return ['Nhân với ' + nt(b) + ' = chia ' + (b === 10 ? 10 : 100) + ': dời dấu phẩy sang trái ' + (b === 10 ? 1 : 2) + ' chữ số', ex(a, '*', b, c)]; }
      if (isI(b) && pz(iv(b))) { return ['Nhân với ' + nt(b) + ': dời dấu phẩy sang phải ' + pz(iv(b)) + ' chữ số', ex(a, '*', b, c)]; }
      if (isI(a) && pz(iv(a))) { return ['Nhân với ' + nt(a) + ': dời dấu phẩy sang phải ' + pz(iv(a)) + ' chữ số', ex(b, '*', a, c)]; }
      if (isI(b) || isI(a)) {
        m = isI(b) ? iv(b) : iv(a); d = isI(b) ? a : b; di = d - d % SC; df = d % SC;
        if (di > 0 && df > 0) {
          return ['Tách ' + nt(d) + ' = ' + nt(di) + ' + ' + nt(df), nt(di) + ' × ' + I(m) + ' = ' + nt(di * m) + ' và ' + nt(df) + ' × ' + I(m) + ' = ' + nt(df * m), nt(di * m) + ' + ' + nt(df * m) + ' = ' + nt(c)];
        }
        dp = decPlaces(d); A = d / p10(2 - dp);
        return ['Coi ' + nt(d) + ' = ' + I(A) + ' : ' + I(p10(dp)) + ', tính ' + I(A) + ' × ' + I(m) + ' trước', exI(A, '*', m, A * m), I(A * m) + ' : ' + I(p10(dp)) + ' = ' + nt(c)];
      }
      da = decPlaces(a); db = decPlaces(b); A = a / p10(2 - da); B = b / p10(2 - db); k = da + db;
      return ['Bỏ dấu phẩy: ' + I(A) + ' × ' + I(B) + ' = ' + I(A * B), 'Hai thừa số có ' + k + ' chữ số sau dấu phẩy: ' + nt(c)];
    }
    function mulL(a, b) { var t; if (a < b) { t = a; a = b; b = t; } return (isI(a) && isI(b)) ? mulInt(iv(a), iv(b)) : mulDec(a, b); }

    // ---- division (dividend a, divisor b)
    function divInner(x, y, n) { return (y <= 10 && x / y <= 10) ? [exI(x, '/', y, x / y)] : tail(divInt(x, y), n || 2); }
    function divInt(x, y) {                                // plain integers, exact quotient
      var q = x / y, k = pz(y), xs = x, ys = y, t = 0, e = 0, qh, ql, a1, a2;
      if (k) { return ['Chia cho ' + I(y) + ': bỏ ' + k + ' chữ số 0 ở cuối số bị chia', exI(x, '/', y, q)]; }
      while (xs % 10 === 0 && ys % 10 === 0) { xs = xs / 10; ys = ys / 10; t++; }
      while (xs % 10 === 0 && xs >= 10 && (xs / 10) % ys === 0) { xs = xs / 10; e++; }
      if (t + e >= 1 && !(q <= 10 && x <= 100)) { return ['Bỏ bớt chữ số 0: ' + I(xs) + ' : ' + I(ys)].concat(divInner(xs, ys, e > 0 ? 2 : 3), e > 0 ? ['Thêm lại ' + e + ' chữ số 0: ' + I(q)] : []); }
      if (q <= 10) {
        if (y === 2) { return ['Chia 2 là lấy một nửa của ' + I(x), exI(x, '/', y, q)]; }
        if (y === 5 && x <= 100) { return [I(x) + ' : 5 = ' + I(x) + ' × 2 : 10', exI(x, '*', 2, 2 * x), I(2 * x) + ' : 10 = ' + I(q)]; }
        return ['Nghĩ: ' + I(y) + ' × ? = ' + I(x), I(y) + ' × ' + I(q) + ' = ' + I(x) + ' nên ' + exI(x, '/', y, q)];
      }
      qh = lead(q); ql = q - qh; a1 = y * qh; a2 = x - a1;
      if (ql === 0) { return ['Nghĩ: ' + I(y) + ' × ? = ' + I(x), exI(x, '/', y, q)]; }
      return ['Tách ' + I(x) + ' = ' + I(a1) + ' + ' + I(a2), I(a1) + ' : ' + I(y) + ' = ' + I(qh) + ' và ' + I(a2) + ' : ' + I(y) + ' = ' + I(ql), I(qh) + ' + ' + I(ql) + ' = ' + I(q)];
    }
    function divL(a, b) {
      var c = Math.round(a * SC / b), y, k, g, dd, sc, A, Q, f;
      if (isI(b)) {
        y = iv(b); k = pz(y);
        if (k) { return (isI(a) && isI(c)) ? ['Chia cho ' + I(y) + ': bỏ ' + k + ' chữ số 0 ở cuối số bị chia', ex(a, '/', b, c)] : ['Chia cho ' + I(y) + ': dời dấu phẩy sang trái ' + k + ' chữ số', ex(a, '/', b, c)]; }
        if (isI(a) && isI(c)) { return divInt(iv(a), y); }
        if (isI(a)) { g = gcd(iv(a), y); return g > 1 ? ['Chia cả hai số cho ' + g + ': ' + I(iv(a) / g) + ' : ' + I(y / g), I(iv(a) / g) + ' : ' + I(y / g) + ' = ' + nt(c)] : ['Chia ra số thập phân', ex(a, '/', b, c)]; }
        dd = Math.max(decPlaces(a), decPlaces(c)); sc = p10(2 - dd); A = a / sc; Q = c / sc;
        if (A % y === 0 && isI(A * SC)) { sc = divInner(A, y, 3); sc[sc.length - 1] += ' → ' + nt(c); return ['Bỏ dấu phẩy: ' + I(A) + ' : ' + I(y)].concat(sc); }
      } else {
        f = p10(decPlaces(b)); A = Math.round(a * f / SC); Q = Math.round(b * f / SC);
        if (A % Q === 0) { return ['Nhân cả hai với ' + f + ': ' + nt(a) + ' : ' + nt(b) + ' = ' + I(A) + ' : ' + I(Q)].concat(divInner(A, Q, 3)); }
      }
      return ['Tính nhẩm phép chia', ex(a, '/', b, c)];
    }
    function opL(op, a, b) { return op === '+' ? addL(a, b) : (op === '-' ? subL(a, b) : (op === '*' ? mulL(a, b) : divL(a, b))); }

    // ---- expressions: "36 + 27", "(23 + 7) × 3", "? × 4 + 5 = 37", "3 + ? = 10 − 2" ...
    function tok(s) {
      var out = [], m, re = /^\s*(\d+(?: \d{3})*(?:,\d+)?|\?|[+−×:()])/;
      while (s.length) { m = re.exec(s); if (!m) { return /^\s*$/.test(s) ? out : null; } out.push(m[1]); s = s.slice(m[0].length); }
      return out;
    }
    function parseX(s) {
      var ts = tok(s), i = 0, n;
      if (!ts || !ts.length) { return null; }
      function bad() { throw new Error('parse'); }
      function atom() {
        var t = ts[i++], r;
        if (t === undefined) { bad(); }
        if (t === '(') { r = sum(); if (ts[i++] !== ')') { bad(); } if (r.t === 'o') { r.p = true; } return r; }
        if (t === '?') { return { t: 'q', v: 0 }; }
        if (/^\d/.test(t)) { return { t: 'n', v: hp(t) }; }
        return bad();
      }
      function prod() { var l = atom(), o; while (ts[i] === '×' || ts[i] === ':') { o = ts[i++] === ':' ? '/' : '*'; l = B(o, l, atom()); } return l; }
      function sum() { var l = prod(), o; while (ts[i] === '+' || ts[i] === '−') { o = ts[i++] === '+' ? '+' : '-'; l = B(o, l, prod()); } return l; }
      try { n = sum(); return i === ts.length ? n : null; } catch (e) { return null; }
    }
    function hasQ(n) { return n.t === 'q' || (n.t === 'o' && (hasQ(n.l) || hasQ(n.r))); }
    function setQ(n, v) { if (n.t === 'q') { n.v = v; } else if (n.t === 'o') { setQ(n.l, v); setQ(n.r, v); } }
    function postOps(n, parent, out) { if (n.t !== 'o') { return; } postOps(n.l, n, out); postOps(n.r, n, out); out.push({ n: n, parent: parent }); }
    function flat(n, op, out) {                            // leaves of a pure chain of one operator
      if (n.t === 'n') { out.push(n.v); return true; }
      if (n.t === 'o' && n.o === op && !n.p) { return flat(n.l, op, out) && flat(n.r, op, out); }
      return false;
    }
    function mulTail(a, b) { return (a <= 10 * SC && b <= 10 * SC && isI(a) && isI(b)) ? [ex(a, '*', b, Math.round(a * b / SC))] : tail(mulL(a, b), 2); }
    function fit(lines) {
      var i;
      while (lines.length > 4) { i = 0; while (i < lines.length - 1 && lines[i].indexOf('=') >= 0) { i++; } lines.splice(i < lines.length - 1 ? i : 0, 1); }
      return lines;
    }
    function genLines(root) {                              // evaluation order: ( ) first, then x :, then left to right
      var ops = [], lines = [], i, n, par, pre, last, tl;
      postOps(root, null, ops);
      if (!ops.length) { return []; }
      for (i = 0; i < ops.length - 1; i++) {
        n = ops[i].n; par = ops[i].parent; pre = '';
        if (i === 0) { pre = n.p ? 'Trong ngoặc trước: ' : ((par && PREC[par.o] < PREC[n.o]) ? (n.o === '*' ? 'Nhân trước: ' : 'Chia trước: ') : ''); }
        lines.push(pre + ex(n.l.v, n.o, n.r.v, n.v));
      }
      last = ops[ops.length - 1].n; tl = opL(last.o, last.l.v, last.r.v);
      return lines.concat(tl);
    }
    function commonFactor(L, R) {
      var c = [[L.l.v, L.r.v, R.l.v, R.r.v], [L.l.v, L.r.v, R.r.v, R.l.v], [L.r.v, L.l.v, R.l.v, R.r.v], [L.r.v, L.l.v, R.r.v, R.l.v]], i;
      for (i = 0; i < 4; i++) { if (c[i][0] === c[i][2]) { return [c[i][0], c[i][1], c[i][3]]; } }
      return null;
    }
    function leafMul(n) { return n.t === 'o' && n.o === '*' && n.l.t === 'n' && n.r.t === 'n'; }
    function exprLines(root) {
      var o = root.o, L = root.l, R = root.r, c = root.v, cf, s, x, other, y2, ps = [], fs = [], i, j, k, pr, rest, allR, a, b;
      if (root.t !== 'o') { return []; }
      if ((o === '+' || o === '-') && leafMul(L) && leafMul(R)) {                 // a x u + a x w = a x (u + w)
        cf = commonFactor(L, R);
        if (cf) {
          s = o === '+' ? cf[1] + cf[2] : cf[1] - cf[2];
          return fit(['Cùng nhân với ' + nt(cf[0]) + ': ' + nt(cf[0]) + ' × (' + nt(cf[1]) + ' ' + SYM[o] + ' ' + nt(cf[2]) + ')', ex(cf[1], o, cf[2], s)].concat(mulTail(cf[0], s)));
        }
      }
      if (o === '+' || o === '-') {                                               // a x b + a, a x b - a = a x (b +/- 1)
        x = null;
        if (leafMul(L) && R.t === 'n' && (L.l.v === R.v || L.r.v === R.v)) { x = R.v; other = L.l.v === R.v ? L.r.v : L.l.v; }
        else if (o === '+' && leafMul(R) && L.t === 'n' && (R.l.v === L.v || R.r.v === L.v)) { x = L.v; other = R.l.v === L.v ? R.r.v : R.l.v; }
        if (x !== null && other > SC) {
          y2 = o === '+' ? other + SC : other - SC;
          return fit([nt(x) + ' có ở cả hai số: ' + nt(x) + ' × (' + nt(other) + ' ' + SYM[o] + ' 1)', ex(other, o, SC, y2)].concat(mulTail(x, y2)));
        }
      }
      if (o === '+' && flat(root, '+', ps) && ps.length >= 3) {                  // pairs that make a round hundred / equal sums
        allR = true;
        for (i = 0; i < ps.length; i++) { if (ps[i] % (100 * SC) !== 0) { allR = false; } }
        if (!allR && ps.length === 3) {
          for (i = 0; i < 3; i++) { for (j = i + 1; j < 3; j++) { if ((ps[i] + ps[j]) % (100 * SC) === 0) {
            rest = ps[3 - i - j]; s = ps[i] + ps[j];
            return ['Ghép hai số cộng được số tròn trăm: ' + nt(ps[i]) + ' + ' + nt(ps[j]) + ' = ' + nt(s), ex(s, '+', rest, c)];
          } } }
        }
        if (!allR && ps.length === 4) {
          for (j = 1; j < 4; j++) {
            k = [1, 2, 3].filter(function (z) { return z !== j; });
            a = ps[0] + ps[j]; b = ps[k[0]] + ps[k[1]];
            if (a % (100 * SC) === 0 && b % (100 * SC) === 0) {
              return ['Ghép các cặp cộng được số tròn trăm', nt(ps[0]) + ' + ' + nt(ps[j]) + ' = ' + nt(a) + ' và ' + nt(ps[k[0]]) + ' + ' + nt(ps[k[1]]) + ' = ' + nt(b), ex(a, '+', b, c)];
            }
          }
          if (ps[0] + ps[3] === ps[1] + ps[2]) {
            s = ps[0] + ps[3];
            return ['Ghép đầu với cuối, hai số giữa với nhau', nt(ps[0]) + ' + ' + nt(ps[3]) + ' = ' + nt(s) + ' và ' + nt(ps[1]) + ' + ' + nt(ps[2]) + ' = ' + nt(s), ex(s, '+', s, c)];
          }
        }
      }
      if (o === '*' && flat(root, '*', fs) && fs.length >= 3) {                   // a pair of factors makes 1, 10, 100, ...
        for (i = 0; i < fs.length; i++) { for (j = i + 1; j < fs.length; j++) {
          pr = Math.round(fs[i] * fs[j] / SC);
          if (pr === SC || pr === 10 * SC || pr % (100 * SC) === 0) {
            k = [];
            for (x = 0; x < fs.length; x++) { if (x !== i && x !== j) { k.push(fs[x]); } }
            if (k.length === 1) { return ['Đổi chỗ, nhân trước: ' + nt(fs[i]) + ' × ' + nt(fs[j]) + ' = ' + nt(pr), ex(pr, '*', k[0], c)]; }
            s = Math.round(k[0] * k[1] / SC);
            return ['Đổi chỗ, nhân trước: ' + nt(fs[i]) + ' × ' + nt(fs[j]) + ' = ' + nt(pr), ex(k[0], '*', k[1], s), ex(pr, '*', s, c)];
          }
        } }
      }
      return fit(genLines(root));
    }
    function plainLines(text, ansH) {                      // "36 + 27", "(23 + 7) × 3 = ?"
      var t = text.replace(/ = \?$/, ''), r = parseX(t);
      if (!r || hasQ(r) || ev(r) === null) { return null; }
      return r.t === 'o' ? exprLines(r) : null;
    }
    function eqLines(text, ansH) {                         // equations with one "?": solve by undoing the operations
      var p = text.split(' = '), a, b, S, O, T, pre = [], st = [], n, cur, k, nv, qL, o, known, nxt, lines, i, lastS;
      if (p.length !== 2) { return null; }
      a = parseX(p[0]); b = parseX(p[1]);
      if (!a || !b || hasQ(a) === hasQ(b)) { return null; }
      S = hasQ(a) ? a : b; O = hasQ(a) ? b : a;
      setQ(S, ansH);
      if (ev(S) === null || ev(O) === null) { return null; }
      T = O.v; n = S; cur = T;
      if (O.t === 'o') { pre = (O.l.t === 'n' && O.r.t === 'n') ? [ex(O.l.v, O.o, O.r.v, O.v)] : genLines(O); }
      while (n.t === 'o') {
        qL = hasQ(n.l); o = n.o; known = qL ? n.r : n.l; nxt = qL ? n.l : n.r; k = known.v;
        if (o === '+') { nv = cur - k; st.push([cur, '-', k, nv, 'Số hạng chưa biết = tổng − số hạng đã biết']); }
        else if (o === '-') {
          if (qL) { nv = cur + k; st.push([cur, '+', k, nv, 'Số bị trừ = hiệu + số trừ']); }
          else { nv = k - cur; st.push([k, '-', cur, nv, 'Số trừ = số bị trừ − hiệu']); }
        }
        else if (o === '*') { nv = Math.round(cur * SC / k); st.push([cur, '/', k, nv, 'Thừa số chưa biết = tích : thừa số đã biết']); }
        else if (qL) { nv = Math.round(cur * k / SC); st.push([cur, '*', k, nv, 'Số bị chia = thương × số chia']); }
        else { nv = Math.round(k * SC / cur); st.push([k, '/', cur, nv, 'Số chia = số bị chia : thương']); }
        cur = nv; n = nxt;
      }
      if (!st.length) { return null; }
      lastS = st[st.length - 1];
      if (st.length === 1) { lines = pre.concat([lastS[4]], opL(lastS[1], lastS[0], lastS[2])); }
      else {
        lines = pre.slice();
        for (i = 0; i < st.length - 1; i++) { lines.push((i === 0 ? 'Làm ngược: ' : '') + ex(st[i][0], st[i][1], st[i][2], st[i][3])); }
        lines = lines.concat(opL(lastS[1], lastS[0], lastS[2]));
      }
      return fit(lines);
    }

    // ---- percent
    function pctVal(p, wH) { return Math.round(wH * p / 100); }
    function pctLines(p, wH) {                             // "p% của w": 2 lines, the last one is the result
      var part = pctVal(p, wH), W = nt(wH), u, k;
      if (p === 25) { return ['25% = 1/4 (một phần tư)', W + ' : 4 = ' + nt(part)]; }
      if (p === 50) { return ['50% = 1/2 (một nửa)', W + ' : 2 = ' + nt(part)]; }
      if (p === 75) { u = Math.round(wH / 4); return ['25% của ' + W + ' = ' + W + ' : 4 = ' + nt(u), '75% = 3 × 25% = 3 × ' + nt(u) + ' = ' + nt(part)]; }
      if (p % 10 === 0) {
        u = Math.round(wH / 10); k = p / 10;
        if (k === 1) { return ['10% = 1/10 (chia cho 10)', W + ' : 10 = ' + nt(part)]; }
        return ['10% của ' + W + ' = ' + W + ' : 10 = ' + nt(u), p + '% = ' + k + ' × 10% = ' + k + ' × ' + nt(u) + ' = ' + nt(part)];
      }
      return [p + '% = ' + p + '/100', W + ' × ' + p + ' : 100 = ' + nt(part)];
    }
    function pctOne(p, wH) {                               // one line "p% của w = ... = x"
      var part = pctVal(p, wH), W = nt(wH), u;
      if (p === 25) { return '25% của ' + W + ' = ' + W + ' : 4 = ' + nt(part); }
      if (p === 50) { return '50% của ' + W + ' = ' + W + ' : 2 = ' + nt(part); }
      if (p === 75) { u = Math.round(wH / 4); return '75% của ' + W + ' = 3 × (' + W + ' : 4) = 3 × ' + nt(u) + ' = ' + nt(part); }
      if (p === 10) { return '10% của ' + W + ' = ' + W + ' : 10 = ' + nt(part); }
      if (p % 10 === 0) { u = Math.round(wH / 10); return p + '% của ' + W + ' = ' + (p / 10) + ' × (' + W + ' : 10) = ' + (p / 10) + ' × ' + nt(u) + ' = ' + nt(part); }
      return p + '% của ' + W + ' = ' + nt(part);
    }
    function pctRatio(a, b, p) {                           // a : b = p%
      var g = gcd(a, b), n = a / g, d = b / g, f = 100 / d, lines = [];
      if (100 % d !== 0) { return [I(a) + ' : ' + I(b) + ' = ' + I(a) + '/' + I(b), 'Đổi ra phần trăm: ' + I(p) + '%']; }
      lines.push(g > 1 ? I(a) + ' : ' + I(b) + ' = ' + n + '/' + d + ' (rút gọn)' : I(a) + ' : ' + I(b) + ' = ' + a + '/' + b);
      if (f === 1) { lines.push(n + '/' + d + ' = ' + I(p) + '/100 = ' + I(p) + '%'); }
      else { lines.push('Đưa mẫu số về 100: ' + d + ' × ' + f + ' = 100'); lines.push(n + ' × ' + f + ' = ' + I(p) + ' nên ' + n + '/' + d + ' = ' + I(p) + '%'); }
      return lines;
    }

    // ---- number sequences "Dãy 3, 7, ?, 15"
    function isSq(n) { var r = Math.round(Math.sqrt(n)); return r * r === n && n > 0; }
    function seqR(body, ans) {
      var parts = body.split(/[;,] */), t = [], h = -1, i, full, D = [], d, m, c, e, p, q, ok, lines, kd, ex1, pv, nx, dir, rf, r2, s0;
      for (i = 0; i < parts.length; i++) { if (/\?/.test(parts[i])) { h = i; t.push(null); } else { t.push(+parts[i].replace(/ /g, '')); } }
      if (h < 0 || t.length < 4) { return null; }
      full = t.slice(); full[h] = ans;
      for (i = 0; i + 1 < full.length; i++) { D.push(full[i + 1] - full[i]); }
      pv = h > 0 ? full[h - 1] : null; nx = h < full.length - 1 ? full[h + 1] : null;
      function known(i) { return i !== h - 1 && i !== h; }            // is the difference D[i] free of the hole?
      function firstKnown() { for (var z = 0; z < D.length; z++) { if (known(z)) { return z; } } return -1; }
      d = D[0]; ok = true;
      for (i = 1; i < D.length; i++) { if (D[i] !== d) { ok = false; } }
      if (ok && d !== 0 && pv !== null) {
        i = firstKnown();
        return [(d > 0 ? 'Dãy tăng đều: ' : 'Dãy giảm đều: ') + (d > 0 ? exI(full[i + 1], '-', full[i], d) : exI(full[i], '-', full[i + 1], -d)), exI(pv, d > 0 ? '+' : '-', Math.abs(d), ans)];
      }
      for (dir = 0; dir < 2; dir++) {                                   // x m  /  : m
        m = dir === 0 ? full[1] / full[0] : full[0] / full[1]; ok = m >= 2 && m === Math.floor(m);
        for (i = 0; ok && i + 1 < full.length; i++) { ok = dir === 0 ? full[i + 1] === full[i] * m : full[i] === full[i + 1] * m; }
        if (ok && pv !== null) {
          i = firstKnown();
          return [dir === 0 ? 'Mỗi số gấp ' + (m === 2 ? 'đôi' : m + ' lần') + ' số liền trước: ' + exI(full[i], '*', m, full[i + 1]) : 'Mỗi số là số liền trước chia ' + m + ': ' + exI(full[i], '/', m, full[i + 1]), exI(pv, dir === 0 ? '*' : '/', m, ans)];
        }
      }
      ok = true;
      for (i = 0; i < full.length; i++) { if (!isSq(full[i]) || (i && Math.round(Math.sqrt(full[i])) !== Math.round(Math.sqrt(full[i - 1])) + 1)) { ok = false; } }
      if (ok) {
        p = Math.round(Math.sqrt(ans));
        q = h > 0 ? h - 1 : h + 1; s0 = Math.round(Math.sqrt(full[q]));
        return ['Bình phương: ' + I(full[q]) + ' = ' + s0 + ' × ' + s0 + '; tiếp theo ' + (h > 0 ? s0 + 1 : s0 - 1) + ' × chính nó', exI(p, '*', p, ans)];
      }
      ok = full.length >= 5;
      for (i = 2; ok && i < full.length; i++) { if (full[i] !== full[i - 1] + full[i - 2]) { ok = false; } }
      if (ok && h >= 2) { return ['Mỗi số bằng tổng hai số liền trước nó', exI(full[h - 2], '+', full[h - 1], ans)]; }
      for (dir = 0; dir < 2; dir++) {                                   // x m +/- c (read left to right or right to left)
        rf = dir === 0 ? full : full.slice().reverse(); r2 = rf[1] - rf[0];
        if (r2 !== 0 && (rf[2] - rf[1]) % r2 === 0) {
          m = (rf[2] - rf[1]) / r2; c = rf[1] - rf[0] * m; ok = m >= 2;
          for (i = 0; ok && i + 1 < rf.length; i++) { if (rf[i + 1] !== rf[i] * m + c) { ok = false; } }
          if (ok) {
            i = (dir === 0 ? firstKnown() : full.length - 2 - firstKnown());
            ex1 = I(rf[i]) + ' × ' + m + (c > 0 ? ' + ' : ' − ') + Math.abs(c) + ' = ' + I(rf[i + 1]);
            lines = [(dir === 0 ? 'Nhân ' + m + (c > 0 ? ' rồi cộng ' : ' rồi trừ ') + Math.abs(c) + ': ' : 'Đọc từ phải sang trái, nhân ' + m + (c > 0 ? ' rồi cộng ' : ' rồi trừ ') + Math.abs(c) + ': ') + ex1];
            if (dir === 0 && pv !== null) { lines.push(I(pv) + ' × ' + m + (c > 0 ? ' + ' : ' − ') + Math.abs(c) + ' = ' + I(ans)); return lines; }
            if (dir === 1 && nx !== null) { lines.push(I(nx) + ' × ' + m + (c > 0 ? ' + ' : ' − ') + Math.abs(c) + ' = ' + I(ans)); return lines; }
            if (dir === 1 && pv !== null) { lines.push('(' + I(pv) + (c > 0 ? ' − ' : ' + ') + Math.abs(c) + ') : ' + m + ' = ' + I(ans)); return lines; }
          }
        }
      }
      p = D[0]; q = D[1]; ok = D.length >= 4;                           // + p - q alternately
      for (i = 0; ok && i < D.length; i++) { if (D[i] !== (i % 2 ? q : p)) { ok = false; } }
      if (ok && p > 0 && q < 0 && pv !== null) {
        return ['Cộng ' + p + ' rồi trừ ' + (-q) + ' lần lượt, cứ thế tiếp', D[h - 1] > 0 ? exI(pv, '+', D[h - 1], ans) : exI(pv, '-', -D[h - 1], ans)];
      }
      e = D[1] - D[0]; ok = e !== 0;                                    // differences grow by e
      for (i = 2; ok && i < D.length; i++) { if (D[i] - D[i - 1] !== e) { ok = false; } }
      if (ok && pv !== null) {
        kd = [];
        for (i = 0; i < D.length; i++) { kd.push(known(i) ? I(Math.abs(D[i])) : '?'); }
        return ['Hiệu liền nhau: ' + kd.join(', ') + (e > 0 ? ' (tăng dần ' + e + ')' : ' (giảm dần ' + (-e) + ')'), 'Hiệu ở chỗ ? là ' + I(Math.abs(D[h - 1])) + ': ' + (D[h - 1] >= 0 ? exI(pv, '+', D[h - 1], ans) : exI(pv, '-', -D[h - 1], ans))];
      }
      return null;
    }

    // ---- quantities with units: "1 dm 5 cm + 7 cm = ? cm"
    var UF = { 'cm': [1, 'L'], 'dm': [10, 'L'], 'm': [100, 'L'], 'km': [100000, 'L'], 'g': [1, 'M'], 'kg': [1000, 'M'], 'yến': [10000, 'M'], 'tạ': [100000, 'M'], 'tấn': [1000000, 'M'],
      'giây': [1, 'T'], 'phút': [60, 'T'], 'giờ': [3600, 'T'], 'ngày': [86400, 'T'], 'tháng': [1, 'Y'], 'năm': [12, 'Y'], 'thế kỉ': [1200, 'Y'],
      'cm²': [1, 'A'], 'dm²': [100, 'A'], 'm²': [10000, 'A'], 'ha': [100000000, 'A'], 'km²': [10000000000, 'A'], 'ml': [1, 'V'], 'l': [1000, 'V'], 'cm³': [1, 'C'], 'dm³': [1000, 'C'], 'm³': [1000000, 'C'] };
    function uPart(side) {
      var re = /(\d+(?:,\d+)?) ([^\s\d][^\d]*?)(?= \d|$)/g, out = [], m;
      while ((m = re.exec(side))) { out.push({ v: hp(m[1]), u: m[2] }); }
      return out;
    }
    function unitsR(sa, op, sb, au) {
      var o, L = uPart(sa), R = uPart(sb), all = L.concat(R), fam = null, cuF = Infinity, cu = '', i, f, va = 0, vb = 0, res, conv = [], ca, cb, strat, back = [], ansH, unitLine, lines, fa = UF[au];
      if (!fa || !L.length || !R.length) { return null; }
      all.push({ v: 0, u: au });
      for (i = 0; i < all.length; i++) {
        f = UF[all[i].u]; if (!f || (fam && fam !== f[1])) { return null; }
        fam = f[1]; if (f[0] < cuF) { cuF = f[0]; cu = all[i].u; }
      }
      for (i = 0; i < L.length; i++) { va += Math.round(L[i].v * UF[L[i].u][0] / cuF); }
      for (i = 0; i < R.length; i++) { vb += Math.round(R[i].v * UF[R[i].u][0] / cuF); }
      o = op === '+' ? '+' : '-';
      res = o === '+' ? va + vb : va - vb;
      if (res <= 0 || (o === '-' && va <= vb)) { return null; }
      ca = (L.length > 1 || L[0].u !== cu) ? 'Đổi ' + sa + ' = ' + nt(va) + ' ' + cu : '';
      cb = (R.length > 1 || R[0].u !== cu) ? 'Đổi ' + sb + ' = ' + nt(vb) + ' ' + cu : '';
      if (ca && cb) { conv = (ca + '; ' + cb.replace(/^Đổi /, '')).length <= ML ? [ca + '; ' + cb.replace(/^Đổi /, '')] : [ca, cb]; } else if (ca || cb) { conv = [ca || cb]; }
      if (au !== cu) { ansH = Math.round(res * cuF / fa[0]); back = [nt(res) + ' ' + cu + ' : ' + (fa[0] / cuF) + ' = ' + nt(ansH) + ' ' + au]; }
      unitLine = nt(va) + ' ' + cu + ' ' + SYM[o] + ' ' + nt(vb) + ' ' + cu + ' = ' + nt(res) + ' ' + cu;
      strat = opL(o, va, vb);
      lines = conv.concat(conv.length + strat.length + back.length <= 4 && !(o === '+' && va < 100 * SC && vb < 100 * SC && res < 100 * SC) ? strat : [unitLine], back);
      return lines;
    }

    // ---- word-style questions (own text): one handler per text pattern; a handler returns an array of lines or { lines, hint }
    var HD = [];
    function hd(re, fn) { HD.push([re, fn]); }
    function numbersIn(s) { var out = [], re = /\d+(?: \d{3})*(?:,\d+)?/g, m; while ((m = re.exec(s))) { out.push(m[0].replace(/ /g, '')); } return out; }
    function sgn(up) { return up ? '+' : '-'; }

    // rounding, neighbours, letters
    hd(/^Làm tròn ([\d ]+) đến hàng (chục nghìn|trăm nghìn|nghìn|trăm|chục)$/, function (m, x) {
      var n = +m[1].replace(/ /g, ''), nm = m[2], u = { 'chục': 10, 'trăm': 100, 'nghìn': 1000, 'chục nghìn': 10000, 'trăm nghìn': 100000 }[nm], d = Math.floor(n / (u / 10)) % 10;
      return ['Hàng ' + nm + ': xét chữ số liền bên phải, là ' + d, d >= 5 ? d + ' ≥ 5 nên làm tròn lên (tăng 1 ở hàng ' + nm + ')' : d + ' < 5 nên giữ nguyên, các chữ số sau thành 0', I(n) + ' làm tròn thành ' + I(x.a)];
    });
    hd(/^Số liền (sau|trước) của (\d+) là \?$/, function (m, x) { var n = +m[2], up = m[1] === 'sau'; return ['Số liền ' + m[1] + ' ' + (up ? 'hơn' : 'kém') + ' số đã cho 1 đơn vị', exI(n, sgn(up), 1, x.a)]; });
    hd(/^(.+) với a = (\d+)$/, function (m, x) {
      var e2 = m[1].replace(/(^| )a( |$)/g, '$1' + m[2] + '$2'), r = parseX(e2);
      if (!r || r.t !== 'o' || ev(r) === null) { return null; }
      return ['Thay a = ' + I(+m[2]) + ' vào biểu thức'].concat(exprLines(r));
    });
    hd(/^Gấp đôi (\d+) rồi (thêm|bớt) (\d+) = \?$/, function (m) { var a = +m[1], k = +m[3]; return ['Gấp đôi ' + I(a) + ': ' + I(a) + ' + ' + I(a) + ' = ' + I(2 * a)].concat(opL(sgn(m[2] === 'thêm'), 2 * a * SC, k * SC)); });
    hd(/^Một nửa của (\d+) rồi (thêm|bớt) (\d+) = \?$/, function (m) { var a = +m[1], k = +m[3]; return ['Một nửa của ' + I(a) + ': ' + exI(a, '/', 2, a / 2)].concat(opL(sgn(m[2] === 'thêm'), a / 2 * SC, k * SC)); });

    // equal / difference of numbers (G1, G2)
    hd(/^(?:\? \+ \? = (\d+), hai số bằng nhau|Hai số bằng nhau, tổng (\d+)\. Số đó = \?)$/, function (m) { var n = +(m[1] || m[2]); return ['Hai số bằng nhau nên chia đôi tổng'].concat(divL(n * SC, 2 * SC)); });
    hd(/^(?:\? \+ \? \+ \? = (\d+), ba số bằng nhau|Ba số bằng nhau, tổng (\d+)\. Mỗi số = \?)$/, function (m) { var n = +(m[1] || m[2]); return ['Ba số bằng nhau nên chia tổng cho ba'].concat(divL(n * SC, 3 * SC)); });
    hd(/^\? \+ \? = (\d+), hơn kém nhau (\d+)\. Số (lớn|bé) = \?$/, function (m) {
      var S = +m[1], d = +m[2], big = m[3] === 'lớn', s1 = S - d, h = s1 / 2, l = ['Bớt phần hơn: ' + exI(S, '-', d, s1) + ' (còn hai số bằng nhau)', 'Số bé = ' + exI(s1, '/', 2, h)];
      if (big) { l.push('Số lớn = ' + exI(h, '+', d, h + d)); }
      return l;
    });
    hd(/^Tổng (\d+), hiệu (\d+)\. Số (lớn|bé) = \?$/, function (m) {
      var S = +m[1], d = +m[2], big = m[3] === 'lớn', t = big ? S + d : S - d;
      return ['Số ' + m[3] + ' = (tổng ' + (big ? '+' : '−') + ' hiệu) : 2', exI(S, sgn(big), d, t), exI(t, '/', 2, t / 2)];
    });
    hd(/^Tổng (\d+), bé = (\d+)\/(\d+) lớn\. Số (bé|lớn) = \?$/, function (m) {
      var S = +m[1], a = +m[2], b = +m[3], n = a + b, one = S / n, k = m[4] === 'bé' ? a : b;
      return ['Bé là ' + a + ' phần, lớn là ' + b + ' phần: tất cả ' + n + ' phần', '1 phần = ' + exI(S, '/', n, one), 'Số ' + m[4] + ' = ' + exI(k, '*', one, k * one)];
    });
    hd(/^Hiệu (\d+), bé = (\d+)\/(\d+) lớn\. Số (lớn|bé) = \?$/, function (m) {
      var D = +m[1], a = +m[2], b = +m[3], n = b - a, one = D / n, k = m[4] === 'bé' ? a : b;
      return ['Lớn hơn bé ' + n + ' phần (bé ' + a + ' phần, lớn ' + b + ' phần)', '1 phần = ' + exI(D, '/', n, one), 'Số ' + m[4] + ' = ' + exI(k, '*', one, k * one)];
    });
    hd(/^TBC 2 số là (\d+), bé = (\d+)\/(\d+) lớn\. Lớn = \?$/, function (m) {
      var M = +m[1], a = +m[2], b = +m[3], S = 2 * M, one = S / (a + b);
      return ['Tổng hai số = TBC × 2: ' + exI(M, '*', 2, S), '1 phần = ' + exI(S, '/', a + b, one) + ' (tất cả ' + (a + b) + ' phần)', 'Số lớn = ' + exI(b, '*', one, b * one)];
    });
    hd(/^TBC của (\d+)\/(\d+) của (\d+) và (\d+) = \?$/, function (m) {
      var n = +m[1], d = +m[2], W = +m[3], y = +m[4], u = W / d, x = n * u;
      return [m[1] + '/' + m[2] + ' của ' + I(W) + ' = ' + n + ' × (' + I(W) + ' : ' + d + ') = ' + I(x), 'Tổng hai số: ' + exI(x, '+', y, x + y), 'TBC = ' + exI(x + y, '/', 2, (x + y) / 2)];
    });
    hd(/^TBC của ([\d; ]+(?:và [\d ]+)?) = \?$/, function (m) {
      var ns = numbersIn(m[1]).map(Number), s = 0, i;
      for (i = 0; i < ns.length; i++) { s += ns[i]; }
      return ['Trung bình cộng = tổng : số các số', ns.map(I).join(' + ') + ' = ' + I(s), exI(s, '/', ns.length, s / ns.length)];
    });
    hd(/^(\d) số có TBC (\d+): (.+) và \?$/, function (m) {
      var n = +m[1], M = +m[2], ns = numbersIn(m[3]).map(Number), s = 0, i;
      for (i = 0; i < ns.length; i++) { s += ns[i]; }
      return ['Tổng các số = TBC × số các số: ' + exI(M, '*', n, M * n), 'Tổng các số đã biết: ' + ns.map(I).join(' + ') + ' = ' + I(s), exI(M * n, '-', s, M * n - s)];
    });
    hd(/^(\d) số liên tiếp có tổng (\d+)\. Số lớn\?$/, function (m) {
      var n = +m[1], S = +m[2], mid = S / n, k = (n - 1) / 2;
      return ['Các số cách đều nhau: số ở giữa = tổng : ' + n, exI(S, '/', n, mid), 'Số lớn hơn số giữa ' + k + ': ' + exI(mid, '+', k, mid + k)];
    });

    // percent
    hd(/^(\d+)% của (\d+)% của (\d+)$/, function (m) {
      var p = +m[1], q = +m[2], w = +m[3] * SC, x = pctVal(q, w);
      return [pctOne(q, w), pctOne(p, x)];
    });
    hd(/^(\d+)% của (\d+) = \?$/, function (m) { return pctLines(+m[1], +m[2] * SC); });
    hd(/^(\d+) : (\d+) = \?%$/, function (m, x) { return pctRatio(+m[1], +m[2], x.a); });
    hd(/^(\d+) là \?% của (\d+)$/, function (m, x) { return pctRatio(+m[1], +m[2], x.a); });
    hd(/^\((\d+)% của (\d+)\) \+ (\d+) = \?$/, function (m) { var w = +m[2] * SC, p = +m[1], v = pctVal(p, w); return [pctOne(p, w)].concat(opL('+', v, +m[3] * SC)); });
    hd(/^(\d+) \+ \((\d+)% của (\d+)\) = \?$/, function (m) { var w = +m[3] * SC, p = +m[2], v = pctVal(p, w); return [pctOne(p, w)].concat(opL('+', v, +m[1] * SC)); });
    hd(/^(\d+) − \((\d+)% của (\d+)\) = \?$/, function (m) { var w = +m[1] * SC, p = +m[2], v = pctVal(p, w); return [pctOne(p, w)].concat(opL('-', w, v)); });
    hd(/^(Giảm|Tăng) (\d+)% (?:còn|thành) (\d+)\. Ban đầu = \?$/, function (m, x) {
      var down = m[1] === 'Giảm', p = +m[2], n = +m[3], rem = down ? 100 - p : 100 + p, u = gcd(rem, 100), parts = rem / u, per = n / parts;
      return ['Số ban đầu là 100%, sau khi ' + m[1].toLowerCase() + ' ' + p + '% là ' + rem + '%', parts === 1 ? u + '% ứng với ' + I(n) : 'Cứ ' + u + '% ứng với ' + exI(n, '/', parts, per), '100% = ' + (100 / u) + ' × ' + I(per) + ' = ' + I(x.a)];
    });
    hd(/^Giá (\d+), (tăng|giảm) (\d+)% rồi (tăng|giảm) (\d+)% = \?$/, function (m) {
      var w = +m[1] * SC, up1 = m[2] === 'tăng', p = +m[3], up2 = m[4] === 'tăng', q = +m[5], p1 = pctVal(p, w), y = up1 ? w + p1 : w - p1, p2 = pctVal(q, y), v = up2 ? y + p2 : y - p2;
      return [pctOne(p, w), 'Sau lần 1: ' + ex(w, sgn(up1), p1, y), pctOne(q, y), ex(y, sgn(up2), p2, v)];
    });

    // distance / speed / time, maps
    hd(/^Ngược chiều (\d+); (\d+) km\/h, (\d+) km\. Gặp sau \? giờ$/, function (m) { var v1 = +m[1], v2 = +m[2], S = +m[3]; return ['Mỗi giờ hai xe lại gần nhau ' + exI(v1, '+', v2, v1 + v2) + ' km'].concat(divL(S * SC, (v1 + v2) * SC)); });
    hd(/^s = (\d+) km, (?:t = )?([\d,]+) giờ, v = \? km\/h$/, function (m) { return ['Công thức: v = s : t'].concat(divL(+m[1] * SC, hp(m[2]))); });
    hd(/^v = (\d+) km\/h, (?:t = )?([\d,]+) giờ, s = \? km$/, function (m) { return ['Công thức: s = v × t'].concat(mulL(+m[1] * SC, hp(m[2]))); });
    hd(/^s = (\d+) km, v = (\d+) km\/h, t = \? giờ$/, function (m) { return ['Công thức: t = s : v'].concat(divL(+m[1] * SC, +m[2] * SC)); });
    hd(/^Tỉ lệ 1 : (\d+) thì (\d+) cm = \? m$/, function (m, x) {
      var sc = +m[1], cm = +m[2];
      return ['Tỉ lệ 1 : ' + I(sc) + ': 1 cm trên bản đồ ứng với ' + I(sc) + ' cm thật', 'Độ dài thật: ' + exI(cm, '*', sc, cm * sc) + ' cm', I(cm * sc) + ' cm : 100 = ' + I(x.a) + ' m'];
    });

    // shapes
    hd(/^HCN dài (\d+) \S+ rộng (\d+) \S+, S = \? \S+$/, function (m) { return ['Công thức: S = dài × rộng'].concat(mulL(+m[1] * SC, +m[2] * SC)); });
    hd(/^HCN dài (\d+) \S+ rộng (\d+) \S+, P = \? \S+$/, function (m) { var a = +m[1], b = +m[2]; return ['Công thức: P = (dài + rộng) × 2', 'Nửa chu vi: ' + exI(a, '+', b, a + b), exI(a + b, '*', 2, 2 * (a + b))]; });
    hd(/^Hình vuông cạnh (\d+) \S+, P = \? \S+$/, function (m) { return ['Công thức: P = cạnh × 4'].concat(mulL(+m[1] * SC, 4 * SC)); });
    hd(/^Hình vuông cạnh (\d+) \S+, S = \? \S+$/, function (m) { return ['Công thức: S = cạnh × cạnh'].concat(mulL(+m[1] * SC, +m[1] * SC)); });
    hd(/^Tam giác đáy (\d+) \S+, cao (\d+) \S+, S = \? \S+$/, function (m) { var b = +m[1], h = +m[2]; return ['Công thức: S = đáy × cao : 2', exI(b, '*', h, b * h), exI(b * h, '/', 2, b * h / 2)]; });
    hd(/^Hình thang đáy (\d+) và (\d+) \S+, cao (\d+) \S+, S = \? \S+$/, function (m) {
      var b = +m[1], c = +m[2], h = +m[3], s = b + c;
      return ['Công thức: S = (đáy lớn + đáy bé) × cao : 2', 'Tổng hai đáy: ' + exI(b, '+', c, s), exI(s, '*', h, s * h), exI(s * h, '/', 2, s * h / 2)];
    });
    hd(/^Hình tròn r = (\d+) \S+, S = \? \S+ \(π = 3,14\)$/, function (m, x) { var r = +m[1]; return ['Công thức: S = r × r × 3,14', exI(r, '*', r, r * r), I(r * r) + ' × 3,14 = ' + nt(x.A)]; });
    hd(/^Hình tròn r = (\d+) \S+, C = \? \S+ \(π = 3,14\)$/, function (m, x) { var r = +m[1]; return ['Công thức: C = r × 2 × 3,14', exI(r, '*', 2, 2 * r), I(2 * r) + ' × 3,14 = ' + nt(x.A)]; });
    hd(/^Lập phương cạnh (\d+) \S+, V = \? \S+$/, function (m) { var e = +m[1]; return ['Công thức: V = cạnh × cạnh × cạnh', exI(e, '*', e, e * e), exI(e * e, '*', e, e * e * e)]; });
    hd(/^HHCN dài (\d+) \S+ rộng (\d+) \S+ cao (\d+) \S+, V = \? \S+$/, function (m) { var a = +m[1], b = +m[2], c = +m[3]; return ['Công thức: V = dài × rộng × cao', exI(a, '*', b, a * b), exI(a * b, '*', c, a * b * c)]; });
    hd(/^HCN P = (\d+) \S+, dài = 2 rộng\. S = \? \S+$/, function (m) {
      var P = +m[1], h = P / 2, w = h / 3, l = 2 * w;
      return ['Nửa chu vi: ' + exI(P, '/', 2, h) + ' (dài + rộng = ba phần bằng nhau)', 'Rộng = ' + exI(h, '/', 3, w) + ', dài = ' + exI(w, '*', 2, l), 'S = dài × rộng = ' + exI(l, '*', w, l * w)];
    });
    hd(/^Hình vuông P = (\d+) \S+, S = \? \S+$/, function (m) { var P = +m[1], s = P / 4; return ['Cạnh = P : 4: ' + exI(P, '/', 4, s), 'S = cạnh × cạnh = ' + exI(s, '*', s, s * s)]; });
    hd(/^Hình vuông S = (\d+) \S+, P = \? \S+$/, function (m) { var S = +m[1], s = Math.round(Math.sqrt(S)); return { lines: ['Tìm số nhân với chính nó bằng ' + I(S) + ' (bảng nhân)', 'Cạnh = ' + s + '; P = ' + exI(s, '*', 4, 4 * s)] }; });
    hd(/^HCN S = (\d+) \S+, dài = 2 rộng\. P = \? \S+$/, function (m) {
      var S = +m[1], q = S / 2, w = Math.round(Math.sqrt(q)), l = 2 * w;
      return ['Dài = 2 × rộng nên S gồm 2 hình vuông cạnh bằng rộng', 'Một hình vuông: ' + exI(S, '/', 2, q) + ' nên rộng = ' + w + ', dài = ' + l, 'P = (dài + rộng) × 2 = (' + l + ' + ' + w + ') × 2 = ' + I(2 * (l + w))];
    });
    hd(/^HCN P = (\d+) \S+, dài hơn rộng (\d+) \S+\. S = \? \S+$/, function (m) {
      var P = +m[1], d = +m[2], h = P / 2, w = (h - d) / 2, l = w + d;
      return ['Nửa chu vi: ' + exI(P, '/', 2, h), 'Rộng = (' + h + ' − ' + d + ') : 2 = ' + w + ', dài = ' + w + ' + ' + d + ' = ' + l, 'S = dài × rộng = ' + exI(l, '*', w, l * w)];
    });
    hd(/^HCN P = (\d+) \S+, rộng (\d+) \S+\. Dài = \? \S+$/, function (m) { var P = +m[1], w = +m[2], h = P / 2; return ['Nửa chu vi: ' + exI(P, '/', 2, h), 'Dài = nửa chu vi − rộng = ' + exI(h, '-', w, h - w)]; });
    hd(/^HCN S = (\d+) \S+, rộng (\d+) \S+\. P = \? \S+$/, function (m) { var S = +m[1], w = +m[2], l = S / w; return ['Dài = S : rộng = ' + exI(S, '/', w, l), 'Nửa chu vi: ' + exI(l, '+', w, l + w), 'P = ' + exI(l + w, '*', 2, 2 * (l + w))]; });
    hd(/^HCN S = (\d+) \S+, dài (\d+) \S+, rộng = \? \S+$/, function (m) { var S = +m[1], l = +m[2]; return ['S = dài × rộng nên rộng = S : dài', exI(S, '/', l, S / l)]; });
    hd(/^Hình vuông S = (\d+) \S+, cạnh = \? \S+$/, function (m) { var S = +m[1], s = Math.round(Math.sqrt(S)); return { lines: ['Tìm số nhân với chính nó bằng ' + I(S) + ' (bảng nhân)', s + ' × ' + s + ' = ' + I(S) + ' nên cạnh = ' + s] }; });
    hd(/^Tam giác S = (\d+) \S+, đáy (\d+) \S+, cao = \? \S+$/, function (m) { var S = +m[1], b = +m[2]; return ['S = đáy × cao : 2 nên cao = S × 2 : đáy', exI(S, '*', 2, 2 * S), exI(2 * S, '/', b, 2 * S / b)]; });
    hd(/^Cạnh lập phương gấp (\d+)\. V gấp \? lần$/, function (m) { var k = +m[1]; return ['V = cạnh × cạnh × cạnh nên gấp ' + k + ' × ' + k + ' × ' + k + ' lần', exI(k, '*', k, k * k), exI(k * k, '*', k, k * k * k)]; });
    hd(/^Cạnh lập phương gấp (\d+)\. S 1 mặt gấp \? lần$/, function (m) { var k = +m[1]; return ['S một mặt = cạnh × cạnh nên gấp ' + k + ' × ' + k + ' lần', exI(k, '*', k, k * k)]; });
    hd(/^Cạnh lập phương gấp (\d+)\. S toàn phần gấp \? lần$/, function (m) { var k = +m[1]; return ['Mỗi mặt gấp ' + k + ' × ' + k + ' lần nên cả 6 mặt cũng vậy', exI(k, '*', k, k * k)]; });
    hd(/^Lập phương V = (\d+) \S+\. Cạnh = \? \S+$/, function (m, x) { var e = x.a; return { lines: ['Tìm số nhân ba lần với chính nó bằng ' + I(+m[1]), e + ' × ' + e + ' × ' + e + ' = ' + I(+m[1]) + ' nên cạnh = ' + e] }; });
    hd(/^HHCN (\d+) × (\d+) × (\d+) \S+, cạnh gấp (đôi|\d+)\. V = \? \S+$/, function (m) {
      var k = m[4] === 'đôi' ? 2 : +m[4], a = k * m[1], b = k * m[2], c = k * m[3];
      return ['Mỗi cạnh gấp ' + (k === 2 ? 'đôi' : k) + ': ' + I(a) + ' × ' + I(b) + ' × ' + I(c), exI(a, '*', b, a * b), exI(a * b, '*', c, a * b * c)];
    });
    hd(/^HHCN (\d+) × (\d+) × (\d+) \S+, cao gấp (đôi|\d+)\. V = \? \S+$/, function (m) {
      var k = m[4] === 'đôi' ? 2 : +m[4], a = +m[1], b = +m[2], c = +m[3];
      return ['Chiều cao mới: ' + exI(c, '*', k, k * c), exI(a, '*', b, a * b), exI(a * b, '*', k * c, a * b * k * c)];
    });

    // fractions
    hd(/^1\/(\d+) của 1\/(\d+) của (\d+)$/, function (m) { var a = +m[1], b = +m[2], W = +m[3], x = W / b; return ['1/' + b + ' của ' + I(W) + ' = ' + exI(W, '/', b, x), '1/' + a + ' của ' + I(x) + ' = ' + exI(x, '/', a, x / a)]; });
    hd(/^1\/(\d+) của (\d+) = \?$/, function (m) { return ['1/' + m[1] + ' của ' + I(+m[2]) + ': chia ' + I(+m[2]) + ' thành ' + m[1] + ' phần bằng nhau'].concat(divL(+m[2] * SC, +m[1] * SC)); });
    hd(/^(\d+)\/(\d+) của (\d+) = \?$/, function (m) { var n = +m[1], d = +m[2], W = +m[3], u = W / d; return ['1/' + d + ' của ' + I(W) + ' = ' + exI(W, '/', d, u), n + '/' + d + ' = ' + n + ' lần 1/' + d + ' nên ' + exI(n, '*', u, n * u)]; });
    hd(/^(\d+)\/(\d+) ([+−]) (\d+)\/(\d+) = \?\/(\d+)$/, function (m) { var a = +m[1], b = +m[4], add = m[3] === '+'; return ['Cùng mẫu số ' + m[2] + ': chỉ ' + (add ? 'cộng' : 'trừ') + ' các tử số', exI(a, sgn(add), b, add ? a + b : a - b)]; });
    hd(/^(\d+)\/(\d+) = (\d+)\/\?$/, function (m) {
      var X = +m[1], Y = +m[2], Z = +m[3], f;
      if (X > Z) { f = X / Z; return ['Tử số ' + X + ' : ' + f + ' = ' + Z + ' nên mẫu số cũng chia cho ' + f, exI(Y, '/', f, Y / f)]; }
      f = Z / X; return ['Tử số ' + X + ' × ' + f + ' = ' + Z + ' nên mẫu số cũng nhân với ' + f, exI(Y, '*', f, Y * f)];
    });
    hd(/^(\d+)\/(\d+) = \?\/(\d+)$/, function (m) { var A = +m[1], B = +m[2], b = +m[3], f = B / b; return ['Mẫu số ' + B + ' : ' + f + ' = ' + b + ' nên tử số cũng chia cho ' + f, exI(A, '/', f, A / f)]; });
    hd(/^(\d+)\/10 = \?$/, function (m) { return ['Mẫu số 10: số thập phân có 1 chữ số sau dấu phẩy', m[1] + '/10 = ' + nt(hp('0,' + m[1]))]; });
    hd(/^(\d+)\/100 = \?$/, function (m, x) { return ['Mẫu số 100: số thập phân có 2 chữ số sau dấu phẩy', m[1] + '/100 = ' + nt(x.A)]; });
    hd(/^(\d+) (\d)\/10 = \?$/, function (m, x) { return ['Giữ phần nguyên ' + m[1] + ', ' + m[2] + '/10 = 0,' + m[2], m[1] + ' + 0,' + m[2] + ' = ' + nt(x.A)]; });
    hd(/^0,(\d+) = \?\/(10|100)$/, function (m, x) { return ['0,' + m[1] + ' có ' + m[1].length + ' chữ số thập phân nên mẫu số là ' + m[2], '0,' + m[1] + ' = ' + I(x.a) + '/' + m[2]]; });

    // digit puzzles
    hd(/^Số (lớn|bé) nhất có (\d) chữ số ([−+]) ([\d ]+)$/, function (m, x) {
      var big = m[1] === 'lớn', n = +m[2], base = big ? p10(n) - 1 : p10(n - 1), k = +m[4].replace(/ /g, ''), minus = m[3] === '−', l1 = 'Số ' + m[1] + ' nhất có ' + n + ' chữ số là ' + I(base);
      if (big && minus && n >= 2 && k <= base) { return [l1, 'Lấy 9 trừ từng chữ số của ' + I(k) + ' (không phải mượn)', I(base) + ' − ' + I(k) + ' = ' + I(x.a)]; }
      return [l1].concat(opL(minus ? '-' : '+', base * SC, k * SC));
    });
    hd(/^Số (lớn|bé) nhất 2 chữ số khác nhau ([−+]) (\d+)$/, function (m) {
      var big = m[1] === 'lớn', base = big ? 98 : 10;
      return ['Số ' + m[1] + ' nhất 2 chữ số khác nhau là ' + base + (big ? ' (9 rồi 8)' : ' (1 rồi 0)')].concat(opL(m[2] === '−' ? '-' : '+', base * SC, +m[3] * SC));
    });
    hd(/^Số (lớn|bé) nhất (?:có )?(\d) chữ số khác nhau$/, function (m, x) {
      return [m[1] === 'lớn' ? 'Các chữ số khác nhau: xếp từ lớn nhất, hàng cao nhất trước' : 'Chữ số khác nhau: đầu là 1, rồi 0, rồi chữ số bé kế tiếp', 'Số đó là ' + I(x.a)];
    });
    hd(/^Số (?:tròn (chục|trăm|nghìn) )?(lớn|bé) nhất có (\d) chữ số( giống nhau)?$/, function (m, x) {
      var big = m[2] === 'lớn';
      if (m[4]) { return ['Các chữ số giống nhau: chọn chữ số ' + (big ? 'lớn nhất' : 'nhỏ nhất (không phải 0)'), 'Số đó là ' + I(x.a)]; }
      return ['Số tròn ' + m[1] + ' có các chữ số cuối là 0', (big ? 'Chữ số đầu lớn nhất là 9' : 'Chữ số đầu nhỏ nhất là 1') + ' nên số đó là ' + I(x.a)];
    });
    hd(/^(\d) chữ số có tổng (\d+)\. Số (lớn|bé) nhất = \?$/, function (m, x) {
      var ds = String(x.a).split(''), big = m[3] === 'lớn', l1 = big ? 'Số lớn nhất: hàng cao lấy chữ số lớn nhất (tối đa 9)' : 'Số bé nhất: hàng thấp lấy tối đa 9, còn lại cho hàng cao';
      return { lines: [l1, 'Các chữ số: ' + ds.join(' + ') + ' = ' + m[2], 'Số đó là ' + I(x.a)], hint: [l1] };
    });
    hd(/^Số (\d) chữ số (lớn|bé) nhất, (hàng .+) là (\d)$/, function (m, x) {
      return ['Giữ ' + m[3] + ' là ' + m[4] + '; ' + (m[2] === 'lớn' ? 'các hàng còn lại lấy 9' : 'hàng khác nhỏ nhất (đầu 1, sau 0)'), 'Số đó là ' + I(x.a)];
    });
    hd(/^([\d ]+) − (\d+)$/, function (m, x) {                // 1 000 000 − 1, 100 000 − 10: all nines
      var P = +m[1].replace(/ /g, ''), s = +m[2], k = pz(P);
      if (k < 4 || [1, 10, 100].indexOf(s) < 0) { return null; }
      return s === 1 ? ['Số liền trước của ' + I(P) + ' gồm toàn chữ số 9', exI(P, '-', 1, P - 1)] : [exI(P, '-', 1, P - 1) + ' (toàn chữ số 9)', 'Bớt thêm ' + (s - 1) + ' nữa: ' + exI(P - 1, '-', s - 1, P - s)];
    });
    hd(/^Số nằm giữa (\d+) và (\d+)$/, function (m) { return ['Số ở giữa cách đều hai số: hơn số bé 1 đơn vị', exI(+m[1], '+', 1, +m[1] + 1)]; });
    hd(/^Số (lớn|bé) nhất trong (.+) là \?$/, function (m, x) { return ['So sánh từng cặp số, giữ lại số ' + m[1] + ' hơn', 'Số ' + m[1] + ' nhất là ' + I(x.a)]; });

    // ---- route + finish
    function route(text, ctx) {
      var i, m, r;
      if ((m = /^Dãy (.+)$/.exec(text))) { return seqR(m[1], ctx.a); }
      for (i = 0; i < HD.length; i++) {
        m = HD[i][0].exec(text);
        if (m) { r = HD[i][1](m, ctx); if (r) { return r; } }
      }
      m = /^(.+?) ([+−]) (.+?) = \? (\S+)$/.exec(text);
      if (m && /\d [^\s\d+−×:()?=]/.test(text)) { r = unitsR(m[1], m[2], m[3], m[4]); if (r) { return r; } }
      if (text.indexOf(' = ') >= 0 && !/ = \?$/.test(text)) { r = eqLines(text, ctx.A); if (r) { return r; } }
      return plainLines(text, ctx.A);
    }
    function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
    function hasNum(line, key) {                           // does the line contain the number `key` as a whole number token?
      var t = numbersIn(line), i;
      for (i = 0; i < t.length; i++) { if (t[i] === key) { return true; } }
      return false;
    }
    function steps(prob) {
      var text = String(prob && prob.text || ''), kind = String(prob && prob.kind || ''), a = +(prob && prob.answer) || 0, st = steps.stats, saved = GROUP;
      var ctx = { a: a, A: Math.round(a * SC), t: text }, gr = /^g(\d)\./.test(kind) ? +kind.charAt(1) : 1, nums = numbersIn(text), mx = Math.abs(a), i, res = null, lines, hint, ansT, key, last, out, qn, rx, unit = prob && prob.unit ? ' ' + prob.unit : '', masked = false, bad = false;
      for (i = 0; i < nums.length; i++) { mx = Math.max(mx, parseFloat(nums[i].replace(',', '.'))); }
      GROUP = (gr === 3 || gr === 4) && mx >= 10000;
      try {
        ansT = nt(ctx.A); key = ansT.replace(/ /g, '');
        try { res = route(text, ctx); } catch (e) { res = null; }
        lines = res ? (res.lines || res) : null; hint = res && res.hint ? res.hint : null;
        if (lines) { lines = lines.filter(function (s) { return typeof s === 'string' && s.length; }); }
        if (!lines || lines.length < 1) { st.fallback++; lines = ['Tính nhẩm từng bước nhỏ', 'Kết quả: ' + ansT]; hint = null; }
        fit(lines);
        if (lines.length < 2) { st.short++; lines.unshift('Tính nhẩm từng bước nhỏ'); }
        last = lines[lines.length - 1];
        if (!hasNum(last, key)) { st.patched++; lines.push('Kết quả: ' + ansT); fit(lines); last = lines[lines.length - 1]; }
        if (unit && last.slice(-ansT.length) === ansT) { lines[lines.length - 1] = last + unit; }
        for (i = 0; i < lines.length; i++) { if (/undefined|NaN|Infinity|null/.test(lines[i])) { bad = true; } if (lines[i].length > ML) { st.long++; } }
        if (bad) { st.fallback++; lines = ['Tính nhẩm từng bước nhỏ', 'Kết quả: ' + ansT + unit]; hint = null; }
        out = hint ? hint.slice() : lines.slice(0, -1);
        qn = numbersIn(text);
        // never show the answer in a hint line: a number equal to it is masked; when the question itself contains that number, only a RESULT ("= answer") is masked
        rx = new RegExp(qn.indexOf(key) < 0 ? '(^|[^\\d,])' + escRe(ansT) + '(?![\\d]|,\\d|\\s\\d{3}(?!\\d))' : '(=\\s*)' + escRe(ansT) + '(?![\\d]|,\\d|\\s\\d{3}(?!\\d))', 'g');
        for (i = 0; i < out.length; i++) { if (hasNum(out[i], key) && rx.test(out[i])) { rx.lastIndex = 0; out[i] = out[i].replace(rx, '$1?'); masked = true; } rx.lastIndex = 0; }
        if (masked) { st.masked++; }
        return { lines: lines, answer: ansT + unit, hint: out };
      } finally { GROUP = saved; }
    }
    steps.stats = { fallback: 0, patched: 0, short: 0, long: 0, masked: 0 };
    return steps;
  })();

  global.MathGen = {
    generate: generate,
    steps: STEPS,
    check: check,
    isWord: isWord,
    target: target,
    kinds: function (grade) { return TEMPLATES[grade].filter(function (t) { return !t.boss; }).map(function (t) { return t.id; }); },
    bossKinds: function (grade) { return TEMPLATES[grade].filter(function (t) { return t.boss; }).map(function (t) { return t.id; }); },
    MAX_VALUE: MAXV,
    calSource: calSource,
    calSnapshot: calSnapshot,
    recalibrate: recalibrate,
    targetU: TARGET_U,                       // live table (tools/difficulty-fit.js edits it in place)
    gradeBase: GRADE_BASE
  };
})(window);
