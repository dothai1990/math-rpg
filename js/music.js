/* Procedural background music for "Vuong Quoc So Hoc" (window.Music).
 * Everything is composed in code (chiptune timbres + noise drums). A track is turned into one looping AudioBuffer once:
 *   1. desktop web build: pre-rendered OGG files from assets/music/ (tools/render_music.py) - only when assets/music/manifest.js is
 *      present (window.MUSIC_FILES). The Android APK ships NO music files (Google Drive blocks APKs containing them), so there no
 *      file is ever requested;
 *   2. IndexedDB cache ('mathrpg-music'): Int16 PCM of an earlier runtime render on this device (<= 12 tracks, LRU; jingles kept);
 *   3. runtime render with an OfflineAudioContext (slow on phones, once per track and device), then stored in IndexedDB.
 * Cache records are keyed by track + world + a hash of the composition and of the renderer, so editing the music invalidates them.
 * Playback is an AudioBufferSourceNode loop (no per-note scheduling, the 30 FPS renderer is never touched). Nothing is loaded or
 * rendered before the first user gesture; idle prefetch only fills the CURRENT world, one track at a time.
 *
 *   Music.setContext(audioCtx)   share the game's AudioContext (Snd.ensure calls it after the first user gesture)
 *   Music.scene(name, world)     crossfade (0.8 s) to 'overworld' | 'field' | 'battle' | 'boss' | 'final'; world 1..5; same scene = no-op
 *   Music.jingle(name)           'win' | 'lose' | 'chest' | 'levelup' (2-3 s, music ducks while it plays; Snd.play calls Music.sfx)
 *   Music.duck(on)               strong duck while the child answers a question
 *   Music.busy(on)               a cast / orb animation is running: runtime renders and prefetch wait (auto-expires after 4 s)
 *   Music.stop(fade)             fade out; Music.setEnabled(bool)  settings toggle
 * Without AudioContext / OfflineAudioContext / Promise every call silently does nothing. */
