// Desktop 1280x800 real-time playthrough: keyboard (Arrows + WASD), E/Space, mouse tap-to-walk,
// tap-Jacky-to-stop, pause/About/lang, and the full 5-scene route incl. SantaCon.
import { chromium } from '/usr/share/nodejs/playwright-core/index.mjs';
import fs from 'node:fs';

const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const errors = [];
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('requestfailed', (r) => errors.push(`requestfailed ${r.url()}`));

let shotN = 0;
const snap = async (name) => { const p = `${OUT}/desk_${String(++shotN).padStart(2, '0')}_${name}.png`; await page.screenshot({ path: p }); return p; };
const st = () => page.evaluate(() => window.__theWayHome.getState());
const ca = () => page.evaluate(() => window.__theWayHome.getContextAction());
const defs = () => page.evaluate(() => window.__engine.buildActionDefs().map((d) => ({ id: d.id, stand: d.stand, radius: d.radius })));

const held = new Set();
async function setKeys(want) {
  for (const k of [...held]) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
  for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
}
async function walkTo(tx, ty, { tol = 4, scheme = 'arrows', timeout = 20000, until } = {}) {
  const K = scheme === 'arrows' ? { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown' } : { l: 'a', r: 'd', u: 'w', d: 's' };
  const t0 = Date.now();
  let s = await st();
  const scene0 = s.scene;
  let last = { x: s.player.x, y: s.player.y, t: Date.now() };
  let nudge = 0;
  while (Date.now() - t0 < timeout) {
    s = await st();
    if (s.scene !== scene0 || s.transitioning) break;
    if (until && (await until(s))) break;
    const dx = tx - s.player.x, dy = ty - s.player.y;
    if (Math.hypot(dx, dy) <= tol) break;
    const want = new Set();
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax > tol * 0.6 && ax > ay * 0.35) want.add(dx > 0 ? K.r : K.l);
    if (ay > tol * 0.6 && ay > ax * 0.35) want.add(dy > 0 ? K.d : K.u);
    if (nudge > 0) { nudge--; want.clear(); want.add(nudge % 2 ? K.u : K.d); want.add(dx > 0 ? K.r : K.l); }
    await setKeys(want);
    await sleep(40);
    if (Math.hypot(s.player.x - last.x, s.player.y - last.y) > 2) last = { x: s.player.x, y: s.player.y, t: Date.now() };
    else if (Date.now() - last.t > 1200) { nudge = 10; last.t = Date.now(); }
  }
  await setKeys(new Set());
  await sleep(80);
  return st();
}
async function waitFor(fn, timeout = 15000, step = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { const s = await st(); if (await fn(s)) return s; await sleep(step); }
  return st();
}
async function canvasClickWorld(wx, wy) {
  const p = await page.evaluate(([x, y]) => {
    const c = window.__engine.worldToCss(x, y);
    const r = document.getElementById('game-canvas').getBoundingClientRect();
    return { x: r.left + c.x, y: r.top + c.y };
  }, [wx, wy]);
  await page.mouse.click(p.x, p.y);
  return p;
}
async function standAt(id, opts = {}) {
  const d = (await defs()).find((a) => a.id === id);
  if (!d) return null;
  if (!opts.tapOnly) await walkTo(d.stand.x, d.stand.y, { tol: 3, ...opts });
  await sleep(150);
  let c = await ca();
  if (!c || c.id !== id) {
    // keyboard steering blocked by walls -> use tap-to-walk (nav pathing), as a player would
    await canvasClickWorld(d.stand.x, d.stand.y);
    await waitFor((x) => !x.player.moving && !x.destination, 12000, 120);
    await sleep(150);
    c = await ca();
    navLog.push(`${id}: tap-to-walk${opts.tapOnly ? '' : ' fallback'} -> ${c ? c.id : 'null'}`);
  } else navLog.push(`${id}: keyboard`);
  return c;
}
const navLog = [];

