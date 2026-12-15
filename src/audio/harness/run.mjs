// Offline audio harness driver (Playwright + Chrome, against `vite` dev on :4304).
//
//   node src/audio/harness/run.mjs foley   <outdir>            every play* method -> <id>.wav
//   node src/audio/harness/run.mjs record  <outdir> [1,2,...]  engine sound calls per capture shot
//   node src/audio/harness/run.mjs montage <outdir>            render each shot from recorded calls
//   node src/audio/harness/run.mjs ir      <outdir>            generated IR per space -> ir_<scene>.wav
//   node src/audio/harness/run.mjs perf    <outdir> <events.json>  render-speed (x realtime)
//   node src/audio/harness/run.mjs route   <outdir> <events.json>  render a recorded full-route timeline
//
// All WAVs are 48 kHz stereo 32-bit float, straight from OfflineAudioContext.
import { chromium } from '/usr/share/nodejs/playwright-core/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.HARNESS_BASE ?? 'http://127.0.0.1:4304';
const [mode, OUT, extra] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });

export const FRAMES = { 1: 36, 2: 36, 3: 42, 4: 30, 5: 30, 6: 81 };
const PREROLL = 3.0; // seconds of settled scene before each shot's first frame
const TAIL = 0.5;

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

const writeB64 = (file, b64) => fs.writeFileSync(file, Buffer.from(b64, 'base64'));

async function openHarness() {
  await page.goto(`${BASE}/src/audio/harness/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__audioHarness?.ready === true, null, { timeout: 30000 });
}

if (mode === 'foley') {
  await openHarness();
  const ids = await page.evaluate(() => window.__audioHarness.FOLEY.map((f) => f.id));
  for (const id of ids) {
    const b64 = await page.evaluate((i) => window.__audioHarness.renderFoley(i), id);
    writeB64(path.join(OUT, `${id}.wav`), b64);
    console.log('rendered', id);
  }
} else if (mode === 'record') {
  const shots = (extra ?? '1,2,3,4,5,6').split(',').map(Number);
  for (const shot of shots) {
    await page.goto(`${BASE}/?capture=1&shot=${shot}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__theWayHome?.ready === true, null, { timeout: 30000 });
    const rec = await page.evaluate(async ({ shot, frames }) => {
      // Vite dev may serve the module with an HMR ?t= query; import exactly the URL main.ts uses
      // so we patch the same class the game's SoundEngine instance comes from.
      const mainSrc = await (await fetch('/src/main.ts')).text();
      const url = (mainSrc.match(/from ["'](\/src\/audio\/soundEngine\.ts[^"']*)["']/) ?? [])[1] ?? '/src/audio/soundEngine.ts';
      const mod = await import(url);
      const proto = mod.SoundEngine.prototype;
      const log = [];
      let frame = -1;
      let depth = 0;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const f = proto[name];
        if (name === 'constructor' || typeof f !== 'function' || !/^(play|set)/.test(name)) continue;
        if (name === 'setMuted') continue;
        proto[name] = function (...a) {
          if (depth === 0) log.push({ frame, m: name, a });
          depth++;
          try { return f.apply(this, a); } finally { depth--; }
        };
      }
      window.__theWayHome.enterCaptureShot(shot);
      for (let i = 0; i < frames; i++) {
        frame = i;
        window.__theWayHome.stepFrame(1 / 30);
      }
      return { log, state: window.__theWayHome.getState() };
    }, { shot, frames: FRAMES[shot] });
    fs.writeFileSync(path.join(OUT, `events_shot${shot}.json`), JSON.stringify(rec, null, 1));
    const summary = rec.log.filter((e) => !/^set(DinnerWarmth|DoorOpenness)$/.test(e.m)).map((e) => `${e.frame}:${e.m}${e.a.length ? '(' + e.a.join(',') + ')' : ''}`);
    console.log(`shot${shot} scene=${rec.state.scene} calls=${rec.log.length}`, summary.join(' '));
  }
} else if (mode === 'montage') {
  await openHarness();
  for (const shot of [1, 2, 3, 4, 5, 6]) {
    const rec = JSON.parse(fs.readFileSync(path.join(OUT, `events_shot${shot}.json`), 'utf8'));
    const setup = rec.log.filter((e) => e.frame < 0);
    const scene = setup.find((e) => e.m === 'setScene')?.a[0] ?? rec.state.scene;
    // Setup-time state calls are applied at t=0 so the scene is settled when the shot begins.
    // Setup-time one-shots happened during the engine's pre-roll simulation (before frame 0):
    // the last call of each method lands on the cut, earlier repeats step back one stride
    // (0.45 s) each, and the train starts 1 s early so the shot sits inside its pass.
    const LEAD = { playTrainDepart: -1.0 };
    const events = [];
    const oneShots = setup.filter((e) => e.m !== 'setScene' && !e.m.startsWith('set'));
    for (const e of setup) {
      if (e.m === 'setScene' || !e.m.startsWith('set')) continue;
      events.push({ t: 0, m: e.m, a: e.a });
    }
    oneShots.forEach((e, i) => {
      const later = oneShots.slice(i + 1).filter((x) => x.m === e.m).length;
      events.push({ t: PREROLL + (LEAD[e.m] ?? 0) - later * 0.45, m: e.m, a: e.a });
    });
    for (const e of rec.log.filter((x) => x.frame >= 0)) events.push({ t: PREROLL + e.frame / 30, m: e.m, a: e.a });
    const dur = PREROLL + FRAMES[shot] / 30 + TAIL;
    const b64 = await page.evaluate((req) => window.__audioHarness.renderTimeline(req), {
      duration: dur, events, scene, seed: 100 + shot, beds: true,
    });
    writeB64(path.join(OUT, `shot${shot}_raw.wav`), b64);
    fs.writeFileSync(path.join(OUT, `shot${shot}_render.json`), JSON.stringify({ scene, preroll: PREROLL, frames: FRAMES[shot], dur, events }, null, 1));
    console.log(`shot${shot} scene=${scene} events=${events.length}`);
  }
} else if (mode === 'ir') {
  await openHarness();
  const irs = await page.evaluate(() => window.__audioHarness.renderImpulses());
  for (const [scene, b64] of Object.entries(irs)) writeB64(path.join(OUT, `ir_${scene}.wav`), b64);
  console.log('impulses', Object.keys(irs).join(' '));
} else if (mode === 'perf') {
  // Render cost: seconds of audio per second of wall time (one renderer thread, this box).
  await openHarness();
  const tl = JSON.parse(fs.readFileSync(extra, 'utf8'));
  const r = await page.evaluate(async (req) => {
    const t0 = performance.now();
    await window.__audioHarness.render(req);
    return performance.now() - t0;
  }, tl);
  console.log(`perf: ${tl.duration}s rendered in ${(r / 1000).toFixed(2)}s wall = ${(tl.duration / (r / 1000)).toFixed(1)}x realtime`);
} else if (mode === 'route') {
  await openHarness();
  const tl = JSON.parse(fs.readFileSync(extra, 'utf8'));
  const b64 = await page.evaluate((req) => window.__audioHarness.renderTimeline(req), tl);
  writeB64(path.join(OUT, path.basename(extra).replace(/\.json$/, '.wav')), b64);
  console.log('route rendered', tl.duration, 's', tl.events.length, 'events');
} else {
  console.error('unknown mode', mode);
  process.exitCode = 2;
}
await browser.close();
console.log('errors:', errors.length ? errors : 'none');
