/* diag.js - on-screen diagnostics for phones, where there is no console.
   Shown inside the Android APK (user agent contains "MathRPG-Android", or window.__MATHRPG_APK) and with ?debug or ?diag.
   A small semi-transparent box at the bottom-left lists the last errors (window.onerror, unhandled rejections,
   console.error incl. the ones the render worker relays), the render mode, DPR, fps and frame count.
   The tier line shows the device tier (high / mid / low, from ?tier=, the cache or the start-up benchmark), the FPS cap the worker's governor is at, the steady frame cost and the benchmark score.
   It hides itself after 20 s when nothing went wrong and frames are flowing; a new error shows it again.
   The mode button cycles the render mode (saved in localStorage "mathrpg.render", then reloads). */
(function () {
  'use strict';
  const UA = navigator.userAgent || '';
  const q = new URLSearchParams(location.search);
  const IS_APK = /MathRPG-Android/.test(UA) || !!window.__MATHRPG_APK;
  const ENABLED = IS_APK || q.has('debug') || q.has('diag');
  const PRESETS = ['auto', 'bitmap', 'bitmap2d', 'main', 'transfer'];
  const MAX_ERR = 7;
  const HIDE_MS = +q.get('diagms') || 20000;   // test hook: ?diagms=3000
  const D = { enabled: ENABLED, apk: IS_APK, errors: [], provider: null, box: null, txt: null, shownAt: Date.now(), hidden: false, lastFrames: 0, lastT: Date.now(), fps: 0 };

  function short(s, n) { s = String(s == null ? '' : s).replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n) + '...' : s; }
  function add(text) {
    text = short(text, 220);
    const last = D.errors[D.errors.length - 1];
    if (last && last.text === text) last.n++;
    else { D.errors.push({ text: text, n: 1 }); if (D.errors.length > MAX_ERR) D.errors.shift(); }
    if (D.hidden) show();
  }
  D.error = add;

  window.addEventListener('error', function (e) {
    if (e && e.target && e.target !== window && (e.target.src || e.target.href)) {
      if (/assets\/music\/manifest\.js/.test(e.target.src || e.target.href)) return;   // optional (desktop web build only): absent in the APK
      add('[load] ' + (e.target.src || e.target.href));
    }
    else add('[main] ' + (e && e.message) + ' @' + short(String((e && e.filename) || '').split('/').pop(), 30) + ':' + (e && e.lineno));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    const r = e && e.reason;
    add('[promise] ' + (r && (r.stack || r.message) || r));
  });
  try {
    const ce = console.error;
    console.error = function () {
      try { add('[console] ' + Array.prototype.map.call(arguments, function (a) { return a && a.message ? a.message : String(a); }).join(' ')); } catch (x) { /* ignore */ }
      return ce.apply(console, arguments);
    };
  } catch (e) { /* console not writable */ }

  function chromeVer() { const m = /(?:Chrome|CriOS)\/(\d+)/.exec(UA); return m ? 'Chrome' + m[1] : 'Chrome?'; }
  function feat() {
    let bm = false, tb = false;
    try { bm = typeof ImageBitmapRenderingContext !== 'undefined'; tb = typeof OffscreenCanvas !== 'undefined' && typeof OffscreenCanvas.prototype.transferToImageBitmap === 'function'; } catch (e) { /* ignore */ }
    return 'W' + (typeof Worker !== 'undefined' ? 1 : 0) + ' OC' + (typeof OffscreenCanvas !== 'undefined' ? 1 : 0) + ' BR' + (bm ? 1 : 0) + ' TB' + (tb ? 1 : 0);
  }
  function mem() {
    let s = '';
    try { if (performance.memory) s += ' js=' + Math.round(performance.memory.usedJSHeapSize / 1048576) + 'MB'; } catch (e) { /* ignore */ }
    if (navigator.deviceMemory) s += ' dev=' + navigator.deviceMemory + 'GB';
    return s;
  }

  function build() {
    if (D.box || !document.body) return;
    const box = document.createElement('div');
    box.id = 'diag';
    box.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:100000;max-width:72vw;max-height:60vh;overflow:hidden;padding:3px 5px;border-radius:4px;' +
      'background:rgba(0,0,0,.6);color:#fff;font:10px/1.25 monospace;white-space:pre-wrap;word-break:break-all;pointer-events:none;';
    const txt = document.createElement('div');
    const btn = document.createElement('button');
    btn.textContent = 'Đổi chế độ';
    btn.style.cssText = 'pointer-events:auto;margin-top:2px;font:10px monospace;padding:2px 6px;';
    btn.addEventListener('click', function () {
      const p = D.provider ? D.provider() : {};
      const i = PRESETS.indexOf(p.preset || 'auto');
      const next = PRESETS[(i + 1) % PRESETS.length];
      try { if (next === 'auto') localStorage.removeItem('mathrpg.render'); else localStorage.setItem('mathrpg.render', next); } catch (e) { /* ignore */ }
      location.reload();
    });
    const hide = document.createElement('button');
    hide.textContent = 'Ẩn';
    hide.style.cssText = 'pointer-events:auto;margin:2px 0 0 6px;font:10px monospace;padding:2px 6px;';
    hide.addEventListener('click', function () { hideBox(); });
    box.appendChild(txt);
    box.appendChild(btn);
    box.appendChild(hide);
    document.body.appendChild(box);
    D.box = box; D.txt = txt;
    // after the box hides itself, a tiny faint gear stays in the corner: LONG-press (0.8 s) reopens the box, a plain tap does nothing
    const gear = document.createElement('div');
    gear.textContent = '⚙';
    gear.style.cssText = 'position:fixed;left:0;bottom:0;z-index:100001;width:22px;height:22px;line-height:22px;text-align:center;font-size:14px;color:#fff;' +
      'background:rgba(0,0,0,.35);opacity:.25;border-radius:0 6px 0 0;display:none;touch-action:none;user-select:none;-webkit-user-select:none;';
    let timer = 0;
    gear.addEventListener('pointerdown', function (e) { e.stopPropagation(); clearTimeout(timer); timer = setTimeout(function () { D.pinned = true; show(); }, 800); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { gear.addEventListener(n, function () { clearTimeout(timer); }); });
    document.body.appendChild(gear);
    D.gear = gear;
  }
  function hideBox() { D.hidden = true; D.pinned = false; if (D.box) D.box.style.display = 'none'; if (D.gear) D.gear.style.display = 'block'; }
  function show() { D.hidden = false; D.shownAt = Date.now(); if (D.box) D.box.style.display = ''; if (D.gear) D.gear.style.display = 'none'; }

  function update() {
    if (!ENABLED) return;
    build();
    if (!D.box) return;
    const p = D.provider ? D.provider() : {};
    const now = Date.now();
    if (p.frames !== undefined) {
      if (now - D.lastT >= 1000) { D.fps = (p.frames - D.lastFrames) * 1000 / (now - D.lastT); D.lastFrames = p.frames; D.lastT = now; }
    }
    if (!D.hidden && !D.pinned && now - D.shownAt > HIDE_MS && !D.errors.length && p.frames > 0) { hideBox(); return; }
    if (D.hidden) return;
    const lines = [];
    lines.push('MathRPG ' + (IS_APK ? 'APK' : 'web') + ' ' + chromeVer() + ' ' + feat() + mem());
    lines.push('render=' + (p.mode || '?') + (p.fellBack ? '(FALLBACK: ' + short(p.why, 40) + ')' : '') + ' present=' + (p.present || '?') + ' dpr=' + (p.dpr || '?') + '/' + (window.devicePixelRatio || 1) + ' low=' + (p.low ? 1 : 0) + ' pre=' + (p.preset || 'auto'));
    lines.push('fps=' + (p.fps !== undefined ? p.fps : D.fps).toFixed(1) + ' frames=' + (p.frames | 0) + (p.gotFrame ? '' : ' NO-FRAME-YET') + ' bmp=' + (p.bw || '?') + 'x' + (p.bh || '?') + ' win=' + window.innerWidth + 'x' + window.innerHeight);
    lines.push('tier=' + (p.tier || '?') + (p.tierSrc ? '(' + p.tierSrc + ')' : '') + ' fpsCap=' + (p.fpsCap || '?') + ' cost=' + (p.cost !== undefined ? p.cost : '?') + 'ms' + (p.score ? ' bench=' + p.score + 'ms' : '') + (p.bp ? ' bp=' + p.bp : '') + (p.boosts ? ' boost=' + p.boosts + (p.aborts ? '/' + p.aborts + 'x' : '') : '') + (q.get('tier') ? '  [?tier=' + q.get('tier') + ']' : ''));
    const rg = q.get('rgone');
    if (rg) lines.push('RENDERER PROCESS WAS KILLED x' + rg + ' (probably out of memory)');
    if (!D.errors.length) lines.push('errors: none');
    D.errors.forEach(function (e) { lines.push('! ' + (e.n > 1 ? 'x' + e.n + ' ' : '') + e.text); });
    D.txt.textContent = lines.join('\n');
  }
  if (ENABLED) setInterval(update, 500);
  window.Diag = D;
})();
