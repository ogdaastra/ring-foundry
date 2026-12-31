import type { Simulator } from '../sim/sim';
import type { Air } from './air';

/** Graphics memory a recording may use. */
const BUDGET = 128 * 2 ** 20;
/** Byte offset of `stopAt` in the simulation's globals. `done` follows it. */
const STOP_AT = 20;

interface Keep { step: number; buffers: GPUBuffer[] }

/**
 * Records a shot by keeping a full copy of the simulation every few steps. To
 * show any other step it goes back to a copy and runs the real steps again. A
 * replay is therefore the same shot, not a film of it.
 */
/** Steps of an endless shot that replay and the graphs cover. The shot itself goes on after that. */
export const REMEMBER = 30_000;

export class Recorder {
  /** Steps run so far in the shot now loaded in the simulator. */
  at = 0;
  private spacing = 8;
  private kept: Keep[] = [];
  private spare: GPUBuffer[][] = [];
  /** Steps where the simulation had stopped and was asked to carry on. */
  private resumed: number[] = [];

  constructor(private sim: Simulator, private air: Air) {}

  private get bytes() { return [...this.sim.stateBuffers(), ...this.air.stateBuffers()].reduce((n, b) => n + b.size, 0); }
  get copies() { return this.kept.length; }

  /** Call right after the shot is fired and before its first step. */
  start() {
    this.clear();
    this.air.reset();
    this.keep();
  }

  clear() {
    for (const k of this.kept) for (const b of k.buffers) b.destroy();
    for (const s of this.spare) for (const b of s) b.destroy();
    this.kept = [];
    this.spare = [];
    this.resumed = [];
    this.spacing = 8;
    this.at = 0;
  }

  run(count: number) {
    if (this.at >= REMEMBER) { this.sim.encodeSteps(count); this.at += count; return; }
    while (count > 0) {
      const next = Math.min(count, this.spacing - (this.at % this.spacing), ...this.resumed.filter((s) => s > this.at).map((s) => s - this.at));
      this.sim.encodeSteps(next);
      this.at += next;
      count -= next;
      if (this.at % this.spacing === 0) this.keep();
      if (this.resumed.includes(this.at)) this.wake();
    }
  }

  /** The shot really had this many steps. Anything kept after that was a guess. */
  end(steps: number) {
    // An endless shot was stopped by hand, so any steps after that really happened. The next seek goes back to a copy.
    if (!this.sim.endless) this.at = Math.min(this.at, steps);
    const late = this.kept.filter((k) => k.step > steps);
    this.kept = this.kept.filter((k) => k.step <= steps);
    this.spare.push(...late.map((k) => k.buffers));
  }

  /** Lets a finished shot run on for a while. It stops again by itself. */
  resume() {
    if (this.resumed.includes(this.at)) return;
    this.resumed.push(this.at);
    // A copy made at this step holds the stopped state, which would be woken twice. Keep it simple and drop it.
    const same = this.kept.filter((k) => k.step === this.at && k.step > 0);
    this.kept = this.kept.filter((k) => !same.includes(k));
    this.spare.push(...same.map((k) => k.buffers));
    this.wake();
  }
  private wake() { this.sim.device.queue.writeBuffer(this.sim.buffers.globals, STOP_AT, new Uint32Array([0, 0])); }

  /** Brings the simulation to exactly this step. */
  seek(step: number) {
    let from = this.kept[0];
    for (const k of this.kept) if (k.step <= step && k.step > from.step) from = k;
    if (step < this.at || from.step > this.at) this.restore(from);
    this.run(step - this.at);
  }

  private keep() {
    if (this.kept.some((k) => k.step === this.at) || (this.resumed.includes(this.at) && this.at > 0)) return;
    const most = Math.min(96, Math.max(6, Math.floor(BUDGET / this.bytes)));
    if (this.kept.length >= most) {
      this.spacing *= 2;
      const out = this.kept.filter((k) => k.step % this.spacing);
      this.kept = this.kept.filter((k) => !(k.step % this.spacing));
      this.spare.push(...out.map((k) => k.buffers));
      if (this.at % this.spacing) return;
    }
    const d = this.sim.device;
    const parts = [...this.sim.stateBuffers(), ...this.air.stateBuffers()];
    const buffers = this.spare.pop() ?? parts.map(({ size }) => d.createBuffer({
      label: 'replay copy', size: Math.max(size, 4), usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    }));
    const encoder = d.createCommandEncoder();
    parts.forEach(({ buffer, size }, i) => { if (size) encoder.copyBufferToBuffer(buffer, 0, buffers[i], 0, size); });
    d.queue.submit([encoder.finish()]);
    this.kept.push({ step: this.at, buffers });
  }

  private restore(k: Keep) {
    const encoder = this.sim.device.createCommandEncoder();
    const mine = this.sim.stateBuffers();
    mine.forEach(({ buffer, size }, i) => { if (size) encoder.copyBufferToBuffer(k.buffers[i], 0, buffer, 0, size); });
    this.air.stateBuffers().forEach(({ buffer, also, size }, i) => {
      for (const to of [buffer, also]) encoder.copyBufferToBuffer(k.buffers[mine.length + i], 0, to, 0, size);
    });
    this.sim.device.queue.submit([encoder.finish()]);
    this.at = k.step;
  }
}
