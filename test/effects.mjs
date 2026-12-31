// Checks that replays are exact, that sound follows the shot, and that the replay bar and settings work.
import { serve } from './serve.mjs';

const { browser, url, check, watch, end } = await serve();
const shots = process.env.SHOTS; // Folder for screenshots, if you want to look.

/** The replay and the sound by themselves, without the page around them. */
async function engine(id) {
  const page = await browser.newPage();
  const problems = watch(page);
  await page.goto(`${url}#lab`);
  const r = await page.evaluate(async (id) => {
    const { Simulator, PRESETS, ringDesign, fx } = window.ringFoundry;
    const design = id === 'bells'
      ? ringDesign('Bells', 16, [['core', 9], ['lantern', 5], ['mirror', 4], ['bell', 6], ['shell', 4], ['charge', 26]])
      : PRESETS.find((p) => p.id === id).design;
    const sim = await Simulator.create();
    const plain = await sim.runToEnd(design, 'medium');
    const plainEnd = await sim.fingerprint();

    const air = await fx.Air.create(sim);
    const recorder = new fx.Recorder(sim, air);
    const line = new fx.Timeline((m) => fx.scoreOf(m.coreBurned, m.fuelBurned, 2));
    const rows = [];
    sim.follower = air.follow;
    sim.load(design, 'medium');
    await sim.chainAtRest();
    sim.fire();
    recorder.start();
    let watchedEnd = '';
    let runs = 0;
    const prints = {};
    for (;;) {
      if (recorder.at === 96) prints[96] = await sim.fingerprint();
      recorder.run(16);
      const p = await sim.progress(rows.length);
      rows.push(...p.rows);
      if (!p.done) continue;
      recorder.end(rows.length);
      watchedEnd ||= await sim.fingerprint();
      if (runs++ === 2) break;
      recorder.resume();
    }
    const steps = rows.length;
    const last = await sim.fingerprint();
    (await air.listen(0, steps)).forEach((ear, i) => line.add({ ...rows[i], ...ear }));
    const replay = {};
    for (const step of [96, steps, 96, 97, plain.steps, steps]) { recorder.seek(step); (replay[step] ??= []).push(await sim.fingerprint()); }

    const seconds = line.steps / 60;
    const context = new OfflineAudioContext(2, Math.ceil(seconds * 22050), 22050);
    const sound = new fx.ShotSound(context, fx.mixer(context, context.destination));
    line.cues.forEach((c, i) => sound.set(c, i / 60));
    const heard = await context.startRendering();
    const data = heard.getChannelData(0);
    const loud = (from, to) => Math.sqrt(data.slice(Math.max(0, from) * 367.5, to * 367.5).reduce((n, x) => n + x * x, 0) / ((to - Math.max(0, from)) * 367.5));
    const peak = line.peak;
    return {
      same: plainEnd === watchedEnd && plain.steps < steps, plainSteps: plain.steps, steps, replay, last, early: prints[96], copies: recorder.copies,
      sane: line.moments.every((m) => Object.values(m).every(Number.isFinite)),
      wind: Math.max(...line.moments.map((m) => Math.abs(m.east))), top: data.reduce((n, x) => Math.max(n, Math.abs(x)), 0),
      burst: loud(peak - 5, peak + 25), before: loud(peak - 60, peak - 35), marks: line.findMarks().map((m) => m.name),
    };
  }, id);
  check(`${id}: watching a shot does not change it`, r.same, `${r.plainSteps} steps, then ${r.steps - r.plainSteps} more of aftermath`);
  check(`${id}: replays land on the same particles`, r.replay[96].every((p) => p === r.early) && r.replay[r.steps].every((p) => p === r.last), `${r.copies} copies kept`);
  check(`${id}: the air moves and every reading is a number`, r.sane && r.wind > 0.3, `up to ${r.wind.toFixed(2)}`);
  check(`${id}: the sound is there and does not clip`, r.top > 0.1 && r.top <= 1, r.top.toFixed(2));
  if (id === 'even') {
    check('the burst is much louder than the moment before it', r.burst > 2.5 * r.before, `${r.before.toFixed(3)} then ${r.burst.toFixed(3)}`);
    check('the replay marks the big moments', r.marks.join() === 'Push arrives,Chain passes 1,Tightest squeeze,Burst,Blast hits the wall', r.marks.join(', '));
  }
  check(`${id}: no page errors`, problems.length === 0, problems.join('; '));
  await page.close();
}

