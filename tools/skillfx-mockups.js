/* Skill-FX mockups (mockup only; nothing in the game is modified).
   Runs after js/game.js. Waits until the real battle is on screen, hides the old attack line via CSS,
   then builds ONE variant (?variant=A..F) as DOM + inline SVG in a #fx layer inside #battle.
   Look: wobbly jittered outlines (seeded), plain fills, white crayon hatching + paper grain as SVG patterns.
   Perf design: shapes are static SVG (rasterised once, each animated group is its own composited layer);
   the only per-frame work is CSS transform/opacity. No blur, no filters, no big box-shadows. */
(function () {
  'use strict';
  var P = new URLSearchParams(location.search);
  var V = (P.get('variant') || 'A').toUpperCase();
  var EL = P.get('el') || 'fire';
  var FREEZE = P.has('freeze');
  var LIVE = P.has('live');
  var INK = '#2b1a4a';
  var NS = 'http://www.w3.org/2000/svg';
  document.body.classList.add('v-' + V);
  if (P.has('hidespeed')) document.head.insertAdjacentHTML('beforeend', '<style>#bt-speed{display:none!important}</style>');
  if (P.has('showdiag')) document.head.insertAdjacentHTML('beforeend', '<style>#diag{display:block!important}</style>');

  // ---------------------------------------------------------------- geometry helpers
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function f(n) { return Math.round(n * 10) / 10; }
  function smooth(pts) {            // closed Catmull-Rom -> cubic bezier
    var n = pts.length, d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      d += 'C' + f(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + f(p1[1] + (p2[1] - p0[1]) / 6) + ' ' + f(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + f(p2[1] - (p3[1] - p1[1]) / 6) + ' ' + f(p2[0]) + ' ' + f(p2[1]);
    }
    return d + 'Z';
  }
  function poly(pts) { return 'M' + pts.map(function (p) { return f(p[0]) + ' ' + f(p[1]); }).join('L') + 'Z'; }
  function blob(cx, cy, rx, ry, n, j, seed) {
    var r = rng(seed), pts = [];
    for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2, k = 1 + (r() - 0.5) * 2 * j; pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
    return smooth(pts);
  }
  function star(cx, cy, rx, ry, inner, n, j, seed, rot) {
    var r = rng(seed), pts = [];
    for (var i = 0; i < n * 2; i++) {
      var a = i / (n * 2) * Math.PI * 2 + (rot || 0), k = (i % 2 ? inner : 1) * (1 + (r() - 0.5) * 2 * j);
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    return poly(pts);
  }
  function wbox(x, y, w, h, j, seed, step) {   // wobbly (rounded) rectangle
    var r = rng(seed), pts = [], s = step || 40, i;
    function J() { return (r() - 0.5) * 2 * j; }
    var nx = Math.max(2, Math.round(w / s)), ny = Math.max(1, Math.round(h / s));
    for (i = 0; i < nx; i++) pts.push([x + w * i / nx + (i ? 0 : 5), y + J()]);
    pts.push([x + w - 5, y + J()]);
    for (i = 1; i <= ny; i++) pts.push([x + w + J(), y + h * i / ny - (i === ny ? 5 : 0)]);
    for (i = nx - 1; i >= 0; i--) pts.push([x + w * i / nx + (i === 0 ? 5 : 0), y + h + J()]);
    pts.push([x + 5, y + h + J()]);
    for (i = ny - 1; i >= 1; i--) pts.push([x + J(), y + h * i / ny]);
    return smooth(pts);
  }
  function swoosh(x0, y0, x1, y1, w, seed) {      // tapered comet tail, thick at (x0,y0), tip at (x1,y1)
    var r = rng(seed), dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy), nx = -dy / L, ny = dx / L;
    function p(t, o) { return [x0 + dx * t + nx * o + (r() - 0.5) * 6, y0 + dy * t + ny * o + (r() - 0.5) * 6]; }
    return smooth([p(0, -w / 2), p(0.45, -w * 0.4), p(0.8, -w * 0.15), p(1, 0), p(0.8, w * 0.15), p(0.45, w * 0.4), p(0, w / 2), p(-0.06, 0)]);
  }
  function drop(cx, cy, s, seed) {                 // teardrop, tip up
    var r = rng(seed);
    function q(a, b) { return [cx + a * s + (r() - 0.5) * s * 0.06, cy + b * s + (r() - 0.5) * s * 0.06]; }
    return smooth([q(0, -1.35), q(0.38, -0.55), q(0.78, 0.2), q(0.45, 0.82), q(0, 0.95), q(-0.45, 0.82), q(-0.78, 0.2), q(-0.38, -0.55)]);
  }
  function leaf(cx, cy, s, seed) {
    var r = rng(seed);
    function q(a, b) { return [cx + a * s + (r() - 0.5) * s * 0.06, cy + b * s + (r() - 0.5) * s * 0.06]; }
    return smooth([q(0, -1.25), q(0.5, -0.5), q(0.55, 0.4), q(0, 1.1), q(-0.55, 0.4), q(-0.5, -0.5)]);
  }
  function spark(cx, cy, s, seed) {                // 4-point twinkle
    var r = rng(seed), pts = [];
    for (var i = 0; i < 8; i++) { var a = i / 8 * Math.PI * 2 - Math.PI / 2, k = (i % 2 ? 0.32 : 1) * s * (1 + (r() - 0.5) * 0.12); pts.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k]); }
    return poly(pts);
  }
  // one crayon-drawn shape: fill, white hatch, paper grain, thick ink outline + a second thin offset stroke
  function shape(d, fill, o) {
    o = o || {};
    var sw = o.sw === undefined ? 6 : o.sw, s = '<path d="' + d + '" fill="' + fill + '"' + (o.op ? ' fill-opacity="' + o.op + '"' : '') + '/>';
    if (fill !== 'none') {
      if (o.hatch !== false) s += '<path d="' + d + '" fill="url(#fxHatch)"/>';
      s += '<path d="' + d + '" fill="url(#fxGrain)"/>';
    }
    if (sw) {
      var col = o.stroke || INK;
      s += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + sw + '" stroke-linejoin="round" stroke-linecap="round"' + (o.dash ? ' stroke-dasharray="' + o.dash + '"' : '') + '/>';
      if (!o.dash && o.dbl !== false) s += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-opacity=".4" stroke-width="2" transform="translate(2.5 -2)"/>';
    }
    return s;
  }
  function line(x1, y1, x2, y2, col, w) { return '<path d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + '" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" fill="none"/>'; }
  function g(tf, inner) { return '<g transform="' + tf + '">' + inner + '</g>'; }

  // ---------------------------------------------------------------- DOM helpers
  var fx;
  function grainURL() {
    var c = document.createElement('canvas'); c.width = c.height = 96;
    var x = c.getContext('2d'), r = rng(7);
    for (var i = 0; i < 1100; i++) {
      x.fillStyle = r() < 0.5 ? 'rgba(43,26,74,' + (0.05 + r() * 0.1).toFixed(2) + ')' : 'rgba(255,255,255,' + (0.12 + r() * 0.2).toFixed(2) + ')';
      x.fillRect((r() * 96) | 0, (r() * 96) | 0, 1 + ((r() * 2) | 0), 1 + ((r() * 2) | 0));
    }
    return c.toDataURL();
  }
  function defs() {
    var d = document.createElement('div');
    d.innerHTML = '<svg width="0" height="0" style="position:absolute"><defs>' +
      '<pattern id="fxHatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><line x1="0" y1="0" x2="0" y2="9" stroke="#fff" stroke-opacity=".3" stroke-width="3"/></pattern>' +
      '<pattern id="fxGrain" width="96" height="96" patternUnits="userSpaceOnUse"><image href="' + grainURL() + '" width="96" height="96"/></pattern>' +
      '</defs></svg>';
    fx.appendChild(d.firstChild);
  }
  /** positioned layer; anims = css classes nested outer->inner (each its own composited layer); svg viewBox keeps absolute scene coords */
  function mk(x, y, w, h, svg, anims) {
    var root = document.createElement('div'); root.className = 'box'; root.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px';
    var cur = root;
    (anims || []).forEach(function (a) { var d = document.createElement('div'); d.className = 'box ' + a; d.style.cssText = 'left:0;top:0;width:100%;height:100%'; cur.appendChild(d); cur = d; });
    cur.insertAdjacentHTML('beforeend', '<svg width="' + w + '" height="' + h + '" viewBox="' + x + ' ' + y + ' ' + w + ' ' + h + '">' + svg + '</svg>');
    fx.appendChild(root);
    return { root: root, inner: cur, x: x, y: y };
  }
  /** text fitted into an absolute rect (design coords); wrap allowed only when wrap=true */
  function T(b, ax, ay, w, h, text, cls, maxFs, minFs, wrap) {
    var tl = document.createElement('div'); tl.className = 'tl';
    tl.style.cssText = 'left:' + (ax - b.x) + 'px;top:' + (ay - b.y) + 'px;width:' + w + 'px;height:' + h + 'px';
    var s = document.createElement('span'); s.className = 't ' + (cls || ''); s.textContent = text;
    tl.appendChild(s); b.inner.appendChild(tl);
    var fs = maxFs; s.style.fontSize = fs + 'px';
    while (s.offsetWidth > w && fs > minFs) { fs -= 2; s.style.fontSize = fs + 'px'; }
    if (wrap && s.offsetWidth > w) {
      s.style.whiteSpace = 'normal'; s.style.width = w + 'px'; fs = Math.min(fs, 40); s.style.fontSize = fs + 'px';
      while (s.offsetHeight > h && fs > 26) { fs -= 2; s.style.fontSize = fs + 'px'; }
    }
    return s;
  }

  // ---------------------------------------------------------------- sample data
  function monName() { var e = document.getElementById('bt-ename'); return (e && e.textContent.trim().replace(/\s*(Lv\s*\d+)?$/, '')) || 'Ếch Độc'; }
  var DEFAULT_ATK = { fire: 'Lưỡi Lửa', water: 'Vòi Rồng Nước', leaf: 'Mưa Lá Sắc' };
  function data() {
    var atk = P.get('atk') || (V === 'G' && EL7[EL] ? EL7[EL].atk : DEFAULT_ATK[EL]) || 'Lưỡi Lửa', q = P.get('q') || '36 + 27 = ?', words = P.get('words') || '';
    if (PLAY) q = SAMPLES[cycleN % SAMPLES.length];
    if (LIVE || OUT) {
      var m = /tung chiêu (.*)!$/.exec(document.getElementById('bt-attack').textContent); if (m && LIVE) atk = m[1];
      q = document.getElementById('bt-question').textContent || q;
    }
    var eq = q;
    if (V === 'G' && !words) { var sp = splitQ(q, P.get('unit') || ''); words = sp.words; eq = sp.eq; }
    return { mon: monName(), atk: atk + '!', q: q, words: words, eq: eq, sent: monName() + ' tung chiêu' };
  }
  function qFs(q) { return q.length <= 9 ? 60 : q.length <= 13 ? 50 : 42; }

  // ---------------------------------------------------------------- A: big skill-name ribbon
  function A(d) {
    var tails = shape(poly([[150, 118], [232, 108], [238, 186], [150, 196], [178, 156]]), '#b5173f', { sw: 6 }) +
                shape(poly([[810, 118], [728, 108], [722, 186], [810, 196], [782, 156]]), '#b5173f', { sw: 6 });
    var rays = '';
    for (var i = 0; i < 4; i++) {
      var yy = 152 + (i - 1.5) * 22, ye = 152 + (i - 1.5) * 34;
      rays += line(132, yy, 98, ye, INK, 7) + line(132, yy, 98, ye, '#ffd43b', 3);
      if (i > 0) rays += line(828, yy + 6, 862, ye + 14, INK, 7) + line(828, yy + 6, 862, ye + 14, '#ffd43b', 3);
    }
    var main = shape(wbox(210, 120, 540, 90, 2.5, 11, 60), '#f03e5f', { sw: 7 });
    var tag = shape(wbox(320, 92, 320, 38, 1.6, 5, 40), '#fff4c2', { sw: 5 });
    var b = mk(40, 70, 880, 160, rays + tails + main + tag, ['a-pop', 'a-idle']);
    T(b, 322, 94, 316, 34, d.sent, 'ink small', 24, 16);
    T(b, 222, 128, 516, 78, d.atk, 'k', 62, 34);
  }

  // ---------------------------------------------------------------- B: comic burst behind the name
  function B(d) {
    var cx = 480, cy = 178;
    var big = shape(star(cx, cy, 250, 104, 0.76, 17, 0.05, 21, 0.1), '#ff6b3d', { sw: 7 });
    var mid = shape(star(cx, cy, 216, 86, 0.78, 15, 0.05, 33, 0.3), '#ffd43b', { sw: 5 });
    var bits = shape(star(236, 272, 26, 26, 0.45, 5, 0.1, 4, 0), '#74c0fc', { sw: 4 }) + shape(star(742, 122, 20, 20, 0.45, 5, 0.1, 9, 0.5), '#ff8fb8', { sw: 4 }) +
               shape(star(744, 262, 22, 22, 0.45, 5, 0.1, 6, 0.2), '#8ce99a', { sw: 4 });
    var tag = shape(wbox(cx - 150, cy + 44, 300, 38, 1.6, 8, 40), '#fff', { sw: 5 });
    var b = mk(200, 60, 560, 250, bits + big + mid, ['a-pop', 'a-beat']);
    var t = mk(cx - 160, cy + 40, 320, 46, tag, ['a-pop', 'a-beat']);
    T(t, cx - 150, cy + 43, 300, 34, d.sent, 'ink small', 24, 18);
    T(b, cx - 205, cy - 56, 410, 96, d.atk, 'k', 70, 38);
  }

  // ---------------------------------------------------------------- C: magic orb with title banner, question inside
  function C(d) {
    var ox = 470, oy = 290, bx = 470;
    var trail = shape(swoosh(590, 262, 770, 226, 64, 3), '#b197fc', { sw: 5 }) + shape(swoosh(600, 290, 800, 296, 52, 8), '#d0bfff', { sw: 5 }) +
                shape(swoosh(590, 318, 760, 352, 44, 12), '#845ef7', { sw: 5 }) +
                shape(blob(812, 262, 8, 8, 7, 0.1, 3), '#ffe066', { sw: 3 }) + shape(blob(790, 338, 7, 7, 7, 0.1, 5), '#ffe066', { sw: 3 });
    var body = shape(blob(ox, oy, 184, 126, 12, 0.025, 31), '#e5dbff', { sw: 0, hatch: false, op: 0.55 }) +
               shape(blob(ox, oy, 164, 110, 12, 0.03, 32), '#845ef7', { sw: 7 }) +
               shape(blob(ox, oy, 150, 97, 12, 0.03, 33), 'none', { sw: 6, stroke: '#d0bfff', dash: '34 20', dbl: false }) +
               shape(blob(ox, oy, 132, 80, 12, 0.025, 34), '#fffdf3', { sw: 5 }) +
               '<ellipse cx="' + (ox - 112) + '" cy="' + (oy - 60) + '" rx="26" ry="10" fill="#fff" fill-opacity=".85" transform="rotate(-38 ' + (ox - 112) + ' ' + (oy - 70) + ')"/>';
    var sp = '';
    [[0, -186, 22], [150, -118, 16], [196, 14, 20], [126, 128, 14], [-30, 150, 18], [-170, 96, 15], [-196, -30, 21], [-120, -128, 13]].forEach(function (s, i) {
      sp += shape(spark(ox + s[0], oy + s[1] * 0.78 + (s[1] > 100 ? 8 : 0), s[2], 40 + i), i % 2 ? '#ffe066' : '#fff', { sw: 4, hatch: false });
    });
    var ban = shape(wbox(bx - 215, 98, 430, 88, 2.2, 14, 60), '#5f3dc4', { sw: 7 });
    mk(590, 200, 240, 190, trail, ['a-trail']);
    var o = mk(ox - 206, oy - 162, 412, 324, body, ['a-fly', 'a-bob']);
    T(o, ox - 122, oy - 62, 244, 124, d.q, 'ink', qFs(d.q), 34, true);
    mk(ox - 232, oy - 190, 464, 380, sp, ['a-swing']);
    var b = mk(bx - 225, 88, 450, 108, ban, ['a-drop']);
    T(b, bx - 190, 102, 380, 28, d.sent, 'small', 24, 18).style.color = '#e5dbff';
    var nm = T(b, bx - 205, 126, 410, 56, d.atk, 'k', 58, 30); nm.style.color = '#ffe066';
  }

  // ---------------------------------------------------------------- D: parchment scroll spell card
  function D(d) {
    var cx = 480;
    var bodyP = shape(wbox(cx - 166, 160, 332, 214, 3, 18, 55), '#fbe9b7', { sw: 5 }) +
                shape(wbox(cx - 142, 182, 284, 170, 2, 19, 50), 'none', { sw: 3, stroke: '#c9a64b', dash: '12 9', dbl: false });
    var roll = shape(wbox(cx - 190, 360, 380, 44, 2, 22, 60), '#e8c872', { sw: 6 }) +
               shape(blob(cx - 190, 382, 14, 22, 8, 0.05, 5), '#c9a64b', { sw: 5 }) + shape(blob(cx + 190, 382, 14, 22, 8, 0.05, 6), '#c9a64b', { sw: 5 });
    var seal = shape(star(cx + 140, 392, 24, 24, 0.82, 9, 0.04, 3, 0), '#e03131', { sw: 5 });
    var head = shape(wbox(cx - 196, 92, 392, 92, 2.4, 23, 60), '#d6336c', { sw: 7 }) +
               shape(blob(cx - 196, 138, 18, 50, 8, 0.05, 7), '#a61e4d', { sw: 6 }) + shape(blob(cx + 196, 138, 18, 50, 8, 0.05, 8), '#a61e4d', { sw: 6 }) +
               shape(blob(cx - 196, 138, 8, 26, 8, 0.05, 9), '#ffd8a8', { sw: 3, hatch: false }) + shape(blob(cx + 196, 138, 8, 26, 8, 0.05, 10), '#ffd8a8', { sw: 3, hatch: false });
    var tilt = document.createElement('div'); tilt.className = 'box'; tilt.style.cssText = 'left:0;top:0;width:960px;height:428px;transform:rotate(-1.6deg);transform-origin:480px 250px';
    fx.appendChild(tilt); var keep = fx; fx = tilt;
    var body = mk(cx - 190, 160, 380, 222, bodyP, ['a-unroll']);
    mk(cx - 204, 352, 408, 70, roll + seal, ['a-drop']);
    var q = mk(cx - 160, 190, 320, 160, '', ['a-fade']);
    T(q, cx - 150, 192, 300, 156, d.q, 'ink', qFs(d.q) - 4, 34, true);
    var hd = mk(cx - 220, 82, 440, 112, head, ['a-pop', 'a-idle']);
    T(hd, cx - 170, 100, 340, 28, d.sent, 'small', 23, 17).style.color = '#ffe3ec';
    var nm = T(hd, cx - 180, 126, 360, 54, d.atk, 'k', 50, 30); nm.style.color = '#ffe066';
    var seq = document.createElement('div'); seq.className = 'tl';
    seq.style.cssText = 'left:' + (cx + 116) + 'px;top:' + 372 + 'px;width:48px;height:42px;font-size:30px;font-weight:bold;color:#fff';
    seq.textContent = '?'; tilt.appendChild(seq);
    fx = keep;
  }

  // ---------------------------------------------------------------- E: element-themed energy bubble (fire / water / leaf)
  var ELEM = {
    fire: { main: '#ff6b3d', light: '#ffd43b', pale: '#fff0d6', dark: '#c92a2a', ban: '#e8590c', txt: '#fff3bf', icon: '🔥', sp: '#ffd43b' },
    water: { main: '#4dabf7', light: '#99e9f2', pale: '#e3f6ff', dark: '#1864ab', ban: '#1c7ed6', txt: '#e3fafc', icon: '💧', sp: '#e3fafc' },
    leaf: { main: '#51cf66', light: '#c0eb75', pale: '#eefbe3', dark: '#2b8a3e', ban: '#2f9e44', txt: '#f4fce3', icon: '🍃', sp: '#d8f5a2' }
  };
  function E(d) {
    var C0 = ELEM[EL] || ELEM.fire, ox = 470, oy = 286, i;
    var body = shape(blob(ox, oy, 166, 116, 12, 0.025, 41), C0.main, { sw: 7 }) +
               shape(blob(ox, oy, 146, 97, 12, 0.025, 42), C0.pale, { sw: 5 }) +
               '<ellipse cx="' + (ox - 112) + '" cy="' + (oy - 58) + '" rx="28" ry="10" fill="#fff" fill-opacity=".9" transform="rotate(-38 ' + (ox - 112) + ' ' + (oy - 58) + ')"/>' +
               '<ellipse cx="' + (ox + 112) + '" cy="' + (oy + 64) + '" rx="14" ry="6" fill="#fff" fill-opacity=".8" transform="rotate(-38 ' + (ox + 112) + ' ' + (oy + 64) + ')"/>';
    var pts = '';
    for (i = 0; i < 12; i++) {                          // particles around the rim, pointing outward
      var a = -Math.PI / 2 + i / 12 * Math.PI * 2 + 0.15, rx = 182, ry = 124, px = ox + Math.cos(a) * rx, py = oy + Math.sin(a) * ry, ang = a * 180 / Math.PI + 90, s = 16 + (i % 3) * 5, one;
      if (EL === 'fire') one = shape(drop(0, 0, s, 50 + i), C0.main, { sw: 4.5 }) + shape(drop(0, 5, s * 0.5, 70 + i), C0.light, { sw: 0, hatch: false });
      else if (EL === 'water') one = shape(drop(0, 0, s * 0.85, 50 + i), C0.main, { sw: 4.5 }) + '<ellipse cx="' + (-s * 0.25) + '" cy="' + (s * 0.1) + '" rx="' + (s * 0.12) + '" ry="' + (s * 0.22) + '" fill="#fff" fill-opacity=".85"/>';
      else one = shape(leaf(0, 0, s * 0.95, 50 + i), i % 2 ? C0.main : '#8ce99a', { sw: 4.5 }) + line(0, -s * 0.8, 0, s * 0.8, C0.dark, 2.5);
      pts += g('translate(' + f(px) + ' ' + f(py) + ') rotate(' + f(EL === 'water' ? 0 : ang) + ')', one);
    }
    if (EL === 'water') for (i = 0; i < 6; i++) { var a2 = i * 1.1 + 0.4; pts += shape(blob(ox + Math.cos(a2) * 200, oy + Math.sin(a2) * 146, 8 + (i % 3) * 3, 8 + (i % 3) * 3, 7, 0.08, 90 + i), '#fff', { sw: 3, hatch: false, op: 0.7 }); }
    var ban = shape(wbox(ox - 245, 100, 490, 88, 2.2, 44, 60), C0.ban, { sw: 7 }) + shape(blob(ox - 210, 158, 27, 27, 9, 0.04, 81), '#fffdf3', { sw: 4, hatch: false }) + shape(blob(ox + 210, 158, 27, 27, 9, 0.04, 82), '#fffdf3', { sw: 4, hatch: false });
    var o = mk(ox - 180, oy - 130, 360, 260, body, ['a-fly', 'a-bob']);
    T(o, ox - 122, oy - 58, 244, 116, d.q, 'ink', qFs(d.q), 34, true);
    mk(ox - 232, oy - 170, 464, 340, pts, ['a-swing']);
    var b = mk(ox - 255, 90, 510, 110, ban, ['a-drop']);
    T(b, ox - 200, 104, 400, 28, d.sent, 'small', 24, 18).style.color = C0.txt;
    var nm = T(b, ox - 175, 130, 350, 54, d.atk, 'k', 54, 30); nm.style.color = C0.txt;
    var ic = function (x) { var e = document.createElement('div'); e.className = 'tl'; e.style.cssText = 'left:' + (x - b.x) + 'px;top:' + (130 - b.y) + 'px;width:56px;height:56px;font-size:40px;line-height:1'; e.textContent = C0.icon; b.inner.appendChild(e); };
    ic(ox - 238); ic(ox + 182);
  }

  // ---------------------------------------------------------------- F: monster speech bubble + shout burst
  function F(d) {
    var tail = shape(poly([[630, 272], [700, 266], [728, 328]]), '#fff', { sw: 7, hatch: false });
    var body = shape(wbox(330, 134, 420, 142, 3, 61, 50), '#fff', { sw: 7 });
    var patch = '<path d="M636 264 L696 258 L696 286 L636 286Z" fill="#fff"/>';
    var burst = shape(star(470, 126, 176, 56, 0.72, 13, 0.06, 71, 0.1), '#e8416a', { sw: 7 });
    var dots = '';
    var b = mk(300, 60, 460, 290, tail + body + patch + dots, ['a-pop', 'a-beat']);
    T(b, 346, 178, 388, 64, d.q, 'ink', qFs(d.q) - 2, 32, true);
    var s = mk(280, 64, 380, 130, burst, ['a-pop', 'a-idle']);
    var nm = T(s, 330, 100, 280, 52, d.atk, 'k', 46, 28); nm.style.color = '#ffe066';
    T(b, 346, 238, 388, 32, d.sent, 'small ink', 23, 17).style.opacity = '.8';
  }

  // ---------------------------------------------------------------- G (v2): C + E merged. Element orb + comet trail, banner = name + word-problem sentence, orb = ONE-line equation only
  var EL7 = {
    fire:      { main: '#ff6b3d', light: '#ffd43b', ring: '#ffd43b', pale: '#fff4e0', ban: '#c2410c', txt: '#fff3bf', nm: '#ffe066', icon: '🔥', trail: ['#ff6b3d', '#ffd43b', '#e8590c'], atk: 'Lưỡi Lửa' },
    water:     { main: '#4dabf7', light: '#99e9f2', ring: '#d0ebff', pale: '#e7f5ff', ban: '#1864ab', txt: '#e3fafc', nm: '#fff', icon: '💧', trail: ['#4dabf7', '#99e9f2', '#1c7ed6'], atk: 'Vòi Rồng Nước' },
    leaf:      { main: '#51cf66', light: '#c0eb75', ring: '#c0eb75', pale: '#f1fbe6', ban: '#2b8a3e', txt: '#f4fce3', nm: '#fff', icon: '🍃', trail: ['#51cf66', '#c0eb75', '#2f9e44'], atk: 'Mưa Lá Sắc' },
    ice:       { main: '#66d9e8', light: '#e3fafc', ring: '#ffffff', pale: '#eafcff', ban: '#0b7285', txt: '#e3fafc', nm: '#fff', icon: '❄️', trail: ['#66d9e8', '#e3fafc', '#3bc9db'], atk: 'Bão Tuyết Băng' },
    dark:      { main: '#5f3dc4', light: '#9775fa', ring: '#9775fa', pale: '#ece6fa', ban: '#2f2354', txt: '#e5dbff', nm: '#e5dbff', icon: '🌙', trail: ['#5f3dc4', '#2b1a4a', '#9775fa'], atk: 'Bóng Đêm Nuốt Chửng' },
    poison:    { main: '#94d82d', light: '#d8f5a2', ring: '#be4bdb', pale: '#f4fbe4', ban: '#7b2cbf', txt: '#f3d9fa', nm: '#d8f5a2', icon: '☠️', trail: ['#94d82d', '#be4bdb', '#69a81a'], atk: 'Bom Khói Độc' },
    lightning: { main: '#ffd43b', light: '#fff3bf', ring: '#ffffff', pale: '#fffbe6', ban: '#364fc7', txt: '#ffe066', nm: '#ffe066', icon: '⚡', trail: ['#ffd43b', '#fff3bf', '#fab005'], atk: 'Tia Sét Xẹt Xẹt' }
  };
  /** Split one real MathGen text into {words (banner sentence), eq (orb)}. See report for the rule. */
  var U = 'km/h|m/s|cm²|dm²|km²|m²|cm³|dm³|m³|mm|cm|dm|km|kg|ha|ml|giờ|phút|giây|ngày|năm|tháng|tuần|%|m|g|l';
  var UNIT_RE = new RegExp('(?<![\\p{L}\\d])(?:' + U + ')(?![\\p{L}])', 'giu');
  var TAIL_RE = new RegExp('^(.*?)[\\s.,:;]*((?:\\p{L}{1,2}\\s*)?[=?][\\s\\d.,/+\\-−×:÷()=?%²³]*(?:' + U + ')?\\s*)$', 'u');
  var EQ_MAX = 26;
  function splitQ(t, unit) {
    t = t.trim();
    var fallback = { words: t, eq: '?' + (unit ? ' ' + unit : '') };
    var bare = t.replace(UNIT_RE, ' ').replace(/(?<!\p{L})\p{L}(?!\p{L})/gu, ' ');   // units + one-letter variables (S, V, s, t, v) are maths, not words
    if (!/\p{L}/u.test(bare)) return t.length <= EQ_MAX ? { words: '', eq: t } : fallback;
    var m = TAIL_RE.exec(t);
    if (m && m[1].trim() && m[2].trim().length <= EQ_MAX) return { words: m[1].trim(), eq: m[2].trim() };
    return fallback;
  }

  // element particles (centred on 0,0, size s)
  function snow(s, seed) {
    var d = '', r = rng(seed);
    for (var a = 0; a < 3; a++) {
      var an = a * Math.PI / 3 + r() * 0.2, c = Math.cos(an), sn = Math.sin(an);
      d += 'M' + f(-c * s) + ' ' + f(-sn * s) + 'L' + f(c * s) + ' ' + f(sn * s);
      [-0.55, 0.55].forEach(function (p) {
        [-1, 1].forEach(function (side) {
          var bx = c * s * p, by = sn * s * p, ba = an + side * 0.8 + (p < 0 ? Math.PI : 0);
          d += 'M' + f(bx) + ' ' + f(by) + 'L' + f(bx + Math.cos(ba) * s * 0.36) + ' ' + f(by + Math.sin(ba) * s * 0.36);
        });
      });
    }
    return '<path d="' + d + '" stroke="' + INK + '" stroke-width="8" stroke-linecap="round" fill="none"/><path d="' + d + '" stroke="#fff" stroke-width="3.6" stroke-linecap="round" fill="none"/>';
  }
  function shard(s, seed, col) { return shape(poly([[0, -1.7 * s], [0.5 * s, -0.1 * s], [0.12 * s, 1.6 * s], [-0.5 * s, 0.1 * s]]), col, { sw: 4.5 }); }
  function wisp(s, seed, col) { return shape(swoosh(-s * 1.3, s * 0.3, s * 1.3, -s * 0.5, s * 1.0, seed), col, { sw: 4.5 }); }
  function eye(s) { return shape(blob(0, 0, 1.15 * s, 0.78 * s, 8, 0.03, 5), '#fff', { sw: 4, hatch: false }) + '<circle cx="' + f(s * 0.1) + '" cy="0" r="' + f(s * 0.42) + '" fill="#be4bdb" stroke="' + INK + '" stroke-width="3"/><circle cx="' + f(s * 0.2) + '" cy="' + f(-s * 0.12) + '" r="' + f(s * 0.14) + '" fill="#fff"/>'; }
  function bolt(s, col) { return shape(poly([[0.3 * s, -1.6 * s], [-0.6 * s, 0.15 * s], [-0.05 * s, 0.15 * s], [-0.35 * s, 1.6 * s], [0.62 * s, -0.35 * s], [0.06 * s, -0.35 * s]]), col, { sw: 4.5, hatch: false }); }
  function bub(s, col, seed) { return shape(blob(0, 0, s, s, 9, 0.05, seed), col, { sw: 4, hatch: false }) + '<ellipse cx="' + f(-s * 0.35) + '" cy="' + f(-s * 0.38) + '" rx="' + f(s * 0.22) + '" ry="' + f(s * 0.12) + '" fill="#fff" fill-opacity=".85" transform="rotate(-35 ' + f(-s * 0.35) + ' ' + f(-s * 0.38) + ')"/>'; }
  function particle(el, i, s, C0) {
    var m = i % 3;
    switch (el) {
      case 'fire': return { g: shape(drop(0, 0, s, 50 + i), C0.main, { sw: 4.5 }) + shape(drop(0, 5, s * 0.5, 70 + i), C0.light, { sw: 0, hatch: false }), rot: true };
      case 'water': return { g: m === 1 ? bub(s * 0.7, '#e7f5ff', 60 + i) : shape(drop(0, 0, s * 0.85, 50 + i), C0.main, { sw: 4.5 }) + '<ellipse cx="' + f(-s * 0.25) + '" cy="' + f(s * 0.1) + '" rx="' + f(s * 0.12) + '" ry="' + f(s * 0.22) + '" fill="#fff" fill-opacity=".85"/>', rot: false };
      case 'leaf': return { g: shape(leaf(0, 0, s * 0.95, 50 + i), i % 2 ? C0.main : '#8ce99a', { sw: 4.5 }) + line(0, f(-s * 0.8), 0, f(s * 0.8), '#2b8a3e', 2.5), rot: true };
      case 'ice': return m === 1 ? { g: shard(s * 0.8, i, '#a5f3fc'), rot: true } : { g: snow(s * 0.9, 40 + i), rot: false };
      case 'dark': return m === 0 ? { g: wisp(s * 0.9, 30 + i, i % 2 ? '#5f3dc4' : '#2b1a4a'), rot: true } : m === 1 ? { g: eye(s * 0.62), rot: false } : { g: shape(spark(0, 0, s * 0.8, 9 + i), '#e5dbff', { sw: 4, hatch: false }), rot: false };
      case 'poison': return m === 1 ? { g: g('rotate(180)', shape(drop(0, 0, s * 0.8, 50 + i), '#be4bdb', { sw: 4.5 })), rot: false } : { g: bub(s * 0.72, m === 0 ? '#94d82d' : '#da77f2', 60 + i), rot: false };
      default: return m === 2 ? { g: shape(spark(0, 0, s * 0.8, 9 + i), '#fff', { sw: 4, hatch: false }), rot: false } : { g: bolt(s * 0.9, i % 2 ? '#ffd43b' : '#fff3bf'), rot: true };
    }
  }

  // ---- v2 additions: urgency ring, spotlight, shatter shards, outcome beats (hit / wrong / dodge) ----
  var URG = P.get('urg') || '100';                 // '100' calm, '70', '15' = share of the time limit left
  var SPOT = P.get('spot') !== '0';
  var OUT = P.get('outcome') || '';                // hit | wrong | dodge  (clicks the real keypad so the real hero/monster fx run)
  var SPD = parseFloat(P.get('speed')) || 1;       // game clock speed (debug param of game.js); overlay animations use the same playbackRate
  var AT = P.has('at') ? parseFloat(P.get('at')) : null;   // outcome strips: freeze at this many seconds after the answer
  var AN = [];
  var COMPOSE = false;   // hero stand-in layer active (strips with ?at= and the live preview)
  var PLAY = P.get('play');
  COMPOSE = AT !== null || !!PLAY;                        // loop | hit | wrong | dodge : live preview (reloads to start the next outcome)
  var HERO = { x: 268, y: 298 };
  // encouragement line above the answer box (pool approved by the user -> move to js/story.js Story.ui)
  var HINTS = ['Bình tĩnh, bạn làm được mà!', 'Mỗi đáp án đúng là một đòn tấn công!', 'Sức mạnh nằm trong phép tính!', 'Nhanh tay, chiến thắng đang gần!', 'Cố lên, bạn đang làm rất tốt!',
    'Đừng bỏ cuộc, anh hùng!', 'Tin vào bản thân nhé, bạn mạnh lắm!', 'Cố lên! Quái vật đang run sợ rồi!', 'Từng bước một, bạn sẽ thắng!', 'Cả vương quốc đang cổ vũ bạn!'];
  var HINT_WRONG = 'Sai cũng không sao, thử lại nào!', HINT_LOW = 'Nhanh lên, sắp hết giờ rồi! ⏳';
  var hintNormal = '';
  function pickHint() {      // random, never the same line twice in a row (last index kept in localStorage)
    var last = -1; try { last = parseInt(localStorage.getItem('skillfx.hint') || '-1', 10); } catch (e) { /* storage blocked */ }
    var n = P.has('hint') ? parseInt(P.get('hint'), 10) % HINTS.length : 0;
    if (!P.has('hint')) { do { n = Math.floor(Math.random() * HINTS.length); } while (n === last); }
    try { localStorage.setItem('skillfx.hint', String(n)); } catch (e) { /* storage blocked */ }
    return HINTS[n];
  }
  var URGS = { '100': { col: '', pd: 2.4, sd: 4.6, red: 0 }, '70': { col: '#ffd43b', pd: 1.3, sd: 2.4, red: 0 }, '15': { col: '#ff3b30', pd: 0.45, sd: 0.85, red: 1 } };
  var ST = {};   // handles to the live layers

  function buildUrg(grp, C0, ox, oy, rx, ry, state) {
    var u = URGS[state] || URGS['100'], col = u.col || (C0.ring === '#ffffff' ? '#ffffff' : C0.ring), keep = fx, els = [];
    [].slice.call(grp.querySelectorAll('.urg')).forEach(function (e) { e.remove(); });
    fx = grp;
    function add(b) { b.root.classList.add('urg'); els.push(b.root); return b; }
    var big = 2 * (Math.max(rx, ry) + 40);
    // pulsing glow rings (pre-drawn ellipses; only scale + opacity animate)
    var ringSvg = function (w, op) { return '<ellipse cx="' + ox + '" cy="' + oy + '" rx="' + (rx + 10) + '" ry="' + (ry + 8) + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-opacity="' + op + '"/>'; };
    var r1 = add(mk(ox - rx - 60, oy - ry - 50, 2 * rx + 120, 2 * ry + 100, ringSvg(18, 0.7), ['a-urg'])); r1.inner.style.setProperty('--pd', u.pd + 's');
    var r2 = add(mk(ox - rx - 60, oy - ry - 50, 2 * rx + 120, 2 * ry + 100, ringSvg(5, 0.95), ['a-urg'])); r2.inner.style.setProperty('--pd', u.pd + 's'); r2.inner.style.animationDelay = (-u.pd / 2) + 's';
    if (u.red) {                                    // red rim blink (urgent only)
      var rr = add(mk(ox - rx - 30, oy - ry - 30, 2 * rx + 60, 2 * ry + 60, '<ellipse cx="' + ox + '" cy="' + oy + '" rx="' + (rx - 3) + '" ry="' + (ry - 3) + '" fill="none" stroke="#ff3b30" stroke-width="9" stroke-opacity=".85"/>', ['a-blink']));
      rr.inner.style.setProperty('--pd', u.pd + 's');
    }
    // light streak running round the rim: a circle layer squashed to the orb's ellipse by a STATIC parent scale; the child just rotates
    var R = 100, sx = (rx - 6) / R, sy = (ry - 6) / R;
    var wrap = document.createElement('div'); wrap.className = 'box urg'; wrap.style.cssText = 'left:' + (ox - R - 20) + 'px;top:' + (oy - R - 20) + 'px;width:' + (2 * R + 40) + 'px;height:' + (2 * R + 40) + 'px;transform:scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')';
    var sp = document.createElement('div'); sp.className = 'box a-spin'; sp.style.cssText = 'left:0;top:0;width:100%;height:100%'; sp.style.setProperty('--sd', u.sd + 's');
    var c = R + 20, arc = 2 * Math.PI * R;
    sp.innerHTML = '<svg width="' + (2 * R + 40) + '" height="' + (2 * R + 40) + '" viewBox="0 0 ' + (2 * R + 40) + ' ' + (2 * R + 40) + '">' +
      '<circle cx="' + c + '" cy="' + c + '" r="' + R + '" fill="none" stroke="' + (u.col || C0.light) + '" stroke-width="20" stroke-linecap="round" stroke-dasharray="' + (arc * 0.2) + ' ' + arc + '" stroke-opacity=".55"/>' +
      '<circle cx="' + c + '" cy="' + c + '" r="' + R + '" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + (arc * 0.1) + ' ' + arc + '" transform="rotate(' + (0.1 * 360) + ' ' + c + ' ' + c + ')"/>' +
      '<circle cx="' + (c + R * Math.cos(0.2 * Math.PI * 2)) + '" cy="' + (c + R * Math.sin(0.2 * Math.PI * 2)) + '" r="10" fill="#fff"/></svg>';
    wrap.appendChild(sp); grp.appendChild(wrap); els.push(wrap);
    fx = keep;
    return els;
  }
  var timerTxt = null;
  new MutationObserver(function () { var tx = document.getElementById('bt-time'); if (timerTxt && tx && tx.textContent !== timerTxt) tx.textContent = timerTxt; }).observe(document.body, { subtree: true, childList: true, characterData: true });
  function setTimerUi(frac) {   // the game rewrites the bar every frame, so a body class + !important CSS holds it
    document.body.classList.remove('urg-70', 'urg-15');
    var pct = Math.round(frac * 100); if (pct === 70 || pct === 15) document.body.classList.add('urg-' + pct);
    timerTxt = Math.round(40 * frac) + ' giây';
    var hn = document.getElementById('fxhint'); if (hn) hn.textContent = pct <= 20 ? HINT_LOW : (hintNormal || hn.textContent);
    var tx = document.getElementById('bt-time'); if (tx) tx.textContent = timerTxt;
  }
  function makeShards(C0, ox, oy, rx, ry) {
    var r = rng(77), cols = [C0.main, C0.light, C0.pale, C0.ring === '#ffffff' ? C0.light : C0.ring, C0.main, C0.light], out = [], i;
    for (i = 0; i < 11; i++) {
      var s = 30 + r() * 34, a = (i / 11) * Math.PI * 2 + r() * 0.5, k = 0.5 + r() * 0.6;
      var d = poly([[0, -s * 0.6], [s * 0.55, s * 0.4], [-s * 0.35, s * 0.55]].map(function (p) { return [p[0] + (r() - 0.5) * 8, p[1] + (r() - 0.5) * 8]; }));
      var b = mk(ox - s, oy - s, 2 * s, 2 * s, g('translate(' + ox + ' ' + oy + ')', shape(d, cols[i % cols.length], { sw: 4.5 })), []);
      b.root.style.opacity = 0;
      out.push({ el: b.root, vx: Math.cos(a) * (190 + r() * 160) * (rx / 200) + 40, vy: Math.sin(a) * (130 + r() * 110) * (ry / 120) - 30, rot: (r() - 0.5) * 560, k: k });
    }
    return out;
  }
  function crackSvg(ox, oy, rx, ry) {
    var d = 'M' + (ox - 6) + ' ' + (oy - ry + 10) + 'L' + (ox + 22) + ' ' + (oy - ry * 0.5) + 'L' + (ox - 10) + ' ' + (oy - 6) + 'L' + (ox + 26) + ' ' + (oy + ry * 0.45) + 'L' + (ox + 4) + ' ' + (oy + ry - 8) +
            'M' + (ox - 10) + ' ' + (oy - 6) + 'L' + (ox - rx * 0.55) + ' ' + (oy - ry * 0.3) + 'M' + (ox + 22) + ' ' + (oy - ry * 0.5) + 'L' + (ox + rx * 0.5) + ' ' + (oy - ry * 0.7) + 'M' + (ox + 26) + ' ' + (oy + ry * 0.45) + 'L' + (ox + rx * 0.6) + ' ' + (oy + ry * 0.2);
    return '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  function an(el, kfs, dur, delay, easing, fill) { var a = el.animate(kfs, { duration: dur, delay: delay || 0, fill: fill || 'both', easing: easing || 'linear' }); a.playbackRate = SPD; AN.push(a); return a; }


  /** compose mode (strips for wrong / dodge): the real hero sprite is cut out of a real screenshot (tools/skillfx-assets) and moved with the SAME numbers as render-worker.js applyFx */
  function buildHeroLayer() {
    var bt = document.getElementById('battle');
    var PX = 180, PY = 120, PW = 400, PH = 305;          // patch = clean backdrop over the hero's whole dash path (hides the real hero + its swoosh)
    var box = document.createElement('div'); box.className = 'box'; box.id = 'herobox'; box.style.cssText = 'position:absolute;left:' + PX + 'px;top:' + PY + 'px;width:' + PW + 'px;height:' + PH + 'px;pointer-events:none';
    var spr = function (cls) { return '<div class="' + cls + '" style="position:absolute;left:0;top:' + (cls === 'hs' ? 50 : 0) + 'px;width:180px;height:255px;transform-origin:88px 160px">' +
      '<img class="hg" src="tools/skillfx-assets/hero_glow.png" style="position:absolute;left:0;top:0;width:100%;height:100%;opacity:0">' +
      '<img src="tools/skillfx-assets/hero_body.png" style="position:absolute;left:0;top:0;width:100%;height:100%"><img class="wp" src="tools/skillfx-assets/hero_weapon.png" style="position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:126px 196px"><img class="hr" src="tools/skillfx-assets/hero_red.png" style="position:absolute;left:0;top:0;width:100%;height:100%;opacity:0"></div>'; };
    box.innerHTML = '<img src="tools/skillfx-assets/hero_patch.png" style="position:absolute;left:0;top:0;width:100%;height:100%">' + spr('hs');
    bt.insertBefore(box, bt.firstChild);
    // top copy (above dim + orb): own element in the fx layer at the sprite's absolute position (180,170)
    var top = document.createElement('div'); top.className = 'box'; top.style.cssText = 'left:180px;top:170px;width:180px;height:255px;opacity:0;pointer-events:none';
    top.innerHTML = spr('hs2').replace('top:0px', 'top:0px');
    ST.fxroot.appendChild(top);
    return { hs: box.querySelector('.hs'), hr: box.querySelector('.hr'), hs2: top.querySelector('.hs2'), top: top, glow: top.querySelector('.hg'), wp2: top.querySelector('.wp') };
  }
  /** crescent slash trail: tapered band along a quadratic curve, white core + ink outline + element colour underlay */
  function bezBand(p0, p1, p2, w, seed, n) {
    var r = rng(seed), L = [], R2 = [], i;
    n = n || 12;
    for (i = 0; i <= n; i++) {
      var t = i / n, x = (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], y = (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1];
      var dx = 2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]), dy = 2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), l = Math.sqrt(dx * dx + dy * dy) || 1;
      var th = w * Math.pow(Math.sin(Math.PI * t), 0.8) * (0.5 + 0.5 * t) / 2 + 1, nx = -dy / l, ny = dx / l;
      L.push([x + nx * th + (r() - 0.5) * 3, y + ny * th + (r() - 0.5) * 3]); R2.push([x - nx * th + (r() - 0.5) * 3, y - ny * th + (r() - 0.5) * 3]);
    }
    return smooth(L.concat(R2.reverse()));
  }
  function slashLayer(bx, by, bw, bh, p0, p1, p2, w, col, seed) {
    var d = bezBand(p0, p1, p2, w, seed), d2 = bezBand(p0, p1, p2, w * 1.9, seed + 1);
    var l = mk(bx, by, bw, bh, '<path d="' + d2 + '" fill="' + col + '" fill-opacity=".55"/><path d="' + d + '" fill="#fff" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/>', []);
    l.root.style.opacity = 0; return l.root;
  }
  function popAt(x, y, text, col, at, size) {
    var e = document.createElement('div'); e.className = 'tl'; e.textContent = text;
    e.style.cssText = 'left:' + (x - 120) + 'px;top:' + (y - 40) + 'px;width:240px;height:80px;font-weight:bold;font-size:' + (size || 64) + 'px;color:' + col + ';-webkit-text-stroke:0.2em ' + INK + ';paint-order:stroke fill;opacity:0;font-family:var(--font);pointer-events:none;z-index:5';
    ST.fxroot.appendChild(e);
    an(e, [{ opacity: 0, transform: 'translateY(10px) scale(.5)' }, { opacity: 1, transform: 'translateY(-14px) scale(1.15)', offset: 0.25 }, { opacity: 1, transform: 'translateY(-44px) scale(1)', offset: 0.75 }, { opacity: 0, transform: 'translateY(-60px) scale(1)' }], 900, at);
  }

  /** all outcome timelines, times in ms of game time counted from the moment the answer is submitted */
  function runOutcome(kind, C0) {
    var o = ST, hx = HERO.x - o.ox, hy = HERO.y - o.oy;
    var urgOff = function () { o.grp.querySelectorAll('.urg').forEach(function (e) { an(e, [{ opacity: 1 }, { opacity: 0 }], 90, 0); }); };
    var shake = function (at, amp) { an(o.body, [{ transform: 'translateX(0)' }, { transform: 'translateX(' + (-amp) + 'px)' }, { transform: 'translateX(' + amp + 'px)' }, { transform: 'translateX(' + (-amp * 0.6) + 'px)' }, { transform: 'translateX(0)' }], 260, at); };
    var exit = function (at) { an(o.banner, [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-34px)', opacity: 0 }], 320, at); if (o.dim) an(o.dim, [{ opacity: 1 }, { opacity: 0 }], 380, at); };
    var burst = function (at, x, y, col) {
      var st = mk(x - 90, y - 80, 180, 160, g('translate(' + x + ' ' + y + ')', shape(star(0, 0, 70, 62, 0.45, 9, 0.06, 5, 0.2), col, { sw: 5 }) + shape(star(0, 0, 36, 32, 0.5, 8, 0.06, 6, 0.5), '#fff', { sw: 3, hatch: false })), []);
      st.root.style.opacity = 0;
      an(st.root, [{ opacity: 1, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1.15)', offset: 0.35 }, { opacity: 0, transform: 'scale(1.3)' }], 420, at, 'linear', 'forwards');
    };
    urgOff();
    var hero = COMPOSE ? buildHeroLayer() : null;
    if (hero && kind !== 'hit') hero.top.remove();
    if (kind === 'hit') {
      // ---- correct answer = 2-move combo, ms after the answer is submitted (hit-stop pause in the middle). ONE weapon chain, crescents ride on the weapon-head arc:
      //   0-140     hero -> TOP layer (lit, crayon glow), stays on the ground at home; weapon appears LOW (head down-forward, grip at the hand); banner leaves; orb cracks at 190
      //   140-360   UP-swing: weapon rotates about the hand 138 -> -5 deg (ease in-out) along a bow arc; crescent #1 sweeps WITH the head; orb shatters at 240 when the arc crosses it
      //   360-620   HOLD (hit-stop ~260): weapon high overhead, hero STILL, shards keep flying; crescent fades 360-470
      //   620-1140  the game's EXISTING forward lunge (dx: 0 -> -14 @ +180 -> 250 @ +360 -> hold to +520 -> 0 @ +900), no jump; weapon cocks to -20 (880)
      //   900-980   DOWN-chop: weapon -20 -> +105 (ease-in) along the mirrored bow arc; crescent #2 sweeps with the head; IMPACT 980 (= lunge +360: flash, knockback, damage number)
      //   980-1520  recoil, hero returns (1480 back to its normal layer), dim fades 1400-1800
      var IMP = 980, TL = 620, SW = 1.25;                                    // weapon scale (a bit bigger = more readable arc)
      var HP = { x: 306, y: 366 };                                 // hand pivot in scene px with the hero at home (sprite origin 180,170 + local 126,196)
      var UP = { tx: 0, ty: 0 }, CH = { tx: 250, ty: 0 };          // hero offsets: home during the up-swing, +250 (existing lunge reach) at the chop
      var PHI0 = -100.9, RR = 111 * SW;                            // direction of the idle weapon head (deg) and its length from the pivot
      var ease = function (u) { return u * u * (3 - 2 * u); }, easeIn = function (u) { return u * u; };
      var NS = 12, seg = function (t0, t1, th0, th1, fn) { var out = [], i; for (i = 0; i <= NS; i++) { var u = i / NS; out.push({ t: t0 + (t1 - t0) * u, th: th0 + (th1 - th0) * fn(u) }); } return out; };
      var upSeg = seg(140, 360, 125, -5, ease), chSeg = seg(900, 980, -20, 105, easeIn);
      var shatterAt = 225;
      an(o.trail, [{ opacity: 1 }, { opacity: 0 }], 120, 80);
      shake(60, 4);
      an(o.crack, [{ opacity: 0 }, { opacity: 1 }], 1, 180);
      an(o.grp, [{ opacity: 1 }, { opacity: 0 }], 1, shatterAt);
      an(o.ring, [{ opacity: 0.9, transform: 'scale(.35)' }, { opacity: 0, transform: 'scale(1.7)' }], 460, shatterAt);
      o.shards.forEach(function (s) {
        an(s.el, [{ opacity: 1, transform: 'translate(0,0) rotate(0) scale(.7)' }, { opacity: 1, transform: 'translate(' + s.vx * 0.55 + 'px,' + (s.vy * 0.55) + 'px) rotate(' + s.rot * 0.5 + 'deg) scale(1)', offset: 0.4 }, { opacity: 0, transform: 'translate(' + s.vx + 'px,' + (s.vy + 150 * s.k) + 'px) rotate(' + s.rot + 'deg) scale(.9)' }], 720, shatterAt, 'ease-out');
      });
      an(o.banner, [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-34px)', opacity: 0 }], 280, 0);
      if (o.dim) an(o.dim, [{ opacity: 1 }, { opacity: 1, offset: 0.78 }, { opacity: 0 }], 1800, 0);
      // crescent = ONE asset (same shape/style): arc band on the head's circle, pointed tip = the weapon head, tail trails behind. The chop copy is the mirror image.
      var crescent = function (px, py, tipPhi, dir, seed) {
        // thick at the LEADING end (where the weapon head / the hit is), thin tail trailing behind; small speed lines along the cut direction (down for the chop, up for the up-swing)
        var r = rng(seed), n = 18, W = 54, Rr = RR + 6, trail = 130, L = [], R2 = [], i, lines = '';
        for (i = 0; i <= n; i++) {
          var sN = i / n, ang = (tipPhi + dir * trail * sN) * Math.PI / 180, w = W * Math.pow(1 - sN, 1.15) * Math.min(1, (sN + 0.015) / 0.09);
          L.push([px + Math.cos(ang) * (Rr + w * 0.6) + (r() - 0.5) * 2, py + Math.sin(ang) * (Rr + w * 0.6) + (r() - 0.5) * 2]);
          R2.push([px + Math.cos(ang) * (Rr - w * 0.4), py + Math.sin(ang) * (Rr - w * 0.4)]);
        }
        var d = smooth(L.concat(R2.reverse()));
        for (i = 0; i < 4; i++) {
          var a2 = (tipPhi + dir * trail * (0.12 + 0.19 * i)) * Math.PI / 180, bx = px + Math.cos(a2) * (Rr + 44 + (i % 2) * 10), by = py + Math.sin(a2) * (Rr + 44 + (i % 2) * 10), vy = dir > 0 ? -34 : 34;
          lines += '<path d="M' + f(bx) + ' ' + f(by) + 'L' + f(bx) + ' ' + f(by + vy) + '" stroke="' + INK + '" stroke-width="8" stroke-linecap="round"/><path d="M' + f(bx) + ' ' + f(by) + 'L' + f(bx) + ' ' + f(by + vy) + '" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>';
        }
        var l = mk(px - 220, py - 220, 440, 440, lines + '<path d="' + d + '" fill="' + (dir > 0 ? C0.light : '#ffd43b') + '" fill-opacity=".55" stroke="none" transform="translate(' + px + ' ' + py + ') scale(1.14) translate(' + (-px) + ' ' + (-py) + ')"/><path d="' + d + '" fill="#fff" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/>', []);
        l.root.style.opacity = 0; l.root.style.transformOrigin = '220px 220px'; return l.root;
      };
      var pvU = { x: HP.x + UP.tx, y: HP.y + UP.ty }, pvC = { x: HP.x + CH.tx, y: HP.y + CH.ty };
      var tipU = PHI0 + -5, tipC = PHI0 + 105;                    // head direction at the END of each swing
      var cu = crescent(pvU.x, pvU.y, tipU, +1, 11), cc = crescent(pvC.x, pvC.y, tipC, -1, 11);
      var dxAt = function (t) { return t < TL ? 0 : t < TL + 180 ? -14 * (t - TL) / 180 : t < TL + 360 ? -14 + 264 * (t - TL - 180) / 180 : t < TL + 520 ? 250 : Math.max(0, 250 * (1 - (t - TL - 520) / 380)); };
      var ccw = document.createElement('div'); ccw.className = 'box'; ccw.style.cssText = 'left:0;top:0;width:960px;height:428px'; ST.fxroot.appendChild(ccw); ccw.appendChild(cc);
      // sweep: rotate the whole crescent about the pivot by (weapon angle - final angle) so its tip stays on the head
      an(cu, [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.0001 }, { opacity: 1, offset: 0.28 }, { opacity: 1, offset: 0.66 }, { opacity: 0, offset: 1 }], 330, 140);
      an(cu, upSeg.map(function (q) { return { transform: 'rotate(' + (q.th + 5) + 'deg)', offset: (q.t - 140) / 220 }; }), 220, 140);
      an(cc, [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.0001 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 1 }], 220, 900);
      an(cc, chSeg.map(function (q) { return { transform: 'rotate(' + (q.th - 105) + 'deg)', offset: (q.t - 900) / 80 }; }), 80, 900);
      an(ccw, chSeg.map(function (q) { return { transform: 'translateX(' + (dxAt(q.t) - 250) + 'px)', offset: (q.t - 900) / 80 }; }), 80, 900);
      // the rotation origin of each crescent layer = its pivot (layer is centred on the pivot)
      if (hero) {
        var T0 = 1520, hpk = function (ms, x, y, r) { return { transform: 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg)', offset: ms / T0 }; };
        an(hero.hs2, [hpk(0, 0, 0, 0), hpk(TL, 0, 0, 0), hpk(TL + 180, -14, 0, -2), hpk(TL + 360, 250, 0, 2), hpk(TL + 520, 250, 0, 2), hpk(TL + 900, 0, 0, 0)], T0, 0, 'linear');
        an(hero.hs, [{ opacity: 0 }, { opacity: 0, offset: 0.96 }, { opacity: 1 }], T0 + 40, 0);
        an(hero.top, [{ opacity: 1 }, { opacity: 1, offset: 0.96 }, { opacity: 0 }], T0 + 40, 0);
        an(hero.glow, [{ opacity: 0, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1.03)', offset: 0.07 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], T0, 0);
        // weapon: appears LOW -> up-swing (sampled, ease in-out) -> held overhead with a tiny tremble -> cocked back during the lunge wind-up -> chop (ease-in) -> recoil -> idle
        var wf = [], add = function (ms, th, sc) { wf.push({ transform: 'rotate(' + th + 'deg) scale(' + sc + ')', offset: ms / T0 }); };
        add(0, 125, SW); add(100, 129, SW); upSeg.forEach(function (q) { add(q.t, q.th, SW); });
        add(440, -3, SW); add(520, -8, SW); add(600, -5, SW); add(TL, -5, SW); add(880, -20, SW);
        chSeg.forEach(function (q) { add(q.t, q.th, SW); });
        add(1100, 96, SW); add(1520, 0, 1);
        wf = wf.filter(function (k, i) { return i === 0 || k.offset > wf[i - 1].offset; });
        an(hero.wp2, wf, T0, 0, 'linear');
        popAt(HERO.x + 440, HERO.y - 150, '-8', '#ffd43b', IMP + 30);
        burst(IMP, 690, 300, '#ffd43b');
      }
    } else if (kind === 'wrong') {
      shake(0, 6); shake(710, 6);
      an(o.flash, [{ opacity: 0 }, { opacity: 0.8 }, { opacity: 0 }], 300, 0);
      var L = 1250;                                                   // enemyAttack fx starts at 1.15 s (after the hero's missed swing); orb leaves 100 ms into it
      an(o.trail, [{ opacity: 1 }, { opacity: 0 }], 200, L);
      an(o.grp, [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + hx + 'px,' + hy + 'px) scale(.42)', opacity: 1, offset: 0.97 }, { transform: 'translate(' + hx + 'px,' + hy + 'px) scale(.3)', opacity: 0 }], 260, L, 'cubic-bezier(.55,0,.9,.55)');
      burst(L + 250, HERO.x + 10, HERO.y - 10, '#ff6b6b');
      exit(L + 140);
      if (hero) {   // enemyAttack numbers from render-worker: hit at a=.36, shake 12px, knockback 14px, red flash .7 for .3 s
        var E0 = 1150;
        an(hero.hs, [{ transform: 'translateX(0)' }, { transform: 'translateX(0)', offset: 0.36 / 0.9 }, { transform: 'translateX(6px)', offset: 0.38 / 0.9 }, { transform: 'translateX(-18px)', offset: 0.41 / 0.9 }, { transform: 'translateX(-8px)', offset: 0.45 / 0.9 }, { transform: 'translateX(-16px)', offset: 0.5 / 0.9 }, { transform: 'translateX(-9px)', offset: 0.6 / 0.9 }, { transform: 'translateX(0)' }], 900, E0);
        an(hero.hr, [{ opacity: 0 }, { opacity: 0, offset: 0.36 / 0.9 }, { opacity: 0.7, offset: 0.37 / 0.9 }, { opacity: 0, offset: 0.66 / 0.9 }, { opacity: 0 }], 900, E0);
        popAt(HERO.x, HERO.y - 105, '-9', '#ff4d4d', E0 + 370);
      }
    } else if (kind === 'dodge') {
      var D = 450;                                                    // dodge fx starts at 0.35 s; orb leaves 100 ms into it, passes UNDER the hero's jump and fizzles
      an(o.trail, [{ opacity: 1 }, { opacity: 0 }], 200, D);
      an(o.grp, [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + hx + 'px,' + (hy + 70) + 'px) scale(.45)', opacity: 1, offset: 0.5 }, { transform: 'translate(' + (-o.ox + 40) + 'px,' + (hy + 120) + 'px) scale(.2)', opacity: 0.9, offset: 0.93 }, { transform: 'translate(' + (-o.ox + 30) + 'px,' + (hy + 125) + 'px) scale(.1)', opacity: 0 }], 540, D, 'cubic-bezier(.45,0,.8,.6)');
      var px = 60, py = HERO.y + 90, fz = mk(px - 70, py - 60, 140, 120, g('translate(' + px + ' ' + py + ')', shape(star(0, 0, 40, 36, 0.4, 6, 0.08, 3, 0.1), C0.light, { sw: 4 }) + shape(spark(24, -26, 16, 4), '#fff', { sw: 3, hatch: false }) + shape(spark(-26, 22, 12, 5), C0.main, { sw: 3, hatch: false })), []);
      fz.root.style.opacity = 0;
      an(fz.root, [{ opacity: 1, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.1)', offset: 0.4 }, { opacity: 0, transform: 'scale(.8)' }], 400, D + 520, 'linear', 'forwards');
      exit(D + 300);
      if (hero) {   // dodge numbers from render-worker: jump back 90 px / up 70 px, tilt .5 rad between a=.26 and .42, back home by .8
        var dd = function (a, x, y, r) { return { transform: 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg)', offset: a / 0.8 }; };
        var kf2 = [dd(0, 0, 0, 0), dd(0.26, 0, 0, 0), dd(0.34, -50, -45, -17), dd(0.40, -79, -70, -27), dd(0.42, -90, -64, -29), dd(0.55, -59, 0, -19), dd(0.8, 0, 0, 0)];
        an(hero.hs, kf2, 800, 350, 'linear');
        popAt(HERO.x - 20, HERO.y - 130, 'Né!', '#8ce99a', 350 + 280);
      }
    }
  }
  /** type a real answer on the real keypad (keydown events) so the real hero/monster fx run */
  function answerReal(kind) {
    var key = function (k) { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); };
    var ans = '1';
    if (kind === 'hit') { var m = /(-?\d+)\s*([+−\-×:÷])\s*(\d+)/.exec(document.getElementById('bt-question').textContent || ''); if (m) { var a = +m[1], b = +m[3]; ans = String(m[2] === '+' ? a + b : m[2] === '×' ? a * b : m[2] === ':' || m[2] === '÷' ? a / b : a - b); } }
    else ans = '999';
    var oldR = Math.random, force = kind === 'wrong' ? 0.55 : kind === 'dodge' ? 0.96 : null;
    if (force !== null) Math.random = function () { return force; };      // Balance.resolveWrong: .55 -> "miss" (hero whiffs, then enemyAttack), .96 -> "dodge"
    for (var i = 0; i < 5; i++) key('Backspace');
    ans.split('').forEach(key);
    key('Enter');
    setTimeout(function () { Math.random = oldR; }, 50);
  }

  function G(d) {
    var C0 = EL7[EL] || EL7.fire, cx = 482, TOP = 82, BOT = 396, RX = 215;
    var words = d.words, eq = d.eq;
    // ---- 1. banner (measured: it grows with the sentence, never above y=82 so the HP bars stay free)
    var bw = words ? 560 : 500, bx = cx - bw / 2;
    var root = document.createElement('div'); root.className = 'box'; root.style.cssText = 'left:' + bx + 'px;top:' + TOP + 'px;width:' + bw + 'px';
    var an0 = document.createElement('div'); an0.className = 'box a-drop'; an0.style.cssText = 'left:0;top:0;width:100%';
    var ct = document.createElement('div'); ct.style.cssText = 'position:relative;padding:8px 30px 14px;text-align:center;color:' + C0.txt;
    ct.innerHTML = '<div class="t small" style="display:block;font-size:23px;white-space:nowrap;color:' + C0.txt + '"></div><div class="nmrow" style="margin-top:2px;line-height:1.08"><span class="t k"></span></div>' + (words ? '<div class="sn" style="margin-top:6px;font-size:26px;line-height:1.18;font-weight:bold;text-wrap:balance;color:#fff"></div>' : '');
    an0.appendChild(ct); root.appendChild(an0); fx.appendChild(root);
    ct.children[0].textContent = d.sent;
    var nm = ct.children[1].firstChild; nm.textContent = d.atk; nm.style.color = C0.nm;
    var fs = 56; nm.style.fontSize = fs + 'px'; while (nm.offsetWidth > bw - 150 && fs > 30) { fs -= 2; nm.style.fontSize = fs + 'px'; }
    var sn = words ? ct.children[2] : null;
    if (sn) { sn.textContent = words; var sf = 26; while (sn.offsetHeight > sf * 1.18 * 3 + 2 && sf > 19) { sf -= 1; sn.style.fontSize = sf + 'px'; } }
    var bh = ct.offsetHeight, rowTop = ct.children[1].offsetTop, rowH = ct.children[1].offsetHeight;
    root.style.height = bh + 'px'; an0.style.height = bh + 'px'; ct.style.position = 'absolute'; ct.style.left = 0; ct.style.top = 0; ct.style.width = '100%';
    var bcy = TOP + rowTop + rowH / 2;
    var ban = shape(wbox(bx, TOP, bw, bh, 2.4, 14, 60), C0.ban, { sw: 7 }) +
              shape(blob(bx + 36, bcy, 27, 27, 9, 0.04, 81), '#fffdf3', { sw: 4, hatch: false }) + shape(blob(bx + bw - 36, bcy, 27, 27, 9, 0.04, 82), '#fffdf3', { sw: 4, hatch: false });
    an0.insertAdjacentHTML('afterbegin', '<svg width="' + bw + '" height="' + bh + '" viewBox="' + bx + ' ' + TOP + ' ' + bw + ' ' + bh + '">' + ban + '</svg>');
    [bx + 36, bx + bw - 36].forEach(function (x) { var e = document.createElement('div'); e.className = 'tl'; e.style.cssText = 'left:' + (x - bx - 28) + 'px;top:' + (bcy - TOP - 28) + 'px;width:56px;height:56px;font-size:38px;line-height:1'; e.textContent = C0.icon; an0.appendChild(e); });
    // ---- 2. orb: as tall as the space under the banner allows
    var top = TOP + bh - 14, ry = Math.max(78, Math.min(128, (BOT - top) / 2)), oy = Math.min(BOT - ry, top + ry), ox = cx - 8;
    var rx = RX, wy = ry - 30, wx = rx - 36;
    // spotlight: dark overlay under the HP cards / panel with a soft hole around the orb (static gradient, only its opacity animates)
    var dim = null;
    if (SPOT) {
      dim = document.createElement('div'); dim.className = 'a-fade'; dim.id = 'fxdim';
      dim.style.cssText = 'position:absolute;left:0;top:0;width:960px;height:428px;pointer-events:none;background:radial-gradient(ellipse ' + Math.round(rx * 1.32) + 'px ' + Math.round(ry * 1.7) + 'px at ' + ox + 'px ' + oy + 'px,rgba(22,10,46,0) 52%,' + (URG === '15' ? 'rgba(70,6,22,.46)' : 'rgba(22,10,46,.42)') + ' 100%)';
      var bt = document.getElementById('battle'); bt.insertBefore(dim, bt.firstChild);
    }
    var keep = fx;
    var trailGrp = document.createElement('div'); trailGrp.className = 'box'; trailGrp.style.cssText = 'left:0;top:0;width:960px;height:428px;transform-origin:' + ox + 'px ' + oy + 'px'; fx.appendChild(trailGrp);
    var grp = document.createElement('div'); grp.className = 'box'; grp.style.cssText = 'left:0;top:0;width:960px;height:428px;transform-origin:' + ox + 'px ' + oy + 'px'; fx.appendChild(grp);
    var trail = shape(swoosh(ox + rx - 70, oy - 24, ox + rx + 150, oy - 66, 62, 3), C0.trail[0], { sw: 5 }) + shape(swoosh(ox + rx - 70, oy + 4, ox + rx + 170, oy + 2, 50, 8), C0.trail[1], { sw: 5 }) +
                shape(swoosh(ox + rx - 70, oy + 32, ox + rx + 140, oy + 70, 42, 12), C0.trail[2], { sw: 5 }) +
                shape(blob(ox + rx + 128, oy - 40, 8, 8, 7, 0.1, 3), C0.light, { sw: 3 }) + shape(blob(ox + rx + 100, oy + 62, 6, 6, 7, 0.1, 5), C0.light, { sw: 3 });
    var body = shape(blob(ox, oy, rx + 22, ry + 16, 16, 0.02, 31), C0.light, { sw: 0, hatch: false, op: 0.4 }) +
               shape(blob(ox, oy, rx, ry, 16, 0.025, 32), C0.main, { sw: 7 }) +
               shape(blob(ox, oy, rx - 14, ry - 14, 16, 0.025, 33), 'none', { sw: 6, stroke: C0.ring, dash: '34 20', dbl: false }) +
               shape(blob(ox, oy, wx, wy, 16, 0.02, 34), C0.pale, { sw: 5 }) +
               '<ellipse cx="' + (ox - rx * 0.62) + '" cy="' + (oy - ry * 0.55) + '" rx="30" ry="11" fill="#fff" fill-opacity=".85" transform="rotate(-30 ' + (ox - rx * 0.62) + ' ' + (oy - ry * 0.55) + ')"/>';
    var pts = '', N = 15, i;
    for (i = 0; i < N; i++) {
      var a = -Math.PI / 2 + i / N * Math.PI * 2 + 0.12, px = Math.cos(a) * (rx + 12), py = Math.sin(a) * (ry + 10) * (Math.sin(a) > 0.3 ? 0.8 : 1);
      var pr = particle(EL, i, 17 + (i % 3) * 5, C0), ang = Math.atan2(Math.sin(a) * (rx + 12), Math.cos(a) * (ry + 10)) * 180 / Math.PI + 90;
      pts += g('translate(' + f(ox + px) + ' ' + f(oy + py) + ') rotate(' + f(pr.rot ? ang : (i * 37) % 30 - 15) + ')', pr.g);
    }
    fx = trailGrp; mk(ox + rx - 80, oy - 100, 260, 200, trail, ['a-trail']);
    fx = grp;
    var bxw = 2 * (rx + 30), bxh = 2 * (ry + 30);
    var o = mk(ox - bxw / 2, oy - bxh / 2, bxw, bxh, body, ['a-fly', 'a-bob']);
    var ew = wx * 2 * 0.92, eh = wy * 2 * 0.62;
    T(o, ox - ew / 2, oy - eh / 2, ew, eh, eq, 'ink', Math.min(44, Math.floor(eh * 0.95)), 22);
    var flash = mk(ox - rx - 20, oy - ry - 20, 2 * rx + 40, 2 * ry + 40, '<ellipse cx="' + ox + '" cy="' + oy + '" rx="' + (rx - 3) + '" ry="' + (ry - 3) + '" fill="#ff3b30" fill-opacity=".38" stroke="#ff3b30" stroke-width="8"/>', []); flash.root.style.opacity = 0;
    var crack = mk(ox - rx, oy - ry, 2 * rx, 2 * ry, crackSvg(ox, oy, rx, ry), []); crack.root.style.opacity = 0;
    var urgEls = buildUrg(grp, C0, ox, oy, rx, ry, URG);
    mk(ox - rx - 60, oy - ry - 60, 2 * (rx + 60), 2 * (ry + 60), pts, ['a-swing2']);
    fx = keep;
    var ring = mk(ox - rx - 20, oy - ry - 20, 2 * rx + 40, 2 * ry + 40, '<ellipse cx="' + ox + '" cy="' + oy + '" rx="' + (rx * 0.8) + '" ry="' + (ry * 0.8) + '" fill="none" stroke="' + C0.light + '" stroke-width="12"/><ellipse cx="' + ox + '" cy="' + oy + '" rx="' + (rx * 0.8) + '" ry="' + (ry * 0.8) + '" fill="none" stroke="' + INK + '" stroke-width="3"/>', []); ring.root.style.opacity = 0;
    var shards = makeShards(C0, ox, oy, rx, ry);
    fx.appendChild(root);   // banner stays above every orb layer
    ST = { fxroot: fx, grp: grp, trail: trailGrp, body: o.root, banner: root, dim: dim, crack: crack.root, flash: flash.root, ring: ring.root, shards: shards, ox: ox, oy: oy, C0: C0, rx: rx, ry: ry };
    // answer panel (v2): hint line above the answer box, bar tinted in the element colour
    document.body.style.setProperty('--elc', C0.main); document.body.style.setProperty('--elp', C0.pale);
    var bq = document.querySelector('.bt-q');
    if (bq && !document.getElementById('fxhint')) { var hint = document.createElement('div'); hint.id = 'fxhint'; hintNormal = P.has('afterwrong') ? HINT_WRONG : pickHint(); hint.textContent = (URG === '15') ? HINT_LOW : hintNormal; bq.insertBefore(hint, bq.firstChild); }
    // the calm/70/15 timer bar in the answer panel matches the urgency state
    if (URG !== '100') setTimerUi(+URG / 100);
    if (OUT && AT === null) setTimeout(function () { runOutcome(OUT, C0); answerReal(OUT); }, 600);
    if (OUT && AT !== null) { runOutcome(OUT, C0); AN.forEach(function (a) { a.pause(); a.currentTime = AT * 1000; }); }
    if (PLAY) livePlay(C0, eq);
  }

  // live preview: ?play=loop  (hit -> wrong -> dodge, element changes each cycle). Overlay only (no real clicks): the hero is a cut-out sprite so it can leap / be knocked back.
  // Each cycle: spawn -> calm (2.5 s) -> 70 % -> 15 % -> answer -> outcome. Tap anywhere once to unlock sound (SkillSfx, standalone WebAudio synth).
  var EK = ['fire', 'water', 'leaf', 'ice', 'dark', 'poison', 'lightning'], cycleN = 0, SAMPLES = ['36 + 27 = ?', '125 × 4 = ?', '3/4 × 8 = ?', '90 − 48 = ?', '7 × 8 = ?', '2,5 + 1,75 = ?', '1 000 − 375 = ?'];
  function caption(t) {
    var c = document.getElementById('fxcap');
    if (!c) { c = document.createElement('div'); c.id = 'fxcap'; c.style.cssText = 'position:absolute;left:12px;top:392px;z-index:9;padding:3px 12px;border:3px solid ' + INK + ';border-radius:12px;background:#fff7c2;color:' + INK + ';font:bold 20px var(--font);pointer-events:none'; document.getElementById('battle').appendChild(c); }
    c.textContent = t;
  }
  function livePlay(C0, eq) {
    var seq = ['hit', 'wrong', 'dodge'], idx = PLAY === 'loop' ? (cycleN % 3) : Math.max(0, seq.indexOf(PLAY)), kind = seq[idx], S = window.SkillSfx, my = ++cycleN, frac = 1;
    var alive = function () { return my === cycleN; };
    var at = function (ms, fn) { setTimeout(function () { if (alive()) fn(); }, ms); };
    var snd = function (n, o, ms) { if (S && S.ctx) at(ms || 0, function () { S.play(n, o); }); };
    if (!ST.sfxInit) {
      ST.sfxInit = true;
      var btn = document.createElement('div'); btn.textContent = '🔊 Chạm để bật âm thanh'; btn.id = 'sfxbtn';
      btn.style.cssText = 'position:absolute;right:12px;top:392px;z-index:20;padding:4px 14px;border:3px solid ' + INK + ';border-radius:14px;background:#d3f9d8;color:' + INK + ';font:bold 20px var(--font);pointer-events:auto;cursor:pointer';
      document.getElementById('battle').appendChild(btn);
      var unlock = function () { if (S && S.ensure()) { btn.remove(); S.play('cast'); } };
      btn.addEventListener('pointerdown', unlock); window.addEventListener('pointerdown', unlock, { once: true }); window.addEventListener('keydown', unlock, { once: true });
      if (S) S.startTicks(function () { return ST.frac === undefined ? 1 : ST.frac; });
    }
    ST.frac = 1; ST.urgSet = function (state) { var st = ST; buildUrg(st.grp, C0, st.ox, st.oy, st.rx, st.ry, state); };
    setTimerUi(1); caption('Quái vật tung chiêu: cầu phép bay ra');
    snd('cast', null, 0);
    at(2500, function () { ST.urgSet('70'); ST.frac = 0.7; setTimerUi(0.7); caption('Còn 70% thời gian: vòng sáng nhấp nháy, tích tắc nhanh hơn'); });
    at(4500, function () { ST.urgSet('15'); ST.frac = 0.15; setTimerUi(0.15); caption('Còn 15%: ĐỎ, nhịp dồn dập'); });
    var T0 = 6500;
    at(T0, function () {
      ST.frac = 1; document.body.classList.remove('urg-70', 'urg-15');
      runOutcome(kind, C0);
      caption(kind === 'hit' ? 'Đúng! Combo 2 đòn: chém lên phá cầu, dừng, bổ xuống' : kind === 'wrong' ? 'Sai / hết giờ: cầu đập vào hero' : 'Né! Cầu bay vọt qua rồi tan biến');
    });
    if (kind === 'hit') {
      snd('slashUp', null, T0 + 150); snd('shatter', { el: EL }, T0 + 225); snd('charge', null, T0 + 380); snd('slashDown', null, T0 + 880); snd('thud', null, T0 + 980); snd('hit', null, T0 + 1000);
    } else if (kind === 'wrong') {
      snd('wrong', null, T0); snd('whiz', null, T0 + 1350); snd('orbHit', null, T0 + 1510);
    } else {
      snd('whiz', null, T0 + 450); snd('fizzle', null, T0 + 970);
    }
    at(T0 + 4000, function () {   // next cycle: rebuild the overlay (no page reload, so audio stays unlocked)
      EL = EK[(EK.indexOf(EL) + 1) % EK.length]; URG = '100';
      buildAll();
    });
  }

  // ---------------------------------------------------------------- freeze for PNG renders
  var FREEZE_AT = { fxswing2: 700, fxpop: 320, fxfly: 600, fxunroll: 500, fxdrop: 450, fxfade: 700 };
  var FREEZE_FRAC = { fxurg: 0.3, fxspin: 0.3, fxblink: 0.55 };
  function freezeAll() {
    fx.getAnimations({ subtree: true }).forEach(function (a) {
      if (typeof CSSAnimation !== 'undefined' && !(a instanceof CSSAnimation)) return;
      var ms = FREEZE_AT[a.animationName];
      if (FREEZE_FRAC[a.animationName] !== undefined) ms = a.effect.getTiming().duration * FREEZE_FRAC[a.animationName];
      if (ms === undefined) ms = 450;
      a.pause(); a.currentTime = ms;
    });
    document.querySelectorAll('#fxdim').forEach(function (e) { e.getAnimations().forEach(function (a) { if (typeof CSSAnimation !== 'undefined' && !(a instanceof CSSAnimation)) return; a.pause(); a.currentTime = 700; }); });
  }

  // ---------------------------------------------------------------- boot: wait for the real battle, then overlay
  function buildAll() {
    var bt = document.getElementById('battle');
    [].slice.call(document.querySelectorAll('#fx, #fxdim, #herobox, #fxcap')).forEach(function (e) { e.remove(); });
    ST = { sfxInit: ST.sfxInit, frac: 1 };
    fx = document.createElement('div'); fx.id = 'fx';
    bt.insertBefore(fx, bt.querySelector('.bt-panel'));
    defs();
    ({ A: A, B: B, C: C, D: D, E: E, F: F, G: G, N: function () { } }[V] || A)(data());
    if (FREEZE && (!OUT || AT !== null)) setTimeout(freezeAll, 80);
    document.title = 'skillfx ' + V + (V === 'E' ? ' ' + EL : '');
  }
  var tries = 0;
  var iv = setInterval(function () {
    tries++;
    var bt = document.getElementById('battle'), at = document.getElementById('bt-attack');
    if (!bt || bt.classList.contains('hidden') || !at || !at.textContent) { if (tries > 200) clearInterval(iv); return; }
    clearInterval(iv);
    buildAll();
  }, 100);
})();
