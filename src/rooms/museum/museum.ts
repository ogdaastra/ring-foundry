import { ACESFilmicToneMapping, Color, Euler, Group, Mesh, PCFShadowMap, PerspectiveCamera, Raycaster, Vector2, Vector3, type Object3D } from 'three';
import { fromFile } from '../../design';
import { effects } from '../../fx/settings';
import type { Game } from '../../game';
import { Kit, release } from '../kit';
import { bestDesigns, type ShotLog, type ShotRecord } from '../log';
import { button, make, openShell } from '../shell';
import { RoomSound } from '../sound';
import { MOODS, building, label } from './building';
import { designModel } from './design3d';
import { EXHIBITS, HALLS, type Exhibit } from './exhibits';
import { MODELS, sharedMaterials, type Model } from './models';
import { DESIGN_SPOTS, POOL, ROOMS, SPOTS, roomAt, walkTo, type Post, type RoomId, type Spot } from './plan';

const EYE = 1.65;

interface Stop {
  spot: Spot;
  title: string;
  exhibit?: Exhibit;
  design?: ShotRecord;
  model?: Model;
  /** Where the lamp points. */
  heart: Vector3;
}

const link = (name: string, url: string) => make('a', { textContent: name, href: url, target: '_blank', rel: 'noopener' });

function sources(exhibit: Exhibit) {
  const p = make('p', { className: 'sources' }, 'From: ');
  exhibit.sources.forEach((s, i) => p.append(i ? ', ' : '', link(s.name, s.url)));
  return p;
}

/** Every exhibit as plain text, for reading without walking, and for browsers without 3D. */
function catalogue(close: (() => void) | null): HTMLElement {
  const page = make('div');
  if (close) page.append(button('Close the list', close, 'close'));
  page.append(make('h2', { textContent: 'Everything in the history halls' }),
    make('p', { textContent: 'The rest of this game is invented. These halls are not. Each entry says where its facts come from, and all of them were checked on 31 December 2026.' }));
  for (const hall of HALLS) {
    page.append(make('h3', { textContent: hall.title }), make('p', { textContent: hall.intro }));
    for (const e of EXHIBITS.filter((x) => x.hall === hall.id)) {
      page.append(make('h4', { textContent: `${e.title}, ${e.when}` }), make('p', { textContent: `On show: ${e.shows}` }),
        ...e.text.map((textContent) => make('p', { textContent })), sources(e));
    }
  }
  const box = make('div', { className: 'catalogue', tabIndex: -1 }, page);
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'All exhibits as text');
  return box;
}