/** The real page. At #photo a frame can be put on it as a plain picture. */
async function pageItself() {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const problems = watch(page);
  await page.goto(`${url}#photo`);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const ready = () => page.waitForFunction(() => !document.getElementById('fire').disabled);
  const place = async () => +await page.getByRole('slider', { name: 'Place in the shot' }).inputValue();
  /** Average brightness of the middle of the board, where the burst is. */
  const look = async (name) => {
    await page.evaluate(() => window.ringFoundry.photo());
    if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
    return page.evaluate(() => {
      const canvas = document.getElementById('board');
      const { data } = canvas.getContext('2d').getImageData(canvas.width * 0.44, canvas.height * 0.44, canvas.width * 0.12, canvas.height * 0.12);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
      return sum / data.length / 0.75;
    });
  };
  await ready();
  await button('Settings').click();
  await page.getByLabel('Replay each burst in slow motion').uncheck();
  await page.getByLabel('Volume').fill('30');
  if (shots) await page.screenshot({ path: `${shots}/settings.png` });
  await page.keyboard.press('Escape');
  await button('Sound').click();
  check('the sound button mutes', await button('Sound').getAttribute('aria-pressed') === 'false');
  await page.reload();
  await ready();
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('ring-foundry-effects')));
  check('settings are kept', kept.volume === 0.3 && kept.muted === true && kept.autoReplay === false && await button('Sound').getAttribute('aria-pressed') === 'false');

  await page.evaluate(() => { window.heads = []; window.ringFoundry.game.on('playhead', (p) => window.heads.push(p)); });
  await page.selectOption('#count', 'off');
  await page.selectOption('#speed', '6');
  await page.click('#fire');
  await page.locator('.replay-bar').waitFor({ timeout: 60_000 });
  const steps = +await page.getByRole('slider', { name: 'Place in the shot' }).getAttribute('max');
  check('the replay waits at the end', await place() === steps && await button('Play replay').isVisible());
  await button('Previous moment').click();
  await button('Previous moment').click();
  const burst = await place();
  check('moments can be jumped between', burst > 100 && burst < steps, await page.locator('.replay-name').innerText());
  const bright = await look('burst');
  await button('One step back').click();
  check('single steps work', await place() === burst - 1);
  const heads = await page.evaluate(() => window.heads.map((p) => p.step));
  check('the instruments are told where the replay is', heads.at(-1) === burst - 1);
  await page.getByLabel('Replay speed').selectOption('1');
  await button('Play replay').click();
  await page.waitForFunction((from) => +document.querySelector('.replay-track input').value > from + 5, burst);
  await button('Pause replay').click();
  const stopped = await place();
  await page.waitForTimeout(150);
  check('it plays and pauses', await place() === stopped, `from ${burst - 1} to ${stopped}`);
  await page.getByLabel('Replay speed').selectOption('-1');
  await button('Play replay').click();
  await page.waitForFunction((from) => +document.querySelector('.replay-track input').value < from - 5, stopped);
  await button('Pause replay').click();
  check('it plays backwards', await place() < stopped - 5);

  const slider = page.getByRole('slider', { name: 'Place in the shot' });
  await slider.fill(String(burst));
  check('the same step looks the same again', Math.abs(await look('burst-again') - bright) < 0.05);
  // Set straight on the page, since the window covers the board while it is open.
  await page.evaluate(() => { const soft = document.getElementById('soft'); soft.checked = true; soft.dispatchEvent(new Event('change')); });
  const softer = await look('softer');
  check('softer light is darker', softer < bright * 0.85, `${bright.toFixed(1)} and ${softer.toFixed(1)}`);
  for (const view of ['heat', 'squeeze', 'shock']) {
    await page.evaluate((view) => { const list = document.getElementById('view'); list.value = view; list.dispatchEvent(new Event('change')); }, view);
    check(`the ${view} view draws`, await look(view) > 5);
  }
  await page.click('#fire');
  check('going back to the board puts the replay away', await page.locator('.replay-bar').count() === 0);
  check('no page errors', problems.length === 0, problems.join('; '));
}

const run = (work) => work.catch((error) => check('the test ran to the end', false, error.stack));
// Side by side, since each spends most of its time waiting for the simulation.
await Promise.all([run(engine('even')), run(engine('bells')), run(pageItself())]);
await end();
