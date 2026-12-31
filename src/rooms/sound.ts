import { loudness, onEffects } from '../fx/settings';

/** Sounds for the 3D rooms, all made here from noise and tones. */
export class RoomSound {
  private context: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private stopListening: () => void;
  /** Long sounds that must stop when the player jumps to another moment. */
  private running = new Set<AudioScheduledSourceNode>();

  constructor() {
    this.stopListening = onEffects(() => { if (this.context) this.out.gain.setTargetAtTime(loudness(), this.context.currentTime, 0.05); });
  }

  /** Browsers only allow sound after a click, and opening a room is one. */
  private ready(): AudioContext | null {
    if (this.context) return this.context;
    try {
      const c = new AudioContext();
      this.context = c;
      this.out = c.createGain();
      this.out.gain.value = loudness();
      const guard = c.createDynamicsCompressor();
      this.out.connect(guard).connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
      const data = this.noise.getChannelData(0);
      let seed = 7;
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
        data[i] = seed / 2 ** 31;
      }
    } catch (error) { console.warn(error); }
    return this.context;
  }

  private rush(type: BiquadFilterType, frequency: number, q = 0.7) {
    const c = this.context!;
    const source = c.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = c.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.out);
    return { source, filter, gain };
  }

  private keep(source: AudioScheduledSourceNode) {
    this.running.add(source);
    source.onended = () => this.running.delete(source);
  }

  /** Wind or room air that runs until the room closes. */
  air(frequency: number, level: number) {
    const c = this.ready();
    if (!c) return;
    const { source, filter, gain } = this.rush('lowpass', frequency);
    gain.gain.setTargetAtTime(level, c.currentTime, 1.5);
    const sway = c.createOscillator();
    const depth = c.createGain();
    sway.frequency.value = 0.09;
    depth.gain.value = frequency * 0.35;
    sway.connect(depth).connect(filter.frequency);
    sway.start();
    source.start();
  }

  beep(frequency: number, length = 0.09, level = 0.12) {
    const c = this.ready();
    if (!c) return;
    const tone = c.createOscillator();
    const gain = c.createGain();
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0, c.currentTime);
    gain.gain.linearRampToValueAtTime(level, c.currentTime + 0.008);
    gain.gain.setTargetAtTime(0, c.currentTime + length, 0.02);
    tone.connect(gain).connect(this.out);
    tone.start();
    tone.stop(c.currentTime + length + 0.2);
  }

  /** The front arriving. `power` from 0 to 1 sets how loud and how long. */
  boom(power: number) {
    const c = this.ready();
    if (!c || power <= 0) return;
    const t = c.currentTime;
    const crack = this.rush('bandpass', 900, 0.5);
    crack.gain.gain.setValueAtTime(0.5 * power, t);
    crack.gain.gain.setTargetAtTime(0, t + 0.02, 0.06);
    crack.source.start(t);
    crack.source.stop(t + 0.6);
    const rumble = this.rush('lowpass', 60 + 160 * power);
    rumble.filter.frequency.setTargetAtTime(45, t + 0.1, 1.6);
    rumble.gain.gain.setValueAtTime(0, t);
    rumble.gain.gain.linearRampToValueAtTime(1.6 * power, t + 0.04);
    rumble.gain.gain.setTargetAtTime(0, t + 0.3, 1 + 2 * power);
    rumble.source.start(t);
    rumble.source.stop(t + 9);
    const thump = c.createOscillator();
    const body = c.createGain();
    thump.frequency.setValueAtTime(70, t);
    thump.frequency.exponentialRampToValueAtTime(26, t + 0.7);
    body.gain.setValueAtTime(0.9 * power, t);
    body.gain.setTargetAtTime(0, t + 0.1, 0.3);
    thump.connect(body).connect(this.out);
    thump.start(t);
    thump.stop(t + 2.5);
    this.keep(crack.source);
    this.keep(rumble.source);
    this.keep(thump);
  }

  step(hard: boolean) {
    const c = this.ready();
    if (!c) return;
    const { source, gain } = this.rush('bandpass', hard ? 420 : 180, 1.2);
    gain.gain.setValueAtTime(hard ? 0.09 : 0.06, c.currentTime);
    gain.gain.setTargetAtTime(0, c.currentTime + 0.01, 0.03);
    source.start(c.currentTime, Math.random() * 3);
    source.stop(c.currentTime + 0.25);
  }

  hush() {
    for (const source of this.running) { try { source.stop(); } catch { /* Already over. */ } }
    this.running.clear();
  }

  end() {
    this.stopListening();
    this.context?.close().catch(() => {});
    this.context = null;
  }
}