// ---------------- Title / menus ----------------
await page.goto('http://127.0.0.1:4173/?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 20000 });
await snap('title');
check('title visible', await page.isVisible('#title-screen'));
await page.click('#title-lang-zh');
check('title ZH', (await page.textContent('#game-title')).includes('回家'), await page.textContent('#game-title'));
await page.click('#title-lang-en');
await page.click('#btn-start');
await sleep(600);
let s = await st();
check('start -> subway_platform', s.scene === 'subway_platform', s.scene);
const dots = await page.evaluate(() => document.querySelectorAll('#journey-dots > *').length);
check('HUD has 5 journey dots', dots === 5, `dots=${dots}`);
await snap('subway_start');

// ---------------- Subway ----------------
await page.keyboard.press('Escape');
await sleep(300);
check('Escape pauses', await page.evaluate(() => window.__theWayHome.isPaused()));
await snap('pause');
await page.keyboard.press('Escape');
await sleep(300);
check('Escape resumes', !(await page.evaluate(() => window.__theWayHome.isPaused())));
// Arrow movement check
const p0 = (await st()).player;
await page.keyboard.down('ArrowRight'); await sleep(500); await page.keyboard.up('ArrowRight');
await sleep(150);
const p1 = (await st()).player;
check('ArrowRight moves Jacky right', p1.x > p0.x + 5, `${p0.x.toFixed(1)}->${p1.x.toFixed(1)}`);
await sleep(300);
const p2 = (await st()).player;
check('release-to-stop', !p2.moving, `moving=${p2.moving}`);
let a = await standAt('subway_exit', { scheme: 'arrows' });
check('subway Exit action', a && a.id === 'subway_exit', JSON.stringify(a));
await snap('subway_exit');
await page.keyboard.press('e');
s = await waitFor((x) => x.scene === 'street' && !x.transitioning, 8000);
check('E exit -> street', s.scene === 'street', s.scene);

// ---------------- Street ----------------
await sleep(400);
const q0 = (await st()).player;
await page.keyboard.down('s'); await sleep(450); await page.keyboard.up('s');
const q1 = (await st()).player;
check('WASD (S) moves Jacky down', q1.y > q0.y + 4, `${q0.y.toFixed(1)}->${q1.y.toFixed(1)}`);
// snowy curb lane first (footprints + coat snow)
s = await walkTo(180, 238, { scheme: 'wasd', tol: 6 });
s = await walkTo(250, 262, { scheme: 'wasd', tol: 6 });
check('snowy lane footprints + coat snow', s.footprints > 0 && s.coatSnow > 0, `footprints=${s.footprints} coatSnow=${s.coatSnow}`);
await snap('street_snow');
a = await standAt('bodega_cat', { scheme: 'wasd' });
check('cat Pet action', a && a.id === 'bodega_cat', JSON.stringify(a));
await page.keyboard.press('Space');
await sleep(600);
s = await st();
check('Space pets cat', s.street.catPetted, JSON.stringify(s.street));
await snap('street_cat');
// tap-to-walk toward the crosswalk, then tap Jacky to stop
await canvasClickWorld(330, 286);
await sleep(250);
s = await st();
check('tap-to-walk sets destination + moving', s.player.moving && s.destination, JSON.stringify(s.destination));
await sleep(250);
const pj = (await st()).player;
await canvasClickWorld(pj.x, pj.y - 20);
await sleep(200);
s = await st();
check('tap Jacky stops', !s.player.moving && !s.destination, `moving=${s.player.moving}`);
await canvasClickWorld(338, 284);
s = await waitFor((x) => !x.player.moving, 8000);
await snap('street_curb');
s = await waitFor((x) => x.street.signal === 'walk', 20000);
check('WAIT -> WALK signal', s.street.signal === 'walk', s.street.signal);
s = await walkTo(470, 330, { scheme: 'arrows', tol: 8 });
await snap('street_cross');
s = await walkTo(620, 352, { scheme: 'arrows', tol: 4, timeout: 15000 });
s = await waitFor((x) => x.scene === 'last_block' && !x.transitioning, 8000);
check('street -> last_block (SantaCon)', s.scene === 'last_block', s.scene);
check('coat snow + bag carried into last_block', s.coatSnow > 0 && s.hasMandarinBag, `coatSnow=${s.coatSnow} bag=${s.hasMandarinBag}`);
const emblem = await page.evaluate(() => document.getElementById('journey-emblem').getAttribute('title') || document.getElementById('journey-emblem').innerText);
check('journey progress shows scene 3 of 5', /3/.test(emblem), emblem);

// ---------------- Last block (SantaCon) ----------------
await sleep(500);
await snap('santacon_start');
s = await st();
check('9 Santas present', s.lastBlock && s.lastBlock.santas === 9, JSON.stringify(s.lastBlock));
a = await standAt('santa_hat', { scheme: 'wasd' });
check('Return hat action', a && a.id === 'santa_hat', JSON.stringify(a));
await snap('santacon_hat');
await page.keyboard.press('e');
s = await waitFor((x) => x.lastBlock.hatOnHead && x.lastBlock.escort, 6000);
check('hat returned + on head', s.lastBlock.hatReturned && s.lastBlock.hatOnHead, JSON.stringify(s.lastBlock));
check('Santa cheer + 9-Santa escort', s.lastBlock.cheered && s.lastBlock.escort, JSON.stringify(s.lastBlock));
s = await walkTo(360, 300, { scheme: 'wasd', tol: 8 });
const santaShot = await snap('santacon_escort');
s = await walkTo(450, 312, { scheme: 'wasd', tol: 8 });
await snap('santacon_farewell');
s = await st();
check('Santas wave farewell past the tree', s.lastBlock.farewell, JSON.stringify(s.lastBlock));
s = await walkTo(512, 318, { scheme: 'wasd', tol: 3 });
s = await waitFor((x) => x.scene === 'building' && !x.transitioning, 8000);
check('last_block -> building', s.scene === 'building', s.scene);
check('coat snow + bag carried into building', s.coatSnow > 0 && s.hasMandarinBag, `coatSnow=${s.coatSnow} bag=${s.hasMandarinBag}`);

// ---------------- Building ----------------
await sleep(400);
a = await standAt('outer_door', { scheme: 'arrows', timeout: 25000 });
check('Hold action at outer door', a && a.id === 'outer_door', JSON.stringify(a));
await page.keyboard.down('e');
await sleep(500);
s = await st();
check('holding E opens/holds door', s.building.outerDoorOpen > 0.5 && s.player.holdingDoor, JSON.stringify(s.building));
s = await waitFor((x) => x.building.neighborThroughDoor, 20000);
const holdShot = await snap('building_hold');
check('neighbor passes through held door', s.building.neighborThroughDoor && s.building.heldForNeighbor, JSON.stringify(s.building));
await page.keyboard.up('e');
await sleep(800);
a = await standAt('light_switch', { scheme: 'arrows' });
check('Light action', a && a.id === 'light_switch', JSON.stringify(a));
const lightBefore = (await st()).building.lightOn;
await page.keyboard.press('e');
await sleep(300);
check('Light toggles', (await st()).building.lightOn !== lightBefore);
await snap('building_vestibule');
a = await standAt('inner_door', { scheme: 'arrows' });
if (a && a.id === 'inner_door') await page.keyboard.press('e');
s = await waitFor((x) => x.scene === 'apartment' && !x.transitioning, 8000);
check('building -> apartment', s.scene === 'apartment', s.scene);

// ---------------- Apartment ----------------
check('apartment starts at the iso_apartment door (phase door)', s.apartmentPhase === 'door', s.apartmentPhase);
await sleep(700);
await snap('apartment_door');
s = await waitFor((x) => x.apartment.greeted, 12000);
check('family greeting at the door', s.apartment.greeted, JSON.stringify(s.apartment));
await snap('apartment_greet');
check('bag handed over + snow brushed', !s.hasMandarinBag && s.coatSnow === 0, `bag=${s.hasMandarinBag} snow=${s.coatSnow}`);
for (const [id, label, flag] of [['coat_hook', 'Hang', 'coatHung'], ['slippers', 'Slippers', 'slippersOn'], ['chair', 'Pull', 'chairPulled'], ['sit', 'Sit', 'seated']]) {
  if (id === 'sit') await waitFor(async () => (await defs()).some((d) => d.id === 'sit'), 4000);
  a = await standAt(id, { scheme: id === 'chair' ? 'wasd' : 'arrows' });
  check(`${label} action`, a && a.id === id, JSON.stringify(a));
  await page.keyboard.press(id === 'slippers' ? 'Space' : 'e');
  s = await waitFor((x) => x.apartment[flag], 5000);
  check(`${label} done`, s.apartment[flag], JSON.stringify(s.apartment));
  if (id === 'chair') await snap('apartment_pull');
}
s = await waitFor((x) => x.dinnerReached, 8000);
await sleep(400);
const dinnerShot = await snap('dinner_bowl');
check('dinner reached (bowl, tension -> 0)', s.dinnerReached && s.player.tension < 0.05, `stage=${s.apartment.dinnerStage} tension=${s.player.tension}`);
check('indoor muffled after slippers', s.apartment.indoorMuffled);
await sleep(5500);
await snap('dinner_dedication');
const replayVisible = await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => /replay/i.test(b.textContent) && b.offsetParent));
check('dedication + Replay appear (open-ended dinner)', replayVisible);

check('zero console/page/HTTP errors', errors.length === 0, JSON.stringify(errors));
console.log('nav:', navLog.join(' | '));
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ results, errors, navLog, santaShot, holdShot, dinnerShot }, null, 2));
console.log(`${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();
