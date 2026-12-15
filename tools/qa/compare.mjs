// Before/after harness: fixed-camera stills, short frame sequences and scene transitions per
// scene, at 1280x800 (dpr 1) and 390x844 (dpr 3, touch), for one build. Deterministic:
// Math.random is seeded and the rAF loop is stopped; frames advance with stepFrame(1/30).
//
// usage: node tools/qa/compare.mjs <label> <baseUrl> <outDir>
//   e.g. node tools/qa/compare.mjs baseline http://127.0.0.1:4399/ /tmp/hfd-qa-video/compare
//        node tools/qa/compare.mjs current  http://127.0.0.1:4307/ /tmp/hfd-qa-video/compare
// then:  python3 tools/qa/compare_sheet.py /tmp/hfd-qa-video/compare <sheetDir>
import { chromium } from '/usr/share/nodejs/playwright-core/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const [LABEL, BASE, OUTROOT] = process.argv.slice(2);
if (!LABEL || !BASE || !OUTROOT) { console.error('usage: compare.mjs <label> <baseUrl> <outDir>'); process.exit(2); }
const OUT = path.join(OUTROOT, LABEL);
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  desk: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mob: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
const SCENES = ['subway_platform', 'street', 'last_block', 'building', 'apartment'];
// direction to walk for the short motion sequence (world axes)
const WALK = { subway_platform: [1, 0.3], street: [1, 0.5], last_block: [1, 0.4], building: [1, 0.2], apartment: [-1, 0.3] };
// how each scene is left, for the transition sequence
const EXIT = {
  subway_platform: { action: 'subway_exit' },
  street: { walk: [620, 352], waitSignal: true },
  last_block: { walk: [512, 318] },
  building: { holdDoor: true, action: 'inner_door' },
};

const errors = [];
const log = [];
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--force-color-profile=srgb', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'] });

