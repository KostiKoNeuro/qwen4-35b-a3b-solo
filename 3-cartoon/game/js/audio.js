/* ============================================================
   audio.js — Web Audio sound effects + music playback
   All SFX are synthesized; music is a pre-generated mp3.
   ============================================================ */
"use strict";

const AudioEngine = {
  ctx: null,
  master: null,
  showBus: null,       // per-show gain: all SFX of one playback
  musicGain: null,
  musicEl: null,
  musicSrcNode: null,
  noiseBuf: null,
  liveSources: [],     // sources to stop on replay
  started: false,

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    // white-noise buffer (2 s)
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // music element -> gain -> master
    this.musicEl = new Audio("assets/music.mp3");
    this.musicEl.preload = "auto";
    try {
      this.musicSrcNode = this.ctx.createMediaElementSource(this.musicEl);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicSrcNode.connect(this.musicGain);
      this.musicGain.connect(this.master);
    } catch (e) {
      console.warn("music routing failed", e);
    }
  },

  resume() { if (this.ctx && this.ctx.state === "suspended") this.ctx.resume(); },
  get now() { return this.ctx ? this.ctx.currentTime : 0; },

  /* ---------- small building blocks ---------- */
  _track(src, stopTime) { this.liveSources.push({ src, stopTime }); },

  _noiseSrc(loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = loop;
    return s;
  },

  _env(g, t0, a, peak, dec, sus = 0.0001) {
    const p = g.gain;
    p.setValueAtTime(0.0001, t0);
    p.linearRampToValueAtTime(peak, t0 + a);
    p.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t0 + a + dec);
  },

  /* ---------- SFX ---------- */

  wind(t0, dur) {
    const ctx = this.ctx, bus = this.showBus;
    const s = this._noiseSrc(true);
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 380; f.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.value = 0;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.035;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    s.connect(f); f.connect(g); g.connect(bus);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.075, t0 + 1.5);
    g.gain.setValueAtTime(0.075, t0 + dur - 2);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    s.start(t0); s.stop(t0 + dur + 0.1); lfo.start(t0); lfo.stop(t0 + dur + 0.1);
    this._track(s, t0 + dur + 0.2); this._track(lfo, t0 + dur + 0.2);
  },

  whoosh(t0, dur = 0.5, f0 = 300, f1 = 1400, vol = 0.25) {
    const ctx = this.ctx;
    const s = this._noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ctx.createGain();
    this._env(g, t0, dur * 0.35, vol, dur * 0.65);
    s.connect(f); f.connect(g); g.connect(this.showBus);
    s.start(t0); s.stop(t0 + dur + 0.05);
    this._track(s, t0 + dur + 0.1);
  },

  poof(t0, vol = 0.5, big = false) {
    const ctx = this.ctx;
    const s = this._noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = "lowpass";
    f.frequency.setValueAtTime(big ? 1100 : 800, t0);
    f.frequency.exponentialRampToValueAtTime(180, t0 + (big ? 0.7 : 0.4));
    const g = ctx.createGain();
    this._env(g, t0, 0.02, vol, big ? 0.75 : 0.45);
    s.connect(f); f.connect(g); g.connect(this.showBus);
    s.start(t0); s.stop(t0 + 1.2);
    // thud
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(big ? 90 : 70, t0);
    o.frequency.exponentialRampToValueAtTime(40, t0 + 0.25);
    const og = ctx.createGain(); this._env(og, t0, 0.01, vol * 0.8, 0.3);
    o.connect(og); og.connect(this.showBus);
    o.start(t0); o.stop(t0 + 0.5);
    this._track(s, t0 + 1.3); this._track(o, t0 + 0.6);
  },

  boing(t0, f = 300, vol = 0.3) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = "triangle";
    const p = o.frequency;
    p.setValueAtTime(f * 1.9, t0);
    p.exponentialRampToValueAtTime(f * 0.55, t0 + 0.12);
    p.exponentialRampToValueAtTime(f * 1.25, t0 + 0.22);
    p.exponentialRampToValueAtTime(f * 0.75, t0 + 0.34);
    const g = ctx.createGain(); this._env(g, t0, 0.01, vol, 0.4);
    o.connect(g); g.connect(this.showBus);
    o.start(t0); o.stop(t0 + 0.55);
    this._track(o, t0 + 0.6);
  },

  pop(t0, vol = 0.35) {
    const ctx = this.ctx;
    const s = this._noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 900;
    const g = ctx.createGain(); this._env(g, t0, 0.005, vol, 0.09);
    s.connect(f); f.connect(g); g.connect(this.showBus);
    s.start(t0); s.stop(t0 + 0.15);
    this._track(s, t0 + 0.2);
  },

  ding(t0, freq = 1318, vol = 0.22, dec = 0.9) {
    const ctx = this.ctx;
    [1, 2.0, 3.01].forEach((mul, i) => {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.value = freq * mul;
      const g = ctx.createGain();
      this._env(g, t0, 0.005, vol / (i * 1.6 + 1), dec / (i + 1));
      o.connect(g); g.connect(this.showBus);
      o.start(t0); o.stop(t0 + dec + 0.2);
      this._track(o, t0 + dec + 0.3);
    });
  },

  caw(t0, vol = 0.3) {
    const ctx = this.ctx;
    for (let i = 0; i < 2; i++) {
      const t = t0 + i * 0.18;
      const o = ctx.createOscillator(); o.type = "square";
      o.frequency.setValueAtTime(560, t);
      o.frequency.exponentialRampToValueAtTime(330, t + 0.12);
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1300; f.Q.value = 2;
      const g = ctx.createGain(); this._env(g, t, 0.015, vol, 0.13);
      o.connect(f); f.connect(g); g.connect(this.showBus);
      o.start(t); o.stop(t + 0.2);
      this._track(o, t + 0.25);
    }
  },

  sneeze(t0) {
    const ctx = this.ctx;
    // inhale
    const s1 = this._noiseSrc();
    const f1 = ctx.createBiquadFilter(); f1.type = "bandpass"; f1.Q.value = 3;
    f1.frequency.setValueAtTime(350, t0);
    f1.frequency.exponentialRampToValueAtTime(1400, t0 + 0.35);
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, t0);
    g1.gain.linearRampToValueAtTime(0.28, t0 + 0.33);
    g1.gain.linearRampToValueAtTime(0.0001, t0 + 0.38);
    s1.connect(f1); f1.connect(g1); g1.connect(this.showBus);
    s1.start(t0); s1.stop(t0 + 0.45);
    // burst "ACHOO"
    const t = t0 + 0.38;
    const s2 = this._noiseSrc();
    const f2 = ctx.createBiquadFilter(); f2.type = "highpass"; f2.frequency.value = 700;
    const g2 = ctx.createGain(); this._env(g2, t, 0.01, 0.5, 0.28);
    s2.connect(f2); f2.connect(g2); g2.connect(this.showBus);
    s2.start(t); s2.stop(t + 0.4);
    const o = ctx.createOscillator(); o.type = "sawtooth";
    o.frequency.setValueAtTime(700, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.25);
    const of = ctx.createBiquadFilter(); of.type = "bandpass"; of.frequency.value = 900; of.Q.value = 1.5;
    const og = ctx.createGain(); this._env(og, t, 0.01, 0.25, 0.25);
    o.connect(of); of.connect(og); og.connect(this.showBus);
    o.start(t); o.stop(t + 0.35);
    this._track(s1, t0 + 0.5); this._track(s2, t + 0.45); this._track(o, t + 0.4);
  },

  snap(t0) {
    const ctx = this.ctx;
    const s = this._noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 2600;
    const g = ctx.createGain(); this._env(g, t0, 0.003, 0.4, 0.05);
    s.connect(f); f.connect(g); g.connect(this.showBus);
    s.start(t0); s.stop(t0 + 0.1);
    this._track(s, t0 + 0.15);
  },

  clink(t0) {
    this.ding(t0, 2600, 0.14, 0.18);
    this.ding(t0 + 0.06, 3400, 0.1, 0.14);
  },

  bell(t0) {
    const ctx = this.ctx;
    const partials = [1, 2.0, 2.76, 5.4, 8.93];
    const gains = [0.5, 0.3, 0.22, 0.12, 0.07];
    partials.forEach((mul, i) => {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.value = 174 * mul * (1 + (i % 2 ? 0.002 : -0.002));
      const g = ctx.createGain();
      this._env(g, t0, 0.008, gains[i] * 0.5, 2.6 / (i * 0.5 + 1));
      o.connect(g); g.connect(this.showBus);
      o.start(t0); o.stop(t0 + 3.2);
      this._track(o, t0 + 3.3);
    });
  },

  rocket(t0, dur = 0.9) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(380, t0);
    o.frequency.exponentialRampToValueAtTime(1250, t0 + dur);
    const vib = ctx.createOscillator(); vib.frequency.value = 26;
    const vibG = ctx.createGain(); vibG.gain.value = 18;
    vib.connect(vibG); vibG.connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.07, t0 + 0.1);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.showBus);
    o.start(t0); o.stop(t0 + dur + 0.05);
    vib.start(t0); vib.stop(t0 + dur + 0.05);
    this._track(o, t0 + dur + 0.1); this._track(vib, t0 + dur + 0.1);
  },

  boom(t0, vol = 0.55, big = false) {
    const ctx = this.ctx;
    const s = this._noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = "lowpass";
    f.frequency.setValueAtTime(big ? 500 : 320, t0);
    f.frequency.exponentialRampToValueAtTime(90, t0 + 0.5);
    const g = ctx.createGain(); this._env(g, t0, 0.008, vol, big ? 0.8 : 0.5);
    s.connect(f); f.connect(g); g.connect(this.showBus);
    s.start(t0); s.stop(t0 + 1.1);
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(big ? 70 : 55, t0);
    o.frequency.exponentialRampToValueAtTime(32, t0 + 0.4);
    const og = ctx.createGain(); this._env(og, t0, 0.01, vol * 0.9, 0.55);
    o.connect(og); og.connect(this.showBus);
    o.start(t0); o.stop(t0 + 0.9);
    this._track(s, t0 + 1.2); this._track(o, t0 + 0.95);
  },

  shimmer(t0, dur = 1.0) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(2100, t0);
    o.frequency.exponentialRampToValueAtTime(760, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.06, t0 + dur * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.showBus);
    o.start(t0); o.stop(t0 + dur + 0.05);
    this._track(o, t0 + dur + 0.1);
    // faint high sparkle
    this.ding(t0 + dur * 0.8, 3135, 0.05, 0.5);
  },

  crackleStart(t0, until) {
    const ctx = this.ctx;
    // sparse tick buffer, 1 s
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = Math.random() < 0.004 ? (Math.random() * 2 - 1) * 0.9 : (Math.random() * 2 - 1) * 0.03;
    }
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 2800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.5, t0 + 0.15);
    g.gain.setValueAtTime(0.5, until - 1.2);
    g.gain.linearRampToValueAtTime(0.0001, until);
    s.connect(f); f.connect(g); g.connect(this.showBus);
    s.start(t0); s.stop(until + 0.1);
    this._track(s, until + 0.2);
  },

  tada(t0) {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.ding(t0 + i * 0.11, f, 0.16, 0.7));
  },

  sadWah(t0) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = "triangle";
    o.frequency.setValueAtTime(392, t0);
    o.frequency.exponentialRampToValueAtTime(370, t0 + 0.3);
    const o2 = ctx.createOscillator(); o2.type = "triangle";
    o2.frequency.setValueAtTime(349, t0 + 0.35);
    o2.frequency.exponentialRampToValueAtTime(294, t0 + 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.14, t0 + 0.08);
    g.gain.setValueAtTime(0.14, t0 + 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t0 + 0.35);
    g.gain.linearRampToValueAtTime(0.14, t0 + 0.42);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.0);
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1200;
    o.connect(g); o2.connect(g); g.connect(f); f.connect(this.showBus);
    o.start(t0); o.stop(t0 + 0.4);
    o2.start(t0 + 0.35); o2.stop(t0 + 1.05);
    this._track(o, t0 + 0.45); this._track(o2, t0 + 1.1);
  },

  /* ---------- show control ---------- */

  startShow(dur) {
    this.init();
    this.resume();
    this.stopShow();

    const t0 = this.now + 0.06;
    this.showBus = this.ctx.createGain();
    this.showBus.gain.value = 1;
    this.showBus.connect(this.master);

    // ---- music ----
    if (this.musicGain) {
      const g = this.musicGain.gain;
      g.cancelScheduledValues(t0);
      g.setValueAtTime(0.0001, t0);
      g.linearRampToValueAtTime(0.85, t0 + 1.2);
      g.setValueAtTime(0.85, t0 + dur - 3.5);
      g.linearRampToValueAtTime(0.0001, t0 + dur);
    }
    this.musicEl.currentTime = 0;
    this.musicEl.play().catch(e => console.warn("music play failed", e));

    // ---- ambience ----
    this.wind(t0, dur + 0.5);

    // ---- scripted SFX (times in show seconds) ----
    const S = (fn, t, ...a) => fn.call(this, t0 + t, ...a);

    S(this.caw, 4.6);  S(this.caw, 5.7);            // crow on the fence
    S(this.ding, 6.7, 1568, 0.18, 0.7);             // idea!
    for (let i = 0; i < 4; i++) S(this.whoosh, 7.7 + i * 0.5, 0.4, 250, 1100, 0.16); // fan
    S(this.poof, 9.7, 0.3);                          // snow blows back
    S(this.sneeze, 10.35);
    S(this.snap, 10.95);                             // branch snaps
    S(this.pop, 12.5, 0.4); S(this.boing, 12.55, 240, 0.25);  // umbrella opens
    S(this.whoosh, 13.4, 0.4, 600, 300, 0.1);        // lying down rustle
    S(this.caw, 14.55, 0.32);                        // crow!
    S(this.whoosh, 14.7, 0.5, 400, 1600, 0.2);       // swoop
    for (let i = 0; i < 4; i++) S(this.boing, 15.1 + i * 0.32, 200 + i * 30, 0.16); // chase hops
    S(this.clink, 16.5);                             // glasses drop
    S(this.whoosh, 17.5, 0.8, 200, 700, 0.14);       // cloud wind
    S(this.poof, 18.35, 0.35);                       // umbrella folds
    S(this.sadWah, 20.6);                            // sad
    S(this.whoosh, 21.7, 1.1, 150, 900, 0.3);        // roll away rumble
    S(this.boing, 22.85, 260, 0.3);                  // bounce
    S(this.poof, 23.25, 0.75, true);                 // crash into drift
    S(this.boing, 24.35, 180, 0.35);                 // pops back up
    S(this.bell, 26.9);                              // midnight bell
    // fireworks: launch times + burst sizes
    const fw = [[27.5, 0.9, 0.4], [28.2, 1.1, 0.45], [29.0, 0.8, 0.35], [29.9, 1.4, 0.7]];
    fw.forEach(([lt, dur, vol]) => { S(this.rocket, lt, dur); S(this.boom, lt + dur, vol, vol > 0.5); });
    S(this.shimmer, 30.4, 1.0);                      // spark drifts down
    S(this.ding, 31.35, 2093, 0.2, 1.2);             // sparkler ignites!
    S(this.crackleStart, 31.4, t0 + dur - 0.5);
    S(this.tada, 32.7);                              // kids arrive
    S(this.pop, 35.75, 0.35);                        // umbrella pops open again
    S(this.ding, 35.6, 1046.5, 0.15, 1.5);           // finale chime
    S(this.ding, 36.2, 1318.5, 0.13, 1.6);
    S(this.ding, 36.8, 1568, 0.12, 1.8);
    // distant finale fireworks (quiet, behind the music swell)
    S(this.boom, 34.1, 0.15);
    S(this.boom, 35.3, 0.15);
    S(this.boom, 36.5, 0.14);
    S(this.boom, 37.6, 0.13);

    this.started = true;
    return t0;
  },

  stopShow() {
    const t = this.now;
    for (const { src } of this.liveSources) {
      try { src.stop(); } catch (e) {}
    }
    this.liveSources = [];
    if (this.showBus) {
      try { this.showBus.gain.cancelScheduledValues(t); this.showBus.disconnect(); } catch (e) {}
      this.showBus = null;
    }
    if (this.musicEl) {
      try { this.musicEl.pause(); this.musicEl.currentTime = 0; } catch (e) {}
    }
  },
};