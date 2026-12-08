/* balance.js - window.Balance : every number, formula and loot table of the game.
 *
 * Conventions used by the battle flow (game.js):
 *   - correct answer:  mult = speedMult(sec).mult * (1 + comboBonus(streak)),
 *                      dmg  = damageToEnemy({atk, weaponAtk, def, mult, rng})
 *   - wrong / timeout: w = resolveWrong(rng);  if (w.dealtMult > 0) dmg = damageToEnemy({..., mult: w.dealtMult});
 *                      hit = enemyDamage(s, kind, w.takenMult, rng)
 *   - stage s = (world-1)*8 + (area-1)*4 + (stage-1);  k = s % 8.
 */
(function (global) {
  'use strict';

  // ------------------------------------------------------------------ tunable numbers
  var CFG = {
    maxLevel: 50,
    // v4.2 POWER CURVE: player base stats grow x2.5 across the 10 levels of a world (exponential, not linear):
    //   maxHp(L) = round(hpBase * 2.5^((L-1)/10)),  atk(L) = round(atkBase * 2.5^((L-1)/10))
    hpBase: 50, atkBase: 4, worldMult: 2.5, levelsPerWorld: 10,
    // v4.2: monster HP grows x stageGrowth per stage inside a world; at a world border the effective HP (HP x (100+def)/100)
    // jumps by exactly worldMult, so that a Legend of the last stage hits the next world's first mob like a Magic (3.75 hits).
    // mobHp0 = HP of the first mob of the game (~6 hits for the level-1 player without a weapon).
    mobHp0: 24, stageGrowth: 1.095,
    xpBase: 15, xpPerLevel: 10,
    // v3: hard world gates (level needed to ENTER world 1..5). The level curve ramps from one gate to the next:
    // world 1 goes 1 -> 10, ..., world 5 goes 40 -> 50 (the end of the game).
    worldReq: [1, 10, 20, 30, 40], endLevel: 50,
    // v3: fixed answer time per question
    answerSeconds: 40, answerMin: 16,
    // v4.4: grade 4-5 WORD problems (a sentence, not a pure equation: problem.word from MathGen) get 60 s; everything else keeps 40 s
    answerWordSeconds: 60, answerWordGrade: 4,
    // v3: XP is calibrated for a typical kid whose average XP speed factor is xpAvgSpeed; xpOver = small head start
    // v4.4: xpOver raised for worlds 3-5 (was 1.05/1.03/1.01/0.99/0.99): harder questions there are answered slower (smaller speed
    // XP bonus), so a 70%-accuracy kid arrived AT or just under the gate (39.6/40) and started 10-20% of late W4/W5 stages 1 level under
    // (= x2 enemy damage). The over-level x0.5 band still damps fast kids (they arrive ~1 level above the gate).
    xpAvgSpeed: 1.15, xpOver: [1.07, 1.05, 1.04, 1.05, 1.05],   // per world
    defBase: 5, defPerStage: 1,
    // v2: with a weapon of rarity r (dropped at the same stage) the same mob dies in weaponHits[r] hits
    // v4: 5 rarities Normal..Legend
    weaponHits: [4.5, 3.75, 3.0, 2.25, 1.5],
    // v4.4 difficulty pass: monster HP = mobHp(s) (the weapon ladder's base HP) x hpMult. Was mob 1 / mini 2.9 / boss 3.75: with the speed
    // bonus (x1.3 / x1.6) + combo + the kid's best weapon a mob died in ~2 correct answers and a boss in ~5.5-8. Now mob ~3, mini ~5-8,
    // boss ~8-11 correct answers (real-question sim, 70% and 85% kids). The weapon hits-to-kill ladder (weaponHits) is unchanged:
    // it is defined on mobHp(s), i.e. a Normal weapon still needs 4.5 hits x 1.35 at mult 1.0 = about 4.5 hits at the typical x1.3 speed.
    hpMult: { mob: 1.35, mini: 3.8, boss: 5.25 },
    finalBossHp: 0.8,     // v4.4: stage 39 holds TWO bosses back to back (Lỗi 404, then Thầy Cú with the same stats): each gets 80% of the boss HP
    // enemy damage per wrong answer = expected player maxHp / divisor.  v4.4: was 9 / 7 / 5.5; scaled with the longer fights so the
    // mistakes a kid survives grow with the fight (boss a bit more: the W4 / W5 bosses were a spike for a 70% kid, 81% / 67% stage win).
    // Order kept: a boss still hits harder than a mini boss, a mini boss harder than a mob.
    // v5: the HP potion is gone (no mid-fight heal). User decision: keep enemy damage as before (12 / 10.5 / 9.5); the sim then gives the 70% kid
    // 63-90% on boss stages (losing only restarts the stage, XP and items kept), the 85% kid ~100%.
    dmgDiv: { mob: 12, mini: 10.5, boss: 9.5 },
    // XP: each stage hands out (levels climbed across it) x (xp per level there); shares by fight kind
    xpShare: { mob: 1, mini: 3, boss: 4 },
    xpBandLow: 1, xpBandHigh: 2,       // x2 if L < expected - xpBandLow ; x0.5 if L > expected + xpBandHigh
    // v5: the HP potion is gone. "Thẻ Gợi Ý" (hint card) = Thầy Cú's step-by-step hint for one question (no heal): carried up to hintMax, hintStart at New Game.
    // HP comes back from a level-up (full) and from a stage chest (chestHeal x maxHp, plus a Thẻ Gợi Ý); every stage starts at full HP.
    hintMax: 999, hintStart: 2, chestHeal: 0.3,   // user: no carry limit (999 is only a sanity bound for old/junk saves)
    inventoryMax: 20      // v4: bag size (was 12)
  };

  // v4: 5 rarities (English names, shown by the UI next to the Vietnamese weapon name).
  // chance = base drop chance of rolling THIS rarity (each rarity rolled independently, the highest success wins);
  // fuseMult = factor applied to all chances of a fusion input of this rarity.
  var RARITY = [
    { name: 'Normal', color: '#adb5bd', chance: 0.70, fuseMult: 1.0 },
    { name: 'Magic',  color: '#4dabf7', chance: 0.50, fuseMult: 1.15 },
    { name: 'Rare',   color: '#fcc419', chance: 0.30, fuseMult: 1.3 },
    { name: 'Epic',   color: '#9775fa', chance: 0.10, fuseMult: 1.5 },
    { name: 'Legend', color: '#ff922b', chance: 0.05, fuseMult: 1.8 }
  ];
  var DROP_CAP = 0.95;     // a single rarity roll never exceeds 95%

  var WORLDS = [
    { theme: 'meadow',   dungeon: 'Hang Thạch Nhầy' },
    { theme: 'forest',   dungeon: 'Tháp Phù Thủy' },
    { theme: 'beach',    dungeon: 'Hang Đáy Biển' },
    { theme: 'volcano',  dungeon: 'Lòng Dung Nham' },
    { theme: 'fortress', dungeon: 'Phòng Thí Nghiệm Ngầm' }
  ];

  var WEAPON_TYPES = ['sword', 'wand', 'pencil', 'ruler', 'hammer'];
  // v4: names carry no rarity adjective (the UI shows the rarity label separately); kid / school themed.
  var WEAPON_NAMES = {
    sword:  ['Kiếm Gỗ Tập Sự', 'Kiếm Thước Tròn', 'Kiếm Cà Rốt', 'Kiếm Tẩy Bút', 'Kiếm Cặp Sách'],
    wand:   ['Đũa Phép Phân Số', 'Đũa Phép Ngôi Sao', 'Đũa Phép Kẹo Ngọt', 'Đũa Phép Bảng Cửu Chương', 'Đũa Phép Bút Mực'],
    pencil: ['Bút Chì Thần', 'Bút Chì Cầu Vồng', 'Bút Chì Đáng Yêu', 'Bút Chì Siêu Nhọn', 'Bút Chì Kẻ Sao'],
    ruler:  ['Thước Kẻ Sấm Sét', 'Thước Kẻ Nhảy Múa', 'Thước Dẻo Siêu Dẻo', 'Thước Êke Thần Tốc', 'Thước Kẻ Bảy Màu'],
    hammer: ['Búa Cục Tẩy', 'Búa Bông Gòn', 'Búa Kẹo Dẻo', 'Búa Hộp Bút', 'Búa Tập Vở']
  };

  // loot table of chests (v4: 5 weights Normal..Legend; mob / mini / boss use the RARITY chances instead)
  var LOOT = {
    mobHintChance: 0.20,                                          // a defeated mob drops a Thẻ Gợi Ý 20%
    chest: { hintChance: 0.5, weights: [36, 28, 18, 8, 6] }   // Legend = 6.25% of weapon chests
  };

  // v2: wandering mobs per stage: 2..3 on normal stages, exactly 2 (plus the boss) on mini/boss stages
  function mobRange(s) { return stageInfo(s).kind === 'normal' ? [2, 3] : [2, 2]; }

  // ------------------------------------------------------------------ helpers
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
  function R(rng) { return rng || Math.random; }
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function weightedIndex(weights, rng) {
    var total = 0, i;
    for (i = 0; i < weights.length; i++) { total += weights[i]; }
    var x = R(rng)() * total;
    for (i = 0; i < weights.length; i++) {
      x -= weights[i];
      if (x < 0 && weights[i] > 0) { return i; }
    }
    for (i = weights.length - 1; i >= 0; i--) { if (weights[i] > 0) { return i; } }
    return 0;
  }

  // ------------------------------------------------------------------ stages
  function stageIndex(world, area, stage) { return (world - 1) * 8 + (area - 1) * 4 + (stage - 1); }

  function stageInfo(s) {
    s = clamp(Math.floor(s), 0, 39);
    var world = Math.floor(s / 8) + 1, k = s % 8, area = k < 4 ? 1 : 2, stage = (k % 4) + 1;
    var kind = stage === 4 ? (area === 1 ? 'mini' : 'boss') : 'normal';
    return {
      world: world, area: area, stage: stage, k: k, grade: world,
      theme: WORLDS[world - 1].theme, dungeon: WORLDS[world - 1].dungeon, kind: kind
    };
  }

  // ------------------------------------------------------------------ player
  // Old / odd saves: anything non-numeric -> 1, fractions floored, above the cap -> MAX_LEVEL.
  function clampLevel(level) {
    var L = Math.floor(Number(level));
    return isFinite(L) ? clamp(L, 1, CFG.maxLevel) : (L > 0 ? CFG.maxLevel : 1);
  }
  // v3: level a typical kid has at the START of stage s (s may be 0..40, fractions allowed).
  // Ramps linearly inside each world from its gate to the next gate (world 5: 40 -> 50).
  function levelAt(s) {
    s = clamp(Number(s) || 0, 0, 40);
    var w = Math.min(4, Math.floor(s / 8)), k = s - 8 * w;
    var from = CFG.worldReq[w], to = w < 4 ? CFG.worldReq[w + 1] : CFG.endLevel;
    return from + (to - from) * k / 8;
  }
  // level a stage's monsters are built for (mid-stage position on the curve)
  function expectedLevel(s) { return clamp(Math.floor(levelAt(clamp(Math.floor(Number(s) || 0), 0, 39) + 0.5) + 1e-9), 1, CFG.maxLevel); }
  // v3: level needed to enter a world (1..5): 1, 10, 20, 30, 40
  function worldReq(world) { return CFG.worldReq[clamp(Math.floor(Number(world) || 1), 1, 5) - 1]; }
  // v4.2: exponential growth, x2.5 per 10 levels (L1: 50 HP / 5 atk ... L50: ~4450 HP / ~445 atk)
  function player(level) {
    var L = clampLevel(level), g = Math.pow(CFG.worldMult, (L - 1) / CFG.levelsPerWorld);
    return { maxHp: Math.round(CFG.hpBase * g), atk: Math.max(1, Math.round(CFG.atkBase * g)) };
  }
  function xpToNext(level) { return CFG.xpBase + CFG.xpPerLevel * clampLevel(level); }

  // ------------------------------------------------------------------ weapons
  // v4.2: normal-mob HP at stage s (before def). Inside a world it grows x stageGrowth (1.1) per stage; at a world border the EFFECTIVE
  // HP (HP x (100+def)/100 = the total atk one hit would need) is multiplied by exactly worldMult (2.5), so a Legend dropped at the last
  // stage of world w (1.5 hits there) needs 3.75 hits on the first mob of world w+1 = a Magic of that stage.
  // Cumulative: effective HP at the start of world w = base x (2.5 x 1.1^7)^(w-1). `def` stays a small percentage (5 + 2s):
  // damage = atk x 100/(100+def), a ratio, so scaling it with the world would only cancel the atk growth.
  var HP_TAB = null;
  function defOf(s) { return CFG.defBase + CFG.defPerStage * s; }
  function hpTable() {
    if (HP_TAB) { return HP_TAB; }
    var t = [CFG.mobHp0], s;
    for (s = 1; s < 40; s++) {
      t.push(s % 8 === 0 ? t[s - 1] * CFG.worldMult * (100 + defOf(s - 1)) / (100 + defOf(s)) : t[s - 1] * CFG.stageGrowth);
    }
    return (HP_TAB = t);
  }
  // M(w) = 2.5^(w-1): the world multiplier of the effective power ladder (display / tests; the real HP table also carries the in-world +10%)
  function worldMultiplier(w) { return Math.pow(CFG.worldMult, clamp(Math.floor(Number(w) || 1), 1, 5) - 1); }
  function mobHp(s) { return Math.max(5, Math.round(hpTable()[clamp(Math.floor(Number(s) || 0), 0, 39)])); }
  function clampRarity(r) { r = Math.floor(Number(r)); return isFinite(r) ? clamp(r, 0, RARITY.length - 1) : 0; }
  // Weapon ATK so that the stage's normal mob dies in weaponHits[rarity] hits at the expected level, mult 1.0.
  function weaponAtk(s, rarity) {
    s = clamp(Math.floor(Number(s) || 0), 0, 39);
    var def = CFG.defBase + CFG.defPerStage * s, p = player(expectedLevel(s));
    var total = Math.round(mobHp(s) / CFG.weaponHits[clampRarity(rarity)] * (100 + def) / 100);
    return Math.max(1, total - p.atk);
  }
  // pre-v4.2 weapon atk (linear player: atk 10 + 2.5(L-1), mob = 7 hits unarmed). Only used to guess `s` of very old weapons without `s`.
  function legacyWeaponAtk(s, rarity) {
    var pa = Math.round(10 + 2.5 * (expectedLevel(s) - 1)), def = 5 + 2 * s, hp = Math.max(5, Math.round(7 * pa * 100 / (100 + def)));
    return Math.max(1, Math.ceil(hp / CFG.weaponHits[clampRarity(rarity)] * (100 + def) / 100) - pa);
  }
  function estimateStageLegacy(weapon) {
    var r = clampRarity(weapon && weapon.rarity), atk = Number(weapon && weapon.atk) || 0, best = 0, bd = Infinity, s, d;
    for (s = 0; s < 40; s++) { d = Math.abs(legacyWeaponAtk(s, r) - atk); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  // v4: stage a weapon without `s` most likely dropped at (closest weaponAtk for its rarity).
  function estimateStage(weapon) {
    var r = clampRarity(weapon && weapon.rarity), atk = Number(weapon && weapon.atk) || 0, best = 0, bd = Infinity, s, d;
    for (s = 0; s < 40; s++) { d = Math.abs(weaponAtk(s, r) - atk); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  var weaponCounter = 0;
  function makeWeapon(s, rarity, rng, type) {
    var r = R(rng), tp = WEAPON_TYPES.indexOf(type) >= 0 ? type : WEAPON_TYPES[Math.floor(r() * WEAPON_TYPES.length)];
    var names = WEAPON_NAMES[tp], base = names[Math.floor(r() * names.length)];
    s = clamp(Math.floor(Number(s) || 0), 0, 39); rarity = clampRarity(rarity);
    weaponCounter++;
    return {
      id: 'w' + weaponCounter.toString(36) + Math.floor(r() * 1e9).toString(36),
      s: s,
      type: tp,
      rarity: rarity,
      atk: weaponAtk(s, rarity),
      name: base
    };
  }

  // ------------------------------------------------------------------ monsters
  function mobAvg(s) { var m = mobRange(s); return (m[0] + m[1]) / 2; }

  function monster(s, kind) {
    var info = stageInfo(s), L = expectedLevel(s), p = player(L), def = CFG.defBase + CFG.defPerStage * s;
    var kk = (kind === 'mini' || kind === 'boss') ? kind : 'mob';
    // XP budget of a stage = levels the curve climbs across it x XP per level there (divided by the assumed average speed bonus)
    var budget = (levelAt(s + 1) - levelAt(s)) * (CFG.xpBase + CFG.xpPerLevel * (levelAt(s + 0.5) - 0.5)) * CFG.xpOver[info.world - 1] / CFG.xpAvgSpeed;
    var denom = mobAvg(s) + (info.kind === 'mini' ? CFG.xpShare.mini : 0) + (info.kind === 'boss' ? CFG.xpShare.boss : 0);
    return {
      maxHp: Math.round(mobHp(s) * CFG.hpMult[kk] * (s === 39 && kk === 'boss' ? CFG.finalBossHp : 1)),
      atk: Math.max(1, Math.round(p.maxHp / CFG.dmgDiv[kk])),
      def: def,
      xp: Math.max(1, Math.round(budget / denom * CFG.xpShare[kk]))
    };
  }

  // Recommended level for stage s: what a typical kid reaches by clearing the previous stages once.
  // v3: = floor of the level curve at the start of the stage, so the first stage of a world needs exactly its gate level.
  function recLevel(s) {
    s = clamp(Math.floor(Number(s) || 0), 0, 39);
    return clamp(Math.floor(levelAt(s) + 1e-9), 1, CFG.maxLevel);
  }
  // Under-level penalty. enemyDamage() does NOT apply it: the caller multiplies damage by dmgMult
  // and uses timeLimit as the answer timer.
  function underLevel(s, level) {
    var gap = Math.max(0, recLevel(s) - clampLevel(level));
    // v3: the limit is a fixed 40 s minus 2 s per missing level, never below 16 s (timePenalty = seconds removed).
    var limit = Math.max(CFG.answerMin, CFG.answerSeconds - 2 * gap);
    return { gap: gap, dmgMult: 1 + gap, timePenalty: CFG.answerSeconds - limit, timeLimit: limit };
  }

  // ------------------------------------------------------------------ answer time (per question)
  // v3: FIXED 40 s per question; v4.4: 60 s for a grade 4-5 word problem (problem.word, set by MathGen.generate; MathGen.isWord(text)
  // for a problem object without the flag). Under-level: -2 s per missing level on top, never below 16 s.
  function isWordProblem(problem) {
    if (!problem) { return false; }
    if (typeof problem.word === 'boolean') { return problem.word; }
    var MG = global.MathGen;
    return !!(MG && MG.isWord && MG.isWord(problem.text));
  }
  function answerTime(problem, grade, gap) {
    var base = (Number(grade) >= CFG.answerWordGrade && isWordProblem(problem)) ? CFG.answerWordSeconds : CFG.answerSeconds;
    return Math.max(CFG.answerMin, base - 2 * Math.max(0, gap || 0));
  }

  function difficultyFor(s, kind, rng) {
    var info = stageInfo(s);
    var d = info.k / 7;
    if (kind === 'mini' || kind === 'boss') { return { grade: info.grade, d: clamp(d, 0, 1), boss: true }; }
    d += (R(rng)() * 2 - 1) * 0.04;
    return { grade: info.grade, d: clamp(d, 0, 1), boss: false };
  }

  // ------------------------------------------------------------------ battle rules
  // Speed bonus is relative to the question's own time limit (a 2-step decimal question gets the same
  // "Siêu tốc!" chance as 3 + 4): ≤20% of the limit ×1.6, ≤40% ×1.3, ≤67% ×1.0, else ×0.75.
  // Called without a limit it falls back to the old 15 s scale.
  // v3: XP factor of one answer by its speed tier (mult from speedMult): Siêu tốc 1.5, Nhanh 1.25, Tốt 1.0, Chậm 0.9; wrong answers use 0.9.
  function speedXpMult(speedMultValue) {
    var m = (speedMultValue && typeof speedMultValue === 'object') ? speedMultValue.mult : speedMultValue;
    if (m === undefined || m === null || isNaN(m)) { return 0.9; }
    return m >= 1.6 ? 1.5 : (m >= 1.3 ? 1.25 : (m >= 1 ? 1.0 : 0.9));
  }
  function speedMult(sec, limit) {
    var f = sec / (limit > 0 ? limit : 15);
    if (f <= 0.2) { return { mult: 1.6, label: 'Siêu tốc!' }; }
    if (f <= 0.4) { return { mult: 1.3, label: 'Nhanh!' }; }
    if (f <= 0.67) { return { mult: 1.0, label: 'Tốt!' }; }
    return { mult: 0.75, label: 'Chậm một chút' };
  }
  function comboBonus(streak) { return streak < 3 ? 0 : Math.min(0.3, 0.1 * (streak - 2)); }

  function damageToEnemy(o) {
    var r = R(o.rng)();
    var raw = ((o.atk || 0) + (o.weaponAtk || 0)) * o.mult * 100 / (100 + o.def) * (0.9 + 0.2 * r);
    return Math.max(1, Math.round(raw));
  }

  var WRONG = [
    { outcome: 'weak',  w: 40, takenMult: 1,   dealtMult: 0.25, label: 'Đánh hụt lực…' },
    { outcome: 'miss',  w: 30, takenMult: 1,   dealtMult: 0,    label: 'Trượt!' },
    { outcome: 'block', w: 22, takenMult: 0.3, dealtMult: 0,    label: 'Đỡ được!' },
    { outcome: 'dodge', w: 8,  takenMult: 0,   dealtMult: 0,    label: 'Né được!' }
  ];
  function resolveWrong(rng) {
    var w = WRONG[weightedIndex([40, 30, 22, 8], rng)];
    return { outcome: w.outcome, takenMult: w.takenMult, dealtMult: w.dealtMult, label: w.label };
  }

  function enemyDamage(s, kind, takenMult, rng) {
    if (takenMult <= 0) { return 0; }
    var m = monster(s, kind);
    return Math.max(1, Math.round(m.atk * takenMult * (0.9 + 0.2 * R(rng)())));
  }

  // speedAvg (v3, optional, default 1): the fight's average speedXpMult over its answers.
  function xpReward(s, kind, playerLevel, speedAvg) {
    var base = monster(s, kind).xp, exp = expectedLevel(s), f = 1, L = clampLevel(playerLevel);
    if (L < exp - CFG.xpBandLow) { f = 2; }
    else if (L > exp + CFG.xpBandHigh) { f = 0.5; }
    return Math.max(1, Math.round(base * f * (speedAvg > 0 ? speedAvg : 1)));
  }

  // ------------------------------------------------------------------ loot (v4)
  // Drop-rate factor of a fight from the average fraction of the time limit used by its answers (wrong = 1): fast = more drops.
  function dropSpeedMult(avgFrac) {
    var f = Number(avgFrac);
    return clamp(1.5 - (isFinite(f) ? f : 1), 0.9, 1.5);
  }
  // Rolls EVERY rarity independently with min(0.95, chance x mult); returns the highest success, or -1 for nothing.
  function rollRarity(rng, mult) {
    var rg = R(rng), m = (mult > 0 ? mult : (mult === undefined || mult === null ? 1 : 0)), best = -1, i;
    for (i = 0; i < RARITY.length; i++) {
      if (rg() < Math.min(DROP_CAP, RARITY[i].chance * m)) { best = i; }
    }
    return best;
  }
  // v4.1: direct categorical tables (percent), linearly interpolated, so Legend always stays within 5..10%.
  // mob drop rows (t = 0 slow .. 1 fast): none, Normal, Magic, Rare, Epic, Legend
  var MOB_ROW0 = [10, 35, 27, 17, 6, 5], MOB_ROW1 = [4, 26, 28, 22, 10, 10];
  // fusion success rows (q = 0 .. 1): Normal, Magic, Rare, Epic, Legend; fixed fail chance
  var FUSE_ROW0 = [40, 30, 17, 8, 5], FUSE_ROW1 = [15, 25, 30, 20, 10], FUSE_FAIL = 0.5;
  function lerpRow(a, b, t) { return a.map(function (x, i) { return x + (b[i] - x) * t; }); }
  // mob drop table for a speed mult: returns 6 weights [none, Normal..Legend] (percent)
  function mobDropTable(speedMult) {
    var m = Number(speedMult);
    return lerpRow(MOB_ROW0, MOB_ROW1, clamp(((isFinite(m) ? m : 1) - 1) / 0.5, 0, 1));
  }
  // fusion success table for the inputs' rarities: returns {q, table:[Normal..Legend] percent}
  function fuseTable(rarities) {
    var sum = 0, i;
    for (i = 0; i < rarities.length; i++) { sum += clampRarity(rarities[i]) + 1; }
    var q = clamp(sum / 25, 0, 1);
    return { q: q, table: lerpRow(FUSE_ROW0, FUSE_ROW1, q) };
  }
  // result rarity index -1..4 of one mob roll (-1 = no weapon)
  function rollMobRarity(rng, speedMult) { return weightedIndex(mobDropTable(speedMult), rng) - 1; }
  // mob: weapon from the table (may be nothing) + Thẻ Gợi Ý 20% (out.hint); mini: at least Magic; boss: at least Rare.
  function rollDrop(s, kind, rng, speedMult) {
    var out = {}, rg = R(rng), r = rollMobRarity(rg, (speedMult === undefined || speedMult === null) ? 1 : speedMult);
    var floor = kind === 'mini' ? 1 : (kind === 'boss' ? 2 : -1);
    if (r < floor) { r = floor; }
    if (r >= 0) { out.weapon = makeWeapon(s, r, rg); }
    if (floor < 0 && rg() < LOOT.mobHintChance) { out.hint = true; }
    return out;
  }
  function rollChest(s, rng) {
    var t = LOOT.chest, r = R(rng);
    return r() < t.hintChance ? { hint: true } : { weapon: makeWeapon(s, weightedIndex(t.weights, rng), rng) };
  }
  // v4.1 fusion: 2 or more weapons (no upper limit since v4.3) are consumed (by the caller). FIXED 50% fail; otherwise a rarity from the success table interpolated
  // by q = clamp(sum(rarity+1) / 25, 0, 1) (q saturates at 1 from sum 25, e.g. 5 Legends or 7 Epics; 19 Normals give 0.76). Stage = max of the inputs' s (estimated from atk + rarity if missing); type is random.
  // Returns {weapon: weapon|null, failed: bool, q, perItem: [input rarities]}; for a bad input count {weapon:null, failed:false, invalid:true, q:0, perItem:[]}.
  // v4.4: opts.stage = highest stage the player has reached; the result is made at least at that stage (old low-stage inputs no longer give an outdated weapon).
  function fuse(weapons, rng, opts) {
    if (!weapons || !(weapons.length >= 2)) { return { weapon: null, failed: false, invalid: true, q: 0, perItem: [] }; }
    var rg = R(rng), rar = [], maxS = 0, i, w, sv;
    if (opts && isFinite(Number(opts.stage))) { maxS = clamp(Math.floor(Number(opts.stage)), 0, 39); }
    for (i = 0; i < weapons.length; i++) {
      w = weapons[i]; rar.push(clampRarity(w.rarity));
      sv = (w.s !== undefined && w.s !== null && isFinite(Number(w.s))) ? Number(w.s) : estimateStage(w);
      if (sv > maxS) { maxS = sv; }
    }
    var ft = fuseTable(rar);
    // v4.5: the 50% "fail" branch is now a quiz: game.js asks one question at the reached stage's level; correct -> fuseReward(...) is granted, wrong -> the items are lost
    if (rg() < FUSE_FAIL) { return { weapon: null, failed: true, quiz: true, stage: maxS, q: ft.q, perItem: rar }; }
    return { weapon: makeWeapon(maxS, weightedIndex(ft.table, rg), rg), failed: false, q: ft.q, perItem: rar };
  }
  // v4.5: the weapon for a solved fusion quiz: same stage and success table as fuse(), no fail roll
  function fuseReward(weapons, rng, opts) {
    var rg = R(rng), rar = [], maxS = 0, i, w, sv;
    if (opts && isFinite(Number(opts.stage))) { maxS = clamp(Math.floor(Number(opts.stage)), 0, 39); }
    for (i = 0; i < (weapons || []).length; i++) {
      w = weapons[i]; rar.push(clampRarity(w.rarity));
      sv = (w.s !== undefined && w.s !== null && isFinite(Number(w.s))) ? Number(w.s) : estimateStage(w);
      if (sv > maxS) { maxS = sv; }
    }
    return makeWeapon(maxS, weightedIndex(fuseTable(rar).table, rg), rg);
  }
  // old saves: indices 0..3 (Thường, Hiếm, Sử thi, Huyền thoại) -> 0, 1, 3, 4
  function migrateRarity(oldR) {
    var m = [0, 1, 3, 4], i = Math.floor(Number(oldR));
    return (i >= 0 && i < m.length) ? m[i] : 0;
  }

  function mobCount(s, rng) {
    var m = mobRange(s), lo = m[0], hi = m[1];
    return lo + Math.floor(R(rng)() * (hi - lo + 1));
  }

  // avgTime: average fraction of the time limit used (0..1). Values > 1 are treated as seconds on the old 15 s scale.
  function stars(correct, total, avgTime) {
    var acc = total > 0 ? correct / total : 0;
    var f = avgTime > 1 ? avgTime / 15 : avgTime;
    if (acc >= 0.9 && f <= 0.5) { return 3; }
    return acc >= 0.7 ? 2 : 1;
  }

  // Level a player is bumped to when jumping ahead with "unlock all".
  // v2: recLevel of the chosen world first stage. Such a player owns no weapon; game.js may grant makeWeapon(s, 0).
  // v3: = the gate level of that world (recLevel of its first stage).
  function catchUpLevel(s) { return recLevel(Math.floor(clamp(Math.floor(Number(s) || 0), 0, 39) / 8) * 8); }

  global.Balance = {
    stageIndex: stageIndex, stageInfo: stageInfo,
    expectedLevel: expectedLevel, player: player, xpToNext: xpToNext,
    monster: monster, difficultyFor: difficultyFor,
    speedMult: speedMult, speedXpMult: speedXpMult, worldReq: worldReq, clampLevel: clampLevel, levelAt: levelAt, answerTime: answerTime, comboBonus: comboBonus, damageToEnemy: damageToEnemy,
    resolveWrong: resolveWrong, enemyDamage: enemyDamage, xpReward: xpReward,
    weaponAtk: weaponAtk, makeWeapon: makeWeapon, rollDrop: rollDrop, rollChest: rollChest,
    dropSpeedMult: dropSpeedMult, rollRarity: rollRarity, mobDropTable: mobDropTable, fuseTable: fuseTable, fuse: fuse, fuseReward: fuseReward, migrateRarity: migrateRarity, estimateStage: estimateStage, estimateStageLegacy: estimateStageLegacy, mobHp: mobHp, worldMultiplier: worldMultiplier,
    mobCount: mobCount, recLevel: recLevel, underLevel: underLevel, stars: stars, catchUpLevel: catchUpLevel,
    RARITY: RARITY, rng: mulberry32,
    // extras (not part of the contract, handy for UI/tests)
    CFG: CFG, MAX_LEVEL: CFG.maxLevel, MAX_HINTS: CFG.hintMax, START_HINTS: CFG.hintStart,
    CHEST_HEAL: CFG.chestHeal, MAX_WEAPONS: CFG.inventoryMax
  };
})(window);
