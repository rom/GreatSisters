// Sound: a small chip-style synthesizer on Web Audio.
//
// Music is composed in the browser: every level has its own song, built
// from a seed in its world's style (scale, tempo, groove, instruments).
// Songs have a chord progression, an A and a B section, a lead melody that
// develops a rhythmic motif, a bass line, fast arpeggios in the style of
// the 8-bit home computers and a drum kit made from filtered noise.
// Sound effects are synthesized the same way; no audio files are needed.

import { rng } from './util.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9, 12, 14],
};

// Chord progressions as scale degrees (0-based).
const PROGS = {
  bright: [[0, 4, 5, 3], [0, 5, 3, 4], [0, 3, 4, 4], [5, 3, 0, 4], [0, 2, 3, 4]],
  dark: [[0, 5, 6, 4], [0, 3, 4, 0], [0, 6, 5, 4], [0, 5, 3, 4], [0, 3, 6, 4]],
};

export const STYLES = {
  meadow: { scale: 'major', root: 60, bpm: 128, prog: 'bright', groove: 'bounce', lead: 'pulse25', swing: 0 },
  candy: { scale: 'lydian', root: 62, bpm: 138, prog: 'bright', groove: 'disco', lead: 'pulse12', swing: 0 },
  clockwork: { scale: 'dorian', root: 57, bpm: 118, prog: 'dark', groove: 'tick', lead: 'pulse25', swing: 0 },
  moonwood: { scale: 'minor', root: 55, bpm: 96, prog: 'dark', groove: 'dream', lead: 'tri', swing: 0.12 },
  lagoon: { scale: 'mixolydian', root: 58, bpm: 108, prog: 'bright', groove: 'swing', lead: 'pulse50', swing: 0.18 },
  clouds: { scale: 'pentatonic', root: 64, bpm: 132, prog: 'bright', groove: 'bounce', lead: 'pulse12', swing: 0 },
  lava: { scale: 'phrygian', root: 52, bpm: 150, prog: 'dark', groove: 'drive', lead: 'saw', swing: 0 },
  nightmare: { scale: 'harmonic', root: 50, bpm: 158, prog: 'dark', groove: 'drive', lead: 'pulse25', swing: 0 },
  boss: { scale: 'harmonic', root: 52, bpm: 168, prog: 'dark', groove: 'drive', lead: 'saw', swing: 0 },
  title: { scale: 'major', root: 60, bpm: 112, prog: 'bright', groove: 'dream', lead: 'pulse25', swing: 0.08 },
  ending: { scale: 'major', root: 60, bpm: 84, prog: 'bright', groove: 'dream', lead: 'tri', swing: 0.1 },
  intro: { scale: 'minor', root: 57, bpm: 80, prog: 'dark', groove: 'dream', lead: 'tri', swing: 0.1 },
};

