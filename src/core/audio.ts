import type { VehicleId } from './types';
import { speechParts, toDevanagari, toKannada } from './tuluSpeech';

export type Voice = 'man' | 'woman' | 'old man';
const FEMALE = /heera|sapna|ಸಪ್ನಾ|soumya|kavya|neerja|swara|स्वरा|kalpana|lekha|veena|isha|female/i; // Edge writes names in their own script

/**
 * All sound is synthesised with Web Audio, so there are no audio files to ship. Speech uses the device's own voices.
 * Browsers only allow audio after a user gesture: call start() from the click-to-play handler.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sea!: GainNode;
  private rain!: GainNode;
  private engineOsc!: OscillatorNode;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private nextChirp = 0;
  muted = false;

  start(): void {
    this.playInSilentMode();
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
    // Rain: the same noise, but only its hiss
    const hiss = ctx.createBiquadFilter();
    hiss.type = 'highpass';
    hiss.frequency.value = 900;
    this.rain = ctx.createGain();
    this.rain.gain.value = 0;
    noise.connect(hiss).connect(this.rain).connect(this.master);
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

  /** iPhones silence web pages in Silent Mode unless the page says its sound is meant to be heard, like a music app. */
  private playInSilentMode(): void {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = this.muted ? 'ambient' : 'playback';
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.playInSilentMode();
    if (this.muted) this.hush();
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  /**
   * Speak a line after anything still being said. No device has a Tulu voice: Tulu parts go to a Kannada voice
   * in Kannada letters, or else a Hindi voice in Devanagari (every iPhone has one), and English parts to an
   * Indian English voice. [Meanings] are not read out. Each character keeps a slightly different pitch.
   */
  say(text: string, who: Voice = 'man'): void {
    const speech = window.speechSynthesis;
    if (!speech || this.muted) return;
    const woman = who === 'woman';
    const all = speech.getVoices();
    // Browsers load their voices late: give them a moment, or the first Tulu line comes out in English
    if (!all.length && !this.waited) {
      this.waited = true;
      window.setTimeout(() => this.say(text, who), 700);
      return;
    }
    // Best voice for a language: the right gender, then the higher-quality downloads (Enhanced, Premium, Natural)
    const best = (...langs: string[]): SpeechSynthesisVoice | undefined => {
      const fits = all.filter((v) => langs.some((l) => v.lang.replace('_', '-').toLowerCase().startsWith(l)));
      const score = (v: SpeechSynthesisVoice) => (FEMALE.test(v.name) === woman ? 2 : 0) + (/enhanced|premium|natural|neural|online/i.test(v.name) ? 1 : 0);
      return fits.sort((x, y) => score(y) - score(x))[0];
    };
    const kn = best('kn'), hi = best('hi'), en = best('en-in') ?? best('en');
    const parts = /[\u0C80-\u0CFF]/.test(text) ? [{ tulu: true, text }] : speechParts(text);
    for (const part of parts) {
      let voice = en, words = part.text, slower = 1;
      if (part.tulu && (kn || hi)) {
        const script = /[\u0C80-\u0CFF]/.test(part.text) ? part.text : toKannada(part.text);
        voice = kn ?? hi;
        words = kn ? script : toDevanagari(script);
        slower = 0.92; // Tulu a touch slower, so each word comes through
      }
      const line = new SpeechSynthesisUtterance(words);
      if (voice) line.voice = voice;
      line.lang = voice?.lang ?? 'en-IN';
      const natural = !voice || FEMALE.test(voice.name) === woman; // otherwise bend the only voice there is
      line.pitch = (who === 'old man' ? 0.75 : natural ? 1 : woman ? 1.35 : 0.8) + this.pitchFor(who);
      line.rate = (who === 'old man' ? 0.85 : 0.95) * slower;
      speech.speak(line);
    }
  }

  private waited = false;

  /** Which kind of voice this device has for Tulu; null when it can only read it as English. */
  tuluVoice(): 'Kannada' | 'Hindi' | null {
    const has = (lang: string): boolean => (window.speechSynthesis?.getVoices() ?? []).some((v) => v.lang.toLowerCase().startsWith(lang));
    return has('kn') ? 'Kannada' : has('hi') ? 'Hindi' : null;
  }

  /** A small, steady pitch difference per kind of voice, so two speakers never sound identical. */
  private pitchFor(who: Voice): number {
    return { man: 0.02, woman: -0.03, 'old man': 0 }[who] ?? 0;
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

  /** 0 dry to 1 pouring; softer from indoors. */
  setRain(level: number): void {
    if (this.ctx) this.rain.gain.setTargetAtTime(level * 1.6, this.ctx.currentTime, 0.4);
  }

  /** A temple bell: a few pure tones that ring on, the high ones fading first. */
  bell(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    [[1, 0.16, 3.6], [2.01, 0.09, 2.6], [2.76, 0.07, 1.8], [5.4, 0.04, 0.8]].forEach(([ratio, loud, lasts]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 620 * ratio;
      g.gain.setValueAtTime(loud, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + lasts);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + lasts);
    });
  }

  meow(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, t);
    o.frequency.linearRampToValueAtTime(760, t + 0.16);
    o.frequency.linearRampToValueAtTime(430, t + 0.6);
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(900, t);
    f.frequency.linearRampToValueAtTime(1900, t + 0.2);
    f.frequency.linearRampToValueAtTime(800, t + 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.65);
  }

  horn(vehicle: VehicleId, volume = 1): void {
    const ctx = this.ctx;
    if (!ctx || volume < 0.01) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.18 * volume, t + 0.02);
    g.gain.setValueAtTime(0.18 * volume, t + 0.35);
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
