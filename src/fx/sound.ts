import { effects, loudness, onEffects } from './settings';
import type { Cue } from './timeline';

/**
 * Every sound is made here from noise and simple tones. The shot's sounds have
 * no timeline of their own: each frame they are set from what the simulation
 * read at that step, so slow motion, pausing and scrubbing all just work.
 */

const RISE = 0.018;
const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));

function noise(ctx: BaseAudioContext, seconds: number, brown: boolean) {
  const buffer = ctx.createBuffer(1, Math.floor(seconds * ctx.sampleRate), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = brown ? (last + 0.02 * white) / 1.02 : white;
    data[i] = brown ? last * 3.5 : white;
  }
  // Blend the end into the start, so the loop has no click.
  const blend = Math.floor(0.05 * ctx.sampleRate);
  for (let i = 0; i < blend; i++) data[i] = data[i] * (i / blend) + data[data.length - blend + i] * (1 - i / blend);
  return buffer;
}

/** The echo of a big concrete room. */
function room(ctx: BaseAudioContext, seconds: number) {
  const buffer = ctx.createBuffer(2, Math.floor(seconds * ctx.sampleRate), ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      // High notes die away first.
      const mix = 0.75 * (1 - t) ** 2 + 0.06;
      low += mix * (Math.random() * 2 - 1 - low);
      data[i] = low * (1 - t) ** 3.2;
    }
    for (const [at, size] of [[0.011, 0.5], [0.019, 0.4], [0.031, 0.35], [0.047, 0.25]]) data[Math.floor((at + c * 0.004) * ctx.sampleRate)] += size;
  }
  return buffer;
}

/** Notes a thick steel plate rings with. They are uneven, as real plates are. */
const PLATE: [hertz: number, sharpness: number, size: number][] = [
  [58, 28, 1], [94, 40, 0.9], [147, 55, 0.7], [203, 70, 0.6], [291, 80, 0.45], [418, 95, 0.32], [577, 110, 0.22], [811, 130, 0.13],
];

export class ShotSound {
  private white: AudioBuffer;
  private loops: AudioBufferSourceNode[] = [];
  private gains: Record<'left' | 'right' | 'roar' | 'fire' | 'sub' | 'strike' | 'whine' | 'groan' | 'bell' | 'shine', GainNode>;
  private tones: Record<'left' | 'right' | 'roar' | 'fire', BiquadFilterNode>;
  private notes: Record<'sub' | 'whine' | 'whineTwo' | 'groan' | 'groanTwo', OscillatorNode>;
  private clicks: GainNode;