export function openMuseum(log: ShotLog, game: Game) {
  const shell = openShell('Museum', 'The museum. Walk with W, A, S and D or the arrow keys, drag to look round, and press N for the next exhibit. The list button shows every exhibit as text.');
  const { dialog, canvas, renderer } = shell;
  if (!renderer) {
    canvas.remove();
    dialog.append(catalogue(null));
    dialog.append(shell.top);
    return;
  }

  const sound = new RoomSound();
  sound.air(140, 0.028);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  // ---- What is on show
  const m = sharedMaterials();
  const house = building(m, renderer);
  const { scene } = house;
  const posts: Post[] = [];
  const stops: Stop[] = [];
  const targets: Object3D[] = [];

  const place = (room: RoomId, object: Object3D, stop: Stop, solid: number) => {
    const { spot } = stop;
    object.position.set(spot.x, 0, spot.z);
    object.rotation.y = spot.turn;
    object.userData.stop = stop;
    house.rooms.get(room)!.add(object);
    if (solid) posts.push({ x: spot.x, z: spot.z, r: solid });
    targets.push(object);
    stops.push(stop);
  };
  /** A slanted card on a thin stand, in front and to one side. */
  const card = (title: string, when: string, x: number, z: number) => {
    const g = new Kit().rod(m.brass, 0.015, 0.95, 0, 0.475, 0).box(m.black, 0.62, 0.02, 0.3, 0, 0.98, 0.02, [0.62, 0, 0]).rod(m.brass, 0.14, 0.02, 0, 0.01, 0, undefined, 24).build();
    const face = label(title, when);
    face.position.set(0, 0.993, 0.026);
    face.rotation.x = -Math.PI / 2 + 0.62;
    g.add(face);
    g.position.set(x, 0, z);
    return g;
  };

  const best = bestDesigns(log.all(), DESIGN_SPOTS.length);
  DESIGN_SPOTS.forEach((spot, i) => {
    const design = best[i];
    const g = new Group();
    const kit = new Kit();
    kit.box(m.stone, 1.5, 0.75, 1.1, 0, 0.375, 0).box(m.black, 1.62, 0.1, 1.22, 0, 0.05, 0);
    const title = design ? design.name : 'Kept for you';
    let move: Model['move'];
    if (design) {
      kit.rod(m.brass, 0.17, 0.05, 0, 0.775, 0, undefined, 32).rod(m.brass, 0.03, 0.4, 0, 0.98, -0.12);
      const model = designModel(fromFile(design.file).cells);
      model.position.y = 1.62;
      g.add(model);
      move = (t) => { model.rotation.set(-0.12, Math.sin(t * 0.35 + i) * 0.75, 0, 'YXZ'); };
      move(0);
    } else {
      // A dust sheet over nothing yet.
      kit.ball(m.pale, 0.42, 0, 0.86, 0, [1.25, 0.45, 0.95]);
    }
    g.add(kit.build(), card(title, design ? `Score ${design.outcome.score.toFixed(1)}` : 'Fire a design to fill this', 0.98, 0.75));
    place('archive', g, { spot, title, design, model: { object: g, solid: 0.95, move }, heart: new Vector3(spot.x, 1.4, spot.z) }, 0.95);
  });

  for (const spot of SPOTS) {
    const exhibit = EXHIBITS.find((e) => e.id === spot.id)!;
    const model = MODELS[spot.id](m);
    const g = new Group();
    const side = spot.id === 'lanterns' ? 2 : Math.max(0.9, model.solid * 0.85);
    const ahead = spot.id === 'lanterns' ? POOL.z + 0.45 : spot.id === 'clock' ? 0.2 : Math.max(0.85, model.solid * 0.7);
    g.add(model.object, card(exhibit.title, exhibit.when, side, ahead));
    place(exhibit.hall, g, { spot, title: exhibit.title, exhibit, model, heart: new Vector3(spot.x, spot.id === 'clock' ? 2 : 1.1, spot.z) }, model.solid);
  }
  renderer.shadowMap.needsUpdate = true;

  // ---- The page over it
  const words = make('div', { className: 'words', tabIndex: 0 });
  words.setAttribute('role', 'region');
  words.setAttribute('aria-label', 'About this exhibit');
  words.setAttribute('aria-live', 'polite');
  const buttons = make('div', { className: 'row' });
  const plaque = make('aside', { className: 'room-panel plaque', hidden: true }, words, buttons);
  const near = button('', () => { if (close) read(close); }, 'museum-near');
  near.hidden = true;
  const previous = button('Previous', () => visit(-1));
  const next = button('Next', () => visit(1));
  const jump = make('select', { ariaLabel: 'Go to an exhibit' });
  const groups: [string, Stop[]][] = [
    ['Your drawings', stops.filter((s) => !s.exhibit && s.design)],
    ...HALLS.map((h): [string, Stop[]] => [h.title, stops.filter((s) => s.exhibit?.hall === h.id)]),
  ];
  jump.append(make('option', { value: '', textContent: 'Go to…' }));
  for (const [name, list] of groups) {
    if (!list.length) continue;
    const g = make('optgroup', { label: name });
    for (const s of list) g.append(make('option', { value: String(stops.indexOf(s)), textContent: s.title }));
    jump.append(g);
  }
  jump.onchange = () => { if (jump.value) goTo(stops[+jump.value]); };
  const all = button('Read as a list', () => {
    const page = catalogue(() => { page.remove(); all.focus(); });
    dialog.append(page);
    page.focus();
  });
  const help = make('div', { className: 'room-panel museum-help' }, make('p', { textContent: 'Walk with W, A, S and D or the arrow keys. Drag to look round. Click an exhibit to read about it, or the floor to walk there. N goes to the next one.' }));
  const desk = make('div', { className: 'room-panel museum-desk' }, previous, jump, next, all);
  dialog.append(help, near, plaque, desk);
  setTimeout(() => help.remove(), 14_000);

  // ---- The visitor
  const camera = new PerspectiveCamera(64, 1, 0.06, 90);
  const me = { x: 0, z: 6.6, yaw: 0, pitch: -0.02 };
  const pressed = new Set<string>();
  let close: Stop | null = null;
  let reading: Stop | null = null;
  /** A walk that the museum makes for the visitor. */
  let trip: { path: [number, number][]; look: Vector3 | null; then?: () => void } | null = null;
  let time = 0;
  let stride = 0;
  let stepped = 0;
  const mood = { level: 1.1, shine: 0.42, sun: 1.3, sky: new Color(MOODS.lobby.sky), ground: new Color(MOODS.lobby.ground) };

  let voice: SpeechSynthesisUtterance | null = null;
  const speech = 'speechSynthesis' in window ? window.speechSynthesis : null;
  function quiet() { if (voice) { speech?.cancel(); voice = null; } }

  function read(stop: Stop) {
    quiet();
    reading = stop;
    plaque.hidden = false;
    words.scrollTop = 0;
    help.remove();
    if (stop.exhibit) {
      const e = stop.exhibit;
      words.replaceChildren(make('h3', { textContent: e.title }), make('p', { className: 'when', textContent: e.when }),
        ...e.text.map((textContent) => make('p', { textContent })), sources(e));
      const aloud = button('Read aloud', () => {
        if (voice) { quiet(); aloud.textContent = 'Read aloud'; return; }
        voice = new SpeechSynthesisUtterance([e.title, ...e.text].join('. '));
        voice.lang = 'en-GB';
        voice.rate = 0.95;
        voice.onend = () => { voice = null; aloud.textContent = 'Read aloud'; };
        speech!.speak(voice);
        aloud.textContent = 'Stop reading';
      });
      buttons.replaceChildren(...(speech ? [aloud] : []), button('Close', put));
    } else if (stop.design) {
      const { design } = stop;
      const o = design.outcome;
      const dl = make('dl');
      const rows: [string, string][] = [['Score', o.score.toFixed(1)], ['Core used', `${Math.round(o.coreShare * 100)}%`], ['Highest chain reading', o.chain.toFixed(2)], ['Hardest squeeze', `${o.squeeze.toFixed(1)} times`],
        ['Fired', new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).format(design.fired)]];
      for (const [a, b] of rows) dl.append(make('dt', { textContent: a }), make('dd', { textContent: b }));
      words.replaceChildren(make('h3', { textContent: design.name }), make('p', { className: 'when', textContent: `Your number ${best.indexOf(design) + 1}` }), dl,
        make('p', { textContent: 'Cut open to show the drawing. The material and the numbers are invented, like everything in this room.' }));
      buttons.replaceChildren(button('Open on the board', () => { shell.close(); game.show(fromFile(design.file)).catch(console.error); }), button('Close', put));
    } else {
      words.replaceChildren(make('h3', { textContent: 'Kept for you' }), make('p', { textContent: 'The Foundry shows its six best drawings here. Fire a new design that scores more than nothing, and it will be standing here next time you visit.' }));
      buttons.replaceChildren(button('Close', put));
    }
    // Someone stepping through with Next keeps that button, everyone else moves to the text.
    if (!desk.contains(document.activeElement)) words.focus({ preventScroll: true });
  }
  function put() {
    quiet();
    reading = null;
    plaque.hidden = true;
    canvas.focus();
  }

  /** Points on the way to a place, going through each doorway in between and round the pool. */
  function route(x: number, z: number): [number, number][] {
    const path: [number, number][] = [];
    const down = z < me.z;
    const doors = ROOMS.slice(0, -1).map((r) => r.to).filter((d) => (down ? d < me.z && d > z : d > me.z && d < z));
    if (!down) doors.reverse();
    for (const d of doors) path.push([0, d]);
    const [low, high] = [POOL.at - POOL.z - 0.8, POOL.at + POOL.z + 0.8];
    const within = (v: number) => v > low && v < high;
    const passes = down ? me.z > low && z < high : me.z < high && z > low;
    if (passes && !(within(me.z) && within(z) && Math.sign(me.x) === Math.sign(x))) {
      const side = (within(z) ? Math.sign(x) : Math.sign(me.x)) || 1;
      const round: [number, number][] = [[side * (POOL.x + 0.75), down ? high : low], [side * (POOL.x + 0.75), down ? low : high]];
      const kept = round.filter(([, rz]) => (down ? rz < me.z && rz > z : rz > me.z && rz < z));
      path.push(...kept);
      path.sort((a, b) => (down ? b[1] - a[1] : a[1] - b[1]));
    }
    path.push([x, z]);
    return path;
  }

  function goTo(stop: Stop, open = true) {
    const [x, z] = stop.spot.stand;
    const look = stop.heart.clone();
    if (stop.spot.id === 'lanterns') look.set(0, 0.4, -67);
    const arrive = () => { if (open) read(stop); };
    pressed.clear();
    if (effects().calmMotion) {
      Object.assign(me, { x, z });
      face(look, 1);
      trip = null;
      arrive();
    } else {
      // Long ways are shortened to the last room, or a tour would be mostly corridor.
      if (Math.abs(me.z - z) > 26) { me.z = z + Math.sign(me.z - z) * 13; me.x = 0; const fixed = walkTo(me, 0, 0, posts); Object.assign(me, fixed); }
      trip = { path: route(x, z), look, then: arrive };
    }
    jump.value = String(stops.indexOf(stop));
  }
  const tour = stops.filter((s) => s.design || s.exhibit);
  function visit(by: number) {
    const now = reading ?? close;
    const i = now ? tour.indexOf(now) : -1;
    const from = i >= 0 ? i : tour.findIndex((s) => s.spot.z < me.z) - (by > 0 ? 1 : 0);
    goTo(tour[(from + by + tour.length) % tour.length]);
  }

  const turnBy = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  function face(at: Vector3, share: number) {
    const [dx, dy, dz] = [at.x - me.x, at.y - EYE, at.z - me.z];
    me.yaw += turnBy(Math.atan2(-dx, -dz) - me.yaw) * share;
    me.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - me.pitch) * share;
  }

  const heading = new Vector3();
  function walk(dt: number) {
    let ahead = 0;
    let aside = 0;
    for (const k of pressed) {
      if (k === 'w' || k === 'arrowup') ahead++;
      if (k === 's' || k === 'arrowdown') ahead--;
      if (k === 'a') aside--;
      if (k === 'd') aside++;
      if (k === 'arrowleft' || k === 'q') me.yaw += dt * 1.7;
      if (k === 'arrowright' || k === 'e') me.yaw -= dt * 1.7;
    }
    let pace = pressed.has('shift') ? 5.4 : 3;
    if (ahead || aside) trip = null;
    heading.set(0, 0, 0);
    if (trip) {
      const [tx, tz] = trip.path[0];
      const [dx, dz] = [tx - me.x, tz - me.z];
      const d = Math.hypot(dx, dz);
      const long = trip.path.length > 1 || d > 5;
      pace = long ? 6 : 3.4;
      if (d < (trip.path.length > 1 ? 0.6 : 0.08)) {
        trip.path.shift();
        if (!trip.path.length) { const { then } = trip; trip.path = [[me.x, me.z]]; if (!trip.look || Math.abs(turnBy(Math.atan2(-(trip.look.x - me.x), -(trip.look.z - me.z)) - me.yaw)) < 0.06) { trip = null; then?.(); } }
      } else heading.set(dx / d, 0, dz / d).multiplyScalar(Math.min(1, d / (pace * dt)));
      if (trip?.look) {
        const last = trip.path.length === 1 && d < 5;
        if (last) face(trip.look, Math.min(1, dt * 4));
        else face(new Vector3(tx, EYE, tz), Math.min(1, dt * 2.5));
      }
    } else if (ahead || aside) {
      const n = Math.hypot(ahead, aside);
      heading.set((-Math.sin(me.yaw) * ahead + Math.cos(me.yaw) * aside) / n, 0, (-Math.cos(me.yaw) * ahead - Math.sin(me.yaw) * aside) / n);
    }
    const before = { x: me.x, z: me.z };
    if (heading.lengthSq()) Object.assign(me, walkTo(me, heading.x * pace * dt, heading.z * pace * dt, posts));
    const gone = Math.hypot(me.x - before.x, me.z - before.z);
    // A walk that is stuck behind something ends where it is, facing the right way.
    if (trip && heading.lengthSq() && gone < pace * dt * 0.1) {
      stuck += dt;
      if (stuck > 0.5) { const t = trip; trip = null; stuck = 0; if (t.look) face(t.look, 1); t.then?.(); }
    } else stuck = 0;
    stride += gone;
    if (stride - stepped > 0.78) { stepped = stride; sound.step(roomAt(me.z).id !== 'lobby'); }
  }
  let stuck = 0;

  const at = new Vector3();
  let lastBeep = 0;
  shell.run((dt, w, h) => {
    const still = effects().calmMotion;
    if (!still) time += dt;
    walk(dt);
    const bob = still ? 0 : Math.sin(stride * 4) * 0.012;
    camera.position.set(me.x, EYE + bob, me.z);
    camera.rotation.copy(new Euler(me.pitch, me.yaw, 0, 'YXZ'));
    camera.aspect = w / h;
    // Beside an open plaque the exhibit would sit half hidden, so the picture shifts over.
    const shift = reading && w > 760 ? Math.min(0.2, 210 / w) * w : 0;
    camera.fov = w < h ? 78 : 62;
    if (shift) camera.setViewOffset(w, h, shift * 0.9, 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();

    const here = roomAt(me.z);
    const i = ROOMS.indexOf(here);
    ROOMS.forEach((r, n) => { house.rooms.get(r.id)!.visible = Math.abs(n - i) <= 1 || (Math.abs(n - i) === 2 && Math.abs(me.x) < 4); });
    const to = MOODS[here.id];
    const share = Math.min(1, dt * 2.2);
    mood.level += (to.level - mood.level) * share;
    mood.shine += (to.shine - mood.shine) * share;
    mood.sun += (to.sun - mood.sun) * share;
    mood.sky.lerp(new Color(to.sky), share);
    mood.ground.lerp(new Color(to.ground), share);
    house.hemi.color.copy(mood.sky);
    house.hemi.groundColor.copy(mood.ground);
    house.hemi.intensity = mood.level;
    house.sun.intensity = mood.sun;
    scene.environmentIntensity = mood.shine;

    // The nearest exhibit, and the four lamps.
    const far = (s: Stop) => Math.hypot(s.spot.x - me.x, s.spot.z - me.z);
    const order = stops.filter((s) => s.spot.id !== 'lanterns').sort((a, b) => far(a) - far(b)).slice(0, 4);
    for (const lamp of house.spots) if (lamp.on && !order.some((s) => s.heart === lamp.on)) { lamp.level = Math.max(0, lamp.level - dt * 3); if (!lamp.level) lamp.on = null; }
    for (const s of order) {
      if (house.spots.some((l) => l.on === s.heart)) continue;
      const free = house.spots.find((l) => !l.on);
      if (!free) break;
      free.on = s.heart;
      free.level = 0;
      free.spot.target.position.copy(s.heart);
      free.spot.target.updateMatrixWorld();
      free.spot.position.set(s.heart.x * 0.52, 4.7, s.heart.z + (Math.abs(s.heart.x) < 1 ? 2.4 : 0.8));
      free.spot.color.setHex(MOODS[roomAt(s.heart.z).id].lamp);
    }
    for (const lamp of house.spots) {
      if (lamp.on && order.some((s) => s.heart === lamp.on)) lamp.level = Math.min(1, lamp.level + dt * 2);
      lamp.spot.intensity = lamp.level * MOODS[here.id].beam;
    }

    close = null;
    let least = 4.6;
    for (const s of stops) {
      const d = s.spot.id === 'lanterns' ? Math.max(0, Math.abs(me.z - POOL.at) - POOL.z) + Math.max(0, Math.abs(me.x) - POOL.x) + 2 : far(s);
      const ahead = (s.spot.x - me.x) * -Math.sin(me.yaw) + (s.spot.z - me.z) * -Math.cos(me.yaw);
      if (d < least && ahead > 0) { least = d; close = s; }
      if (d < 14) s.model?.move?.(time);
    }
    const offer = close && close !== reading && !trip ? `Read: ${(close as Stop).title}` : '';
    if (near.textContent !== offer) near.textContent = offer;
    near.hidden = !offer;
    if (reading && !trip && far(reading) > (reading.spot.id === 'lanterns' ? 12 : 7.5)) { quiet(); reading = null; plaque.hidden = true; }

    // The little satellite is heard before it is seen.
    const ball = stops.find((s) => s.spot.id === 'sputnik')!;
    const off = far(ball);
    if (off < 9 && time - lastBeep > 0.62) { lastBeep = time; sound.beep(1000, 0.28, 0.018 * (1 - off / 9)); }

    if (renderer.getPixelRatio() !== shell.ratio()) renderer.setPixelRatio(shell.ratio());
    renderer.getSize(size);
    if (size.x !== w || size.y !== h) renderer.setSize(w, h, false);
    renderer.render(scene, camera);
  });
  const size = new Vector2();

  // ---- Hands
  let held: { x: number; y: number; far: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => { held = { x: e.clientX, y: e.clientY, far: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!held) return;
    const [dx, dy] = [e.clientX - held.x, e.clientY - held.y];
    held.far += Math.hypot(dx, dy);
    if (held.far < 6) return;
    if (trip) trip = null;
    const k = e.pointerType === 'touch' ? 0.0052 : 0.0034;
    me.yaw += dx * k;
    me.pitch = Math.min(1.1, Math.max(-1.1, me.pitch + dy * k));
    held.x = e.clientX;
    held.y = e.clientY;
  });
  const ray = new Raycaster();
  canvas.addEventListener('pointerup', (e) => {
    const click = held && held.far < 6;
    held = null;
    if (!click) return;
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    const hit = ray.intersectObjects([...house.rooms.values()].filter((r) => r.visible), true).find((x) => (x.object as Mesh).isMesh);
    if (!hit) return;
    for (let o: Object3D | null = hit.object; o; o = o.parent) {
      if (o.userData.stop) return goTo(o.userData.stop as Stop);
    }
    at.copy(hit.point);
    if (at.y < 0.3) trip = { path: route(at.x, at.z), look: null };
  });
  canvas.addEventListener('pointercancel', () => { held = null; });
  dialog.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    const k = e.key.toLowerCase();
    if (target.tagName === 'SELECT' || dialog.querySelector('.catalogue')) return;
    if (target === words && k.startsWith('arrow') && words.scrollHeight > words.clientHeight + 2) return;
    if (k === 'n') visit(1);
    else if (k === 'p') visit(-1);
    else if (k === 'enter' && target === canvas) { if (close) read(close); } else if (/^(w|a|s|d|q|e|shift|arrow(up|down|left|right))$/.test(k)) pressed.add(k);
    else return;
    if (k !== 'shift') e.preventDefault();
  });
  // Escape closes the innermost thing first: the list, then the text, then the museum.
  dialog.addEventListener('cancel', (e) => {
    const page = dialog.querySelector('.catalogue');
    if (!page && !reading) return;
    e.preventDefault();
    if (page) { page.remove(); all.focus(); } else put();
  });
  dialog.addEventListener('keyup', (e) => pressed.delete(e.key.toLowerCase()));
  const drop = () => pressed.clear();
  addEventListener('blur', drop);

  shell.onClose(() => {
    removeEventListener('blur', drop);
    quiet();
    sound.end();
    release(scene);
    house.dispose();
  });
  // test/rooms.mjs reads and sets these.
  Object.assign(dialog, { museum: {
    state: () => ({ x: me.x, z: me.z, yaw: me.yaw, room: roomAt(me.z).id, reading: reading?.spot.id ?? null, walking: !!trip, designs: best.length, voice: !!voice, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    put: (id: string) => { const s = stops.find((x) => x.spot.id === id)!; trip = null; [me.x, me.z] = s.spot.stand; face(s.spot.id === 'lanterns' ? new Vector3(0, 0.4, -67) : s.heart, 1); },
    /** Exhibits whose reading place is inside something solid. */
    blocked: () => stops.filter((s) => { const [x, z] = s.spot.stand; const w = walkTo({ x, z }, 0, 0, posts); return Math.hypot(w.x - x, w.z - z) > 0.01; }).map((s) => s.spot.id),
    stand: (x: number, z: number, yaw: number) => { trip = null; Object.assign(me, { x, z, yaw, pitch: 0 }); },
  } });
}

