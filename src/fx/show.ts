import './fx.css';
import type { GameEvents, Game } from '../game';
import { BOARD, VIEW_CELLS } from '../sim/board';
import type { Reading, Simulator, ViewMode } from '../sim/sim';
import { Air } from './air';
import { Recorder } from './recorder';
import { ReplayBar } from './replay';
import { Screen, hazeOf } from './screen';
import { effects, onEffects } from './settings';
import { cue, speaker } from './sound';
import { Timeline, type Cue } from './timeline';

export interface ShowHooks {
  tell: <K extends keyof GameEvents>(event: K, detail: GameEvents[K]) => void;
  /** Score after this reading. */
  score: (r: Reading) => number;
  perCell: () => number;
  /** Something changed that needs a new frame. */
  changed: () => void;
  broke: (error: unknown) => void;
}

export interface Scene { view: string; haze: boolean }

/** After a burst the simulation carries on this many more times, so the blast can cross the board. */
const EXTRA_RUNS = 2;
/** How far before and after the burst the replay that starts by itself goes. */
const LEAD = 40;
const TAIL = 190;
const STILL: Cue = {
  power: 0, heat: 0, exposure: 1.25, shake: { x: 0, y: 0, roll: 0, punch: 0 }, left: 0, right: 0, jolt: 0, roar: 0,
  level: -26, chain: 0, squeeze: 1, strain: 0, ringing: 0, glow: 0, hum: 0, split: 0,
};

/** Runs the look, the sound and the replay of a shot. main.ts runs the shot itself and asks this to draw. */
export class Show {
  /** live: the shot is running. after: it has ended and the aftermath plays on. ready: it can be replayed. */
  private phase: 'idle' | 'live' | 'after' | 'ready' = 'idle';
  private timeline: Timeline;
  private rows: Reading[] = [];
  /** Goes up whenever a shot is started or cleared, so late answers can be dropped. */
  private round = 0;
  private listening = false;
  private extra = 0;
  private busy = false;
  private inFlight = 0;
  private owed = 0;

  private head = 0;
  private playing = false;
  private rate = 0.25;
  private stopAt = Infinity;
  private quietSoon = 0;

  private bar: ReplayBar;
  private off: (() => void)[] = [];
  private scale = 1;
  private slow = { frames: 0, time: 0, last: 0, was: 0, settled: false };
  private recording: MediaRecorder | null = null;

  private constructor(private sim: Simulator, private air: Air, private recorder: Recorder, private screen: Screen, game: Game, private hooks: ShowHooks, private canvas: HTMLCanvasElement) {
    this.timeline = new Timeline(hooks.score);
    sim.follower = air.follow;
    this.bar = new ReplayBar(document.getElementById('replay')!, {
      play: (on) => { this.wrapUp().then(() => this.play(on)).catch(hooks.broke); },
      jump: (step) => { this.wrapUp().then(() => this.jump(step)).catch(hooks.broke); },
      speed: (rate) => { this.rate = rate; },
      clip: () => { this.wrapUp().then(() => this.clip()).catch(hooks.broke); },
      picture: () => { this.wrapUp().then(() => this.picture()).catch(hooks.broke); },
    });
    this.bar.allowClip(typeof MediaRecorder !== 'undefined' && 'captureStream' in canvas);
    this.off = [
      game.on('fired', () => this.start()),
      game.on('readings', (rows) => { this.rows.push(...rows); this.listen(); }),
      game.on('shot', () => { this.phase = 'after'; this.recorder.end(this.rows.length); this.extra = 0; this.listen(); this.goOn(); }),
      game.on('cleared', () => this.clear()),
      game.on('opened', () => this.clear()),
      onEffects(() => hooks.changed()),
    ];
  }

  static async create(sim: Simulator, game: Game, hooks: ShowHooks, canvas: HTMLCanvasElement): Promise<Show> {
    const air = await Air.create(sim);
    return new Show(sim, air, new Recorder(sim, air), await Screen.create(sim, air), game, hooks, canvas);
  }

  /** Lets go of everything, for when the graphics device is lost. */
  destroy() {
    this.round++;
    for (const off of this.off) off();
    this.bar.hide();
    speaker.hush();
    this.sim.follower = null;
    this.recorder.clear();
    this.air.destroy();
    this.screen.destroy();
  }

  private start() {
    this.clear();
    this.phase = 'live';
    this.timeline = new Timeline(this.hooks.score);
    this.recorder.start();
    cue('relay');
  }

  private clear() {
    if (this.phase === 'idle') return;
    this.round++;
    this.phase = 'idle';
    this.rows = [];
    this.playing = false;
    this.busy = false;
    this.listening = false;
    this.owed = 0;
    this.recording?.stop();
    this.recorder.clear();
    this.air.reset();
    this.bar.hide();
    speaker.hush();
  }

  /** Runs steps of the shot, keeping what replay needs. */
  advance(steps: number) { this.recorder.run(steps); }

