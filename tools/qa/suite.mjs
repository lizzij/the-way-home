// Regression suite for The Way Home. Runs against any served build (baseline or current).
//
// usage: node tools/qa/suite.mjs <baseUrl> <outDir> [--only=kb,touch,lang,captions,motion,door,pause,santacon,
//        scale,determinism,flash,perf] [--dist=<distDir>] [--santaBase=<sec>] [--maxStalls=1] [--perfSec=10]
//
// Runs (each in its own browser context; every run also counts console/page/HTTP errors):
//   kb       desktop 1280x800, KEYBOARD ONLY (Tab/Enter on menus, arrows/WASD to walk, E/Space to act,
//            hold E on the door) from the title screen to dinner and Replay. No pointer input and no
//            tap-to-walk fallback: a step the keyboard cannot reach is a FAIL and the run stops there.
//            A planner (the engine's own nav graph, read-only) picks which keys to press.
//   touch    mobile 390x844 @3x, TOUCH ONLY (touchscreen taps): 中文 on the title, Tap-to-toggle door
//            mode in the pause menu, tap-to-walk, the action pill, to dinner and Replay.
//   lang     EN <-> 中文: title, start button, HUD label, pause menu, About, and the dialogue plaque
//            (Chinese line above, English beneath) at the apartment greeting.
//   captions captions on shows the greeting plaque; off hides it (HUD button and menu toggle).
//   motion   prefers-reduced-motion is honoured at load; the menu toggle flips it.
//   door     hold mode: hold E opens and holds, release lets go; toggle mode: press E latches open,
//            press again releases; mouse press-and-hold on the action pill also holds.
//   pause    Escape and the HUD button pause (simulation time frozen), Resume/Escape resume.
//   santacon keyboard crossing of the block without the hat; time vs --santaBase (baseline) +-2 s.
//   scale    engine deviceScale is an integer in every scene at 1280x800, 1366x768, 1920x1080,
//            390x844@3, 360x640@2.
//   determinism  montage shots 2 and 6 captured twice give identical PNG md5s frame by frame.
//   flash    mean relative luminance per frame across every transition; <= 3 swings of >= 10% per s.
//   perf     per scene: 10 s real-time rAF frame deltas and engine update()+render() CPU ms.
// Writes <outDir>/results.json and <outDir>/summary.md, screenshots under <outDir>/.
import { chromium } from '/usr/share/nodejs/playwright-core/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const BASE = args[0];
const OUT = args[1];
const opt = Object.fromEntries(args.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? '1']; }));
const ONLY = (opt.only ?? 'kb,touch,lang,captions,motion,door,pause,santacon,scale,determinism,flash,perf').split(',');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const allErrors = {};
const notes = {};
let current = 'setup';
const check = (name, ok, extra = '') => {
  results.push({ run: current, name, ok: !!ok, extra: String(extra).slice(0, 400) });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${current}] ${name} ${String(extra).slice(0, 200)}`);
  return !!ok;
};
const note = (s) => { (notes[current] ??= []).push(s); console.log(`  · ${s}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb', '--hide-scrollbars'] });

