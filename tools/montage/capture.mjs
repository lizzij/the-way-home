// Capture the 6 horizontal montage shots at native 1920x1080 (dpr 1).
// usage: node capture.mjs <outdir> [shots=1,2,3,4,5,6] [baseUrl=http://127.0.0.1:4173/] [frames=36,36,42,30,30,81]
import { chromium } from '/usr/share/nodejs/playwright-core/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2];
const SHOTS = (process.argv[3] ?? '1,2,3,4,5,6').split(',').map(Number);
const COUNTS = (process.argv[5] ?? '36,36,42,30,30,81').split(',').map(Number);
const FRAMES = Object.fromEntries(COUNTS.map((n, i) => [i + 1, n]));
const START = {};
COUNTS.reduce((acc, n, i) => { START[i + 1] = acc; return acc + n; }, 0);
const BASE = process.argv[4] ?? 'http://127.0.0.1:4173/';

const errors = [];
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb', '--hide-scrollbars'],
});
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
fs.mkdirSync(path.join(OUT, 'all'), { recursive: true });
const report = {};
for (const shot of SHOTS) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`shot${shot} console.${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`shot${shot} pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`shot${shot} HTTP ${r.status()} ${r.url()}`); });
  page.on('requestfailed', (r) => errors.push(`shot${shot} requestfailed ${r.url()} ${r.failure()?.errorText}`));
  await page.goto(`${BASE}?capture=1&shot=${shot}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__theWayHome && window.__theWayHome.ready === true, null, { timeout: 20000 });
  await page.mouse.move(1919, 1079); // park cursor (headless shows none anyway)
  const info = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    const r = c.getBoundingClientRect();
    const visible = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (el === c || el.contains(c)) continue;
      const cs = getComputedStyle(el);
      const b = el.getBoundingClientRect();
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || b.width === 0 || b.height === 0) continue;
      if (el.closest('[hidden]')) continue;
      visible.push(`${el.tagName.toLowerCase()}#${el.id}.${[...el.classList].join('.')} ${Math.round(b.width)}x${Math.round(b.height)}`);
    }
    return {
      canvas: [c.width, c.height], css: [r.x, r.y, r.width, r.height],
      scene: window.__theWayHome.getScene(), capture: window.__theWayHome.isCaptureMode(), visible,
    };
  });
  report[shot] = info;
  const dir = path.join(OUT, `shot${shot}`);
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < FRAMES[shot]; i++) {
    await page.evaluate(() => window.__theWayHome.stepFrame(1 / 30));
    const buf = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1920, height: 1080 } });
    fs.writeFileSync(path.join(dir, `${String(i).padStart(4, '0')}.png`), buf);
    fs.writeFileSync(path.join(OUT, 'all', `${String(START[shot] + i).padStart(4, '0')}.png`), buf);
  }
  report[shot].state = await page.evaluate(() => window.__theWayHome.getState());
  await page.close();
  console.log(`shot${shot}: ${FRAMES[shot]} frames`, JSON.stringify(info));
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'capture_report.json'), JSON.stringify({ report, errors }, null, 2));
console.log('errors:', errors.length ? errors : 'none');
