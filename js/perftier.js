/* perftier.js - device speed tier ('high' | 'mid' | 'low') and the frame-rate ladder (60 / 30 / 20 / 15), as PURE functions (no DOM, no storage access).
   One copy runs on the page (game.js: cache in localStorage, URL override, weak hardware prior) and one inside the render worker
   (the worker source is prefixed with  const PerfTier = (PERF_TIER_MAKE.toString())();  and RENDER_WORKER_MAIN uses it for the governor).
   Units: "cost" = steady drawing time of one frame in ms on this device (EMA kept by the worker); "score" = the worker's start-up micro benchmark,
   in the same ms units (median time of one synthetic battle-like frame at the real backing size).
   Tier -> start FPS: high 60, mid 30, low 30 (low draws lighter effects to hold it). The governor still drops / raises the rate from the REAL cost, so a wrong first guess fixes itself. */
function PERF_TIER_MAKE() {
  'use strict';
  const T = {
    VERSION: 1,
    KEY: 'mathrpg.tier.v1',
    TIERS: ['low', 'mid', 'high'],
    SCORE_HIGH: 6.5,     // score below this = high (60 FPS capable); above SCORE_LOW = low; in between = mid
    SCORE_LOW: 13,
    DOWN20: 27,          // 30 -> 20 only above this steady cost (ms): a 33 ms slot still holds a ~25 ms frame; 20 / 15 are emergency steps (thermal throttling, a really slow device)
    DOWN15: 34,          // 20 -> 15 above this
    UP30: 22,            // 20 -> 30 again below this
    UP20: 30,            // 15 -> 20 again below this
    BAND: 0.15,          // +-15 % around a threshold the weak hardware prior may tip
    MAX_AGE_MS: 60 * 24 * 3600 * 1000,   // a cached tier older than 60 days is only a start value: the benchmark runs again
    FPS_UP60: 6,         // 30 -> 60 only while the steady cost stays below this (ms) ...
    FPS_DOWN60: 15,      // ... and 60 -> 30 once it stays above this (the mean frame no longer fits a 16.7 ms slot) for HOT_FRAMES (hysteresis: no 60 <-> 30 flapping)
    HOT_FRAMES: 30,      // frames in a row above FPS_DOWN60 before 60 is left (a lone hitch, or the ~0.3 s impact burst of an attack, is ignored)
    SLOW_FRAMES: 20,     // frames in a row over DOWN20 before 30 -> 20 / 20 -> 15 (no dip to 20 FPS for one heavy hit)
    CALM_FRAMES: 45,     // frames in a row below FPS_UP60 (and without page back-pressure) before 60 is allowed
    LOCK60_MS: 10000,    // after dropping out of 60 it is not tried again for this long
    BP_UP: 0.02,         // bitmap mode: share of recent frames skipped because the page had not shown the previous 2 yet; 60 needs less than this ...
    BP_DOWN: 0.2,        // ... and 60 is left when it stays above this (a page that is persistently behind; a one-off stall of a few frames is not)
    BP_FRAMES: 30,       // frames in a row above BP_DOWN
    // attack / cast windows (boost to 60): the correct-answer attack (orb.out 'hit', HIT_WIN s) and the skill-orb cast (charge + flight + 0.15 s) run at 60 on EVERY tier while
    // their frames fit a 16.7 ms slot; they fall back to the tier's cap (30) for the rest of the window when they do not. The cap itself is not touched.
    // the correct-answer attack timeline (ONE constant shared by game.js and the render worker): s after the answer at which the lunge fx starts = the end of the "gong suc" HOLD
    // after the up-swing (0.14-0.36). The hit lands 0.36 s later (COMBO_LUNGE + 0.36); the round ends at hit + 1.3 s. Tune the hold here only.
    COMBO_LUNGE: 0.86,
    HIT_WIN: 0.86 + 0.36 + 1.32,   // s after the correct answer: the combo, hold, dash, impact, rebound and the floating texts (hit + 1.3 s = afterRound); the next cast then has its own window
    CAST_TAIL: 0.15,     // s after the orb has arrived that still count as the cast window (its settle)
    BOOST_FIT: 12,       // try the boost only when the expected mean frame of the window is below this (ms)
    BOOST_RATIO: 1,      // expected window frame = steady cost x this, until a window of that kind has been measured (optimistic on purpose: a boost that does not fit is dropped after BOOST_N frames)
    BOOST_ABORT: 19,     // a running boost ends when the mean of the last BOOST_N frames is above this (ms): beyond ~1.15 slots most frames miss a 16.7 ms slot and a steady 30 looks better than 17 / 33 ms judder (below it a 60 cap is never worse than 30)
    BOOST_N: 8,
    BOOST_MIN: 6,        // a window needs this many frames before its mean is trusted
    BOOST_BP: 12,        // ... or when the page has stayed behind (back-pressure, bitmap mode) for this many frames
    BOOST_COOL_MS: 1500, // after an abort: no new boost for this long (the measured window mean, not this, keeps a really slow device out)
    // the attack ('hit') window keeps ONE rate from its first frame to its last: a 60 -> 30 switch in the middle lands on the chop / impact (the costliest frames) and reads as a hitch.
    // So it is decided at the window start from the PEAK of the last attack window (mean of its slowest 20 % frames = the impact burst), and inside the window only a boost whose
    // frames already miss most 16.7 ms slots (mean > BOOST_ABORT_HIT: the cadence is ~30 already, the switch is invisible) or page back-pressure ends it.
    HIT_PEAK: 16,        // boost an attack window only when the impact frames of the last one fitted a 16.7 ms slot
    HIT_RATIO: 1.6,      // no attack measured yet: impact frame ~= steady cost x this (the dash / chop / impact burst costs ~1.6x a calm frame)
    BOOST_ABORT_HIT: 22
  };
  const rank = t => T.TIERS.indexOf(t);

  /** '?tier=low|mid|high' (any other value: no override) */
  T.parseOverride = function (search) {
    const m = /[?&]tier=([a-z]+)/i.exec(String(search || ''));
    const v = m ? m[1].toLowerCase() : '';
    return rank(v) >= 0 ? v : '';
  };

  /** weak hint from the hardware numbers: +1 looks strong, -1 looks weak, 0 unknown / average. NEVER decides alone (see classify) */
  T.prior = function (hw) {
    const c = hw && +hw.cores > 0 ? +hw.cores : 0, m = hw && +hw.mem > 0 ? +hw.mem : 0;
    if ((c && c <= 4) || (m && m <= 2)) return -1;
    if (c >= 8 && (!m || m >= 4)) return 1;
    return 0;
  };

  /** benchmark score (ms) -> tier; the prior only breaks ties inside +-BAND of a threshold */
  T.classify = function (score, prior) {
    if (!(score > 0)) return 'mid';   // no usable measurement
    const p = prior | 0, b = T.BAND;
    if (score < T.SCORE_HIGH * (1 - b)) return 'high';
    if (score < T.SCORE_HIGH * (1 + b)) return p > 0 ? 'high' : 'mid';
    if (score < T.SCORE_LOW * (1 - b)) return 'mid';
    if (score < T.SCORE_LOW * (1 + b)) return p < 0 ? 'low' : 'mid';
    return 'low';
  };

  T.startFps = tier => (tier === 'high' ? 60 : 30);   // every tier aims at >= 30 (low gets lighter effects instead); 20 / 15 are only the governor's emergency steps

  /** stored text -> { tier, score, cost, fresh } or null. fresh = recent AND the same backing size (otherwise the benchmark runs again) */
  T.parseStore = function (raw, px, now) {
    let o = null;
    try { o = JSON.parse(raw); } catch (e) { return null; }
    if (!o || o.v !== T.VERSION || rank(o.tier) < 0) return null;
    const fresh = now - (o.at || 0) < T.MAX_AGE_MS && !(px > 0 && o.px > 0 && Math.abs(o.px - px) / o.px > 0.35);
    return { tier: o.tier, score: +o.score || 0, cost: +o.cost || 0, fresh: !!fresh };
  };
  T.makeStore = function (tier, score, cost, px, now) {
    return JSON.stringify({ v: T.VERSION, tier: tier, score: Math.round(score * 10) / 10 || 0, cost: Math.round(cost * 10) / 10 || 0, px: px | 0, at: now });
  };

  /** the tier to start with: override > fresh cache > (stale cache | mid) until the benchmark has run.  Returns { tier, bench, src } (bench = run the benchmark) */
  T.startTier = function (override, cached) {
    if (override) return { tier: override, bench: false, src: 'url' };
    if (cached && cached.fresh) return { tier: cached.tier, bench: false, src: 'cache' };
    return { tier: cached ? cached.tier : 'mid', bench: true, src: cached ? 'stale' : 'default' };
  };

  /** every ~30 s of play: win = { cost: mean steady frame ms, n: frames }.  Demote quickly, promote only on clear evidence. */
  T.refine = function (tier, win) {
    if (!win || !(win.n >= 200) || !(win.cost > 0)) return tier;
    const c = win.cost;
    if (tier === 'high' && c > 9) return 'mid';
    if (tier === 'mid' && c > 24) return 'low';
    if (tier === 'low' && c < 9) return 'mid';
    if (tier === 'mid' && c < 4) return 'high';
    return tier;
  };

  /** the governor ladder. fps = current cap, cost = steady-cost EMA (ms), o = { tier, calm (>= CALM_FRAMES calm frames), hot (frames in a row above FPS_DOWN60), slowN (frames in a row above DOWN20; undefined = no wait), bpHot (frames in a row above BP_DOWN), bp (back-pressure share), lock (60 locked out) } */
  T.nextFps = function (fps, cost, o) {
    const tgt = cost > T.DOWN15 ? 15 : cost > T.DOWN20 ? 20 : 30;
    if (fps === 60) return (cost > T.FPS_DOWN60 && o.hot >= T.HOT_FRAMES) || (o.bp > T.BP_DOWN && o.bpHot >= T.BP_FRAMES) ? tgt : 60;   // tgt: 30, or lower when the device is really slow; a single hitch does not count
    if (tgt < fps) return o.slowN === undefined || o.slowN >= T.SLOW_FRAMES ? tgt : fps;   // slower once the cost has stayed over the step for SLOW_FRAMES frames (the ~0.3 s impact burst of an attack is not a slow device) ...
    if (tgt > fps && cost < (fps === 15 ? T.UP20 : T.UP30)) return tgt;           // ... faster only when clearly fast again (no 15 <-> 20 flapping)
    if (fps === 30 && o.tier === 'high' && o.calm && !o.lock && cost < T.FPS_UP60 && !(o.bp > T.BP_UP)) return 60;
    return fps;
  };

  /** which boost window a battle frame is in: 'hit' (correct answer: orb.out.kind 'hit', t s on the scene clock), 'cast' (the orb is being charged / flying in), or '' */
  T.boostKind = function (orb, t) {
    if (!orb || !(orb.t0 >= 0)) return '';
    const o = orb.out;
    if (o) return o.kind === 'hit' && t - o.t0 >= -0.02 && t - o.t0 < T.HIT_WIN ? 'hit' : '';
    const chg = orb.chg === undefined ? 0.3 : orb.chg, fl = orb.fly === undefined ? 0.5 : orb.fly, u = t - orb.t0;
    return u >= 0 && u < chg + fl + T.CAST_TAIL ? 'cast' : '';
  };
  T.boostNew = function () { return { kind: '', on: false, hold: false, cap: 30, n: 0, sum: 0, ring: [], all: [], cool: 0, est: { cast: 0, hit: 0 }, pk: { cast: 0, hit: 0 }, boosts: 0, aborts: 0 }; };
  /** mean of the slowest 20 % of a window's frames (its burst: the dash / chop / impact of an attack) */
  T.peakOf = function (a) {
    if (!a || !a.length) return 0;
    const s = a.slice().sort((p, q) => q - p), n = Math.max(1, Math.round(s.length * 0.2));
    let m = 0; for (let i = 0; i < n; i++) m += s[i];
    return m / n;
  };
  /** Called once per drawn frame; returns the FPS for the NEXT frame.  st = boostNew();  o = { kind (boostKind), base (the governor's cap), cost (steady-cost EMA, ms),
      dt (this frame's ms without cache builds), now (ms), bpHot (frames in a row above BP_DOWN) }.
      A window starts boosted (60) when its expected mean frame fits (measured mean of the previous window of that kind, else cost x BOOST_RATIO); otherwise it is held at min(base, 30)
      (a base of 60 drops to 30 for the window only: no lock-out, the governor is untouched).  A boost that turns out too slow (mean of the last BOOST_N frames > BOOST_ABORT, or the page
      stays behind) falls back to min(base, 30) for the rest of the window and is not tried again for BOOST_COOL_MS. */
  T.boostStep = function (st, o) {
    if (o.kind !== st.kind) {   // a window ended and / or another started
      if (st.kind && st.n >= T.BOOST_MIN) {
        const m = st.sum / st.n, pk = T.peakOf(st.all);
        st.est[st.kind] = st.est[st.kind] > 0 ? 0.5 * st.est[st.kind] + 0.5 * m : m;
        st.pk[st.kind] = st.pk[st.kind] > 0 ? 0.5 * st.pk[st.kind] + 0.5 * pk : pk;
      }
      st.kind = o.kind; st.n = 0; st.sum = 0; st.ring.length = 0; st.all.length = 0; st.on = false; st.hold = false;
      if (o.kind) {
        const hit = o.kind === 'hit';
        const est = st.est[o.kind] > 0 ? st.est[o.kind] : o.base >= 60 ? 0 : o.cost * (hit ? T.HIT_RATIO : T.BOOST_RATIO);   // (a cap of 60 was already judged fine by the governor: try it until a window of that kind says otherwise)
        const peakOk = !hit || !(st.pk.hit > 0) || st.pk.hit < T.HIT_PEAK;   // attack: its impact frames must fit a 60 slot too, or the whole window runs at 30
        if ((o.base >= 60 || o.now >= st.cool) && peakOk && est < (o.base >= 60 ? T.BOOST_ABORT : T.BOOST_FIT)) { st.on = true; st.boosts++; }   // (a cap of 60 keeps 60 up to the abort limit: it is never worse than 30 there; the cool-down after an aborted hit never holds the next, cheaper cast window below a 60 cap)
        else { st.hold = true; st.cap = Math.min(o.base, 30); }   // (the held rate is fixed for the window: a governor step inside it waits for its end)
      }
    } else if (o.kind && o.dt > 0) {
      st.n++; st.sum += o.dt; st.ring.push(o.dt); if (st.ring.length > T.BOOST_N) st.ring.shift();
      if (st.all.length < 400) st.all.push(o.dt);
      if (st.on) {
        let m = 0; for (let i = 0; i < st.ring.length; i++) m += st.ring[i]; m /= st.ring.length;
        if ((st.ring.length >= T.BOOST_N && m > (o.kind === 'hit' ? T.BOOST_ABORT_HIT : T.BOOST_ABORT)) || o.bpHot >= T.BOOST_BP) { st.on = false; st.hold = true; st.cap = Math.min(o.base, 30); st.cool = o.now + T.BOOST_COOL_MS; st.aborts++; }
      }
    }
    return st.on ? 60 : st.hold ? st.cap : o.base;
  };
  return T;
}
const PerfTier = PERF_TIER_MAKE();
