/**
 * Kudla soundscape synthesised with Web Audio, no sound files:
 * distant traffic and sea hum, birds by day, crickets by night, and an engine note while driving.
 * Starts on the first click (browsers block audio before a user gesture). M toggles mute.
 */
export interface AudioFrame {
  paused: boolean;
  daylight: number; // 0 night .. 1 day
  engine: { kind: 'car' | 'bike'; speedKmh: number } | null;
}

export class AmbientAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private hum!: GainNode;
  private crickets!: GainNode;
  private engineGain!: GainNode;
  private engineOsc!: OscillatorNode;
  private engineFilter!: BiquadFilterNode;
  private nextChirp = 0;
  muted = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.repeat) return;
      this.muted = !this.muted;
      if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    });
  }

  /** Call from a click handler. Safe to call repeatedly. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // Low rumble: looped noise through a low-pass filter
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    this.hum = ctx.createGain();
    this.hum.gain.value = 0.05;
    src.connect(lp).connect(this.hum).connect(this.master);
    src.start();

    // Crickets: a high tone pulsed by a fast LFO
    const cricket = ctx.createOscillator();
    cricket.frequency.value = 4400;
    const pulse = ctx.createGain();
    pulse.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 28;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.5;
    lfo.connect(lfoDepth).connect(pulse.gain);
    this.crickets = ctx.createGain();
    this.crickets.gain.value = 0;
    cricket.connect(pulse).connect(this.crickets).connect(this.master);
    cricket.start();
    lfo.start();

    // Engine: sawtooth through a low-pass, pitch follows speed
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
  }

  update(frame: AudioFrame): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (frame.paused) {
      if (ctx.state === 'running') void ctx.suspend();
      return;
    }
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    const night = 1 - frame.daylight;

    this.hum.gain.setTargetAtTime(0.03 + 0.03 * frame.daylight, now, 0.5);
    this.crickets.gain.setTargetAtTime(0.012 * night, now, 0.8);

    if (frame.engine) {
      const bike = frame.engine.kind === 'bike';
      const rpm = (bike ? 55 : 38) + frame.engine.speedKmh * (bike ? 2.4 : 1.5);
      this.engineOsc.frequency.setTargetAtTime(rpm, now, 0.08);
      this.engineFilter.frequency.setTargetAtTime(rpm * 4, now, 0.08);
      this.engineGain.gain.setTargetAtTime(bike ? 0.07 : 0.06, now, 0.1);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.15);
    }

    if (frame.daylight > 0.3 && now >= this.nextChirp) {
      this.chirp(now);
      this.nextChirp = now + 0.6 + Math.random() * (5 / frame.daylight);
    }
  }

  /** A short bird call: two or three quick rising whistles. */
  private chirp(at: number): void {
    const ctx = this.ctx!;
    const base = 2200 + Math.random() * 1800;
    const notes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < notes; i++) {
      const t = at + i * 0.13;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.45, t + 0.08);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.025, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  }
}