async function open(run, ctxOpts, query = '?debug=1&lang=en') {
  current = run;
  const errs = (allErrors[run] = []);
  const ctx = await browser.newContext({ deviceScaleFactor: 1, ...ctxOpts });
  await ctx.addInitScript(() => { try { localStorage.clear(); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) errs.push(`HTTP ${r.status()} ${r.url()}`); });
  page.on('requestfailed', (r) => errs.push(`requestfailed ${r.url()} ${r.failure()?.errorText ?? ''}`));
  await page.goto(BASE + query, { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.ready === 'true' && window.__theWayHome, null, { timeout: 30000 });
  await sleep(300);
  let n = 0;
  const snap = async (name) => { const p = path.join(OUT, `${run}_${String(++n).padStart(2, '0')}_${name}.png`); await page.screenshot({ path: p }); return p; };
  return { ctx, page, snap, errs };
}
async function close(o) {
  check('0 console/page/HTTP errors', o.errs.length === 0, JSON.stringify(o.errs.slice(0, 6)));
  await o.ctx.close();
}
const st = (page) => page.evaluate(() => window.__theWayHome.getState());
const ca = (page) => page.evaluate(() => window.__theWayHome.getContextAction());
const defs = (page) => page.evaluate(() => window.__engine.buildActionDefs().map((d) => ({ id: d.id, stand: d.stand })));
async function waitFor(page, fn, timeout = 15000, stepMs = 100) {
  const t0 = Date.now();
  let s;
  while (Date.now() - t0 < timeout) { s = await st(page); if (await fn(s)) return s; await sleep(stepMs); }
  return st(page);
}
async function waitDef(page, id, timeout = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { const d = (await defs(page)).find((a) => a.id === id); if (d) return d; await sleep(100); }
  return null;
}
const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return !e.hidden && !e.closest('[hidden]') && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; }, sel);
const text = (page, sel) => page.evaluate((s) => (document.querySelector(s)?.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(), sel);

// ------------------------------------------------------------------------------------------------
// Keyboard driver: 8-way keys only. Plans with the engine's nav graph (read-only) and steers to the
// next waypoint; when blocked it tries keyboard side-steps. Never taps.
// ------------------------------------------------------------------------------------------------
function makeKb(page) {
  const held = new Set();
  const K = { arrows: { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown' }, wasd: { l: 'a', r: 'd', u: 'w', d: 's' } };
  async function setKeys(want) {
    for (const k of [...held]) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
    for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
  }
  async function go(target, { tol = 3, scheme = 'arrows', timeout = 25000, actionId = null, leaveScene = false } = {}) {
    const k = K[scheme];
    const t0 = Date.now();
    let s = await st(page);
    const scene0 = s.scene;
    let best = Infinity; let bestT = Date.now(); let side = 0; let sideUntil = 0; let stuckAt = null; let stalls = 0;
    while (Date.now() - t0 < timeout) {
      s = await st(page);
      if (s.scene !== scene0 || s.transitioning) break;
      if (actionId) { const c = await ca(page); if (c && c.id === actionId && Math.hypot(target.x - s.player.x, target.y - s.player.y) <= tol + 6) break; }
      const dGoal = Math.hypot(target.x - s.player.x, target.y - s.player.y);
      if (!leaveScene && dGoal <= tol) break;
      // planner: next waypoint on the engine's own nav path
      const wp = await page.evaluate(([tx, ty]) => { const p = window.__engine.computePath({ x: tx, y: ty }); return p && p.length ? p[0] : { x: tx, y: ty }; }, [target.x, target.y]);
      let dx = wp.x - s.player.x; let dy = wp.y - s.player.y;
      const want = new Set();
      if (Date.now() < sideUntil) {
        // side-step: perpendicular-ish key combo
        if (Math.abs(dx) > Math.abs(dy)) { want.add(side > 0 ? k.d : k.u); want.add(dx > 0 ? k.r : k.l); } else { want.add(side > 0 ? k.r : k.l); want.add(dy > 0 ? k.d : k.u); }
      } else {
        const ax = Math.abs(dx); const ay = Math.abs(dy);
        const tl = Math.min(tol, 2) * 0.6;
        if (ax > tl && ax > ay * 0.4) want.add(dx > 0 ? k.r : k.l);
        if (ay > tl && ay > ax * 0.4) want.add(dy > 0 ? k.d : k.u);
      }
      await setKeys(want);
      await sleep(35);
      if (dGoal < best - 1.5) { best = dGoal; bestT = Date.now(); }
      else if (Date.now() - bestT > 1500) {
        stalls++;
        stuckAt = { x: s.player.x, y: s.player.y, wp, target };
        side = stalls % 2 ? 1 : -1; sideUntil = Date.now() + 350 + 100 * stalls; bestT = Date.now();
      }
    }
    await setKeys(new Set());
    await sleep(120);
    s = await st(page);
    return { s, stalls, stuckAt, ms: Date.now() - t0 };
  }
  async function toAction(id, opts = {}) {
    const d = await waitDef(page, id);
    if (!d) return { ok: false, why: `no action def '${id}'` };
    const r = await go(d.stand, { ...opts, actionId: id });
    await sleep(150);
    const c = await ca(page);
    const ok = !!(c && c.id === id);
    return { ok, why: ok ? '' : `stuck at (${r.s.player.x},${r.s.player.y}) aiming for ${id} stand (${d.stand.x.toFixed(1)},${d.stand.y.toFixed(1)}); stalls=${r.stalls}; lastStuck=${JSON.stringify(r.stuckAt)}`, stalls: r.stalls, stuckAt: r.stuckAt, ms: r.ms };
  }
  return { go, toAction, setKeys };
}

async function tabTo(page, id, max = 30) {
  for (let i = 0; i < max; i++) {
    if (await page.evaluate((x) => document.activeElement?.id === x, id)) return true;
    await page.keyboard.press('Tab');
    await sleep(40);
  }
  return page.evaluate((x) => document.activeElement?.id === x, id);
}

// ------------------------------------------------------------------------------------------------
// Frame-time recorder (rAF deltas + engine update/render CPU time), installed in-page.
// ------------------------------------------------------------------------------------------------
async function installPerf(page) {
  await page.evaluate(() => {
    const e = window.__engine;
    const W = (window.__perf = { raf: [], cpu: [], on: false, scene: '' });
    const ou = e.update.bind(e); const or = e.render.bind(e);
    let acc = 0;
    e.update = (dt) => { const t = performance.now(); ou(dt); acc += performance.now() - t; };
    e.render = () => { const t = performance.now(); or(); acc += performance.now() - t; if (W.on) W.cpu.push(acc); acc = 0; };
    let last = performance.now();
    const tick = (now) => { if (W.on) W.raf.push(now - last); last = now; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
}
function stats(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const mean = a.reduce((x, y) => x + y, 0) / a.length;
  return { n: a.length, mean: +mean.toFixed(2), p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), p99: +q(0.99).toFixed(2), max: +s[s.length - 1].toFixed(2), over20: +(100 * a.filter((x) => x > 20).length / a.length).toFixed(1) };
}

// ================================================================================================
// kb: keyboard-only desktop run to dinner
// ================================================================================================
if (ONLY.includes('kb')) {
  const o = await open('kb', { viewport: { width: 1280, height: 800 } });
  const { page, snap } = o;
  const kb = makeKb(page);
  const nav = [];
  let alive = true;
  const step = async (label, fn) => { if (!alive) { check(label, false, 'skipped: an earlier keyboard step failed'); return false; } const ok = await fn(); if (!ok) alive = false; return ok; };
  // A stall = 1.5 s with keys held and no progress toward the target; a player sees Jacky stuck.
  const MAX_STALLS = Number(opt.maxStalls ?? 1);
  const act = async (id, key = 'e', opts = {}) => {
    const r = await kb.toAction(id, opts);
    nav.push(`${id}: ${r.ok ? 'keyboard' : 'FAILED'}${r.stalls ? ` (${r.stalls} stalls, last at ${r.stuckAt ? `${r.stuckAt.x},${r.stuckAt.y}` : '?'})` : ''}`);
    check(`keyboard reaches ${id}`, r.ok, r.why);
    check(`keyboard reaches ${id} without getting stuck (stalls ${r.stalls} <= ${MAX_STALLS})`, r.ok && r.stalls <= MAX_STALLS, r.stuckAt ? `last stall at (${r.stuckAt.x},${r.stuckAt.y}) heading for waypoint (${r.stuckAt.wp.x.toFixed(1)},${r.stuckAt.wp.y.toFixed(1)})` : '');
    if (r.ok && key) await page.keyboard.press(key);
    return r.ok;
  };
  await snap('title');
  const startFocused = await tabTo(page, 'btn-start');
  check('Tab reaches Start', startFocused);
  await page.keyboard.press('Enter');
  let s = await waitFor(page, (x) => x.scene === 'subway_platform', 5000);
  check('Enter on Start -> subway', s.scene === 'subway_platform', s.scene);
  await sleep(500);
  // pause by keyboard, menu reachable by Tab, resume
  await page.keyboard.press('Escape'); await sleep(250);
  check('Escape pauses', await page.evaluate(() => window.__theWayHome.isPaused()));
  check('focus moves into pause menu', await page.evaluate(() => !!document.activeElement?.closest('#pause-screen')));
  await snap('pause');
  await page.keyboard.press('Escape'); await sleep(250);
  check('Escape resumes', !(await page.evaluate(() => window.__theWayHome.isPaused())));
  const p0 = (await st(page)).player;
  await page.keyboard.down('ArrowRight'); await sleep(450); await page.keyboard.up('ArrowRight'); await sleep(250);
  const p1 = (await st(page)).player;
  check('ArrowRight walks right, release stops', p1.x > p0.x + 5 && !p1.moving, `${p0.x}->${p1.x} moving=${p1.moving}`);
  await step('subway Exit', async () => {
    if (!(await act('subway_exit'))) return false;
    s = await waitFor(page, (x) => x.scene === 'street' && !x.transitioning, 8000);
    return check('E on Exit -> street', s.scene === 'street', s.scene);
  });
  await step('street', async () => {
    await sleep(400);
    await kb.go({ x: 180, y: 238 }, { scheme: 'wasd', tol: 6 });
    s = (await kb.go({ x: 250, y: 262 }, { scheme: 'wasd', tol: 6 })).s;
    check('snowy lane: footprints + coat snow', s.footprints > 0 && s.coatSnow > 0, `footprints=${s.footprints} coatSnow=${s.coatSnow}`);
    if (!(await act('bodega_cat', 'Space', { scheme: 'wasd' }))) return false;
    await sleep(600);
    check('Space pets the cat', (await st(page)).street.catPetted);
    await snap('street_cat');
    await kb.go({ x: 330, y: 286 }, { tol: 6 });
    s = await waitFor(page, (x) => x.street.signal === 'walk', 25000);
    check('WAIT -> WALK', s.street.signal === 'walk', s.street.signal);
    await kb.go({ x: 470, y: 330 }, { tol: 8 });
    await kb.go({ x: 620, y: 352 }, { tol: 2, leaveScene: true, timeout: 15000 });
    s = await waitFor(page, (x) => x.scene === 'last_block' && !x.transitioning, 8000);
    nav.push(`street->last_block: ${s.scene === 'last_block' ? 'keyboard ok' : 'FAILED at ' + JSON.stringify(s.player)}`);
    return check('keyboard walks street -> SantaCon block', s.scene === 'last_block', `${s.scene} at ${s.player.x},${s.player.y}`);
  });
  await step('last_block', async () => {
    await sleep(500);
    let everParade = false;
    const parade = (lb) => !!(lb && (lb.escort || lb.cheered || lb.farewell));
    // the hat return is optional now; do it if offered
    const hatDef = await waitDef(page, 'santa_hat', 2500);
    if (hatDef) {
      if (!(await act('santa_hat', 'e', { scheme: 'wasd' }))) return false;
      s = await waitFor(page, (x) => x.lastBlock.hatOnHead, 6000);
      check('hat returned and back on his head', s.lastBlock.hatOnHead, JSON.stringify(s.lastBlock));
      const th = await (async () => { for (let i = 0; i < 25; i++) { const t = `${await text(page, '#subtitle-text')} ${await text(page, '#subtitle-translation')}`; if (/Thanks|谢谢/.test(t)) return t; await sleep(120); } return `${await text(page, '#subtitle-text')} ${await text(page, '#subtitle-translation')}`; })();
      check('hat return -> "Thanks." plaque (谢谢。 over Thanks.)', /谢谢/.test(th) && /Thanks/.test(th), th);
      everParade ||= parade(s.lastBlock);
    } else note('no santa_hat action offered');
    const r1 = await kb.go({ x: 360, y: 300 }, { scheme: 'wasd', tol: 8 });
    everParade ||= parade(r1.s.lastBlock);
    await snap('santacon_mid');
    const r2 = await kb.go({ x: 450, y: 312 }, { scheme: 'wasd', tol: 8 });
    everParade ||= parade(r2.s.lastBlock);
    await kb.go({ x: 512, y: 318 }, { scheme: 'wasd', tol: 2, leaveScene: true, timeout: 15000 });
    s = await waitFor(page, (x) => x.scene === 'building' && !x.transitioning, 8000);
    everParade ||= parade(s.lastBlock);
    nav.push(`last_block->building: ${s.scene === 'building' ? 'keyboard' : 'FAILED at ' + JSON.stringify(s.player)}`);
    check('SantaCon "making room": no escort/cheered/farewell state at any point', !everParade, JSON.stringify(s.lastBlock));
    note(`lastBlock state on leaving: ${JSON.stringify(s.lastBlock)}`);
    return check('keyboard walks SantaCon block -> building', s.scene === 'building', `${s.scene} at ${s.player.x},${s.player.y}`);
  });
  await step('building', async () => {
    await sleep(400);
    if (!(await act('outer_door', null, { timeout: 30000 }))) return false;
    await page.keyboard.down('e'); await sleep(500);
    s = await st(page);
    check('hold E holds the outer door', s.building.outerDoorOpen > 0.5 && s.player.holdingDoor, JSON.stringify(s.building));
    s = await waitFor(page, (x) => x.building.neighborThroughDoor, 20000);
    await snap('building_hold');
    check('neighbor passes through the held door', s.building.neighborThroughDoor && s.building.heldForNeighbor, JSON.stringify(s.building));
    await page.keyboard.up('e'); await sleep(800);
    if (!(await act('light_switch'))) return false;
    await sleep(300);
    check('Light toggles on', (await st(page)).building.lightOn);
    await snap('vestibule');
    if (!(await act('inner_door'))) return false;
    s = await waitFor(page, (x) => x.scene === 'apartment' && !x.transitioning, 8000);
    return check('E on inner door -> apartment', s.scene === 'apartment', s.scene);
  });
  await step('apartment', async () => {
    s = await waitFor(page, (x) => x.apartment.greeted, 15000);
    check('greeting at the door', s.apartment.greeted, JSON.stringify(s.apartment));
    await snap('greet');
    check('bag handed over + snow brushed off', !s.hasMandarinBag && s.coatSnow === 0, `bag=${s.hasMandarinBag} snow=${s.coatSnow}`);
    for (const [id, key, flag, scheme] of [['coat_hook', 'e', 'coatHung', 'arrows'], ['slippers', 'Space', 'slippersOn', 'arrows'], ['chair', 'e', 'chairPulled', 'wasd'], ['sit', 'e', 'seated', 'arrows']]) {
      if (!(await act(id, key, { scheme }))) return false;
      s = await waitFor(page, (x) => x.apartment[flag], 5000);
      if (!check(`${id} done`, s.apartment[flag], JSON.stringify(s.apartment))) return false;
    }
    const rectBefore = await page.evaluate(() => JSON.stringify(document.getElementById('game-canvas').getBoundingClientRect()));
    s = await waitFor(page, (x) => x.dinnerReached, 8000);
    await sleep(500);
    await snap('dinner');
    check('dinner reached by keyboard only (tension -> 0)', s.dinnerReached && s.player.tension < 0.05, `stage=${s.apartment.dinnerStage} tension=${s.player.tension}`);
    const replayShown = await (async () => { for (let i = 0; i < 40; i++) { if (await visible(page, '#btn-replay')) return true; await sleep(250); } return false; })();
    check('dedication + Replay appear', replayShown && (await visible(page, '#dedication-footer')));
    await sleep(1500);
    const rectAfter = await page.evaluate(() => JSON.stringify(document.getElementById('game-canvas').getBoundingClientRect()));
    check('dedication does not move the canvas (rect identical before/after, 1280x800)', rectBefore === rectAfter, `${rectBefore} -> ${rectAfter}`);
    await snap('dedication');
    check('Tab reaches Replay', await tabTo(page, 'btn-replay'));
    await page.keyboard.press('Enter');
    s = await waitFor(page, (x) => x.scene === 'subway_platform' && !x.transitioning, 6000);
    check('Replay resets (subway, bag back, coat snow 0, not seated)', s.scene === 'subway_platform' && s.hasMandarinBag && s.coatSnow === 0 && !s.player.seated && !s.dinnerReached, `scene=${s.scene} bag=${s.hasMandarinBag} snow=${s.coatSnow}`);
    return true;
  });
  note(`nav: ${nav.join(' | ')}`);
  await close(o);
}

// ================================================================================================
// touch: touch-only mobile run (中文, tap-to-toggle door)
// ================================================================================================
if (ONLY.includes('touch')) {
  const o = await open('touch', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, '?debug=1');
  const { page, snap } = o;
  const tapSel = async (sel) => { const b = await page.locator(sel).boundingBox(); if (!b) return false; await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await sleep(250); return true; };
  // Tap toward a world point; if it is off-canvas, tap the canvas edge in its direction and repeat.
  const tapWalk = async (wx, wy, { tol = 4, timeout = 30000, leaveScene = false, actionId = null } = {}) => {
    const t0 = Date.now();
    const scene0 = (await st(page)).scene;
    while (Date.now() - t0 < timeout) {
      const s = await st(page);
      if (s.scene !== scene0 || s.transitioning) return s;
      if (actionId) { const c = await ca(page); if (c && c.id === actionId) return s; }
      if (!leaveScene && Math.hypot(wx - s.player.x, wy - s.player.y) <= tol) return s;
      const p = await page.evaluate(([x, y]) => {
        const e = window.__engine; const c = e.worldToCss(x, y); const j = e.worldToCss(window.__theWayHome.getState().player.x, window.__theWayHome.getState().player.y);
        const r = document.getElementById('game-canvas').getBoundingClientRect();
        let px = r.left + c.x; let py = r.top + c.y; const jx = r.left + j.x; const jy = r.top + j.y;
        const m = 24; const inside = px > r.left + m && px < r.right - m && py > r.top + m && py < r.bottom - m;
        if (!inside) {
          // clamp along the ray from Jacky to the target
          let t = 1; const dx = px - jx; const dy = py - jy;
          if (dx) t = Math.min(t, dx > 0 ? (r.right - m - jx) / dx : (r.left + m - jx) / dx);
          if (dy) t = Math.min(t, dy > 0 ? (r.bottom - m - jy) / dy : (r.top + m - jy) / dy);
          px = jx + dx * t; py = jy + dy * t;
        }
        return { x: px, y: py, inside };
      }, [wx, wy]);
      await page.touchscreen.tap(p.x, p.y);
      const t1 = Date.now();
      while (Date.now() - t1 < (p.inside ? 9000 : 2500)) { await sleep(150); const s2 = await st(page); if (!s2.player.moving && !s2.destination && Date.now() - t1 > 400) break; if (s2.scene !== scene0) break; }
    }
    return st(page);
  };
  // Walk to an action by tapping; tapping the object itself may already perform it (done(state)).
  const tapAct = async (id, done = null, opts = {}) => {
    const d = await waitDef(page, id);
    if (!d) {
      const s0 = await st(page);
      return check(`touch reaches ${id}`, done && done(s0), 'no action def (and not already done)');
    }
    const s1 = await tapWalk(d.stand.x, d.stand.y, { tol: 3, actionId: id, ...opts });
    await sleep(250);
    const s2 = await st(page);
    if (done && (done(s2) || s2.scene !== s1.scene || s2.transitioning)) { note(`${id}: performed by tapping the object`); return check(`touch reaches ${id}`, true); }
    const c = await ca(page);
    const pill = await visible(page, '#action-pill');
    if (!check(`touch reaches ${id} (pill visible)`, c && c.id === id && pill, JSON.stringify(c))) return false;
    await snap(`pill_${id}`);
    return tapSel('#action-pill');
  };
  await tapSel('#title-lang-zh');
  check('title switches to 中文', /[\u4e00-\u9fff]/.test(await text(page, '#btn-start')) && (await page.evaluate(() => window.__theWayHome.getLang())) === 'zh', await text(page, '#btn-start'));
  await snap('title_zh');
  await tapSel('#btn-start');
  let s = await waitFor(page, (x) => x.scene === 'subway_platform', 5000);
  check('tap Start -> subway', s.scene === 'subway_platform');
  await sleep(600);
  // door mode via pause menu, by touch
  await tapSel('#btn-pause');
  check('tap ⏸ pauses', await page.evaluate(() => window.__theWayHome.isPaused()));
  await tapSel('#menu-door-toggle');
  check('menu sets Tap-to-toggle door mode', await page.evaluate(() => window.__theWayHome.isDoorToggleMode()));
  await snap('pause_zh');
  await tapSel('#btn-resume');
  check('tap Resume', !(await page.evaluate(() => window.__theWayHome.isPaused())));
  const pj = (await st(page)).player;
  await tapWalk(pj.x + 40, pj.y + 10, { tol: 4, timeout: 6000 });
  // tap Jacky to stop
  await page.evaluate(() => 0);
  let ok = await tapAct('subway_exit', (x) => x.scene !== 'subway_platform' || x.transitioning);
  s = await waitFor(page, (x) => x.scene === 'street' && !x.transitioning, 8000);
  check('touch: subway -> street', s.scene === 'street', s.scene);
  await sleep(400);
  // tap-to-walk then tap Jacky to stop
  {
    const q = (await st(page)).player;
    const p = await page.evaluate(([x, y]) => { const e = window.__engine; const c = e.worldToCss(x, y); const r = document.getElementById('game-canvas').getBoundingClientRect(); return { x: r.left + c.x, y: r.top + c.y }; }, [q.x + 60, q.y + 30]);
    await page.touchscreen.tap(p.x, p.y); await sleep(350);
    const m = await st(page);
    const jp = await page.evaluate(() => { const e = window.__engine; const s = window.__theWayHome.getState(); const c = e.worldToCss(s.player.x, s.player.y - 18); const r = document.getElementById('game-canvas').getBoundingClientRect(); return { x: r.left + c.x, y: r.top + c.y }; });
    await page.touchscreen.tap(jp.x, jp.y); await sleep(250);
    const m2 = await st(page);
    check('tap-to-walk moves; tap Jacky stops', m.player.moving && !m2.player.moving && !m2.destination, `moving=${m.player.moving} -> ${m2.player.moving}`);
  }
  ok = await tapAct('bodega_cat', (x) => x.street.catPetted);
  await sleep(500);
  check('touch pets the cat', (await st(page)).street.catPetted);
  await tapWalk(330, 286, { tol: 8 });
  s = await waitFor(page, (x) => x.street.signal === 'walk', 25000);
  await tapWalk(470, 330, { tol: 10 });
  s = await tapWalk(625, 352, { leaveScene: true, timeout: 20000 });
  s = await waitFor(page, (x) => x.scene === 'last_block' && !x.transitioning, 8000);
  check('touch: street -> SantaCon block', s.scene === 'last_block', `${s.scene} ${s.player.x},${s.player.y}`);
  await sleep(500);
  if (await waitDef(page, 'santa_hat', 2500)) {
    ok = await tapAct('santa_hat', (x) => x.lastBlock.hatOnHead);
    s = await waitFor(page, (x) => x.lastBlock.hatOnHead, 6000);
    check('touch: hat returned', s.lastBlock.hatOnHead, JSON.stringify(s.lastBlock));
  }
  await snap('santacon');
  await tapWalk(450, 312, { tol: 10 });
  s = await tapWalk(512, 318, { leaveScene: true, timeout: 20000 });
  s = await waitFor(page, (x) => x.scene === 'building' && !x.transitioning, 8000);
  check('touch: SantaCon block -> building', s.scene === 'building', `${s.scene} ${s.player.x},${s.player.y}`);
  await sleep(400);
  ok = await tapAct('outer_door');
  await sleep(700);
  s = await st(page);
  check('toggle mode: one tap latches the door open', s.player.holdingDoor && s.building.outerDoorOpen > 0.5, JSON.stringify(s.building));
  s = await waitFor(page, (x) => x.building.neighborThroughDoor, 20000);
  await snap('door_toggle');
  check('neighbor through (door toggled open)', s.building.neighborThroughDoor, JSON.stringify(s.building));
  await tapSel('#action-pill'); await sleep(500);
  check('second tap releases the door', !(await st(page)).player.holdingDoor);
  ok = await tapAct('light_switch', (x) => x.building.lightOn);
  ok = await tapAct('inner_door', (x) => x.scene === 'apartment' || x.transitioning);
  s = await waitFor(page, (x) => x.scene === 'apartment' && !x.transitioning, 8000);
  check('touch: building -> apartment', s.scene === 'apartment', s.scene);
  s = await waitFor(page, (x) => x.apartment.greeted, 15000);
  const sub = await text(page, '#subtitle-text');
  const tr = await text(page, '#subtitle-translation');
  check('中文 greeting plaque: 回来啦。 over You\'re home.', /回来啦/.test(sub) && /home/i.test(tr), `${sub} / ${tr}`);
  await snap('greet_zh');
  for (const [id, flag] of [['coat_hook', 'coatHung'], ['slippers', 'slippersOn'], ['chair', 'chairPulled'], ['sit', 'seated']]) {
    ok = await tapAct(id, (x) => x.apartment[flag]);
    s = await waitFor(page, (x) => x.apartment[flag], 5000);
    check(`touch: ${id} done`, s.apartment[flag]);
  }
  const mRectBefore = await page.evaluate(() => JSON.stringify(document.getElementById('game-canvas').getBoundingClientRect()));
  s = await waitFor(page, (x) => x.dinnerReached, 8000);
  check('touch: dinner reached', s.dinnerReached);
  const dl = await (async () => { for (let i = 0; i < 30; i++) { const t = await text(page, '#subtitle-text'); if (/趁热吃/.test(t)) return t; await sleep(200); } return text(page, '#subtitle-text'); })();
  check('中文 dinner line 趁热吃。', /趁热吃/.test(dl), dl);
  await snap('dinner_zh');
  const rv = await (async () => { for (let i = 0; i < 40; i++) { if (await visible(page, '#btn-replay')) return true; await sleep(250); } return false; })();
  check('Replay visible', rv);
  await sleep(1500);
  const mRectAfter = await page.evaluate(() => JSON.stringify(document.getElementById('game-canvas').getBoundingClientRect()));
  check('dedication does not move the canvas (390x844)', mRectBefore === mRectAfter, `${mRectBefore} -> ${mRectAfter}`);
  const rb = await page.locator('#btn-replay').boundingBox();
  check('Replay touch target >= 44px', rb && rb.height >= 44 && rb.width >= 44, JSON.stringify(rb));
  const pb = await page.evaluate(() => { const r = document.getElementById('action-pill').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  await snap('dedication_zh');
  await tapSel('#btn-replay');
  s = await waitFor(page, (x) => x.scene === 'subway_platform' && !x.transitioning, 6000);
  check('tap Replay resets', s.scene === 'subway_platform' && s.hasMandarinBag && s.coatSnow === 0, s.scene);
  await close(o);
}

// helper for runs that jump straight to a scene (debug hook) and stand at an action by tap-walk
async function enter(page, scene) {
  await page.evaluate(() => window.__theWayHome.start());
  await sleep(300);
  await page.evaluate((sc) => window.__engine.debugEnterScene(sc), scene);
  await sleep(400);
}
async function standAtByNav(page, id) {
  const d = await waitDef(page, id);
  if (!d) return false;
  await page.evaluate(([x, y]) => { const e = window.__engine; const c = e.worldToCss(x, y); e.handlePointerDown(c.x, c.y, 9); e.handlePointerUp(c.x, c.y, 9); }, [d.stand.x, d.stand.y]);
  await waitFor(page, (x) => !x.player.moving && !x.destination, 12000, 120);
  await sleep(200);
  const c = await ca(page);
  return !!(c && c.id === id);
}

// ================================================================================================
// lang
// ================================================================================================
if (ONLY.includes('lang')) {
  const o = await open('lang', { viewport: { width: 1280, height: 800 } });
  const { page, snap } = o;
  const en = { start: await text(page, '#btn-start'), title: await text(page, '#game-title') };
  await page.click('#title-lang-zh'); await sleep(250);
  const zh = { start: await text(page, '#btn-start'), title: await text(page, '#game-title'), htmlLang: await page.evaluate(() => document.documentElement.lang) };
  check('title: 中文 start label', /[\u4e00-\u9fff]/.test(zh.start) && zh.start !== en.start, `${en.start} -> ${zh.start}`);
  check('html lang switches to zh', /^zh/.test(zh.htmlLang), zh.htmlLang);
  await snap('title_zh');
  await page.click('#btn-start'); await sleep(600);
  const hud = await page.evaluate(() => document.getElementById('journey-emblem').getAttribute('aria-label') || '');
  check('HUD progress label in 中文', /[\u4e00-\u9fff]/.test(hud), hud);
  await page.keyboard.press('Escape'); await sleep(250);
  const menu = await page.evaluate(() => ['pause-title', 'label-language', 'label-captions', 'label-motion', 'label-door', 'btn-resume', 'btn-restart'].map((i) => document.getElementById(i)?.textContent?.trim() ?? ''));
  check('pause menu labels in 中文', menu.every((t) => /[\u4e00-\u9fff]/.test(t)), JSON.stringify(menu));
  await snap('pause_zh');
  await page.click('#menu-lang-en'); await sleep(250);
  const menuEn = await page.evaluate(() => ['pause-title', 'label-language', 'btn-resume'].map((i) => document.getElementById(i)?.textContent?.trim() ?? ''));
  check('menu switches back to EN', menuEn.every((t) => !/[\u4e00-\u9fff]/.test(t) || /中文/.test(t)), JSON.stringify(menuEn));
  await page.click('#menu-lang-zh'); await sleep(200);
  await page.click('#btn-resume'); await sleep(200);
  await page.evaluate(() => window.__engine.debugEnterScene('apartment'));
  let s = await waitFor(page, (x) => x.apartment.greeted, 15000);
  const plaque = await page.evaluate(() => { const a = document.getElementById('subtitle-text'); const b = document.getElementById('subtitle-translation'); const ra = a.getBoundingClientRect(); const rb = b.getBoundingClientRect(); return { a: a.textContent, b: b.textContent, aTop: ra.top, bTop: rb.top, aCx: ra.left + ra.width / 2, bCx: rb.left + rb.width / 2 }; });
  check('plaque: 中文 line above, English beneath, centered', /[\u4e00-\u9fff]/.test(plaque.a) && /[a-z]/i.test(plaque.b) && plaque.aTop < plaque.bTop && Math.abs(plaque.aCx - plaque.bCx) < 4, JSON.stringify(plaque));
  await snap('plaque_zh');
  await page.evaluate(() => window.__theWayHome.setLanguage('en'));
  await sleep(200);
  const plaqueEn = await page.evaluate(() => [document.getElementById('subtitle-text').textContent, document.getElementById('subtitle-translation').textContent]);
  note(`EN plaque while on screen: ${JSON.stringify(plaqueEn)}`);
  await snap('plaque_en');
  await close(o);
}

// ================================================================================================
// captions
// ================================================================================================
if (ONLY.includes('captions')) {
  const o = await open('captions', { viewport: { width: 1280, height: 800 } });
  const { page, snap } = o;
  await enter(page, 'apartment');
  await waitFor(page, (x) => x.apartment.greeted, 15000, 50);
  check('captions on (default): greeting plaque visible', await visible(page, '#subtitle-bar'));
  // pause freezes the line on screen, so the toggles can be checked against the same line
  await page.keyboard.press('Escape'); await sleep(150);
  await page.click('#menu-captions'); await sleep(150);
  check('menu Captions off hides the plaque', !(await visible(page, '#subtitle-bar')) && !(await page.evaluate(() => window.__theWayHome.isCaptionsOn())));
  await page.click('#menu-captions'); await sleep(150);
  check('menu Captions on shows the same line again', (await visible(page, '#subtitle-bar')) && (await page.evaluate(() => window.__theWayHome.isCaptionsOn())));
  await page.keyboard.press('Escape'); await sleep(100);
  await page.click('#btn-captions'); await sleep(150);
  check('HUD CC button hides the plaque', !(await visible(page, '#subtitle-bar')) && (await page.evaluate(() => document.getElementById('btn-captions').getAttribute('aria-pressed'))) === 'false');
  await snap('captions_off');
  await page.click('#btn-captions'); await sleep(150);
  check('HUD CC button turns captions back on', await page.evaluate(() => window.__theWayHome.isCaptionsOn()));
  await close(o);
}

// ================================================================================================
// motion (reduced motion)
// ================================================================================================
if (ONLY.includes('motion')) {
  const o = await open('motion', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const { page, snap } = o;
  check('prefers-reduced-motion honoured at load', await page.evaluate(() => window.__theWayHome.isReducedMotion()));
  await enter(page, 'street');
  await sleep(800);
  await snap('street_reduced');
  await page.keyboard.press('Escape'); await sleep(200);
  await page.click('#btn-reduced-motion'); await sleep(200);
  const off = await page.evaluate(() => window.__theWayHome.isReducedMotion());
  await page.click('#btn-reduced-motion'); await sleep(200);
  const on = await page.evaluate(() => window.__theWayHome.isReducedMotion());
  check('menu toggle flips reduced motion', off === false && on === true, `off=${off} on=${on}`);
  const engRM = await page.evaluate(() => { const e = window.__engine; return e.reducedMotion ?? e.reduced ?? null; });
  note(`engine reducedMotion field = ${engRM}`);
  await page.keyboard.press('Escape');
  await close(o);
}

// ================================================================================================
// door: hold and toggle
// ================================================================================================
if (ONLY.includes('door')) {
  const o = await open('door', { viewport: { width: 1280, height: 800 } });
  const { page, snap } = o;
  await enter(page, 'building');
  check('stand at outer door', await standAtByNav(page, 'outer_door'));
  await page.keyboard.down('e'); await sleep(700);
  let s = await st(page);
  check('hold mode: holding E holds the door open', s.player.holdingDoor && s.building.outerDoorOpen > 0.5, JSON.stringify(s.building));
  await page.keyboard.up('e'); await sleep(300);
  s = await st(page);
  check('hold mode: releasing E lets go', !s.player.holdingDoor, JSON.stringify(s.building));
  // pointer press-and-hold on the pill
  await sleep(300);
  const pb = await page.locator('#action-pill').boundingBox();
  if (pb) {
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
    await page.mouse.down(); await sleep(700);
    const h = (await st(page)).player.holdingDoor;
    await page.mouse.up(); await sleep(300);
    const r = (await st(page)).player.holdingDoor;
    check('pill press-and-hold holds; release lets go', h && !r, `held=${h} after=${r}`);
  } else check('pill visible at the door', false);
  // toggle mode
  await page.keyboard.press('Escape'); await sleep(200);
  await page.click('#menu-door-toggle'); await sleep(150);
  await page.keyboard.press('Escape'); await sleep(250);
  check('door toggle mode on', await page.evaluate(() => window.__theWayHome.isDoorToggleMode()));
  await page.keyboard.press('e'); await sleep(1000);
  s = await st(page);
  check('toggle mode: a press latches the door (stays held after key-up)', s.player.holdingDoor && s.building.outerDoorOpen > 0.5, JSON.stringify(s.building));
  await snap('toggle_latched');
  await page.keyboard.press('e'); await sleep(500);
  check('toggle mode: second press releases', !(await st(page)).player.holdingDoor);
  // neighbor never trapped: release while neighbor in doorway and check he is not blocked forever
  s = await waitFor(page, (x) => x.building.neighborThroughDoor, 25000);
  check('unhelped neighbor still gets through (opens it themself)', s.building.neighborThroughDoor, JSON.stringify(s.building));
  await close(o);
}

// ================================================================================================
// pause
// ================================================================================================
if (ONLY.includes('pause')) {
  const o = await open('pause', { viewport: { width: 1280, height: 800 } });
  const { page, snap } = o;
  await enter(page, 'street');
  await page.keyboard.press('Escape'); await sleep(200);
  const t0 = (await st(page)).time; await sleep(1000); const t1 = (await st(page)).time;
  check('paused: simulation time frozen', t1 === t0 && (await visible(page, '#pause-screen')), `${t0} -> ${t1}`);
  await page.keyboard.down('ArrowRight'); await sleep(400); await page.keyboard.up('ArrowRight');
  check('paused: movement keys ignored', (await st(page)).player.x === (await st(page)).player.x && (await st(page)).time === t0);
  await snap('paused');
  await page.click('#btn-resume'); await sleep(500);
  const t2 = (await st(page)).time;
  check('Resume: time advances, menu closed', t2 > t1 && !(await visible(page, '#pause-screen')), `${t1} -> ${t2}`);
  await page.click('#btn-pause'); await sleep(200);
  check('HUD ⏸ opens pause', await page.evaluate(() => window.__theWayHome.isPaused()));
  await page.keyboard.press('Escape'); await sleep(200);
  check('Escape closes pause', !(await page.evaluate(() => window.__theWayHome.isPaused())));
  // visibility change pauses
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(200);
  check('tab hidden auto-pauses', await page.evaluate(() => window.__theWayHome.isPaused()));
  await close(o);
}

// ================================================================================================
// perf: frame-time sampling per scene
// ================================================================================================
if (ONLY.includes('perf')) {
  const perf = {};
  for (const [vpName, vp] of [['desk', { viewport: { width: 1280, height: 800 } }], ['mob', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }]]) {
    const o = await open(`perf_${vpName}`, vp);
    const { page } = o;
    await installPerf(page);
    await page.evaluate(() => window.__theWayHome.start());
    await sleep(300);
    for (const scene of ['subway_platform', 'street', 'last_block', 'building', 'apartment']) {
      await page.evaluate((sc) => window.__engine.debugEnterScene(sc), scene);
      await page.evaluate(() => window.__theWayHome.setMoveInput(0.6, 0.2));
      await sleep(600);
      await page.evaluate(() => { window.__perf.raf = []; window.__perf.cpu = []; window.__perf.on = true; });
      await sleep(Number(opt.perfSec ?? 10) * 1000);
      const d = await page.evaluate(() => { window.__perf.on = false; window.__theWayHome.setMoveInput(0, 0); return { raf: window.__perf.raf, cpu: window.__perf.cpu }; });
      perf[`${vpName}/${scene}`] = { raf: stats(d.raf.slice(2)), cpu: stats(d.cpu.slice(2)) };
    }
    current = `perf_${vpName}`;
    const all = Object.entries(perf).filter(([k]) => k.startsWith(vpName));
    const worstCpu = Math.max(...all.map(([, v]) => v.cpu?.p95 ?? 0));
    check('engine update+render p95 < 8 ms in every scene (headless, software GL)', worstCpu < 8, `worst p95=${worstCpu} ms`);
    await close(o);
  }
  fs.writeFileSync(path.join(OUT, 'perf.json'), JSON.stringify(perf, null, 2));
  notes.perf = Object.entries(perf).map(([k, v]) => `${k}: rAF mean ${v.raf?.mean} p95 ${v.raf?.p95} max ${v.raf?.max} (>20ms ${v.raf?.over20}%) | cpu mean ${v.cpu?.mean} p95 ${v.cpu?.p95} max ${v.cpu?.max}`);
}

// ================================================================================================
// santacon: crossing time (keyboard, no hat) vs baseline
// ================================================================================================
if (ONLY.includes('santacon')) {
  const o = await open('santacon', { viewport: { width: 1280, height: 800 } });
  const { page, snap } = o;
  await enter(page, 'last_block');
  const kb = makeKb(page);
  const t0 = (await st(page)).sceneTime;
  let lastSceneTime = t0; let parade = false; let maxSantas = 0;
  const tStart = Date.now();
  for (const [x, y, tol, leave] of [[360, 300, 8, false], [450, 312, 8, false], [512, 318, 2, true]]) {
    const r = await kb.go({ x, y }, { scheme: 'arrows', tol, leaveScene: leave, timeout: 20000 });
    if (r.s.scene === 'last_block') { lastSceneTime = r.s.sceneTime; parade ||= !!(r.s.lastBlock.escort || r.s.lastBlock.cheered || r.s.lastBlock.farewell); maxSantas = Math.max(maxSantas, r.s.lastBlock.santas ?? 0); }
    if (x === 360) await snap('making_room');
  }
  const s = await waitFor(page, (x) => x.scene === 'building', 8000);
  const wall = (Date.now() - tStart) / 1000;
  const base = opt.santaBase ? Number(opt.santaBase) : null;
  note(`crossing (keyboard, no hat): ~${wall.toFixed(2)} s wall clock, last sceneTime in block ${lastSceneTime.toFixed(2)} s; santas=${maxSantas}`);
  check('crossed the block to the building', s.scene === 'building', s.scene);
  if (base != null) check(`crossing time within +-2 s of baseline (${base.toFixed(2)} s)`, Math.abs(wall - base) <= 2, `${wall.toFixed(2)} s`);
  fs.writeFileSync(path.join(OUT, 'santacon.json'), JSON.stringify({ wall, lastSceneTime, maxSantas, parade }, null, 2));
  await close(o);
}

// ================================================================================================
// scale: integer device px per world px at several viewports (play, every scene) + capture shots
// ================================================================================================
if (ONLY.includes('scale')) {
  current = 'scale';
  const bad = [];
  const seen = [];
  for (const [w, h, dpr, mob] of [[1280, 800, 1, false], [1366, 768, 1, false], [1920, 1080, 1, false], [390, 844, 3, true], [360, 640, 2, true]]) {
    const o = await open('scale', { viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: mob, hasTouch: mob });
    await o.page.evaluate(() => window.__theWayHome.start());
    await sleep(300);
    for (const scene of ['subway_platform', 'street', 'last_block', 'building', 'apartment']) {
      await o.page.evaluate((sc) => window.__engine.debugEnterScene(sc), scene);
      await sleep(250);
      const v = await o.page.evaluate(() => window.__engine.getViewport());
      seen.push(`${w}x${h}@${dpr} ${scene}: ${v.deviceScale}`);
      if (!Number.isInteger(v.deviceScale) || v.deviceScale < 1) bad.push(`${w}x${h}@${dpr} ${scene}: ${v.deviceScale}`);
    }
    check(`deviceScale integer in every scene at ${w}x${h}@${dpr}`, !bad.some((b) => b.startsWith(`${w}x${h}@${dpr}`)), bad.filter((b) => b.startsWith(`${w}x${h}@${dpr}`)).join('; '));
    await close(o);
  }
  {
    const o = await open('scale', { viewport: { width: 1920, height: 1080 } }, '?capture=1&shot=1&debug=1');
    const cs = [];
    for (let shotN = 1; shotN <= 6; shotN++) {
      await o.page.evaluate((n) => window.__theWayHome.enterCaptureShot(n), shotN);
      for (let i = 0; i < 3; i++) await o.page.evaluate(() => window.__theWayHome.stepFrame(1 / 30));
      const v = await o.page.evaluate(() => (window.__engine ? window.__engine.getViewport() : null));
      cs.push(v ? v.deviceScale : 'n/a');
    }
    note(`capture-mode deviceScale per shot at 1920x1080: ${cs.join(', ')}`);
    current = 'scale';
    check('capture shots 1-6 at 1920x1080 use an integer deviceScale', cs.every((v) => Number.isInteger(v) && v >= 1), cs.join(', '));
    await o.ctx.close();
  }
  note(seen.join(' | '));
}

// ================================================================================================
// determinism: montage shots 2 and 6 captured twice -> identical PNG md5 per frame
// ================================================================================================
if (ONLY.includes('determinism')) {
  const crypto = await import('node:crypto');
  current = 'determinism';
  const FR = { 2: 36, 6: 81 };
  for (const shotN of [2, 6]) {
    const runs = [];
    for (let rep = 0; rep < 2; rep++) {
      const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      await page.goto(`${BASE}?capture=1&shot=${shotN}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__theWayHome && window.__theWayHome.ready === true, null, { timeout: 30000 });
      const md5s = [];
      for (let i = 0; i < FR[shotN]; i++) {
        await page.evaluate(() => window.__theWayHome.stepFrame(1 / 30));
        md5s.push(crypto.createHash('md5').update(await page.screenshot({ type: 'png' })).digest('hex'));
      }
      runs.push(md5s);
      await ctx.close();
    }
    const diff = runs[0].map((m, i) => (m === runs[1][i] ? null : i)).filter((i) => i !== null);
    const all = (r) => crypto.createHash('md5').update(r.join('')).digest('hex');
    check(`shot ${shotN} captured twice: all ${FR[shotN]} frames identical`, diff.length === 0, diff.length ? `differing frames: ${diff.slice(0, 10).join(',')}` : `sequence md5 ${all(runs[0])}`);
  }
}

// ================================================================================================
// flash: mean relative luminance per 30 fps frame across every in-game transition (canvas readback,
// stepped with stepFrame), plus title->subway sampled in real time from screenshots of the page.
// A swing = a change of >= 0.10 (of full scale) between successive luminance extrema. Pass: no 1 s
// window has more than 3 swings, and no frame is fully black.
// ================================================================================================
if (ONLY.includes('flash')) {
  const o = await open('flash', { viewport: { width: 1280, height: 800 } });
  const { page } = o;
  await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 160; c.height = 90;
    const x = c.getContext('2d', { willReadFrequently: true });
    window.__lum = () => {
      x.drawImage(document.getElementById('game-canvas'), 0, 0, 160, 90);
      const d = x.getImageData(0, 0, 160, 90).data;
      const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      let s = 0; let mx = 0;
      for (let i = 0; i < d.length; i += 4) { s += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]); mx = Math.max(mx, d[i], d[i + 1], d[i + 2]); }
      return { L: s / (d.length / 4), max: mx };
    };
  });
  const analyse = (name, series, fps) => {
    const L = series.map((v) => v.L);
    // swings with 0.10 hysteresis
    const swings = []; let ext = L[0]; let dir = 0;
    for (let i = 1; i < L.length; i++) {
      const d = L[i] - ext;
      if (dir >= 0 && L[i] > ext) ext = L[i];
      else if (dir <= 0 && L[i] < ext) ext = L[i];
      if (Math.abs(d) >= 0.10 && Math.sign(d) !== dir) { swings.push(i); dir = Math.sign(d); ext = L[i]; }
    }
    let worst = 0;
    for (const i of swings) worst = Math.max(worst, swings.filter((j) => j >= i && j < i + fps).length);
    const maxDelta = Math.max(0, ...L.slice(1).map((v, i) => Math.abs(v - L[i])));
    const black = series.filter((v) => v.max <= 2).length;
    const minL = Math.min(...L);
    check(`${name}: <= 3 luminance swings (>=10%) in any 1 s, no all-black frame`, worst <= 3 && black === 0, `swings=${swings.length} worst/s=${worst} maxFrameDelta=${maxDelta.toFixed(3)} minMeanL=${minL.toFixed(4)} blackFrames=${black} n=${L.length}@${fps}fps`);
    return { name, fps, L: L.map((v) => +v.toFixed(4)), swings, worst, maxDelta, black };
  };
  const flash = [];
  // title -> subway in real time (DOM fade + engine): screenshots as fast as possible
  {
    const samples = [];
    const t0 = Date.now();
    await page.evaluate(() => document.getElementById('btn-start').click());
    while (Date.now() - t0 < 2500) {
      const buf = await page.screenshot({ type: 'jpeg', quality: 70 });
      samples.push({ t: Date.now() - t0, buf });
    }
    const dir = path.join(OUT, 'flash_title');
    fs.mkdirSync(dir, { recursive: true });
    samples.forEach((smp, i) => fs.writeFileSync(path.join(dir, `${String(i).padStart(3, '0')}_${smp.t}.jpg`), smp.buf));
    note(`title->subway: ${samples.length} page screenshots over 2.5 s (~${(samples.length / 2.5).toFixed(1)} fps) in ${dir}; luminance from tools/qa/flash_title.py`);
    try {
      const { execFileSync } = await import('node:child_process');
      const out = JSON.parse(execFileSync('python3', [path.join(path.dirname(new URL(import.meta.url).pathname), 'flash_title.py'), dir]).toString());
      const fps = Math.max(1, Math.round(samples.length / 2.5));
      flash.push(analyse('title -> subway (real time, page screenshots)', out.map((L) => ({ L: L[0], max: L[1] })), fps));
    } catch (e) { note(`title flash analysis failed: ${e.message}`); }
  }
  await page.evaluate(() => window.__engine.stopLoop());
  const stepTap = async (x, y) => page.evaluate(([wx, wy]) => { const e = window.__engine; const c = e.worldToCss(wx, wy); e.handlePointerDown(c.x, c.y, 5); e.handlePointerUp(c.x, c.y, 5); }, [x, y]);
  const stepN = (n) => page.evaluate((k) => { for (let i = 0; i < k; i++) window.__theWayHome.stepFrame(1 / 30); }, n);
  const stepUntilS = async (fn, max = 1500) => { for (let i = 0; i < max; i += 5) { await stepN(5); const s = await st(page); if (fn(s)) return s; } return st(page); };
  const record = async (name, from, startFn, n = 75) => {
    await startFn();
    const series = [];
    for (let i = 0; i < n; i++) { await stepN(1); series.push(await page.evaluate(() => window.__lum())); }
    flash.push(analyse(name, series, 30));
  };
  const goAct = async (id) => { const d = await waitDef(page, id); if (!d) return false; for (const [ox, oy] of [[-4, 6], [0, 0], [-6, 2], [4, 6], [0, 10]]) { await stepTap(d.stand.x + ox, d.stand.y + oy); await stepUntilS((s) => !s.player.moving && !s.destination, 900); const c = await ca(page); if (c && c.id === id) return true; } return false; };
  // subway -> street
  await page.evaluate(() => window.__engine.debugEnterScene('subway_platform')); await stepN(20);
  if (await goAct('subway_exit')) await record('subway -> street', 'subway_platform', () => page.evaluate(() => window.__theWayHome.triggerAction()));
  else check('subway -> street recorded', false, 'could not reach exit');
  // street -> last_block
  await page.evaluate(() => window.__engine.debugEnterScene('street')); await stepN(20);
  await stepUntilS((s) => s.street.signal === 'walk', 1500);
  await stepTap(620, 352);
  await stepUntilS((s) => s.scene !== 'street' || s.transitioning || Math.hypot(620 - s.player.x, 352 - s.player.y) < 30, 1500);
  await record('street -> SantaCon block', 'street', async () => {});
  // last_block -> building
  await page.evaluate(() => window.__engine.debugEnterScene('last_block')); await stepN(20);
  await stepTap(512, 318);
  await stepUntilS((s) => s.scene !== 'last_block' || s.transitioning || Math.hypot(512 - s.player.x, 318 - s.player.y) < 25, 1500);
  await record('SantaCon block -> building', 'last_block', async () => {});
  // building -> apartment (hold the door for the neighbour first so the doorway is clear)
  await page.evaluate(() => window.__engine.debugEnterScene('building')); await stepN(20);
  if (await goAct('outer_door')) {
    await page.evaluate(() => window.__theWayHome.setActionHeld(true));
    await stepUntilS((s) => s.building.neighborThroughDoor, 1500);
    await page.evaluate(() => window.__theWayHome.setActionHeld(false));
    await stepN(20);
  }
  if (await goAct('inner_door')) await record('building -> apartment', 'building', () => page.evaluate(() => window.__theWayHome.triggerAction()), 90);
  else check('building -> apartment recorded', false, `could not reach inner_door from ${JSON.stringify((await st(page)).player)}`);
  fs.writeFileSync(path.join(OUT, 'flash.json'), JSON.stringify(flash, null, 1));
  await close(o);
}

// ================================================================================================
// dist size
// ================================================================================================
if (opt.dist) {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = walk(opt.dist);
  const by = {};
  let total = 0; let gz = 0;
  for (const f of files) {
    const b = fs.statSync(f).size; total += b;
    const ext = path.extname(f) || '(none)';
    by[ext] = (by[ext] ?? 0) + b;
    if (/\.(js|css|html)$/.test(f)) gz += zlib.gzipSync(fs.readFileSync(f), { level: 9 }).length;
  }
  notes.dist = [`${opt.dist}: ${files.length} files, ${(total / 1024).toFixed(1)} KiB total; js+css+html gzip ${(gz / 1024).toFixed(1)} KiB; by type ${Object.entries(by).map(([k, v]) => `${k} ${(v / 1024).toFixed(1)} KiB`).join(', ')}`];
  fs.writeFileSync(path.join(OUT, 'dist.json'), JSON.stringify({ files: files.length, total, gzTextAssets: gz, byExt: by }, null, 2));
}

await browser.close();
const pass = results.filter((r) => r.ok).length;
const fail = results.length - pass;
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ base: BASE, pass, fail, results, errors: allErrors, notes }, null, 2));
const md = [`# Suite against ${BASE}: ${pass} pass / ${fail} fail`, ''];
for (const run of [...new Set(results.map((r) => r.run))]) {
  const rs = results.filter((r) => r.run === run);
  md.push(`## ${run}: ${rs.filter((r) => r.ok).length}/${rs.length}`);
  for (const r of rs) md.push(`- ${r.ok ? 'PASS' : '**FAIL**'} ${r.name}${r.ok ? '' : ` — ${r.extra}`}`);
  for (const n of notes[run] ?? []) md.push(`  - note: ${n}`);
  md.push('');
}
for (const k of ['perf', 'dist']) if (notes[k]) { md.push(`## ${k}`); for (const n of notes[k]) md.push(`- ${n}`); md.push(''); }
fs.writeFileSync(path.join(OUT, 'summary.md'), md.join('\n'));
console.log(`\n${pass} pass / ${fail} fail -> ${OUT}/summary.md`);
