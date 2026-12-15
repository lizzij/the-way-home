// Build glyph lists for the Noto Serif SC subset from strings.ts + index.html.
// Usage: node glyphs.mjs <projectDir> <outDir>
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const proj = process.argv[2];
const out = process.argv[3];
const require = createRequire(path.join(proj, 'package.json'));
const esbuild = require('esbuild');
const src = fs.readFileSync(path.join(proj, 'src/i18n/strings.ts'), 'utf8');
const js = esbuild.transformSync(src, { loader: 'ts', format: 'esm' }).code;
const tmp = path.join(out, 'strings.mjs');
fs.writeFileSync(tmp, js);
const mod = await import(tmp + '?t=' + Date.now());
const { STRINGS, DIALOG } = mod;

// Strings typeset in the serif display face (see styles.css --font-display users).
const DISPLAY_400 = [
  'title', 'framing', 'aboutTitle', 'aboutLead', 'aboutQuote', 'aboutQuoteSource', 'aboutCredits', 'aboutFontCredit',
  'pauseTitle', 'familyMessage', 'start', 'resume', 'close', 'replay', 'dedicationLine1', 'dedicationLine2', 'catDiscovery', 'neighborNod', 'loading',
];
const DISPLAY_600 = ['title', 'pauseTitle', 'aboutTitle', 'loading', 'start', 'resume', 'close', 'replay'];

const set400 = new Set();
const set600 = new Set();
const add = (set, s) => { for (const ch of String(s ?? '')) set.add(ch); };
for (const lang of ['en', 'zh']) {
  const s = STRINGS[lang];
  for (const k of DISPLAY_400) add(set400, s[k]);
  for (const k of DISPLAY_600) add(set600, s[k]);
  for (let i = 0; i < 5; i++) add(set400, s.journeyProgress?.(i));
}
for (const v of Object.values(DIALOG)) {
  add(set400, v.zh); add(set400, v.en);
  add(set600, v.zh); add(set600, v.en);
}
// Lockup is always bilingual.
add(set600, STRINGS.en.title); add(set600, STRINGS.zh.title);
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const punct = '\u00a0“”‘’—–…·、。，：；！？（）《》「」『』　';
for (const set of [set400, set600]) { add(set, ascii); add(set, punct); }
const write = (name, set) => {
  const text = Array.from(set).sort().join('');
  fs.writeFileSync(path.join(out, name), text);
  const cjk = Array.from(set).filter((c) => /[\u3000-\u9fff\uff00-\uffef]/.test(c)).length;
  console.log(name, 'glyphs', set.size, 'cjk', cjk);
};
write('glyphs400.txt', set400);
write('glyphs600.txt', set600);