  /** Fetches what the microphones heard for every reading that has come in. */
  private async listen() {
    if (this.listening) return;
    this.listening = true;
    const mine = this.round;
    try {
      while (mine === this.round && this.timeline.steps < this.rows.length) {
        const from = this.timeline.steps;
        const ears = await this.air.listen(from, this.rows.length);
        if (mine !== this.round) return;
        ears.forEach((ear, i) => this.timeline.add({ ...this.rows[from + i], ...ear }));
        this.hooks.changed();
      }
    } catch (error) { this.hooks.broke(error); } finally { if (mine === this.round) this.listening = false; }
  }

  /** The aftermath: the same simulation, running on after the score has been counted. */
  private goOn() {
    const last = this.rows[this.rows.length - 1];
    const burst = last && this.hooks.score(last) >= 1;
    if (!burst || this.extra >= EXTRA_RUNS) return this.ready();
    this.extra++;
    this.recorder.resume();
  }

  private async more(steps: number) {
    const mine = this.round;
    this.recorder.run(steps);
    const p = await this.sim.progress(this.rows.length);
    if (!p || mine !== this.round || this.phase !== 'after') return;
    this.rows.push(...p.rows);
    if (p.done) { this.recorder.end(this.rows.length); this.goOn(); }
    this.listen();
  }

  private ready() {
    this.phase = 'ready';
    const mine = this.round;
    this.whenHeard(() => {
      if (mine !== this.round) return;
      const { timeline } = this;
      this.head = timeline.steps;
      this.bar.show(timeline.steps, timeline.findMarks());
      this.bar.at(this.head, false);
      speaker.hush();
      const last = this.rows[this.rows.length - 1];
      if (this.wanted) { const go = this.wanted; this.wanted = null; return go(); }
      if (effects().autoReplay && !effects().calmMotion && last && this.hooks.score(last) >= 1) this.playBurst();
    });
  }
  private wanted: (() => void) | null = null;

  private whenHeard(then: () => void) {
    if (!this.listening && this.timeline.steps >= this.rows.length) return then();
    const mine = this.round;
    setTimeout(() => { if (mine === this.round) this.whenHeard(then); }, 30);
  }

  /** Runs what is left of the aftermath at full speed, so the player does not have to wait for it. */
  private wrapUp(): Promise<void> {
    if (this.phase !== 'after') return this.phase === 'ready' ? Promise.resolve() : new Promise(() => {});
    return new Promise((yes) => { this.wanted = yes; });
  }

  playBurst() {
    const peak = this.timeline.peak;
    this.rate = this.bar.speed = 0.25;
    this.jump(Math.max(1, peak - LEAD));
    this.stopAt = Math.min(this.timeline.steps, peak + TAIL);
    this.play(true, this.stopAt);
  }

  private play(on: boolean, until = Infinity) {
    if (this.phase !== 'ready') return;
    this.rate = this.bar.speed;
    if (on && this.rate > 0 && this.head >= this.timeline.steps) this.head = 0;
    if (on && this.rate < 0 && this.head <= 1) this.head = this.timeline.steps;
    this.stopAt = until;
    this.playing = on;
    if (!on) speaker.hush();
    this.report();
    this.hooks.changed();
  }

  private jump(step: number) {
    if (this.phase !== 'ready') return;
    const by = step - this.head;
    this.head = step;
    this.report();
    this.hooks.changed();
    // Dragging makes a short sound of whatever is under the handle.
    if (!this.playing && by) {
      speaker.play(this.cueAt(step), Math.sign(by) * Math.min(1, 0.2 + Math.abs(by) / 30));
      clearTimeout(this.quietSoon);
      this.quietSoon = window.setTimeout(() => { if (!this.playing) speaker.hush(); }, 110);
    }
  }

  private cueAt(step: number): Cue { return this.timeline.cues[Math.max(0, Math.min(this.timeline.steps, Math.ceil(step)) - 1)] ?? STILL; }

  private report() {
    this.bar.at(this.head, this.playing);
    const step = Math.max(1, Math.ceil(this.head));
    const reading = this.timeline.moments[step - 1];
    if (reading) this.hooks.tell('playhead', { reading, step, steps: this.timeline.steps, playing: this.playing });
  }

  /** Called once per screen frame, before drawing. `speed` is the live speed. Returns true if the picture moved. */
  tick(elapsed: number, speed: number, paused: boolean): boolean {
    this.measure(elapsed);
    if (this.phase === 'live') {
      const c = this.timeline.cues[this.timeline.steps - 1];
      if (c && !paused) speaker.play(c, speed); else speaker.hush();
      return false;
    }
    if (this.phase === 'after') {
      const c = this.timeline.cues[this.timeline.steps - 1];
      if (c) speaker.play(c, speed);
      this.owed += elapsed * 60 * speed;
      const steps = this.wanted ? 64 : Math.min(16, Math.floor(this.owed));
      if (this.inFlight < 2 && !this.busy && steps > 0) {
        this.owed = 0;
        this.busy = true;
        this.inFlight++;
        const mine = this.round;
        this.more(steps).catch(this.hooks.broke).finally(() => { this.inFlight--; if (mine === this.round) this.busy = false; });
        return true;
      }
      return false;
    }
    if (this.phase === 'ready' && this.playing) {
      // Drawing waits for the graphics card, so a slow one plays slower and never falls behind.
      if (this.inFlight > 1) return false;
      const end = Math.min(this.timeline.steps, this.stopAt);
      this.head += elapsed * 60 * this.rate;
      if (this.head >= end || this.head <= 1) {
        this.head = Math.max(1, Math.min(end, this.head));
        this.playing = false;
        speaker.hush();
        this.recording?.stop();
      } else speaker.play(this.cueAt(this.head), this.rate);
      this.report();
      return true;
    }
    return false;
  }