/** Compose a song (pure data) from a style name and a seed. */
export function compose(styleName, seed) {
  const st = STYLES[styleName] || STYLES.meadow;
  const R = rng(seed * 2654435761);
  const scale = SCALES[st.scale];
  const deg = (d, oct = 0) => {
    const n = scale.length;
    const o = Math.floor(d / n);
    return st.root + scale[((d % n) + n) % n] + (o + oct) * 12;
  };
  const progA = R.pick(PROGS[st.prog]);
  const progB = R.pick(PROGS[st.prog]);
  const bars = [...progA, ...progA, ...progB, ...progA.slice(0, 2), progB[2], 4 % scale.length];
  const steps = 16;
  // Rhythmic motif: which 16ths of a bar start notes (on-beats likely).
  const motif = [];
  for (let i = 0; i < steps; i++) motif.push(i % 4 === 0 ? R.chance(0.9) : i % 2 === 0 ? R.chance(0.55) : R.chance(0.22));
  const motif2 = motif.map((v, i) => (i >= 8 ? R.chance(0.5) : v));
  const lead = [], bass = [], arp = [], drums = [];
  bars.forEach((chord, b) => {
    const chordTones = [chord, chord + 2, chord + 4];
    const m = b % 4 === 3 ? motif2 : motif;
    let prev = chordTones[0] + 7;
    for (let s = 0; s < steps; s++) {
      const t = b * steps + s;
      if (m[s]) {
        let d;
        if (s % 4 === 0) d = R.pick(chordTones) + 7;
        else d = prev + R.pick([-2, -1, 1, 1, 2, -1]);
        // Keep the melody in range and move by small steps.
        if (d > 14) d -= 7;
        if (d < 3) d += 7;
        prev = d;
        let len = 1;
        while (s + len < steps && !m[s + len] && len < 4) len++;
        if (b % 8 === 7 && s >= 12) len = steps - s; // phrase ending
        lead.push([t, deg(d), len]);
      }
      // Bass: root and fifth, octave hops, grooves differ by style.
      const bp = st.groove === 'drive' ? [0, 2, 4, 6, 8, 10, 12, 14] : st.groove === 'swing' ? [0, 6, 8, 14] : st.groove === 'dream' ? [0, 8] : [0, 4, 8, 10, 12];
      if (bp.includes(s)) {
        const fifth = s % 8 === 4 || s === 12 || s === 10;
        bass.push([t, deg(chord + (fifth ? 4 : 0), -2) + (s % 8 === 6 ? 12 : 0), st.groove === 'dream' ? 7 : 2]);
      }
      // Arpeggio: every step a chord tone (C64-style fast arps).
      if (st.groove !== 'drive' || s % 2 === 0) arp.push([t, deg(chordTones[s % 3], 0) - (st.groove === 'dream' ? 0 : 12), 1]);
      // Drums.
      const kick = st.groove === 'drive' ? s % 4 === 0 : st.groove === 'dream' ? s === 0 || s === 10 : s % 8 === 0 || s === 6;
      const snare = st.groove === 'dream' ? s === 8 : s % 8 === 4;
      const hat = st.groove === 'tick' ? true : st.groove === 'dream' ? s % 4 === 2 : s % 2 === 0;
      if (kick) drums.push([t, 'k']);
      if (snare) drums.push([t, 's']);
      if (hat) drums.push([t, s % 4 === 2 ? 'o' : 'h']);
    }
  });
  return { bpm: st.bpm, swing: st.swing, leadWave: st.lead, length: bars.length * steps, lead, bass, arp, drums, style: styleName };
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.musicVol = 0.6;
    this.sfxVol = 0.8;
    this.muted = false;
    this.song = null;
    this.songKey = '';
    this.step = 0;
    this.nextTime = 0;
    this.timer = null;
    this.waves = {};
    this.noise = null;
    this.duck = 1;
  }

  /** Must be called from a user gesture the first time. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(c.destination);
      this.musicBus = c.createGain();
      this.musicBus.gain.value = this.musicVol * 0.5;
      this.musicBus.connect(this.master);
      // A little echo on the music for the "dream" feel.
      const delay = c.createDelay(1);
      delay.delayTime.value = 0.28;
      const fb = c.createGain();
      fb.gain.value = 0.22;
      const wet = c.createGain();
      wet.gain.value = 0.25;
      this.musicBus.connect(delay);
      delay.connect(fb).connect(delay);
      delay.connect(wet).connect(this.master);
      this.sfxBus = c.createGain();
      this.sfxBus.gain.value = this.sfxVol;
      this.sfxBus.connect(this.master);
      for (const [name, duty] of [['pulse12', 0.125], ['pulse25', 0.25], ['pulse50', 0.5]]) this.waves[name] = this.pulseWave(duty);
      const len = c.sampleRate;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  pulseWave(duty) {
    const n = 64;
    const real = new Float32Array(n), imag = new Float32Array(n);
    for (let k = 1; k < n; k++) imag[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    return this.ctx.createPeriodicWave(real, imag);
  }

  setVolumes(music, sfx) {
    this.musicVol = music;
    this.sfxVol = sfx;
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(music * 0.5 * this.duck, this.ctx.currentTime, 0.05);
    this.sfxBus.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  /** Temporarily lower the music (pause menu, jingles). */
  setDuck(v) {
    this.duck = v;
    if (this.ctx) this.musicBus.gain.setTargetAtTime(this.musicVol * 0.5 * v, this.ctx.currentTime, 0.1);
  }

  osc(type, freq, t, dur, vol, bus, opts = {}) {
    const c = this.ctx;
    const o = c.createOscillator();
    if (this.waves[type]) o.setPeriodicWave(this.waves[type]);
    else o.type = type === 'tri' ? 'triangle' : type === 'saw' ? 'sawtooth' : type;
    o.frequency.setValueAtTime(freq, t);
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slide), t + dur);
    if (opts.vibrato) {
      const lfo = c.createOscillator();
      const lg = c.createGain();
      lfo.frequency.value = 5.5;
      lg.gain.value = freq * 0.012;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t + 0.08);
      lfo.stop(t + dur + 0.05);
    }
    const g = c.createGain();
    const a = opts.attack ?? 0.005;
    const r = opts.release ?? 0.06;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol * (opts.sustain ?? 0.8), t + Math.max(a, dur - r));
    g.gain.linearRampToValueAtTime(0, t + dur);
    let node = o.connect(g);
    if (opts.filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.filter;
      node = g.connect(f);
      f.connect(bus);
    } else g.connect(bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noiseHit(t, dur, vol, bus, hp = 1000, lp = 12000, sweep) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f1 = c.createBiquadFilter();
    f1.type = 'highpass';
    f1.frequency.value = hp;
    const f2 = c.createBiquadFilter();
    f2.type = 'lowpass';
    f2.frequency.setValueAtTime(lp, t);
    if (sweep) f2.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f1).connect(f2).connect(g).connect(bus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  // ---- music ------------------------------------------------------------------

  playSong(style, seed = 1) {
    const key = style + ':' + seed;
    if (this.songKey === key && this.timer) return;
    this.stopSong();
    this.songKey = key;
    this.song = compose(style, seed);
    if (!this.ctx) return;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.08;
    this.index = indexSong(this.song);
    this.timer = setInterval(() => this.schedule(), 25);
  }

  stopSong() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.songKey = '';
  }

  /** Restart the current song after unlock (it may have been requested before). */
  resume() {
    if (this.song && !this.timer && this.ctx) {
      const s = this.song;
      this.songKey = '';
      this.playSong(s.style, 0);
      this.song = s;
      this.index = indexSong(s);
    }
  }

  schedule() {
    const c = this.ctx;
    if (!c || !this.song) return;
    if (c.state !== 'running') return;
    const song = this.song;
    const sp = 60 / song.bpm / 4;
    if (this.nextTime < c.currentTime - 0.2) this.nextTime = c.currentTime + 0.02;
    while (this.nextTime < c.currentTime + 0.12) {
      const s = this.step % song.length;
      const swing = s % 2 ? song.swing * sp : 0;
      const t = this.nextTime + swing;
      const ev = this.index[s];
      if (ev) {
        for (const [, n, len] of ev.lead) this.osc(song.leadWave, NOTE(n), t, len * sp * 0.95, 0.16, this.musicBus, { vibrato: len > 2, release: 0.05 });
        for (const [, n, len] of ev.bass) this.osc('tri', NOTE(n), t, len * sp * 0.9, 0.3, this.musicBus, { release: 0.03 });
        for (const [, n] of ev.arp) this.osc('pulse12', NOTE(n), t, sp * 0.5, 0.045, this.musicBus, { attack: 0.002, release: 0.02, filter: 3200 });
        for (const [, k] of ev.drums) this.drum(k, t);
      }
      this.nextTime += sp;
      this.step++;
    }
  }

  drum(k, t) {
    const b = this.musicBus;
    if (k === 'k') this.osc('sine', 150, t, 0.16, 0.55, b, { slide: 40, release: 0.1 });
    else if (k === 's') {
      this.noiseHit(t, 0.14, 0.32, b, 1200, 9000);
      this.osc('tri', 220, t, 0.06, 0.12, b, { slide: 120 });
    } else if (k === 'h') this.noiseHit(t, 0.035, 0.1, b, 7000, 14000);
    else if (k === 'o') this.noiseHit(t, 0.09, 0.08, b, 6000, 14000);
  }

  // ---- effects --------------------------------------------------------------

  sfx(name) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime + 0.005;
    const b = this.sfxBus;
    const seq = (notes, wave = 'pulse25', step = 0.06, vol = 0.22, len = step) => notes.forEach((n, i) => this.osc(wave, NOTE(n), t + i * step, len, vol, b));
    switch (name) {
      case 'jump': this.osc('pulse25', 300, t, 0.16, 0.18, b, { slide: 720 }); break;
      case 'land': this.noiseHit(t, 0.05, 0.08, b, 200, 1500); break;
      case 'stomp': this.osc('square', 520, t, 0.12, 0.2, b, { slide: 90 }); this.noiseHit(t, 0.08, 0.15, b, 400, 4000); break;
      case 'gem': seq([88, 95], 'pulse12', 0.05, 0.16, 0.12); break;
      case 'bigGem': seq([84, 88, 91, 96, 100], 'pulse12', 0.04, 0.16, 0.12); break;
      case 'shard': seq([79, 83, 86, 91, 95, 98], 'tri', 0.06, 0.3, 0.25); break;
      case 'power': seq([60, 64, 67, 72, 76, 79, 84], 'pulse25', 0.045, 0.2, 0.08); break;
      case 'punk':
        seq([55, 62, 67, 74, 79, 86], 'saw', 0.05, 0.14, 0.1);
        this.noiseHit(t + 0.3, 0.3, 0.2, b, 2000, 12000, 3000);
        break;
      case 'brick':
        this.noiseHit(t, 0.25, 0.35, b, 150, 5000, 300);
        this.osc('square', 180, t, 0.12, 0.12, b, { slide: 60 });
        break;
      case 'bump': this.osc('tri', 160, t, 0.1, 0.3, b, { slide: 90 }); break;
      case 'block': this.osc('pulse25', 700, t, 0.08, 0.15, b, { slide: 1100 }); break;
      case 'throw': this.osc('pulse12', 900, t, 0.1, 0.12, b, { slide: 400 }); break;
      case 'homing': this.osc('sine', 1200, t, 0.18, 0.12, b, { slide: 2000 }); break;
      case 'hit': this.noiseHit(t, 0.1, 0.25, b, 800, 6000, 1000); this.osc('square', 300, t, 0.08, 0.12, b, { slide: 100 }); break;
      case 'hurt': seq([70, 66, 62], 'square', 0.07, 0.2); break;
      case 'unpunk': this.osc('saw', 600, t, 0.35, 0.15, b, { slide: 120 }); break;
      case 'die': seq([72, 71, 70, 67, 64, 60, 55, 48], 'pulse50', 0.09, 0.22, 0.12); break;
      case 'oneup': seq([76, 79, 88, 84, 86, 91], 'pulse25', 0.08, 0.22); break;
      case 'checkpoint': seq([72, 79, 84], 'tri', 0.08, 0.3, 0.2); break;
      case 'spring': this.osc('sine', 200, t, 0.3, 0.3, b, { slide: 900 }); break;
      case 'clock':
        for (let i = 0; i < 4; i++) this.osc('square', i % 2 ? 1400 : 1000, t + i * 0.12, 0.03, 0.15, b);
        this.osc('sine', 880, t + 0.5, 0.6, 0.15, b, { slide: 440 });
        break;
      case 'lightning':
        this.noiseHit(t, 0.9, 0.6, b, 60, 9000, 200);
        this.osc('saw', 80, t, 0.6, 0.3, b, { slide: 30 });
        break;
      case 'water': for (let i = 0; i < 5; i++) this.osc('sine', 500 + i * 180, t + i * 0.05, 0.08, 0.14, b, { slide: 1400 + i * 200 }); break;
      case 'key': seq([72, 76, 79, 84, 88, 91, 96], 'tri', 0.07, 0.3, 0.3); break;
      case 'bossHit': this.noiseHit(t, 0.2, 0.4, b, 300, 8000, 500); this.osc('saw', 200, t, 0.2, 0.2, b, { slide: 50 }); break;
      case 'bossDie':
        for (let i = 0; i < 6; i++) this.noiseHit(t + i * 0.15, 0.4, 0.4, b, 80, 6000, 200);
        seq([48, 55, 60, 67, 72, 79, 84], 'saw', 0.1, 0.12, 0.2);
        break;
      case 'bossRoar': this.osc('saw', 110, t, 0.7, 0.3, b, { slide: 55, vibrato: true }); this.noiseHit(t, 0.7, 0.2, b, 100, 1500); break;
      case 'shoot': this.osc('square', 500, t, 0.15, 0.12, b, { slide: 200 }); break;
      case 'clear': seq([72, 76, 79, 84, 79, 84, 88], 'pulse25', 0.11, 0.24, 0.2); break;
      case 'gameover': seq([67, 66, 65, 64, 60, 55, 48], 'tri', 0.2, 0.3, 0.3); break;
      case 'warn': this.osc('square', 1760, t, 0.08, 0.12, b); this.osc('square', 1760, t + 0.15, 0.08, 0.12, b); break;
      case 'tick': this.osc('square', 1500, t, 0.02, 0.06, b); break;
      case 'move': this.osc('pulse25', 660, t, 0.04, 0.1, b); break;
      case 'select': seq([76, 83], 'pulse25', 0.05, 0.16, 0.07); break;
      case 'back': seq([71, 64], 'pulse25', 0.05, 0.14, 0.07); break;
      case 'pause': seq([84, 79], 'tri', 0.06, 0.2); break;
      case 'diamond':
        seq([72, 76, 79, 84, 88, 91, 96, 100, 103, 108], 'tri', 0.09, 0.25, 0.6);
        this.noiseHit(t, 2, 0.1, b, 6000, 15000);
        break;
      case 'xp': seq([84, 91], 'pulse12', 0.05, 0.14); break;
      case 'freeze': this.osc('sine', 2000, t, 0.5, 0.12, b, { slide: 300 }); break;
      default: break;
    }
  }
}

function indexSong(song) {
  const idx = new Array(song.length);
  const add = (kind, ev) => {
    const s = ev[0] % song.length;
    if (!idx[s]) idx[s] = { lead: [], bass: [], arp: [], drums: [] };
    idx[s][kind].push(ev);
  };
  song.lead.forEach((e) => add('lead', e));
  song.bass.forEach((e) => add('bass', e));
  song.arp.forEach((e) => add('arp', e));
  song.drums.forEach((e) => add('drums', e));
  return idx;
}

export const audio = new Audio();