  constructor(private ctx: BaseAudioContext, out: AudioNode) {
    this.white = noise(ctx, 2.3, false);
    const brown = noise(ctx, 4.1, true);
    const gain = (to: AudioNode) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(to); return g; };
    const filter = (type: BiquadFilterType, frequency: number, Q: number, to: AudioNode) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = Q;
      f.connect(to);
      return f;
    };
    const loop = (buffer: AudioBuffer, offset: number, ...to: AudioNode[]) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      for (const t of to) source.connect(t);
      source.start(0, offset);
      this.loops.push(source);
    };
    const tone = (type: OscillatorType, to: AudioNode) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.connect(to);
      o.start();
      return o;
    };
    const side = (pan: number) => { const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(out); return p; };

    const groanTone = filter('lowpass', 260, 2.5, out);
    this.gains = {
      left: gain(side(-0.75)), right: gain(side(0.75)), roar: gain(out), fire: gain(out), sub: gain(out),
      strike: ctx.createGain(), whine: gain(out), groan: gain(groanTone), bell: gain(out), shine: gain(out),
    };
    this.gains.strike.gain.value = 0;
    this.tones = {
      left: filter('lowpass', 90, 0.8, this.gains.left), right: filter('lowpass', 90, 0.8, this.gains.right),
      roar: filter('bandpass', 700, 0.5, this.gains.roar), fire: filter('lowpass', 200, 0.6, this.gains.fire),
    };
    loop(brown, 0, this.tones.left);
    loop(brown, 1.7, this.tones.right);
    loop(brown, 2.9, this.tones.fire);
    loop(this.white, 0, this.tones.roar, this.gains.strike);
    for (const [hertz, sharpness, size] of PLATE) {
      const g = ctx.createGain();
      g.gain.value = size * 7;
      g.connect(out);
      this.gains.strike.connect(filter('bandpass', hertz, sharpness, g));
    }
    this.notes = {
      sub: tone('sine', this.gains.sub), whine: tone('triangle', this.gains.whine), whineTwo: tone('sine', this.gains.whine),
      groan: tone('sawtooth', this.gains.groan), groanTwo: tone('sawtooth', this.gains.groan),
    };
    // Bells and lanterns, for designs with materials that sing.
    [[196, 1], [392.6, 0.6], [470, 0.5], [588, 0.3], [785, 0.2]].forEach(([hertz, size]) => {
      const g = ctx.createGain();
      g.gain.value = size * 0.35;
      g.connect(this.gains.bell);
      tone('sine', g).frequency.value = hertz;
    });
    [[880, 0.4], [1318.5, 0.3], [1760.8, 0.2], [2217, 0.1]].forEach(([hertz, size]) => {
      const g = ctx.createGain();
      g.gain.value = size * 0.3;
      g.connect(this.gains.shine);
      tone('sine', g).frequency.value = hertz;
    });
    this.clicks = ctx.createGain();
    this.clicks.connect(out);
  }

  /** One short snap of noise. */
  click(when: number, size: number, hertz: number, pan: number, length = 0.012) {
    const { ctx } = this;
    const source = ctx.createBufferSource();
    source.buffer = this.white;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = hertz;
    f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(size, when);
    g.gain.exponentialRampToValueAtTime(0.0008, when + length);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    source.connect(f).connect(g).connect(p).connect(this.clicks);
    source.start(when, Math.random() * 2, length + 0.01);
  }

  /**
   * Sets every sound for one frame. `rate` is the playback speed, where 1 is
   * normal, and `span` is how long the frame lasts.
   */
  set(c: Cue, when: number, rate = 1, span = 1 / 60) {
    const speed = Math.abs(rate);
    // Slower playback sounds lower, like a tape.
    const pitch = clamp(speed ** 0.45, 0.25, 1.6);
    const go = (p: AudioParam, value: number, time = RISE) => p.setTargetAtTime(value, when, time);
    const { gains, tones, notes } = this;
    for (const loop of this.loops) go(loop.playbackRate, pitch);

    for (const side of ['left', 'right'] as const) {
      const p = Math.abs(c[side]);
      go(gains[side].gain, 0.9 * clamp(p * 0.45) ** 1.2);
      go(tones[side].frequency, (55 + 260 * clamp(p * 0.4)) * pitch);
    }
    const roar = clamp(c.roar / 80);
    go(gains.roar.gain, 0.34 * roar ** 0.8);
    go(tones.roar.frequency, (320 + 1500 * roar) * pitch);
    const heat = clamp(c.heat, 0, 2.5);
    const power = clamp(c.power, 0, 2);
    go(gains.fire.gain, 1.5 * clamp(heat * 0.35) ** 0.8 + 0.7 * power, 0.012);
    go(tones.fire.frequency, (120 + 760 * clamp(heat * 0.6) + 2600 * clamp(power * 0.8) ** 1.5) * pitch);
    go(gains.sub.gain, 0.75 * clamp(power * 0.9 + heat * 0.16));
    go(notes.sub.frequency, (27 + 34 * clamp(power + heat * 0.15)) * pitch, 0.05);
    // The plate rings when the pressure jumps, and rings on by itself.
    go(gains.strike.gain, 1.1 * clamp(c.jolt * 2.2 * Math.max(speed, 0.2)) + 0.5 * clamp(power - 0.5), 0.006);

    // A rising tone follows the reaction while it grows from nothing.
    const grown = clamp((c.level + 22) / 22.8);
    go(gains.whine.gain, 0.055 * grown ** 2.2 * clamp(c.level + 24, 0, 1), 0.03);
    go(notes.whine.frequency, 110 * 2 ** (grown * 3.6) * pitch, 0.02);
    go(notes.whineTwo.frequency, 110.7 * 2 ** (grown * 3.6) * 1.5 * pitch, 0.02);
    const strain = clamp(Math.abs(c.strain) * 1.6);
    go(gains.groan.gain, 0.17 * strain * clamp(c.squeeze - 0.6) * clamp(1.4 - heat), 0.04);
    go(notes.groan.frequency, 31 * clamp(c.squeeze, 0.5, 4) ** 0.9 * pitch, 0.05);
    go(notes.groanTwo.frequency, 31.6 * clamp(c.squeeze, 0.5, 4) ** 0.9 * 1.498 * pitch, 0.05);
    go(gains.bell.gain, 0.5 * clamp(c.hum * 0.6), 0.04);
    go(gains.shine.gain, 0.22 * clamp(c.glow), 0.05);

    if (!speed) return;
    // Each burning bit of charge snaps, and each chain particle ticks. There are too many to play them all.
    const some = (rate: number, most: number) => { let n = 0; while (n < most && Math.random() < rate - n) n++; return n; };
    for (let n = some(roar * 2.4 * Math.min(speed, 1), 3); n > 0; n--) {
      this.click(when + Math.random() * span, 0.10 + 0.5 * Math.random() ** 4, (900 + 4200 * Math.random()) * pitch, Math.random() * 1.6 - 0.8, 0.006 + 0.03 * Math.random() ** 2);
    }
    for (let n = some((0.05 + 1.5 * grown ** 3) * Math.min(speed, 1), 2); n > 0; n--) this.tick(when + Math.random() * span, pitch);
  }

  tick(when: number, pitch = 1) { this.click(when, 0.16, 2600 * pitch, Math.random() * 0.5 - 0.25, 0.005); }

  hush(when: number, time = 0.06) { for (const g of Object.values(this.gains)) g.gain.setTargetAtTime(0, when, time); }
}

