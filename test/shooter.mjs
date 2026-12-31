// One worker of test/shots.mjs. It has a simulator to itself and fires the designs it is sent.
import { create, globals } from 'webgpu';

Object.assign(globalThis, globals);
Object.defineProperty(globalThis, 'navigator', { value: { gpu: create([]) }, configurable: true });
const { Simulator } = await import(process.argv[2]);
const sim = await Simulator.create();
sim.device.lost.then(({ message }) => { console.error(message); process.exit(1); });

process.on('message', async ({ design, quality, batch }) => {
  try {
    const shot = await sim.runToEnd(design, quality, batch);
    process.send({ shot: { ...shot, print: await sim.fingerprint() } });
  } catch (error) { process.send({ error: error.stack }); }
});
process.on('disconnect', () => process.exit());
process.send({ ready: sim.adapterName });
