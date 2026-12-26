/**
 * Silfosing 3D — Procedural Web Audio Synthesizer
 * Generates dynamic gas flame hiss, spark strike, ignition fwoosh, backfire pop,
 * molten sizzle, soap spray, and leak hiss without external audio files.
 */
window.SilfosSim = window.SilfosSim || {};

(function (ns) {
  'use strict';

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.noiseBuffer = null;

      // Continuous flame nodes
      this.flameGain = null;
      this.flameFilter = null;
      this.flameStarted = false;

      // Continuous leak nodes
      this.leakGain = null;
      this.leakFilter = null;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();

      // Create 2-second white noise buffer
      const bufferSize = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Setup continuous torch flame hiss loop
      const flameSource = this.ctx.createBufferSource();
      flameSource.buffer = this.noiseBuffer;
      flameSource.loop = true;

      this.flameFilter = this.ctx.createBiquadFilter();
      this.flameFilter.type = 'bandpass';
      this.flameFilter.frequency.value = 900;
      this.flameFilter.Q.value = 0.85;

      this.flameGain = this.ctx.createGain();
      this.flameGain.gain.value = 0.0;

      flameSource.connect(this.flameFilter);
      this.flameFilter.connect(this.flameGain);
      this.flameGain.connect(this.ctx.destination);
      flameSource.start();

      // Setup continuous leak hiss loop
      const leakSource = this.ctx.createBufferSource();
      leakSource.buffer = this.noiseBuffer;
      leakSource.loop = true;

      this.leakFilter = this.ctx.createBiquadFilter();
      this.leakFilter.type = 'highpass';
      this.leakFilter.frequency.value = 3400;

      this.leakGain = this.ctx.createGain();
      this.leakGain.gain.value = 0.0;

      leakSource.connect(this.leakFilter);
      this.leakFilter.connect(this.leakGain);
      this.leakGain.connect(this.ctx.destination);
      leakSource.start();

      this.flameStarted = true;
    }

    setEnabled(flag) {
      this.enabled = flag;
      if (!flag && this.flameGain && this.ctx) {
        this.flameGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        if (this.leakGain) this.leakGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }

    updateTorchAudio(state) {
      if (!this.enabled || !this.ctx || !this.flameStarted) return;
      const now = this.ctx.currentTime;
      const t = state.torch;

      if (!t.lit) {
        // Subtle unlit gas hiss if acetylene valve is open
        const rawGas = state.gas.c2h2CylinderOpen && state.gas.c2h2Pressure > 0.1 ? t.c2h2Valve * 0.035 : 0;
        this.flameFilter.frequency.setTargetAtTime(2600, now, 0.08);
        this.flameGain.gain.setTargetAtTime(rawGas, now, 0.08);
        return;
      }

      let targetFreq = 1100;
      let targetQ = 0.9;
      let targetGain = 0.08 + t.flamePower * 0.1;

      if (t.flameType === 'carburizing') {
        targetFreq = 420;
        targetQ = 0.65;
        targetGain *= 0.75;
      } else if (t.flameType === 'neutral') {
        targetFreq = 1150;
        targetQ = 1.05;
        targetGain *= 1.0;
      } else if (t.flameType === 'oxidizing') {
        targetFreq = 2350;
        targetQ = 1.6;
        targetGain *= 1.25;
      }

      this.flameFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);
      this.flameFilter.Q.setTargetAtTime(targetQ, now, 0.08);
      this.flameGain.gain.setTargetAtTime(Math.min(0.28, targetGain), now, 0.08);
    }

    playSpark() {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4200;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.08);
    }

    playIgnite() {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(220, now);
      bp.frequency.exponentialRampToValueAtTime(750, now + 0.14);
      bp.frequency.exponentialRampToValueAtTime(300, now + 0.35);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.4);
    }

    playBackfire() {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      // Sharp bass punch + noise pop
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);

      const oscGain = this.ctx.createGain();
      oscGain.gain.setValueAtTime(0.55, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      osc.connect(oscGain);
      oscGain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1400;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.45, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

      src.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.14);
    }

    playSpray() {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200;
      bp.Q.value = 0.7;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.38);
    }

    playLeakHiss(active, intensity) {
      if (!this.enabled || !this.ctx || !this.leakGain) return;
      const now = this.ctx.currentTime;
      const target = active ? 0.04 + intensity * 0.09 : 0;
      this.leakGain.gain.setTargetAtTime(target, now, 0.15);
    }
  }

  ns.Audio = new AudioEngine();
})(window.SilfosSim);