(function () {
  'use strict';

  var SR = 22050;               // render rate (mono). 40 s = 3.5 MB per track
  var MAX_TRACKS = 4;           // rendered loops kept in memory (LRU)
  var MUSIC_VOL = 0.22;         // loop buffers are RMS-normalised to 0.12 => about 30-35% of the SFX level
  var JINGLE_VOL = 0.22;        // jingle buffers are peak-normalised to 0.45
  var DUCK = 0.3;               // factor while a question is on screen
  var JDUCK = 0.12;             // factor while a jingle plays
  var FADE = 0.8;               // crossfade seconds
  var BASE = 'assets/music/';   // desktop web build only: shipped OGG files: <track>_w<1..5>.ogg and <jingle>.ogg
  var PAD = 11025;              // frames of cyclic extension the build tool puts before and after every loop file; trimmed off after decoding
  var TAIL = 1.4;               // seconds rendered past the loop end and folded back onto the start (seamless loop)
  var SEG = 2;                  // runtime render: seconds of notes added to the offline graph per suspend/resume step (see renderComp)
  var LEAD = 0.05;              // ... plus the notes starting this soon after the segment end (suspend times snap to 128-frame quanta)
  var PACE = 2;                 // ... after each graph slice of X ms the main thread is left alone for PACE * X ms
  var CAST_CALM = 1000;          // extra calm for battle scenes: the first cast starts 2.1 s after the battle and the orb arrives at 2.9 s (> SCENE_CALM)
  var BATTLE_SCENES = { battle: 1, boss: 1, final: 1 };
  var SCENE_CALM = 2500;       // ms after a scene change (stage / battle start: the render worker builds its art) with no render work

  // ------------------------------------------------------------------ theory
  var SCALES = { maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10], harm: [0, 2, 3, 5, 7, 8, 11] };
  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  // world 1..5: key climbs, tempo and timbre change a little so the journey feels like progress
  var WORLDS = [null,
    { shift: 0, bpm: 1.00, lead: 'p50', arp: 'tri', bass: 'tri', vib: 0, lp: 9000 },
    { shift: 2, bpm: 1.04, lead: 'p25', arp: 'sq', bass: 'tri', vib: 0, lp: 9000 },
    { shift: 4, bpm: 1.08, lead: 'tri', arp: 'p25', bass: 'sq', vib: 1, lp: 7000 },
    { shift: 5, bpm: 1.03, lead: 'saw', arp: 'tri', bass: 'sq', vib: 0, lp: 2600 },
    { shift: 7, bpm: 1.10, lead: 'p125', arp: 'sq', bass: 'sq', vib: 1, lp: 8000 }];
  var WAVEGAIN = { tri: 1.35, sq: 0.62, saw: 0.55, p50: 0.7, p25: 0.8, p125: 0.9 };

  // ------------------------------------------------------------------ patterns
  // bass: [position(16ths), length, tone]  tone r=root 3=third 5=fifth 8=octave
  var BASS = {
    root8: [[0, 2, 'r'], [2, 2, 'r'], [4, 2, '8'], [6, 2, 'r'], [8, 2, 'r'], [10, 2, 'r'], [12, 2, '8'], [14, 2, '5']],
    walk: [[0, 4, 'r'], [4, 4, '3'], [8, 4, '5'], [12, 4, '3']],
    drive: [[0, 2, 'r'], [2, 2, 'r'], [4, 2, 'r'], [6, 2, '8'], [8, 2, 'r'], [10, 2, 'r'], [12, 2, 'r'], [14, 2, '5']],
    gallop: [[0, 1, 'r'], [2, 1, 'r'], [3, 1, 'r'], [4, 1, 'r'], [6, 1, 'r'], [7, 1, 'r'], [8, 1, 'r'], [10, 1, 'r'], [11, 1, '8'], [12, 1, 'r'], [14, 1, 'r'], [15, 1, '5']],
    pedal: [[0, 6, 'r'], [6, 2, 'r'], [8, 6, 'r'], [14, 2, '5']]
  };
  // harmony: [position, length, chord-tone index | -1 = whole chord]
  var HARM = {
    arp8: [[0, 2, 0], [2, 2, 1], [4, 2, 2], [6, 2, 3], [8, 2, 2], [10, 2, 1], [12, 2, 2], [14, 2, 1]],
    arp16: [[0, 1, 0], [1, 1, 1], [2, 1, 2], [3, 1, 3], [4, 1, 2], [5, 1, 1], [6, 1, 2], [7, 1, 3], [8, 1, 0], [9, 1, 1], [10, 1, 2], [11, 1, 3], [12, 1, 2], [13, 1, 1], [14, 1, 2], [15, 1, 1]],
    pad: [[0, 16, -1]],
    stab: [[2, 2, -1], [6, 2, -1], [10, 2, -1], [14, 2, -1]]
  };
  // drums: 16-char rows, '.' = silent, digit = loudness
  var DRUMS = {
    gentle: { kick: '6.......4.......', hat: '..3...3...3...3.' },
    soft: { kick: '7.......5.......', snare: '....3.......3...', hat: '..3...3...3...3.' },
    battle: { kick: '9.....9.9.5.....', snare: '....9.......9...', hat: '5.3.5.3.5.3.5.3.' },
    boss: { kick: '9..9..9.9..9..9.', snare: '....9.......9...', hat: '4.4.4.4.4.4.4.4.' },
    final: { kick: '9...9...9...9...', snare: '....9.......9...', hat: '3535353535353535', ohat: '..6...6...6...6.' }
  };
  var FILL = { battle: 1, boss: 1, final: 1 };

  // ------------------------------------------------------------------ original tunes
  // lead: scale degrees (1-7), ' = octave up, , = octave down, :n = length in 16ths (default 2), r = rest; bars split by |, each bar = 16
  // chords: one token per bar (scale degree of the triad root), "4.5" = two chords in the bar
  var TRACKS = {
    overworld: {
      scale: 'maj', kofs: 0, bpm: 92, bass: 'root8', harm: 'arp8', drums: 'gentle', leadVol: 0.24, form: ['A', 'B', 'A', 'C'],
      sections: {
        A: { chords: '1 5 6 4.5', lead: "5:4 3:2 5:2 1':4 5:2 3:2 | 5:2 7:2 2':4 7:2 5:2 4:2 2:2 | 3:4 6:2 1':2 3':4 1':2 6:2 | 4:4 6:2 4:2 5:4 2':2 7:2" },
        B: { chords: '4 1 2 5', lead: "6:6 4:2 6:4 1':4 | 5:6 3:2 5:4 3:4 | 4:4 6:4 2':4 6:4 | 5:4 7:4 2':8" },
        C: { chords: '4 5 6.3 4.5', lead: "6:2 4:2 6:2 1':2 6:2 4:2 4:4 | 7:2 5:2 7:2 2':2 7:2 5:2 2:4 | 6:2 1':2 3':2 1':2 7:2 3':2 5':2 3':2 | 4:2 6:2 1':2 6:2 5:2 7:2 2':4" }
      }
    },
    field: {
      scale: 'maj', kofs: 5, bpm: 108, bass: 'walk', harm: 'stab', drums: 'soft', leadVol: 0.2, form: ['A', 'A2', 'B', 'C'],
      sections: {
        A: { chords: '1 6 4 5', lead: "3:2 r:2 5:2 3:2 1':4 r:2 5:2 | 6:2 r:2 1':2 6:2 3:4 r:4 | 4:2 6:2 1':2 6:2 4:4 r:4 | 5:2 7:2 2':2 7:2 5:4 r:2 7,:2" },
        A2: { chords: '1 6 4 5', lead: "3:2 r:2 5:2 3:2 1':4 3':2 1':2 | 6:2 1':2 3':4 1':2 6:2 3:4 | 4:2 6:2 1':4 6:2 4:2 6:2 1':2 | 5:4 7:2 2':2 5':4 r:4" },
        B: { chords: '4 5 3 6', lead: "6:4 4:4 6:4 1':4 | 7:4 5:4 7:4 2':4 | 5:4 3:4 5:4 7:4 | 6:2 1':2 3':4 1':4 6:4" },
        C: { chords: '2 5 1.6 4.5', lead: "2:2 4:2 6:2 4:2 2:4 4:4 | 5:2 7:2 2':2 7:2 5:4 7:4 | 1':4 3':4 6:2 1':2 3':2 1':2 | 4:2 6:2 1':2 6:2 5:2 7:2 2':2 7:2" }
      }
    },
    battle: {
      scale: 'min', kofs: 7, bpm: 152, bass: 'drive', harm: 'arp16', drums: 'battle', leadVol: 0.22, form: ['A', 'A2', 'B', 'C', 'A2', 'B'],
      sections: {
        A: { chords: '1 1 6 7', lead: "1:2 1:1 3:1 5:2 3:2 5:4 3:2 1:2 | 1':2 7:2 5:2 3:2 5:2 3:2 1:4 | 6:2 6:1 1':1 3':2 1':2 6:2 1':2 3':4 | 7:2 7:1 2':1 4':2 2':2 7:2 5:2 7:4" },
        A2: { chords: '1 1 6 7', lead: "5:2 5:1 7:1 2':2 5:1 7:1 2':2 4':2 2':4 | 1':2 7:2 5:2 7:2 1':4 3':4 | 6:2 1':2 3':2 6':2 5':2 3':2 1':4 | 7:2 2':2 4':2 2':2 7:2 5:2 7:2 2':2" },
        B: { chords: '4 6 7 5', lead: "4':4 3':2 1':2 3':8 | 6:4 1':4 3':4 1':4 | 7:4 2':4 4':4 2':4 | 5:2 7:2 2':2 5':2 4':8" },
        C: { chords: '1 3 6 5', lead: "3':2 1':2 3':2 5':2 3':4 1':4 | 5':2 3':2 5':2 7':2 5':4 3':4 | 6:2 1':2 3':2 1':2 6:4 3:4 | 5:2 7:2 2':2 7:2 5:2 7:2 2':4" }
      }
    },
    boss: {
      scale: 'harm', kofs: -3, bpm: 138, bass: 'gallop', harm: 'arp8', drums: 'boss', leadVol: 0.24, form: ['A', 'B', 'A', 'C', 'B'],
      sections: {
        A: { chords: '1 1 6 5', lead: "1:3 1:1 r:2 3:2 5:6 3:2 | 6:3 5:1 r:2 3:2 1:8 | 6:3 6:1 r:2 1':2 3':6 1':2 | 7:2 2':2 4':2 2':2 7:4 r:4" },
        B: { chords: '4 5 6 7', lead: "4':3 4':1 r:2 3':2 1':6 3':2 | 2':3 2':1 r:2 7:2 5:8 | 6:2 1':2 3':2 6':2 5':2 3':2 1':4 | 7:2 2':2 4':2 6':2 5':4 7:4" },
        C: { chords: '1 4 5 5', lead: "1':1 7:1 6:1 5:1 6:1 5:1 4:1 3:1 5:8 | 4':1 3':1 2':1 1':1 2':1 1':1 7:1 6:1 4:8 | 5:1 6:1 7:1 1':1 2':1 3':1 4':1 5':1 7':8 | 5':4 4':2 3':2 2':8" }
      }
    },
    final: {
      scale: 'min', kofs: 2, bpm: 126, bass: 'pedal', harm: 'arp8', drums: 'final', leadVol: 0.26, form: ['A', 'B', 'C', 'A', 'B', 'C'],
      sections: {
        A: { chords: '1 6 3 7', lead: "1':8 7:4 5:4 | 6:8 1':4 3':4 | 5':8 3':4 5':4 | 7:4 2':4 4':4 5':4" },
        B: { chords: '6 7 1 5', lead: "6':8 5':4 3':4 | 4':8 2':4 4':4 | 3':4 1':4 3':4 5':4 | 5':6 4':2 3':4 2':4" },
        C: { chords: '4 5 6 7.5', lead: "4:2 6:2 1':2 4':2 6':4 4':4 | 5:2 7:2 2':2 5':2 4':4 2':4 | 6:2 1':2 3':2 6':2 5':4 3':4 | 7:2 2':2 4':2 2':2 5:2 7:2 2':4" }
      }
    }
  };
  var NEXT = { overworld: ['field', 'battle'], field: ['battle', 'boss', 'overworld'], battle: ['field'], boss: ['field'], final: ['field'] };

  // jingles: explicit [voice, time s, length s, midi]; C major / same notes as Snd so the two layers agree, then they carry on
  var JINGLES = {
    win: { dur: 2.6, ev: [
      ['lead', 0, 0.15, 72], ['lead', 0.15, 0.15, 76], ['lead', 0.3, 0.15, 79], ['lead', 0.45, 0.4, 84],
      ['lead', 0.95, 0.12, 83], ['lead', 1.07, 0.12, 84], ['lead', 1.19, 0.12, 88], ['lead', 1.31, 0.9, 91],
      ['pad', 0.45, 1.9, 60], ['pad', 0.45, 1.9, 64], ['pad', 0.45, 1.9, 67], ['bass', 0.45, 1.9, 48], ['bass', 0.95, 0.3, 55]] },
    lose: { dur: 2.8, ev: [
      ['lead', 0, 0.25, 67], ['lead', 0.25, 0.25, 64], ['lead', 0.5, 0.45, 60],
      ['lead', 1.05, 0.28, 63], ['lead', 1.33, 0.28, 60], ['lead', 1.61, 1.0, 55],
      ['pad', 0.55, 2.1, 48], ['pad', 0.55, 2.1, 51], ['pad', 0.55, 2.1, 55], ['bass', 0.55, 2.1, 36]] },
    chest: { dur: 2.2, ev: [
      ['lead', 0, 0.1, 67], ['lead', 0.1, 0.1, 74], ['lead', 0.2, 0.1, 79], ['lead', 0.3, 0.35, 86],
      ['lead', 0.7, 0.1, 79], ['lead', 0.8, 0.1, 83], ['lead', 0.9, 0.1, 86], ['lead', 1.0, 0.7, 91],
      ['pad', 0.3, 1.6, 55], ['pad', 0.3, 1.6, 59], ['pad', 0.3, 1.6, 62], ['bass', 0.3, 1.6, 43]] },
    levelup: { dur: 2.5, ev: [
      ['lead', 0, 0.18, 72], ['lead', 0.1, 0.18, 76], ['lead', 0.2, 0.18, 79], ['lead', 0.3, 0.18, 84], ['lead', 0.4, 0.22, 88],
      ['lead', 0.7, 0.12, 79], ['lead', 0.82, 0.12, 84], ['lead', 0.94, 0.12, 88], ['lead', 1.06, 0.12, 91], ['lead', 1.3, 0.9, 96],
      ['pad', 0.6, 1.8, 60], ['pad', 0.6, 1.8, 64], ['pad', 0.6, 1.8, 67], ['bass', 0.6, 1.8, 48], ['bass', 1.3, 1.0, 55]] }
  };

  // ------------------------------------------------------------------ composer (pure data, no audio)
  function mod(n, m) { return ((n % m) + m) % m; }
  function degMidi(root, sc, d) {   // scale degree (1-based, may exceed 7 or be <1) -> midi
    var i = d - 1, o = Math.floor(i / 7);
    return root + sc[i - o * 7] + 12 * o;
  }
  function fold(m, lo) { return lo + mod(m - lo, 12); }   // pitch class m placed in [lo, lo + 12)
  function triad(root, sc, c) { return [degMidi(root, sc, c), degMidi(root, sc, c + 2), degMidi(root, sc, c + 4)]; }

  function parseLead(str) {
    var notes = [], bars = [], pos = 0;
    str.split('|').forEach(function (bar) {
      var sum = 0;
      bar.trim().split(/\s+/).forEach(function (tok) {
        var m = /^(r|[1-7])([',]*)(?::(\d+))?$/.exec(tok);
        if (!m) throw new Error('bad lead token ' + tok);
        var len = m[3] ? parseInt(m[3], 10) : 2, d = 0;
        if (m[1] !== 'r') {
          d = parseInt(m[1], 10);
          for (var i = 0; i < m[2].length; i++) d += m[2].charAt(i) === "'" ? 7 : -7;
          notes.push({ pos: pos, len: len, deg: d });
        }
        pos += len; sum += len;
      });
      bars.push(sum);
    });
    return { notes: notes, bars: bars };
  }

  function worldOf(w) { w = Math.round(Number(w) || 1); return w < 1 ? 1 : (w > 5 ? 5 : w); }

  function compose(name, world) {
    var T = TRACKS[name];
    if (!T) return null;
    world = worldOf(world);
    var W = WORLDS[world], sc = SCALES[T.scale];
    var bpm = T.bpm * W.bpm, step = 60 / (bpm * 4);
    var root = 50 + T.kofs + W.shift;
    var ev = [], bar0 = 0, leadErr = [];
    T.form.forEach(function (key) {
      var S = T.sections[key], chords = S.chords.split(/\s+/), pl = parseLead(S.lead);
      pl.bars.forEach(function (n, bi) { if (n !== 16) leadErr.push(name + ':' + key + ' bar ' + (bi + 1) + ' = ' + n); });
      if (pl.bars.length !== chords.length) leadErr.push(name + ':' + key + ' bars ' + pl.bars.length + ' vs chords ' + chords.length);
      var s0 = bar0 * 16;
      pl.notes.forEach(function (n) {
        ev.push({ v: 'lead', t: (s0 + n.pos) * step, d: n.len * step * 0.94, m: degMidi(root + 12, sc, n.deg), g: T.leadVol });
      });
      chords.forEach(function (tok, bi) {
        var segs = tok.split('.').map(function (x) { return parseInt(x, 10); });
        var segLen = 16 / segs.length, b0 = s0 + bi * 16;
        function segAt(p) { return Math.min(segs.length - 1, Math.floor(p / segLen)); }
        function tones(si, lo) { return triad(root, sc, segs[si]).map(function (m) { return fold(m, lo); }).sort(function (a, b) { return a - b; }); }
        // bass
        BASS[T.bass].forEach(function (p) {
          var si = segAt(p[0]), tr = triad(root, sc, segs[si]), b = fold(tr[0], root - 10), m;
          m = p[2] === 'r' ? b : p[2] === '8' ? b + 12 : fold(tr[p[2] === '3' ? 1 : 2], b);
          if (p[2] === '5' && m - b > 8) m -= 12;
          ev.push({ v: 'bass', t: (b0 + p[0]) * step, d: Math.min(p[1], (si + 1) * segLen - p[0]) * step * 0.9, m: m, g: 0.3 });
        });
        // harmony
        HARM[T.harm].forEach(function (p) {
          var si = segAt(p[0]), tn = tones(si, root + 2), len = Math.min(p[1], (si + 1) * segLen - p[0]);
          var pad = T.harm === 'pad' || p[1] >= 16;
          var list = p[2] < 0 ? tn : [p[2] === 3 ? tn[0] + 12 : tn[p[2]]];
          list.forEach(function (m) {
            ev.push({ v: pad ? 'pad' : (p[2] < 0 ? 'stab' : 'arp'), t: (b0 + p[0]) * step, d: len * step * (p[2] < 0 ? 0.8 : 0.85), m: m, g: p[2] < 0 ? 0.1 : 0.12 });
          });
        });
        // drums
        var D = DRUMS[T.drums], lastBar = bi === chords.length - 1;
        Object.keys(D).forEach(function (inst) {
          for (var p = 0; p < 16; p++) {
            var ch = D[inst].charAt(p);
            if (ch !== '.') ev.push({ v: 'drum', n: inst, t: (b0 + p) * step, g: parseInt(ch, 10) / 9 });
          }
        });
        if (bi === 0 && T.drums === 'final') ev.push({ v: 'drum', n: 'crash', t: b0 * step, g: 0.9 });
        if (lastBar && FILL[T.drums]) {
          for (var q = 12; q < 16; q++) ev.push({ v: 'drum', n: q < 14 ? 'snare' : 'tom', t: (b0 + q) * step, g: 0.55 + (q - 12) * 0.12 });
        }
      });
      bar0 += chords.length;
    });
    return { name: name, world: world, bpm: bpm, step: step, bars: bar0, dur: bar0 * 16 * step, ev: ev, loop: true, root: root, scale: T.scale, leadErr: leadErr, flavour: W };
  }

  function composeJingle(name) {
    var J = JINGLES[name];
    if (!J) return null;
    var ev = J.ev.map(function (e) {
      return { v: e[0], t: e[1], d: e[2], m: e[3], g: e[0] === 'lead' ? 0.26 : (e[0] === 'bass' ? 0.3 : 0.1) };
    });
    return { name: name, world: 0, dur: J.dur, ev: ev, loop: false, flavour: { lead: 'p25', arp: 'tri', bass: 'tri', vib: 0, lp: 9000 } };
  }

  // ------------------------------------------------------------------ renderer (OfflineAudioContext)
  function OfflineCtor() { return window.OfflineAudioContext || window.webkitOfflineAudioContext || null; }
  function canRender() { return typeof Promise !== 'undefined' && !!OfflineCtor(); }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function pulseWave(ctx, duty) {
    var N = 32, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
    for (var n = 1; n <= N; n++) {
      re[n] = 2 * Math.sin(2 * Math.PI * n * duty) / (Math.PI * n);
      im[n] = 2 * (1 - Math.cos(2 * Math.PI * n * duty)) / (Math.PI * n);
    }
    return ctx.createPeriodicWave(re, im);
  }

  // gate (optional): () -> ms to wait before the next segment is built (0 = go on); see renderGate
  function renderComp(comp, gate) {
    return new Promise(function (resolve) {
      var OC = OfflineCtor(), ctx, built = 0, ev = comp.ev, waves = {};
      var total = comp.dur + (comp.loop ? TAIL : 0), len = Math.ceil(total * SR);
      try { ctx = new OC(1, len, SR); } catch (e) { resolve(null); return; }
      var out = ctx.createGain(), F = comp.flavour;
      out.connect(ctx.destination);
      function bus(type, freq, q) {
        var f = ctx.createBiquadFilter();
        f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
        f.connect(out);
        return f;
      }
      var leadBus = bus('lowpass', F.lp, 0.5), bassBus = bus('lowpass', F.bass === 'sq' ? 900 : 2500, 0.5);
      var arpBus = bus('lowpass', 6000, 0.5), hatBus = bus('highpass', 7000), snBus = bus('bandpass', 1900, 0.8), crBus = bus('highpass', 3500);
      var seed = 12345 + comp.name.length * 977 + (comp.world || 0) * 31;
      var nb = ctx.createBuffer(1, SR, SR), nd = nb.getChannelData(0);
      for (var i = 0; i < SR; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; nd[i] = seed / 2147483648 - 1; }
      var lfo = null, lfoG = null;
      if (F.vib) {
        lfo = ctx.createOscillator(); lfoG = ctx.createGain();
        lfo.frequency.value = 5.5; lfoG.gain.value = 9; lfo.connect(lfoG); lfo.start(0);
      }
      function wave(o, kind) {
        if (kind === 'tri') o.type = 'triangle';
        else if (kind === 'sq') o.type = 'square';
        else if (kind === 'saw') o.type = 'sawtooth';
        else {
          var d = kind === 'p25' ? 0.25 : (kind === 'p125' ? 0.125 : 0.5);
          if (!waves[kind]) waves[kind] = pulseWave(ctx, d);
          o.setPeriodicWave(waves[kind]);
        }
      }
      function tone(kind, dest, t, d, m, vol, atk, rel, sus, vib) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        wave(o, kind);
        o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
        var v = vol * (WAVEGAIN[kind] || 1);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(v, t + atk);
        if (sus < 1) g.gain.linearRampToValueAtTime(v * sus, t + Math.max(atk + 0.01, d * 0.85));
        g.gain.linearRampToValueAtTime(0, t + d + rel);
        if (vib && lfoG) lfoG.connect(o.detune);
        o.connect(g); g.connect(dest);
        o.start(t); o.stop(t + d + rel + 0.02);
      }
      function noise(dest, t, d, vol, off) {
        var s = ctx.createBufferSource(), g = ctx.createGain();
        s.buffer = nb;
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + d);
        s.connect(g); g.connect(dest);
        s.start(t, off, d + 0.02);
      }
      function emit(e) {
        var t = e.t, g = e.g, o, gn;
        switch (e.v) {
          case 'lead': tone(F.lead, leadBus, t, e.d, e.m, g, 0.006, 0.05, 0.72, F.vib); break;
          case 'arp': tone(F.arp, arpBus, t, e.d, e.m, g, 0.004, 0.04, 0.45, 0); break;
          case 'stab': tone(F.arp === 'sq' ? 'p25' : F.arp, arpBus, t, e.d, e.m, g * 1.1, 0.004, 0.05, 0.4, 0); break;
          case 'pad': tone('tri', arpBus, t, e.d, e.m, g, 0.05, 0.25, 1, 0); break;
          case 'bass': tone(F.bass, bassBus, t, e.d, e.m, g, 0.004, 0.05, 0.85, 0); break;
          case 'drum':
            switch (e.n) {
              case 'kick':
                o = ctx.createOscillator(); gn = ctx.createGain();
                o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
                gn.gain.setValueAtTime(0.55 * g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
                o.connect(gn); gn.connect(out); o.start(t); o.stop(t + 0.22);
                break;
              case 'tom':
                o = ctx.createOscillator(); gn = ctx.createGain();
                o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(95, t + 0.12);
                gn.gain.setValueAtTime(0.4 * g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
                o.connect(gn); gn.connect(out); o.start(t); o.stop(t + 0.18);
                break;
              case 'snare':
                noise(snBus, t, 0.14, 0.7 * g, (t * 7919 % 0.8));
                o = ctx.createOscillator(); gn = ctx.createGain();
                o.type = 'triangle'; o.frequency.value = 185;
                gn.gain.setValueAtTime(0.22 * g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
                o.connect(gn); gn.connect(out); o.start(t); o.stop(t + 0.1);
                break;
              case 'hat': noise(hatBus, t, 0.035, 0.45 * g, (t * 6151 % 0.8)); break;
              case 'ohat': noise(hatBus, t, 0.16, 0.4 * g, (t * 6151 % 0.8)); break;
              case 'crash': noise(crBus, t, 0.9, 0.4 * g, 0.05); break;
              default: break;
            }
            break;
          default: break;
        }
      }
      // segments: the graph only ever holds the notes of the current SEG seconds (+ the ones still sounding). The render suspends at
      // each segment end, the main thread adds the next notes, then resumes. A graph holding all ~1000 notes of a 40 s loop from the
      // start made every render quantum walk the not-yet-started ones: 4-13x slower (battle w1 4.5 s -> 0.34 s on a desktop PC; on a
      // phone that offline thread + the long graph build competed with the render worker for ~20 s at the start of the first stage).
      // Same samples as the one-shot graph (within float rounding). No suspend() (old engines): one-shot graph, built in time slices.
      var order = ev.map(function (e, i) { return i; }).sort(function (a, b) { return (ev[a].t - ev[b].t) || (a - b); });
      var inc = typeof ctx.suspend === 'function' && typeof ctx.resume === 'function', segEnd = inc ? SEG : total + 1, done = false;
      function fail() { if (!done) { done = true; resolve(null); } }
      function got(buf) {
        if (done) return;
        done = true;
        try { finalize(buf, ctx, comp).then(resolve, function () { resolve(null); }); } catch (e) { resolve(null); }
      }
      var debt = 0;   // ms to stay off the main thread before the next graph slice (PACE: graph building takes <= ~1/3 of it)
      function fill(next) {   // add the notes starting before the segment end (+ LEAD: suspend times snap to 128 frames), in time slices
        var t0 = nowMs();
        try {
          while (built < order.length && ev[order[built]].t < segEnd + LEAD) {
            emit(ev[order[built++]]);
            if ((built & 31) === 0 && nowMs() - t0 > sliceMs) { debt = (nowMs() - t0) * PACE; whenFree(function () { fill(next); }); return; }
          }
        } catch (e) { fail(); return; }
        debt = (nowMs() - t0) * PACE;
        next();
      }
      function whenFree(fn) {   // gate() > 0: the game is busy (scene change, question on screen): wait that long, then ask again
        var w = 0;
        try { w = gate ? gate() : 0; } catch (e) { w = 0; }
        if (sliceMs < 1e6 && debt > w) w = debt;   // tests build in one go (huge slice): no pacing there
        debt = 0;
        if (w > 0) setTimeout(function () { whenFree(fn); }, Math.ceil(w)); else fn();
      }
      function cut() { if (inc && segEnd < total - 0.05 && built < order.length) ctx.suspend(segEnd).then(onSusp, fail); }
      function onSusp() {
        segEnd += SEG;
        whenFree(function () { fill(function () { try { cut(); ctx.resume(); } catch (e) { fail(); } }); });
      }
      whenFree(function () {
        fill(function () {
          try {
            cut();
            ctx.oncomplete = function (e) { got(e.renderedBuffer); };
            var p = ctx.startRendering();
            if (p && p.then) p.then(got, fail);
          } catch (e) { fail(); }
        });
      });
    });
  }

  // fold the tail back onto the start (seamless loop), normalise, soft-clip, cut to the exact loop length -> Promise<AudioBuffer>.
  // In time slices: a loop is ~0.9 M samples (one pass with tanh ~15 ms on a desktop = a ~80 ms frame hitch on a phone).
  function finalize(buf, ctx, comp) {
    var src = buf.getChannelData(0), L = Math.round(comp.dur * SR), out = new Float32Array(L), s = 0, pk = 0, k = 1;
    return chunkedLoop(L, function (a, b) {
      for (var i = a, v; i < b; i++) {
        v = src[i];
        if (comp.loop && i + L < src.length) v += src[i + L];
        out[i] = v; s += v * v;
        if (Math.abs(v) > pk) pk = Math.abs(v);
      }
    }).then(function () {
      var rms = Math.sqrt(s / L);
      k = comp.loop ? (rms > 1e-6 ? Math.min(0.12 / rms, 8) : 1) : (pk > 1e-6 ? 0.45 / pk : 1);
      return chunkedLoop(L, comp.loop ? function (a, b) { for (var i = a; i < b; i++) out[i] = Math.tanh(out[i] * k); } : function (a, b) { for (var i = a; i < b; i++) out[i] *= k; });
    }).then(function () {
      var ab = ctx.createBuffer(1, L, SR);
      if (ab.copyToChannel) ab.copyToChannel(out, 0); else ab.getChannelData(0).set(out);
      return ab;
    });
  }

  // ------------------------------------------------------------------ cache: memory LRU -> IndexedDB (Int16 PCM) -> runtime render
  var renderN = {};      // key -> number of runtime renders this session (a track should be rendered once)
  var renderMs = {};     // key -> wall ms of the last runtime render (graph build + offline render)
  var loadMs = {};       // key -> wall ms of the last load from a shipped file / IndexedDB
  var cache = {};        // key -> { buf, used }
  var jcache = {};       // jingle name -> AudioBuffer
  var useTick = 0, queue = Promise_(), pending = {}, memWant = {};
  function Promise_() { return typeof Promise !== 'undefined' ? Promise.resolve() : null; }

  function cacheKeys() { return Object.keys(cache); }
  function protectedKey(k) { return (cur && cur.key === k) || (want && want.key === k); }
  function evict() {
    var ks = cacheKeys();
    while (ks.length > MAX_TRACKS) {
      var best = null;
      ks.forEach(function (k) { if (!protectedKey(k) && (best === null || cache[k].used < cache[best].used)) best = k; });
      if (best === null) break;
      delete cache[best];
      ks = cacheKeys();
    }
  }
  function enqueue(job) {   // one render at a time
    var p = queue.then(job, job);
    queue = p.then(function () {}, function () {});
    return p;
  }

  // ---- persistent cache. The APK ships no music files, so each track is rendered ONCE per device and kept in IndexedDB as
  // Int16 PCM (mono 22050 Hz, 2 bytes/sample = half of Float32). Any failure (no IndexedDB, quota, a hung open) => render-only.
  // Record key = <track>:<world>@<renderer signature><composition hash>: editing the composition or the renderer changes the key,
  // so old records are never used (they are dropped the next time that track is stored, or by the LRU).
  var DB_NAME = 'mathrpg-music';
  var IDB_MAX = 12;             // loop tracks kept on disk (about 1.7 MB each); jingles are tiny and never evicted
  var IDB_TIMEOUT = 3000;       // ms: an IndexedDB call that does not answer by then is treated as unavailable
  var CHUNK = 16384;            // samples converted per step before the time slice is checked
  var idbOn = true, idbFactory = null, idbHung = false, salt = '', dbRef = null, dbP = null;
  var idx = {};                 // record key -> { k, t, jingle, n, bytes, used }   (mirror of the 'meta' store)
  var lastStamp = 0, storeQ = Promise_(), sigById = {}, rsig = '';

  function stamp() { var n = Date.now(); if (n <= lastStamp) n = lastStamp + 1; lastStamp = n; return n; }   // strictly increasing LRU clock
  function fnv(s, h) {
    h = h === undefined ? 2166136261 : h;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  function hex(n) { return ('00000000' + (n >>> 0).toString(16)).slice(-8); }
  function rendererSig() {   // hash of the renderer's own source + constants: changing how audio is produced invalidates every record
    if (!rsig) rsig = hex(fnv(renderComp.toString() + finalize.toString() + JSON.stringify(WAVEGAIN) + '|' + SR + '|' + TAIL, 7));
    return rsig;
  }
  function compSig(comp) { return hex(fnv(JSON.stringify(comp.ev) + JSON.stringify(comp.flavour) + comp.dur + (comp.loop ? 'L' : 'J'))); }
  function keyFor(name, world, comp) {   // world 0 = jingle
    var id = world ? name + ':' + world : 'j:' + name;
    if (!sigById[id]) {
      comp = comp || (world ? compose(name, world) : composeJingle(name));
      if (!comp) return null;
      sigById[id] = compSig(comp);
    }
    return id + '@' + rendererSig() + sigById[id] + salt;
  }
  function tmo(p, ms) {   // resolve null instead of hanging
    return new Promise(function (res) {
      var t = setTimeout(function () { idbHung = true; res(null); }, ms);
      p.then(function (v) { clearTimeout(t); res(v); }, function () { clearTimeout(t); res(null); });
    });
  }
  // run fn(from, to) over [0, n) in chunks, yielding to the event loop whenever the time slice is used up (no long main-thread block)
  function chunkedLoop(n, fn) {
    return new Promise(function (resolve, reject) {
      var i = 0;
      (function run() {
        var t0 = nowMs();
        try {
          while (i < n) { var e = Math.min(n, i + CHUNK); fn(i, e); i = e; if (nowMs() - t0 > sliceMs) break; }
        } catch (ex) { reject(ex); return; }
        if (i < n) setTimeout(run, 0); else resolve();
      })();
    });
  }
  function readIndex(d) {
    return new Promise(function (res) {
      try {
        var rq = d.transaction('meta', 'readonly').objectStore('meta').openCursor();
        rq.onsuccess = function () {
          var c = rq.result;
          if (c) { idx[c.key] = c.value; if (c.value.used > lastStamp) lastStamp = c.value.used; c.continue(); } else res();
        };
        rq.onerror = function () { res(); };
      } catch (e) { res(); }
    });
  }
  function idbOpen() {   // memoised; resolves to the database, or null when unavailable (never rejects, never hangs)
    if (dbP) return dbP;
    dbP = new Promise(function (resolve) {
      var done = false, tm = 0;
      function fin(d) {
        if (done) { if (d) { try { d.close(); } catch (e) { /* ignore */ } } return; }
        done = true; clearTimeout(tm); dbRef = d || null; resolve(d || null);
      }
      try {
        var f = idbOn ? (idbFactory || window.indexedDB) : null;
        if (!f) { fin(null); return; }
        tm = setTimeout(function () { idbHung = true; fin(null); }, IDB_TIMEOUT);
        var rq = f.open(DB_NAME, 1);
        rq.onupgradeneeded = function () {
          var d = rq.result;
          if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
          if (!d.objectStoreNames.contains('pcm')) d.createObjectStore('pcm');
        };
        rq.onerror = rq.onblocked = function () { fin(null); };
        rq.onsuccess = function () {
          var d = rq.result;
          d.onversionchange = function () { try { d.close(); } catch (e) { /* ignore */ } };
          readIndex(d).then(function () { fin(d); });
        };
      } catch (e) { fin(null); }
    });
    return dbP;
  }
  function pcmToBuffer(ab, n) {   // Int16 bytes -> mono AudioBuffer, chunked
    var c = decoder();
    if (!c) return Promise.resolve(null);
    var out = c.createBuffer(1, n, SR), ch = out.getChannelData(0), src = new Int16Array(ab);
    return chunkedLoop(n, function (a, b) { for (var i = a; i < b; i++) ch[i] = src[i] / 32767; }).then(function () { return out; });
  }
  function bufferToPcm(buf) {
    var n = buf.length, src = buf.getChannelData(0), out = new Int16Array(n);
    return chunkedLoop(n, function (a, b) {
      for (var i = a; i < b; i++) { var v = Math.round(src[i] * 32767); out[i] = v > 32767 ? 32767 : (v < -32767 ? -32767 : v); }
    }).then(function () { return out.buffer; });
  }
  function idbLoadBuf(ck, n) {   // -> AudioBuffer of n frames, or null (miss / unavailable / corrupt)
    if (idbHung || !idbOn) return Promise.resolve(null);
    return idbOpen().then(function (d) {
      if (!d || !idx[ck]) return null;
      return tmo(new Promise(function (res) {
        try {
          var tx = d.transaction('pcm', 'readonly'), rq = tx.objectStore('pcm').get(ck);
          rq.onsuccess = function () { res(rq.result || null); };
          rq.onerror = tx.onabort = function () { res(null); };
        } catch (e) { res(null); }
      }), IDB_TIMEOUT);
    }).then(function (ab) {
      if (!ab) return null;
      if (!(ab.byteLength === n * 2)) { delete idx[ck]; return null; }
      return pcmToBuffer(ab, n);
    }).then(null, function () { return null; });
  }
  function victims(ck, t, jingle) {   // records to delete when storing ck: older versions of the same track + loops beyond the cap (LRU)
    var drop = [], loops = [];
    Object.keys(idx).forEach(function (k) {
      var m = idx[k];
      if (k === ck) return;
      if (m.t === t) drop.push(k); else if (!m.jingle) loops.push(m);
    });
    if (!jingle) {
      loops.sort(function (a, b) { return a.used - b.used; });
      while (loops.length > IDB_MAX - 1) drop.push(loops.shift().k);
    }
    return drop;
  }
  function putRecord(d, ck, t, jingle, ab, n) {
    return new Promise(function (res) {
      try {
        var meta = { k: ck, t: t, jingle: !!jingle, n: n, bytes: ab.byteLength, used: stamp() }, drop = victims(ck, t, jingle);
        var tx = d.transaction(['meta', 'pcm'], 'readwrite'), m = tx.objectStore('meta'), p = tx.objectStore('pcm');
        p.put(ab, ck); m.put(meta);
        drop.forEach(function (k) { m.delete(k); p.delete(k); });
        tx.oncomplete = function () { idx[ck] = meta; drop.forEach(function (k) { delete idx[k]; }); res(true); };
        tx.onerror = tx.onabort = function () { res(false); };   // quota exceeded etc.: keep playing, just not cached
      } catch (e) { res(false); }
    });
  }
  function serial(job) {   // all IndexedDB writes run one after another
    var p = storeQ.then(job).then(null, function () { return false; });
    storeQ = p;
    return p;
  }
  function idbStore(ck, t, jingle, buf) {   // -> Promise<boolean>; never rejects
    return serial(function () {
      if (idbHung || !idbOn) return false;
      return idbOpen().then(function (d) {
        if (!d) return false;
        return bufferToPcm(buf).then(function (ab) { return tmo(putRecord(d, ck, t, jingle, ab, buf.length), IDB_TIMEOUT * 3); });
      });
    });
  }
  function idbTouch(ck) {   // LRU: mark as just used (meta store only, the PCM blob is not rewritten)
    if (!idx[ck]) return;
    idx[ck].used = stamp();
    var meta = idx[ck];
    serial(function () {
      return idbOpen().then(function (d) {
        if (!d) return false;
        return new Promise(function (res) {
          try {
            var tx = d.transaction('meta', 'readwrite');
            tx.objectStore('meta').put(meta);
            tx.oncomplete = function () { res(true); };
            tx.onerror = tx.onabort = function () { res(false); };
          } catch (e) { res(false); }
        });
      });
    });
  }
  function idbReset(on, name, factory) {   // test hook: switch/forget the database connection
    try { if (dbRef) dbRef.close(); } catch (e) { /* ignore */ }
    idbOn = !!on; if (name) DB_NAME = name; idbFactory = factory || null;
    dbRef = null; dbP = null; idx = {}; idbHung = false; lastStamp = 0;
  }

  // ---- shipped files (desktop web build only): XHR -> decodeAudioData -> trimmed AudioBuffer. Only tried when assets/music/manifest.js
  // was loaded (window.MUSIC_FILES): the APK ships no music files, so there nothing is requested.
  var useFiles = true;   // false = never try the files (tests)
  var fileOk = null;     // null = no attempt yet, true = at least one file loaded, false = first attempt failed (stop trying)
  var dctx = null, srcOf = {};   // dctx: tiny OfflineAudioContext used only for decodeAudioData (22050 Hz => no resampling)
  var mfRef = null, mfSet = null;
  function fileName(name, world) { return name + (world ? '_w' + world : '') + '.ogg'; }
  function manifestHas(fn) {
    var MF = window.MUSIC_FILES;
    if (!MF || !MF.files || !MF.files.length) return false;
    if (mfRef !== MF) { mfRef = MF; mfSet = {}; MF.files.forEach(function (f) { mfSet[f.file] = 1; }); }
    return !!mfSet[fn];
  }
  function fetchBytes(url) {
    return new Promise(function (resolve, reject) {
      try {
        var x = new XMLHttpRequest();
        x.open('GET', url, true);
        x.responseType = 'arraybuffer';
        x.onload = function () { if ((x.status === 200 || x.status === 0) && x.response && x.response.byteLength > 100) resolve(x.response); else reject(new Error('http ' + x.status)); };
        x.onerror = x.ontimeout = x.onabort = function () { reject(new Error('xhr')); };
        x.send();
      } catch (e) { reject(e); }
    });
  }
  function decoder() {
    if (!dctx && OfflineCtor()) { try { dctx = new (OfflineCtor())(1, 1, SR); } catch (e) { dctx = null; } }
    return dctx || ctx;
  }
  function decode(ab) {
    return new Promise(function (resolve, reject) {
      var c = decoder();
      if (!c) { reject(new Error('no decoder')); return; }
      var p = c.decodeAudioData(ab, resolve, reject);
      if (p && p.then) p.then(resolve, reject);
    });
  }
  // loop files: [PAD frames = end of the loop][loop][PAD frames = start of the loop]; the codec's edge artifacts land in the
  // pads and the window cut out here is a rotation of the cyclic signal, so the loop is seamless whatever the decoder delay
  function loadFile(name, world, loopLen) {
    if (!useFiles || fileOk === false || typeof XMLHttpRequest === 'undefined' || !manifestHas(fileName(name, world))) return Promise.resolve(null);
    return fetchBytes(BASE + fileName(name, world)).then(decode).then(function (b) {
      var out = b;
      if (loopLen) {
        var r = b.sampleRate / SR, p0 = Math.round(PAD * r), n = Math.round(loopLen * r);
        if (b.length < p0 + n) throw new Error('short file');
        out = decoder().createBuffer(1, n, b.sampleRate);
        var seg = b.getChannelData(0).subarray(p0, p0 + n);
        if (out.copyToChannel) out.copyToChannel(seg, 0); else out.getChannelData(0).set(seg);
      }
      fileOk = true;
      return out;
    }).catch(function () { if (fileOk === null) fileOk = false; return null; });
  }

  // one asset: shipped file (web build) -> IndexedDB -> runtime render (serialized; then stored in IndexedDB in the background)
  function acquire(key, comp, jing) {
    var t0 = nowMs(), n = Math.round(comp.dur * SR), ck = keyFor(comp.name, comp.world, comp);
    return loadFile(comp.name, comp.world, jing ? 0 : n).then(function (b) {
      if (b) { srcOf[key] = 'file'; return b; }
      return idbLoadBuf(ck, n).then(function (b2) {
        if (b2) { srcOf[key] = 'cache'; idbTouch(ck); return b2; }
        return enqueue(function () {
          var t1 = nowMs();
          srcOf[key] = 'render'; renderN[key] = (renderN[key] || 0) + 1;
          return renderComp(comp, renderGate(key)).then(function (b3) { renderMs[key] = Math.round(nowMs() - t1); return b3; });
        }).then(function (b3) {
          if (b3) idbStore(ck, jing ? 'j:' + comp.name : comp.name + ':' + comp.world, jing, b3);
          return b3;
        });
      });
    }).then(function (b) {
      if (srcOf[key] !== 'render') loadMs[key] = Math.round(nowMs() - t0);
      return b;
    });
  }

  // noMem: prefetch of a track that is not needed right now - kept in memory only if there is room (it lands in IndexedDB anyway)
  function getTrack(name, world, noMem) {
    world = worldOf(world);
    var key = name + ':' + world;
    if (cache[key]) { cache[key].used = ++useTick; return Promise.resolve(cache[key].buf); }
    if (!noMem) memWant[key] = true;
    if (pending[key]) return pending[key];
    var c = compose(name, world);
    if (!c) { delete memWant[key]; return Promise.resolve(null); }
    var p = acquire(key, c, false).then(function (buf) {
      delete pending[key];
      if (buf && (memWant[key] || cacheKeys().length < MAX_TRACKS)) { cache[key] = { buf: buf, used: ++useTick }; evict(); }
      delete memWant[key];
      return buf;
    }, function () { delete pending[key]; delete memWant[key]; return null; });
    pending[key] = p;
    return p;
  }
  function getJingle(name) {
    if (jcache[name]) return Promise.resolve(jcache[name]);
    var key = 'j:' + name;
    if (pending[key]) return pending[key];
    var c = composeJingle(name);
    if (!c) return Promise.resolve(null);
    var p = acquire(key, c, true).then(function (buf) {
      delete pending[key];
      if (buf) jcache[name] = buf;
      return buf;
    }, function () { delete pending[key]; return null; });
    pending[key] = p;
    return p;
  }

  // ------------------------------------------------------------------ player
  var ctx = null, level = null, jbus = null;   // level: gain node (music volume x duck x hidden); jbus: jingle gain
  var cur = null;                              // { key, name, src, g }
  var want = null;                             // { name, world, key }
  var enabled = true, ducked = false, hidden = false, jingleOn = 0, jingleSrc = null, jingleName = '', jingleAt = 0;
  var susTimer = 0, prefTimer = 0, jTimer = 0, startTimer = 0, started = false;
  var FIRST_DELAY = 300;
  var PREF_DELAY = 5000;        // idle prefetch starts this long after a loop began playing
  var PREF_NEXT = 800;          // ... pause between two prefetched tracks
  var PREF_RETRY = 2500;        // ... and retries this often while the game is busy (question on screen, jingle)
  var sliceMs = 7;              // graph-building time slice per tick (tests set it huge: hidden headless pages throttle timers to 1 s)
  var calmUntil = 0;            // nowMs() until which runtime renders pause (set by scene changes, SCENE_CALM)

  // runtime renders yield to the game: none during the first SCENE_CALM ms of a scene (stage / battle start = the render worker's
  // busiest moment), and none while a battle question is on screen (duck) or a jingle plays: the render goes on between questions
  // (on the very first fight its music may start a little late; afterwards it comes from the IndexedDB cache)
  function renderGate() {
    return function () {
      var w = calmUntil - nowMs();
      if (w > 0) return Math.min(w, 1000);
      if (ducked || jingleOn) return 400;
      if (busyNow()) return 150;
      return 0;
    };
  }
  // Music.busy(true/false): the game marks a cast / orb animation (or any other frame-critical moment) so runtime renders and prefetch wait.
  // Failsafe: a missed busy(false) never blocks the music for longer than BUSY_MAX.
  var busyOn = false, busyAt = 0, BUSY_MAX = 4000;
  function busyNow() { return busyOn && nowMs() - busyAt < BUSY_MAX; }
  function busy(on) { busyOn = !!on; busyAt = nowMs(); }

  function ready() { return !!(enabled && ctx && level && typeof Promise !== 'undefined'); }

  function applyLevel(fast) {
    if (!ctx || !level) return;
    var target = (enabled && !hidden) ? MUSIC_VOL * (ducked ? DUCK : 1) * (jingleOn ? JDUCK : 1) : 0;
    try {
      var t = ctx.currentTime;
      level.gain.cancelScheduledValues(t);
      level.gain.setTargetAtTime(target, t, fast ? 0.03 : (target < level.gain.value ? 0.07 : 0.25));
    } catch (e) { /* ignore */ }
  }

  function setContext(c) {
    if (!c || c === ctx || typeof c.createGain !== 'function') return;
    try {
      ctx = c;
      level = c.createGain();
      level.gain.value = (enabled && !hidden) ? MUSIC_VOL : 0;
      level.connect(c.destination);
      jbus = c.createGain();
      jbus.gain.value = JINGLE_VOL;
      jbus.connect(c.destination);
      cur = null;
      if (want) startWant();
    } catch (e) { ctx = null; level = null; jbus = null; }
  }

  function fadeOut(c, sec) {
    if (!c) return;
    try {
      var t = ctx.currentTime;
      c.g.gain.cancelScheduledValues(t);
      c.g.gain.setValueAtTime(c.g.gain.value, t);
      c.g.gain.linearRampToValueAtTime(0, t + sec);
      c.src.stop(t + sec + 0.05);
      c.src.onended = function () { try { c.src.disconnect(); c.g.disconnect(); } catch (e) { /* ignore */ } };
    } catch (e) { /* ignore */ }
  }

  function startLoop(key, name, buf) {
    if (!ctx || !level) return;
    if (cur && cur.key === key) return;
    var t = ctx.currentTime, old = cur;
    try {
      var src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = buf.duration;   // the buffer is exactly one loop
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + (old ? FADE : 1.0));
      src.connect(g); g.connect(level);
      src.start(t);
      cur = { key: key, name: name, src: src, g: g };
      fadeOut(old, FADE);
    } catch (e) { return; }
    applyLevel();
    prefGen++;
    prefArm(PREF_DELAY);
  }

  function startWant() {
    if (!want || !ready()) return;
    if (cur && cur.key === want.key) return;
    var w = want, go = function () {
      if (!want || want.key !== w.key || !ready()) return;
      getTrack(w.name, w.world).then(function (buf) {
        if (buf && want && want.key === w.key && ready()) startLoop(w.key, w.name, buf);
      });
    };
    // nothing is loaded at page load (ctx only exists after the first gesture); the first load waits a moment so it never
    // competes with start-up work, later scenes wait briefly. Silence meanwhile is fine.
    clearTimeout(startTimer);
    if (cache[w.key]) go(); else startTimer = setTimeout(go, started ? 300 : FIRST_DELAY);
    started = true;
  }

  // idle prefetch: after the current loop has played a few seconds and no question / jingle is active, make the other tracks of the
  // CURRENT world available (next likely scenes first), one at a time: already stored => load into memory only if there is room;
  // not stored => render and persist in IndexedDB (kept in memory only if there is room). Then the jingles. Runs only after the first
  // gesture (a loop must be playing), never while a question is on screen (duck) or a jingle plays.
  function prefNames() {
    var l = (NEXT[want.name] || []).concat(['overworld', 'field', 'battle', 'boss']);
    if (want.name === 'boss' || want.name === 'final') l.push('final');
    return l.filter(function (n, i) { return n !== want.name && l.indexOf(n) === i; });
  }
  var prefGen = 0, prefDone = {};   // prefGen: bumped when a loop starts / stops (stale callbacks die); prefDone: tracks already attempted this session
  function prefArm(ms) { clearTimeout(prefTimer); prefTimer = setTimeout(prefetch, ms); }
  function prefetch() {
    clearTimeout(prefTimer);
    if (!ready() || !want || hidden) return;
    if (ducked || jingleOn) { prefArm(PREF_RETRY); return; }
    if (calmUntil > nowMs()) { prefArm(calmUntil - nowMs() + 50); return; }   // a scene just changed: the render worker is busy
    if (busyNow()) { prefArm(200); return; }                                  // a cast / orb animation is running
    var w0 = want.key, gen = prefGen;
    idbOpen().then(function (d) {
      if (gen !== prefGen || !ready() || !want || want.key !== w0 || hidden) return;
      if (ducked || jingleOn) { prefArm(PREF_RETRY); return; }
      if (busyNow()) { prefArm(200); return; }
      var names = prefNames(), w = want.world, i, k, room = cacheKeys().length < MAX_TRACKS, usable = !!d && !idbHung && idbOn;
      var next = function (ms) { return function () { if (gen === prefGen) prefArm(ms); }; };
      for (i = 0; i < names.length; i++) {
        k = names[i] + ':' + w;
        if (cache[k] || pending[k] || prefDone[k]) continue;   // prefDone: one attempt per track and session, whatever the outcome (a failed store must not cause endless re-renders)
        if (usable && idx[keyFor(names[i], w)]) {   // already on disk: only worth loading when memory has room
          if (!room) continue;
          prefDone[k] = 1; getTrack(names[i], w).then(next(PREF_NEXT)); return;
        }
        if (!usable && !room) continue;   // no persistent cache: fill the memory cache, never evict
        prefDone[k] = 1; getTrack(names[i], w, usable).then(next(PREF_NEXT)); return;
      }
      var js = Object.keys(JINGLES);
      for (i = 0; i < js.length; i++) {
        k = 'j:' + js[i];
        if (!jcache[js[i]] && !pending[k] && !prefDone[k]) { prefDone[k] = 1; getJingle(js[i]).then(next(PREF_NEXT / 2)); return; }
      }
    }).then(null, function () { /* never break the game */ });
  }

  function scene(name, world) {
    try {
      if (!TRACKS[name]) return;
      world = worldOf(world);
      var key = name + ':' + world;
      ducked = false;
      if (want && want.key === key) { applyLevel(); startWant(); return; }
      want = { name: name, world: world, key: key };
      calmUntil = nowMs() + SCENE_CALM + (BATTLE_SCENES[name] ? CAST_CALM : 0);   // a fight's first cast (2.1 s in) and orb flight (0.8 s) end after SCENE_CALM
      applyLevel();
      startWant();
    } catch (e) { /* never break the game */ }
  }

  function stopLoop(sec) {
    var c = cur;
    cur = null;
    if (c) fadeOut(c, sec == null ? 0.4 : sec);
  }

  function stop(sec) {
    try { want = null; ducked = false; stopLoop(sec); prefGen++; clearTimeout(prefTimer); clearTimeout(startTimer); } catch (e) { /* ignore */ }
  }

  function duck(on) {
    ducked = !!on;
    try { applyLevel(); } catch (e) { /* ignore */ }
  }

  function jingle(name) {
    try {
      if (!JINGLES[name] || !ready()) return;
      var t = nowMs();
      if (jingleName === name && t - jingleAt < 250) return;
      jingleName = name; jingleAt = t;
      // the fight is over: the battle loop fades out instead of playing on under the fanfare
      if ((name === 'win' || name === 'lose') && want && (want.name === 'battle' || want.name === 'boss' || want.name === 'final')) {
        want = null; stopLoop(0.3);
      }
      if (!jcache[name]) {   // first use: load now; play it if it arrives while the moment is still current (a runtime render takes longer: next time)
        getJingle(name).then(function (b) { if (b && jingleName === name && nowMs() - jingleAt < 1500 && ready()) playJingle(name); });
        return;
      }
      playJingle(name);
    } catch (e) { /* ignore */ }
  }

  function playJingle(name) {
    try {
      var c = ctx, src = c.createBufferSource();
      src.buffer = jcache[name];
      src.connect(jbus);
      if (jingleSrc) { try { jingleSrc.stop(); } catch (e) { /* ignore */ } }
      src.start(c.currentTime);
      jingleSrc = src;
      jingleOn++;
      applyLevel(true);
      clearTimeout(jTimer);
      jTimer = setTimeout(function () { jingleOn = 0; applyLevel(); }, jcache[name].duration * 1000 + 150);
      src.onended = function () { try { src.disconnect(); } catch (e) { /* ignore */ } if (jingleSrc === src) jingleSrc = null; };
    } catch (e) { /* ignore */ }
  }

  function sfx(name) { if (JINGLES[name]) jingle(name); }

  function setEnabled(on) {
    on = !!on;
    if (on === enabled) return;
    enabled = on;
    try {
      if (!on) {
        stopLoop(0.25);
        if (jingleSrc) { try { jingleSrc.stop(); } catch (e) { /* ignore */ } jingleSrc = null; }
        jingleOn = 0;
        applyLevel();
      } else {
        applyLevel();
        startWant();
      }
    } catch (e) { /* ignore */ }
  }

  // page hidden (tab switch, app to background, screen off): fade out, then suspend the shared AudioContext
  function setHidden(h) {
    h = !!h;
    if (h === hidden) return;
    hidden = h;
    try {
      clearTimeout(susTimer);
      if (!ctx) return;
      if (h) {
        applyLevel(true);
        susTimer = setTimeout(function () { if (hidden && ctx && ctx.suspend) { var p = ctx.suspend(); if (p && p.catch) p.catch(function () {}); } }, 200);
      } else {
        if (ctx.state === 'suspended' && ctx.resume) { var p2 = ctx.resume(); if (p2 && p2.catch) p2.catch(function () {}); }
        applyLevel();
        if (want) startWant();
        if (cur) { prefGen++; prefArm(PREF_DELAY); }
      }
    } catch (e) { /* ignore */ }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () { setHidden(document.hidden); });
    window.addEventListener('pagehide', function () { setHidden(true); });
    window.addEventListener('pageshow', function () { setHidden(document.hidden); });
  }

  function bytes() {
    var n = 0;
    cacheKeys().forEach(function (k) { n += cache[k].buf.length * 4; });
    Object.keys(jcache).forEach(function (k) { n += jcache[k].length * 4; });
    return n;
  }

  window.Music = {
    SR: SR, MAX_TRACKS: MAX_TRACKS,
    tracks: Object.keys(TRACKS), jingles: Object.keys(JINGLES),
    setContext: setContext, scene: scene, jingle: jingle, sfx: sfx, duck: duck, busy: busy, stop: stop, setEnabled: setEnabled,
    isEnabled: function () { return enabled; },
    canRender: canRender,
    status: function () {
      return { enabled: enabled, ducked: ducked, hidden: hidden, jingleOn: jingleOn, playing: cur ? cur.key : null, want: want ? want.key : null,
        cached: cacheKeys(), renderMs: renderMs, renderN: renderN, loadMs: loadMs, srcs: srcOf, fileOk: fileOk, idb: Object.keys(idx).length, idbHung: idbHung, jingles: Object.keys(jcache), bytes: bytes(), ctx: !!ctx };
    },
    info: function (name, world) {
      var c = compose(name, world);
      if (!c) return null;
      return { bpm: Math.round(c.bpm * 10) / 10, bars: c.bars, dur: c.dur, key: NOTE_NAMES[mod(c.root, 12)] + (c.scale === 'maj' ? ' major' : (c.scale === 'min' ? ' minor' : ' harmonic minor')), leadErr: c.leadErr };
    },
    // test hooks
    _compose: compose, _composeJingle: composeJingle, _getTrack: getTrack, _getJingle: getJingle,
    // build-tool / test hooks: runtime render of one asset (never touches files or the cache), file settings
    _render: function (name, world) { var c = world ? compose(name, world) : composeJingle(name); return c ? renderComp(c) : Promise.resolve(null); },
    _fileName: fileName, PAD: PAD, BASE: BASE, _setBase: function (b) { BASE = b; fileOk = null; }, _setFiles: function (on) { useFiles = !!on; fileOk = null; }, _setSlice: function (ms) { sliceMs = ms; }, _cacheCount: function () { return cacheKeys().length; },
    // IndexedDB cache hooks (tests): key = track:world@<renderer sig><composition hash><salt>
    IDB_MAX: IDB_MAX, _cacheKey: function (name, world) { return keyFor(name, world ? worldOf(world) : 0); }, _sigOf: compSig,
    _setIdb: idbReset, _setIdbMax: function (n) { IDB_MAX = n; }, _setIdbTimeout: function (ms) { IDB_TIMEOUT = ms; }, _setSalt: function (x) { salt = x || ''; },
    _setChunk: function (n) { CHUNK = n; }, _setSeg: function (s) { SEG = s; }, _setCalm: function (ms) { SCENE_CALM = ms; CAST_CALM = ms * 0.4; calmUntil = 0; busyOn = false; }, _setPref: function (d, r, nx) { PREF_DELAY = d; PREF_RETRY = r; PREF_NEXT = nx; }, _prefDone: function () { return Object.keys(prefDone); }, _idb: function () { var o = {}; Object.keys(idx).forEach(function (k) { o[k] = idx[k]; }); return o; },
    _flushStore: function () { return storeQ; }, _clearMem: function () { cache = {}; jcache = {}; },
    _idbDestroy: function (name) {
      return new Promise(function (res) { try { var f = idbFactory || window.indexedDB, r = f.deleteDatabase(name || DB_NAME); r.onsuccess = r.onerror = r.onblocked = function () { res(); }; } catch (e) { res(); } });
    }
  };
})();
