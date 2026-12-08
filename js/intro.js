/* intro.js - window.Intro: the story-intro cutscene ("Vương Quốc Số" before the first stage). Click-driven stop-motion beats.
   - BEATS: 8 beats (4-8 s each) = subtitle lines + narration file. The art is drawn by the render worker (scene mode 'intro', drawIntro in
     render-worker.js) as a pure function of (beat, t); nothing is stored here but the clock.
   - Logic (pure, no DOM; runs in tests.html): create / update / next / skip / takeEvents / scene, plus the save flag helpers
     (shouldAutoPlay / markSeen / migrate: old saves count as "seen", only a New Game plays it automatically).
   - UI (DOM): play(opts) mounts the overlay (big subtitles, tap = next beat, "Bỏ qua" button, progress dots, optional narration <audio>) and
     returns a controller that game.js ticks. It never touches the canvas and never replaces music.js (it only asks Music for the overworld tune).
   Beat flow: a beat plays for `dur` s (the art keeps idling after that), is held HOLD s more (longer while its narration is still playing) and then
   the next beat starts by itself, so a child who does not tap still sees the whole story. A tap starts the next beat at once (the first TAP_GUARD s
   of a beat ignore taps so a double tap does not skip two beats). After the last beat the intro ends by itself (or on a tap). */
