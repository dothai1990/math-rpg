/* overworld.js - window.Overworld: the region map used for stage select (pure logic, no DOM, no canvas).
   - LAYOUT: per world 8 areas (door positions on the 960x600 map), names, landmark kinds.
   - chain(w): ONE smooth road polyline: entry (from the left edge) -> node 0 .. node 7 -> exit (to the right edge).
     The hero's position is a single distance `u` along it, so routing between areas is just "walk u to nodeU[target]".
   - state machine: create / walkTo / travel (cutscene) / skip / update / scene. game.js owns the save and the DOM;
     this file only needs a "view" ({nodes:[{state,stars,boss}], roads:[9], exitLocked}) describing the world.
   Runs unchanged in tests.html. */
(function () {
  'use strict';
  const LW = 960;
  const LH = 600;
  const WALK_SPEED = 250;            // logical px / s along the road
  const T_POP = 0.9, T_ROAD = 1.05, T_BREAK = 0.6, T_SETTLE = 0.45, T_FADE = 0.6, T_FADEIN = 0.5, T_APPEAR = 0.4;

  // kind = landmark drawn by the render worker; name = area label. k 3 = mini boss lair, k 7 = main boss lair.
  const LAYOUT = {
    1: {
      theme: 'meadow', border: 3,
      nodes: [
        { x: 105, y: 470, kind: 'village', name: 'Làng Kẹo Ngọt' },
        { x: 255, y: 395, kind: 'orchard', name: 'Vườn Kẹo Mút' },
        { x: 405, y: 470, kind: 'bridge', name: 'Cầu Bánh Quy' },
        { x: 500, y: 310, kind: 'ratden', name: 'Cống Pho Mát' },
        { x: 650, y: 400, kind: 'cave', name: 'Cổng Hang Thạch' },
        { x: 790, y: 490, kind: 'grotto', name: 'Hang Pha Lê' },
        { x: 845, y: 340, kind: 'slimepool', name: 'Hồ Slime Nhầy' },
        { x: 730, y: 215, kind: 'slimefort', name: 'Pháo Đài Gloomo' }
      ]
    },
    2: {
      theme: 'forest', border: 3,
      nodes: [
        { x: 105, y: 255, kind: 'mushvillage', name: 'Làng Nấm' },
        { x: 235, y: 400, kind: 'pinegrove', name: 'Rừng Thông Sương' },
        { x: 395, y: 475, kind: 'stumpcamp', name: 'Gốc Cây Cổ' },
        { x: 470, y: 295, kind: 'frogpond', name: 'Đầm Ếch Độc' },
        { x: 640, y: 225, kind: 'ruingate', name: 'Cổng Đá Rêu' },
        { x: 700, y: 385, kind: 'cauldron', name: 'Vạc Phép Thuật' },
        { x: 825, y: 480, kind: 'moonwell', name: 'Giếng Trăng' },
        { x: 850, y: 285, kind: 'witchtower', name: 'Tháp Phù Thủy' }
      ]
    },
    3: {
      theme: 'beach', border: 3,
      nodes: [
        { x: 100, y: 335, kind: 'dock', name: 'Bến Thuyền' },
        { x: 235, y: 235, kind: 'palmcove', name: 'Vịnh Cọ Xanh' },
        { x: 375, y: 335, kind: 'lighthouse', name: 'Ngọn Hải Đăng' },
        { x: 470, y: 465, kind: 'crabcastle', name: 'Lâu Đài Cua' },
        { x: 640, y: 380, kind: 'seacave', name: 'Cổng Hang Biển' },
        { x: 715, y: 225, kind: 'coralgarden', name: 'Vườn San Hô' },
        { x: 835, y: 330, kind: 'sunkentreasure', name: 'Kho Báu Chìm' },
        { x: 840, y: 465, kind: 'icefort', name: 'Đồn Cánh Cụt' }
      ]
    },
    4: {
      theme: 'volcano', border: 3,
      nodes: [
        { x: 100, y: 480, kind: 'lavavillage', name: 'Làng Dung Nham' },
        { x: 215, y: 355, kind: 'hotspring', name: 'Suối Nóng' },
        { x: 365, y: 265, kind: 'rockbridge', name: 'Cầu Đá Lửa' },
        { x: 500, y: 385, kind: 'stormlair', name: 'Đỉnh Quạ Đen' },
        { x: 650, y: 465, kind: 'lavacave', name: 'Cổng Lòng Núi' },
        { x: 790, y: 370, kind: 'crystalmine', name: 'Mỏ Pha Lê Lửa' },
        { x: 672, y: 242, kind: 'forge', name: 'Lò Rèn Nham Thạch' },
        { x: 858, y: 225, kind: 'pyramid', name: 'Kim Tự Tháp Mèo' }
      ]
    },
    5: {
      theme: 'fortress', border: 3,
      nodes: [
        { x: 105, y: 440, kind: 'gatehouse', name: 'Cổng Pháo Đài' },
        { x: 235, y: 305, kind: 'workshop', name: 'Xưởng Bánh Răng' },
        { x: 385, y: 220, kind: 'pipeyard', name: 'Bãi Ống Hơi' },
        { x: 495, y: 360, kind: 'hive', name: 'Tổ Ong Máy' },
        { x: 650, y: 465, kind: 'labdoor', name: 'Cửa Thí Nghiệm' },
        { x: 775, y: 385, kind: 'generator', name: 'Máy Phát Điện' },
        { x: 670, y: 255, kind: 'conveyor', name: 'Băng Chuyền' },
        { x: 845, y: 255, kind: 'labtower', name: 'Tháp Lỗi 404' }
      ]
    }
  };

  // ---------- the road ----------
  const chains = {};
  function sampleSpline(ctl, stepPx) {            // Catmull-Rom through ctl, returns {pts:[x,y,..], idx:[index of every control point in pts/2]}
    const pts = [];
    const idx = [];
    for (let i = 0; i < ctl.length - 1; i++) {
      const p0 = ctl[Math.max(0, i - 1)], p1 = ctl[i], p2 = ctl[i + 1], p3 = ctl[Math.min(ctl.length - 1, i + 2)];
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / stepPx));
      idx.push(pts.length / 2);
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        for (let c = 0; c < 2; c++) {
          pts.push(0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3));
        }
      }
    }
    const last = ctl[ctl.length - 1];
    idx.push(pts.length / 2);
    pts.push(last[0], last[1]);
    return { pts: pts, idx: idx };
  }

  function chain(w) {
    if (chains[w]) return chains[w];
    const L = LAYOUT[w];
    const N = L.nodes;
    const ctl = [];
    const nodeCtl = [];
    ctl.push([-70, N[0].y - 6]);
    ctl.push([N[0].x - 60, N[0].y - 5]);
    for (let i = 0; i < 8; i++) {
      nodeCtl.push(ctl.length);
      ctl.push([N[i].x, N[i].y]);
      if (i < 7) {                                     // two winding via points between neighbours (alternating sides)
        const a = N[i], b = N[i + 1], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        const s = ((i + w) % 2 ? 1 : -1) * 0.15 * len;
        const px = -dy / len, py = dx / len;
        ctl.push([Math.max(40, Math.min(920, a.x + dx * 0.34 + px * s)), Math.max(95, Math.min(545, a.y + dy * 0.34 + py * s))]);
        ctl.push([Math.max(40, Math.min(920, a.x + dx * 0.68 - px * s)), Math.max(95, Math.min(545, a.y + dy * 0.68 - py * s))]);
      }
    }
    ctl.push([N[7].x + 70, N[7].y - 4]);
    ctl.push([1030, N[7].y - 40]);
    const sp = sampleSpline(ctl, 5);
    const pts = sp.pts;
    const n = pts.length / 2;
    const cum = new Array(n);
    cum[0] = 0;
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
    const nodeU = nodeCtl.map(function (ci) { return cum[sp.idx[ci]]; });
    const nodeI = nodeCtl.map(function (ci) { return sp.idx[ci]; });
    return (chains[w] = { pts: pts, cum: cum, total: cum[n - 1], nodeU: nodeU, nodeI: nodeI });
  }

  /* point + direction at distance u along the chain */
  function pointAt(w, u) {
    const c = chain(w);
    const n = c.cum.length;
    u = Math.max(0, Math.min(c.total, u));
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (c.cum[mid] <= u) lo = mid; else hi = mid;
    }
    const span = c.cum[hi] - c.cum[lo] || 1;
    const f = (u - c.cum[lo]) / span;
    const x = c.pts[2 * lo] + (c.pts[2 * hi] - c.pts[2 * lo]) * f;
    const y = c.pts[2 * lo + 1] + (c.pts[2 * hi + 1] - c.pts[2 * lo + 1]) * f;
    return { x: x, y: y, dx: c.pts[2 * hi] - c.pts[2 * lo], dy: c.pts[2 * hi + 1] - c.pts[2 * lo + 1] };
  }

  /* road piece index -> [u0, u1]: 0..6 = node i -> i+1, 7 = exit (node 7 -> right edge), 8 = entry (left edge -> node 0) */
  function roadRange(w, i) {
    const c = chain(w);
    if (i === 8) return [0, c.nodeU[0]];
    if (i === 7) return [c.nodeU[7], c.total];
    return [c.nodeU[i], c.nodeU[i + 1]];
  }

  /* areas the hero walks through from node a to node b (inclusive), in walking order */
  function route(a, b) {
    const out = [a];
    const step = b >= a ? 1 : -1;
    for (let i = a; i !== b; i += step) out.push(i + step);
    return out;
  }
  function routeLength(w, a, b) {
    const c = chain(w);
    return Math.abs(c.nodeU[b] - c.nodeU[a]);
  }

  /* tap -> area index (the landmark rises above the door position), or -1 */
  function hitNode(w, x, y) {
    const N = LAYOUT[w].nodes;
    let best = -1;
    let bd = 1e9;
    for (let i = 0; i < N.length; i++) {
      const d = Math.hypot(x - N[i].x, (y - (N[i].y - 34)) * 1.15);
      if (d < 56 && d < bd) { bd = d; best = i; }
    }
    return best;
  }

  /* message for the render worker ('world'): everything it needs to build the cached background */
  function layoutMsg(w) {
    const L = LAYOUT[w];
    const c = chain(w);
    return {
      w: w, theme: L.theme,
      nodes: L.nodes.map(function (n, i) { return { x: n.x, y: n.y, kind: n.kind, name: n.name, k: i }; }),
      chain: { pts: c.pts.map(function (v) { return Math.round(v * 10) / 10; }), cum: c.cum.map(function (v) { return Math.round(v * 10) / 10; }), nodeU: c.nodeU, total: c.total }
    };
  }

  /* ---------- cutscene planning ----------
     s = the stage just cleared, wasCleared = it had stars before (replay), nextOpen = stage s+1 is playable.
     Returns null (no cutscene: replay) or {world, from, kind:'next'|'world'|'pop', to, nextWorld, stars}. */
  function plan(s, wasCleared, nextOpen, stars) {
    if (wasCleared) return null;
    const w = Math.floor(s / 8) + 1;
    const k = s % 8;
    const p = { world: w, from: k, kind: 'pop', to: -1, nextWorld: 0, stars: stars || 0 };
    if (s >= 39 || !nextOpen) return p;
    if (k === 7) { p.kind = 'world'; p.nextWorld = w + 1; p.to = 0; } else { p.kind = 'next'; p.to = k + 1; }
    return p;
  }

  // ---------- the machine ----------
  function create(world, at) {
    const st = {
      world: world, at: at, u: chain(world).nodeU[at], target: -1, mode: 'idle', x: 0, y: 0, dir: 1, moving: false,
      t: 0, walkT: 0, appear: 1, dust: [], dustAcc: 0, events: [], cut: null
    };
    place(st);
    return st;
  }

  function place(st) {
    const p = pointAt(st.world, st.u);
    st.x = p.x;
    st.y = p.y;
  }

  function emit(st, type, extra) {
    const e = { type: type };
    if (extra) for (const k in extra) e[k] = extra[k];
    st.events.push(e);
  }

  /* move st.u toward goal; returns true when it arrived. Eases in and out, spawns dust. */
  function moveToward(st, goal, dt) {
    const dist = goal - st.u;
    if (Math.abs(dist) < 0.5) { st.u = goal; st.moving = false; st.walkT = 0; place(st); return true; }
    st.walkT += dt;
    const sp = Math.min(WALK_SPEED, 55 + 5 * Math.abs(dist), 70 + 700 * st.walkT);
    const step = Math.min(Math.abs(dist), sp * dt);
    st.u += Math.sign(dist) * step;
    st.moving = true;
    const p = pointAt(st.world, st.u);
    st.x = p.x;
    st.y = p.y;
    const dx = p.dx * Math.sign(dist);
    if (Math.abs(dx) > 0.2) st.dir = dx > 0 ? 1 : -1;
    st.dustAcc += dt;
    if (st.dustAcc >= 0.15) {
      st.dustAcc = 0;
      st.dust.push({ x: st.x - st.dir * 7, y: st.y + 4, a: 0 });
      if (st.dust.length > 8) st.dust.shift();
    }
    if (Math.abs(goal - st.u) < 0.5) { st.u = goal; st.moving = false; st.walkT = 0; place(st); return true; }
    return false;
  }

  /* player tap: walk to area `node` (the caller already checked that it is unlocked). Returns 'busy' | 'here' | 'walk'. */
  function walkTo(st, node) {
    if (st.cut) return 'busy';
    const c = chain(st.world);
    st.target = node;
    if (Math.abs(st.u - c.nodeU[node]) < 0.5 && !st.moving) {
      st.mode = 'idle';
      st.at = node;
      return 'here';
    }
    st.mode = 'walk';
    return 'walk';
  }

  /* start the arrival cutscene described by plan() */
  function travel(st, pl) {
    const c = chain(pl.world);
    st.world = pl.world;
    st.u = c.nodeU[pl.from];
    st.at = pl.from;
    st.target = -1;
    st.mode = 'cut';
    st.moving = false;
    st.appear = 0;
    st.dust = [];
    place(st);
    st.cut = { kind: pl.kind, phase: 'pop', pt: 0, from: pl.from, to: pl.to, nextWorld: pl.nextWorld, stars: pl.stars, roadP: 0, unlocked: false, swapped: false, brk: -1, fade: 0, startWorld: pl.world };
    emit(st, 'sfx', { name: 'win' });
    return st.cut;
  }

  function setPhase(cut, name) { cut.phase = name; cut.pt = 0; }

  function finishCut(st, skipped) {
    const cut = st.cut;
    const node = cut.kind === 'next' ? cut.to : (cut.kind === 'world' ? 0 : cut.from);
    st.cut = null;
    st.mode = 'idle';
    st.at = node;
    st.u = chain(st.world).nodeU[node];
    st.moving = false;
    st.appear = 1;
    st.dust = [];
    place(st);
    emit(st, 'cutDone', { world: st.world, node: node, skipped: !!skipped });
  }

  function swapWorld(st) {
    const cut = st.cut;
    cut.swapped = true;
    st.world = cut.nextWorld;
    st.u = 0;
    place(st);
    emit(st, 'switchWorld', { to: cut.nextWorld });
  }

  function updateCut(st, dt) {
    const cut = st.cut;
    cut.pt += dt;
    if (st.appear < 1) st.appear = Math.min(1, st.appear + dt / T_APPEAR);
    const c = chain(st.world);
    switch (cut.phase) {
      case 'pop':
        if (cut.pt >= T_POP) { if (cut.kind === 'pop') setPhase(cut, 'settle'); else setPhase(cut, 'road'); }
        break;
      case 'road':
        cut.roadP = Math.min(1, cut.pt / T_ROAD);
        if (cut.pt >= T_ROAD) { cut.roadP = 1; setPhase(cut, 'break'); emit(st, 'sfx', { name: 'chest' }); cut.brk = cut.kind === 'world' ? -2 : cut.to; }
        break;
      case 'break':
        if (cut.pt >= T_BREAK * 0.4) cut.unlocked = true;
        if (cut.pt >= T_BREAK) setPhase(cut, 'walk');
        break;
      case 'walk': {
        const goal = cut.kind === 'world' ? c.total : c.nodeU[cut.to];
        st.walkT = st.walkT || 0;
        if (moveToward(st, goal, dt)) setPhase(cut, cut.kind === 'world' ? 'fadeout' : 'settle');
        break;
      }
      case 'fadeout':
        cut.fade = Math.min(1, cut.pt / T_FADE);
        if (cut.pt >= T_FADE) { swapWorld(st); setPhase(cut, 'fadein'); emit(st, 'sfx', { name: 'portal' }); }
        break;
      case 'fadein':
        cut.fade = Math.max(0, 1 - cut.pt / T_FADEIN);
        if (cut.pt >= T_FADEIN) { cut.fade = 0; setPhase(cut, 'enter'); }
        break;
      case 'enter':
        if (moveToward(st, chain(st.world).nodeU[0], dt)) setPhase(cut, 'settle');
        break;
      case 'settle':
        if (cut.pt >= T_SETTLE) finishCut(st, false);
        break;
      default: break;
    }
  }

  function update(st, dt) {
    st.t += dt;
    for (let i = st.dust.length - 1; i >= 0; i--) {
      st.dust[i].a += dt;
      if (st.dust[i].a > 0.55) st.dust.splice(i, 1);
    }
    if (st.cut) { updateCut(st, dt); return; }
    if (st.mode === 'walk') {
      const goal = chain(st.world).nodeU[st.target];
      if (moveToward(st, goal, dt)) {
        st.mode = 'idle';
        st.at = st.target;
        emit(st, 'arrive', { node: st.at });
      }
    }
  }

  /* tap during a cutscene: jump to the end state (same state as the natural end) */
  function skip(st) {
    if (!st.cut) return false;
    if (st.cut.kind === 'world' && !st.cut.swapped) swapWorld(st);
    finishCut(st, true);
    return true;
  }

  /* drain the events produced by update/travel/skip */
  function takeEvents(st) {
    const e = st.events;
    st.events = [];
    return e;
  }

  const ease = function (t) { return t * t * (3 - 2 * t); };

  /* scene for the render worker (mode 'overworld'). view = {nodes:[8 x {state:'locked'|'open'|'next'|'cleared', stars, boss}], roads:[9 x 0..1], exitLocked}
     for st.world; the cutscene overrides (locked until the lock breaks, road drawing itself, stars popping) are applied here. */
  function scene(st, t, view, hero) {
    const cut = st.cut;
    const nodes = view.nodes.map(function (n) { return { state: n.state, stars: n.stars | 0, boss: n.boss || null }; });
    const roads = view.roads.slice();
    let exitLocked = !!view.exitLocked;
    let pops = null;
    let brk = null;
    let fade = 0;
    if (cut) {
      fade = cut.fade;
      if (!cut.swapped && st.world === cut.startWorld) {
        const pre = cut.phase === 'pop' || cut.phase === 'road';
        if (cut.kind === 'next') {
          if (pre || (cut.phase === 'break' && !cut.unlocked)) { nodes[cut.to].state = 'locked'; }
          if (pre) roads[cut.from] = cut.phase === 'road' ? ease(cut.roadP) : 0;
          else if (cut.phase === 'break' && !cut.unlocked) roads[cut.from] = 1;
        } else if (cut.kind === 'world') {
          if (pre) { roads[7] = cut.phase === 'road' ? ease(cut.roadP) : 0; }
          if (pre || (cut.phase === 'break' && !cut.unlocked)) exitLocked = true;
        }
        if (cut.phase === 'break') brk = { node: cut.brk, a: cut.pt / T_BREAK };
        if (cut.phase === 'pop') {
          pops = [{ node: cut.from, n: cut.stars, a: cut.pt }];
          nodes[cut.from].stars = 0;
        }
      }
    }
    return {
      mode: 'overworld', t: t,
      ow: {
        world: st.world,
        hero: { x: st.x, y: st.y, dir: st.dir, moving: st.moving, hero: hero || 'H01', pop: st.appear },
        nodes: nodes, roads: roads, exitLocked: exitLocked,
        dust: st.dust.map(function (d) { return { x: d.x, y: d.y, a: d.a }; }),
        pops: pops, brk: brk, fade: fade, tipU: cut && cut.phase === 'road' ? cut.roadP : -1,
        at: st.at
      }
    };
  }

  window.Overworld = {
    LW: LW, LH: LH, LAYOUT: LAYOUT, WALK_SPEED: WALK_SPEED, T: { POP: T_POP, ROAD: T_ROAD, BREAK: T_BREAK, SETTLE: T_SETTLE, FADE: T_FADE, FADEIN: T_FADEIN },
    chain: chain, pointAt: pointAt, roadRange: roadRange, route: route, routeLength: routeLength, hitNode: hitNode, layoutMsg: layoutMsg,
    plan: plan, create: create, walkTo: walkTo, travel: travel, update: update, skip: skip, takeEvents: takeEvents, scene: scene
  };
})();
