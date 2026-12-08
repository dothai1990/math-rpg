/* TEMPORARY STUB for js/math.js (owner C testing only) */
(function () {
  'use strict';
  console.log('STUB IN USE: math.js');

  function ri(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }

  function generate(grade, d, opts) {
    opts = opts || {};
    const rng = opts.rng || Math.random;
    const max = [10, 20, 100, 1000, 10000, 100000][grade] || 10;
    const hi = Math.max(5, Math.round(max * (0.4 + 0.6 * d)));
    const a = ri(rng, 1, hi);
    const b = ri(rng, 1, hi);
    return {
      text: a + ' + ' + b,
      answer: a + b,
      answerText: String(a + b),
      score: a + b,
      kind: 'stub-add'
    };
  }

  function check(problem, input) {
    const s = String(input).trim().replace(',', '.');
    if (s === '' || isNaN(Number(s))) return false;
    return Math.abs(Number(s) - problem.answer) < 1e-9;
  }

  window.MathGen = {
    generate: generate,
    check: check,
    target: function (grade, d) { return grade * 10 + d * 10; }
  };
})();