/** Levels everything out, adds the room's echo and keeps the loudest moments from distorting. */
export function mixer(ctx: BaseAudioContext, out: AudioNode): AudioNode {
  const into = ctx.createGain();
  into.gain.value = 0.5;
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -16;
  squash.knee.value = 14;
  squash.ratio.value = 7;
  squash.attack.value = 0.004;
  squash.release.value = 0.22;
  const echo = ctx.createConvolver();
  echo.buffer = room(ctx, 2.6);
  const wet = ctx.createGain();
  wet.gain.value = 0.3;
  // Small speakers cannot play the lowest notes. Bending them a little adds overtones that they can.
  const bend = ctx.createWaveShaper();
  bend.curve = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1; return Math.tanh(2.6 * x + 0.35) - Math.tanh(0.35); });
  bend.oversample = '2x';
  into.connect(bend).connect(squash);
  into.connect(echo).connect(wet).connect(squash);
  squash.connect(out);
  return into;
}

export type CueName = 'switch' | 'relay' | 'alarm' | 'beep' | 'go';

/** The page's one loudspeaker. It starts at the player's first click or key, as browsers require. */
class Speaker {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private mix!: AudioNode;
  private shot: ShotSound | null = null;
  private quiet = true;
  private tap: MediaStreamAudioDestinationNode | null = null;

  constructor() {
    if (typeof AudioContext === 'undefined' || typeof document === 'undefined') return;
    const wake = () => this.wake();
    for (const event of ['pointerdown', 'keydown']) addEventListener(event, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.ctx?.suspend().catch(() => {});
      else this.ctx?.resume().catch(() => {});
    });
    onEffects(() => { this.wake(); this.volume(); });
  }

  private wake() {
    if (!loudness()) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext({ latencyHint: 'interactive' });
      } catch (error) { console.warn(error); return; }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
      this.mix = mixer(this.ctx, this.master);
      this.shot = new ShotSound(this.ctx, this.mix);
      this.volume();
    }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => {});
  }

  private volume() {
    if (!this.ctx) { return; }
    this.master.gain.setTargetAtTime(loudness() ** 1.6 * 1.3, this.ctx.currentTime, 0.03);
  }

  get on() { return !!this.ctx && this.ctx.state === 'running' && loudness() > 0; }

  play(c: Cue, rate: number) { if (this.on) { this.quiet = false; this.shot!.set(c, this.ctx!.currentTime, rate); } }
  hush() { if (this.ctx && !this.quiet) { this.quiet = true; this.shot!.hush(this.ctx.currentTime); } }
  tick() { if (this.on) this.shot!.tick(this.ctx!.currentTime); }

  /** The page's sound as a track, for saving a video. */
  stream(): MediaStream | null {
    if (!this.ctx) return null;
    if (!this.tap) { this.tap = this.ctx.createMediaStreamDestination(); this.master.connect(this.tap); }
    return this.tap.stream;
  }

  cue(name: CueName) {
    if (!this.on) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const note = (type: OscillatorType, hertz: number, at: number, length: number, size: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = hertz;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(size, at + 0.006);
      g.gain.setValueAtTime(size, at + length - 0.02);
      g.gain.linearRampToValueAtTime(0, at + length);
      o.connect(g).connect(this.mix);
      o.start(at);
      o.stop(at + length + 0.02);
    };
    const shot = this.shot!;
    if (name === 'switch') { shot.click(now, 0.35, 2100, 0, 0.012); shot.click(now + 0.028, 0.2, 1300, 0, 0.018); }
    if (name === 'relay') { shot.click(now, 0.9, 700, -0.2, 0.03); shot.click(now + 0.045, 0.6, 1100, 0.2, 0.05); note('sine', 78, now, 0.12, 0.3); }
    if (name === 'beep') note('sine', 760, now, 0.09, 0.14);
    if (name === 'go') note('sine', 1140, now, 0.22, 0.17);
    if (name === 'alarm') for (let i = 0; i < 3; i++) { note('square', 440, now + i * 0.36, 0.17, 0.06); note('square', 349, now + 0.18 + i * 0.36, 0.17, 0.06); }
  }
}

export const speaker = new Speaker();
/** Short sounds for the rest of the page. They follow the volume setting. */
export const cue = (name: CueName) => speaker.cue(name);

/** Ticks for a while after the resting chain reading changes: slow when calm, a rattle when it passes 1. */
export class Ticker {
  private timer = 0;
  private until = 0;
  private chain = 0;
  read(chain: number) {
    if (!effects().ticks || Math.abs(chain - this.chain) < 0.004) return;
    this.chain = chain;
    this.until = performance.now() + 2600;
    if (!this.timer) this.next();
  }
  stop() { clearTimeout(this.timer); this.timer = 0; this.until = 0; }
  private next = () => {
    const left = this.until - performance.now();
    if (left <= 0 || !effects().ticks) { this.timer = 0; return; }
    if (this.chain > 0.05 && Math.random() < left / 1500) speaker.tick();
    const each = 1000 / (0.8 + 16 * Math.min(this.chain, 1.4) ** 5);
    this.timer = window.setTimeout(this.next, Math.min(1500, -Math.log(1 - Math.random()) * each));
  };
}