  /** Lowers the working size of the picture when frames come slowly. */
  private measure(elapsed: number) {
    const s = this.slow;
    const moving = this.phase === 'live' || this.phase === 'after' || this.playing;
    if (!moving || elapsed > 0.09 || s.settled || effects().detail !== 'auto') { s.frames = s.time = 0; return; }
    s.frames++;
    s.time += elapsed;
    if (s.frames < 45) return;
    const each = s.time / s.frames;
    s.frames = s.time = 0;
    if (each < 0.021) return;
    // If the last cut did not help, the screen itself is slow, so give the detail back and stop trying.
    if (s.was && each > s.was * 0.92) { this.scale = Math.min(1, this.scale / 0.72); s.settled = true; return; }
    if (this.scale < 0.45) { s.settled = true; return; }
    s.was = each;
    this.scale *= 0.72;
  }

  /** Draws the current step. `target` is any texture in the simulator's format. */
  draw(target: GPUTextureView, size: number, scene: Scene) {
    const set = effects();
    const { sim } = this;
    let c = STILL;
    let step = 0;
    let between = 1;
    let back = 0;
    if (this.phase === 'ready') {
      step = Math.max(1, Math.min(this.timeline.steps, Math.ceil(this.head - 1e-6)));
      this.recorder.seek(step);
      c = this.cueAt(step);
      between = Math.max(0, Math.min(1, 1 - (step - this.head)));
      back = (1 - between) * (this.timeline.moments[step - 1]?.dt ?? 0);
      this.inFlight++;
      sim.device.queue.onSubmittedWorkDone().catch(() => {}).finally(() => { this.inFlight--; });
    } else if (this.phase !== 'idle') {
      step = this.recorder.at;
      c = this.timeline.cues[this.timeline.steps - 1] ?? STILL;
    }
    const calm = set.calmLight ? 0.4 : 1;
    const shock = scene.view === 'shock';
    const mode: ViewMode = shock ? 'material' : scene.view as ViewMode;
    const zoom = BOARD / VIEW_CELLS;
    const haze = scene.haze && !shock ? hazeOf(c.level, calm) : 0;
    if (set.detail === 'off' && !shock) {
      return sim.draw(target, { mode, zoom, back, light: calm < 1 ? 0.55 : 1, haze: Math.min(haze, 0.8) });
    }
    const still = set.calmMotion;
    this.screen.draw(target, size * (set.detail === 'light' ? 0.6 : set.detail === 'auto' ? this.scale : 1), {
      look: { mode, zoom, back, haze, light: calm < 1 ? 0.55 : 1 },
      view: shock ? 'shock' : mode === 'material' ? 'full' : 'data',
      between, phase: (step - 1 + between) / 60,
      shake: still ? STILL.shake : c.shake, split: still ? 0 : c.split,
      exposure: calm < 1 ? Math.min(1.1, c.exposure) : c.exposure, bloom: calm < 1 ? 0.35 : 0.95, calm,
      level: c.level, perCell: this.hooks.perCell(),
    });
  }

  private download(blob: Blob, name: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20_000);
  }

  private async picture() {
    if (this.phase !== 'ready') return;
    this.play(false);
    const size = 1440;
    const pixels = await this.sim.capture(size, (view) => this.draw(view, size, this.scene()));
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), size, size), 0, 0);
    canvas.toBlob((blob) => { if (blob) this.download(blob, 'ring-foundry.png'); });
  }
  /** main.ts sets this, so a picture shows what the board shows. */
  scene: () => Scene = () => ({ view: 'material', haze: true });

  /** Plays the burst and saves what is on screen, with its sound. */
  private clip() {
    if (this.phase !== 'ready' || this.recording) return;
    const stream = this.canvas.captureStream(60);
    for (const track of speaker.stream()?.getAudioTracks() ?? []) stream.addTrack(track);
    const type = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const parts: Blob[] = [];
    const recorder = this.recording = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 14_000_000 });
    recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    recorder.onstop = () => {
      this.recording = null;
      stream.getVideoTracks().forEach((t) => t.stop());
      this.download(new Blob(parts, { type: recorder.mimeType }), `ring-foundry.${recorder.mimeType.includes('mp4') ? 'mp4' : 'webm'}`);
    };
    recorder.start();
    this.playBurst();
  }
}
