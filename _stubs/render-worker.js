/* TEMPORARY STUB for js/render-worker.js (owner C testing only) */
function RENDER_WORKER_MAIN() {
  console.log('STUB IN USE: render-worker.js');
  const W = 960, H = 600;
  let cv = null, ctx = null;
  let cssW = 960, cssH = 600, dpr = 1;
  let hidden = false;
  let scene = { mode: 'blank', t: 0 };
  let stage = null;
  let lastRaf = performance.now();
  let lastDraw = 0;

  function resizeCanvas() {
    if (!cv) return;
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
  }

  function circle(x, y, r, fill) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#2b1a4a';
    ctx.stroke();
  }

  function text(str, x, y, size, color) {
    ctx.font = 'bold ' + size + 'px "Comic Sans MS", cursive';
    ctx.textAlign = 'center';
    ctx.fillStyle = color || '#2b1a4a';
    ctx.fillText(str, x, y);
  }

  function drawMap(sc) {
    const m = sc.map;
    ctx.fillStyle = stage && stage.dungeon ? '#9a93a8' : '#b8e6a0';
    ctx.fillRect(0, 0, W, H);
    if (stage) {
      stage.decor.forEach(function (d) { circle(d.x, d.y, d.r, '#6fbf73'); });
    }
    if (m.portal) circle(m.portal.x, m.portal.y, 30, m.portal.active ? '#74c0fc' : '#adb5bd');
    if (m.chest) circle(m.chest.x, m.chest.y, 16, m.chest.open ? '#ced4da' : '#ffd43b');
    if (m.target) circle(m.target.x, m.target.y, 8, '#fa5252');
    m.mobs.forEach(function (o) {
      const wob = Math.sin(sc.t * 6 + o.x) * 2;
      circle(o.x, o.y + wob, 20 + o.look.tier * 3, o.look.color);
    });
    if (m.boss) {
      circle(m.boss.x, m.boss.y, 44, '#c92a2a');
      text(m.boss.bossId + (m.boss.sealed ? ' (sealed)' : ''), m.boss.x, m.boss.y - 54, 18);
    }
    circle(m.player.x, m.player.y, 16, '#ffd8a8');
    text(m.player.hero, m.player.x, m.player.y - 22, 14);
  }

  function drawBattle(sc) {
    const b = sc.battle;
    ctx.fillStyle = b.dungeon ? '#8d86a0' : '#a5d8ff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#8ce99a';
    ctx.fillRect(0, 330, W, 270);
    circle(250, 280, 50, '#ffd8a8');
    text(b.player.hero + ' ' + Math.round(b.player.hpFrac * 100) + '%', 250, 200, 20);
    const e = b.enemy;
    circle(710, 280, e.bossId ? 80 : 55, e.mob ? e.mob.color : '#c92a2a');
    text((e.bossId || e.mob.name) + ' ' + Math.round(b.enemyHpFrac * 100) + '%', 710, 180, 20);
    b.fx.forEach(function (f, i) {
      const age = sc.t - f.t0;
      if (age < 0 || age > 1.2) return;
      text(f.kind + (f.value != null ? ' ' + f.value : '') + (f.label ? ' ' + f.label : ''),
        480, 120 + i * 24 - age * 30, 22, '#e03131');
    });
  }

  function draw() {
    if (!ctx || hidden) return;
    const t0 = performance.now();
    ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    if (scene.mode === 'map' && scene.map) drawMap(scene);
    else if (scene.mode === 'battle' && scene.battle) drawBattle(scene);
    else {
      ctx.fillStyle = '#fffaf0';
      ctx.fillRect(0, 0, W, H);
    }
    lastDraw = performance.now() - t0;
  }

  function onRaf() {
    lastRaf = performance.now();
    draw();
    self.requestAnimationFrame(onRaf);
  }
  if (self.requestAnimationFrame) self.requestAnimationFrame(onRaf);
  // 500 ms watchdog: if rAF is silent, drive drawing from a timer
  setInterval(function () {
    if (performance.now() - lastRaf > 500) draw();
  }, 66);

  self.onmessage = function (ev) {
    const m = ev.data;
    if (m.type === 'init') {
      cv = m.canvas;
      cssW = m.cssW; cssH = m.cssH; dpr = m.dpr;
      ctx = cv.getContext('2d', { willReadFrequently: true, alpha: false });
      resizeCanvas();
    } else if (m.type === 'resize') {
      cssW = m.cssW; cssH = m.cssH; dpr = m.dpr;
      resizeCanvas();
    } else if (m.type === 'visibility') {
      hidden = m.hidden;
    } else if (m.type === 'stage') {
      stage = m.stage;
    } else if (m.type === 'scene') {
      scene = m.scene;
    } else if (m.type === 'icon') {
      const size = m.size || 64;
      const oc = new OffscreenCanvas(size, size);
      const c = oc.getContext('2d');
      const key = JSON.stringify(m.what);
      let hash = 0;
      for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
      c.fillStyle = 'hsl(' + (hash % 360) + ',70%,70%)';
      c.fillRect(2, 2, size - 4, size - 4);
      c.strokeStyle = '#2b1a4a';
      c.lineWidth = 3;
      c.strokeRect(2, 2, size - 4, size - 4);
      const bm = oc.transferToImageBitmap();
      self.postMessage({ type: 'icon', reqId: m.reqId, bitmap: bm }, [bm]);
    }
  };
}
