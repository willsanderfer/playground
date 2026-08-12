// HOLLOWMERE — audio.js
// All sound is synthesized with WebAudio. No sample files.
'use strict';

const AudioSys = (() => {

  let ctx = null;
  let master = null;
  let sfxBus = null;
  let ambBus = null;
  let muted = false;
  let started = false;

  // ambience nodes we keep handles to
  let lapGain = null;       // water lapping loudness (set by proximity)
  let lapTarget = 0;
  let windTimer = 0;
  let noiseBuf = null;

  function makeNoiseBuffer() {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function noiseSource() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    return src;
  }

  // ---------- init ----------
  function ensure() {
    if (started) { if (ctx && ctx.state === 'suspended') ctx.resume(); return; }
    started = true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { ctx = null; return; }
    noiseBuf = makeNoiseBuffer();

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 6;
    master.connect(comp); comp.connect(ctx.destination);

    ambBus = ctx.createGain(); ambBus.gain.value = 0.0;
    ambBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9;
    sfxBus.connect(master);

    startDrone();
    startLapping();
    // fade ambience in slowly
    ambBus.gain.setTargetAtTime(1.0, ctx.currentTime, 4.0);
  }

  // ---------- ambience ----------
  function startDrone() {
    const g = ctx.createGain(); g.gain.value = 0.05;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    g.connect(lp); lp.connect(ambBus);

    const freqs = [55, 55.7, 82.4, 110.4];
    const gains = [0.5, 0.45, 0.22, 0.12];
    for (let i = 0; i < freqs.length; i++) {
      const o = ctx.createOscillator();
      o.type = i < 2 ? 'sine' : 'triangle';
      o.frequency.value = freqs[i];
      const og = ctx.createGain(); og.gain.value = gains[i];
      o.connect(og); og.connect(g);
      o.start();
    }
    // slow swell LFO on the drone
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.018;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    lfo.start();

    // dark rumble bed: heavily lowpassed noise
    const n = noiseSource();
    const nlp = ctx.createBiquadFilter(); nlp.type = 'lowpass'; nlp.frequency.value = 90;
    const ng = ctx.createGain(); ng.gain.value = 0.05;
    n.connect(nlp); nlp.connect(ng); ng.connect(ambBus);
    n.start();
  }

  function windGust() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const dur = 3 + Math.random() * 4;
    const n = noiseSource();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.setValueAtTime(300 + Math.random() * 250, t);
    bp.frequency.linearRampToValueAtTime(500 + Math.random() * 400, t + dur * 0.5);
    bp.frequency.linearRampToValueAtTime(250 + Math.random() * 200, t + dur);
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.05, t + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(bp); bp.connect(g); g.connect(ambBus);
    n.start(t); n.stop(t + dur + 0.1);
  }

  function startLapping() {
    const n = noiseSource();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.value = 620; bp.Q.value = 1.1;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    lapGain = ctx.createGain(); lapGain.gain.value = 0;
    // wave motion: two slow LFOs at slightly different rates
    const am = ctx.createGain(); am.gain.value = 1;
    const lfo1 = ctx.createOscillator(); lfo1.frequency.value = 0.33;
    const lfo1g = ctx.createGain(); lfo1g.gain.value = 0.45;
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.19;
    const lfo2g = ctx.createGain(); lfo2g.gain.value = 0.3;
    lfo1.connect(lfo1g); lfo1g.connect(am.gain);
    lfo2.connect(lfo2g); lfo2g.connect(am.gain);
    n.connect(bp); bp.connect(lp); lp.connect(am); am.connect(lapGain);
    lapGain.connect(ambBus);
    lfo1.start(); lfo2.start(); n.start();
  }

  // 0..1 — how close the player is to open water
  function setWaterProximity(p) { lapTarget = U.clamp(p, 0, 1) * 0.16; }

  function update(dt) {
    if (!ctx) return;
    windTimer -= dt;
    if (windTimer <= 0) {
      windGust();
      windTimer = 6 + Math.random() * 12;
    }
    if (lapGain) {
      lapGain.gain.setTargetAtTime(lapTarget, ctx.currentTime, 0.6);
    }
  }

  // ---------- SFX ----------
  function blip(freq, dur, type, vol, decay) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type || 'sine'; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (decay || dur));
    o.connect(g); g.connect(sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function footstep(surface) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const n = noiseSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    let dur = 0.09, vol = 0.05;
    if (surface === 'stone') {
      f.type = 'bandpass'; f.frequency.value = 1400 + Math.random() * 300; f.Q.value = 2.5;
      vol = 0.05; dur = 0.05;
    } else if (surface === 'water') {
      f.type = 'bandpass'; f.frequency.value = 700 + Math.random() * 250; f.Q.value = 0.8;
      vol = 0.10; dur = 0.16;
    } else if (surface === 'wood') {
      f.type = 'lowpass'; f.frequency.value = 500 + Math.random() * 120;
      vol = 0.09; dur = 0.07;
      blip(90 + Math.random() * 25, 0.07, 'sine', 0.05, 0.07);
    } else { // grass / soil
      f.type = 'lowpass'; f.frequency.value = 380 + Math.random() * 130;
      vol = 0.06; dur = 0.08;
    }
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(g); g.connect(sfxBus);
    n.start(t); n.stop(t + dur + 0.05);
  }

  function splash() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const n = noiseSource();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, t);
    bp.frequency.exponentialRampToValueAtTime(450, t + 0.25);
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    n.connect(bp); bp.connect(g); g.connect(sfxBus);
    n.start(t); n.stop(t + 0.4);
  }

  // soft interaction chime (lore stones, chests)
  function chime() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 E5 G5, quiet and short
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain();
      const t0 = t + i * 0.07;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.045, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1);
      o.connect(g); g.connect(sfxBus);
      o.start(t0); o.stop(t0 + 1.2);
    });
  }

  // low somber bell for discovering a place
  function discovery() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const partials = [146.83, 220.0, 293.66, 440.0]; // D3 A3 D4 A4
    const vols = [0.09, 0.05, 0.035, 0.02];
    partials.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vols[i], t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 2.8);
    });
  }

  function chestOpen() {
    if (!ctx) return;
    blip(180, 0.12, 'square', 0.03, 0.1);
    setTimeout(() => { blip(320, 0.1, 'square', 0.025, 0.09); chime(); }, 110);
  }

  function fireLight() {
    if (!ctx) return;
    const t = ctx.currentTime;
    // whoosh
    const n = noiseSource();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.setValueAtTime(250, t);
    bp.frequency.exponentialRampToValueAtTime(1400, t + 0.4);
    bp.Q.value = 1.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    n.connect(bp); bp.connect(g); g.connect(sfxBus);
    n.start(t); n.stop(t + 0.8);
    // crackle
    for (let i = 0; i < 5; i++) {
      setTimeout(() => blip(1600 + Math.random() * 1800, 0.02, 'square', 0.012, 0.02),
                 150 + i * 120 + Math.random() * 80);
    }
  }

  function caw() {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const reps = 2 + (Math.random() < 0.4 ? 1 : 0);
    for (let r = 0; r < reps; r++) {
      const t = t0 + r * 0.28;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(820 + Math.random() * 120, t);
      o.frequency.exponentialRampToValueAtTime(480, t + 0.14);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = 1300; bp.Q.value = 2.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
      g.gain.setValueAtTime(0.05, t + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(bp); bp.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.2);
    }
  }

  // quiet resolving chord for the ending
  function endingTone() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [110, 164.8, 220, 329.6]; // A2 E3 A3 E4
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain();
      const t0 = t + i * 0.5;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.8);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 6.0);
      o.connect(g); g.connect(sfxBus);
      o.start(t0); o.stop(t0 + 6.2);
    });
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.05);
    return muted;
  }

  return { ensure, update, setWaterProximity, footstep, splash, chime, discovery,
           chestOpen, fireLight, caw, endingTone, toggleMute,
           get muted() { return muted; }, get active() { return !!ctx; } };
})();
