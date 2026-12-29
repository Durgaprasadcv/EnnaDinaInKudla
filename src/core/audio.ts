import type { VehicleId } from './types';
import { kannada } from '../world/talk';

export type Voice = 'man' | 'woman' | 'old man';
const FEMALE = /heera|sapna|soumya|kavya|neerja|female/i;

/**
 * All sound is synthesised with Web Audio, so there are no audio files to ship. Speech uses the device's own voices.
 * Browsers only allow audio after a user gesture: call start() from the click-to-play handler.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sea!: GainNode;
  private engineOsc!: OscillatorNode;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private nextChirp = 0;
  muted = false;

  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance('')); // iPhones only speak later if the first call comes from a tap
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return; // no Web Audio: play silently
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(ctx.destination);

    // Sea waves: looping brown noise through a low-pass, swelled by a slow LFO
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; data[i] = last * 3.5; }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    this.sea = ctx.createGain();
    this.sea.gain.value = 0.25;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.12;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.12;
    lfo.connect(lfoAmt).connect(this.sea.gain);
    noise.connect(lp).connect(this.sea).connect(this.master);
    noise.start();
    lfo.start();

    // Engine: sawtooth through a low-pass; pitch follows speed
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 600;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
  }

  pause(): void {
    this.hush();
    void this.ctx?.suspend();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) this.hush();
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  /**
   * Speak a line after anything still being said. No device has a Tulu voice, so a Kannada one is the closest;
   * failing that, an Indian English voice reads the English letters.
   */
  say(text: string, who: Voice = 'man'): void {
    const speech = window.speechSynthesis;
    if (!speech || this.muted) return;
    const speaks = (lang: string): SpeechSynthesisVoice[] => speech.getVoices().filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(lang));
    const script = /[\u0C80-\u0CFF]/.test(text) ? text : kannada(text);
    const local = script ? speaks('kn') : [];
    const voices = local.length ? local : [...speaks('en-in'), ...speaks('hi')];
    const woman = who === 'woman';
    const voice = voices.find((v) => FEMALE.test(v.name) === woman) ?? voices[0];
    const line = new SpeechSynthesisUtterance(local.length ? script! : text);
    if (voice) line.voice = voice;
    line.lang = voice?.lang ?? 'en-IN';
    const natural = !voice || FEMALE.test(voice.name) === woman; // otherwise bend the only voice there is
    line.pitch = who === 'old man' ? 0.7 : natural ? 1 : woman ? 1.4 : 0.75;
    line.rate = who === 'old man' ? 0.8 : 0.9;
    speech.speak(line);
  }

  hush(): void {
    window.speechSynthesis?.cancel();
  }

  /**
   * Per frame. `vehicle` is null on foot; `speedNorm` is 0..1 of top speed;
   * `seaNear` is 0..1 (1 at the beach); `night` swaps birds for crickets.
   */
  update(vehicle: VehicleId | null, speedNorm: number, seaNear: number, night: boolean): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;

    this.sea.gain.setTargetAtTime(0.06 + 0.4 * seaNear, t, 0.5);

    const idle = vehicle === 'bike' ? 70 : 45;
    const top = vehicle === 'bike' ? 260 : 170;
    this.engineOsc.frequency.setTargetAtTime(idle + (top - idle) * speedNorm, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(400 + 1400 * speedNorm, t, 0.08);
    this.engineGain.gain.setTargetAtTime(vehicle ? 0.05 + 0.07 * speedNorm : 0, t, 0.15);

    if (t >= this.nextChirp) {
      this.nextChirp = t + (night ? 0.4 + Math.random() * 0.8 : 1.5 + Math.random() * 4);
      if (night) this.cricket(t);
      else this.bird(t);
    }
  }

  horn(vehicle: VehicleId): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.02);
    g.gain.setValueAtTime(0.18, t + 0.35);
    g.gain.linearRampToValueAtTime(0, t + 0.45);
    g.connect(this.master);
    const freqs = vehicle === 'bike' ? [660] : [392, 494];
    for (const f of freqs) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      o.connect(g);
      o.start(t);
      o.stop(t + 0.5);
    }
  }

  private bird(t: number): void {
    const ctx = this.ctx!;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      const s = t + i * 0.12;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const f = 2200 + Math.random() * 1600;
      o.frequency.setValueAtTime(f, s);
      o.frequency.exponentialRampToValueAtTime(f * 1.4, s + 0.08);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.03, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.1);
      o.connect(g).connect(this.master);
      o.start(s);
      o.stop(s + 0.12);
    }
  }

  private cricket(t: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 4400;
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < 3; i++) {
      g.gain.linearRampToValueAtTime(0.012, t + i * 0.05 + 0.01);
      g.gain.linearRampToValueAtTime(0, t + i * 0.05 + 0.035);
    }
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.2);
  }
}