async function newPage(vpName) {
  const ctx = await browser.newContext({ ...VIEWPORTS[vpName], reducedMotion: 'no-preference' });
  await ctx.addInitScript(() => {
    let a = 0x9e3779b9;
    Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    try { localStorage.clear(); } catch {}
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${vpName} console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${vpName} pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${vpName} HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}?debug=1&lang=en`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__theWayHome && window.__theWayHome.ready === true, null, { timeout: 30000 });
  await page.waitForTimeout(400);
  return { ctx, page };
}

const step = (page, n) => page.evaluate((k) => { for (let i = 0; i < k; i++) window.__theWayHome.stepFrame(1 / 30); }, n);
const st = (page) => page.evaluate(() => window.__theWayHome.getState());
const shot = (page, p) => page.screenshot({ path: p });

async function tapWorld(page, x, y) {
  await page.evaluate(([wx, wy]) => {
    const e = window.__engine; const c = e.worldToCss(wx, wy);
    e.handlePointerDown(c.x, c.y, 7); e.handlePointerUp(c.x, c.y, 7);
  }, [x, y]);
}
async function stepUntil(page, fn, max = 900) {
  for (let i = 0; i < max; i += 6) {
    await step(page, 6);
    const s = await st(page);
    if (fn(s)) return s;
  }
  return st(page);
}
async function gotoAction(page, id) {
  const d = await page.evaluate((aid) => (window.__engine.buildActionDefs().find((a) => a.id === aid) || null), id).catch(() => null);
  if (!d) return false;
  // the stand point can resolve to a spot where a neighbouring action wins; try a few nearby taps
  for (const [ox, oy] of [[-4, 6], [0, 0], [-6, 2], [4, 6], [0, 10]]) {
    await tapWorld(page, d.stand.x + ox, d.stand.y + oy);
    await stepUntil(page, (s) => !s.player.moving && !s.destination, 900);
    const ca = await page.evaluate(() => window.__theWayHome.getContextAction());
    if (ca && ca.id === id) return true;
  }
  return false;
}

for (const vp of Object.keys(VIEWPORTS)) {
  // title
  {
    const { ctx, page } = await newPage(vp);
    await shot(page, path.join(OUT, `${vp}_00_title.png`));
    await ctx.close();
  }
  for (const [si, scene] of SCENES.entries()) {
    const tag = `${vp}_${si + 1}_${scene}`;
    const { ctx, page } = await newPage(vp);
    try {
      await page.evaluate(() => window.__theWayHome.start());
      await page.evaluate((sc) => { const e = window.__engine; e.stopLoop(); e.debugEnterScene(sc); }, scene);
      await step(page, 120); // 4 s settle: family message / fades / greetings run their course
      await shot(page, path.join(OUT, `${tag}_still.png`));
      // motion: walk 0.8 s, then release and settle 0.4 s; every 2nd frame
      const seqDir = path.join(OUT, `${tag}_seq`);
      fs.mkdirSync(seqDir, { recursive: true });
      const [mx, my] = WALK[scene];
      let k = 0;
      await page.evaluate(([x, y]) => window.__theWayHome.setMoveInput(x, y), [mx, my]);
      for (let i = 0; i < 12; i++) { await step(page, 2); await shot(page, path.join(seqDir, `${String(k++).padStart(2, '0')}.png`)); }
      await page.evaluate(() => window.__theWayHome.setMoveInput(0, 0));
      for (let i = 0; i < 6; i++) { await step(page, 2); await shot(page, path.join(seqDir, `${String(k++).padStart(2, '0')}.png`)); }
      await ctx.close();
    } catch (e) {
      log.push(`${tag}: ERROR ${e.message}`);
      await ctx.close();
    }
    // transition out of the scene, on a fresh page so scene state is clean
    const ex = EXIT[scene];
    if (ex) {
      const { ctx, page } = await newPage(vp);
      try {
        await page.evaluate(() => window.__theWayHome.start());
        await page.evaluate((sc) => { const e = window.__engine; e.stopLoop(); e.debugEnterScene(sc); }, scene);
        await step(page, 30);
        let ready = true;
        if (ex.waitSignal) await stepUntil(page, (s) => s.street.signal === 'walk', 1200);
        if (ex.holdDoor) {
          ready = await gotoAction(page, 'outer_door');
          if (ready) {
            await page.evaluate(() => window.__theWayHome.setActionHeld(true));
            await stepUntil(page, (s) => s.building.neighborThroughDoor, 1200);
            await page.evaluate(() => window.__theWayHome.setActionHeld(false));
            await step(page, 30);
          }
        }
        if (ex.action) ready = ready && (await gotoAction(page, ex.action));
        if (!ready) { log.push(`${tag}: could not reach exit ${JSON.stringify(ex)}`); }
        else {
          const tDir = path.join(OUT, `${tag}_exit`);
          fs.mkdirSync(tDir, { recursive: true });
          if (ex.action) await page.evaluate(() => window.__theWayHome.triggerAction());
          if (ex.walk) {
            await tapWorld(page, ex.walk[0], ex.walk[1]);
            // pre-roll: walk (unrecorded) until ~1 s from the edge
            await stepUntil(page, (s) => s.scene !== scene || Math.hypot(ex.walk[0] - s.player.x, ex.walk[1] - s.player.y) < 50, 1500);
          }
          // record until the next scene has settled: every 2nd frame, up to 6 s
          let n = 0; let settled = 0;
          for (let i = 0; i < 90; i++) {
            await step(page, 2);
            await shot(page, path.join(tDir, `${String(n++).padStart(2, '0')}.png`));
            const s = await st(page);
            if (s.scene !== scene && !s.transitioning) settled++;
            if (settled >= 12) break;
          }
          log.push(`${tag}: exit recorded ${n} frames -> ${(await st(page)).scene}`);
        }
      } catch (e) {
        log.push(`${tag} exit: ERROR ${e.message}`);
      }
      await ctx.close();
    }
  }
}

// montage shots (capture mode) at 1920x1080: every 6th frame + last frame of each shot
const FRAMES = { 1: 36, 2: 36, 3: 42, 4: 30, 5: 30, 6: 81 };
{
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  for (const s of Object.keys(FRAMES)) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`shot${s} pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`shot${s} console: ${m.text()}`); });
    await page.goto(`${BASE}?capture=1&shot=${s}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__theWayHome && window.__theWayHome.ready === true, null, { timeout: 30000 });
    const dir = path.join(OUT, `shot${s}`);
    fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i < FRAMES[s]; i++) {
      await page.evaluate(() => window.__theWayHome.stepFrame(1 / 30));
      if (i % 6 === 0 || i === FRAMES[s] - 1) await page.screenshot({ path: path.join(dir, `${String(i).padStart(4, '0')}.png`) });
    }
    await page.close();
  }
  await ctx.close();
}

await browser.close();
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ label: LABEL, base: BASE, errors, log }, null, 2));
console.log(log.join('\n'));
console.log('errors:', errors.length ? errors : 'none');
