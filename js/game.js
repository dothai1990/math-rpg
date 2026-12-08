/* game.js - Vương Quốc Số Học: state machine, map logic, battle flow, DOM UI, save, input, sound.
   No canvas drawing happens here: the render worker (RENDER_WORKER_MAIN) owns the canvas.
   Debug: ?debug logs state transitions ("GAME ..."), ?auto=<scenario> drives screens for screenshots. */
(function () {
  'use strict';

  // ======================================================================
  // 0. Constants & helpers
  // ======================================================================
  const params = new URLSearchParams(location.search);
  const DEBUG = params.has('debug');
  let SPEED = DEBUG ? (parseFloat(params.get('speed')) || 1) : 1;   // (let: the attack preview page changes it live)
  const AUTO = params.get('auto');
  const W = 960;
  const H = 600;
  const SAVE_KEY = 'mathrpg.save.v1';
  const SESSION_KEY = 'mathrpg.session.v1';   // resumable mid-stage snapshot (separate from the long-term save)
  const SEEN_KEY = 'mathrpg.seen.v1';      // last SEEN_MAX question texts per grade (cross-session memory: MathGen.generate avoids them, so a replayed boss keeps asking new questions)
  const SEEN_MAX = 300;
  const SESSION_VER = 2;                       // v4: sessions of v1 are still accepted (old mob looks are regenerated), the CU phase is stored in boss.cu
  const SAVE_VER = 3;                          // v4: 5 rarities (migrateRarity runs once) + weapons carry their stage `s`; v3 = v4.2 power curve (weapon atk recomputed once)
  const MAX_WEAPONS = Balance.MAX_WEAPONS || 20;   // v4: bag of 20 (Balance owns the number)
  const MAX_HINTS = Balance.MAX_HINTS || 999;   // v5: "Thẻ Gợi Ý" cards carried (the HP potion is gone; Balance owns the number)
  const START_HINTS = Balance.START_HINTS === undefined ? 2 : Balance.START_HINTS;
  const CHEST_HEAL = Balance.CHEST_HEAL === undefined ? 0.3 : Balance.CHEST_HEAL;   // a Thẻ Gợi Ý from a stage chest also restores this share of max HP
  const MAX_LEVEL = Balance.MAX_LEVEL || 50;   // v3: level cap 50
  const BATTLE_SECONDS = 40;                   // v3: fixed answer time
  const PLAYER_R = 14;
  const PLAYER_SPEED = 170;
  const MAP_TOP = 74;                       // below the HUD strip
  const START = { x: 90, y: 520 };
  const BOSS_POS = { x: 480, y: 175 };
  const PORTAL_POS = { x: 860, y: 140 };

  function dbg() {
    if (!DEBUG) return;
    console.log.apply(console, ['GAME'].concat([].slice.call(arguments)));
  }
  const $ = function (id) { return document.getElementById(id); };
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  const dist = function (ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); };
  const rnd = function (a, b, r) { return a + ((r || Math.random)()) * (b - a); };
  const pick = function (arr, r) { return arr[Math.floor((r || Math.random)() * arr.length)]; };

  /* tiny element builder: h('div', {class, text, onclick, style:{}}, ...children) */
  function h(tag, attrs) {
    const e = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'html') e.innerHTML = v;
        else if (k === 'style') {
          for (const s in v) {
            if (s.indexOf('--') === 0) e.style.setProperty(s, v[s]);
            else e.style[s] = v[s];
          }
        } else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v);
      }
    }
    for (let i = 2; i < arguments.length; i++) {
      const kids = [].concat(arguments[i]);
      kids.forEach(function (c) {
        if (c == null || c === false) return;
        e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    }
    return e;
  }

  const THEME_TINT = {
    meadow: '#e6f9d6', forest: '#eadcf7', beach: '#d6f0f7', volcano: '#fde0cf', fortress: '#e1e7ec'
  };

  // ======================================================================
  // 0b. Cast (v4): names / descriptions come from js/cast/part-*.js (draw() is only ever called inside the worker)
  // ======================================================================
  const CAST_FNS = [typeof CAST_PART_0 !== 'undefined' && CAST_PART_0, typeof CAST_PART_A !== 'undefined' && CAST_PART_A,
    typeof CAST_PART_B !== 'undefined' && CAST_PART_B, typeof CAST_PART_C !== 'undefined' && CAST_PART_C,
    typeof CAST_PART_D !== 'undefined' && CAST_PART_D].filter(Boolean);
  const CAST = { name: { CU: 'Thầy Cú' }, desc: { CU: 'Quân sư thông thái của Đội Chiến Binh Số.' }, heroes: [], villains: [] };
  (function buildCast() {
    const pad = function (n) { return (n < 10 ? '0' : '') + n; };
    const vil = [];
    const her = [];
    CAST_FNS.forEach(function (fn) {
      try {
        const r = fn();
        (r.villains || []).forEach(function (c) { vil.push(c); });
        (r.heroes || []).forEach(function (c) { her.push(c); });
      } catch (e) { console.error('cast part failed', e && e.message); }
    });
    vil.forEach(function (c, i) { const id = 'V' + pad(i + 1); CAST.name[id] = c.name; CAST.desc[id] = c.desc; CAST.villains.push(id); });
    her.forEach(function (c, i) { const id = 'H' + pad(i + 1); CAST.name[id] = c.name; CAST.desc[id] = c.desc; CAST.heroes.push(id); });
  })();
  function castName(id) { return CAST.name[id] || 'Bạn'; }
  function isHeroCode(id) { return typeof id === 'string' && /^H\d\d$/.test(id) && (!CAST.heroes.length || CAST.heroes.indexOf(id) >= 0); }
  // old hero ids (v1..v3) -> codes; anything unknown becomes H01
  function migrateHero(id) {
    if (isHeroCode(id)) return id;
    return Story.oldHeroes[id] || 'H01';
  }

  // rarity table (v4: English names). Balance.RARITY wins when it already has the 5 entries.
  const RARITY_FALLBACK = [
    { name: 'Normal', color: '#adb5bd' }, { name: 'Magic', color: '#4dabf7' }, { name: 'Rare', color: '#fcc419' },
    { name: 'Epic', color: '#9775fa' }, { name: 'Legend', color: '#ff922b' }
  ];
  function rar(i) {
    const t = (Balance.RARITY && Balance.RARITY.length >= 5) ? Balance.RARITY : RARITY_FALLBACK;
    return t[clamp(i | 0, 0, t.length - 1)];
  }

  // mobs use villain sprites; k = stage index inside the world (0..7), tier = floor(k/2)
  function makeMobLook(world, k, rng) {
    const list = Story.mobs[world][k < 4 ? 0 : 1];
    return { sprite: pick(list, rng), tier: Math.floor(k / 2) };
  }
  function validLook(l) { return !!l && typeof l === 'object' && typeof l.sprite === 'string' && /^V\d\d$/.test(l.sprite) && isFinite(l.tier); }
  function mobName(look) { return castName(look.sprite); }

  // ======================================================================
  // 1. Save data
  // ======================================================================
  function defaultSave() {
    return {
      v: SAVE_VER, hero: null, level: 1, xp: 0, hp: null, hints: START_HINTS, weapons: [], equippedId: null,
      cleared: {}, shards: [], lore: [], unlockAll: false, sound: true, music: true, seen: {}, rank: 'F'
    };
  }

  // ---- Chiến Binh rank: F at the start, +1 per main boss beaten (stage 7, 15, 23, 31, 39), S after the ending ----
  function rankFromSave(s) {
    let n = 0;
    for (let w = 1; w <= 5; w++) if (s.cleared && s.cleared[w * 8 - 1] != null) n++;
    if (s.shards) n = Math.max(n, s.shards.length);
    if (s.seen && s.seen.ending) n = 6;
    return Story.rankOrder[Math.min(n, 6)];
  }
  function rankIdx(r) { const i = Story.rankOrder.indexOf(r); return i < 0 ? 0 : i; }
  // old saves have no rank (or a lower one than their progress): derive it
  function normalizeRank(s) {
    const d = rankFromSave(s);
    if (!s.rank || rankIdx(d) > rankIdx(s.rank)) s.rank = d;
    return s;
  }
  function rankBadge(r, big) {
    const info = Story.ranks[r] || Story.ranks.F;
    return h('span', {
      class: 'rank-badge',
      title: 'Hạng ' + r + ' - ' + info.title,
      style: {
        display: 'inline-block', minWidth: big ? '34px' : '18px', padding: '0 4px', textAlign: 'center', fontWeight: 'bold',
        fontSize: big ? '22px' : '12px', lineHeight: big ? '30px' : '13px', color: '#fff', background: info.color,
        border: '2px solid #2b2b2b', borderRadius: '8px', marginRight: '6px', verticalAlign: 'middle'
      },
      text: r
    });
  }
  // the rival is a random selectable hero (never the player's own), stored in save.rival; rnd() = Math.random on a New Game.
  // Without rnd (old saves, no save.rival yet) the pick is deterministic from the hero id so it stays stable.
  function pickRival(hero, rnd) {
    const pool = CAST.heroes.filter(function (id) { return id !== hero; });
    if (!pool.length) return 'H04';
    if (rnd) return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))];
    const n = parseInt(String(hero || '').slice(1), 10) || 0;
    return pool[(n * 7 + 3) % pool.length];
  }
  function validRival(id, hero) { return typeof id === 'string' && /^H\d\d$/.test(id) && id !== hero && (!CAST.heroes.length || CAST.heroes.indexOf(id) >= 0); }
  // the recurring mentor (fixed: Thầy Cú) / rival (save.rival)
  function castOf(role) {
    if (role === 'rival') {
      const id = validRival(save.rival, save.hero) ? save.rival : pickRival(save.hero);
      return { id: id, name: castName(id) };
    }
    const c = Story[role];
    return { id: c.hero, name: c.name };
  }

  // v3: old / odd saves (level above the 50 cap, fractions, junk) are clamped
  function normalizeSave(s) {
    s.level = Balance.clampLevel ? Balance.clampLevel(s.level) : clamp(Math.floor(Number(s.level)) || 1, 1, MAX_LEVEL);
    s.xp = (isFinite(Number(s.xp)) && Number(s.xp) > 0) ? Math.floor(Number(s.xp)) : 0;
    if (s.level >= MAX_LEVEL) s.xp = 0;
    // v5: the HP potion became the "Thẻ Gợi Ý" (hint card): an old save keeps its number (capped at MAX_HINTS); no number at all = the New Game amount
    if (!isFinite(Number(s.hints)) || s.hints === null || s.hints === '') s.hints = (isFinite(Number(s.potions)) && s.potions !== null && s.potions !== '') ? Number(s.potions) : START_HINTS;
    s.hints = clamp(Math.floor(Number(s.hints)), 0, MAX_HINTS);
    delete s.potions;
    // v4: old hero ids -> cast codes (Thầy Cú / unknown ids become H01: the owl is the mentor only)
    if (s.hero) s.hero = migrateHero(s.hero);
    // rival: old saves have none -> assign one (deterministic, never the hero); saved with the next persist()
    if (s.hero && !validRival(s.rival, s.hero)) s.rival = pickRival(s.hero);
    if (!Array.isArray(s.weapons)) s.weapons = [];
    // v4: old saves (v < 2) use 4 rarities: remap once.
    if (!(s.v >= 2)) {
      s.weapons.forEach(function (w) { w.rarity = Balance.migrateRarity ? Balance.migrateRarity(w.rarity) : (w.rarity | 0); });
    }
    // Weapons without `s` get it estimated from their atk (pre-v4.2 atk scale, so the legacy estimator).
    s.weapons.forEach(function (w) {
      if (!isFinite(Number(w.s))) w.s = Balance.estimateStageLegacy ? Balance.estimateStageLegacy(w) : (Balance.estimateStage ? Balance.estimateStage(w) : 0);
    });
    // v4.2 POWER CURVE (save v3): every saved weapon's atk is recomputed ONCE with the new weaponAtk(s, rarity).
    if (!(s.v >= SAVE_VER)) {
      s.weapons.forEach(function (w) { w.atk = Balance.weaponAtk(w.s, w.rarity); });
      s.v = SAVE_VER;
    }
    // v4: old mini-boss ids in the lore list -> cast codes (deduped); shards are world numbers and need no mapping
    if (Array.isArray(s.lore)) {
      const LM = { bingo: 'V31', nhen: 'V24', ma: 'V47', maygiong: 'V17', doi: 'V38' };
      const seenL = {};
      s.lore = s.lore.map(function (id) { return LM[id] || id; }).filter(function (id) { if (seenL[id]) return false; seenL[id] = true; return true; });
    }
    if (s.equippedId && !s.weapons.some(function (w) { return w.id === s.equippedId; })) s.equippedId = null;
    if (window.Intro) Intro.migrate(s);   // story intro: a save that already has a hero counts as "seen" (only a New Game plays it by itself)
    return s;
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      const d = JSON.parse(raw);
      // pre-v5 save: no `hints` yet. defaultSave() below would fill hints = START_HINTS and normalizeSave would never see the old potion count
      if (d && typeof d === 'object' && d.hints === undefined) d.hints = null;
      return normalizeSave(normalizeRank(Object.assign(defaultSave(), d)));
    } catch (e) {
      return defaultSave();
    }
  }

  function autoSave() {
    const s = defaultSave();
    s.hero = migrateHero(params.get('hero') || 'H02');
    s.level = Balance.clampLevel(parseInt(params.get('level') || '4', 10));
    s.xp = 30;
    s.cleared = { 0: 3, 1: 2, 2: 3, 3: 1, 4: 2 };
    s.weapons = [];
    // v4.2: unarmed play is far weaker in later worlds (the weapon carries the power), so debug runs of stage >= 8 get a Rare weapon of that stage
    const as0 = parseInt(params.get("stage") || "0", 10);
    if (as0 >= 8) { const w0 = Balance.makeWeapon(as0, 2, Math.random); s.weapons = [w0]; s.equippedId = w0.id; }
    s.seen = { intro: true, w1: true };
    if (params.get('cores')) s.shards = [1, 2, 3, 4, 5].slice(0, parseInt(params.get('cores'), 10));
    return normalizeRank(s);
  }

  let save = AUTO ? autoSave() : loadSave();

  function loadSeen() {
    try {
      const o = JSON.parse(localStorage.getItem(SEEN_KEY)), out = {};
      if (o && typeof o === 'object') for (const g of [1, 2, 3, 4, 5]) if (Array.isArray(o[g])) out[g] = o[g].filter(function (t) { return typeof t === 'string'; }).slice(-SEEN_MAX);
      return out;
    } catch (e) { return {}; }          // missing or corrupt JSON: start empty
  }
  const seenQ = AUTO ? {} : loadSeen();
  function noteSeen(grade, text) {
    if (AUTO) return;                   // ?auto= runs never touch storage (same rule as persist())
    const a = seenQ[grade] || (seenQ[grade] = []);
    a.push(text);
    if (a.length > SEEN_MAX) a.splice(0, a.length - SEEN_MAX);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seenQ)); } catch (e) { /* storage full or blocked: ignore */ }
  }

  function persist() {
    if (AUTO) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) { /* storage full or blocked: ignore */ }
    saveSession();
  }

  // ---- resumable session: everything needed to rebuild the stage / fight exactly as the player left it ----
  // NOT saved on purpose: the current question and the remaining time (a resumed fight asks a fresh question with a full timer).
  // Decor is deterministic from the stage index (seed), so only its count is stored, as a consistency check.
  let lastSessionStr = null;
  let lastSessionAt = 0;
  const isNum = function (v) { return typeof v === 'number' && isFinite(v); };
  const r1 = function (v) { return Math.round(v * 10) / 10; };

  function sessionSnapshot() {
    const st = G.stage;
    if (!st || st.done || !save.hero || (G.state !== 'map' && G.state !== 'battle')) return null;
    let battle = null;
    if (G.state === 'battle') {
      const b = G.battle;
      if (!b) return null;
      if (b.phase === 'end') {
        if (!b.xpDone) return null;                       // the kill is not yet paid out: keep the previous snapshot (mob alive, XP not given)
      } else {
        if (b.enemyHp <= 0 || G.hp <= 0 || !b.ent.alive) return null;   // killing / losing blow: keep the snapshot taken before this round
        battle = { ent: b.ent.id, enemyHp: b.enemyHp, streak: b.streak, round: b.phase === 'ask' || b.phase === 'cast' ? Math.max(0, b.round - 1) : b.round, spdSum: r1(b.spdSum), spdN: b.spdN, fSum: r1(b.fracSum), fN: b.fracN };
      }
    }
    return {
      v: SESSION_VER, s: st.s, hero: save.hero, lvl: save.level, nd: st.decor.length, seed: st.seed,
      hp: G.hp, player: { x: r1(st.player.x), y: r1(st.player.y), dir: st.player.dir },
      mobs: st.mobs.map(function (m) { return { id: m.id, look: m.look, x: Math.round(m.x), y: Math.round(m.y), dir: m.dir, hp: m.hp, alive: m.alive, speed: r1(m.speed) }; }),
      boss: st.boss ? { hp: st.boss.hp, alive: st.boss.alive, sealed: sealed(), cu: st.cuPhase || 0 } : null,
      chest: { x: st.chest.x, y: st.chest.y, open: st.chest.open && !st.chest.pending },
      portal: { x: st.portal.x, y: st.portal.y, active: st.portal.active },
      stats: { correct: st.correct, total: st.total, timeSum: r1(st.timeSum) },
      hintsUsed: st.hintsUsed || 0,
      battle: battle
    };
  }

  function saveSession() {
    if (AUTO) return;
    const snap = sessionSnapshot();
    if (!snap) return;
    const str = JSON.stringify(snap);
    if (str === lastSessionStr) return;                   // nothing changed: no write
    try { localStorage.setItem(SESSION_KEY, str); lastSessionStr = str; } catch (e) { /* ignore */ }
  }

  function clearSession() {
    lastSessionStr = null;
    if (AUTO) return;
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  /* returns a structurally valid session consistent with the save, or null (and silently drops a bad one) */
  function readSession() {
    if (AUTO) return null;
    let raw = null;
    try { raw = localStorage.getItem(SESSION_KEY); } catch (e) { return null; }
    if (!raw) return null;
    try {
      const d = JSON.parse(raw);
      const ok = d && (d.v === 1 || d.v === SESSION_VER) && Number.isInteger(d.s) && d.s >= 0 && d.s < 40 && save.hero && migrateHero(d.hero) === save.hero &&
        d.lvl === save.level && stageUnlocked(d.s) && isNum(d.hp) && d.hp > 0 && d.player && isNum(d.player.x) && isNum(d.player.y) &&
        Array.isArray(d.mobs) && d.chest && d.portal && d.stats;
      if (ok) return d;
    } catch (e) { /* corrupt JSON */ }
    clearSession();
    return null;
  }

  /* copy a session onto a freshly built stage; returns { ent } (the enemy of an in-progress fight, or null) or null if inconsistent */
  function applySession(st, d) {
    if (d.nd !== st.decor.length || d.seed !== st.seed) return null;
    if (d.mobs.length < 1 || d.mobs.length > 8 || !!d.boss !== !!st.boss) return null;
    const hpOk = function (v) { return v === null || (isNum(v) && v >= 0); };
    const ids = {};
    const mobs = [];
    // v4: the second fight of stage 39 (Thầy Cú) replaces the main boss once Lỗi 404 has fallen
    if (st.boss && d.boss && d.boss.cu === 1 && st.s === 39) { st.boss = makeBoss('boss', 'CU'); st.cuPhase = 1; }
    for (let i = 0; i < d.mobs.length; i++) {
      const m = d.mobs[i];
      if (!m || typeof m.id !== 'string' || ids[m.id] || !isNum(m.x) || !isNum(m.y) || typeof m.alive !== 'boolean' || !hpOk(m.hp) ||
          !m.look || typeof m.look !== 'object') return null;
      ids[m.id] = true;
      // old saves / sessions hold the v1..v3 MobLook (body, color...): regenerate a cast look for the same slot
      const look = validLook(m.look) ? { sprite: m.look.sprite, tier: m.look.tier | 0 } : makeMobLook(st.meta.world, st.meta.k, Math.random);
      mobs.push({
        id: m.id, kind: 'mob', x: m.x, y: m.y, dir: m.dir === -1 ? -1 : 1, moving: false, look: look, alive: m.alive, hp: m.hp,
        tx: m.x, ty: m.y, pause: rnd(0.2, 1.5), speed: isNum(m.speed) ? clamp(m.speed, 20, 120) : 55, inv: 0, px: m.x, py: m.y, stuck: 0
      });
    }
    if (st.boss && (typeof d.boss.alive !== 'boolean' || !hpOk(d.boss.hp))) return null;
    if (!isNum(d.chest.x) || !isNum(d.chest.y) || typeof d.chest.open !== 'boolean') return null;
    if (!isNum(d.stats.correct) || !isNum(d.stats.total) || !isNum(d.stats.timeSum) || d.stats.correct > d.stats.total) return null;
    let ent = null;
    if (d.battle) {
      const bt = d.battle;
      ent = bt.ent === 'boss' ? st.boss : mobs.filter(function (m) { return m.id === bt.ent; })[0];
      if (!ent || !isNum(bt.enemyHp) || !(bt.enemyHp > 0) || !isNum(bt.streak) || !isNum(bt.round) || !isNum(bt.spdSum) || !isNum(bt.spdN)) return null;
      if (ent === st.boss ? !d.boss.alive : !ent.alive) return null;   // a fight against an enemy the snapshot calls dead = inconsistent
    }
    st.mobs = mobs;
    if (st.boss) { st.boss.alive = d.boss.alive; st.boss.hp = d.boss.hp; }
    st.chest = { x: d.chest.x, y: d.chest.y, open: d.chest.open };
    st.portal.active = !!d.portal.active;
    st.correct = d.stats.correct; st.total = d.stats.total; st.timeSum = d.stats.timeSum;
    st.hintsUsed = isNum(d.hintsUsed) ? d.hintsUsed : (isNum(d.potionsUsed) ? d.potionsUsed : 0);
    st.player.x = clamp(d.player.x, 20, W - 20);
    st.player.y = clamp(d.player.y, MAP_TOP, H - 20);
    st.player.dir = d.player.dir === -1 ? -1 : 1;
    return { ent: ent };
  }

  function resumeSession(d) {
    Snd.ensure();
    Snd.play('click');
    let st = null;
    let r = null;
    try { st = buildStage(d.s); r = applySession(st, d); } catch (e) { r = null; }
    if (!r) { clearSession(); showTitle(); return; }          // inconsistent: forget it silently
    beginStage(d.s, st);
    G.hp = clamp(Math.round(d.hp), 1, pStats().maxHp);
    updateHud(true);
    dbg('resume stage', d.s, 'hero', save.hero, 'weapons(r/s)', save.weapons.map(function (w) { return w.rarity + '/' + w.s; }).join(','), 'v', save.v, 'alive mobs', st.mobs.filter(function (m) { return m.alive; }).map(function (m) { return m.id + ':' + m.hp; }).join(','), 'hp', G.hp, 'xp', save.xp, 'battle', r.ent ? r.ent.id + ' hp ' + d.battle.enemyHp + ' streak ' + d.battle.streak : '-');
    if (r.ent) {
      const bt = d.battle;
      r.ent.hp = clamp(Math.round(bt.enemyHp), 1, Balance.monster(st.s, r.ent.kind).maxHp);
      startBattle(r.ent);
      const b = G.battle;
      b.streak = Math.max(0, bt.streak | 0); b.round = Math.max(0, bt.round | 0);
      b.spdSum = bt.spdSum; b.spdN = Math.max(0, bt.spdN | 0);
      b.fracSum = isNum(bt.fSum) ? bt.fSum : b.spdN * 0.5; b.fracN = isNum(bt.fN) ? bt.fN : b.spdN;
      G.timers.length = 0;                                  // replace the normal intro with a "continue" banner; the question is brand new, full timer
      $('bt-attack').textContent = Story.ui.continueBattle;
      showBanner({ small: '', name: Story.ui.continueBattle, words: '', el: null, icon: '▶️' });
      bLater(1.8, nextRound);
    } else {
      toast('Tiếp tục nào! 🎮', 2000);
    }
    saveSession();
  }

  function heroName(id) {
    return castName(id);
  }

  function pStats() { return Balance.player(save.level); }
  function equipped() {
    return save.weapons.filter(function (w) { return w.id === save.equippedId; })[0] || null;
  }
  function weaponAtk() { const w = equipped(); return w ? w.atk : 0; }

  function addXp(n) {
    save.xp += n;
    const ups = [];
    while (save.level < MAX_LEVEL && save.xp >= Balance.xpToNext(save.level)) {
      save.xp -= Balance.xpToNext(save.level);
      save.level++;
      ups.push(save.level);
    }
    if (save.level >= MAX_LEVEL) save.xp = 0;
    return ups;
  }

  function addWeapon(w) {
    if (save.weapons.length >= MAX_WEAPONS) return false;
    save.weapons.push(w);
    return true;
  }

  function discardWeapon(id) {
    if (id === save.equippedId) return;
    save.weapons = save.weapons.filter(function (w) { return w.id !== id; });
    persist();
  }

  function equipWeapon(id) {
    save.equippedId = id;
    persist();
  }

  function weakestUnequipped() {
    const list = save.weapons.filter(function (w) { return w.id !== save.equippedId; });
    list.sort(function (a, b) { return a.atk - b.atk; });
    return list[0] || null;
  }

  // ======================================================================
  // 2. Sound (tiny WebAudio synth)
  // ======================================================================
  const Snd = {
    ctx: null,
    ensure: function () {
      if (!this.ctx) {
        try {
          const C = window.AudioContext || window.webkitAudioContext;
          if (C) this.ctx = new C();
        } catch (e) { this.ctx = null; }
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      if (this.ctx && window.Music) Music.setContext(this.ctx);   // background music shares this AudioContext
    },
    tone: function (freq, dur, type, vol, delay, slideTo) {
      const c = this.ctx;
      if (!c || save.sound === false) return;
      const t = c.currentTime + (delay || 0);
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(t);
      o.stop(t + dur + 0.03);
    },
    /* filtered-noise sweep (the "whoosh" of a Siêu tốc hit) */
    whoosh: function (delay) {
      const c = this.ctx;
      if (!c || save.sound === false) return;
      const t = c.currentTime + (delay || 0);
      const len = Math.floor(c.sampleRate * 0.45);
      let buf = this.wbuf;   // one decaying-noise buffer (a fresh 20k-sample random fill per play was main-thread work right at the chop)
      if (!buf || buf.length !== len || buf.sampleRate !== c.sampleRate) {
        buf = this.wbuf = c.createBuffer(1, len, c.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 2.5;
      f.frequency.setValueAtTime(400, t);
      f.frequency.exponentialRampToValueAtTime(5200, t + 0.35);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      src.connect(f);
      f.connect(g);
      g.connect(c.destination);
      src.start(t);
    },
    /* filtered-noise sweep: type bandpass|highpass|lowpass, f0 -> f1 over dur, peak at 25% (skill orb sounds) */
    noise: function (type, f0, f1, dur, vol, delay, Q) {
      const c = this.ctx;
      if (!c || save.sound === false) return;
      const t = c.currentTime + (delay || 0);
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const nk = len + '|' + c.sampleRate;   // one decaying-noise buffer per length (a fresh 15-20k random fill per sound was main-thread work in the middle of the attack animation)
      this.nbufs = this.nbufs || {};
      let buf = this.nbufs[nk];
      if (!buf) {
        buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        this.nbufs[nk] = buf;
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = type; f.Q.value = Q || 1.5;
      f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(c.destination);
      src.start(t);
    },
    /* the orb breaks: glass crack + random pings, tinted by the element */
    shatter: function (el) {
      const T = this.tone.bind(this), N = this.noise.bind(this), r = Math.random;
      let i;
      N('highpass', 3200, 7000, 0.22, 0.4, 0, 0.9);
      for (i = 0; i < 7; i++) T(2300 + r() * 3200, 0.1 + r() * 0.12, 'sine', 0.07, 0.01 + i * 0.022, 900 + r() * 700);
      switch (el) {
        case 'fire': N('lowpass', 1800, 300, 0.3, 0.3, 0.02, 0.7); T(120, 0.25, 'sawtooth', 0.06, 0, 60); break;
        case 'water': for (i = 0; i < 4; i++) T(500 + r() * 400, 0.12, 'sine', 0.09, 0.03 + i * 0.05, 1500 + r() * 800); break;
        case 'leaf': N('bandpass', 4200, 2600, 0.3, 0.28, 0.02, 1.2); break;
        case 'ice': for (i = 0; i < 4; i++) T(3600 + r() * 1800, 0.18, 'triangle', 0.06, i * 0.03, 3000); break;
        case 'dark': T(260, 0.4, 'sawtooth', 0.07, 0, 60); T(268, 0.4, 'sawtooth', 0.06, 0, 62); break;
        case 'poison': for (i = 0; i < 4; i++) T(240 + r() * 120, 0.14, 'sine', 0.1, i * 0.05, 700 + r() * 300); break;
        default: T(900, 0.12, 'square', 0.07, 0, 3600); N('bandpass', 5200, 900, 0.18, 0.3, 0, 4); break;
      }
    },
    /* o.combo raises the pitch of hits (+1 semitone-ish per streak step, up to an octave). o.at (s): start that much later on the AUDIO clock - the attack's hit sounds are
       built in a calm frame (the hold) and only START at the chop / impact, so the impact frame has no audio-graph work on the main thread. o.dur: the charge riser's length */
    play: function (name, o) {
      if (window.Music) Music.sfx(name);   // win / lose / chest / levelup: music jingle layer (own save.music switch)
      if (save.sound === false) return;
      const self = this, D = o && o.at > 0 ? o.at : 0;
      const T = D ? function (f, d, ty, v, de, sl) { self.tone(f, d, ty, v, (de || 0) + D, sl); } : this.tone.bind(this);
      const N = D ? function (ty, f0, f1, d, v, de, q) { self.noise(ty, f0, f1, d, v, (de || 0) + D, q); } : this.noise.bind(this);
      const pf = Math.pow(2, Math.min((o && o.combo) || 0, 12) / 12);
      switch (name) {
        case 'click': T(660, 0.07, 'square', 0.06); break;
        case 'page': N('highpass', 2200, 5200, 0.16, 0.16, 0, 0.8); N('bandpass', 1400, 3400, 0.22, 0.12, 0.07, 1.4); T(880, 0.1, 'sine', 0.04, 0.12, 1320); break;   // Thẻ Gợi Ý: a soft card flip / paper rustle
        case 'chime': T(784, 0.5, 'sine', 0.07, 0, 790); T(1175, 0.55, 'sine', 0.06, 0.13, 1180); T(1568, 0.7, 'sine', 0.035, 0.26, 1570); break;   // the hint voice calls in: a gentle bell (G5 D6 G6)
        case 'cast': N('bandpass', 300, 3200, 0.45, 0.3, 0, 2.2); T(240, 0.35, 'sawtooth', 0.05, 0, 620); T(480, 0.3, 'sine', 0.05, 0.08, 1100); break;
        // ---- skill orb (battle): urgency tick, the 2-move combo, the orb hitting the hero, the dodge ----
        case 'tick': { const k = Math.max(0, Math.min(1, (o && o.rate) || 0)); T(900 + 700 * k, 0.045, 'square', 0.05 + 0.05 * k); if (k > 0.6) T(1300 + 600 * k, 0.03, 'triangle', 0.04, 0.02); break; }
        case 'slashUp': N('bandpass', 500, 4600, 0.24, 0.32, 0, 3); T(420, 0.2, 'triangle', 0.05, 0, 1400); break;
        case 'shatter': this.shatter((o && o.el) || 'fire'); break;
        case 'charge': {
          const c = this.ctx;
          if (!c) break;
          const t = c.currentTime + D, du = Math.max(0.3, (o && o.dur) || 0.3), os = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
          os.type = 'triangle'; os.frequency.setValueAtTime(220, t); os.frequency.exponentialRampToValueAtTime(1000, t + du - 0.02);
          lfo.frequency.value = 26; lg.gain.value = 0.04; lfo.connect(lg); lg.connect(g.gain);
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + du);
          os.connect(g); g.connect(c.destination); os.start(t); lfo.start(t); os.stop(t + du + 0.03); lfo.stop(t + du + 0.03);
          break;
        }
        case 'slashDown': N('bandpass', 180, 1900, 0.34, 0.5, 0, 1.4); T(160, 0.3, 'sawtooth', 0.07, 0, 420); break;
        case 'thud': T(150, 0.3, 'sine', 0.3, 0, 38); T(90, 0.22, 'square', 0.1, 0, 40); N('lowpass', 2600, 160, 0.2, 0.45, 0, 0.8); break;
        case 'orbHit': N('lowpass', 3200, 120, 0.34, 0.62, 0, 0.8); N('highpass', 2600, 6500, 0.12, 0.28, 0, 1); T(200, 0.32, 'sine', 0.34, 0, 40); T(130, 0.28, 'square', 0.14, 0, 45); break;   // stronger: the orb smashes into the hero
        case 'orbCharge': N('bandpass', 180, 1900, 0.32, 0.2, 0, 3); T(110, 0.34, 'sawtooth', 0.05, 0, 340); T(220, 0.32, 'triangle', 0.07, 0, 760); break;   // the villain charges the orb behind itself
        case 'clang': T(1250, 0.38, 'triangle', 0.17, 0, 1150); T(1830, 0.3, 'square', 0.05, 0, 1750); T(2700, 0.22, 'sine', 0.08, 0, 2550); N('bandpass', 3200, 6500, 0.09, 0.28, 0, 3); break;   // orb on the shield
        case 'dissolve': for (let i = 0; i < 6; i++) T(2300 + Math.random() * 2500, 0.17, 'sine', 0.05, i * 0.04, 3400 + Math.random() * 1500); N('highpass', 6200, 2600, 0.36, 0.12, 0, 0.7); break;   // the orb melts into particles
        case 'knock': T(110, 0.28, 'sine', 0.32, 0, 44); N('lowpass', 900, 100, 0.2, 0.38, 0, 0.8); break;   // knock-back thud
        case 'whiz': N('bandpass', 3400, 700, 0.5, 0.34, 0, 5); T(1500, 0.45, 'sine', 0.04, 0, 420); break;
        case 'fizzle': for (let i = 0; i < 6; i++) T(1900 - i * 170 + Math.random() * 160, 0.09, 'sine', 0.06, i * 0.045, 700 - i * 40); N('highpass', 5200, 2400, 0.25, 0.1, 0, 1); break;
        case 'correct': T(523 * pf, 0.12, 'triangle', 0.14); T(659 * pf, 0.12, 'triangle', 0.14, 0.1); T(784 * pf, 0.2, 'triangle', 0.14, 0.2); break;
        case 'hit': T(220 * pf, 0.18, 'square', 0.1, 0.1, 80 * pf); T(440 * pf, 0.1, 'triangle', 0.07, 0.1); break;
        case 'crit': T(220 * pf, 0.18, 'square', 0.1, 0.1, 80 * pf); T(988 * pf, 0.25, 'triangle', 0.12, 0.2); T(1319 * pf, 0.25, 'triangle', 0.1, 0.3); break;
        case 'whoosh': this.whoosh(D); break;
        case 'fuse': T(180, 0.9, 'sawtooth', 0.05, 0, 700); T(360, 0.9, 'sine', 0.06, 0, 1400); break;
        case 'fail': T(330, 0.15, 'triangle', 0.1); T(220, 0.3, 'triangle', 0.1, 0.15, 110); break;
        case 'wrong': T(200, 0.3, 'sawtooth', 0.09, 0, 110); break;
        case 'hurt': T(160, 0.25, 'square', 0.1, 0, 60); break;
        case 'heal': T(523, 0.1, 'sine', 0.12); T(784, 0.2, 'sine', 0.12, 0.1); break;
        case 'win': T(523, 0.15, 'triangle', 0.14); T(659, 0.15, 'triangle', 0.14, 0.15); T(784, 0.15, 'triangle', 0.14, 0.3); T(1047, 0.35, 'triangle', 0.14, 0.45); break;
        case 'levelup': [523, 659, 784, 1047, 1319].forEach(function (f, i) { T(f, 0.18, 'triangle', 0.13, i * 0.1); }); break;
        case 'unlock':   // lock-break chime of the overworld cutscene (same notes as the chest, but no music jingle)
        case 'chest': T(392, 0.1, 'square', 0.08); T(587, 0.1, 'square', 0.08, 0.1); T(784, 0.1, 'square', 0.08, 0.2); T(1175, 0.3, 'triangle', 0.1, 0.3); break;
        case 'portal': T(300, 0.6, 'sine', 0.1, 0, 900); T(600, 0.6, 'sine', 0.08, 0.1, 1500); break;
        case 'lose': T(392, 0.25, 'triangle', 0.12); T(330, 0.25, 'triangle', 0.12, 0.25); T(262, 0.4, 'triangle', 0.12, 0.5); break;
        // ---- Thầy Cú appears (cutscene 'cu') ----
        case 'cuDark': N('lowpass', 900, 70, 0.9, 0.35, 0, 0.8); T(110, 0.9, 'sine', 0.2, 0, 45); break;                                   // the lights go down: a low rumble
        case 'cuWhoosh': N('bandpass', 3800, 260, 0.6, 0.38, 0, 1.8); T(900, 0.5, 'sine', 0.04, 0, 200); break;                          // something big falls through the air
        case 'cuLand': T(130, 0.35, 'sine', 0.34, 0, 40); N('lowpass', 2400, 120, 0.3, 0.45, 0, 0.8); N('highpass', 3000, 6000, 0.35, 0.12, 0.05, 1); break;   // thud + feathers
        case 'cuGleam': T(2093, 0.35, 'sine', 0.1); T(3136, 0.4, 'sine', 0.08, 0.08); T(4186, 0.45, 'triangle', 0.05, 0.16); N('highpass', 5000, 9000, 0.25, 0.1, 0, 1); break;   // glasses gleam: a high "ting"
        case 'cuSting': T(196, 1.1, 'sawtooth', 0.09, 0, 190); T(233, 1.1, 'sawtooth', 0.08, 0, 228); T(277, 1.1, 'sawtooth', 0.07, 0, 270); T(98, 1.3, 'sine', 0.3, 0, 60); T(1568, 0.9, 'triangle', 0.06, 0.08); N('bandpass', 2000, 400, 0.6, 0.3, 0, 1); break;   // dramatic stab: diminished chord + boom
        // ---- the ending cutscene ('end') ----
        case 'gemFly': for (let i = 0; i < 6; i++) T(500 + i * 160, 0.25, 'sine', 0.07, i * 0.28, 900 + i * 200); N('bandpass', 400, 4000, 1.8, 0.2, 0, 1.5); break;   // five shards flying in
        case 'gemJoin': [523, 659, 784, 1047, 1319, 1568].forEach(function (f, i) { T(f, 0.5, 'triangle', 0.11, i * 0.07); }); T(130, 0.6, 'sine', 0.22, 0, 60); N('highpass', 3000, 9000, 0.6, 0.2, 0, 1); break;
        case 'colorWave': N('bandpass', 300, 5200, 3.5, 0.3, 0, 1.4); T(392, 0.9, 'sine', 0.06, 0.2, 784); T(523, 0.9, 'sine', 0.06, 0.6, 1047); break;                   // the colour sweeps over the land
        default: break;
      }
    }
  };

  /* Render mode. 'transfer' = canvas handed to the worker (transferControlToOffscreen; desktop default).
     'bitmap' = the worker draws on its own OffscreenCanvas and posts ImageBitmaps that we show here (APK default:
     Android WebView loses the transferred placeholder canvas). 'main' = no worker, drawn on the main thread (safety net).
     Override: ?render=transfer|bitmap|bitmap2d|main|auto, or localStorage mathrpg.render (the diagnostics button). */
  const UA = navigator.userAgent || '';
  const IS_APK = /MathRPG-Android/.test(UA) || !!window.__MATHRPG_APK;
  const ICON_CACHE_MAX = 150;
  const ASYNC_BUILD = (!params.get('auto') || params.has('async')) && !params.has('sync');   // worker builds its caches between frames (screenshot ?auto= runs and ?sync keep the old synchronous builds)
  const LOW_MEM = IS_APK || /Android/i.test(UA) || params.has('lowmem');
  /* Device tier (js/perftier.js): ?tier=low|mid|high (testing) > the value cached in localStorage 'mathrpg.tier.v1' > 'mid' until the worker's start-up benchmark has measured this device.
     ?auto= runs never touch storage and skip the benchmark (?tierbench turns it on there). The worker reports 'tier' messages (benchmark / every ~30 s of play / page hidden): they are cached here. */
  function tierPlan(size) {
    const px = Math.round(size.w * size.dpr) * Math.round(size.h * size.dpr);
    let cached = null;
    if (!AUTO) { try { cached = PerfTier.parseStore(localStorage.getItem(PerfTier.KEY), px, Date.now()); } catch (e) { /* storage blocked */ } }
    const st = PerfTier.startTier(PerfTier.parseOverride(location.search), cached);
    if (AUTO && !params.has('tierbench')) st.bench = false;
    st.score = cached ? cached.score : 0;
    st.px = px;   // the backing size at full resolution (the low tier renders smaller; the cache is keyed by the full size)
    st.prior = PerfTier.prior({ cores: navigator.hardwareConcurrency, mem: navigator.deviceMemory });
    return st;
  }
  function renderOpts() {
    let saved = '';
    try { saved = localStorage.getItem('mathrpg.render') || ''; } catch (e) { /* storage blocked */ }
    const q = params.get('render') || saved;
    const o = { mode: IS_APK ? 'bitmap' : 'transfer', present: 'br', preset: 'auto' };
    if (q === 'transfer') { o.mode = 'transfer'; o.preset = q; }
    else if (q === 'bitmap') { o.mode = 'bitmap'; o.preset = q; }
    else if (q === 'bitmap2d') { o.mode = 'bitmap'; o.present = '2d'; o.preset = q; }
    else if (q === 'main') { o.mode = 'main'; o.present = '2d'; o.preset = q; }
    return o;
  }

  // ======================================================================
  // 3. Renderer proxy (worker + OffscreenCanvas)
  // ======================================================================
  const Rn = {
    worker: null,
    ok: false,
    reqId: 1,
    pending: {},
    pendingMsg: {},
    cache: new Map(),   // icon promises, insertion order = LRU (ICON_CACHE_MAX)
    dpr: 1,
    gen: 0,
    presentFails: 0,
    opts: renderOpts(),
    mode: 'transfer',
    present: 'br',
    canvas: null,
    ctx: null,
    frames: 0,
    gotFrame: false,
    fellBack: false,
    why: '',
    stats: null,
    last: {},
    worlds: {},          // overworld layouts already sent ({w: msg}); replayed after a worker fallback
    init: function () {
      const self = this;
      this.mode = this.opts.mode;
      this.present = this.opts.present;
      this.canvas = $('cv');
      this.start(this.mode);
      // safety net: nothing presented within 5 s (or the worker threw at init) -> draw on the main thread
      setTimeout(function chk() {
        if (self.gotFrame || self.fellBack) return;
        if (document.hidden) { setTimeout(chk, 5000); return; }
        self.fallback('no frame presented within 5 s');
      }, 5000);
    },
    /* bitmap mode: the visible canvas only shows what the worker posts */
    openDisplay: function () {
      const c = this.canvas;
      let ctx = null;
      if (this.present === 'br') {
        try { ctx = c.getContext('bitmaprenderer', { alpha: false }); } catch (e) { ctx = null; }
        if (!ctx) { this.present = '2d'; console.error('[game] bitmaprenderer unavailable, using 2d drawImage'); }
      }
      if (!ctx) ctx = c.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('no canvas context for presenting frames');
      this.ctx = ctx;
    },
    start: function (mode) {
      const self = this;
      try {
        const size = cssSize();
        if (mode === 'main') { this.startMain(size); return; }
        // v4: the cast part sources travel as a const; RENDER_WORKER_MAIN evals them after its pen kit is defined
        const plan = this.plan || (this.plan = tierPlan(size));
        let src = 'const PerfTier=(' + PERF_TIER_MAKE.toString() + ')();\nconst CAST_PART_SRC=' + JSON.stringify(CAST_FNS.map(function (f) { return f.toString(); })) + ';\n(' + RENDER_WORKER_MAIN.toString() + ')()';
        let off = null;
        if (DEBUG && params.get('failworker') === 'init') src = 'throw new Error("failworker test");';   // test hook: worker dies at load
        else if (DEBUG && params.get('failworker') === 'silent') src = '';   // test hook: worker loads but never draws
        if (mode === 'transfer') off = this.canvas.transferControlToOffscreen();
        else this.openDisplay();
        const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        const gen = ++this.gen;
        this.worker = new Worker(url);
        this.worker.onmessage = function (ev) { self.onMessage(ev, gen); };
        this.worker.onerror = function (e) {
          console.error('[worker.onerror] ' + (e && e.message || 'load/parse error') + ' @' + (e && e.lineno) + ':' + (e && e.colno));
          if (gen === self.gen && !self.gotFrame) self.fallback('worker error');
        };
        this.worker.postMessage({ type: 'init', mode: mode, canvas: off, cssW: size.w, cssH: size.h, dpr: size.dpr, lowMem: LOW_MEM, perf: params.has('perf') ? (+params.get('perf') || 1) : 0, ft: DEBUG && params.has('pv') ? 1 : 0, slow: +params.get('slow') || 1, async: ASYNC_BUILD, tier: plan.tier, tierSrc: plan.src, bench: plan.bench, prior: plan.prior }, off ? [off] : []);
        this.ok = true;
      } catch (e) {
        console.error('[game] cannot start render worker (' + mode + '): ' + (e && (e.stack || e.message || e)));
        this.fallback('start threw');
      }
    },
    /* no Worker: RENDER_WORKER_MAIN runs here on the real canvas; messages are shuttled through setTimeout */
    startMain: function (size) {
      const self = this;
      this.canvas = this.freshCanvas();
      const gen = ++this.gen;
      const host = {
        castSrc: CAST_FNS.map(function (f) { return f.toString(); }),
        post: function (m) { setTimeout(function () { self.onMessage({ data: m }, gen); }, 0); },
        handler: null
      };
      RENDER_WORKER_MAIN(host);
      this.worker = {
        postMessage: function (m) {
          let c = m;
          if (m.type === 'scene' || m.type === 'stage') { try { c = JSON.parse(JSON.stringify(m)); } catch (e) { c = m; } }
          setTimeout(function () { host.handler({ data: c }); }, 0);
        },
        terminate: function () { const h = host.handler; host.handler = function () {}; if (h) h({ data: { type: 'stop' } }); }   // stop its rAF/timer loops
      };
      this.mode = 'main';
      const plan = this.plan || (this.plan = tierPlan(size));
      this.worker.postMessage({ type: 'init', mode: 'transfer', canvas: this.canvas, cssW: size.w, cssH: size.h, dpr: size.dpr, lowMem: true, perf: params.has('perf') ? (+params.get('perf') || 1) : 0, slow: +params.get('slow') || 1, async: ASYNC_BUILD, tier: plan.tier, tierSrc: plan.src, bench: plan.bench, prior: plan.prior });
      this.ok = true;
    },
    /* a canvas that already has a context (or was transferred) cannot be reused: swap in a new element */
    freshCanvas: function () {
      const old = $('cv');
      const c = document.createElement('canvas');
      c.id = 'cv';
      c.className = old.className;
      old.parentNode.replaceChild(c, old);
      bindCanvas(c);
      return c;
    },
    fallback: function (why) {
      if (this.fellBack) return;
      this.fellBack = true;
      this.why = why;
      console.error('[game] render fallback to the main thread: ' + why);
      try { if (this.worker) this.worker.terminate(); } catch (e) { /* ignore */ }
      this.worker = null;
      this.present = '2d';
      this.gotFrame = false;
      if (this.tierNow && this.plan) this.plan = { tier: this.tierNow.tier, src: this.plan.src === 'url' ? 'url' : 'cache', bench: false, prior: this.plan.prior, px: this.plan.px };
      try {
        this.start('main');
        // replay what the dead worker had been told
        const L = this.last, w = this.worker;
        if (L.stage) w.postMessage(L.stage);
        for (const wn in this.worlds) w.postMessage(Object.assign({}, this.worlds[wn], { lazy: true }));   // layouts only: the backgrounds are built when drawn
        if (L.scene) w.postMessage(L.scene);
        if (L.vis) w.postMessage(L.vis);
        for (const id in this.pendingMsg) w.postMessage(this.pendingMsg[id]);
      } catch (e) {
        console.error('[game] main-thread fallback failed: ' + (e && (e.stack || e.message || e)));
      }
    },
    post: function (msg) {
      if (msg.type === 'scene' || msg.type === 'stage') this.last[msg.type] = msg;
      else if (msg.type === 'world') this.worlds[msg.world.w] = msg;
      else if (msg.type === 'visibility') this.last.vis = msg;
      if (this.worker) this.worker.postMessage(msg);
    },
    /* bitmap mode: put the worker's frame on the visible canvas, then tell it to send the next one.
       gotFrame / frames only count frames that were really presented. */
    showFrame: function (bmp) {
      let ok = false;
      try {
        if (this.ctx.transferFromImageBitmap) this.ctx.transferFromImageBitmap(bmp);
        else {
          if (this.canvas.width !== bmp.width || this.canvas.height !== bmp.height) { this.canvas.width = bmp.width; this.canvas.height = bmp.height; }
          this.ctx.drawImage(bmp, 0, 0);
          if (bmp.close) bmp.close();
        }
        ok = true;
      } catch (e) {
        try { if (bmp.close) bmp.close(); } catch (e2) { /* ignore */ }
        if (this.presentFails === 0) console.error('[game] showing frame failed: ' + (e && e.message));
      }
      if (ok) { this.frames++; this.gotFrame = true; this.presentFails = 0; if (DEBUG && window.__onPresent) window.__onPresent(performance.timeOrigin + performance.now(), this.frames); }   // (attack preview page: frame-time graph)
      else if (++this.presentFails >= 5) this.presentBroken();
      if (this.worker) this.worker.postMessage({ type: 'ack' });
    },
    /* 5 frames in a row could not be shown: try 2d drawImage on a fresh canvas, then the main-thread fallback */
    presentBroken: function () {
      this.presentFails = 0;
      if (this.present === 'br') {
        console.error('[game] bitmaprenderer presenting failed 5x: switching to 2d drawImage on a fresh canvas');
        this.present = '2d';
        try { this.canvas = this.freshCanvas(); this.openDisplay(); return; } catch (e) { console.error('[game] 2d present setup failed: ' + (e && e.message)); }
      }
      this.fallback('present failed');
    },
    onMessage: function (ev, gen) {
      const m = ev.data;
      if (!m) return;
      if (gen !== undefined && gen !== this.gen) {   // reply of a worker that was replaced (fallback): drop it, free its bitmap
        if (m.bitmap && m.bitmap.close) m.bitmap.close();
        return;
      }
      switch (m.type) {
        case 'frame':
          if (this.mode !== 'bitmap') { if (m.bitmap && m.bitmap.close) m.bitmap.close(); break; }
          this.showFrame(m.bitmap);
          break;
        case 'ft': if (DEBUG && window.__onPresent) window.__onPresent(m.t, m.n); break;   // transfer mode (?debug&pv): one message per frame drawn by the worker
        case 'firstframe': if (this.mode !== 'bitmap') this.gotFrame = true; break;   // bitmap mode: only a presented frame counts
        case 'icon': {
          const cb = this.pending[m.reqId];
          delete this.pending[m.reqId];
          delete this.pendingMsg[m.reqId];
          if (cb) cb(m.bitmap);
          else if (m.bitmap && m.bitmap.close) m.bitmap.close();   // timed out meanwhile: nobody will use it
          break;
        }
        case 'log': console.error('[w] ' + m.text); break;
        case 'error': console.error('[w] WORKER ERROR ' + (m.message || m.msg || m.error || JSON.stringify(m))); break;
        case 'fatal': console.error('[w] FATAL ' + m.msg); this.fallback('worker fatal'); break;
        case 'stats': this.stats = m; dbg('worker', JSON.stringify(m)); break;
        case 'tier': this.tierNow = m; this.saveTier(m); dbg('worker', JSON.stringify(m)); break;   // benchmark result / ~30 s of play / page hidden
        case 'ready': if (this.mode !== 'bitmap') this.gotFrame = true; dbg('worker', JSON.stringify(m)); break;
        case 'perf': (window.__perf = window.__perf || []).push.apply(window.__perf, m.rows); break;   // ?perf=1 timeline
        case 'cachestat': dbg('worker', JSON.stringify(m)); break;   // only logged in ?debug
        default: break;
      }
    },
    /* remember the tier for the next launch (not for ?tier= test runs and ?auto= runs) */
    saveTier: function (m) {
      if (AUTO || (this.plan && this.plan.src === 'url')) return;
      try { localStorage.setItem(PerfTier.KEY, PerfTier.makeStore(m.tier, m.score || (this.plan && this.plan.score) || 0, m.cost, this.plan ? this.plan.px : 0, Date.now())); } catch (e) { /* storage blocked */ }
    },
    /* numbers for the diagnostics overlay */
    info: function () {
      const st = this.stats || {};
      return {
        mode: this.mode, present: this.present, preset: this.opts.preset, low: LOW_MEM, fellBack: this.fellBack, why: this.why,
        dpr: cssSize().dpr, gotFrame: this.gotFrame, bw: st.bw, bh: st.bh,
        tier: st.tier || (this.plan && this.plan.tier), tierSrc: st.tierSrc || (this.plan && this.plan.src), fpsCap: st.FPS, cost: st.cost, score: st.score, bp: st.bp, skips: st.skips, downs60: st.downs60, boosts: st.boosts, aborts: st.aborts, fpsEff: st.eff,
        frames: this.mode === 'bitmap' ? this.frames : (st.total || 0),
        fps: this.mode === 'bitmap' || st.fps === undefined ? undefined : st.fps
      };
    },
    /* resolves with an ImageBitmap (cached), or null if the worker is silent */
    icon: function (what, size, glow) {
      const key = JSON.stringify(what) + '@' + size + (glow ? 'g' : '');
      const hit = this.cache.get(key);
      if (hit) { this.cache.delete(key); this.cache.set(key, hit); return hit; }   // refresh LRU position
      const self = this;
      const p = new Promise(function (resolve) {
        if (!self.worker) { resolve(null); return; }
        const id = self.reqId++;
        const t0 = performance.now();
        const msg = { type: 'icon', reqId: id, what: what, size: size, glow: !!glow };
        self.pending[id] = function (bm) { dbg('icon', JSON.stringify(what), Math.round(performance.now() - t0) + 'ms'); resolve(bm); };
        self.pendingMsg[id] = msg;
        self.worker.postMessage(msg);
        setTimeout(function () {
          if (self.pending[id]) { delete self.pending[id]; delete self.pendingMsg[id]; resolve(null); }
        }, 6000);
      });
      this.cache.set(key, p);
      p.then(function (bm) { if (!bm && self.cache.get(key) === p) self.cache.delete(key); });   // failed/timed-out: retry next time
      while (this.cache.size > ICON_CACHE_MAX) {   // evict the least recently used icon and free its bitmap
        const old = this.cache.keys().next().value;
        const op = this.cache.get(old);
        this.cache.delete(old);
        op.then(function (bm) { if (bm && bm.close) bm.close(); });
      }
      return p;
    }
  };
  if (window.Diag) window.Diag.provider = function () { return Rn.info(); };

  /* A small canvas filled with the worker's icon (bitmaprenderer, or 2d drawImage when Rn.present is '2d'). */
  function iconCanvas(what, cssPx, cls, glow) {
    const px = Math.round(cssPx * Math.min(2, window.devicePixelRatio || 1));
    const c = document.createElement('canvas');
    c.width = px;
    c.height = px;
    c.className = 'icon' + (cls ? ' ' + cls : '');
    c.style.width = cssPx + 'px';
    c.style.height = cssPx + 'px';
    const br = Rn.present === 'br';
    let ctx = null;
    try { ctx = br ? c.getContext('bitmaprenderer') : c.getContext('2d'); } catch (e) { ctx = null; }
    Rn.icon(what, px, glow).then(function (bm) {
      if (!bm || !ctx) return;
      if (!br) { ctx.drawImage(bm, 0, 0, px, px); return; }
      return createImageBitmap(bm).then(function (copy) { ctx.transferFromImageBitmap(copy); });
    }).catch(function (e) { console.error('[game] icon draw failed: ' + (e && e.message)); });
    return c;
  }

  // ======================================================================
  // 4. Layout (fit 960x600 into the window, keep aspect)
  // ======================================================================
  let uiScale = 1;
  function cssSize() {
    return { w: Math.round(960 * uiScale), h: Math.round(600 * uiScale), dpr: Math.min(2, window.devicePixelRatio || 1) };
  }
  let fitTimer = 0;
  function fit() {
    uiScale = Math.min(window.innerWidth / W, (window.innerHeight - (DEBUG && window.__PV_BAR ? window.__PV_BAR : 0)) / H);   // (__PV_BAR: the attack preview page's control bar)
    const stage = $('stage');
    stage.style.width = Math.round(W * uiScale) + 'px';
    stage.style.height = Math.round(H * uiScale) + 'px';
    $('ui').style.transform = 'scale(' + uiScale + ')';
    clearTimeout(fitTimer);
    fitTimer = setTimeout(function () {
      const s = cssSize();
      Rn.post({ type: 'resize', cssW: s.w, cssH: s.h, dpr: s.dpr });
    }, 80);
  }

  // ======================================================================
  // 5. Game state, timers, modals, toast
  // ======================================================================
  const G = {
    state: 'boot',
    clock: 0,
    timers: [],
    stage: null,
    battle: null,
    hp: 50,
    freeze: false,
    stageWorld: 1
  };

  let introWarmed = false;                 // hero select posted 'introwarm' (warmIntroSoon) and no intro has taken it over yet
  let cutHold = null;                      // after the Thầy Cú appearance cutscene: { t0 } = its last frame idles under the twist dialogue (see playCut)
  function setState(n) {
    dbg('state', G.state, '->', n);
    if (cutHold && n !== 'intro') { cutHold = null; Rn.post({ type: 'introend' }); }   // the held art is over: free the worker's layers
    if (introWarmed && n !== 'intro' && n !== 'heroselect') { introWarmed = false; Rn.post({ type: 'introend' }); }   // hero select left without the story (◀ Về): drop its warmed layers + queued jobs
    G.state = n;
    musicForState(n);
  }

  /* background music per screen: title / hero / world map -> overworld; stage map -> field; battle -> battle | boss | final (Thầy Cú) */
  function musicForState(n) {
    if (!window.Music) return;
    try {
      const w = (G.stage && G.stage.meta && G.stage.meta.world) || 1;
      if (n === 'map') Music.scene('field', w);
      else if (n === 'battle' && G.battle) Music.scene(G.battle.bossId === 'CU' ? 'final' : (G.battle.kind !== 'mob' ? 'boss' : 'battle'), w);
      else if (n === 'title' || n === 'heroselect' || n === 'stageselect') Music.scene('overworld', stageMeta(firstOpenStage()).world);
    } catch (e) { /* music never blocks the game */ }
  }

  function later(sec, fn) {
    G.timers.push({ at: G.clock + sec, fn: fn });
  }

  function runTimers() {
    if (!G.timers.length) return;
    const due = [];
    G.timers = G.timers.filter(function (t) {
      if (t.at <= G.clock) { due.push(t); return false; }
      return true;
    });
    due.forEach(function (t) { t.fn(); });
  }

  const modalStack = [];
  const keys = new Set();

  function openModal(box, opts) {
    opts = opts || {};
    const bg = h('div', { class: 'modal-bg' + (opts.bottom ? ' bottom' : '') }, box);
    $('modals').appendChild(bg);
    const m = { el: bg, onKey: opts.onKey || null, name: opts.name || 'modal' };
    modalStack.push(m);
    $('ui').classList.add('modal-open');
    keys.clear();
    dbg('modal open', m.name);
    return m;
  }

  function closeModal(m) {
    const i = modalStack.indexOf(m);
    if (i >= 0) modalStack.splice(i, 1);
    if (m.el.parentNode) m.el.parentNode.removeChild(m.el);
    if (!modalStack.length) $('ui').classList.remove('modal-open');
    dbg('modal close', m.name);
  }

  function closeAllModals() {
    while (modalStack.length) closeModal(modalStack[modalStack.length - 1]);
  }

  let toastTimer = 0;
  function toast(text, ms) {
    const t = $('toast');
    t.textContent = text;
    // overworld: the area card sits at the top for southern areas, so the toast goes to the bottom then (never on top of the card)
    const onTop = G.state === 'stageselect' && owPanelNode >= 0 && Overworld.LAYOUT[viewWorld].nodes[owPanelNode].y > 300;
    t.style.top = onTop ? 'auto' : '';
    t.style.bottom = onTop ? '16px' : '';
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, ms || 2000);
  }

  /* info / confirm dialogs. buttons = [{label, cls, fn}] */
  function dialogBox(title, bodyNodes, buttons, name) {
    let modal = null;
    let defIdx = 0;   // Enter/Space default: the button flagged safe (cancel) wins over the first one
    buttons.forEach(function (b, i) { if (b.safe && !buttons[defIdx].safe) defIdx = i; });
    const btnEls = buttons.map(function (b) {
      return h('button', {
        class: 'btn ' + (b.cls || ''),
        onclick: function () {
          Snd.play('click');
          closeModal(modal);
          if (b.fn) b.fn();
        }
      }, b.label);
    });
    const box = h('div', { class: 'modal-box' }, h('h2', { text: title }), bodyNodes, h('div', { class: 'modal-btns' }, btnEls));
    modal = openModal(box, {
      name: name || 'dialog',
      onKey: function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          (btnEls[defIdx] || btnEls[0]).click();
        } else if (e.key === 'Escape') {   // Escape / Android Back = the safe button ("Thôi"), never the destructive one
          const si = buttons.findIndex(function (b) { return b.safe; });
          if (si >= 0) { e.preventDefault(); btnEls[si].click(); }
        }
      }
    });
    if (defIdx > 0 || buttons[0].safe) btnEls[defIdx].focus(); // destructive dialogs: the safe button is focused
    return modal;
  }

  // ======================================================================
  // 6. Story dialogs
  // ======================================================================
  function speaker(who) {
    if (who === 'hero') return { name: heroName(save.hero), what: { hero: save.hero || 'H01' } };
    if (who === 'mentor' || who === 'rival') { const c = castOf(who); return { name: c.name, what: { hero: c.id } }; }
    if (Story.bosses[who]) return { name: Story.bosses[who].name + ' - ' + Story.bosses[who].title, what: { boss: who } };
    return Story.speakers[who] || { name: '', emoji: '📖' };
  }

  function playStory(lines, done) {
    if (!lines || !lines.length) { if (done) done(); return; }
    let i = 0;
    const pic = h('div', { class: 'dlg-pic' });
    const name = h('div', { class: 'dlg-name' });
    const text = h('div', { class: 'dlg-text' });
    const next = h('button', { class: 'btn green', onclick: function () { advance(); } }, 'Tiếp ▶');
    const skip = h('button', { class: 'btn small ghost dlg-skip', onclick: function () { finish(); } }, 'Bỏ qua ⏭');
    const box = h('div', { class: 'dlg' }, pic, h('div', { class: 'dlg-body' }, name, text, h('div', { class: 'dlg-next' }, next)), skip);
    const m = openModal(box, {
      bottom: true,
      name: 'story',
      onKey: function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); advance(); }
      }
    });
    function show() {
      const l = lines[i];
      const sp = speaker(l.who);
      name.textContent = sp.name || '';
      text.textContent = l.text.replace(/\{hero\}/g, heroName(save.hero))
        .replace(/\{mentor\}/g, castOf('mentor').name).replace(/\{rival\}/g, castOf('rival').name);
      pic.innerHTML = '';
      if (sp.what) pic.appendChild(iconCanvas(sp.what, 120));
      else pic.textContent = sp.emoji || '📖';
      next.textContent = i === lines.length - 1 ? 'Xong ✔' : 'Tiếp ▶';
    }
    function advance() {
      Snd.play('click');
      i++;
      if (i >= lines.length) finish();
      else show();
    }
    function finish() {
      if (m.closed) return;
      m.closed = true;
      closeModal(m);
      if (done) done();
    }
    show();
  }

  // ---- v5 hints: the mental-math walkthrough after a wrong answer + the Thẻ Gợi Ý card ----
  /* MathGen.steps(prob) -> { lines:[...], answer, hint?:[...] } or null (the generator may not have it yet / throws: then only the answer is shown) */
  function stepsOf(prob) {
    try {
      if (window.MathGen && typeof MathGen.steps === 'function') {
        const s = MathGen.steps(prob);
        if (s && Array.isArray(s.lines) && s.lines.length) return s;
      }
    } catch (e) { /* a broken walkthrough never blocks the fight */ }
    return null;
  }
  /* hint lines never contain the final answer: steps.hint, else every line but the last */
  function hintLinesOf(s) {
    if (!s) return [];
    const l = Array.isArray(s.hint) ? s.hint : s.lines.slice(0, -1);
    return l.map(String).filter(function (x) { return x !== ''; });
  }
  function answerLabel(prob) { return prob.answerText + (prob.unit ? ' ' + prob.unit : ''); }

  /* bottom dialogue like playStory (portrait + name + text) with ONE button; the speaker's voice "calls in" (echo rings round the portrait).
     o = { who:'mentor'|'rival', intro, lines:[...], last:bool (the final line is the answer: highlighted), answer:'Đáp án đúng: X'|null, btn, onDone } */
  function hintDialog(o) {
    const ui = Story.ui.hintDlg;
    const sp = speaker(o.who);
    const pic = h('div', { class: 'dlg-pic echo' });
    if (sp.what) pic.appendChild(iconCanvas(sp.what, 120)); else pic.textContent = sp.emoji || '🦉';
    const lines = (o.lines || []).map(function (t, i, a) { return h('div', { class: 'hd-line' + (o.last && i === a.length - 1 ? ' last' : ''), text: t }); });
    const nm = h('div', { class: 'dlg-name' }, sp.name || '');
    const text = h('div', { class: 'dlg-text hd-intro', text: o.intro || '' });
    const qEl = o.question ? h('div', { class: 'hd-q', text: '❓ ' + o.question }) : null;   // the dialogue covers the orb: repeat the question
    const btn = h('button', { class: 'btn green', onclick: function () { done(); } }, o.btn || ui.cont);
    const box = h('div', { class: 'dlg hintdlg' }, pic,
      h('div', { class: 'dlg-body' }, nm, text, qEl, h('div', { class: 'hd-lines' }, lines), o.answer ? h('div', { class: 'hd-answer', text: o.answer }) : null, h('div', { class: 'dlg-next' }, btn)));
    let closed = false;
    const m = openModal(box, {
      bottom: true,
      name: 'hint',
      onKey: function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); done(); }   // Escape = Android BACK too
      }
    });
    if (window.Music && Music.busy) Music.busy(true);
    function done() {
      if (closed) return;
      closed = true;
      Snd.play('click');
      closeModal(m);
      if (window.Music && Music.busy) Music.busy(false);
      if (o.onDone) o.onDone();
    }
    btn.focus();
    return m;
  }

  // ---- story intro cutscene: js/intro.js = logic + subtitles overlay, the art is the worker's 'intro' scene mode ----
  let introCtl = null;
  let introHold = false;                   // debug (?auto=intro&hold=1): freezes the intro clock for screenshots
  /* done(skipped) runs when the intro ends. The "seen" flag is set at the start, so quitting halfway never makes it replay by itself.
     preload: New Game, the world 1 map is built while the last beat plays. */
  function playIntro(done, preload) {
    if (!window.Intro || introCtl) { if (done) done(false); return; }
    Snd.ensure();
    closeAllModals();
    showHud(false);
    $('battle').classList.add('hidden');
    showScreen('');
    setState('intro');
    Intro.markSeen(save);
    persist();
    if (window.Music) { try { Music.scene('overworld', 1); } catch (e) { /* music never blocks the game */ } }
    introWarmed = false;   // this intro ends with its own 'introend'
    clearTimeout(introWarmT);
    Rn.post({ type: 'introwarm', cast: Intro.castFor(save.hero, castOf('rival').id), star: save.hero });
    introCtl = Intro.play({
      root: $('ui'), hero: save.hero, rival: castOf('rival').id, voice: save.sound !== false,
      sfx: function (n) { Snd.play(n); },
      onBeat: function (i) { if (preload && i === Intro.BEATS.length - 1) owPostWorld(1); },
      done: function (skipped) {
        introCtl = null;
        Rn.post({ type: 'introend' });
        if (G.state === 'intro') setState('heroselect');   // the ceremony dialog (or the next screen) takes over from here
        if (done) done(skipped);
      }
    });
  }
  /* Hero select: the New Game story starts right after "Bắt đầu". Its backgrounds, bosses and the picked hero are built by the worker now, while the kid reads
     (idle jobs), so the first seconds of the story do not stutter on cache builds. The real cast (with the rival) is warmed again by playIntro. */
  let introWarmT = 0;
  function warmIntroSoon(hero) {
    clearTimeout(introWarmT);
    if (!window.Intro) return;
    introWarmT = setTimeout(function () { if (G.state === 'heroselect' && !introCtl) { introWarmed = true; Rn.post({ type: 'introwarm', cast: Intro.castFor(hero, null), star: hero }); } }, 500);
  }
  function replayIntro() {                 // "📖 Xem lại truyện" (title / settings): afterwards back to where the kid was
    Snd.play('click');
    playIntro(G.state === 'stageselect' ? showStages : showTitle);
  }

  /* Two more cutscenes on the same engine (js/intro.js SCENES, art = worker kinds 'cu' / 'end'):
     'cu'  Thầy Cú appears, ~5.6 s: after Lỗi 404 falls, before the twist dialogue (afterWin). A tap / "Bỏ qua" / Escape / BACK skips it. Its last frame keeps
           idling (cutHold) under the dialogue until the Thầy Cú fight starts (setState leaves 'intro').
     'end' the ending: after Thầy Cú + the ending dialogues; ends on a "HẾT" card whose one button goes to the title screen. */
  function playCut(kind, done) {
    if (!window.Intro || introCtl) { if (done) done(false); return null; }
    Snd.ensure();
    closeAllModals();
    showHud(false);
    $('battle').classList.add('hidden');
    showScreen('');
    setState('intro');
    if (window.Music && kind === 'end') { try { Music.scene('overworld', 1); } catch (e) { /* music never blocks the game */ } }
    Rn.post({ type: 'introwarm', kind: kind, cast: Intro.castFor(save.hero, castOf('rival').id), star: save.hero });
    introCtl = Intro.play({
      root: $('ui'), kind: kind, hero: save.hero, rival: castOf('rival').id, voice: false,
      sfx: function (n) { Snd.play(n); },
      done: function (skipped) {
        introCtl = null;
        if (kind === 'cu') cutHold = { t0: G.clock };   // keep the layers + the last frame for the dialogue
        else Rn.post({ type: 'introend' });
        if (done) done(skipped);
      }
    });
    return introCtl;
  }
  function endCutHold() { if (cutHold) { cutHold = null; Rn.post({ type: 'introend' }); } }
  /* the ending cutscene, then the title screen (the game is complete). Nothing is deleted: the save, the Rift Cores, "Xem lại truyện", New Game all stay. */
  function playEndCut() {
    Intro.markEndCut(save);
    // the game ends on the title screen (no walk to the portal any more): stage 39 is cleared HERE and its session dropped,
    // otherwise it stays uncleared and "Chơi tiếp" would reopen the finished stage
    const st = G.stage;
    if (st && st.s === 39 && !st.done) {
      st.done = true;
      clearSession();
      const stars = st.total ? Balance.stars(st.correct, st.total, st.timeSum / st.total) : 3;
      if (save.cleared[39] == null || stars > save.cleared[39]) save.cleared[39] = stars;
    }
    persist();
    playCut('end', function () { G.battle = null; showTitle(); });
  }
  function replayEnding() {                // "🎬 Xem lại kết thúc" (title, only after the game was completed)
    Snd.play('click');
    playCut('end', showTitle);
  }

  // ======================================================================
  // 7. HUD
  // ======================================================================
  let hudHero = null;
  let hudWeaponKey = '';
  /* The very first layout of the HUD / battle panel loads and shapes their fonts (emoji, fallback faces): measured ~45 ms (HUD) and
     ~90 ms (battle panel) of one layout task on a desktop = a 0.2-0.4 s freeze on a phone when the first stage / first fight starts
     (bitmap mode: the worker also waits for the blocked main thread). Lay both out once, invisibly, while the title screen is up. */
  let layersWarm = false;
  function warmLayers() {
    if (layersWarm) return;
    layersWarm = true;
    ['hud', 'battle'].forEach(function (id, i) {
      setTimeout(function () {
        const el = $(id);
        if (!el || !el.classList.contains('hidden')) return;   // already on screen: nothing to warm
        el.style.visibility = 'hidden';
        el.classList.remove('hidden');
        void el.offsetWidth;                                     // forced layout (same task: never painted)
        el.classList.add('hidden');
        el.style.visibility = '';
      }, 500 + i * 400);
    });
  }
  function showHud(on) {
    $('hud').classList.toggle('hidden', !on);
    if (on) updateHud(true);
  }

  function updateHud(force) {
    const P = pStats();
    const maxHp = P.maxHp;
    const hp = clamp(G.hp, 0, maxHp);
    const lvKey = save.rank + '|' + save.level + '|' + (P.atk + weaponAtk());
    const lvEl = $('hud-lv');
    if (lvEl.dataset.k !== lvKey) {
      lvEl.dataset.k = lvKey;
      lvEl.innerHTML = '';
      lvEl.style.whiteSpace = 'nowrap';
      lvEl.style.fontSize = '14px';
      lvEl.appendChild(rankBadge(save.rank));
      lvEl.appendChild(document.createTextNode('Lv ' + save.level + ' • ATK ' + (P.atk + weaponAtk())));
    }
    $('hud-hp-fill').style.width = (hp / maxHp * 100) + '%';
    $('hud-hp-txt').textContent = hp + '/' + maxHp;
    $('hud-hp-fill').parentNode.classList.toggle('low', hp / maxHp < 0.3);
    const need = Balance.xpToNext(save.level);
    $('hud-xp-fill').style.width = save.level >= MAX_LEVEL ? '100%' : clamp(save.xp / need * 100, 0, 100) + '%';
    $('hud-hint').textContent = '🃏 ' + save.hints;
    if (force || hudHero !== save.hero) {
      hudHero = save.hero;
      const p = $('hud-portrait');
      p.innerHTML = '';
      p.appendChild(iconCanvas({ hero: save.hero || 'H01' }, 46));
    }
    const w = equipped();
    const wkey = w ? w.id : 'none';
    if (force || wkey !== hudWeaponKey) {
      hudWeaponKey = wkey;
      const el = $('hud-weapon');
      el.innerHTML = '';
      if (w) {
        el.style.borderColor = rar(w.rarity).color;
        el.appendChild(iconCanvas({ weapon: { type: w.type, rarity: w.rarity } }, 32));
        el.appendChild(document.createTextNode('+' + w.atk));
      } else {
        el.style.borderColor = '';
        el.textContent = '✊ tay không';
      }
    }
    const sh = $('hud-shards');
    sh.title = Story.ui.coreTip;
    if (force || !sh.firstChild) {
      sh.innerHTML = '';
      for (let i = 1; i <= 5; i++) {
        sh.appendChild(h('span', { class: save.shards.indexOf(i) >= 0 ? '' : 'off' }, Story.ui.coreIcon));
      }
    }
  }

  // ======================================================================
  // 8. Menu screens: title, hero select, settings, stage select
  // ======================================================================
  function showScreen(name) {
    ['title', 'hero', 'stages'].forEach(function (n) {
      $('scr-' + n).classList.toggle('on', n === name);
    });
  }

  function hasSave() { return !!save.hero; }

  function showTitle() {
    dbg('title; lore', (save.lore || []).join(','), 'hero', save.hero);
    owLastStage = -1;
    owPending = null;
    setState('title');
    showHud(false);
    $('battle').classList.add('hidden');
    closeAllModals();
    const s = $('scr-title');
    s.innerHTML = '';
    const row = [{ hero: 'H01' }, { boss: 'V31' }, { hero: 'H02' }, { boss: 'V01' }, { hero: 'H03' }]
      .map(function (w) { return iconCanvas(w, 88); });
    const btns = [
      h('button', { class: 'btn green big', onclick: onNewGame }, '✨ Chơi mới')
    ];
    const sess = hasSave() ? readSession() : null;
    if (sess) {
      btns.unshift(
        h('button', { class: 'btn yellow big', onclick: function () { resumeSession(sess); } }, '▶ Chơi tiếp'),
        h('button', { class: 'btn small ghost', onclick: function () { Snd.play('click'); showStages(); } }, '🗺 Về chọn màn'));
    } else if (hasSave()) {
      btns.unshift(h('button', { class: 'btn yellow big', onclick: function () { Snd.play('click'); showStages(); } }, '▶ Tiếp tục'));
    }
    btns.push(h('button', { class: 'btn blue', onclick: function () { Snd.play('click'); openSettings(); } }, '⚙ Cài đặt'));
    const finished = !!(window.Intro && Intro.completed(save));   // the ending was played: the title shows a "completed" badge + the ending replay
    const storyBtn = window.Intro ? h('button', { class: 'btn small ghost', onclick: replayIntro }, '📖 Xem lại truyện') : null;
    if (finished) btns.push(h('div', { class: 'title-small-row' }, storyBtn, h('button', { class: 'btn small ghost', onclick: replayEnding }, '🎬 Xem lại kết thúc')));
    else if (storyBtn) btns.push(storyBtn);
    s.appendChild(h('div', { class: 'title-wrap' },
      h('div', { class: 'title-main' }, 'Vương Quốc', h('br'), 'Số Học'),
      h('div', { class: 'title-sub' }, Story.ui.titleSub),
      finished ? h('div', { class: 'title-done' }, '🏆 Đã hoàn thành') : null));
    s.appendChild(h('div', { class: 'title-row' }, row));
    s.appendChild(h('div', { class: 'title-btns' }, btns));
    showScreen('title');
  }

  function onNewGame() {
    Snd.ensure();
    Snd.play('click');
    if (hasSave()) {
      dialogBox('Chơi mới?', h('p', { text: 'Bắt đầu lại sẽ xóa tiến trình cũ. Chắc chắn không?' }), [
        { label: 'Chơi mới', cls: 'green', fn: showHeroSelect },
        { label: 'Thôi', cls: 'ghost', safe: true }
      ], 'confirm-new');
    } else {
      showHeroSelect();
    }
  }

  function showHeroSelect(preselect) {
    setState('heroselect');
    showHud(false);
    const s = $('scr-hero');
    s.innerHTML = '';
    let chosen = null;
    const goBtn = h('button', { class: 'btn green big disabled', onclick: function () { if (chosen) startNewGame(chosen); } }, 'Bắt đầu ▶');
    const nameEl = h('div', { class: 'hero-pick-name', text: 'Chọn bạn đồng hành nhé!' });
    const descEl = h('div', { class: 'hero-pick-desc', text: 'Bấm vào một nhân vật để xem giới thiệu. Có 50 bạn đang chờ!' });
    const bigPic = h('div', { class: 'hero-pick-pic', text: '❔' });
    const grid = h('div', { class: 'hero-grid' });
    // icons are rendered by the worker only when their card scrolls into view (50 portraits would flood it)
    const io = (typeof IntersectionObserver === 'function') ? new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting && e.target._load) { e.target._load(); e.target._load = null; io.unobserve(e.target); } });
    }, { root: grid, rootMargin: '120px' }) : null;
    function select(card, id) {
      chosen = id;
      cards.forEach(function (c) { c.classList.toggle('sel', c === card); });
      nameEl.textContent = castName(id);
      descEl.textContent = CAST.desc[id] || '';
      bigPic.innerHTML = '';
      bigPic.appendChild(iconCanvas({ hero: id }, 96));
      goBtn.classList.remove('disabled');
      warmIntroSoon(id);
    }
    const cards = CAST.heroes.map(function (id) {
      const ph = document.createElement('div');
      ph.className = 'hc-icon';
      const card = h('button', { class: 'hero-card', title: castName(id), onclick: function () { Snd.play('click'); select(card, id); } },
        ph, h('span', { class: 'hc-name', text: castName(id) }));
      ph._load = function () { ph.appendChild(iconCanvas({ hero: id }, 64)); };
      if (io) io.observe(ph); else ph._load();
      return card;
    });
    cards.forEach(function (c) { grid.appendChild(c); });
    s.appendChild(h('div', { class: 'screen-head' },
      h('button', { class: 'btn small ghost', onclick: function () { Snd.play('click'); showTitle(); } }, '◀ Về'),
      h('h1', { text: 'Chọn nhân vật' }), h('span', { style: { width: '90px' } })));
    s.appendChild(grid);
    s.appendChild(h('div', { class: 'hero-foot' }, bigPic, h('div', { class: 'hero-pick-info' }, nameEl, descEl), goBtn));
    showScreen('hero');
    if (preselect && CAST.heroes.indexOf(preselect) >= 0) {
      const i = CAST.heroes.indexOf(preselect);
      select(cards[i], preselect);
      cards[i].scrollIntoView({ block: 'center' });
    }
  }

  function startNewGame(heroId) {
    Snd.play('click');
    const keepSound = save.sound;
    const keepMusic = save.music;
    save = defaultSave();           // seen.story is NOT carried over: a New Game always plays the story intro (it can be skipped with "Bỏ qua")
    save.sound = keepSound;
    save.music = keepMusic;
    save.hero = heroId;
    save.rival = pickRival(heroId, Math.random);   // a random other hero, fixed for this whole playthrough
    save.weapons = [Balance.makeWeapon(0, 0, Math.random)];
    save.equippedId = save.weapons[0].id;
    G.hp = pStats().maxHp;
    save.seen.intro = true;
    clearSession();
    persist();
    const ceremony = function () { showScreen('hero'); playStory(Story.intro, showStages); };   // hero-select backdrop behind the dialog, as before the intro existed
    if (window.Intro) playIntro(ceremony, true);   // the story cutscene always first on a New Game (skippable), then the rookie ceremony dialog
    else ceremony();
  }

  function openSettings() {
    let modal = null;
    const soundBtn = h('button', { class: 'btn small blue' });
    const refreshSound = function () { soundBtn.textContent = save.sound !== false ? '🔊 Đang bật' : '🔇 Đang tắt'; };
    soundBtn.addEventListener('click', function () {
      save.sound = save.sound === false;
      persist();
      refreshSound();
      Snd.ensure();
      Snd.play('click');
    });
    refreshSound();
    const musicBtn = h('button', { class: 'btn small blue' });
    const refreshMusic = function () { musicBtn.textContent = save.music !== false ? '🎵 Đang bật' : '🎵 Đang tắt'; };
    musicBtn.addEventListener('click', function () {
      save.music = save.music === false;
      persist();
      refreshMusic();
      Snd.ensure();
      if (window.Music) Music.setEnabled(save.music !== false);
      Snd.play('click');
    });
    refreshMusic();

    // parental gate: hold 3 s
    const fill = h('div', { class: 'fill' });
    const holdLabel = h('span', { text: save.unlockAll ? '🔓 Đã mở (bấm để khóa lại)' : '🔒 Giữ 3 giây để mở' });
    const holdBtn = h('button', { class: 'btn small pink hold-btn' }, fill, holdLabel);
    let holdStart = 0;
    let holdRaf = 0;
    function holdTick() {
      if (!holdStart) return;
      const f = clamp((performance.now() - holdStart) / 3000, 0, 1);
      fill.style.width = (f * 100) + '%';
      if (f >= 1) {
        holdStart = 0;
        save.unlockAll = true;
        persist();
        holdLabel.textContent = '🔓 Đã mở (bấm để khóa lại)';
        fill.style.width = '0';
        Snd.play('chest');
        toast('Đã mở khóa tất cả màn!');
        return;
      }
      holdRaf = requestAnimationFrame(holdTick);
    }
    function holdEnd() {
      holdStart = 0;
      cancelAnimationFrame(holdRaf);
      fill.style.width = '0';
    }
    holdBtn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (save.unlockAll) {
        save.unlockAll = false;
        persist();
        holdLabel.textContent = '🔒 Giữ 3 giây để mở';
        return;
      }
      if (holdStart) return;   // a hold is already running (multi-touch): keep exactly one rAF chain
      holdStart = performance.now();
      cancelAnimationFrame(holdRaf);
      holdRaf = requestAnimationFrame(holdTick);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { holdBtn.addEventListener(ev, holdEnd); });

    const resetBtn = h('button', {
      class: 'btn small red',
      onclick: function () {
        dialogBox('Xóa tiến trình?', h('p', { text: 'Toàn bộ tiến trình sẽ biến mất. Chắc chắn không?' }), [
          {
            label: 'Xóa hết', cls: 'red', fn: function () {
              const snd = save.sound;
              const mus = save.music;
              try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
              save = defaultSave();
              save.sound = snd;
              save.music = mus;
              clearSession();
              closeModal(modal);
              closeAllModals();
              showTitle();
            }
          },
          { label: 'Thôi', cls: 'ghost', safe: true }
        ], 'confirm-reset');
      }
    }, '🗑 Xóa tiến trình');

    const box = h('div', { class: 'modal-box', style: { width: '720px' } },
      h('h2', { text: '⚙ Cài đặt' }),
      h('div', { class: 'set-row' }, h('span', { text: 'Âm thanh' }), soundBtn),
      h('div', { class: 'set-row' }, h('span', { text: 'Nhạc nền' }), musicBtn),
      h('div', { class: 'set-row' }, h('span', { text: 'Mở khóa tất cả (phụ huynh)' }), holdBtn),
      h('div', { class: 'set-hint', text: 'Dành cho phụ huynh: nhảy thẳng tới Level cao hơn.' }),
      (window.Intro && (G.state === 'title' || G.state === 'stageselect'))
        ? h('div', { class: 'set-row' }, h('span', { text: 'Câu chuyện' }), h('button', { class: 'btn small blue', onclick: function () { holdEnd(); closeModal(modal); replayIntro(); } }, '📖 Xem lại truyện'))
        : null,
      h('div', { class: 'set-row' }, h('span', { text: 'Đòn đánh' }), h('button', { class: 'btn small blue', onclick: function () { Snd.play('click'); holdEnd(); persist(); location.href = 'attack-preview.html'; } }, '🎬 Xem thử đòn đánh')),   // the attack preview page (own page, never touches the save)
      h('div', { class: 'set-row' }, h('span', { text: 'Làm lại từ đầu' }), resetBtn),
      h('div', { class: 'modal-btns' }, h('button', { class: 'btn green', onclick: function () { Snd.play('click'); holdEnd(); closeModal(modal); if (G.state === 'stageselect') renderStages(); } }, 'Đóng')));
    modal = openModal(box, {
      name: 'settings',
      onKey: function (e) { if (e.key === 'Escape' || e.key === 'Enter') { holdEnd(); closeModal(modal); if (G.state === 'stageselect') renderStages(); } }
    });
  }

  // ---------- stage meta / unlocks ----------
  function stageMeta(s) {
    const world = Math.floor(s / 8) + 1;
    const k = s % 8;
    const area = Math.floor(k / 4) + 1;
    const wd = Story.worlds[world];
    return {
      s: s, world: world, k: k, area: area, stage: (k % 4) + 1, theme: wd.theme, grade: wd.grade,
      dungeon: area === 2,
      kind: k === 3 ? 'mini' : (k === 7 ? 'boss' : 'normal'),
      bossId: k === 3 ? wd.mini : (k === 7 ? wd.boss : null),
      name: area === 1 ? wd.name : wd.dungeon
    };
  }

  // v3: hard level gate to ENTER world w (in addition to beating the previous boss); unlock-all bypasses it
  function worldReqOf(w) { return Balance.worldReq ? Balance.worldReq(w) : 1; }
  function worldLevelOk(w) { return w === 1 || save.unlockAll || save.level >= worldReqOf(w); }
  function stageUnlocked(s) {
    if (s === 0 || save.unlockAll) return true;
    if (s % 8 === 0 && !worldLevelOk(s / 8 + 1)) return false;
    return save.cleared[s - 1] != null;
  }
  function reachedStage() { let r = 0; for (let s = 0; s < 40; s++) if (s === 0 || save.cleared[s - 1] != null) r = s; return r; }   // highest stage the player has reached (fusion output level)
  function worldUnlocked(w) { return w === 1 || save.unlockAll || (save.cleared[(w - 1) * 8 - 1] != null && worldLevelOk(w)); }
  function firstOpenStage() {
    for (let s = 0; s < 40; s++) {
      if (!stageUnlocked(s)) return Math.max(0, s - 1);   // gated (level) or not reached: stay on the last open stage
      if (save.cleared[s] == null) return s;
    }
    return 39;
  }

  // ---------- overworld: stage select is a region map drawn on the canvas (logic: js/overworld.js, art: render-worker.js) ----------
  let viewWorld = 1;
  let owState = null;               // Overworld machine: hero position, walking, arrival cutscene
  let owPanelNode = -1;             // area whose "Vào chơi" panel is open (-1: none)
  let owPending = null;             // arrival cutscene plan, played by the next showStages() (first clear of a stage only)
  let owLastStage = -1;             // stage the kid last entered: the hero waits on that area when coming back (replays: no cutscene)
  let owHold = false;               // debug (?hold=1): freezes the overworld clock for screenshots

  function owNodeView(w, k) {
    const s = (w - 1) * 8 + k;
    const unlocked = stageUnlocked(s);
    const stars = save.cleared[s];
    return { state: !unlocked ? 'locked' : (stars != null ? 'cleared' : (s === firstOpenStage() ? 'next' : 'open')), stars: stars || 0, boss: stageMeta(s).bossId };
  }
  /* what the map shows for world w: node states/stars, which road pieces are open (7 = exit to the next world, 8 = entry from the previous) */
  function owView(w) {
    const nodes = [];
    const roads = [];
    for (let k = 0; k < 8; k++) nodes.push(owNodeView(w, k));
    for (let k = 0; k < 7; k++) roads.push(stageUnlocked((w - 1) * 8 + k + 1) ? 1 : 0);
    const exitOpen = w < 5 && worldUnlocked(w + 1);
    roads.push(exitOpen ? 1 : 0, w > 1 && worldUnlocked(w) ? 1 : 0);
    return { nodes: nodes, roads: roads, exitLocked: w < 5 && !exitOpen };
  }
  function owCurrentNode(w) {         // first open, uncleared area of world w (else the last open one)
    for (let k = 0; k < 8; k++) {
      const s = (w - 1) * 8 + k;
      if (!stageUnlocked(s)) return Math.max(0, k - 1);
      if (save.cleared[s] == null) return k;
    }
    return 7;
  }
  function owPostWorld(w) {           // the worker builds (and caches) this world's background layer
    const m = Overworld.layoutMsg(w);
    const wd = Story.worlds[w];
    m.regions = ['Khu 1: ' + wd.name, 'Khu 2: ' + wd.dungeon];
    Rn.post({ type: 'world', world: m });
  }
  function owMusic(w) { if (window.Music) { try { Music.scene('overworld', w); } catch (e) { /* music never blocks the game */ } } }
  function owScene() { return Overworld.scene(owState, G.clock, owView(owState.world), save.hero || 'H01'); }

  function showStages() {
    clearSession();                       // leaving a stage (or never in one): nothing to resume
    setState('stageselect');
    showHud(false);
    $('battle').classList.add('hidden');
    const pending = owPending;
    owPending = null;
    let at = pending ? pending.world * 8 - 8 + pending.from : (owLastStage >= 0 ? owLastStage : firstOpenStage());
    if (!pending && !stageUnlocked(at)) at = firstOpenStage();   // parent re-locked unlock-all: the hero never waits on a locked area
    viewWorld = Math.floor(at / 8) + 1;
    dbg('overworld', 'at stage', at, 'cutscene', pending ? pending.kind + ' ' + pending.from + '->' + pending.to : 'none (replay / return)');
    owState = Overworld.create(viewWorld, at % 8);
    owPanelNode = -1;
    owPostWorld(viewWorld);
    owMusic(viewWorld);
    renderStages();
    showScreen('stages');
    if (pending) {
      if (pending.kind === 'world') owPostWorld(pending.nextWorld);   // the next map is built before the walk, not in the middle of it
      Overworld.travel(owState, pending);
      renderStages();
    } else owOpenPanel(owState.at);
  }

  let owWinSounded = false;           // stage-clear jingle already played; the arrival cutscene's own 'win' is skipped once
  function owOpenPanel(k) {
    owPanelNode = k;
    owLastStage = (owState.world - 1) * 8 + k;
    renderStages();
    prepareStage(owLastStage);
  }

  function owSwitchWorld(w) {
    viewWorld = w;
    owState = Overworld.create(w, owCurrentNode(w));
    owPostWorld(w);
    owMusic(w);
    owOpenPanel(owState.at);
  }

  /* events from the overworld machine: sound, world swap in the middle of the cutscene, arrival (panel opens) */
  function owEvents() {
    Overworld.takeEvents(owState).forEach(function (e) {
      dbg('overworld event', JSON.stringify(e));
      if (e.type === 'sfx') {   // the stage-clear dialog already played the 'win' jingle: not again at the cutscene start; the lock-break chime must not cut a jingle off
        if (e.name === 'win' && owWinSounded) owWinSounded = false;
        else Snd.play(e.name === 'chest' ? 'unlock' : e.name);
      }
      else if (e.type === 'switchWorld') { viewWorld = e.to; owMusic(e.to); renderStages(); }
      else if (e.type === 'arrive' || e.type === 'cutDone') owOpenPanel(e.node);
    });
  }

  /* tap on the map (logical 960x600 coordinates) */
  function onOverworldTap(x, y) {
    if (!owState) return;
    if (owState.cut) { Overworld.skip(owState); owEvents(); return; }   // tap anywhere: jump to the end of the cutscene
    const k = Overworld.hitNode(owState.world, x, y);
    if (k < 0) return;
    const s = (owState.world - 1) * 8 + k;
    if (!stageUnlocked(s)) {
      const w = owState.world;
      toast(k === 0 && w > 1 && !worldLevelOk(w) ? 'Cần Lv ' + worldReqOf(w) + ' để vào Level ' + Story.worlds[w].grade + '. Hãy luyện thêm ở các màn trước!' : 'Hãy hoàn thành khu vực trước! 🔒', 3000);
      return;
    }
    Snd.ensure();
    Snd.play('click');
    if (Overworld.walkTo(owState, k) === 'here') owOpenPanel(k);
    else if (owPanelNode >= 0) { owPanelNode = -1; renderStages(); }
  }

  function starsText(n, big) {
    const sp = h('div', { class: big ? 'stars-big' : 'node-stars' });
    for (let i = 1; i <= 3; i++) sp.appendChild(h('span', { class: i <= n ? '' : 'off', text: '★' }));
    return sp;
  }

  function renderStages() {
    const s = $('scr-stages');
    s.innerHTML = '';
    if (!owState) return;
    const cut = !!owState.cut;
    s.classList.toggle('cut', cut);
    const tabs = h('div', { class: 'ow-tabs' });
    for (let w = 1; w <= 5; w++) {
      const info = Story.worlds[w];
      const open = worldUnlocked(w);
      const needLv = !worldLevelOk(w);
      tabs.appendChild(h('button', {
        class: 'tab' + (w === viewWorld ? ' sel' : '') + (open ? '' : ' locked'),
        onclick: function () {
          if (needLv) { toast('Cần Lv ' + worldReqOf(w) + ' để vào Level ' + info.grade + '. Hãy luyện thêm ở các màn trước!', 4500); return; }
          if (!open) { toast('Hãy đánh bại trùm ở thế giới trước nhé!'); return; }
          Snd.play('click');
          owSwitchWorld(w);
        }
      }, (open ? info.emoji : '🔒') + ' Level ' + info.grade, h('small', { text: needLv ? '🔒 Cần Lv ' + worldReqOf(w) : info.name })));
    }
    s.appendChild(h('div', { class: 'ow-bar' },
      h('button', { class: 'btn small ghost', title: 'Trang đầu', onclick: function () { Snd.play('click'); showTitle(); } }, '🏠'),
      tabs,
      h('button', { class: 'btn small blue', title: 'Túi', onclick: function () { Snd.play('click'); openInventory(); } }, '🎒'),
      h('button', { class: 'btn small yellow', title: 'Cài đặt', onclick: function () { Snd.play('click'); openSettings(); } }, '⚙')));
    s.appendChild(h('div', { class: 'ow-chip' }, rankBadge(save.rank, true), 'Lv ' + save.level));
    // v3: the previous boss is beaten but the next world's level gate is not met yet
    const nextW = viewWorld + 1;
    if (nextW <= 5 && save.cleared[viewWorld * 8 - 1] != null && !worldLevelOk(nextW)) {
      s.appendChild(h('div', { class: 'warn-red ow-warn', text: '🔒 Cần Lv ' + worldReqOf(nextW) + ' để vào Level ' + nextW + ' (hiện tại Lv ' + save.level + '). Hãy luyện thêm ở các màn trước!' }));
    }
    if (cut) { s.appendChild(h('div', { class: 'ow-skip', text: 'Chạm để bỏ qua ⏭' })); return; }
    if (owPanelNode >= 0 && !stageUnlocked((owState.world - 1) * 8 + owPanelNode)) { owPanelNode = owCurrentNode(owState.world); owLastStage = (owState.world - 1) * 8 + owPanelNode; }   // re-locked while the panel was open
    if (owPanelNode >= 0) s.appendChild(owPanel(owPanelNode));
  }

  /* the area card ("Vào chơi"): sits on the opposite half of the screen from the hero so it never covers the area */
  function owPanel(k) {
    const idx = (viewWorld - 1) * 8 + k;
    const m = stageMeta(idx);
    const node = Overworld.LAYOUT[viewWorld].nodes[k];
    const stars = save.cleared[idx];
    const gapN = Math.max(0, recLevelOf(idx) - save.level);
    const lines = [
      h('div', { class: 'ow-ptitle' }, viewWorld + '-' + (k + 1) + ' · ' + node.name, starsText(stars || 0, false)),
      h('div', { class: 'ow-psub', text: 'Khu ' + m.area + ': ' + m.name + (m.bossId ? ' • Trùm: ' + Story.bosses[m.bossId].name : '') + ' • Cấp đề nghị ' + recLevelOf(idx) })
    ];
    if (gapN > 0) {
      const ul = Balance.underLevel ? Balance.underLevel(idx, save.level) : { gap: gapN, dmgMult: 1 + gapN, timePenalty: 2 * gapN };
      const pen = ul.timePenalty != null ? ul.timePenalty : 2 * ul.gap;
      lines.push(h('div', { class: 'ow-pwarn', text: 'Bạn thiếu ' + ul.gap + ' cấp: quái gây ×' + ul.dmgMult + ' sát thương, mỗi câu bị bớt ' + pen + ' giây' }));
    }
    return h('div', { class: 'ow-panel ' + (node.y > 300 ? 'top' : 'bottom') },
      h('div', { class: 'ow-ptext' }, lines),
      h('button', {
        class: 'btn green' + (stars == null ? ' glow' : ''),
        onclick: function () { Snd.ensure(); Snd.play('click'); if (!stageUnlocked(idx)) { renderStages(); return; } startStage(idx); }
      }, '▶ Vào chơi'));
  }

  // ======================================================================
  // 9. Inventory, loot, potions
  // ======================================================================
  function weaponIcon(w, px) { return iconCanvas({ weapon: { type: w.type, rarity: w.rarity } }, px); }

  function openInventory(opts) {
    opts = opts || {};
    let modal = null;
    let tab = 'weapons';
    let fuseMode = !!opts.fuse && !!Balance.fuse;
    const sel = {};                                   // weapon id -> true (fusion selection)
    (opts.preselect || []).forEach(function (id) { sel[id] = true; });
    const listEl = h('div', { class: 'inv-list' });
    const sumEl = h('div', { class: 'inv-sum' });
    const fuseBar = h('div', { class: 'fuse-bar hidden' });
    const tabW = h('button', { class: 'btn small yellow', onclick: function () { tab = 'weapons'; fuseMode = false; render(); } }, '⚔ Vũ khí');
    const tabL = h('button', { class: 'btn small ghost', onclick: function () { tab = 'lore'; fuseMode = false; render(); } }, Story.ui.loreTab);
    const tabF = Balance.fuse ? h('button', { class: 'btn small ghost', onclick: function () { Snd.play('click'); tab = 'weapons'; fuseMode = !fuseMode; render(); } }, '🔮 Ghép đồ') : null;
    // the equipped weapon can never be fused
    const selIds = function () { return save.weapons.filter(function (w) { return sel[w.id] && w.id !== save.equippedId; }).map(function (w) { return w.id; }); };

    function renderFuseBar() {
      fuseBar.innerHTML = '';
      fuseBar.classList.toggle('hidden', !fuseMode);
      if (!fuseMode) return;
      const n = selIds().length;
      const total = save.weapons.filter(function (w) { return w.id !== save.equippedId; }).length;
      const ok = n >= 2;   // no upper limit: any number of eligible (not equipped) weapons
      // left: count (v4.5: the 50% quiz branch is a hidden mechanic, no warning shown); right: the one big primary action (the Close button lives far away, as a small corner X)
      fuseBar.appendChild(h('div', { class: 'fuse-info' },
        h('div', { class: 'fuse-count', text: 'Đã chọn ' + n + '/' + total + ' món' + (n < 2 ? ' (cần ít nhất 2)' : '') })));
      fuseBar.appendChild(h('button', { class: 'btn pink fuse-go' + (ok ? ' glow' : ' disabled'), onclick: function () { if (ok) askFuse(); else toast('Chọn ít nhất 2 món nhé!'); } }, '🔮 GHÉP ĐỒ'));
    }

    function askFuse() {
      const ids = selIds();
      const ws = save.weapons.filter(function (w) { return ids.indexOf(w.id) >= 0; });
      dialogBox('Ghép đồ?', [
        h('p', { text: ws.length + ' món sẽ được đưa vào lò ghép để tạo vũ khí mới.' }),
        h('p', { style: { fontSize: '19px' }, text: 'Chắc chắn không?' })
      ], [
        { label: 'Ghép! 🔮', cls: 'pink', fn: function () { doFuse(ws); } },
        { label: 'Thôi', cls: 'ghost', safe: true }
      ], 'confirm-fuse');
    }

    function doFuse(ws) {
      const res = Balance.fuse(ws, Math.random, { stage: reachedStage() });
      if (!res || res.invalid) { toast('Chọn ít nhất 2 món nhé!'); return; }
      const ids = ws.map(function (w) { return w.id; });
      save.weapons = save.weapons.filter(function (w) { return ids.indexOf(w.id) < 0; });
      let result = res.weapon || null;
      if (result) { if (save.weapons.length < MAX_WEAPONS) save.weapons.push(result); else result = null; }
      Object.keys(sel).forEach(function (k) { delete sel[k]; });
      persist();
      dbg('fuse', ws.length, '->', result ? 'rarity ' + result.rarity + ' s ' + result.s : (res.quiz ? 'quiz' : 'fail'), JSON.stringify(res.perItem));
      // 50%: the weapon right away; 50%: one question at the reached stage's level decides it (fusionReveal grants quiz.weapon on a correct answer)
      const quiz = (!result && res.quiz) ? { weapon: Balance.fuseReward(ws, Math.random, { stage: reachedStage() }), grant: function (w) { if (save.weapons.length >= MAX_WEAPONS) return false; save.weapons.push(w); persist(); return true; } } : null;
      fusionReveal(ws, result, function () { updateHud(true); render(); }, !!res.failed, quiz);
    }

    function render() {
      const P = pStats();
      tabW.classList.toggle('yellow', tab === 'weapons' && !fuseMode);
      tabW.classList.toggle('ghost', tab !== 'weapons' || fuseMode);
      tabL.classList.toggle('yellow', tab === 'lore');
      tabL.classList.toggle('ghost', tab !== 'lore');
      if (tabF) { tabF.classList.toggle('pink', fuseMode); tabF.classList.toggle('ghost', !fuseMode); }
      sumEl.textContent = 'Lv ' + save.level + ' • Máu ' + P.maxHp + ' • Sức mạnh ' + P.atk + ' + ' + weaponAtk() +
        ' • 🃏 ' + save.hints + ' • Túi ' + save.weapons.length + '/' + MAX_WEAPONS;
      renderFuseBar();
      listEl.innerHTML = '';
      listEl.classList.toggle('fusing', fuseMode);
      if (tab === 'weapons') {
        const sorted = save.weapons.slice().sort(function (a, b) { return b.rarity - a.rarity || b.atk - a.atk; });
        if (!sorted.length) listEl.appendChild(h('p', { text: 'Chưa có vũ khí. Đánh quái để nhặt nhé!' }));
        sorted.forEach(function (w) {
          const r = rar(w.rarity);
          const isEq = w.id === save.equippedId;
          const picked = !!sel[w.id] && !isEq;
          const row = h('div', { class: 'inv-row' + (isEq ? ' eq' : '') + (fuseMode && !isEq ? ' pickable' : '') + (picked ? ' picked' : ''), style: { '--rc': r.color } });
          if (fuseMode) row.appendChild(h('span', { class: 'inv-check', text: isEq ? '🔒' : (picked ? '☑' : '☐') }));
          row.appendChild(weaponIcon(w, 52));
          row.appendChild(h('div', { class: 'iname' }, w.name, h('small', { text: r.name })));
          row.appendChild(h('div', { class: 'iatk', text: '+' + w.atk }));
          if (isEq) {
            row.appendChild(h('span', { class: 'btn small green disabled', style: { minWidth: '120px', textAlign: 'center' } }, '✔ Đang dùng'));
          } else if (fuseMode) {
            row.addEventListener('click', function () {
              Snd.play('click');
              if (sel[w.id]) delete sel[w.id];
              else sel[w.id] = true;
              render();
            });
          } else {
            row.appendChild(h('button', {
              class: 'btn small green',
              onclick: function () { equipWeapon(w.id); Snd.play('click'); updateHud(true); render(); }
            }, 'Trang bị'));
            row.appendChild(h('button', {
              class: 'btn small red',
              onclick: function () {   // destructive and next to "Trang bị": ask first (the safe button is the default)
                Snd.play('click');
                dialogBox('Bỏ ' + w.name + '?', [h('p', { text: 'Món này sẽ biến mất luôn đó.' })], [
                  { label: 'Thôi', cls: 'ghost', safe: true },
                  { label: 'Bỏ đi', cls: 'red', fn: function () { discardWeapon(w.id); render(); } }
                ], 'confirm-discard');
              }
            }, 'Bỏ'));
          }
          listEl.appendChild(row);
        });
      } else {
        const shards = h('div', { class: 'lore-item' }, h('b', { text: Story.ui.coreName + ': ' + save.shards.length + '/5  ' }),
          [1, 2, 3, 4, 5].map(function (i) { return h('span', { style: { opacity: save.shards.indexOf(i) >= 0 ? '1' : '0.25' } }, Story.ui.coreIcon); }));
        listEl.appendChild(shards);
        const pages = [];
        Object.keys(Story.bossTalk).forEach(function (id) {
          const t = Story.bossTalk[id];
          if (t.lore && save.lore.indexOf(id) >= 0) pages.push(h('div', { class: 'lore-item' }, h('b', { text: t.lore.title }), h('div', { text: t.lore.text })));
        });
        if (!pages.length) listEl.appendChild(h('p', { text: Story.ui.loreEmpty }));
        pages.forEach(function (p) { listEl.appendChild(p); });
      }
    }
    const close = function () { Snd.play('click'); closeModal(modal); updateHud(true); };
    const box = h('div', { class: 'modal-box inv-box' },
      h('h2', { text: '🎒 Túi đồ' }), sumEl, h('div', { class: 'inv-tabs' }, tabW, tabF, tabL), listEl, fuseBar,
      h('button', { class: 'btn small ghost inv-x', title: 'Đóng', onclick: close }, '✕'));   // small corner close, far from the Fuse button
    modal = openModal(box, { name: 'inventory', onKey: function (e) { if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'i') close(); } });
    render();
  }

  /* animated fusion reveal ("lò ghép"): the hero tosses the chosen items one by one into the furnace (arc + puff + sound each), the furnace
     rumbles and glows, then the new card pops out of its mouth (or the furnace turns red and unstable -> Thầy Cú's quiz, or everything goes up in smoke) */
  function fusionReveal(inputs, weapon, done, failed, quiz) {
    const r = weapon ? rar(weapon.rarity) : null;
    const rc = r ? r.color : '#868e96';
    const stageEl = h('div', { class: 'fuse-stage' });
    const shown = inputs.slice(0, 6);   // many cards would pile up: show up to 6 and "+N"
    const tokens = shown.map(function (w) {
      return h('div', { class: 'fuse-card', style: { '--rc': rar(w.rarity).color } }, weaponIcon(w, 64));
    });
    if (inputs.length > shown.length) tokens.push(h('div', { class: 'fz-more', text: '+' + (inputs.length - shown.length) }));
    const nTok = tokens.length;
    // crayon furnace body (SVG: dome of bricks, chimney, arched mouth, stone base); the mouth glow / flames are DOM overlays
    const furnSvg = '<svg viewBox="0 0 150 150" width="150" height="150" xmlns="http://www.w3.org/2000/svg">' +
      '<g stroke="#2b1a4a" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">' +
      '<rect x="93" y="8" width="30" height="46" rx="3" fill="#b5654a"/><rect x="88" y="3" width="40" height="13" rx="4" fill="#8c4a2f"/>' +
      '<path d="M9 142 Q3 84 22 64 Q75 26 128 64 Q147 84 141 142 Z" fill="#d9825b" stroke-width="5"/></g>' +
      '<g fill="none" stroke="#9c5238" stroke-width="3" stroke-linecap="round">' +
      '<path d="M13 118 Q23 114 32 116"/><path d="M118 116 Q128 114 138 118"/><path d="M11 98 Q21 94 31 96"/><path d="M119 96 Q129 94 139 98"/>' +
      '<path d="M20 78 Q28 72 36 69"/><path d="M114 69 Q122 72 130 78"/><path d="M48 58 Q75 47 102 58"/><path d="M75 49 L75 59"/><path d="M58 56 L60 47"/><path d="M92 56 L90 47"/>' +
      '<path d="M96 14 L120 14"/><path d="M96 30 L120 30"/><path d="M108 14 L108 30"/><path d="M102 30 L102 46"/><path d="M114 30 L114 46"/></g>' +
      '<g fill="none" stroke="#f3b48f" stroke-width="3" stroke-linecap="round"><path d="M33 140 L33 108 Q33 68 75 68 Q117 68 117 108 L117 140"/><path d="M26 78 Q32 68 44 62"/></g>' +
      '<path d="M41 140 L41 110 Q41 77 75 77 Q109 77 109 110 L109 140 Z" fill="#2b1a4a" stroke="#2b1a4a" stroke-width="5" stroke-linejoin="round"/>' +
      '<rect x="2" y="136" width="146" height="14" rx="5" fill="#9aa0a6" stroke="#2b1a4a" stroke-width="4"/></svg>';
    const glowEl = h('div', { class: 'fz-glow' });
    const furn = h('div', { class: 'fz-furn' },
      h('div', { class: 'fz-svg', html: furnSvg }),
      h('div', { class: 'fz-mouth' }, glowEl, h('div', { class: 'fz-red' }), h('div', { class: 'fz-fl a' }), h('div', { class: 'fz-fl b' }), h('div', { class: 'fz-fl c' }), h('div', { class: 'fz-flash' })),
      h('div', { class: 'fz-warn', text: '!' }));
    const heroIn = h('div', { class: 'fz-hero-in' }, iconCanvas(speaker('hero').what, 136));   // the player's hero (same portrait as in the dialogues)
    stageEl.appendChild(h('div', { class: 'fz-halo o' }));
    stageEl.appendChild(h('div', { class: 'fz-halo r' }));
    stageEl.appendChild(h('div', { class: 'fz-halo c' }));
    stageEl.appendChild(h('div', { class: 'fz-ground' }));
    stageEl.appendChild(h('div', { class: 'fz-hero' }, heroIn));
    stageEl.appendChild(furn);
    for (let k = 0; k < 3; k++) stageEl.appendChild(h('div', { class: 'fz-sm c', style: { '--i': String(k) } }));
    for (let k = 0; k < 3; k++) stageEl.appendChild(h('div', { class: 'fz-sm m', style: { '--i': String(k) } }));
    const wraps = tokens.map(function (t, i) {
      const wEl = h('div', { class: 'fz-it', style: { '--dx': (307 + (i % 2 ? -8 : 8)) + 'px', '--pk': -(44 + (i % 3) * 8) + 'px' } }, h('div', { class: 'fz-it-y' }, t));
      stageEl.appendChild(wEl);
      return wEl;
    });
    function restart(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
    // landing: ring + sparks at the furnace mouth and the furnace gives a little kick
    function landFx() {
      const fx = [h('div', { class: 'fz-puff go' })];
      const cols = ['#ffd43b', '#ff922b', '#fff3bf', '#ffa8a8', '#ffd43b'];
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI * (0.12 + 0.76 * k / 4);
        fx.push(h('div', { class: 'fz-sp go', style: { background: cols[k], '--sx': Math.round(Math.cos(a) * (32 + Math.random() * 18)) + 'px', '--sy': Math.round(Math.sin(a) * (36 + Math.random() * 22)) + 'px' } }));
      }
      fx.forEach(function (e) { stageEl.appendChild(e); });
      setTimeout(function () { fx.forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); }); }, 560);
      restart(furn, 'kick');
    }
    const title = h('h2', { text: '🔮 Đang ghép…' });
    const resultEl = h('div', { class: 'fuse-result' });
    let m = null;
    // "Tuyệt!" only when a weapon actually came out; otherwise a neutral label
    // armAt: after a quiz answer the button ignores presses for a moment (a double Enter / held Enter / double tap must not skip the result)
    let quizSubmit = null, quizKeyFn = null, armAt = 0, closed = false;
    const okBtn = h('button', { class: 'btn green hidden', onclick: function () { if (closed || Date.now() < armAt) return; closed = true; Snd.play('click'); closeModal(m); done(); } }, 'Tuyệt!');
    // false once the modal is gone (the button, or closeAllModals from elsewhere): the timeline and the quiz timer stop touching it
    const alive = function () { return !closed && modalStack.indexOf(m) >= 0; };
    const box = h('div', { class: 'modal-box fuse-box ph-shake', style: { '--rc': rc } }, title, stageEl, resultEl, h('div', { class: 'modal-btns' }, okBtn));
    m = openModal(box, { name: 'fusion', onKey: function (e) {
      // Escape / Android BACK: closes the result screen (= the button, done() runs); during the quiz it does nothing (the items wait for an answer)
      if (e.key === 'Escape') { if (!quizSubmit && !okBtn.classList.contains('hidden')) okBtn.click(); return; }
      if (quizSubmit && quizKeyFn) {   // quiz: a physical keyboard types into the numpad answer; Enter never also "clicks" a focused button (Gợi Ý)
        if (e.key >= '0' && e.key <= '9' && e.key.length === 1) quizKeyFn(e.key);
        else if (e.key === ',' || e.key === '.') quizKeyFn(',');
        else if (e.key === 'Backspace') { e.preventDefault(); quizKeyFn('⌫'); }
        else if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) quizSubmit(); }
        else if (e.key === ' ') e.preventDefault();
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();   // the key's default action would click a focused okBtn a second time
      if (e.repeat) return;
      if (!okBtn.classList.contains('hidden')) okBtn.click();
    } });
    function showWeapon(w, say) {
      const wr = rar(w.rarity);
      box.style.setProperty('--rc', wr.color);
      box.classList.remove('fz-bad');
      box.classList.add('fz-ok');
      Snd.play('levelup');
      title.textContent = '✨ Ghép thành công!';
      resultEl.appendChild(h('div', { class: 'loot-card', style: { '--rc': wr.color } },
        iconCanvas({ weapon: { type: w.type, rarity: w.rarity } }, 96, '', true),
        h('div', null, h('div', { class: 'loot-rar', text: wr.name }), h('div', { class: 'loot-name', text: w.name }), h('div', { class: 'loot-atk', text: 'Sức mạnh +' + w.atk }))));
      if (say) resultEl.appendChild(h('div', { text: '🦉 ' + say, style: { fontSize: '18px', marginTop: '8px', textAlign: 'center' } }));
      okBtn.textContent = 'Tuyệt!';
      okBtn.classList.remove('hidden');
    }
    function showLost(msg) {
      box.classList.remove('fz-bad');
      box.classList.add('fz-lost');
      Snd.play('fail');
      title.textContent = 'Ghép không thành 💨';
      resultEl.appendChild(h('div', { class: 'fuse-fail', text: msg }));
      okBtn.textContent = 'Đóng';
      okBtn.classList.remove('hidden');
    }
    // 50% branch: one question at the level of the highest stage reached; correct -> the weapon, wrong -> the items are lost
    function showQuiz() {
      const df = Balance.difficultyFor(reachedStage(), 'mob');
      const prob = MathGen.generate(df.grade, df.d, { rng: Math.random, seen: seenQ[df.grade] });
      noteSeen(df.grade, prob.text);
      Snd.play('cast');
      title.textContent = '🦉 Thầy Cú: "Dừng lại đã!"';
      // answer box + the battle-style numpad (no text input: the phone's soft keyboard never opens and never covers the question)
      let ans = '';
      const inp = h('div', { class: 'fuse-ans', text: '?' });
      const showAns = function () { inp.textContent = ans === '' ? '?' : ans; inp.classList.toggle('empty', ans === ''); };
      const quizKey = function (k) {
        if (!quizSubmit) return;
        if (k === 'OK') { quizSubmit(); return; }
        if (k === '⌫') ans = ans.slice(0, -1);
        else if (k === ',') { if (ans !== '' && ans.indexOf(',') < 0 && ans.length < 8) ans += ','; }
        else if (ans.length < 8) ans += k;
        Snd.play('click');
        showAns();
      };
      quizKeyFn = quizKey;
      const pad = h('div', { class: 'numpad fuse-pad' });
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', ',', '⌫', 'OK'].forEach(function (k) {
        const kb = h('button', { class: 'key' + (k === 'OK' ? ' ok' : (k === ',' || k === '⌫' ? ' fn' : '')), text: k === 'OK' ? 'OK ✔' : k });
        kb.addEventListener('pointerdown', function (e) { e.preventDefault(); quizKey(k); });
        kb.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') e.preventDefault(); });   // the modal's onKey handles the keyboard
        pad.appendChild(kb);
      });
      showAns();
      box.classList.add('fz-quiz');   // the furnace shrinks so the question + numpad fit the 600 px screen
      // Thẻ Gợi Ý works here too: one card per question, steps without the answer (same rules as in battle)
      const hintBtn = h('button', { class: 'btn small ghost' }, '🃏 Gợi Ý ' + save.hints);
      hintBtn.onclick = function () {
        const ui = Story.ui.hintDlg;
        if (hintBtn.classList.contains('disabled') || !quizSubmit) return;
        if (save.hints <= 0) { toast('Hết Thẻ Gợi Ý rồi!'); return; }
        const lines = hintLinesOf(stepsOf(prob));
        if (!lines.length) { toast(ui.cardNone, 2500); return; }   // nothing to show: the card is NOT spent
        save.hints--;
        persist();
        hintBtn.classList.add('disabled');
        hintBtn.textContent = '🃏 Gợi Ý ' + save.hints;
        Snd.play('page');
        tPaused = true;   // the timer stops while the card is read (as in battle)
        hintDialog({ who: 'mentor', question: questionText(prob), intro: ui.cardMentor, lines: lines, last: false, answer: null, btn: ui.got, onDone: function () { tPaused = false; tLast = Date.now(); } });
      };
      // answer time limit: same rule as battle (Balance.answerTime); running out = a wrong answer
      const limit = (Balance.answerTime ? Balance.answerTime(prob, df.grade, 0) : 40) || 40;
      let tLeft = limit, tPaused = false, tLast = Date.now(), tTimer = 0;
      const tFill = h('div', { style: { height: '100%', width: '100%', background: '#ffa94d', borderRadius: '8px', transformOrigin: 'left center' } });
      const tText = h('div', { text: '⏳ ' + Math.ceil(tLeft) + 's', style: { fontSize: '16px', fontWeight: 'bold', marginTop: '2px' } });
      const tBar = h('div', { style: { height: '12px', width: '320px', margin: '4px auto 0', border: '2px solid #2b1a4a', borderRadius: '8px', overflow: 'hidden', background: '#fff' } }, tFill);
      const qBox = h('div', { class: 'fuse-quiz', style: { textAlign: 'center' } },
        h('div', { text: 'Ối! Năng lượng trong lò đang lệch nhịp! Thầy giữ được nó vài giây thôi, trò tính nhanh phép này để cân bằng lại!', style: { fontSize: '16px', marginBottom: '2px' } }),
        h('div', { text: questionText(prob), style: { fontSize: '26px', fontWeight: 'bold', margin: '4px 0 6px' } }),
        h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'center', alignItems: 'center' } }, inp, hintBtn), tBar, tText, pad);
      resultEl.appendChild(qBox);
      let tSec = Math.ceil(tLeft), tRed = false;
      tTimer = setInterval(function () {
        const now = Date.now();
        if (!quizSubmit || !alive()) { clearInterval(tTimer); return; }
        if (!tPaused && !document.hidden) tLeft -= Math.max(0, Math.min(0.5, (now - tLast) / 1000));   // paused while a hint is read or the app is in the background
        tLast = now;
        const f = Math.max(0, tLeft / limit);
        tFill.style.transform = 'scaleX(' + f.toFixed(3) + ')';
        // text / colour only when they change: a text write every tick = a layout of the modal 10x a second
        if ((f < 0.25) !== tRed) { tRed = f < 0.25; tFill.style.background = tRed ? '#e03131' : '#ffa94d'; }
        const sec = Math.max(0, Math.ceil(tLeft));
        if (sec !== tSec) { tSec = sec; tText.textContent = '⏳ ' + sec + 's'; }
        if (tLeft <= 0) { clearInterval(tTimer); finish(null); }
      }, 100);
      quizSubmit = function () {
        const v = ans.trim();
        if (!v) return;
        finish(v);
      };
      // v = the typed answer, null = time ran out
      function finish(v) {
        if (!quizSubmit) return;
        quizSubmit = null;
        clearInterval(tTimer);
        armAt = Date.now() + 600;
        const ok = v !== null && MathGen.check(prob, v);
        if (qBox.parentNode) resultEl.removeChild(qBox);
        box.classList.remove('fz-quiz');
        dbg('fuse quiz', prob.text, v, ok ? 'ok' : (v === null ? 'timeout' : 'wrong'));
        if (v === null) { showLost('Hết giờ rồi! Thầy không giữ nổi nữa, đồ ghép tan thành khói rồi. Lần sau nhanh tay hơn nhé! (Đáp án đúng: ' + answerLabel(prob) + ')'); return; }
        if (!ok) { showLost('Tiếc quá… Thầy không giữ nổi nữa, đồ ghép tan thành khói rồi. Lần sau cẩn thận hơn nhé! (Đáp án đúng: ' + answerLabel(prob) + ')'); return; }
        if (!quiz.grant(quiz.weapon)) { showLost('Đúng rồi! Nhưng túi đồ đã đầy nên vũ khí mới không cất được.'); return; }
        showWeapon(quiz.weapon, 'Giỏi lắm! Năng lượng cân bằng rồi. Nhận lấy vũ khí mới đi trò!');
      }
    }
    // timeline (ms): items are tossed one by one from T0 (each flies FLY ms), the furnace rumbles after the last landing, the result comes at tResult (~2.7-3.3 s)
    const GAP = nTok > 4 ? 260 : 360, T0 = 380, FLY = 560;
    const tRumble = T0 + (nTok - 1) * GAP + FLY + 80;
    const tResult = Math.max(2700, tRumble + 700);
    wraps.forEach(function (wEl, i) {
      setTimeout(function () { if (!alive()) return; Snd.play('whoosh'); restart(heroIn, 'tw'); wEl.classList.add('go'); }, T0 + i * GAP);
      setTimeout(function () {
        if (!alive()) return;
        Snd.play('tick', { rate: nTok > 1 ? i / (nTok - 1) : 1 });
        glowEl.style.opacity = String(0.35 + 0.45 * (i + 1) / nTok);   // hotter with every item
        landFx();
      }, T0 + i * GAP + FLY);
    });
    setTimeout(function () {
      if (!alive()) return;
      glowEl.style.opacity = '';
      box.classList.remove('ph-shake');
      box.classList.add('ph-merge');
      Snd.play('fuse');
      if (!weapon && quiz) { box.classList.add('fz-bad'); setTimeout(function () { if (alive()) Snd.play('wrong'); }, 450); }   // quiz branch: the furnace turns red and unstable
    }, tRumble);
    setTimeout(function () {
      if (!alive()) return;
      box.classList.remove('ph-merge');
      box.classList.add('ph-reveal');
      if (weapon) showWeapon(weapon);
      else if (quiz) showQuiz();
      else showLost('Các món đã tan thành khói… Lần sau may mắn hơn nhé!');
    }, tResult);
  }

  /* loot popup for a weapon; done() is called when the choice is made */
  function showLoot(weapon, title, done) {
    Snd.play('chest');
    let modal = null;
    const r = rar(weapon.rarity);
    const cur = equipped();
    const curAtk = cur ? cur.atk : 0;
    const diff = weapon.atk - curAtk;
    const better = diff > 0;
    const full = save.weapons.length >= MAX_WEAPONS;
    const finish = function () { closeModal(modal); persist(); updateHud(true); if (done) done(); };
    const makeRoom = function () {
      if (!full) return true;
      const weak = weakestUnequipped();
      if (!weak) return false;
      save.weapons = save.weapons.filter(function (w) { return w.id !== weak.id; });
      toast('Túi đầy nên đã bỏ ' + weak.name);
      return true;
    };
    const equipBtn = h('button', {
      class: 'btn green' + (better ? ' glow' : ''),
      onclick: function () {
        Snd.play('click');
        if (!makeRoom()) return;
        addWeapon(weapon);
        equipWeapon(weapon.id);
        finish();
      }
    }, '⚔ Trang bị');
    const keepBtn = h('button', {
      class: 'btn blue' + (full ? ' disabled' : ''),
      onclick: function () {
        if (full) { toast('Túi đầy rồi (' + MAX_WEAPONS + '/' + MAX_WEAPONS + ')!'); return; }
        Snd.play('click');
        addWeapon(weapon);
        finish();
      }
    }, '🎒 Cất vào túi');
    const dropBtn = h('button', { class: 'btn ghost', onclick: function () { Snd.play('click'); finish(); } }, 'Bỏ đi');
    const cmp = h('div', { class: 'cmp-line' },
      cur ? ['Đang dùng: +' + curAtk + '  ', h('span', { class: diff >= 0 ? 'cmp-up' : 'cmp-down', text: diff >= 0 ? '▲ +' + diff : '▼ ' + diff })]
        : 'Chưa có vũ khí. Dùng ngay!');
    const box = h('div', { class: 'modal-box' },
      h('h2', { text: title || 'Nhặt được vũ khí!' }),
      h('div', { class: 'loot-card', style: { '--rc': r.color } },
        weaponIcon(weapon, 96),
        h('div', null, h('div', { class: 'loot-rar', text: r.name }), h('div', { class: 'loot-name', text: weapon.name }), h('div', { class: 'loot-atk', text: 'Sức mạnh +' + weapon.atk }))),
      cmp,
      better ? h('div', { class: 'cmp-up', style: { fontSize: '22px' }, text: 'Mạnh hơn đồ đang dùng! ⭐' }) : null,
      h('div', { class: 'modal-btns' }, equipBtn, keepBtn, dropBtn));
    modal = openModal(box, {
      name: 'loot',
      onKey: function (e) { if (e.key === 'Enter') { e.preventDefault(); (better ? equipBtn : (full ? dropBtn : keepBtn)).click(); } }
    });
  }

  /* the HUD chip on the map: a Thẻ Gợi Ý only works inside a fight (it explains the question), so tapping it just tells the kid so */
  function hintChipMap() {
    if (G.state !== 'map' || modalStack.length) return;
    toast('Thẻ Gợi Ý dùng khi gặp câu khó trong trận đấu 🃏', 2400);
  }

  function openPause() {
    if (G.state !== 'map' || modalStack.length) return;
    let modal = null;
    const close = function () { closeModal(modal); };
    const box = h('div', { class: 'modal-box' },
      h('h2', { text: '⏸ Tạm dừng' }),
      h('div', { class: 'modal-btns', style: { flexDirection: 'column', alignItems: 'center' } },
        h('button', { class: 'btn green', onclick: close }, '▶ Chơi tiếp'),
        h('button', { class: 'btn blue', onclick: function () { openInventory(); } }, '🎒 Túi đồ'),
        h('button', { class: 'btn yellow', onclick: function () { openSettings(); } }, '⚙ Cài đặt'),
        h('button', { class: 'btn ghost', onclick: function () { close(); showStages(); } }, '🗺 Chọn màn khác')));
    modal = openModal(box, { name: 'pause', onKey: function (e) { if (e.key === 'Escape') close(); } });
  }

  // ======================================================================
  // 10. Map: stage generation
  // ======================================================================
  const DECOR_KINDS = {
    meadow: ['tree', 'flower', 'candy', 'rock'],
    forest: ['mushroom', 'pine', 'stump', 'fern'],
    beach: ['palm', 'shell', 'coral', 'rock'],
    volcano: ['lavarock', 'crystal', 'deadtree', 'vent'],
    fortress: ['gear', 'pipe', 'crate', 'lamp']
  };
  const DUNGEON_EXTRA = ['pillar', 'torch', 'bones'];
  const DECOR_R = {
    tree: 30, flower: 12, candy: 20, rock: 24, mushroom: 24, pine: 28, stump: 20, fern: 16,
    palm: 28, shell: 14, coral: 22, lavarock: 26, crystal: 22, deadtree: 26, vent: 24,
    gear: 26, pipe: 22, crate: 24, lamp: 16, pillar: 26, torch: 14, bones: 16
  };

  // main / mini boss entity of a stage (the Thầy Cú fight of stage 39 is a second boss entity, see winBattle)
  function makeBoss(kind, bossId) {
    return { id: 'boss', kind: kind, bossId: bossId, x: BOSS_POS.x, y: BOSS_POS.y, alive: true, hp: null };
  }

  function buildStage(s) {
    const m = stageMeta(s);
    const drng = Balance.rng(7001 + s * 977);                  // fixed decor per stage
    const mrng = Balance.rng((Math.random() * 1e9) | 0);       // fresh mobs / chest each run
    const kinds = DECOR_KINDS[m.theme].concat(m.dungeon ? DUNGEON_EXTRA : []);
    const decor = [];
    const target = 13 + Math.floor(drng() * 6);
    for (let tries = 0; tries < 400 && decor.length < target; tries++) {
      const kind = pick(kinds, drng);
      const r = DECOR_R[kind];
      const x = rnd(40 + r, W - 40 - r, drng);
      const y = rnd(MAP_TOP + 20 + r, H - 30 - r, drng);
      if (dist(x, y, START.x, START.y) < 130) continue;
      if (dist(x, y, BOSS_POS.x, BOSS_POS.y) < 130) continue;
      if (dist(x, y, PORTAL_POS.x, PORTAL_POS.y) < 110) continue;
      if (decor.some(function (d) { return dist(x, y, d.x, d.y) < d.r + r + 52; })) continue;
      decor.push({ kind: kind, x: Math.round(x), y: Math.round(y), r: r });
    }

    function freeSpot(minStart, avoid) {
      for (let i = 0; i < 300; i++) {
        const x = rnd(60, W - 60, mrng);
        const y = rnd(MAP_TOP + 40, H - 40, mrng);
        if (dist(x, y, START.x, START.y) < minStart) continue;
        if (dist(x, y, BOSS_POS.x, BOSS_POS.y) < 130) continue;
        if (dist(x, y, PORTAL_POS.x, PORTAL_POS.y) < 100) continue;
        if (decor.some(function (d) { return dist(x, y, d.x, d.y) < d.r + 34; })) continue;
        if (avoid.some(function (a) { return dist(x, y, a.x, a.y) < 90; })) continue;
        return { x: x, y: y };
      }
      return { x: 480, y: 360 };
    }

    const placed = [];
    const chestPos = freeSpot(160, placed);
    placed.push(chestPos);
    const mobs = [];
    const n = Balance.mobCount(s, mrng);
    for (let i = 0; i < n; i++) {
      const p = freeSpot(260, placed);
      placed.push(p);
      mobs.push({
        id: 'm' + i, kind: 'mob', x: p.x, y: p.y, dir: i % 2 ? -1 : 1, moving: false,
        look: makeMobLook(m.world, m.k, mrng), alive: true, hp: null,
        tx: p.x, ty: p.y, pause: rnd(0.2, 1.5), speed: rnd(40, 70), inv: 0, px: p.x, py: p.y, stuck: 0
      });
    }
    const boss = m.bossId ? makeBoss(m.kind, m.bossId) : null;

    return {
      s: s, meta: m, decor: decor, mobs: mobs, boss: boss,
      chest: { x: Math.round(chestPos.x), y: Math.round(chestPos.y), open: false },
      portal: { x: PORTAL_POS.x, y: PORTAL_POS.y, active: false },
      player: { x: START.x, y: START.y, dir: 1, moving: false },
      target: null, chestMsgAt: -9, grace: 1, correct: 0, total: 0, timeSum: 0, done: false, msgAt: -9, stuckT: 0,
      seed: 5000 + s, cuPhase: 0
    };
  }

  function startStage(s, opts) {
    opts = opts || {};
    const m = stageMeta(s);
    if (save.unlockAll) {
      const firstS = (m.world - 1) * 8;
      const cu = Math.max(recLevelOf(firstS), worldReqOf(m.world));   // v3: at least the world's level gate
      let note = '';
      if (save.level < cu) {
        save.level = cu;
        save.xp = 0;
        note = 'Lên Lv ' + cu + ' để theo kịp! 🌟';
      }
      // catch-up weapon: one common weapon of the target world if every weapon owned is weaker
      const common = Balance.makeWeapon(firstS, 0, Math.random);
      const best = save.weapons.reduce(function (mx, w) { return Math.max(mx, w.atk); }, 0);
      if (best < common.atk) {
        if (save.weapons.length >= MAX_WEAPONS) {
          const weakest = weakestUnequipped();
          if (weakest) discardWeapon(weakest.id);
        }
        if (addWeapon(common)) {
          equipWeapon(common.id);
          note += (note ? ' ' : '') + 'Nhận ' + common.name + ' (+' + common.atk + ' ATK) ⚔';
        }
      }
      if (note) {
        persist();
        toast(note, 3500);
      }
    }
    const go = function () { beginStage(s); };
    const seenKey = 'w' + m.world;
    if (!opts.skipStory && m.k === 0 && !save.seen[seenKey]) {
      save.seen[seenKey] = true;
      persist();
      playStory(Story.worldIntro[m.world], go);
    } else {
      go();
    }
  }

  /* What the render worker needs to draw a stage. 'prestage' (overworld panel, stage-clear dialog) lets it build the art as idle work before the
     stage starts; 'stage' with warm = also the sprites of the first fights (hero, this run's mobs, boss, equipped weapon). */
  function stageMsgOf(st, real) {
    const w = equipped();
    return {
      type: real ? 'stage' : 'prestage',
      stage: {
        s: st.s, theme: st.meta.theme, dungeon: st.meta.dungeon, seed: st.seed,
        decor: st.decor, chest: { x: st.chest.x, y: st.chest.y }, portal: { x: st.portal.x, y: st.portal.y }
      },
      warm: { hero: save.hero || 'H01', mobs: st.mobs.map(function (m) { return m.look; }), boss: st.boss ? st.boss.bossId : null, weapon: w ? { type: w.type, rarity: w.rarity } : null }
    };
  }
  /* The kid is probably going to enter stage s (overworld panel open, victory dialog): generate it now and let the worker prepare its art. */
  function prepareStage(s) {
    if (!ASYNC_BUILD || !save.hero || s < 0 || s > 39 || !stageUnlocked(s) || (G.pre && G.pre.s === s)) return;
    try {
      const st = buildStage(s);
      G.pre = { s: s, st: st };
      Rn.post(stageMsgOf(st, false));
    } catch (e) { G.pre = null; }
  }

  function beginStage(s, pre) {
    owLastStage = s;                      // the hero waits on this area of the overworld when the kid comes back
    closeAllModals();
    G.timers.length = 0;
    G.battle = null;
    const st = pre || (G.pre && G.pre.s === s ? G.pre.st : null) || buildStage(s);
    G.pre = null;
    G.stage = st;
    G.hp = pStats().maxHp;
    keys.clear();
    $('battle').classList.add('hidden');
    showScreen(null);
    showHud(true);
    $('hud-stage').textContent = st.meta.world + '-' + ((st.meta.area - 1) * 4 + st.meta.stage) + '  ' + st.meta.name;
    Rn.post(stageMsgOf(st, true));
    if (G.pre) G.pre = null;
    setState('map');
    warmBattleText(1200);   // v5.1: (cheap when already warm) in case the browser dropped its font caches
    dbg('stage', s, st.meta.theme, 'mobs', st.mobs.length, 'boss', st.boss ? st.boss.bossId : '-', 'decor', st.decor.length);
    saveSession();
  }

  // ======================================================================
  // 11. Map: update loop
  // ======================================================================
  function collide(o, rad, isPlayer) {
    const st = G.stage;
    o.x = clamp(o.x, rad + 8, W - rad - 8);
    o.y = clamp(o.y, MAP_TOP + rad, H - rad - 8);
    const push = function (cx, cy, cr) {
      const dx = o.x - cx;
      const dy = o.y - cy;
      const d = Math.hypot(dx, dy);
      const min = cr + rad;
      if (d < min) {
        if (d < 0.001) { o.x += min; return; }
        o.x = cx + dx / d * min;
        o.y = cy + dy / d * min;
      }
    };
    st.decor.forEach(function (d) { push(d.x, d.y, d.r); });
    if (st.boss && st.boss.alive && (!isPlayer || sealed())) push(st.boss.x, st.boss.y, 52);
    o.x = clamp(o.x, rad + 8, W - rad - 8);
    o.y = clamp(o.y, MAP_TOP + rad, H - rad - 8);
  }

  function sealed() {
    return G.stage.mobs.some(function (m) { return m.alive; });
  }

  function allDefeated() {
    const st = G.stage;
    return !sealed() && (!st.boss || !st.boss.alive);
  }

  /* v2 rules: recommended level and under-level penalty (Balance may lack them in old stubs) */
  function recLevelOf(s) {
    return Balance.recLevel ? Balance.recLevel(s) : Balance.expectedLevel(s);
  }
  function underInfo(s) {
    if (Balance.underLevel) return Balance.underLevel(s, save.level);
    return { gap: 0, dmgMult: 1, timeLimit: BATTLE_SECONDS };
  }

  function newMobTarget(mob) {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * 6.283;
      const d = rnd(60, 220);
      const x = clamp(mob.x + Math.cos(a) * d, 50, W - 50);
      const y = clamp(mob.y + Math.sin(a) * d, MAP_TOP + 40, H - 40);
      if (G.stage.decor.some(function (c) { return dist(x, y, c.x, c.y) < c.r + 30; })) continue;
      mob.tx = x;
      mob.ty = y;
      break;
    }
    mob.speed = rnd(40, 70);
    mob.stuck = 0;
  }

  function updateMob(mob, dt) {
    if (mob.inv > 0) mob.inv -= dt;
    if (mob.pause > 0) { mob.pause -= dt; mob.moving = false; return; }
    const dx = mob.tx - mob.x;
    const dy = mob.ty - mob.y;
    const d = Math.hypot(dx, dy);
    if (d < 5) {
      mob.pause = rnd(0.5, 2);
      mob.moving = false;
      newMobTarget(mob);
      return;
    }
    const step = Math.min(d, mob.speed * dt);
    mob.x += dx / d * step;
    mob.y += dy / d * step;
    mob.dir = dx >= 0 ? 1 : -1;
    mob.moving = true;
    collide(mob, 22, false);
    if (dist(mob.x, mob.y, mob.px, mob.py) < step * 0.3) mob.stuck += dt;
    else mob.stuck = 0;
    mob.px = mob.x;
    mob.py = mob.y;
    if (mob.stuck > 0.4) { mob.pause = 0.3; newMobTarget(mob); }
  }

  function updateMap(dt) {
    const st = G.stage;
    const p = st.player;
    if (!st || st.done) return;
    if (st.grace > 0) st.grace -= dt;

    // --- player movement ---
    let ix = 0;
    let iy = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
    if (ix || iy) {
      st.target = null;
      const l = Math.hypot(ix, iy);
      ix /= l;
      iy /= l;
    } else if (st.target) {
      const dx = st.target.x - p.x;
      const dy = st.target.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 6) st.target = null;
      else { ix = dx / d; iy = dy / d; }
    }
    const ox = p.x;
    const oy = p.y;
    if (ix || iy) {
      p.x += ix * PLAYER_SPEED * dt;
      p.y += iy * PLAYER_SPEED * dt;
      if (ix) p.dir = ix > 0 ? 1 : -1;
      collide(p, PLAYER_R, true);
      p.moving = true;
      if (st.target && dist(p.x, p.y, ox, oy) < PLAYER_SPEED * dt * 0.25) {
        st.stuckT += dt;
        if (st.stuckT > 0.35) { st.target = null; st.stuckT = 0; }
      } else {
        st.stuckT = 0;
      }
    } else {
      p.moving = false;
    }

    // --- mobs ---
    st.mobs.forEach(function (m) { if (m.alive) updateMob(m, dt); });

    // --- contacts ---
    if (st.grace <= 0) {
      for (let i = 0; i < st.mobs.length; i++) {
        const m = st.mobs[i];
        if (m.alive && m.inv <= 0 && dist(p.x, p.y, m.x, m.y) < 46) {
          startBattle(m);
          return;
        }
      }
    }
    const b = st.boss;
    if (b && b.alive && dist(p.x, p.y, b.x, b.y) < 80) {
      if (sealed()) {
        if (G.clock - st.msgAt > 2.2) {
          st.msgAt = G.clock;
          toast('Hãy đánh bại hết quái trước!');
          Snd.play('wrong');
        }
      } else if (st.grace <= 0 && (b.inv || 0) <= 0) {
        talkThenBattle(b);
        return;
      }
    }
    if (b && b.inv > 0) b.inv -= dt;
    if (!st.chest.open && dist(p.x, p.y, st.chest.x, st.chest.y) < 38) {
      if (allDefeated()) openChest();
      else if (G.clock - st.chestMsgAt > 2.2) {
        st.chestMsgAt = G.clock;
        toast("Đánh bại hết quái để mở rương nhé!");
      }
    }

    // --- portal ---
    const cleared = allDefeated();
    if (cleared && !st.portal.active) {
      st.portal.active = true;
      Snd.play('portal');
      toast('Cổng đã mở! Đi vào cổng nhé 🌀', 2800);
      saveSession();
    }
    if (st.portal.active && dist(p.x, p.y, st.portal.x, st.portal.y) < 40) completeStage();
  }

  function talkThenBattle(boss) {
    const st = G.stage;
    const talk = Story.bossTalk[boss.bossId];
    keys.clear();
    st.target = null;
    st.player.moving = false;
    boss.inv = 1;   // avoid re-triggering while the dialog opens
    playStory(talk ? talk.before : [], function () { startBattle(boss); });
  }

  function openChest() {
    const st = G.stage;
    st.chest.open = true;
    Snd.play('chest');
    const loot = Balance.rollChest(st.s, Math.random);
    if (loot.weapon) {
      st.chest.pending = true;                   // not snapshotted as open until the loot choice is made (a crash re-rolls the chest)
      showLoot(loot.weapon, '📦 Rương báu!', function () { st.chest.pending = false; saveSession(); });
    } else if (loot.hint) {
      // v5: the old potion chest = a Thẻ Gợi Ý + CHEST_HEAL of max HP back (the heal also counts when the card bag is full)
      const maxHp = pStats().maxHp;
      const heal = Math.max(0, Math.min(maxHp - G.hp, Math.round(maxHp * CHEST_HEAL)));
      G.hp += heal;
      const pct = Math.round(CHEST_HEAL * 100);
      if (save.hints < MAX_HINTS) {
        save.hints++;
        toast('Nhận được 1 Thẻ Gợi Ý! 🃏' + (heal > 0 ? ' Hồi ' + pct + '% máu 💚' : ''), 2600);
      } else {
        toast('Đã có đủ ' + MAX_HINTS + ' Thẻ Gợi Ý!' + (heal > 0 ? ' Hồi ' + pct + '% máu 💚' : ''), 2600);
      }
      if (heal > 0) Snd.play('heal');
      persist();
      updateHud();
    } else {
      toast('Rương trống, hi hi!');
      saveSession();
    }
  }

  function completeStage() {
    const st = G.stage;
    if (st.done) return;
    st.done = true;
    clearSession();
    st.player.moving = false;
    const avg = st.total ? st.timeSum / st.total : 0;
    const stars = st.total ? Balance.stars(st.correct, st.total, avg) : 3;
    const prev = save.cleared[st.s];
    if (prev == null || stars > prev) save.cleared[st.s] = stars;
    persist();
    Snd.play('win');
    owWinSounded = true;
    dbg('stage clear', st.s, 'stars', stars, 'acc', st.correct + '/' + st.total);
    const nextS = st.s + 1;
    const hasNext = nextS < 40 && stageUnlocked(nextS);
    if (hasNext) prepareStage(nextS);   // the render worker builds the next stage's art while the result dialog is read
    const buttons = [];
    // first clear: the overworld plays the arrival cutscene (road to the next area, lock breaks, hero walks there); a replay just returns to the area
    owLastStage = st.s;
    owPending = Overworld.plan(st.s, prev != null, hasNext, save.cleared[st.s]);
    // always back via the map (no "next stage" shortcut): showStages plays the walk cutscene when owPending is set
    buttons.push({ label: '🗺 Đi tiếp trên bản đồ', cls: 'green', fn: showStages });
    dialogBox('Hoàn thành màn! 🎉', [
      starsText(stars, true),
      h('div', { class: 'stat-line', text: 'Trả lời đúng ' + st.correct + '/' + st.total + ' câu' }),
      h('div', { class: 'stat-line', text: st.total ? 'Trung bình dùng ' + Math.round(avg * 100) + '% thời gian mỗi câu' :'Đi qua mà không đánh nhau!' })
    ], buttons, 'stage-clear');
  }

  // ---------- scene for the worker ----------
  function mapScene() {
    const st = G.stage;
    const p = st.player;
    return {
      mode: 'map',
      t: G.clock,
      map: {
        player: { x: p.x, y: p.y, dir: p.dir, moving: p.moving, hero: save.hero || 'H01' },
        mobs: st.mobs.filter(function (m) { return m.alive; }).map(function (m) {
          return { id: m.id, x: m.x, y: m.y, dir: m.dir, moving: m.moving, look: m.look };
        }),
        boss: st.boss && st.boss.alive ? { id: 'boss', x: st.boss.x, y: st.boss.y, bossId: st.boss.bossId, sealed: sealed(), aura: st.boss.bossId === 'CU' ? 'dark' : undefined } : null,
        chest: { x: st.chest.x, y: st.chest.y, open: st.chest.open, locked: !st.chest.open && !allDefeated() },
        portal: { x: st.portal.x, y: st.portal.y, active: st.portal.active },
        target: st.target ? { x: st.target.x, y: st.target.y } : null
      }
    };
  }

  // ======================================================================
  // 12. Battle
  // ======================================================================
  function bLater(sec, fn) {
    const b = G.battle;
    later(sec, function () { if (G.battle === b && b) fn(b); });
  }

  function addFx(kind, extra) {
    const b = G.battle;
    b.fx.push(Object.assign({ id: b.fxId++, kind: kind, t0: G.clock }, extra || {}));
  }

  function fxLater(sec, kind, extra) {
    bLater(sec, function () { addFx(kind, extra); });
  }

  function renderBars() {
    const b = G.battle;
    const maxHp = pStats().maxHp;
    const php = clamp(b.shownP, 0, maxHp);
    $('bt-php').style.width = (php / maxHp * 100) + '%';
    $('bt-php').parentNode.classList.toggle('low', php / maxHp < 0.3);
    $('bt-phtxt').textContent = Math.round(php) + '/' + maxHp;
    const ehp = clamp(b.shownE, 0, b.stats.maxHp);
    $('bt-ehp').style.width = (ehp / b.stats.maxHp * 100) + '%';
    $('bt-ehtxt').textContent = Math.round(ehp) + '/' + b.stats.maxHp;
    const pb = $('bt-hint-btn');
    pb.textContent = '🃏 Gợi Ý ' + save.hints;
    pb.classList.toggle('disabled', save.hints <= 0 || b.hintUsed || b.phase !== 'ask');
  }

  // ---- v4: combo counter + speed label (DOM). Both are restarted by re-adding their animation class ----
  function hideComboUi() {
    const c = $('bt-combo');
    c.classList.add('hidden');
    c.textContent = '';
    clearSpeed();
  }

  /* the counter's spans, built ahead (the attack builds them in a calm frame and shows them at the hit) */
  function comboParts(n) {
    const kids = [h('span', { class: 'cb-word', text: 'COMBO' }), h('span', { class: 'cb-num', text: '×' + n })];
    if (n >= 5) kids.push(h('span', { class: 'cb-fire', text: n >= 10 ? '🔥🔥🔥' : (n >= 7 ? '🔥🔥' : '🔥') }));
    return { n: n, kids: kids };
  }
  /* pre: comboParts(n) built earlier (optional). The bump is a Web Animation on the new number (no forced style / layout: this runs in the impact frame) */
  function showCombo(n, pre) {
    const c = $('bt-combo');
    if (n < 3) { c.classList.add('hidden'); return; }
    const p = pre && pre.n === n ? pre : comboParts(n);
    const cls = 'bt-combo t' + (n >= 10 ? 4 : n >= 7 ? 3 : n >= 5 ? 2 : 1), nv = String(Math.min(n, 15));
    if (c.className !== cls) c.className = cls;   // (also drops 'hidden' / 'bump')
    if (c.style.getPropertyValue('--n') !== nv) c.style.setProperty('--n', nv);
    c.textContent = '';
    p.kids.forEach(function (k) { c.appendChild(k); });
    if (p.kids[1].animate) p.kids[1].animate([{ transform: 'scale(1.45)', opacity: 0.3 }, { transform: 'scale(1)', opacity: 1 }], { duration: 400, easing: 'ease-out' });
    else { void c.offsetWidth; c.classList.add('bump'); }
  }

  /* speed label (DOM, ONE copy: the canvas no longer draws it). Bigger with intensity (0..1); "Siêu tốc!" is huge and tilted. It is a Web Animation on transform + opacity only (composited by the
     page, it stays smooth when the render worker hitches): a soft 0.2 s scale-in, a slow ease-out float up, fully readable until 1.3 s, a gentle fade to 1.7 s. `delay` (game seconds from now) is
     the hit: the label is built NOW and appears by its animation delay, so the impact frame has no DOM work. Debug: with speed != 1 or a held clock the animation follows the game clock. */
  const SPEED_LIFE = 1.7;
  let speedAnim = null, speedT0 = 0, speedSync = false;
  function clearSpeed() {
    if (speedAnim) { try { speedAnim.cancel(); } catch (e) { /* ignore */ } speedAnim = null; }
    const el = $('bt-speed');
    el.textContent = '';
    el.style.opacity = '';
  }
  /* v5.1 OK-lag fix: the label's FONT SIZE is fixed per label (the top of its speed band), the intensity only scales the drawn text (a transform). Text shaped at a font size
     the page has not used yet costs a long main-thread layout (measured at 6x CPU throttle: 40-60 ms for a word, 180-270 ms for 'Siêu tốc! ⚡' with the colour emoji); the old
     size 34 + 46 * intensity px gave ~50 different sizes, so many answers paid it again ("sometimes it lags after OK"). warmBattleText() shapes the fixed sizes ahead, in idle time. */
  const SPEED_FS = { 'Siêu tốc!': 94, 'Nhanh!': 71, 'Tốt!': 62 }, SPEED_FS0 = 49;   // = speedFs at the band tops of Balance.speedMult (intensity 1 / 0.8 / 0.6 / 0.33)
  function speedFs(label, intensity) { return Math.round(34 + intensity * 46 + (label === 'Siêu tốc!' ? 14 : 0)); }
  function speedPop(label, intensity, cb, delay) {
    const el = $('bt-speed');
    const super_ = label === 'Siêu tốc!';
    const size = speedFs(label, intensity), base = SPEED_FS[label] || SPEED_FS0;
    const k = size < base ? size / base : 1;   // the old visual size = base font scaled by k (from its bottom centre; the negative margin keeps the old top, so the sub line stays where it was)
    clearSpeed();
    el.className = 'bt-speed' + (super_ ? ' super' : '');
    el.style.setProperty('--fs', (k < 1 ? base : size) + 'px');
    const mainSt = k < 1 ? { transform: 'scale(' + k.toFixed(4) + ')', transformOrigin: '50% 100%', marginTop: (-(base - size) * 1.05).toFixed(1) + 'px' } : null;
    el.appendChild(h('span', { class: 'sp-main', style: mainSt, text: label + (super_ ? ' ⚡' : '') }));
    if (cb > 0) el.appendChild(h('span', { class: 'sp-sub', text: 'Thưởng combo +' + Math.round(cb * 100) + '%' }));
    const tilt = (super_ ? -9 : -3) + 'deg', tf = function (y, sc) { return 'translateY(' + y + 'px) scale(' + sc + ') rotate(' + tilt + ')'; };
    const b = G.battle;
    if (el.animate) {
      speedAnim = el.animate([
        { transform: tf(14, 0.78), opacity: 0, offset: 0, easing: 'cubic-bezier(0.15, 0.7, 0.3, 1)' },
        { transform: tf(0, 1), opacity: 1, offset: 0.118, easing: 'linear' },
        { transform: tf(-26, 1.04), opacity: 1, offset: 0.765, easing: 'linear' },
        { transform: tf(-36, 1.05), opacity: 0, offset: 1 }
      ], { duration: SPEED_LIFE * 1000, delay: Math.max(0, delay || 0) * 1000, fill: 'both' });
      speedT0 = G.clock; speedSync = false;
      const me = speedAnim;
      me.onfinish = function () { if (speedAnim === me) clearSpeed(); };
    } else {   // no Web Animations: plain show / hide at the hit
      el.style.opacity = '0';
      later(delay || 0, function () { if (G.battle === b && b) el.style.opacity = '1'; });
      later((delay || 0) + SPEED_LIFE, function () { if (G.battle === b && b) clearSpeed(); });
    }
  }
  /* v5.1: shape the battle's DOM label texts at their exact fonts ahead (the four speed labels at their fixed sizes, the combo-bonus lines, the combo counter's 'COMBO' / '×n' / fire
     sizes), one text per idle slice in a hidden probe, so neither the OK press nor the hit frame pays a first-time text shaping. After boot and at each stage start; skipped while a
     fight is past its intro (a cold text costs up to ~0.27 s at 6x CPU throttle: never during a cast, a question or an attack). Warm texts cost ~1 ms: re-running it is cheap. */
  let warmQ = null, warmProbe = null;
  function warmBattleText(delayMs) {
    if (warmQ) return;
    const q = [];
    Object.keys(SPEED_FS).concat(['Chậm một chút']).forEach(function (l) {
      q.push({ cls: 'bt-speed' + (l === 'Siêu tốc!' ? ' super' : ''), fs: SPEED_FS[l] || SPEED_FS0, kids: [['sp-main', l + (l === 'Siêu tốc!' ? ' ⚡' : '')]] });
    });
    q.push({ cls: 'bt-speed', kids: [10, 20, 30].map(function (p) { return ['sp-sub', 'Thưởng combo +' + p + '%']; }) });
    for (let n = 3; n <= 15; n++) q.push({ cls: 'bt-combo', n: n, kids: n === 3 ? [['cb-word', 'COMBO'], ['cb-num', '×' + n], ['cb-fire', '🔥'], ['cb-fire', '🔥🔥'], ['cb-fire', '🔥🔥🔥']] : [['cb-num', '×' + n]] });
    warmQ = q;
    warmLater(delayMs || 0);
  }
  function warmLater(ms) {
    const go = function () { if (window.requestIdleCallback) window.requestIdleCallback(warmStep, { timeout: 1500 }); else warmStep(); };
    if (ms > 0 || !window.requestIdleCallback) setTimeout(go, ms > 0 ? ms : 120); else go();
  }
  function warmStep() {
    if (!warmQ) return;
    if (G.state === 'battle' && G.battle && G.battle.phase !== 'intro') { warmLater(700); return; }
    const it = warmQ.shift();
    if (!it) {
      warmQ = null;
      if (warmProbe && warmProbe.parentNode) warmProbe.parentNode.removeChild(warmProbe);
      warmProbe = null;
      return;
    }
    try {
      if (!warmProbe) warmProbe = h('div', { 'aria-hidden': 'true' });
      warmProbe.className = it.cls;
      warmProbe.style.cssText = 'visibility:hidden;pointer-events:none;left:0;top:0;';
      if (it.fs) warmProbe.style.setProperty('--fs', it.fs + 'px');
      if (it.n) warmProbe.style.setProperty('--n', String(it.n));
      warmProbe.textContent = '';
      it.kids.forEach(function (k) { warmProbe.appendChild(h('span', { class: k[0], style: { animation: 'none' }, text: k[1] })); });
      if (!warmProbe.parentNode) $('ui').appendChild(warmProbe);
      void warmProbe.offsetWidth;   // the layout = the text shaping, here in idle time
    } catch (e) { /* warming is optional */ }
    warmLater(0);
  }
  /* debug only (per tick): while the game clock is scaled (speed=) or held, the speed label follows it instead of wall time; otherwise it runs freely on the compositor */
  function syncSpeedAnim() {
    if (!speedAnim) return;
    const need = SPEED !== 1 || (holdUntil && G.clock >= holdUntil);
    try {
      if (need) { if (speedAnim.playState === 'running') speedAnim.pause(); speedAnim.currentTime = (G.clock - speedT0) * 1000; speedSync = true; }
      else if (speedSync) { speedAnim.currentTime = (G.clock - speedT0) * 1000; speedAnim.play(); speedSync = false; }
    } catch (e) { /* ignore */ }
  }

  function renderAnswer() {
    const b = G.battle;
    const el = $('bt-answer');
    el.textContent = b.input === '' ? '?' : b.input;
    el.classList.toggle('empty', b.input === '');
  }

  function pop(text, ms) {
    const el = $('bt-pop');
    el.textContent = text;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    const b = G.battle;
    later(ms || 1.4, function () { if (G.battle === b && el.textContent === text) el.textContent = ''; });
  }

  function questionText(p) {
    return /[=?]/.test(p.text) ? p.text : p.text + ' = ?';
  }

  // Shrink the question font until the text fits its box (long word-style questions such as
  // "Số lớn nhất 2 chữ số khác nhau = ?" would otherwise run under the numpad).
  function fitQuestion(el) {
    el.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(el).fontSize) || 44;
    while (el.scrollWidth > el.clientWidth + 1 && fs > 18) {
      fs -= 2;
      el.style.fontSize = fs + 'px';
    }
  }

  // ---- skill orb (v2): the banner + hint + element tint are DOM; the orb, the spotlight and the combo are drawn by the render worker (b.orb) ----
  let lastHint = -1, orbSeq = 0;
  const COMBO_LUNGE = PerfTier.COMBO_LUNGE;   // s after the answer (0.86, ONE constant in js/perftier.js, shared with the render worker): the lunge fx starts, after the up-swing (0.14-0.36) and the 0.5 s HOLD ("gong suc", the charge riser): a short lean back, the DASH to the striking spot, then the 0.09 s CHOP; the hit lands 0.36 s later = 1.22 s
  const ORB_RX = 215, ORB_BOT = 396, BANNER_TOP = 82, BANNER_CX = 482;
  /* banner above the orb: o = { small, name, words, el (element id or null), icon }. Returns its height (px). */
  function showBanner(o) {
    const bn = $('bt-banner'), pal = o.el ? Story.elements[o.el] : null;
    const bw = o.words ? 560 : 500;
    bn.classList.remove('hidden', 'out', 'pre');   // 'pre' (display:none) would make every offset* below 0; nextRound re-adds it after measuring
    bn.style.left = (BANNER_CX - bw / 2) + 'px';
    bn.style.width = bw + 'px';
    bn.style.setProperty('--bn-ban', pal ? pal.ban : '#5f3dc4');
    bn.style.setProperty('--bn-txt', pal ? pal.txt : '#e5dbff');
    bn.style.setProperty('--bn-nm', pal ? pal.nm : '#ffe066');
    const icon = o.icon || (pal ? pal.icon : '⚠️');
    const nms = h('span', { text: o.name }), nm = h('div', { class: 'bn-nm' }, nms);
    const sn = o.words ? h('div', { class: 'bn-sn', text: o.words }) : null;
    const l = h('div', { class: 'bn-ic bn-l', text: icon }), r = h('div', { class: 'bn-ic bn-r', text: icon });
    const box = h('div', { class: 'bn' }, o.small ? h('div', { class: 'bn-sm', text: o.small }) : null, nm, sn, l, r);
    bn.innerHTML = '';
    bn.appendChild(box);
    let fs = 56;
    const room = bw - 150, w0 = nms.offsetWidth;
    if (w0 > room) {   // v5.1: jump to the estimated size (width ~ font size), then settle by 2 px: same result as stepping down from 56, but 2-3 forced layouts instead of up to 13 (each shaped the name at a new size: 90-240 ms at 6x CPU throttle in the first frame of the next cast)
      fs = Math.max(30, Math.min(54, Math.floor(56 * room / w0 / 2) * 2));
      nm.style.fontSize = fs + 'px';
      while (fs > 30 && nms.offsetWidth > room) { fs -= 2; nm.style.fontSize = fs + 'px'; }
      while (fs < 54) { nm.style.fontSize = (fs + 2) + 'px'; if (nms.offsetWidth > room) { nm.style.fontSize = fs + 'px'; break; } fs += 2; }
    }
    if (sn) {
      let sf = 26;
      while (sn.offsetHeight > sf * 1.18 * 3 + 2 && sf > 19) { sf -= 1; sn.style.fontSize = sf + 'px'; }
    }
    const top = nm.offsetTop + nm.offsetHeight / 2 - 28;
    l.style.top = top + 'px'; r.style.top = top + 'px';
    return box.offsetHeight;
  }

  /* the next question AND its skill are picked early (at battle start / when the orb arrives / when an answer is submitted) so the render worker can prepare the orb art
     in idle time. The question comes first (same generator, difficulty and seen / recent rules as before, kept in b.nextProb until nextRound uses it); the skill name is then
     chosen to be TRUE for that question (Story.pickAttack), so "Cú Trừ Bất Ngờ" never meets an addition. */
  function chooseNextAttack(b, st) {
    // Thầy Cú: "bài kiểm tra tổng hợp" = boss questions from a random grade 1..5 at d = 1
    const df = b.bossId === 'CU' ? { grade: 1 + Math.floor(Math.random() * 5), d: 1, boss: true } : Balance.difficultyFor(st.s, b.kind);
    const prob = MathGen.generate(df.grade, df.d, { rng: Math.random, boss: b.kind !== 'mob' || !!df.boss, recent: b.recent, seen: seenQ[df.grade] });
    b.nextProb = { s: st.s, df: df, prob: prob };
    b.nextAtk = Story.pickAttack(b.attacks, prob, Math.random, b.lastAtk) || pick(b.attacks);
    const e = Story.elementOf(b.nextAtk, b.bossId, st.meta.theme);
    const sp = Story.splitQ(questionText(prob), prob.unit || '');   // the orb's equation text + shape are known now: the worker builds them (body + text at final size) while the current question is open
    b.pre = { el: e, pal: Story.elements[e], eq: sp.eq, rx: ORB_RX, ry: sp.words ? 84 : 110 };
  }

  function startBattle(ent) {
    const st = G.stage;
    keys.clear();
    st.target = null;
    st.player.moving = false;
    const kind = ent.kind;
    const stats = Balance.monster(st.s, kind);
    const ul = underInfo(st.s);
    if (ent.hp == null) ent.hp = stats.maxHp;
    const isBoss = kind !== 'mob';
    const info = isBoss ? Story.bosses[ent.bossId] : null;
    const b = {
      ent: ent, kind: kind, stats: stats, enemyHp: ent.hp,
      name: isBoss ? info.name : mobName(ent.look),
      attacks: isBoss ? info.attacks : Story.attacks,
      bossId: isBoss ? ent.bossId : null, fracSum: 0, fracN: 0, bestCombo: 0,
      round: 0, streak: 0, spdSum: 0, spdN: 0, fx: [], fxId: 1, problem: null, input: '', phase: 'intro',
      tLeft: ul.timeLimit, limit: ul.timeLimit, dmgMult: ul.dmgMult, gap: ul.gap, hintUsed: false, recent: [],
      shownP: G.hp, shownE: ent.hp
    };
    chooseNextAttack(b, st);
    G.battle = b;
    setState('battle');
    showHud(false);
    $('battle').classList.remove('hidden');
    $('bt-feedback').classList.add('hidden');
    $('bt-pop').textContent = '';
    const badge = $('bt-badge');
    badge.classList.toggle('hidden', ul.gap <= 0);
    badge.textContent = '⚠ ×' + ul.dmgMult + ' sát thương • −' + (ul.timePenalty != null ? ul.timePenalty : 2 * ul.gap) + 's mỗi câu';
    $('bt-pname').textContent = heroName(save.hero) + '  Lv ' + save.level;
    $('bt-ename').textContent = b.name + (kind === 'mini' ? ' ⭐' : (kind === 'boss' ? ' 👑' : ''));
    const ic = $('bt-hero-icon');
    ic.innerHTML = '';
    ic.appendChild(iconCanvas({ hero: save.hero || 'H01' }, 52));
    $('bt-question').textContent = 'Chuẩn bị nào…';
    $('bt-attack').textContent = Story.ui.battleIntro.replace('{name}', isBoss ? b.name + ' - ' + info.title : b.name);
    showBanner({ small: Story.ui.battleIntroSmall, name: b.name, words: isBoss ? info.title : '', el: null });
    b.orb = null;
    $('bt-hint').textContent = '';
    $('bt-hint').classList.remove('low');
    $('bt-answer').textContent = '';
    hideComboUi();
    renderBars();
    renderAnswer();
    addFx('castQuestion');
    Snd.play('cast');
    // the villain-name banner stays Story.cast.intro (~2 s) before the first cast; it slides away just before the first orb starts charging
    bLater(Story.cast.intro - 0.2, function () { if (b.phase === 'intro') $('bt-banner').classList.add('out'); });
    bLater(Story.cast.intro, nextRound);
    saveSession();
  }

  function nextRound(b) {
    const st = G.stage;
    b.round++;
    // the question + skill were prepared by chooseNextAttack (at battle start / when the previous orb arrived); prepare them now if that did not happen or the stage changed
    if (!b.nextAtk || !b.nextProb || b.nextProb.s !== st.s) chooseNextAttack(b, st);
    const df = b.nextProb.df, prob = b.nextProb.prob;
    b.nextProb = null;
    noteSeen(df.grade, prob.text);
    b.recent.push(prob.text);
    if (b.recent.length > 12) b.recent.shift();
    b.problem = prob;
    b.input = '';
    b.phase = 'cast';   // the villain charges the orb, it flies to the middle; 'ask' (typing, timer, Thẻ Gợi Ý, flee) starts when it has arrived (arriveOrb)
    if (window.Music && Music.busy) Music.busy(true);   // the cast animation is running: runtime music renders wait (arriveOrb releases them)
    // answer time depends on the question itself (steps, digits, decimals, grade), minus the under-level penalty
    b.limit = Balance.answerTime ? Balance.answerTime(prob, df.grade, b.gap) : b.limit;
    b.tLeft = b.limit;
    b.hintUsed = false;
    const attack = b.nextAtk;
    b.lastAtk = attack;
    b.nextAtk = null; b.pre = null; b.atkPre = null;
    const el = (DEBUG && Story.elements[params.get('el')] && params.get('el')) || Story.elementOf(attack, b.bossId, st.meta.theme);
    const q = (DEBUG && params.get('q')) || questionText(prob);
    $('bt-attack').textContent = b.name + ' tung chiêu ' + attack + '!';
    $('bt-question').textContent = q;
    const sp = Story.splitQ(q, prob.unit || '');
    const bh = showBanner({ small: Story.ui.skillCast.replace('{name}', b.name), name: attack + '!', words: sp.words, el: el });
    const ry = sp.words ? 84 : 110, ty = BANNER_TOP + bh - 14;
    const CS = Story.cast;
    b.orb = { id: ++orbSeq, el: el, pal: Story.elements[el], eq: sp.eq, ox: BANNER_CX - 8, oy: Math.min(ORB_BOT - ry, ty + ry), rx: ORB_RX, ry: ry, t0: G.clock, fz: 1, out: null, chg: CS.charge, fly: CS.fly };
    // the banner (measured above) fades in during the last part of the flight; the orb arrives -> the question opens and the answer timer starts
    const bnEl = $('bt-banner'), rd = b.round;
    bnEl.classList.add('pre');
    bLater(CS.charge + CS.fly * 0.45, function () { if (b.round === rd) bnEl.classList.remove('pre'); });
    bLater(CS.charge + CS.fly, function () { if (b.round === rd) arriveOrb(b); });
    bLater(CS.charge, function () { if (b.round === rd) Snd.play('whiz'); });
    const pal = Story.elements[el], btl = $('battle');
    btl.style.setProperty('--elc', pal.main);
    btl.style.setProperty('--elp', pal.pale);
    let hint = Story.ui.hintWrong;
    if (b.afterWrong) b.afterWrong = false;
    else { lastHint = Story.pickHint(lastHint); hint = Story.ui.hints[lastHint]; }
    b.hint = hint; b.hintLow = false; b.tickT = 1;
    $('bt-hint').textContent = hint;
    $('bt-hint').classList.remove('low');
    $('bt-feedback').classList.add('hidden');
    addFx('castQuestion');
    Snd.play('orbCharge');
    renderAnswer();
    renderBars();
    saveSession();
    dbg('question', prob.text, '=', prob.answerText);
  }

  /* the orb reached the middle: the question opens. Typing, the answer timer (starts from the full limit), Thẻ Gợi Ý and flee only work from here on. */
  function arriveOrb(b) {
    if (b.phase !== 'cast') return;
    b.phase = 'ask';
    if (window.Music && Music.busy) Music.busy(false);
    if (!b.nextAtk) chooseNextAttack(b, G.stage);   // the next skill is known while the question is open: the worker builds its orb + crescent art now, not during the attack animation
    b.tLeft = b.limit;
    b.tickT = 1;
    $('bt-banner').classList.remove('pre');
    if (window.Music) Music.duck(true);
    renderBars();
  }

  function submit() {
    const b = G.battle;
    if (!b || b.phase !== 'ask' || b.input === '') return;
    resolveRound(b.input);
    if (G.battle === b && G.state === 'battle') sendScene(currentScene(), lastTs);   // v5.1: the scene with the answer (orb.out) goes to the worker NOW, from the press handler (stamped with the last frame's clock, as tick() does)
  }

  /* the small box over the question area. Wrong answer: the outcome line only; the walkthrough itself is the hint dialogue (hintDialog),
     which fills line 2 with "Đáp án đúng: X" when it opens */
  function showFeedback(b, line1, good, line2) {
    const fb = $('bt-feedback');
    fb.classList.remove('hidden');
    fb.classList.toggle('good', !!good);
    fb.innerHTML = '';
    fb.appendChild(h('div', { class: 'fb1', text: line1 }));
    fb.appendChild(h('div', { class: 'fb2', text: line2 || '' }));
  }

  /* input === null means timeout */
  function resolveRound(input, timedOut) {
    const b = G.battle;
    const st = G.stage;
    b.phase = 'resolve';
    if (window.Music) { Music.duck(false); if (Music.busy) Music.busy(true); }   // the answer animation runs: runtime music renders wait (nextRound / arriveOrb release them, 4 s failsafe)
    const timeout = input === null;
    if (!b.nextAtk) chooseNextAttack(b, st);   // normally chosen when the question opened (arriveOrb); the worker prepares that element's orb art in idle time
    const sec = b.limit - b.tLeft;
    const correct = !timeout && MathGen.check(b.problem, input);
    st.total++;
    if (correct) st.correct++;
    st.timeSum += timeout ? 1 : Math.min(1, sec / b.limit); // fraction of the time limit used (for stars)
    const P = pStats();
    const wAtk = weaponAtk();

    if (correct) {
      b.streak++;
      const sm = Balance.speedMult(sec, b.limit);
      b.spdSum += Balance.speedXpMult(sm); b.spdN++;   // v3: speed tier of this answer (for the fight's XP bonus)
      const cb = Balance.comboBonus(b.streak);
      const mult = sm.mult * (1 + cb);
      const dmg = Balance.damageToEnemy({ atk: P.atk, weaponAtk: wAtk, def: b.stats.def, mult: mult, rng: Math.random });
      b.enemyHp = Math.max(0, b.enemyHp - dmg);
      b.ent.hp = b.enemyHp;
      // v4: faster = stronger. intensity 0..1 (1 = instant) and the streak drive the renderer's effects, the DOM and the sound
      const intensity = clamp(1 - sec / b.limit, 0, 1);
      const superFast = sm.label === 'Siêu tốc!';
      b.fracSum += clamp(sec / b.limit, 0, 1); b.fracN++;
      b.bestCombo = Math.max(b.bestCombo, b.streak);
      // v2 skill orb: 2-move combo with the small pauses. 0-0.14 weapon low, 0.14-0.36 up-swing (the orb shatters at 0.225), HOLD to LT = COMBO_LUNGE = 0.86 (the weapon trembles, the charge riser
      // builds), the lunge fx starts at LT (lean back, the dash to the striking spot with the weapon raised, arrival at LT + 0.27, then the 0.09 s chop) and its hit lands 0.36 s later = 1.22; hit-stop
      // (0.02-0.12 s), a 0.16 s hold at full reach, then the rebound; the speed label + damage number + combo badge float for 1.7 s from the hit; the round ends at hit + 1.3 = 2.52 s. The worker draws it all from orb.out + the delayed playerAttack fx
      // (explicit t0 = answer + LT: the fx and the weapon share ONE clock, the timer's lateness cannot shift one against the other).
      const LT = b.orb ? COMBO_LUNGE : 0, HIT = LT + 0.36, t0A = G.clock;
      const ahead = !DEBUG || (SPEED === 1 && !holdUntil), SND_AT = 0.5;   // (debug slow motion / a held clock: plain timers, so the sounds follow the game clock)
      if (b.orb) {
        b.orb.fz = clamp(b.tLeft / b.limit, 0, 1);
        b.orb.out = { kind: 'hit', t0: G.clock };
        const el = b.orb.el;
        bLater(0, function () { $('bt-banner').classList.add('out'); });
        bLater(0.15, function () { Snd.play('slashUp'); });
        bLater(0.225, function () { Snd.play('shatter', { el: el }); });
        bLater(0.38, function () { Snd.play('charge', { dur: LT + 0.07 - 0.38 }); });   // the riser spans the hold (0.38 -> the dash start at LT + 0.07) and peaks as the dash starts
        if (ahead) {   // the chop / impact sounds: their audio graphs are built in a calm frame of the hold and START on the audio clock (no WebAudio node work in the chop / impact frames)
          bLater(SND_AT, function () {
            Snd.play('slashDown', { at: HIT - 0.09 - SND_AT });   // = the chop starts (the dash has arrived)
            Snd.play(superFast ? 'crit' : 'hit', { combo: b.streak, at: LT + 0.25 - SND_AT });
            if (superFast) Snd.play('whoosh', { at: LT + 0.25 - SND_AT });
            Snd.play('thud', { at: HIT - SND_AT });
            Snd.play('correct', { combo: b.streak, at: HIT - SND_AT });
          });
        } else {
          bLater(HIT - 0.09, function () { Snd.play('slashDown'); });
          bLater(HIT, function () { Snd.play('thud'); });
        }
      }
      const cbParts = b.streak >= 3 ? comboParts(b.streak) : null;   // the combo counter's spans, built now (calm) and swapped in at the hit
      b.atkPre = { value: dmg, label: sm.label, intensity: intensity, combo: b.streak };   // the worker builds the hit's texts (damage number, speed label, combo badge) before the lunge
      fxLater(LT, 'playerAttack', { value: dmg, label: sm.label, intensity: intensity, combo: b.streak, orbCombo: !!b.orb, t0: t0A + LT });
      const SPD_AT = Math.min(0.62, LT + 0.2);   // v5.1: built in a calm frame of the HOLD (not in the OK handler: the press itself only starts the attack), shown AT the hit by its animation delay: no DOM work in the impact frame
      bLater(SPD_AT, function () { speedPop(sm.label, intensity, cb, LT + 0.36 - SPD_AT); });
      bLater(LT + 0.36, function () { showCombo(b.streak, cbParts); if (!b.orb || !ahead) Snd.play('correct', { combo: b.streak }); });
      if (!b.orb || !ahead) {
        bLater(LT + 0.25, function () {
          Snd.play(superFast ? 'crit' : 'hit', { combo: b.streak });
          if (superFast) Snd.play('whoosh');
        });
      }
      bLater(LT + 0.5, function () { b.shownE = b.enemyHp; renderBars(); });
      bLater(LT + 1.66, afterRound);   // = 2.52 s, hit + 1.3 s: the damage number, label and combo badge (1.7 s) have been fully readable for 1.1 s and only fade over the first 0.4 s of the next cast (its banner shows ~0.53 s in)
    } else {
      b.streak = 0;
      b.fracSum += 1; b.fracN++;                         // wrong / timeout counts as the whole time limit for the drop-speed bonus
      hideComboUi();
      b.spdSum += Balance.speedXpMult(null); b.spdN++;   // wrong / timeout counts as x0.9
      const r = Balance.resolveWrong(Math.random);
      showFeedback(b, (timeout || timedOut ? 'Hết giờ! ' : 'Chưa đúng. ') + r.label, false);   // the answer + walkthrough come in the hint dialogue after the orb animation
      Snd.play('wrong');
      b.afterWrong = true;
      if (b.orb) b.orb.fz = clamp(b.tLeft / b.limit, 0, 1);
      // v3 sequence: the ORB goes first. It shakes red (0-0.3), then flies at the hero (FLY0, ORB_FLY s) and
      //   weak ("counter"): hits + knocks the hero back + dissolves, THEN the hero steps forward with the weak attack
      //   miss:            hits + knocks back + dissolves, THEN the hero's attack misses
      //   block ("shield"): hits the shield (hero stands still) + dissolves (reduced damage)
      //   dodge:           flies straight on and off-screen to the left past the hero
      const o = b.orb, now = G.clock, FLY0 = 0.35, ORB_FLY = 0.3, tHit = FLY0 + ORB_FLY;
      const pal = o ? o.pal : null, ecol = pal ? { col: pal.main, col2: pal.light } : {};
      // v5 ORDER: 1) the orb outcome above plays to its end (tOrb), 2) Thầy Cú's hint dialogue opens and the fight WAITS for "Tiếp tục",
      // 3) then the follow-up (hero's weak attack / miss) runs and afterRound fires - once, from the button. `follow` is that follow-up.
      let t = tHit, out = o ? { kind: 'fade', t0: now, endAt: now + 0.5 } : null, follow = null;
      if (o) bLater(FLY0, function () { $('bt-banner').classList.add('out'); });
      bLater(FLY0, function () { Snd.play('whiz'); });
      if (r.outcome === 'dodge') {
        fxLater(0.2, 'dodge', { label: 'Né!', orb: !!o, t0: now + 0.2 });   // the hero's jump peaks (t 0.6) just as the orb passes him (explicit t0: no timer drift against the orb)
        out = { kind: 'dodge', t0: now, flyAt: now + FLY0, endAt: now + FLY0 + 0.7 };
        t = FLY0 + 0.7;
      } else {
        const blk = r.outcome === 'block';
        const dmgE = Math.round(Balance.enemyDamage(st.s, b.kind, r.takenMult, Math.random) * b.dmgMult);
        G.hp = Math.max(0, G.hp - dmgE);
        fxLater(tHit - 0.36, blk ? 'block' : 'enemyAttack', Object.assign({ value: dmgE, orb: !!o, t0: now + tHit - 0.36 }, ecol));
        out = { kind: 'wrong', t0: now, flyAt: now + FLY0, hitAt: now + tHit, block: blk };
        if (blk) {
          bLater(tHit, function () { Snd.play('clang'); });
          bLater(tHit + 0.08, function () { Snd.play('dissolve'); });
        } else {
          bLater(tHit, function () { Snd.play('orbHit'); });
          bLater(tHit + 0.05, function () { Snd.play('hurt'); });
          bLater(tHit + 0.07, function () { Snd.play('knock'); });
          bLater(tHit + 0.12, function () { Snd.play('dissolve'); });
        }
        bLater(tHit - 0.01, function () { b.shownP = G.hp; renderBars(); });
        t = tHit + (blk ? 0.7 : 0.62);   // knock-back + dissolve are over: the follow-up starts
        if (G.hp > 0 && r.dealtMult > 0) {
          const dmg = Balance.damageToEnemy({ atk: P.atk, weaponAtk: wAtk, def: b.stats.def, mult: r.dealtMult, rng: Math.random });
          b.enemyHp = Math.max(0, b.enemyHp - dmg);
          b.ent.hp = b.enemyHp;
          follow = { kind: 'weak', dmg: dmg };
        } else if (G.hp > 0 && r.outcome === 'miss') {
          follow = { kind: 'miss' };
        }
      }
      if (o) o.out = out;
      const tOrb = t;   // the orb outcome is over
      bLater(tOrb + 0.2, function () { openWrongHint(b, follow); });
    }
    renderBars();
    lastSend = -1e9;   // v5.1: the next tick sends the scene at once (submit() even posts it right away): the worker draws the answer's first frame without waiting for the 33 ms scene gap
    later(0.7, persist);   // v5.1: the save + session writes (JSON + localStorage) run in a calm frame after the press, not in the OK handler; the round's state does not change before then
  }

  function afterRound(b) {
    if (G.freeze) return;
    if (b.enemyHp <= 0) winBattle(b);
    else if (G.hp <= 0) loseBattle(b);
    else nextRound(b);
  }

  /* who speaks the hints: Thầy Cú, or the rival in the final fight against Thầy Cú */
  function hintSpeaker(b) { return b.bossId === 'CU' ? 'rival' : 'mentor'; }

  /* wrong answer / timeout, step 2: the orb animation is over -> the speaker walks through the mental math (all steps, the last line is the answer).
     The fight waits (no timers) until "Tiếp tục"; then `follow` (the hero's weak attack / miss) plays and afterRound runs exactly once. */
  function openWrongHint(b, follow) {
    if (G.battle !== b) return;
    const ui = Story.ui.hintDlg;
    const who = hintSpeaker(b);
    const mentor = who === 'mentor';
    const steps = stepsOf(b.problem);
    const ans = answerLabel(b.problem);
    const ansLine = ui.answer.replace('{a}', ans);
    const fb = $('bt-feedback').querySelector('.fb2');
    if (fb) fb.textContent = ansLine;
    Snd.play('chime');
    let continued = false;
    const cont = function () {
      if (continued || G.battle !== b) return;
      continued = true;
      let t = 0;
      if (follow && follow.kind === 'weak') {
        fxLater(0.05, 'playerWeak', { value: follow.dmg });
        bLater(0.35, function () { b.shownE = b.enemyHp; renderBars(); });
        t = 0.9;
      } else if (follow && follow.kind === 'miss') {
        fxLater(0.05, 'playerMiss', { label: 'Trượt!' });
        t = 0.8;
      }
      bLater(t + 0.45, afterRound);   // the ONE afterRound of a wrong round
    };
    hintDialog({
      who: who,
      question: questionText(b.problem),
      intro: steps ? pick(mentor ? ui.wrongMentor : ui.wrongRival) : (mentor ? ui.noStepsMentor : ui.noStepsRival).replace('{a}', ans),
      lines: steps ? steps.lines.map(String) : [],
      last: !!steps,
      answer: steps ? null : ansLine,
      btn: ui.cont,
      onDone: cont
    });
  }

  /* Thẻ Gợi Ý (battle button / key P): during the question, Thầy Cú (the rival in the final fight) shows the hint steps WITHOUT the answer.
     The card is a modal, so the answer timer (updateBattle) stands still while it is open. One use per question, no healing. */
  function useHintBattle() {
    const b = G.battle;
    if (!b || b.phase !== 'ask' || b.hintUsed || save.hints <= 0 || modalStack.length) return;
    const ui = Story.ui.hintDlg;
    const lines = hintLinesOf(stepsOf(b.problem));
    if (!lines.length) { pop(ui.cardNone, 1.8); return; }   // nothing to show: the card is NOT spent
    save.hints--;
    G.stage.hintsUsed = (G.stage.hintsUsed || 0) + 1;
    b.hintUsed = true;
    Snd.play('page');
    persist();
    renderBars();
    hintDialog({ who: hintSpeaker(b), question: questionText(b.problem), intro: hintSpeaker(b) === 'mentor' ? ui.cardMentor : ui.cardRival, lines: lines, last: false, answer: null, btn: ui.got });
  }

  function leaveBattleUi() {
    if (document.activeElement && document.activeElement.blur && $('battle').contains(document.activeElement)) document.activeElement.blur();
    $('battle').classList.add('hidden');
    G.battle = null;
    setState('map');
    showHud(true);
  }

  function fleeBattle() {
    const b = G.battle;
    if (!b || b.phase !== 'ask') return;
    const st = G.stage;
    const p = st.player;
    b.ent.hp = b.enemyHp;
    b.ent.inv = 1.5;
    const dx = p.x - b.ent.x;
    const dy = p.y - b.ent.y;
    const d = Math.hypot(dx, dy) || 1;
    p.x += dx / d * 90;
    p.y += dy / d * 90;
    collide(p, PLAYER_R, true);
    st.grace = 1;
    persist();
    leaveBattleUi();
    saveSession();
  }

  function loseBattle(b) {
    b.phase = 'end';
    clearSession();
    Snd.play('lose');
    const s = G.stage.s;
    bLater(0.5, function () {
      dialogBox('Ôi, thua mất rồi!', [
        h('p', { text: 'Thử lại nhé 💪' }),
        h('p', { style: { fontSize: '19px' }, text: 'Vẫn giữ túi đồ và kinh nghiệm. Cố lên!' })
      ], [
        { label: 'Thử lại ▶', cls: 'green', fn: function () {
          $('battle').classList.add('hidden'); G.battle = null;
          if (b.bossId === 'CU') {
            // lost to Thầy Cú: Lỗi 404 stays beaten, go straight back to the rematch (the stage restarts at full HP)
            beginStage(s);
            const st2 = G.stage;
            st2.mobs.forEach(function (m) { m.alive = false; m.hp = 0; });
            st2.cuPhase = 1;
            st2.boss = makeBoss('boss', 'CU');
            st2.grace = 0;
            saveSession();                  // snapshot with the CU state before the pre-talk (quitting there must not replay 404)
            talkThenBattle(st2.boss);
          } else {
            startStage(s, { skipStory: true });
          }
        } },
        { label: 'Chọn màn', cls: 'ghost', fn: function () { $('battle').classList.add('hidden'); G.battle = null; showStages(); } }
      ], 'defeat');
    });
  }

  function winBattle(b) {
    const st = G.stage;
    b.phase = 'end';
    b.ent.alive = false;
    addFx('enemyDefeated');
    Snd.play('win');
    bLater(1.0, function () {
      const spdAvg = b.spdN > 0 ? b.spdSum / b.spdN : 1;   // v3: average speed tier of the fight's answers
      const xpBase = Balance.xpReward(st.s, b.kind, save.level);
      const xp = Balance.xpReward(st.s, b.kind, save.level, spdAvg);
      const bonus = xp - xpBase;
      const ups = addXp(xp);
      // v4: the faster the answers, the better the drop odds (average fraction of the time limit used; wrong = 1)
      const avgFrac = b.fracN > 0 ? b.fracSum / b.fracN : 1;
      const dropMult = Balance.dropSpeedMult ? Balance.dropSpeedMult(avgFrac) : 1;
      const drop = Balance.rollDrop(st.s, b.kind, Math.random, dropMult) || {};
      dbg('drop roll avgFrac', avgFrac.toFixed(2), 'mult', dropMult.toFixed(2), 'weapon', drop.weapon ? drop.weapon.rarity : '-');
      const body = [h('div', { class: 'stat-line', text: '+' + xp + ' XP ⭐' })];
      if (bonus > 0) body.push(h('div', { class: 'stat-line', style: { color: '#e67700', fontWeight: 'bold' }, text: '⚡ Thưởng tốc độ +' + bonus + ' XP' }));
      if (Balance.dropSpeedMult) body.push(h('div', { class: 'stat-line', style: { color: '#e67700', fontWeight: 'bold' }, text: '⚡ Tốc độ ×' + dropMult.toFixed(2) + ' tỉ lệ rơi đồ' }));
      if (ups.length) {
        G.hp = pStats().maxHp;
        b.shownP = G.hp;
        addFx('levelUp');
        Snd.play('levelup');
        body.push(h('div', { class: 'stat-line', style: { color: '#c2255c', fontSize: '32px', fontWeight: 'bold' }, text: 'Lên cấp! Lv ' + save.level + ' 🎊' }));
        body.push(h('div', { class: 'stat-line', text: 'Máu đầy lại rồi!' }));
      }
      if (drop.hint) {
        if (save.hints < MAX_HINTS) { save.hints++; body.push(h('div', { class: 'stat-line', text: 'Nhận được 1 Thẻ Gợi Ý! 🃏' })); }
        else body.push(h('div', { class: 'stat-line', text: 'Đã có đủ ' + MAX_HINTS + ' Thẻ Gợi Ý!' }));
      }
      if (drop.weapon) body.push(h('div', { class: 'stat-line', text: 'Có vũ khí rơi ra! ⚔' }));
      renderBars();
      // v4: Lỗi 404 (stage 39) is not the end: a second boss entity, Thầy Cú, takes the stage in the same snapshot as the XP
      if (b.ent === st.boss && st.s === 39 && b.bossId !== 'CU') {
        st.cuPhase = 1;
        st.boss = makeBoss('boss', 'CU');
        b.cuNext = true;
      }
      b.xpDone = true;                      // from here the snapshot has this mob dead AND the XP paid, atomically
      persist();
      dialogBox('Chiến thắng! 🎉', body, [{ label: 'Tiếp ▶', cls: 'green', fn: function () { afterWin(b, drop); } }], 'result');
    });
  }

  function runSteps(steps, finalFn) {
    let i = 0;
    function next() {
      if (i >= steps.length) { finalFn(); return; }
      steps[i++](next);
    }
    next();
  }

  /* Rift Core + rank promotion (+ ending after the last boss). Appends steps; also used by the auto 'promo' scenario. */
  function bossRewardSteps(world, steps) {
    if (save.shards.indexOf(world) < 0) save.shards.push(world);
    steps.push(function (next) {
      Snd.play('levelup');
      dialogBox(Story.ui.coreIcon + ' ' + Story.ui.coreName + '!', [
        h('p', { text: 'Đã có ' + save.shards.length + '/5 ' + Story.ui.coreName + '!' }),
        h('p', { style: { fontSize: '44px' } }, [1, 2, 3, 4, 5].map(function (i) { return h('span', { style: { opacity: save.shards.indexOf(i) >= 0 ? '1' : '0.25' } }, Story.ui.coreIcon); }))
      ], [{ label: 'Tuyệt vời!', cls: 'green', fn: next }], 'shard');
    });
    // rank exam: beating the main boss of world w promotes to rank order[w] (only when it is an actual promotion)
    const target = Story.rankOrder[world];
    if (target && rankIdx(target) > rankIdx(save.rank)) {
      save.rank = target;
      steps.push(function (next) {
        Snd.play('levelup');
        updateHud(true);
        if (G.state === 'stageselect') renderStages();
        playStory(Story.promo[world], next);
      });
    }
    if (save.shards.length >= 5 && !save.seen.ending) {
      save.seen.ending = true;
      steps.push(function (next) { playStory(Story.ending, next); });
      steps.push(function (next) {
        save.rank = 'S';
        updateHud(true);
        if (G.state === 'stageselect') renderStages();
        Snd.play('levelup');
        playStory(Story.endingPromo, next);
      });
      steps.push(function () { playEndCut(); });   // the ending cutscene + the "HẾT" card; it ends on the title screen, nothing runs after it
    }
  }

  function afterWin(b, drop) {
    const st = G.stage;
    const steps = [];
    const id = b.ent.bossId;
    const talk = id ? Story.bossTalk[id] : null;
    if (drop.weapon) steps.push(function (next) { showLoot(drop.weapon, 'Rơi ra vũ khí!', next); });
    if (talk) steps.push(function (next) { playStory(talk.after, next); });
    if (b.kind === 'mini' && talk && talk.lore) {
      if (save.lore.indexOf(id) < 0) save.lore.push(id);
      steps.push(function (next) {
        Snd.play('chest');
        dialogBox(Story.ui.loreNew, [
          h('p', { style: { fontWeight: 'bold', color: '#c2255c' }, text: talk.lore.title }),
          h('p', { text: talk.lore.text })
        ], [{ label: Story.ui.loreBtn, cls: 'green', fn: next }], 'lore');
      });
    }
    if (b.kind === 'boss' && !b.cuNext) bossRewardSteps(st.meta.world, steps);
    if (b.cuNext) {
      // Lỗi 404 fell: Thầy Cú appears (cutscene, every time; tap = skip), the twist dialogue over its last frame, full heal from the Rift Cores' warmth,
      // then the second battle starts right here (no map in between)
      steps.push(function (next) { playCut('cu', function () { next(); }); });
      steps.push(function (next) { playStory(Story.cuReveal, next); });
    }
    if (b.bossId === 'CU') st.cuPhase = 2;
    persist();                              // shards / lore are in `save` now: store them before the dialogs (the boss is already dead in the session)
    runSteps(steps, function () {
      persist();
      if (b.cuNext) {
        endCutHold();
        G.hp = pStats().maxHp;
        dbg('Thay Cu battle starts, hp', G.hp);
        startBattle(st.boss);
        return;
      }
      leaveBattleUi();
      dbg('battle over; alive mobs', st.mobs.filter(function (m) { return m.alive; }).length);
    });
  }

  function battleScene() {
    const b = G.battle;
    const st = G.stage;
    const w = equipped();
    b.fx = b.fx.filter(function (f) { return G.clock - f.t0 < (f.kind === 'playerAttack' || f.kind === 'playerWeak' ? 2.3 : 1.3); });   // (the hero's hit keeps its damage number / combo badge for 1.7 s after the hit)
    return {
      mode: 'battle',
      t: G.clock,
      battle: {
        theme: st.meta.theme,
        dungeon: st.meta.dungeon,
        player: { hero: save.hero || 'H01', hpFrac: clamp(b.shownP / pStats().maxHp, 0, 1), weapon: w ? { type: w.type, rarity: w.rarity } : null },
        enemy: b.kind === 'mob' ? { mob: b.ent.look } : { bossId: b.ent.bossId, aura: b.ent.bossId === 'CU' ? 'dark' : undefined },
        enemyHpFrac: clamp(b.shownE / b.stats.maxHp, 0, 1),
        enemyIsBoss: b.kind !== 'mob',
        fx: b.fx,
        orb: b.orb ? { id: b.orb.id, el: b.orb.el, pal: b.orb.pal, eq: b.orb.eq, ox: b.orb.ox, oy: b.orb.oy, rx: b.orb.rx, ry: b.orb.ry, t0: b.orb.t0, out: b.orb.out, chg: b.orb.chg, fly: b.orb.fly,
          frac: b.phase === 'ask' ? clamp(b.tLeft / b.limit, 0, 1) : b.orb.fz } : null,
        orbPre: b.pre || null,
        atkPre: b.atkPre || null
      }
    };
  }

  function updateBattle(dt) {
    const b = G.battle;
    if (!b) return;
    if (b.phase === 'ask' && !G.freeze && !G.pvKeep) {   // (pvKeep: the attack preview page keeps the question open)
      b.tLeft -= dt;
      const f0 = clamp(b.tLeft / b.limit, 0, 1);
      b.tickT = (b.tickT == null ? 1 : b.tickT) - dt;
      if (b.tickT <= 0 && f0 < 1 && f0 > 0) {   // urgency tick: 1/s while calm, speeding up from 70% left to ~6/s at 15%
        const k = f0 > 0.7 ? 0 : clamp((0.7 - f0) / 0.55, 0, 1);
        Snd.play('tick', { rate: k });
        b.tickT = f0 > 0.7 ? 1 : Math.max(0.16, 1 - 0.84 * k);
      }
      if (b.tLeft <= 0) {
        b.tLeft = 0;
        // a typed-but-unsent answer still counts (elapsed = limit, so it gets the slowest speed mult)
        resolveRound(b.input !== '' ? b.input : null, true);
      }
    }
    const f = clamp(b.tLeft / b.limit, 0, 1);
    const bar = $('bt-timer');
    bar.style.width = (f * 100) + '%';
    bar.parentNode.classList.toggle('warn', f < 0.5 && f >= 0.25);
    bar.parentNode.classList.toggle('danger', f < 0.25);
    if (b.hint) {   // hint line: red "hurry" text while the bar is red
      const low = b.phase === 'ask' && f < 0.25;
      if (low !== !!b.hintLow) {
        b.hintLow = low;
        $('bt-hint').textContent = low ? Story.ui.hintLow : b.hint;
        $('bt-hint').classList.toggle('low', low);
      }
    }
    $('bt-time').textContent = Math.ceil(b.tLeft) + ' giây';
  }

  function typeKey(k) {
    const b = G.battle;
    if (!b || b.phase !== 'ask') return;
    if (k === '⌫') b.input = b.input.slice(0, -1);
    else if (k === 'OK') { submit(); return; }
    else if (k === ',') { if (b.input !== '' && b.input.indexOf(',') < 0 && b.input.length < 8) b.input += ','; }
    else if (b.input.length < 8) b.input += k;
    Snd.play('click');
    renderAnswer();
  }

  function buildNumpad() {
    const pad = $('numpad');
    pad.innerHTML = '';
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', ',', '⌫', 'OK'].forEach(function (k) {
      const cls = 'key' + (k === 'OK' ? ' ok' : (k === ',' || k === '⌫' ? ' fn' : ''));
      const btn = h('button', { class: cls, text: k === 'OK' ? 'OK ✔' : k });
      btn.addEventListener('pointerdown', function (e) { e.preventDefault(); typeKey(k); });
      pad.appendChild(btn);
    });
    $('bt-hint-btn').addEventListener('pointerdown', function (e) { e.preventDefault(); useHintBattle(); });
    $('bt-flee').addEventListener('pointerdown', function (e) { e.preventDefault(); Snd.play('click'); fleeBattle(); });
    $('bt-flee').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') e.preventDefault(); }); // keyboard never flees
  }

  // ======================================================================
  // 13. Input
  // ======================================================================
  function onKeyDown(e) {
    Snd.ensure();
    const top = modalStack[modalStack.length - 1];
    if (top) {
      if (top.onKey) top.onKey(e);
      return;
    }
    if (e.key === ' ' || e.key.indexOf('Arrow') === 0) e.preventDefault();
    if (G.state === 'battle') {
      if (e.key >= '0' && e.key <= '9') typeKey(e.key);
      else if (e.key === ',' || e.key === '.') typeKey(',');
      else if (e.key === 'Backspace') { e.preventDefault(); typeKey('⌫'); }
      else if (e.key === 'Enter') { e.preventDefault(); submit(); }   // empty answer: no-op, never clicks a focused button
      else if (e.key === 'p' || e.key === 'P') useHintBattle();   // P = Thẻ Gợi Ý (was the potion)
    } else if (G.state === 'map') {
      if (e.key === 'Escape') openPause();
      else if (e.key === 'i' || e.key === 'I') openInventory();
      else keys.add(e.code);
    }
  }

  function bindCanvas(c) {
    c.addEventListener('pointerdown', onCanvasPointer);
    c.addEventListener('pointermove', function (e) { if (e.buttons) onCanvasPointer(e); });
  }

  function onCanvasPointer(e) {
    Snd.ensure();
    if (G.state === 'stageselect') {
      if (e.type !== 'pointerdown' || modalStack.length) return;
      const rr = $('cv').getBoundingClientRect();
      onOverworldTap((e.clientX - rr.left) / rr.width * W, (e.clientY - rr.top) / rr.height * H);
      return;
    }
    if (G.state !== 'map' || modalStack.length || !G.stage || G.stage.done) return;
    const r = $('cv').getBoundingClientRect();
    const x = clamp((e.clientX - r.left) / r.width * W, 20, W - 20);
    const y = clamp((e.clientY - r.top) / r.height * H, MAP_TOP, H - 20);
    G.stage.target = { x: x, y: y };
    G.stage.stuckT = 0;
  }

  // ======================================================================
  // 14. Main loop
  // ======================================================================
  let lastTs = 0;
  let lastSend = 0;
  let lastFrameWall = 0;
  let hudAcc = 0;
  let holdUntil = 0;                       // debug (?auto=battle-hit&holdt=): freezes the game clock so an effect can be screenshotted mid-animation

  function currentScene() {
    if (G.state === 'map' && G.stage) return mapScene();
    if (G.state === 'battle' && G.battle) return battleScene();
    if (G.state === 'stageselect' && owState) return owScene();
    if (G.state === 'intro' && introCtl) return introCtl.scene();
    if (G.state === 'intro' && cutHold) return Intro.heldScene('cu', save.hero, castOf('rival').id, G.clock - cutHold.t0);   // Thầy Cú's last frame under the dialogue
    return { mode: 'blank', t: G.clock };
  }

  function tick(dt, ts) {
    dt *= SPEED;
    G.clock += dt;
    if (holdUntil && G.clock > holdUntil) G.clock = holdUntil;
    if (AUTO === 'sim' || (DEBUG && params.get('simplay'))) simStep();   // simplay: same bot, but on the real (persisting) startup path
    runTimers();
    if (DEBUG) syncSpeedAnim();
    if (!modalStack.length) {
      if (G.state === 'map' && G.stage) updateMap(dt);
      else if (G.state === 'battle') updateBattle(dt);
      else if (G.state === 'stageselect' && owState && !owHold) { Overworld.update(owState, dt); owEvents(); }
      else if (G.state === 'intro' && introCtl && !introHold) introCtl.update(dt);
    }
    if (G.state === 'map') {
      const nowW = performance.now();
      if (nowW - lastSessionAt >= 3000) { lastSessionAt = nowW; saveSession(); }   // cheap: writes only if the snapshot changed
    }
    hudAcc += dt;
    if (hudAcc > 0.3 && G.state === 'map') { hudAcc = 0; updateHud(false); }
    const scene = currentScene();
    const gap = scene.mode === 'blank' ? 250 : 33;
    if (ts - lastSend >= gap) sendScene(scene, ts);
  }
  /* ts = the frame time the game clock was advanced to (tick's ts; submit() passes lastTs) */
  function sendScene(scene, ts) {
    lastSend = ts;
    if (DEBUG && (SPEED !== 1 || holdUntil)) scene.k = holdUntil && G.clock >= holdUntil ? 0 : SPEED;   // debug: the worker extrapolates the scene clock at the game's clock scale (held = frozen, speed= = slow motion)
    scene.w = performance.timeOrigin + ts;   // wall-clock stamp of this scene's clock: the worker extrapolates from it, not from when its busy event loop got round to the message (that jittered the clock by up to ~10 ms on a slow phone)
    Rn.post({ type: 'scene', scene: scene });
  }

  function frame(ts) {
    const dt = clamp(lastTs ? (ts - lastTs) / 1000 : 0.016, 0, 0.05);
    lastTs = ts;
    lastFrameWall = performance.now();
    tick(dt, ts);
    requestAnimationFrame(frame);
  }

  // headless / throttled fallback: if rAF is silent for a while, drive the loop from a timer
  setInterval(function () {
    if (document.hidden) return;
    const now = performance.now();
    if (now - lastFrameWall > 400) {
      const dt = clamp(lastTs ? (now - lastTs) / 1000 : 0.05, 0, 0.25);   // timer fires every ~100 ms: a 0.05 cap ran the clock at half speed
      lastTs = now;
      lastFrameWall = now - 300;
      tick(dt, now);
    }
  }, 50);

  // ---- debug / attack preview page (attack-preview.html): restart the correct-answer attack of the open battle with no typing and no waiting for a cast ----
  let atkT0 = 0;   // game clock of the last replayed answer (the combo clock c = G.clock - atkT0)
  /* o = { frac: share of the answer time used (0.1 Siêu tốc, 0.3 Nhanh, 0.55 Tốt, 0.85 Chậm), combo: streak after this hit (1, 3, 5...), el: element id }. Returns the clock of the answer (or -1). */
  function debugReplayAttack(o) {
    const b = G.battle;
    if (!DEBUG || !b || G.state !== 'battle') return -1;
    o = o || {};
    G.timers.length = 0;                          // what the previous attack still had queued
    b.fx.length = 0;
    clearSpeed();
    hideComboUi();
    G.freeze = false; G.pvKeep = true;            // the real afterRound / next cast run; the question timer stands still
    if (!b.pvBig) { b.pvBig = true; b.stats = Object.assign({}, b.stats, { maxHp: b.stats.maxHp * 50 }); }   // the enemy survives many replays
    b.enemyHp = b.ent.hp = b.stats.maxHp; b.shownE = b.enemyHp;
    G.hp = pStats().maxHp; b.shownP = G.hp;
    if (o.el) params.set('el', o.el);
    nextRound(b);
    arriveOrb(b);
    G.timers.length = 0;                          // the cast's own timers (whiz, banner, arrive) are not wanted here
    b.orb.t0 = G.clock - 1.2;
    b.streak = Math.max(0, ((o.combo | 0) || 1) - 1);
    b.input = b.problem.answerText;
    b.tLeft = b.limit * (1 - (o.frac === undefined ? 0.1 : o.frac));
    renderAnswer();
    atkT0 = G.clock;
    resolveRound(b.input);
    return atkT0;
  }

  // ======================================================================
  // 15. Auto scenarios for screenshots (?auto=...)
  // ======================================================================
  function runAuto() {
    dbg('auto scenario', AUTO);
    save.weapons = [Balance.makeWeapon(0, 0, Math.random), Balance.makeWeapon(2, 1, Math.random), Balance.makeWeapon(4, 2, Math.random)];
    save.equippedId = save.weapons[1].id;
    G.hp = pStats().maxHp;
    switch (AUTO) {
      case 'heroselect':
        showHeroSelect(params.get('pick') || 'H23');
        break;
      case 'stageselect':
        showStages();
        break;
      case 'intro':   // &beat=N&at=seconds&hold=1&hero=none: the real intro overlay, jumped to a beat (and frozen with hold=1)
        if (params.get('hero') === 'none') save.hero = null;
        if (DEBUG && params.get('prewarm')) {   // &prewarm=ms: warm the worker's caches first (as the hero-select screen does), then play the intro from its start
          Rn.post({ type: 'introwarm', cast: Intro.castFor(save.hero, castOf('rival').id), star: save.hero });
          setTimeout(function () { playIntro(function () { showTitle(); }); }, parseInt(params.get('prewarm'), 10) || 0);
          break;
        }
        playIntro(function () { showTitle(); });
        if (introCtl) { introCtl.seek(parseInt(params.get('beat') || '0', 10), parseFloat(params.get('at') || '2')); introHold = params.get('hold') === '1'; }
        break;
      case 'cu-reveal':   // Thầy Cú appears: &at=T seconds into the scene, &hold=1 freezes it, &dlg=1 plays the twist dialogue over its last frame (as in the game)
        playCut('cu', function () { if (params.get('dlg') === '1') playStory(Story.cuReveal, function () { endCutHold(); }); });
        if (introCtl) { if (params.get('at')) introCtl.seekAbs(parseFloat(params.get('at'))); introHold = params.get('hold') === '1'; }
        break;
      case 'ending-cut':  // the ending cutscene: &beat=N&at=seconds&hold=1 (frozen); &done=1 = the title screen as it looks after the ending (badge + replay button)
        if (params.get('done') === '1') { save.seen.ending = true; showTitle(); break; }
        playCut('end', function () { showTitle(); });
        if (introCtl) { introCtl.seek(parseInt(params.get('beat') || '0', 10), parseFloat(params.get('at') || '2')); introHold = params.get('hold') === '1'; }
        break;
      case 'overworld':
      case 'overworld-travel': {   // &clear=N marks the first N stages cleared; -travel plays the arrival cutscene of stage N-1 (&at=T skips T s ahead, &hold=1 freezes the map)
        const n = parseInt(params.get('clear') || '0', 10);
        save.cleared = {};
        for (let i = 0; i < n; i++) save.cleared[i] = i % 4 === 1 ? 2 : 3;
        if (DEBUG && params.get('unlock')) save.unlockAll = true;     // &unlock=1: parental unlock-all (world travel without the level gate)
        if (AUTO === 'overworld-travel' && n > 0) owPending = Overworld.plan(n - 1, false, stageUnlocked(n), save.cleared[n - 1]);
        showStages();
        if (DEBUG && params.get('tap')) { const tn = Overworld.LAYOUT[viewWorld].nodes[parseInt(params.get('tap'), 10)]; onOverworldTap(tn.x, tn.y - 34); }   // &tap=K: tap area K
        const adv = parseFloat(params.get('at') || '0');
        for (let t = 0; t < adv; t += 1 / 30) Overworld.update(owState, 1 / 30);
        owEvents();
        renderStages();
        if (DEBUG && params.get('hold')) owHold = true;
        break;
      }
      case 'map':
        beginStage(parseInt(params.get('stage') || '0', 10));
        // debug hooks for chest screenshots: &kill=1 defeats every enemy (chest unlocks), &open=1 also opens the chest
        if (DEBUG && params.get('kill')) {
          G.stage.mobs.forEach(function (m) { m.alive = false; });
          if (G.stage.boss) G.stage.boss.alive = false;
        }
        if (DEBUG && params.get('killmobs')) G.stage.mobs.forEach(function (m) { m.alive = false; });   // unsealed boss (aura) screenshot
        if (DEBUG && params.get('open')) G.stage.chest.open = true;
        break;
      case 'battle':
      case 'battle-wrong':
      case 'battle-dodge':   // like battle-wrong, but the roll is forced to "dodge" (the orb flies straight on, off-screen past the hero)
      case 'battle-intro':   // the battle start as played: &holdt=S freezes the clock S s after the start (the banner stays Story.cast.intro s)
      case 'battle-block':   // forced "block" (shield: the orb dissolves on the shield, the hero stands still)
      case 'battle-counter': // forced "weak" (the orb hits + knocks the hero back + dissolves, then the hero's weak attack)
      case 'battle-hit':   // &combo=N&frac=0.05 : one correct answer with the given streak and time fraction (speed label, combo counter, fx); &holdt=0.4 freezes the clock that long after the hit
      case 'cu': {         // the Thầy Cú fight of stage 39, started directly
        const isCu = AUTO === 'cu';
        beginStage(isCu ? 39 : parseInt(params.get('stage') || '0', 10));
        G.freeze = true;
        G.hp = Math.round(pStats().maxHp * 0.8);
        if (isCu) {
          G.stage.mobs.forEach(function (m) { m.alive = false; m.hp = 0; });
          G.stage.cuPhase = 1;
          G.stage.boss = makeBoss('boss', 'CU');
          startBattle(G.stage.boss);
        } else {
          startBattle(DEBUG && params.get('boss') && G.stage.boss ? G.stage.boss : G.stage.mobs[0]);   // &boss=1 (with a boss stage, e.g. &stage=7): the stage's boss instead of the first mob
        }
        if (AUTO === 'battle-intro') { if (params.get('holdt')) holdUntil = G.clock + parseFloat(params.get('holdt')); break; }   // the real battle start: villain-name banner, then the first cast (&holdt=S freezes S s in)
        // synchronous on purpose: headless screenshots are taken shortly after load
        G.timers.length = 0;
        nextRound(G.battle);
        const orbHold = function () {   // debug: &holdt=S freezes the game clock S seconds after the answer; &orbat=S freezes S seconds after the orb appeared (fx stills)
          if (params.get('orbat') && G.battle.orb) holdUntil = G.battle.orb.t0 + parseFloat(params.get('orbat'));
        };
        const castOn = !!(DEBUG && params.get('cast'));   // &cast=1: the charge + flight play for real (the question opens when the orb arrives); &orbat=S freezes S s after the cast started
        if (!castOn) arriveOrb(G.battle);                 // stills / fps probes: the question is open at once
        if (G.battle.orb && AUTO !== 'battle' && !castOn) G.battle.orb.t0 = G.clock - 1.2;   // as if the question had been on screen a while (fly-in done, spotlight on)
        if (/^battle-(wrong|dodge|block|counter)$/.test(AUTO)) {
          G.battle.input = String(G.battle.problem.answer + 1);
          G.battle.tLeft = G.battle.limit - 9;
          renderAnswer();
          const rnd0 = Math.random, roll = { 'battle-dodge': 0.96, 'battle-block': 0.8, 'battle-counter': 0.1 }[AUTO] || 0.55;
          Math.random = function () { return roll; };   // Balance.resolveWrong: .1 -> "weak" (counter), .55 -> "miss", .8 -> "block" (shield), .96 -> "dodge"
          try { submit(); } finally { Math.random = rnd0; }
          if (params.get('holdt')) holdUntil = G.clock + parseFloat(params.get('holdt'));
        } else if (AUTO === 'battle-hit') {
          G.battle.streak = Math.max(0, parseInt(params.get('combo') || '5', 10) - 1);
          G.battle.input = G.battle.problem.answerText;
          G.battle.tLeft = G.battle.limit * (1 - parseFloat(params.get('frac') || '0.05') * 1) ;
          renderAnswer();
          submit();
          holdUntil = G.clock + (parseFloat(params.get('holdt') || '0.45'));
        } else {
          G.battle.input = '8';
          G.battle.tLeft = G.battle.limit * (DEBUG && params.get('urg') ? clamp(parseFloat(params.get('urg')), 0.01, 1) : 1);   // &urg=0.15: time left (urgency stills)
          renderAnswer();
          orbHold();
        }
        break;
      }
      case 'loot':
        beginStage(5);
        showLoot(Balance.makeWeapon(5, 2, Math.random), 'Rơi ra vũ khí!', function () {});
        break;
      case 'sim':
        if (DEBUG && params.get('simmap')) save.cleared = {};   // first clear -> the arrival cutscene runs
        beginStage(parseInt(params.get('stage') || '0', 10));
        break;
      case 'story':
        showStages();
        playStory(Story.intro, function () {});
        break;
      case 'worldintro':
        showStages();
        playStory(Story.worldIntro[parseInt(params.get('w') || '1', 10)], function () {});
        break;
      case 'promo': {   // Rift Core + promotion flow of a main boss (w=1..5; w=5 includes the ending)
        showStages();
        const w = parseInt(params.get('w') || '1', 10);
        if (w >= 5) { save.shards = [1, 2, 3, 4]; save.rank = 'B'; }
        const steps = [];
        bossRewardSteps(w, steps);
        runSteps(steps.slice(parseInt(params.get('from') || '0', 10)), function () { updateHud(true); });
        break;
      }
      case 'talk': {    // any boss before/after dialog: &boss=doi&part=before
        showStages();
        playStory(Story.bossTalk[params.get('boss') || 'V50'][params.get('part') || 'before'].slice(parseInt(params.get('line') || '0', 10)), function () {});
        break;
      }
      case 'inventory':
        showStages();
        for (let i = 0; i < 6; i++) save.weapons.push(Balance.makeWeapon(i * 2, i % 5, Math.random));
        openInventory();
        break;
      case 'fusion': {   // bag with 5 sample weapons (one per rarity) and fusion mode open, 3 pre-selected; &reveal=1 runs the fusion at once
        showStages();
        const nW = DEBUG ? Math.min(MAX_WEAPONS - save.weapons.length, parseInt(params.get('many') || '5', 10)) : 5;   // &many=19 : a full bag (long list)
        for (let i = 0; i < nW; i++) save.weapons.push(Balance.makeWeapon(8 + i * 2, i % 5, Math.random));
        const selN = DEBUG && params.get('sel') !== null && params.get('sel') !== '' ? Math.max(0, parseInt(params.get('sel'), 10) || 0) : 3;   // &sel=0 selects none (slice(-0) would select all)
        const others = save.weapons.filter(function (w) { return w.id !== save.equippedId; });
        const ids = others.slice(Math.max(0, others.length - selN)).map(function (w) { return w.id; });
        openInventory({ fuse: true, preselect: ids });
        if (DEBUG && params.get('reveal')) {
          const ws = save.weapons.filter(function (w) { return ids.indexOf(w.id) >= 0; });
          const res = Balance.fuse(ws, Math.random, { stage: reachedStage() });
          const rv = params.get('reveal');   // fail | quiz | anything else = success
          const out = (rv === 'fail' || rv === 'quiz') ? null : (res && res.weapon) || Balance.makeWeapon(30, 3, Math.random);
          const qz = rv === 'quiz' ? { weapon: Balance.makeWeapon(30, 3, Math.random), grant: function (w) { save.weapons.push(w); return true; } } : null;
          fusionReveal(ws, out, function () {}, rv === 'fail', qz);
        }
        break;
      }
      default:
        showTitle();
    }
  }


  // ---- ?auto=sim : plays a whole stage by itself (80% correct answers) to exercise the flow ----
  let simAt = 0;
  function simStep() {
    if (G.clock < simAt) return;
    simAt = G.clock + 0.35;
    const top = modalStack[modalStack.length - 1];
    if (top) {
      if (top.name === 'stage-clear') {
        console.log('SIM stage clear ok, stars', save.cleared[G.stage.s], 'level', save.level, 'xp', save.xp);
        simAt = 1e9;
        if (DEBUG && params.get('simmap')) { simAt = 0; params.delete('simmap'); [].slice.call(top.el.querySelectorAll('.btn')).filter(function (b) { return b.textContent.indexOf('🗺') >= 0; })[0].click(); }   // &simmap=1: press the first button ("Đi tiếp trên bản đồ") to run the arrival cutscene
        return;
      }
      const btn = top.el.querySelector('.btn:not(.disabled)');
      if (btn) btn.click();
      return;
    }
    const st = G.stage;
    if (G.state === 'map' && st && !st.done) {
      const p = st.player;
      const m = st.mobs.filter(function (x) { return x.alive; })[0];
      if (m) { p.x = m.x - 30; p.y = m.y; }
      else if (st.boss && st.boss.alive) { p.x = st.boss.x; p.y = st.boss.y + 78; }
      else if (!st.chest.open) { p.x = st.chest.x; p.y = st.chest.y + 20; }
      else { p.x = st.portal.x; p.y = st.portal.y + 10; }
      p.x = clamp(p.x, 20, W - 20);
    } else if (G.state === 'battle' && G.battle && G.battle.phase === 'ask') {
      const b = G.battle;
      b.input = Math.random() < 0.8 ? b.problem.answerText.replace('.', ',') : '999';
      submit();
    }
  }
  // ---- ?debug&mksession=map|battle&stage=N : makes a few "moves" with the real code, writes the session through the real
  //      writer, then reloads into the normal startup (add &autoresume=1 to also press "Chơi tiếp") ----
  function debugMakeSession(kind) {
    const s = parseInt(params.get('stage') || '0', 10);
    if (!hasSave()) { save = autoSave(); persist(); }
    clearSession();
    beginStage(s);
    const st = G.stage;
    st.mobs[0].alive = false;                                 // one mob already defeated
    st.mobs[0].hp = 0;
    st.correct = 3; st.total = 4; st.timeSum = 1.6;
    st.player.x = 300; st.player.y = 420;
    G.hp = Math.round(pStats().maxHp * 0.7);
    if (kind === 'battle') {
      const m = st.mobs[1];
      startBattle(m);
      G.timers.length = 0;
      const b = G.battle;
      b.enemyHp = m.hp = Math.round(b.stats.maxHp * 0.4);
      b.streak = 2; b.round = 3; b.spdSum = 3.1; b.spdN = 2; b.phase = 'ask';
    }
    saveSession();
    dbg('mksession', kind, 'stage', s, 'xp', save.xp, 'lvl', save.level, localStorage.getItem(SESSION_KEY));
    location.replace(location.href.split('?')[0] + '?debug' + (params.get('autoresume') ? '&autoresume=1' : ''));
  }

  // ======================================================================
  // 16. Boot
  // ======================================================================
  function boot() {
    fit();
    window.addEventListener('resize', fit);
    Rn.init();
    // the page may start hidden (background tab). Headless screenshot runs (?auto=) report hidden=true, which would freeze the worker: skip there.
    if (!AUTO || !document.hidden) Rn.post({ type: 'visibility', hidden: document.hidden });
    buildNumpad();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', function (e) { keys.delete(e.code); });
    window.addEventListener('blur', function () { keys.clear(); });
    bindCanvas($('cv'));
    document.addEventListener('pointerdown', function () { Snd.ensure(); }, { once: true });
    if (window.Music) Music.setEnabled(save.music !== false);   // old saves have no save.music: on
    document.addEventListener('visibilitychange', function () {
      Rn.post({ type: 'visibility', hidden: document.hidden });
      if (document.hidden) saveSession();
    });
    window.addEventListener('pagehide', saveSession);
    $('hud-bag').addEventListener('click', function () { if (G.state === 'map' && !modalStack.length) { Snd.play('click'); openInventory(); } });
    $('hud-menu').addEventListener('click', function () { Snd.play('click'); openPause(); });
    $('hud-hint').addEventListener('click', hintChipMap);
    window.addEventListener('error', function (e) { console.error('GAME error', e.message); });
    if (DEBUG) setInterval(function () { dbg('heartbeat clock', G.clock.toFixed(2), 'hidden', document.hidden, 'state', G.state); }, 2000);
    if (DEBUG) window.__game = { G: G, post: function (m) { Rn.post(m); }, setHold: function (t) { holdUntil = t; }, setSpeed: function (x) { SPEED = x > 0 ? x : 1; }, getSpeed: function () { return SPEED; }, replayAttack: debugReplayAttack, cast: CAST, get atkT0() { return atkT0; }, get holdAt() { return holdUntil; }, key: function (k) { typeKey(k); }, get save() { return save; }, startStage: startStage, startBattle: startBattle, prepareStage: prepareStage,
      normalizeSave: normalizeSave, loadSave: loadSave, openChest: openChest, useHint: useHintBattle, MAX_HINTS: MAX_HINTS };   // v5 test hooks (debug only)
    requestAnimationFrame(frame);
    warmBattleText(2500);   // v5.1: the battle label fonts, shaped in idle time on the title / overworld (see warmBattleText)
    if (AUTO) runAuto();
    else if (DEBUG && params.get('mksession')) debugMakeSession(params.get('mksession'));
    else {
      showTitle();
      // debug: &autoresume=1 presses "Chơi tiếp" by itself (proves the resume path reads localStorage)
      if (DEBUG && params.get('autoresume')) { const d = readSession(); if (d) resumeSession(d); }
    }
    if (!(DEBUG && params.has('nowarm'))) warmLayers();   // ?debug&nowarm: measure the cold first stage / first fight
  }

  boot();
})();
