/* TEMPORARY STUB for js/balance.js (owner C testing only) */
(function () {
  'use strict';
  console.log('STUB IN USE: balance.js');

  const RARITY = [
    { name: 'Thường', color: '#868e96' },
    { name: 'Hiếm', color: '#1c7ed6' },
    { name: 'Sử thi', color: '#7048e8' },
    { name: 'Huyền thoại', color: '#f08c00' }
  ];
  const TYPES = ['sword', 'wand', 'pencil', 'ruler', 'hammer'];
  const TYPE_NAMES = {
    sword: 'Kiếm Gỗ', wand: 'Đũa Phép', pencil: 'Bút Chì', ruler: 'Thước Kẻ', hammer: 'Búa Cục Tẩy'
  };
  const ADJ = ['Tập Sự', 'Lấp Lánh', 'Thần Kỳ', 'Huyền Thoại'];
  const THEMES = ['meadow', 'forest', 'beach', 'volcano', 'fortress'];
  let wid = 1;

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function between(r, a, b) { return a + (b - a) * r(); }
  function pickWeighted(weights, r) {
    const sum = weights.reduce(function (x, y) { return x + y; }, 0);
    let v = r() * sum;
    for (let i = 0; i < weights.length; i++) {
      v -= weights[i];
      if (v < 0) return i;
    }
    return weights.length - 1;
  }

  const B = {
    RARITY: RARITY,
    rng: rng,
    stageIndex: function (w, a, s) { return (w - 1) * 8 + (a - 1) * 4 + (s - 1); },
    stageInfo: function (s) {
      const k = s % 8;
      const world = Math.floor(s / 8) + 1;
      return {
        world: world, area: Math.floor(k / 4) + 1, stage: (k % 4) + 1, k: k, grade: world,
        theme: THEMES[world - 1], dungeon: k >= 4,
        kind: k === 3 ? 'mini' : (k === 7 ? 'boss' : 'normal')
      };
    },
    expectedLevel: function (s) { return 1 + Math.round(0.6 * s); },
    player: function (L) { return { maxHp: 50 + 8 * (L - 1), atk: 10 + 2 * (L - 1) }; },
    xpToNext: function (L) { return 15 + 10 * L; },
    weaponAtk: function (s, rarity) {
      return Math.round((3 + 0.8 * s) * [1, 1.6, 2.4, 3.5][rarity]);
    },
    monster: function (s, kind) {
      const k = s % 8;
      const p = B.player(B.expectedLevel(s));
      const def = 5 + 2 * s;
      const dmg = (p.atk + B.weaponAtk(s, 0)) * 1.15 * 100 / (100 + def);
      const hits = kind === 'boss' ? 9 : (kind === 'mini' ? 6 : 3 + k / 7);
      const div = kind === 'boss' ? 4 : (kind === 'mini' ? 5 : 6);
      return {
        maxHp: Math.round(dmg * hits), atk: Math.round(p.maxHp / div), def: def,
        xp: Math.round((8 + 3 * s) * (kind === 'boss' ? 4 : (kind === 'mini' ? 2.5 : 1)))
      };
    },
    difficultyFor: function (s, kind) {
      const k = s % 8;
      const d = Math.max(0, Math.min(1, k / 7 + (Math.random() - 0.5) * 0.08));
      return { grade: Math.floor(s / 8) + 1, d: d, boss: kind !== 'mob' };
    },
    speedMult: function (sec) {
      if (sec <= 3) return { mult: 1.6, label: 'Siêu tốc!' };
      if (sec <= 6) return { mult: 1.3, label: 'Nhanh!' };
      if (sec <= 10) return { mult: 1.0, label: 'Tốt!' };
      return { mult: 0.75, label: 'Chậm một chút' };
    },
    comboBonus: function (streak) { return Math.max(0, Math.min(0.3, (streak - 2) * 0.1)); },
    damageToEnemy: function (o) {
      const r = o.rng || Math.random;
      return Math.max(1, Math.round((o.atk + o.weaponAtk) * o.mult * 100 / (100 + o.def) * between(r, 0.9, 1.1)));
    },
    resolveWrong: function (r) {
      r = r || Math.random;
      const i = pickWeighted([40, 30, 22, 8], r);
      return [
        { outcome: 'weak', takenMult: 1, dealtMult: 0.25, label: 'Đánh hụt lực…' },
        { outcome: 'miss', takenMult: 1, dealtMult: 0, label: 'Trượt!' },
        { outcome: 'block', takenMult: 0.3, dealtMult: 0, label: 'Đỡ được!' },
        { outcome: 'dodge', takenMult: 0, dealtMult: 0, label: 'Né được!' }
      ][i];
    },
    enemyDamage: function (s, kind, takenMult, r) {
      const m = B.monster(s, kind);
      return Math.round(m.atk * takenMult * between(r || Math.random, 0.9, 1.1));
    },
    xpReward: function (s, kind, level) {
      const exp = B.expectedLevel(s);
      let x = B.monster(s, kind).xp;
      if (level < exp - 1) x *= 2;
      if (level > exp + 2) x *= 0.5;
      return Math.round(x);
    },
    makeWeapon: function (s, rarity, r) {
      r = r || Math.random;
      const type = TYPES[Math.floor(r() * TYPES.length)];
      return {
        id: 'w' + (wid++) + '_' + Math.floor(r() * 1e6), type: type, rarity: rarity,
        atk: B.weaponAtk(s, rarity), name: TYPE_NAMES[type] + ' ' + ADJ[rarity]
      };
    },
    rollDrop: function (s, kind, r) {
      r = r || Math.random;
      if (kind === 'mob') {
        const out = {};
        if (r() < 0.3) out.weapon = B.makeWeapon(s, pickWeighted([72, 21, 6, 1], r), r);
        if (r() < 0.2) out.potion = true;
        return out;
      }
      if (kind === 'mini') return { weapon: B.makeWeapon(s, 1 + pickWeighted([55, 35, 10], r), r) };
      return { weapon: B.makeWeapon(s, 2 + pickWeighted([65, 35], r), r) };
    },
    rollChest: function (s, r) {
      r = r || Math.random;
      if (r() < 0.5) return { potion: true };
      return { weapon: B.makeWeapon(s, pickWeighted([50, 35, 13, 2], r), r) };
    },
    mobCount: function (s, r) {
      const k = s % 8;
      return 2 + Math.floor((r || Math.random)() * 2);
    },
    stars: function (correct, total, avg) {
      const acc = total ? correct / total : 1;
      if (acc >= 0.9 && avg <= 7) return 3;
      if (acc >= 0.7) return 2;
      return 1;
    },
    catchUpLevel: function (s) { return Math.max(1, B.expectedLevel(s) - 1); },
    recLevel: function (s) { return B.expectedLevel(s); },
    underLevel: function (s, level) {
      const gap = Math.max(0, B.recLevel(s) - level);
      return { gap: gap, dmgMult: 1 + gap, timeLimit: Math.max(5, 15 - 2 * gap) };
    }
  };

  window.Balance = B;
})();