(function () {
  'use strict';

  const HOLD = 1.0;          // idle seconds after `dur` before the next beat starts by itself
  const VOICE_WAIT = 2.5;    // ...but never later than this many seconds after `dur` while the narration is still talking
  const LAST_HOLD = 6.0;     // the title card stays this long after `dur` (a tap ends it earlier)
  const TAP_GUARD = 0.4;     // taps in the first seconds of a beat are ignored
  const FADE = 0.3;          // paper fade-in at the start of every beat (drawn by the worker)
  const VOICE_DIR = 'assets/voice/';

  /* say = what the mp3 says (tools/make_intro_voice.py has the same texts); voiceDur = its length in seconds (bytes * 8 / 48000) */
  const BEATS = [
    { id: 'kingdom', dur: 6.5, voice: 'intro-0.mp3', voiceDur: 5.78, lines: ['Đây là Vương Quốc Số.', 'Ngọc Số giữ cho các con số luôn đúng.'],
      say: 'Đây là Vương Quốc Số. Ngọc Số giữ cho các con số luôn đúng.' },
    { id: 'steal', dur: 6.2, voice: 'intro-1.mp3', voiceDur: 4.90, lines: ['Liên Minh Phản Diện cướp Ngọc Số', 'và đập vỡ nó thành 5 mảnh!'],
      say: 'Liên Minh Phản Diện cướp Ngọc Số, và đập vỡ nó thành năm mảnh!' },
    { id: 'monsters', dur: 7.0, voice: 'intro-2.mp3', voiceDur: 6.19, lines: ['Quái Lỗi chui ra từ phép tính SAI.', 'Chúng làm các con số hỏng hết!'],
      say: 'Quái Lỗi chui ra từ những phép tính sai! Chúng làm các con số hỏng hết!' },
    { id: 'lords', dur: 7.2, voice: 'intro-3.mp3', voiceDur: 6.43, lines: ['Năm tên trùm giữ năm mảnh Ngọc Số.', 'Gom đủ, Ngọc Số sẽ lành lại.'],
      say: 'Năm tên trùm giữ năm mảnh Ngọc Số. Gom đủ, Ngọc Số sẽ lành lại.' },
    { id: 'chaos', dur: 7.0, voice: 'intro-4.mp3', voiceDur: 5.71, lines: ['Mất Ngọc Số, các con số rối tung!', 'Một cộng một thành năm!'],
      say: 'Mất Ngọc Số, các con số rối tung! Một cộng một thành năm!' },
    { id: 'owl', dur: 7.0, voice: 'intro-5.mp3', voiceDur: 6.19, lines: ['Thầy Cú gọi: Cần một Chiến Binh Số!', 'Ai giỏi toán sẽ cứu Vương Quốc?'],
      say: 'Thầy Cú gọi: Cần một Chiến Binh Số! Ai giỏi toán sẽ cứu Vương Quốc?' },
    { id: 'setoff', dur: 6.0, voice: 'intro-6.mp3', voiceDur: 4.92, lines: ['Đánh bại Quái Lỗi và năm tên trùm,', 'lấy lại 5 mảnh Ngọc Số!'],
      say: 'Đánh bại Quái Lỗi và năm tên trùm, lấy lại năm mảnh Ngọc Số!' },
    { id: 'title', dur: 5.0, voice: 'intro-7.mp3', voiceDur: 3.07, lines: ['Lên đường nào, Chiến Binh Số!'],
      say: 'Lên đường nào, Chiến Binh Số!' }
  ];

  /* ---- two more short scenes on the same engine (the art is the worker's 'intro' mode with scene.intro.kind = 'cu' | 'end') ----
     'cu'  = Thầy Cú appears, right after Lỗi 404 is beaten and BEFORE the twist dialogue (~5.6 s, one continuous timeline: the worker draws it from T0 + t,
             so every beat starts exactly where the last one ended; no narration, no subtitles; a tap or "Bỏ qua" skips all of it). `sfx` = [seconds into the beat, Snd name].
     'end' = the ending cutscene after Thầy Cú and the ending dialogues: 5 beats, short subtitles, no narration. The last beat is the "HẾT" card: it stays until
             the one button "Về màn hình chính" is pressed (a tap does nothing there; Escape / the Android BACK = the same button). "Bỏ qua" jumps to that card. */
  const CU_BEATS = [
    { id: 'dark', dur: 1.0, lines: [], sfx: [[0.02, 'cuDark']] },
    { id: 'feathers', dur: 1.4, lines: [], sfx: [[0.1, 'cuWhoosh'], [1.1, 'cuLand']] },
    { id: 'glint', dur: 1.2, lines: [], sfx: [[0.55, 'cuGleam']] },
    { id: 'reveal', dur: 1.2, lines: [], sfx: [[0.0, 'cuSting']] },
    { id: 'hold', dur: 0.8, lines: [], sfx: [] }
  ];
  const END_BEATS = [
    { id: 'gem', dur: 6.0, lines: ['Năm mảnh Ngọc Số bay về,', 'ghép lại thành một viên ngọc!'], sfx: [[0.3, 'gemFly'], [2.7, 'gemJoin']] },
    { id: 'color', dur: 6.0, lines: ['Ánh sáng lan khắp Vương Quốc,', 'màu sắc trở về năm vùng đất.'], sfx: [[0.1, 'colorWave']] },
    { id: 'party', dur: 6.0, lines: ['Chiến Binh Số, bạn bè và Thầy Cú', 'cùng nhau ăn mừng!'], sfx: [[0.3, 'levelup']] },
    { id: 'legend', dur: 5.0, lines: ['Danh hiệu Chiến Binh Huyền Thoại', 'thuộc về bạn!'], sfx: [[0.35, 'chest']] },
    { id: 'card', dur: 3.0, lines: ['Chúc mừng bạn đã hoàn thành', 'Vương Quốc Số Học!'], sfx: [[0.15, 'win']] }
  ];
  /* hold = idle seconds after `dur` before the next beat starts by itself; lastHold = the same after the last beat (1e9 = never: a button ends it);
     carry = the time that overshot a beat is carried into the next one (continuous art); tapSkips = a tap ends the whole scene; guard = taps ignored this long */
  const SCENES = {
    intro: { beats: BEATS, hold: HOLD, lastHold: LAST_HOLD, voice: true, dots: true, hint: true },
    cu: { beats: CU_BEATS, hold: 0, lastHold: 0, carry: true, tapSkips: true, guard: 0.7 },
    end: { beats: END_BEATS, hold: HOLD, lastHold: 1e9, skipToLast: true, dots: true, hint: true, button: 'Về màn hình chính' }
  };
  const sceneOf = function (st) { return SCENES[st.kind] || SCENES.intro; };
  /* seconds from the start of the scene to the start of beat b (only exact for scenes with hold 0: 'cu') */
  function startOf(kind, b) {
    const s = SCENES[kind] || SCENES.intro;
    let t = 0;
    for (let i = 0; i < b && i < s.beats.length; i++) t += s.beats[i].dur + s.hold;
    return t;
  }

  /* the kids shown in the story: the player's hero first (it stars in the last beats), then friends. No hero yet (replay from a fresh title) = 4 friends. */
  const FRIENDS = ['H01', 'H02', 'H03', 'H05', 'H06'];
  function castFor(hero, rival) {
    const out = [];
    if (hero && /^H\d\d$/.test(hero)) out.push(hero);
    if (rival && /^H\d\d$/.test(rival) && out.indexOf(rival) < 0) out.push(rival);   // the save's rival is one of the friends shown
    for (let i = 0; i < FRIENDS.length && out.length < 4; i++) if (out.indexOf(FRIENDS[i]) < 0) out.push(FRIENDS[i]);
    return out;
  }

  function beatEnd(st, b) { const s = sceneOf(st); return b === s.beats.length - 1 ? s.beats[b].dur + s.lastHold : s.beats[b].dur + s.hold; }

  /* st: { kind ('intro' | 'cu' | 'end'), beat, t (s since this beat started), hero, cast, done, skipped, voiceBusy (UI sets it while the narration plays), events } */
  function create(hero, rival, kind) {
    return { kind: SCENES[kind] ? kind : 'intro', beat: 0, t: 0, hero: hero || null, cast: castFor(hero, rival), done: false, skipped: false, voiceBusy: false, events: [{ type: 'beat', beat: 0 }] };
  }

  function startBeat(st, i) {
    st.beat = i; st.t = 0;
    st.events.push({ type: 'beat', beat: i });
  }

  function finish(st, skipped) {
    if (st.done) return;
    st.done = true; st.skipped = !!skipped;
    st.events.push({ type: 'done', skipped: !!skipped });
  }

  /* advance the clock; when the beat is over (dur + hold) the next one starts by itself */
  function update(st, dt) {
    if (st.done) return;
    st.t += dt;
    const S = sceneOf(st), beats = S.beats, b = st.beat, last = b === beats.length - 1;
    let end = beatEnd(st, b);
    if (!last && st.voiceBusy) end = Math.min(end + VOICE_WAIT, beats[b].dur + VOICE_WAIT);
    if (st.t >= end) {
      const over = st.t - end;
      if (last) finish(st, false); else { startBeat(st, b + 1); if (S.carry) st.t = over; }
    }
  }

  /* a tap: next beat (the last beat: end; a 'cu' scene: a tap ends all of it; the 'end' card ignores taps, its button ends it). Ignored right after a beat started
     (a 'cu' scene: right after it started). Returns true when it did something. */
  function next(st) {
    const S = sceneOf(st);
    if (st.done) return false;
    if (S.tapSkips) {
      if (startOf(st.kind, st.beat) + st.t < S.guard) return false;
      finish(st, true);
      return true;
    }
    if (st.t < (S.guard || TAP_GUARD)) return false;
    if (st.beat >= S.beats.length - 1) { if (S.lastHold >= 1e8) return false; finish(st, false); }
    else startBeat(st, st.beat + 1);
    return true;
  }

  /* "Bỏ qua" / Escape / BACK: ends the scene; the 'end' scene first jumps to its last card (the one with the button), and ends from there */
  function skip(st) {
    const S = sceneOf(st);
    if (st.done) return;
    if (S.skipToLast && st.beat < S.beats.length - 1) { startBeat(st, S.beats.length - 1); return; }
    finish(st, true);
  }
  /* the end card's button */
  function confirm(st) { finish(st, false); }

  function takeEvents(st) { const e = st.events; st.events = []; return e; }

  /* debug / tests: jump to a beat */
  function seek(st, beat, t) {
    st.beat = Math.max(0, Math.min(sceneOf(st).beats.length - 1, beat | 0)); st.t = t || 0;
    st.events.push({ type: 'beat', beat: st.beat });
  }
  /* debug: jump to second T of a scene (hold-0 scenes: 'cu') */
  function seekAbs(st, T) {
    const beats = sceneOf(st).beats;
    let b = 0, acc = 0;
    while (b < beats.length - 1 && T >= acc + beats[b].dur + sceneOf(st).hold) { acc += beats[b].dur + sceneOf(st).hold; b++; }
    seek(st, b, Math.max(0, T - acc));
  }

  /* worker scene: `t` is the time inside the beat, so the art needs nothing else (render-worker.js drawIntro). T0 = when the beat started (the continuous 'cu' timeline) */
  function scene(st) {
    return { mode: 'intro', t: st.t, intro: { kind: st.kind, beat: st.beat, n: sceneOf(st).beats.length, T0: startOf(st.kind, st.beat), star: st.hero ? st.cast[0] : null, cast: st.cast } };
  }
  /* the last frame of a scene, idling for `more` seconds after it ended (the 'cu' art stays under the twist dialogue) */
  function heldScene(kind, hero, rival, more) {
    const st = create(hero, rival, kind), beats = sceneOf(st).beats;
    st.beat = beats.length - 1; st.t = beats[st.beat].dur + (more || 0);
    return scene(st);
  }

  /* ---------- save flag: save.seen.story ---------- */
  function shouldAutoPlay(save) { return !(save && save.seen && save.seen.story); }
  function markSeen(save) { if (!save.seen || typeof save.seen !== 'object') save.seen = {}; save.seen.story = true; return save; }
  /* old saves (they have a hero) have long been past the intro: count it as seen. A fresh default save (no hero) stays unseen. */
  function migrate(save) {
    if (save && save.hero && !(save.seen && save.seen.story)) markSeen(save);
    return save;
  }

  /* ---------- save flags: save.seen.ending (the ending dialogues were played = the game is completed), save.seen.endCut (the ending cutscene was played) ---------- */
  function completed(save) { return !!(save && save.seen && save.seen.ending); }
  function markEndCut(save) { if (!save.seen || typeof save.seen !== 'object') save.seen = {}; save.seen.endCut = true; return save; }

  /* ---------- UI ---------- */
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  /* opts: { root: element the overlay goes into, kind: 'intro' (default) | 'cu' | 'end', hero, rival, voice: bool (narration on), sfx(name), onBeat(i), done(skipped) }  -> controller.
     The overlay always has the class `.intro-ui` (the Android BACK button sends Escape while it exists). */
  function play(opts) {
    const st = create(opts.hero, opts.rival, opts.kind), S = sceneOf(st), beats = S.beats, lastIx = beats.length - 1;
    const root = opts.root;
    const box = el('div', 'intro-ui' + (st.kind !== 'intro' ? ' intro-' + st.kind : ''));
    const tap = el('div', 'intro-tap');
    const sub = el('div', 'intro-sub'), l1 = el('div', 'intro-l1'), l2 = el('div', 'intro-l2');
    sub.appendChild(l1); sub.appendChild(l2);
    const skipBtn = el('button', 'btn small ghost intro-skip', 'Bỏ qua ⏭');
    const dots = el('div', 'intro-dots');
    const dotEls = beats.map(function () { const d = el('i'); dots.appendChild(d); return d; });
    const hint = el('div', 'intro-hint', 'Chạm để tiếp ▶');
    const finalBtn = S.button ? el('button', 'btn green big intro-final', S.button) : null;
    box.appendChild(tap); if (S.dots) box.appendChild(dots); box.appendChild(sub); if (S.hint) box.appendChild(hint); box.appendChild(skipBtn);
    if (finalBtn) box.appendChild(finalBtn);
    root.appendChild(box);
    let audio = null, dead = false, shown = -1, sfxQ = [];

    function stopVoice() {
      st.voiceBusy = false;
      if (audio) { try { audio.pause(); } catch (e) { /* ignore */ } audio.onended = null; audio = null; }
    }
    function startVoice(i) {
      stopVoice();
      if (!opts.voice || !S.voice || typeof Audio === 'undefined') return;
      try {
        const a = new Audio(VOICE_DIR + beats[i].voice);
        a.volume = 1;
        a.onended = function () { if (audio === a) st.voiceBusy = false; };
        a.onerror = function () { if (audio === a) st.voiceBusy = false; };
        audio = a;
        st.voiceBusy = true;
        const p = a.play();
        if (p && p.catch) p.catch(function () { if (audio === a) st.voiceBusy = false; });   // autoplay blocked / file missing: silent intro
      } catch (e) { st.voiceBusy = false; }
    }
    function showBeat(i) {
      shown = i;
      const b = beats[i];
      l1.textContent = b.lines[0] || '';
      l2.textContent = b.lines[1] || '';
      l2.style.display = b.lines[1] ? '' : 'none';
      sub.style.display = b.lines.length ? '' : 'none';
      sub.classList.remove('pop'); void sub.offsetWidth; sub.classList.add('pop');   // restart the pop-in animation
      dotEls.forEach(function (d, k) { d.className = k < i ? 'done' : k === i ? 'now' : ''; });
      hint.textContent = i === lastIx ? 'Chạm để vào game ▶' : 'Chạm để tiếp ▶';
      if (S.button) {   // the last card: only its button goes on (no tap-to-continue, no skip)
        const onCard = i === lastIx;
        hint.style.display = onCard ? 'none' : ''; skipBtn.style.display = onCard ? 'none' : ''; finalBtn.style.display = onCard ? '' : 'none';
        box.classList.toggle('on-card', onCard);
      }
      sfxQ = (b.sfx || []).slice();
      startVoice(i);
      if (opts.onBeat) opts.onBeat(i);
    }
    function fireSfx() { while (sfxQ.length && st.t >= sfxQ[0][0]) { const e = sfxQ.shift(); if (opts.sfx) opts.sfx(e[1]); } }
    function pump() {
      takeEvents(st).forEach(function (e) {
        if (e.type === 'beat') { if (e.beat !== shown) showBeat(e.beat); }
        else if (e.type === 'done') destroy(e.skipped);
      });
    }
    function destroy(skipped) {
      if (dead) return;
      dead = true;
      stopVoice();
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('visibilitychange', onVis);
      if (box.parentNode) box.parentNode.removeChild(box);
      if (opts.done) opts.done(!!skipped);
    }
    function doNext() { if (dead) return; if (next(st)) { if (opts.sfx && st.kind !== 'cu') opts.sfx('click'); pump(); } }
    function doSkip() { if (dead) return; skip(st); pump(); }
    function doConfirm() { if (dead || !S.button || st.beat !== lastIx) return; if (opts.sfx) opts.sfx('click'); confirm(st); pump(); }
    function onKey(e) {
      if (dead) return;
      const card = S.button && st.beat === lastIx;
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); if (card) doConfirm(); else doNext(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (card) doConfirm(); else doSkip(); }   // the Android BACK sends Escape
    }
    tap.addEventListener('pointerdown', function (e) { e.preventDefault(); doNext(); });
    skipBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    skipBtn.addEventListener('click', function (e) { e.stopPropagation(); if (opts.sfx) opts.sfx('click'); doSkip(); });
    if (finalBtn) {
      finalBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      finalBtn.addEventListener('click', function (e) { e.stopPropagation(); doConfirm(); });
    }
    window.addEventListener('keydown', onKey, true);
    function onVis() {   // narration stops while the app is in the background and goes on when it is back
      if (!audio) return;
      if (document.hidden) { try { audio.pause(); } catch (e) { /* ignore */ } }
      else { try { const p = audio.play(); if (p && p.catch) p.catch(function () { /* ignore */ }); } catch (e) { /* ignore */ } }
    }
    document.addEventListener('visibilitychange', onVis);
    pump();
    return {
      st: st,
      update: function (dt) { if (dead) return; update(st, dt); pump(); fireSfx(); },
      scene: function () { return scene(st); },
      next: doNext,
      skip: doSkip,
      confirm: doConfirm,
      seek: function (b, t) { seek(st, b, t); pump(); sfxQ = sfxQ.filter(function (e) { return e[0] >= st.t; }); },
      seekAbs: function (T) { seekAbs(st, T); pump(); sfxQ = sfxQ.filter(function (e) { return e[0] >= st.t; }); },
      destroy: function () { destroy(true); },
      get dead() { return dead; }
    };
  }

  window.Intro = {
    BEATS: BEATS, CU_BEATS: CU_BEATS, END_BEATS: END_BEATS, SCENES: SCENES, HOLD: HOLD, LAST_HOLD: LAST_HOLD, TAP_GUARD: TAP_GUARD, FADE: FADE, VOICE_WAIT: VOICE_WAIT,
    castFor: castFor, create: create, update: update, next: next, skip: skip, confirm: confirm, seek: seek, seekAbs: seekAbs, takeEvents: takeEvents, scene: scene, heldScene: heldScene, startOf: startOf,
    shouldAutoPlay: shouldAutoPlay, markSeen: markSeen, migrate: migrate, completed: completed, markEndCut: markEndCut, play: play
  };
})();
