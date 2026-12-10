// Synthesised audio (no asset files): racket hits, bounces, crowd ambience/applause, umpire voice.
export class Audio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.voice = true;
    this.slow = 1;
  }
  init() {
    if (this.ctx) return;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.8; this.master.connect(c.destination);
    // noise buffer
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // crowd bed: looping filtered noise
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.4;
    this.crowdGain = c.createGain(); this.crowdGain.gain.value = 0.03;
    src.connect(bp); bp.connect(this.crowdGain); this.crowdGain.connect(this.master); src.start();
    this.findVoice();
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  findVoice() {
    const pick = () => {
      const vs = speechSynthesis.getVoices();
      this.umpVoice = vs.find((v) => /en-GB/i.test(v.lang) && /male|daniel|arthur|george/i.test(v.name)) || vs.find((v) => /en-GB/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang));
    };
    if (window.speechSynthesis) { pick(); speechSynthesis.onvoiceschanged = pick; }
  }
  burst(freq, q, gain, dur, rate = 1) {
    if (!this.ctx || !this.enabled) return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(freq, gain, dur, type = 'sine') {
    if (!this.ctx || !this.enabled) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.5, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  hit(power = 1) {
    const r = this.slow;
    this.burst(1800 * r, 1.2, 0.5 * power, 0.07 / r);
    this.tone(520 * r, 0.35 * power, 0.09 / r, 'triangle');
  }
  bounce(v = 1) { const r = this.slow; this.burst(420 * r, 1.5, 0.25 * Math.min(1, v / 8), 0.06 / r); this.tone(180 * r, 0.12 * Math.min(1, v / 8), 0.07 / r); }
  net() { this.burst(260, 0.8, 0.3, 0.18); }
  applause(intensity = 1, dur = 2.5) {
    if (!this.ctx || !this.enabled) return;
    const c = this.ctx, t0 = c.currentTime;
    const n = Math.floor(80 * intensity * dur);
    for (let i = 0; i < n; i++) {
      const t = t0 + Math.random() * dur * (0.4 + Math.random() * 0.6);
      const s = c.createBufferSource(); s.buffer = this.noise;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 2500; f.Q.value = 1.5;
      const g = c.createGain(); const a = 0.05 * intensity * (1 - (t - t0) / dur * 0.6);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 1.5); s.stop(t + 0.08);
    }
    this.crowdSwell(intensity);
  }
  crowdSwell(v) {
    if (!this.ctx) return;
    const g = this.crowdGain.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.03 + 0.12 * v, t + 0.3); g.linearRampToValueAtTime(0.03, t + 3.5);
  }
  gasp() { this.burst(500, 0.6, 0.18, 0.8, 0.5); }
  say(text) {
    if (!this.voice || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (this.umpVoice) u.voice = this.umpVoice;
      u.rate = 0.95; u.pitch = 0.9; u.volume = 0.9;
      speechSynthesis.speak(u);
    } catch {}
  }
  ui() { this.tone(880, 0.06, 0.06, 'sine'); }
}
