// Tiny WebAudio synth: engine hum, item jingles, countdown beeps, fanfare.
// No audio files — everything is generated, so the game stays offline.
export class SoundBank {
  constructor() { this.ctx = null; this.muted = false; this.engine = null; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { this.ctx = null; }
  }
  tone(freq, dur = 0.15, type = "square", vol = 0.06, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  beep(final) { this.tone(final ? 880 : 440, final ? 0.45 : 0.18, "square", 0.07); }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.12, "triangle", 0.07, null, i * 0.06)); }
  boost() { this.tone(300, 0.5, "sawtooth", 0.05, 1200); }
  bonk() { this.tone(160, 0.25, "square", 0.09, 60); }
  shieldUp() { this.tone(520, 0.3, "sine", 0.08, 1040); }
  fanfare() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
      this.tone(f, 0.28, "triangle", 0.09, null, i * 0.16));
  }
  startEngine() {
    if (!this.ctx || this.engine) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = 60; g.gain.value = 0.0;
    const f = this.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 700;
    o.connect(f).connect(g).connect(this.ctx.destination); o.start();
    this.engine = { o, g };
  }
  setEngine(speed01, racing) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    this.engine.o.frequency.setTargetAtTime(55 + speed01 * 165, t, 0.08);
    this.engine.g.gain.setTargetAtTime(
      this.muted || !racing ? 0 : 0.012 + speed01 * 0.02, t, 0.1);
  }
  stopEngine() {
    if (!this.engine) return;
    try { this.engine.o.stop(); } catch { /* already stopped */ }
    this.engine = null;
  }
}
