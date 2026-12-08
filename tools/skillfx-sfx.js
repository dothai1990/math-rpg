/* Skill-FX sound effects (MOCKUP). Pure WebAudio synthesis in the same style as Snd in js/game.js: no audio files.
   Every function is standalone: it only needs an AudioContext (SkillSfx.ctx) and can be copied into the game's Snd object
   (tone / whoosh helpers are the same signatures as the game's: tone(freq, dur, type, vol, delay, slideTo)).
   Names (call as SkillSfx.play(name, opts)):
     cast        orb spawns: rising filtered-noise whoosh + sawtooth glide         (round start, 0 ms)
     tick        urgency tick; opts.rate 0..1 -> pitch/loudness                      (timer loop: 1/s at 100%, 2/s at 70%, 6/s at 15%)
     slashUp     light rising whoosh                                                 (move 1, 150 ms)
     shatter     glass/crystal break, tinted by opts.el (7 elements)                 (orb break, 210 ms)
     charge      short rising "charge" with tremolo                                  (hit-stop pause, 360-620 ms)
     slashDown   heavy low whoosh                                                    (move 2 wind-up, 640 ms)
     thud        impact thud + noise crack                                           (monster hit, 780 ms)
     hit         the existing game's hit blip + damage tick                          (800 ms)
     orbHit      wrong answer: orb slams into the hero                               (enemyAttack impact, 360 ms into the fx)
     whiz        dodge: orb whizzing past (doppler sweep)                            (dodge fx +100 ms)
     fizzle      dodge: orb fizzles out, tiny falling sparkles                       (dodge fx +620 ms)
*/
(function (root) {
  'use strict';
  var S = {
    ctx: null, on: true,
    ensure: function () {
      if (!this.ctx) { try { var C = window.AudioContext || window.webkitAudioContext; if (C) this.ctx = new C(); } catch (e) { this.ctx = null; } }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return !!this.ctx;
    },
    tone: function (freq, dur, type, vol, delay, slideTo) {
      var c = this.ctx; if (!c || !this.on) return;
      var t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.03);
    },
    /** filtered-noise sweep: type bandpass|highpass|lowpass, f0 -> f1 over dur, peak vol at 25% */
    noise: function (type, f0, f1, dur, vol, delay, Q) {
      var c = this.ctx; if (!c || !this.on) return;
      var t = c.currentTime + (delay || 0), len = Math.max(1, Math.floor(c.sampleRate * dur)), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0), i;
      for (i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = c.createBufferSource(); src.buffer = buf;
      var f = c.createBiquadFilter(); f.type = type; f.Q.value = Q || 1.5; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      var g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(c.destination); src.start(t);
    },
    play: function (name, o) {
      o = o || {}; var T = this.tone.bind(this), N = this.noise.bind(this), r = Math.random;
      switch (name) {
        case 'cast': N('bandpass', 300, 3200, 0.45, 0.3, 0, 2.2); T(240, 0.35, 'sawtooth', 0.05, 0, 620); T(480, 0.3, 'sine', 0.05, 0.08, 1100); break;
        case 'tick': { var k = Math.max(0, Math.min(1, o.rate || 0)); T(900 + 700 * k, 0.045, 'square', 0.05 + 0.05 * k); if (k > 0.6) T(1300 + 600 * k, 0.03, 'triangle', 0.04, 0.02); break; }
        case 'slashUp': N('bandpass', 500, 4600, 0.24, 0.32, 0, 3); T(420, 0.2, 'triangle', 0.05, 0, 1400); break;
        case 'shatter': this.shatter(o.el || 'fire'); break;
        case 'charge': { var c = this.ctx; if (!c || !this.on) return; var t = c.currentTime, os = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
          os.type = 'triangle'; os.frequency.setValueAtTime(220, t); os.frequency.exponentialRampToValueAtTime(1000, t + 0.28);
          lfo.frequency.value = 26; lg.gain.value = 0.04; lfo.connect(lg); lg.connect(g.gain);
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
          os.connect(g); g.connect(c.destination); os.start(t); lfo.start(t); os.stop(t + 0.33); lfo.stop(t + 0.33); break; }
        case 'slashDown': N('bandpass', 180, 1900, 0.34, 0.5, 0, 1.4); T(160, 0.3, 'sawtooth', 0.07, 0, 420); break;
        case 'thud': T(150, 0.3, 'sine', 0.3, 0, 38); T(90, 0.22, 'square', 0.1, 0, 40); N('lowpass', 2600, 160, 0.2, 0.45, 0, 0.8); break;
        case 'hit': T(220, 0.18, 'square', 0.1, 0, 80); T(440, 0.1, 'triangle', 0.07, 0); T(880, 0.07, 'triangle', 0.06, 0.04); break;
        case 'orbHit': N('lowpass', 2200, 140, 0.26, 0.5, 0, 0.9); T(180, 0.28, 'sine', 0.26, 0, 50); T(160, 0.25, 'square', 0.1, 0, 60); break;
        case 'whiz': N('bandpass', 3400, 700, 0.5, 0.34, 0, 5); T(1500, 0.45, 'sine', 0.04, 0, 420); break;
        case 'fizzle': { for (var i = 0; i < 6; i++) T(1900 - i * 170 + r() * 160, 0.09, 'sine', 0.06, i * 0.045, 700 - i * 40); N('highpass', 5200, 2400, 0.25, 0.1, 0, 1); break; }
        default: break;
      }
    },
    /** crystal / glass break: bright noise crack + random high pings; the element adds its own colour */
    shatter: function (el) {
      var T = this.tone.bind(this), N = this.noise.bind(this), r = Math.random, i;
      N('highpass', 3200, 7000, 0.22, 0.4, 0, 0.9);
      for (i = 0; i < 7; i++) T(2300 + r() * 3200, 0.1 + r() * 0.12, 'sine', 0.07, 0.01 + i * 0.022, 900 + r() * 700);
      switch (el) {
        case 'fire': N('lowpass', 1800, 300, 0.3, 0.3, 0.02, 0.7); T(120, 0.25, 'sawtooth', 0.06, 0, 60); break;                       // crackle + low burst
        case 'water': for (i = 0; i < 4; i++) T(500 + r() * 400, 0.12, 'sine', 0.09, 0.03 + i * 0.05, 1500 + r() * 800); break;       // bubbly pops
        case 'leaf': N('bandpass', 4200, 2600, 0.3, 0.28, 0.02, 1.2); break;                                                         // rustle
        case 'ice': for (i = 0; i < 4; i++) T(3600 + r() * 1800, 0.18, 'triangle', 0.06, i * 0.03, 3000); break;                     // chimes
        case 'dark': T(260, 0.4, 'sawtooth', 0.07, 0, 60); T(268, 0.4, 'sawtooth', 0.06, 0, 62); break;                              // detuned low drop
        case 'poison': for (i = 0; i < 4; i++) T(240 + r() * 120, 0.14, 'sine', 0.1, i * 0.05, 700 + r() * 300); break;               // glug glug
        default: T(900, 0.12, 'square', 0.07, 0, 3600); N('bandpass', 5200, 900, 0.18, 0.3, 0, 4); break;                              // lightning zap
      }
    },
    /** urgency tick loop for the mockup: getFrac() -> share of the time left; 1 tick/s at 100 %, up to ~6/s at 15 % */
    startTicks: function (getFrac) {
      var self = this, stop = false;
      (function loop() {
        if (stop) return;
        var f = getFrac(), k = f > 0.7 ? 0 : (0.7 - f) / 0.55, interval = f > 0.7 ? 1000 : Math.max(160, 1000 - 840 * Math.min(1, k));
        if (f < 1) self.play('tick', { rate: Math.min(1, k) });
        setTimeout(loop, interval);
      })();
      return function () { stop = true; };
    }
  };
  root.SkillSfx = S;
})(window);
