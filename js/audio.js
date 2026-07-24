'use strict';

// ---------------------------------------------------------------------------
// AUDIO: WebAudio chiptune sequencer + SFX. All music is original, generated
// from tiny note patterns (square lead, triangle bass, noise drums).
// ---------------------------------------------------------------------------
const AUDIO = {
  ctx: null, master: null, musicGain: null, sfxGain: null,
  muted: false, seq: null, engineOsc: null, engineGain: null,

  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { return; }
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.5;
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.7;
    this.sfxGain.connect(this.master);
  },

  resume() {
    if (!this.ctx) return;
    const startQueuedAudio = () => {
      // A chiptune requested before WebAudio was unlocked must be started here;
      // previously only blocked MP3 files were retried.
      if (this._pending && this.ctx.state === 'running') {
        const pending = this._pending;
        this._pending = null;
        this.playMusic(pending);
      }
      // A queued music file may have been blocked by autoplay policy — retry
      // directly inside (or immediately after) the user's input gesture.
      if (this._fileSrc && this._fileEl && this._fileEl.paused) {
        try { const p = this._fileEl.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
      }
    };
    if (this.ctx.state === 'suspended') {
      try {
        const resumed = this.ctx.resume();
        if (resumed && resumed.then) resumed.then(startQueuedAudio).catch(() => {});
      } catch (e) {}
    }
    startQueuedAudio();
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    if (this._fileEl) this._fileEl.volume = this.muted ? 0 : 0.5;
    if (!this.muted) this.resume();
    return this.muted;
  },

  // ---- music file playback (mp3 etc., for menu screens) ---------------------
  playFile(src) {
    if (this._fileSrc === src) return; // already playing/queued — keep it seamless
    this.stopMusic();
    this._fileSrc = src;
    if (!this._fileEl) {
      this._fileEl = new Audio();
      this._fileEl.loop = true;
      this._fileEl.preload = 'auto';
    }
    this._fileEl.src = src;
    this._fileEl.volume = this.muted ? 0 : 0.5;
    try {
      const p = this._fileEl.play();
      if (p && p.catch) p.catch(() => {}); // blocked until first user gesture
    } catch (e) {}
  },

  stopFile() {
    this._fileSrc = null;
    if (this._fileEl) this._fileEl.pause();
  },

  note(midi) { return 440 * Math.pow(2, (midi - 69) / 12); },

  // ---- music themes: original patterns, 16 steps of 8th notes -------------
  THEMES: {
    title:  { bpm: 112, root: 60, minor: false,
      lead: [0,null,4,7, 12,null,7,4, 9,null,7,4, 5,4,2,null],
      bass: [0,0,7,0, 5,5,4,5, 0,0,7,0, 2,2,7,7] },
    plains: { bpm: 128, root: 62, minor: false,
      lead: [0,4,7,null, 9,7,4,null, 0,4,7,9, 12,null,7,null],
      bass: [0,0,0,7, 5,5,5,4, 0,0,0,7, 4,4,7,7] },
    cove:   { bpm: 100, root: 57, minor: false,
      lead: [7,null,9,12, null,9,7,null, 4,null,7,9, 7,null,4,null],
      bass: [0,null,0,5, 4,null,4,7, 0,null,0,5, 7,null,7,5] },
    frost:  { bpm: 120, root: 64, minor: true,
      lead: [0,null,3,7, 8,7,3,null, 0,3,7,10, 8,null,7,3],
      bass: [0,0,3,0, 5,5,3,5, 0,0,3,0, 7,7,5,3] },
    dunes:  { bpm: 106, root: 55, minor: true,
      lead: [0,3,null,5, 7,null,5,3, 0,3,5,7, 10,7,5,null],
      bass: [0,0,5,0, 3,3,7,3, 0,0,5,0, 7,5,3,0] },
    farm:   { bpm: 122, root: 60, minor: false,
      lead: [0,4,7,9, 7,4,2,null, 0,4,7,12, 9,7,4,null],
      bass: [0,0,5,0, 4,4,5,7, 0,0,5,0, 2,2,7,7] },
    neon:   { bpm: 134, root: 57, minor: true,
      lead: [12,12,null,10, 7,null,3,7, 12,12,14,12, 10,null,7,null],
      bass: [0,0,0,0, 3,3,3,3, 5,5,5,5, 7,7,7,7] },
    fanfare:{ bpm: 120, root: 60, minor: false,
      lead: [0,4,7,12, null,12,null,12, 11,12,null,null, null,null,null,null],
      bass: [0,0,5,7, null,7,null,7, 0,0,null,null, null,null,null,null] }
  },

  TRACK_THEMES: ['plains', 'cove', 'frost', 'dunes', 'neon', 'farm'],

  playMusic(name) {
    this.stopMusic();
    if (!this.ctx || this.muted) { this._pending = name; return; }
    const th = this.THEMES[name];
    if (!th) return;
    const stepDur = 60 / th.bpm / 2; // 8th notes
    const seq = { step: 0, nextT: this.ctx.currentTime + 0.05, timer: null, theme: th, stepDur };
    seq.timer = setInterval(() => {
      if (!this.ctx) return;
      while (seq.nextT < this.ctx.currentTime + 0.15) {
        this.scheduleStep(seq, seq.nextT);
        seq.nextT += stepDur;
        seq.step = (seq.step + 1) % 16;
      }
    }, 40);
    this.seq = seq;
  },

  scheduleStep(seq, t) {
    const th = seq.theme, i = seq.step;
    const leadDeg = th.lead[i], bassDeg = th.bass[i];
    if (leadDeg != null) this.tone(this.note(th.root + leadDeg), t, seq.stepDur * 0.9, 'square', 0.10, this.musicGain);
    if (bassDeg != null) this.tone(this.note(th.root - 12 + bassDeg), t, seq.stepDur * 0.95, 'triangle', 0.16, this.musicGain);
    if (i % 4 === 0) this.kick(t);
    if (i % 4 === 2) this.hat(t);
  },

  tone(freq, t, dur, type, vol, dest) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.02);
  },

  kick(t) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g); g.connect(this.musicGain);
    o.start(t); o.stop(t + 0.15);
  },

  hat(t) { this.noise(t, 0.04, 6000, 0.05, this.musicGain); },

  noise(t, dur, freq, vol, dest) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest || this.sfxGain);
    src.start(t); src.stop(t + dur + 0.02);
  },

  // stops ALL music: the chiptune sequencer and any playing file
  stopMusic() {
    if (this.seq) { clearInterval(this.seq.timer); this.seq = null; }
    this._pending = null;
    this.stopFile();
  },

  // ---- SFX -----------------------------------------------------------------
  sfx(name) {
    if (!this.ctx || this.muted) return;
    this.resume();
    const t = this.ctx.currentTime;
    switch (name) {
      case 'beep':   this.tone(this.note(84), t, 0.09, 'square', 0.15); break;
      case 'go':     this.tone(this.note(96), t, 0.35, 'square', 0.18); break;
      case 'click':  this.tone(this.note(90), t, 0.04, 'square', 0.1); break;
      case 'select': this.tone(this.note(88), t, 0.06, 'square', 0.12); this.tone(this.note(95), t + 0.07, 0.12, 'square', 0.12); break;
      case 'tick':   this.tone(this.note(98), t, 0.03, 'square', 0.08); break;
      case 'itemget':
        [88, 92, 95, 100].forEach((n, i) => this.tone(this.note(n), t + i * 0.05, 0.07, 'square', 0.11));
        break;
      case 'boost':
        this.noise(t, 0.35, 800, 0.14);
        this.tone(220, t, 0.3, 'sawtooth', 0.08);
        this.tone(440, t + 0.05, 0.25, 'sawtooth', 0.06);
        break;
      case 'hit':
        this.tone(300, t, 0.2, 'square', 0.16);
        this.tone(120, t + 0.05, 0.25, 'square', 0.14);
        break;
      case 'bump':
        this.noise(t, 0.08, 150, 0.15);
        this.tone(80, t, 0.1, 'sine', 0.18);
        break;
      case 'spin':
        [70, 66, 62, 58].forEach((n, i) => this.tone(this.note(n), t + i * 0.06, 0.08, 'square', 0.1));
        break;
      case 'throw':  this.tone(this.note(76), t, 0.08, 'square', 0.09); break;
      case 'hop':    this.tone(500, t, 0.07, 'square', 0.08); this.tone(700, t + 0.05, 0.07, 'square', 0.07); break;
      case 'star':
        [96, 100, 103, 108].forEach((n, i) => this.tone(this.note(n), t + i * 0.04, 0.06, 'square', 0.09));
        break;
      case 'zap':    this.noise(t, 0.5, 200, 0.2); this.tone(80, t, 0.4, 'sawtooth', 0.12); break;
      case 'lap':
        [91, 95, 98, 103].forEach((n, i) => this.tone(this.note(n), t + i * 0.07, 0.1, 'square', 0.12));
        break;
      case 'splash': this.noise(t, 0.3, 500, 0.14); break;
      case 'rescue': [60, 64, 68, 72].forEach((n, i) => this.tone(this.note(n), t + i * 0.08, 0.12, 'triangle', 0.12)); break;
      case 'finish':
        [84, 88, 91, 96, 96].forEach((n, i) => this.tone(this.note(n), t + i * 0.12, 0.18, 'square', 0.13));
        break;
    }
  },

  // ---- engine hum (continuous, pitch follows speed) ------------------------
  engineStart() {
    if (!this.ctx || this.engineOsc) return;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900;
    this.engineOsc.connect(f); f.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start();
  },

  engineSet(ratio, on) {
    if (!this.engineOsc) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(55 + ratio * 140, t, 0.08);
    this.engineGain.gain.setTargetAtTime(this.muted || !on ? 0 : 0.05 + ratio * 0.03, t, 0.1);
  },

  engineStop() {
    if (!this.engineOsc) return;
    try { this.engineOsc.stop(); } catch (e) {}
    this.engineOsc = null; this.engineGain = null;
  }
};
