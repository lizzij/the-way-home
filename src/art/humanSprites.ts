/**
 * Diverse human neighbor sprites for The Way Home.
 *
 * Builds on the hand-painted studio_64 `cook_coat_walk.png` sheet (512x256,
 * 8 frames x 4 rows: SE, SW, NE, NW) and turns it into a whole neighborhood:
 * 6 skin tones, 10 hairstyles in 7 hair colors, 4 facial hair options, 4 ages /
 * builds, and 3 winter outfits in every coat color.
 *
 * Pipeline (everything stays on the 1px grid, nothing is ever resampled):
 *   1. `getHumanWalkSheet` analyses the base sheet once (per-frame head box,
 *      eye glints, pixel classes) and recolors skin, coat, scarf and hair.
 *      For every hairstyle except 'short' the original black hair cap is
 *      converted into shaded scalp so no stray base hair can peek out.
 *   2. Each frame is composed into a 64x76 buffer: back hair layer, body,
 *      front hair layer, facial hair (drawn from canonical right-facing pixel
 *      grids and mirrored for SW / NW).
 *   3. Age / build proportions remove whole pixel rows / columns (never
 *      resample), so outlines and eyes stay crisp: children keep a big head on
 *      a short, slightly wide body; elders get a 1px forward head nod.
 *   4. `drawHumanSprite` blits the cached frame and returns the exact fitted
 *      rig anchors so hats, glasses, backpacks and carry props sit on the
 *      right pixels for every build and hairstyle.
 */
import type { PixelAssets } from '../engine/assetLoader';
import type {
  AvatarConfig,
  CoatColor,
  FacialHair,
  HairColor,
  HairStyle,
  HumanBuild,
  IsoDir,
  OutfitStyle,
  ScarfColor,
  SkinTone,
} from '../engine/types';

type RGB = [number, number, number];

interface Ramp {
  hi: RGB;
  mid: RGB;
  sh: RGB;
}

const OUTLINE = '#161a24';
const OUTLINE_RGB: RGB = [22, 26, 36];
const DIR_ROW: Record<IsoDir, number> = { SE: 0, SW: 1, NE: 2, NW: 3 };

// ---------------------------------------------------------------------------
// Palettes
// ---------------------------------------------------------------------------

const SKIN_RAMPS: Record<SkinTone, Ramp> = {
  porcelain: { hi: [255, 234, 218], mid: [250, 212, 188], sh: [214, 156, 140] },
  warm: { hi: [255, 214, 172], mid: [246, 188, 142], sh: [204, 132, 100] },
  olive: { hi: [238, 202, 156], mid: [216, 170, 124], sh: [168, 120, 86] },
  golden: { hi: [232, 180, 122], mid: [204, 146, 94], sh: [156, 100, 66] },
  chestnut: { hi: [188, 128, 88], mid: [156, 98, 64], sh: [112, 66, 46] },
  deep: { hi: [138, 94, 70], mid: [106, 68, 48], sh: [72, 44, 34] },
};

const HAIR_RAMPS: Record<HairColor, Ramp> = {
  ink: { hi: [88, 92, 118], mid: [48, 50, 68], sh: [30, 31, 45] },
  espresso: { hi: [128, 90, 66], mid: [88, 60, 45], sh: [58, 38, 31] },
  chestnut: { hi: [182, 114, 68], mid: [138, 80, 47], sh: [94, 53, 34] },
  auburn: { hi: [220, 118, 70], mid: [172, 76, 45], sh: [118, 47, 34] },
  honey: { hi: [248, 216, 134], mid: [218, 170, 90], sh: [164, 116, 60] },
  silver: { hi: [242, 242, 248], mid: [202, 204, 216], sh: [146, 150, 170] },
  rose: { hi: [252, 180, 196], mid: [222, 126, 154], sh: [164, 84, 114] },
};

function swatchOf(rgb: RGB): string {
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export const SKIN_PALETTES: Record<SkinTone, { base: [number, number, number]; swatch: string }> = {
  porcelain: { base: SKIN_RAMPS.porcelain.mid, swatch: swatchOf(SKIN_RAMPS.porcelain.mid) },
  warm: { base: SKIN_RAMPS.warm.mid, swatch: swatchOf(SKIN_RAMPS.warm.mid) },
  olive: { base: SKIN_RAMPS.olive.mid, swatch: swatchOf(SKIN_RAMPS.olive.mid) },
  golden: { base: SKIN_RAMPS.golden.mid, swatch: swatchOf(SKIN_RAMPS.golden.mid) },
  chestnut: { base: SKIN_RAMPS.chestnut.mid, swatch: swatchOf(SKIN_RAMPS.chestnut.mid) },
  deep: { base: SKIN_RAMPS.deep.mid, swatch: swatchOf(SKIN_RAMPS.deep.mid) },
};

export const HAIR_PALETTES: Record<HairColor, { base: [number, number, number]; swatch: string }> = {
  ink: { base: HAIR_RAMPS.ink.mid, swatch: swatchOf(HAIR_RAMPS.ink.mid) },
  espresso: { base: HAIR_RAMPS.espresso.mid, swatch: swatchOf(HAIR_RAMPS.espresso.mid) },
  chestnut: { base: HAIR_RAMPS.chestnut.mid, swatch: swatchOf(HAIR_RAMPS.chestnut.mid) },
  auburn: { base: HAIR_RAMPS.auburn.mid, swatch: swatchOf(HAIR_RAMPS.auburn.mid) },
  honey: { base: HAIR_RAMPS.honey.mid, swatch: swatchOf(HAIR_RAMPS.honey.mid) },
  silver: { base: HAIR_RAMPS.silver.mid, swatch: swatchOf(HAIR_RAMPS.silver.mid) },
  rose: { base: HAIR_RAMPS.rose.mid, swatch: swatchOf(HAIR_RAMPS.rose.mid) },
};

/** Coat swatches; 'natural' is the sheet's classic navy-slate winter coat. */
export const HUMAN_COAT_PALETTES: Record<CoatColor, { base: [number, number, number]; swatch: string }> = {
  natural: { base: [60, 72, 100], swatch: '#3c4864' },
  navy: { base: [58, 82, 120], swatch: '#3a5278' },
  pine: { base: [46, 98, 78], swatch: '#2e624e' },
  camel: { base: [168, 124, 78], swatch: '#a87c4e' },
  ochre: { base: [212, 138, 59], swatch: '#d48a3b' },
  burgundy: { base: [132, 49, 61], swatch: '#84313d' },
  plum: { base: [110, 68, 118], swatch: '#6e4476' },
  charcoal: { base: [78, 85, 98], swatch: '#4e5562' },
  snow: { base: [222, 218, 206], swatch: '#dedace' },
};

const HUMAN_SCARF_BASE: Record<Exclude<ScarfColor, 'none'>, RGB> = {
  cream: [232, 220, 192],
  gold: [224, 174, 74],
  red: [186, 62, 56],
  sage: [128, 168, 138],
  sky: [122, 172, 214],
};

const BEAD_GOLD = '#e8be5c';
const BEAD_CREAM = '#f4e8cc';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function mulRgb(a: RGB, k: number): RGB {
  return [a[0] * k, a[1] * k, a[2] * k];
}

function css(rgb: RGB): string {
  return `rgb(${clampByte(rgb[0])},${clampByte(rgb[1])},${clampByte(rgb[2])})`;
}

/** Derive a 3-tone ramp from a base color: cool shadow, warm light. */
function rampFromBase(base: RGB): Ramp {
  return {
    hi: [base[0] + (255 - base[0]) * 0.24 + 6, base[1] + (255 - base[1]) * 0.2 + 3, base[2] + (255 - base[2]) * 0.14],
    mid: base,
    sh: [base[0] * 0.56, base[1] * 0.58, base[2] * 0.66 + 8],
  };
}

/** Sample a ramp with luminance anchors (lo -> sh, mid -> mid, hi -> hi). */
function sampleRamp(ramp: Ramp, lum: number, lo: number, mid: number, hi: number): RGB {
  if (lum <= lo) return mulRgb(ramp.sh, Math.max(0.72, lum / lo));
  if (lum <= mid) return mixRgb(ramp.sh, ramp.mid, (lum - lo) / (mid - lo));
  if (lum <= hi) return mixRgb(ramp.mid, ramp.hi, (lum - mid) / (hi - mid));
  return ramp.hi;
}

function coatRamp(coat: CoatColor): Ramp {
  return rampFromBase((HUMAN_COAT_PALETTES[coat] ?? HUMAN_COAT_PALETTES.natural).base);
}

function scarfRamp(scarf: ScarfColor, coat: CoatColor): Ramp {
  return scarf === 'none' ? coatRamp(coat) : rampFromBase(HUMAN_SCARF_BASE[scarf]);
}

/** Hijab fabric: the chosen scarf color, else cream (dark coats) / burgundy (light coats). */
function hijabRamp(scarf: ScarfColor, coat: CoatColor): Ramp {
  if (scarf !== 'none') return rampFromBase(HUMAN_SCARF_BASE[scarf]);
  const light = coat === 'snow' || coat === 'camel' || coat === 'ochre';
  return rampFromBase(light ? [128, 46, 58] : [228, 214, 186]);
}

// ---------------------------------------------------------------------------
// Avatar normalization (older saved profiles only had species/coat/scarf/...)
// ---------------------------------------------------------------------------

const SKINS: SkinTone[] = ['porcelain', 'warm', 'olive', 'golden', 'chestnut', 'deep'];
const HAIRS: HairStyle[] = ['short', 'bob', 'long', 'ponytail', 'bun', 'afro', 'braids', 'curly', 'bald', 'hijab'];
const HAIR_COLORS: HairColor[] = ['ink', 'espresso', 'chestnut', 'auburn', 'honey', 'silver', 'rose'];
const FACIALS: FacialHair[] = ['none', 'stubble', 'beard', 'mustache'];
const BUILDS: HumanBuild[] = ['child', 'youth', 'adult', 'elder'];
const OUTFITS: OutfitStyle[] = ['coat', 'long_coat', 'puffer'];
const COATS: CoatColor[] = ['natural', 'navy', 'pine', 'camel', 'ochre', 'burgundy', 'plum', 'charcoal', 'snow'];
const SCARVES: ScarfColor[] = ['none', 'cream', 'gold', 'red', 'sage', 'sky'];

function pick<T>(list: readonly T[], v: unknown, fallback: T): T {
  return list.includes(v as T) ? (v as T) : fallback;
}

export interface HumanLook {
  skin: SkinTone;
  hair: HairStyle;
  hairColor: HairColor;
  facialHair: FacialHair;
  build: HumanBuild;
  outfit: OutfitStyle;
  coat: CoatColor;
  scarf: ScarfColor;
}

/** Fill sensible defaults for any missing / unknown human look fields. */
export function normalizeHumanLook(avatar: Partial<AvatarConfig> | null | undefined): HumanLook {
  const a = (avatar ?? {}) as Partial<AvatarConfig>;
  return {
    skin: pick(SKINS, a.skin, 'warm'),
    hair: pick(HAIRS, a.hair, 'short'),
    hairColor: pick(HAIR_COLORS, a.hairColor, 'ink'),
    facialHair: pick(FACIALS, a.facialHair, 'none'),
    build: pick(BUILDS, a.build, 'adult'),
    outfit: pick(OUTFITS, a.outfit, 'coat'),
    coat: pick(COATS, a.coat, 'natural'),
    scarf: pick(SCARVES, a.scarf, 'none'),
  };
}

// ---------------------------------------------------------------------------
// Base sheet analysis
// ---------------------------------------------------------------------------

const enum Px {
  Clear = 0,
  Dark = 1,
  White = 2,
  Skin = 3,
  Hair = 4,
  Pants = 5,
  Scarf = 6,
  Coat = 7,
  Other = 8,
  FaceRed = 9,
}

interface FrameInfo {
  /** Head box left column / top row (sheet coordinates). The head box is 20 x 18. */
  L: number;
  T: number;
  /** Bottom-most coat row (sheet coords), used by the long coat skirt. */
  hemY: number;
  mirror: boolean;
  front: boolean;
}

interface SheetAnalysis {
  w: number;
  h: number;
  data: Uint8ClampedArray;
  cls: Uint8Array;
  lum: Float32Array;
  eyeGuard: Uint8Array;
  frames: FrameInfo[];
}

const analysisCache = new WeakMap<object, SheetAnalysis>();

function sheetReady(src: { width: number; height: number }): boolean {
  if (typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) {
    return src.complete && src.naturalWidth > 0;
  }
  return src.width > 0 && src.height > 0;
}

function hueOf(r: number, g: number, b: number): number {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const c = mx - mn;
  if (c === 0) return 0;
  let h: number;
  if (mx === r) h = ((g - b) / c) % 6;
  else if (mx === g) h = (b - r) / c + 2;
  else h = (r - g) / c + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

function analyseSheet(baseSheet: CanvasImageSource & { width: number; height: number }): SheetAnalysis | null {
  const cached = analysisCache.get(baseSheet);
  if (cached) return cached;
  if (!sheetReady(baseSheet)) return null;
  const w = baseSheet.width || 512;
  const h = baseSheet.height || 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.imageSmoothingEnabled = false;
  g.drawImage(baseSheet, 0, 0);
  const data = g.getImageData(0, 0, w, h).data;
  const n = w * h;
  const cls = new Uint8Array(n);
  const lum = new Float32Array(n);
  const eyeGuard = new Uint8Array(n);
  const frames: FrameInfo[] = [];
  const cols = Math.max(1, Math.floor(w / 64));
  const rows = Math.max(1, Math.floor(h / 64));

  const alphaAt = (x: number, y: number): number => data[(y * w + x) * 4 + 3];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const ox = col * 64;
      const oy = row * 64;
      let T = 4;
      search: for (let y = 0; y < 22; y++) {
        for (let x = 0; x < 64; x++) {
          if (alphaAt(ox + x, oy + y) >= 128) {
            T = y;
            break search;
          }
        }
      }
      let L = 64;
      for (let y = T; y < T + 15; y++) {
        for (let x = 0; x < 64; x++) {
          if (alphaAt(ox + x, oy + y) >= 128 && x < L) L = x;
        }
      }
      if (L > 40) L = 22;
      frames.push({ L: ox + L, T: oy + T, hemY: oy + T + 38, mirror: row === 1 || row === 3, front: row < 2 });
    }
  }

  // Pixel classes (needs each frame's head box for head-zone rules).
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const f = frames[row * cols + col];
      const ox = col * 64;
      const oy = row * 64;
      const T = f.T - oy;
      const L = f.L - ox;
      for (let cy = 0; cy < 64; cy++) {
        for (let cx = 0; cx < 64; cx++) {
          const idx = (oy + cy) * w + ox + cx;
          const i = idx * 4;
          const a = data[i + 3];
          if (a < 128) continue;
          const r = data[i];
          const gg = data[i + 1];
          const b = data[i + 2];
          const l = 0.299 * r + 0.587 * gg + 0.114 * b;
          lum[idx] = l;
          const mx = Math.max(r, gg, b);
          const mn = Math.min(r, gg, b);
          const chroma = mx - mn;
          const hue = hueOf(r, gg, b);
          const inHeadX = cx >= L - 2 && cx <= L + 21;
          const headZone = inHeadX && cy <= T + 15;
          const warm = hue <= 50 || hue >= 345;
          const scarfBand = cy >= T + 17 && cy <= T + 29;
          const reddish = hue >= 285 || hue <= 22;
          let k: Px;
          if (mn > 185 && chroma < 40) k = Px.White;
          else if (scarfBand && reddish && chroma >= 24 && cy <= 46) k = Px.Scarf;
          else if (cy >= 6 && cy <= 48 && r >= 140 && gg >= 74 && r > gg && warm && l >= 95 && chroma >= 58) k = Px.Skin;
          else if (l < 46) {
            if (cy >= T + 14 && hue >= 195 && hue <= 265 && b - r >= 10 && l >= 28) k = Px.Coat;
            else if (!headZone && cy >= T + 14 && cy <= 46 && (hue >= 300 || hue <= 20) && chroma >= 40 && r >= 60) k = Px.Scarf;
            else k = Px.Dark;
          } else if (chroma <= 18 && l < 130) k = inHeadX && cy <= T + 17 ? Px.Hair : Px.Pants;
          else if (reddish && chroma >= 24 && cy <= 48)
            k = headZone || cy >= T + 30 ? Px.FaceRed : cy >= 14 ? Px.Scarf : Px.Other;
          else if (hue >= 185 && hue <= 270 && cy >= T + 14) k = Px.Coat;
          else k = Px.Other;
          cls[idx] = k;
        }
      }

      // Eye guard: protect the eye pixels around each white glint (front rows).
      if (f.front) {
        let found = 0;
        for (let cy = T + 9; cy <= T + 15; cy++) {
          for (let cx = L; cx <= L + 19; cx++) {
            if (cls[(oy + cy) * w + ox + cx] !== Px.White) continue;
            found++;
            for (let yy = cy - 3; yy <= cy; yy++) {
              for (let xx = cx - 2; xx <= cx + 1; xx++) {
                const gi = (oy + yy) * w + ox + xx;
                // 2 = brow row above the eye, 1 = the eye itself.
                if (eyeGuard[gi] !== 1) eyeGuard[gi] = yy === cy - 3 ? 2 : 1;
              }
            }
          }
        }
        if (!found) {
          for (const lx0 of [8, 15]) {
            const lx = f.mirror ? 19 - lx0 : lx0;
            for (let yy = T + 10; yy <= T + 13; yy++) {
              for (let xx = L + lx - 2; xx <= L + lx + 1; xx++) eyeGuard[(oy + yy) * w + ox + xx] = yy === T + 10 ? 2 : 1;
            }
          }
        }
      }

      // Coat hem: last row with a run of coat pixels.
      let hem = T + 36;
      for (let cy = T + 26; cy <= Math.min(52, T + 44); cy++) {
        let count = 0;
        for (let cx = L - 4; cx <= L + 24; cx++) if (cls[(oy + cy) * w + ox + cx] === Px.Coat) count++;
        if (count >= 4) hem = cy;
      }
      f.hemY = oy + hem;
    }
  }

  const res: SheetAnalysis = { w, h, data, cls, lum, eyeGuard, frames };
  analysisCache.set(baseSheet, res);
  return res;
}

// ---------------------------------------------------------------------------
// Recolored walk sheet
// ---------------------------------------------------------------------------

const SHEET_CACHE_MAX = 48;
const sheetCache = new Map<string, HTMLCanvasElement>();

function lruGet<V>(m: Map<string, V>, key: string): V | undefined {
  const v = m.get(key);
  if (v !== undefined) {
    m.delete(key);
    m.set(key, v);
  }
  return v;
}

function lruSet<V>(m: Map<string, V>, key: string, v: V, max: number): void {
  m.set(key, v);
  while (m.size > max) {
    const first = m.keys().next().value;
    if (first === undefined) break;
    m.delete(first);
  }
}

function hairMaskMode(look: HumanLook): string {
  return look.hair === 'short' ? `short:${look.hairColor}` : 'mask';
}

function sheetKeyOf(look: HumanLook): string {
  return `${look.skin}|${look.coat}|${look.scarf}|${look.outfit}|${hairMaskMode(look)}`;
}

/**
 * Build (or fetch from the bounded LRU cache) the recolored 512x256 walk sheet
 * for a human look: skin, coat (+ puffer quilting / long coat skirt), scarf,
 * and hair (recolored for 'short', converted to shaded scalp otherwise).
 */
export function getHumanWalkSheet(
  baseSheet: HTMLImageElement | HTMLCanvasElement,
  avatar: Partial<AvatarConfig>,
): HTMLCanvasElement {
  const look = normalizeHumanLook(avatar);
  const key = sheetKeyOf(look);
  const hit = lruGet(sheetCache, key);
  if (hit) return hit;

  const an = analyseSheet(baseSheet);
  const out = document.createElement('canvas');
  out.width = an?.w ?? baseSheet.width;
  out.height = an?.h ?? baseSheet.height;
  const g = out.getContext('2d');
  if (!g || !an) {
    // Not decoded yet: hand back a plain copy and do not cache it.
    if (sheetReady(baseSheet)) g?.drawImage(baseSheet, 0, 0);
    return out;
  }
  const { w, h, cls, lum, eyeGuard, frames } = an;
  const img = g.createImageData(w, h);
  const d = img.data;
  d.set(an.data);

  const skin = SKIN_RAMPS[look.skin];
  const coat = coatRamp(look.coat);
  const scarf = scarfRamp(look.scarf, look.coat);
  const hairR = HAIR_RAMPS[look.hairColor];
  const mask = look.hair !== 'short';
  const cols = Math.max(1, Math.floor(w / 64));

  const put = (idx: number, rgb: RGB): void => {
    const i = idx * 4;
    d[i] = clampByte(rgb[0]);
    d[i + 1] = clampByte(rgb[1]);
    d[i + 2] = clampByte(rgb[2]);
    d[i + 3] = 255;
  };
  const opaque = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < w && y < h && an.data[(y * w + x) * 4 + 3] >= 128;

  for (let fi = 0; fi < frames.length; fi++) {
    const f = frames[fi];
    const ox = (fi % cols) * 64;
    const oy = Math.floor(fi / cols) * 64;
    const scalp = new Uint8Array(64 * 64);

    // --- Hair cap: recolor ('short') or convert to scalp (every other style).
    const headBottom = f.T + 16;
    const inHead = (x: number, y: number): boolean => x >= f.L - 2 && x <= f.L + 21 && y >= oy && y <= headBottom;
    if (mask) {
      for (let y = oy; y <= headBottom; y++) {
        for (let x = f.L - 2; x <= f.L + 21; x++) {
          const idx = y * w + x;
          const k = cls[idx];
          // The whole cranium above the brows becomes scalp (strand tips included).
          const cranium = y - f.T <= 9 && k !== Px.Clear && k !== Px.Dark && !eyeGuard[idx];
          if (k === Px.Hair || cranium) scalp[(y - oy) * 64 + (x - ox)] = 1;
        }
      }
      // Flood interior dark strand / hairline pixels that touch the cap.
      let changed = true;
      let guard = 0;
      while (changed && guard++ < 24) {
        changed = false;
        for (let y = oy; y <= headBottom; y++) {
          for (let x = f.L - 1; x <= f.L + 20; x++) {
            const s = (y - oy) * 64 + (x - ox);
            const idx = y * w + x;
            if (scalp[s] || cls[idx] !== Px.Dark || eyeGuard[idx]) continue;
            if (!opaque(x - 1, y) || !opaque(x + 1, y) || !opaque(x, y - 1) || !opaque(x, y + 1)) continue;
            const nb =
              (inHead(x - 1, y) && scalp[s - 1]) ||
              (inHead(x + 1, y) && scalp[s + 1]) ||
              (y > oy && scalp[s - 64]) ||
              (y < headBottom && scalp[s + 64]);
            if (nb) {
              scalp[s] = 1;
              changed = true;
            }
          }
        }
      }
    }

    for (let cy = 0; cy < 64; cy++) {
      for (let cx = 0; cx < 64; cx++) {
        const x = ox + cx;
        const y = oy + cy;
        const idx = y * w + x;
        const k = cls[idx];
        if (k === Px.Clear) continue;
        const l = lum[idx];

        if (scalp[cy * 64 + cx]) {
          // Smooth 3-tone dome lit from the upper front.
          const lx0 = x - f.L;
          const lx = f.mirror ? 19 - lx0 : lx0;
          const ly = y - f.T;
          const dd = Math.hypot((lx - 7) / 10, (ly - 2) / 9);
          let tone: RGB = dd < 0.38 ? skin.hi : dd < (ly >= 8 ? 1.32 : 0.98) ? skin.mid : skin.sh;
          if (ly <= 8 && (!opaque(x - 1, y) || !opaque(x + 1, y) || !opaque(x, y - 1))) tone = mixRgb(tone, skin.sh, 0.6);
          put(idx, tone);
          continue;
        }

        if (eyeGuard[idx] && k !== Px.Skin) {
          // Brows follow the hair color; the eyes themselves are never touched.
          if (eyeGuard[idx] === 2 && k === Px.Dark) put(idx, mixRgb(mulRgb(hairR.sh, 0.8), OUTLINE_RGB, 0.35));
          continue;
        }

        switch (k) {
          case Px.Skin:
            put(idx, sampleRamp(skin, l, 112, 202, 232));
            break;
          case Px.FaceRed:
            put(idx, mixRgb(skin.sh, [196, 92, 88], 0.18));
            break;
          case Px.Hair:
            if (!mask) put(idx, sampleRamp(hairR, l, 36, 53, 86));
            break;
          case Px.Dark:
            if (!mask && inHead(x, y) && y <= f.T + 15) {
              let hn = 0;
              if (cls[idx - 1] === Px.Hair) hn++;
              if (cls[idx + 1] === Px.Hair) hn++;
              if (cls[idx - w] === Px.Hair) hn++;
              if (y + 1 < h && cls[idx + w] === Px.Hair) hn++;
              if (hn >= 2 && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1)) {
                put(idx, mulRgb(hairR.sh, 0.82));
              }
            }
            break;
          case Px.Scarf:
            put(idx, sampleRamp(scarf, l, 44, 82, 108));
            break;
          case Px.Coat: {
            let rgb = sampleRamp(coat, l, 38, 54, 86);
            if (look.outfit === 'puffer') {
              const band = (((cy - (f.T - oy) - 20) % 5) + 5) % 5;
              if (band === 0) rgb = mixRgb(coat.sh, rgb, 0.25);
              else if (band === 1) rgb = mixRgb(rgb, coat.hi, 0.42);
              else if (band === 2) rgb = mixRgb(rgb, coat.hi, 0.16);
            }
            put(idx, rgb);
            break;
          }
          default:
            break;
        }
      }
    }

    // --- Puffer: 1px puffy silhouette on the torso sides.
    if (look.outfit === 'puffer') {
      for (let y = f.T + 20; y <= Math.min(f.hemY, oy + 50); y++) {
        // left edge
        for (let x = ox + 1; x < ox + 63; x++) {
          const idx = y * w + x;
          if (an.data[idx * 4 + 3] >= 128) {
            if (cls[idx] === Px.Dark && cls[idx + 1] === Px.Coat && !opaque(x - 1, y)) {
              put(idx, coat.sh);
              put(idx - 1, OUTLINE_RGB);
            }
            break;
          }
        }
        for (let x = ox + 62; x > ox; x--) {
          const idx = y * w + x;
          if (an.data[idx * 4 + 3] >= 128) {
            if (cls[idx] === Px.Dark && cls[idx - 1] === Px.Coat && !opaque(x + 1, y)) {
              put(idx, coat.sh);
              put(idx + 1, OUTLINE_RGB);
            }
            break;
          }
        }
      }
    }

    // --- Long coat: knee-length flared skirt over the trousers.
    if (look.outfit === 'long_coat') {
      const start = f.hemY + 1;
      const end = Math.min(f.hemY + 7, oy + 53);
      const coatish = new Uint8Array(64 * 64);
      for (let y = f.hemY - 3; y <= f.hemY; y++) {
        for (let x = ox; x < ox + 64; x++) if (cls[y * w + x] === Px.Coat) coatish[(y - oy) * 64 + (x - ox)] = 1;
      }
      for (let y = start; y <= end; y++) {
        let x0 = -1;
        let x1 = -1;
        for (let x = f.L - 6; x <= f.L + 26; x++) {
          const k = cls[y * w + x];
          if (k === Px.Pants || k === Px.Coat) {
            if (x0 < 0) x0 = x;
            x1 = x;
          }
        }
        if (x0 < 0) break;
        const step = y - f.hemY;
        const flare = step >= 5 ? 2 : step >= 3 ? 1 : 0;
        const a0 = x0 - flare;
        const a1 = x1 + flare;
        const last = y === end;
        for (let x = a0; x <= a1; x++) {
          const lx = x - a0;
          let rgb: RGB = mixRgb(coat.mid, coat.sh, 0.08 + step * 0.025);
          if (x === a1) rgb = coat.sh;
          else if (lx === 0) rgb = mixRgb(coat.mid, coat.sh, 0.5);
          else if ((x - f.L) % 5 === 0) rgb = mixRgb(coat.mid, coat.sh, 0.38);
          else if (lx === 1) rgb = mixRgb(coat.mid, coat.hi, 0.3);
          if (last) rgb = mixRgb(mixRgb(coat.sh, coat.mid, 0.55), [236, 196, 128], 0.14);
          put(y * w + x, rgb);
          coatish[(y - oy) * 64 + (x - ox)] = 1;
        }
        put(y * w + a0 - 1, OUTLINE_RGB);
        put(y * w + a1 + 1, OUTLINE_RGB);
        if (last) {
          for (let x = a0 - 1; x <= a1 + 1; x++) {
            if (!opaque(x, y + 1)) put((y + 1) * w + x, OUTLINE_RGB);
          }
        }
      }
      // Melt the old jacket hem outline so jacket + skirt read as one long coat.
      for (let y = f.hemY - 1; y <= f.hemY + 2; y++) {
        for (let x = f.L - 4; x <= f.L + 24; x++) {
          const s = (y - oy) * 64 + (x - ox);
          if (cls[y * w + x] !== Px.Dark || coatish[s]) continue;
          const up = coatish[s - 64];
          const down = coatish[s + 64] || (coatish[s + 128] && cls[(y + 1) * w + x] === Px.Dark);
          if (up && down && opaque(x - 1, y) && opaque(x + 1, y)) {
            put(y * w + x, mixRgb(coat.mid, coat.sh, 0.45));
            coatish[s] = 1;
          }
        }
      }
    }
  }

  g.putImageData(img, 0, 0);
  lruSet(sheetCache, key, out, SHEET_CACHE_MAX);
  return out;
}

// ---------------------------------------------------------------------------
// Hair & facial hair pixel grids (canonical right-facing head space)
// ---------------------------------------------------------------------------
// Head box: lx 0..19, ly 0..17; front face on lx 5..16, eyes at ly 11-12.

const GW = 44;
const GH = 60;
const GOX = 12;
const GOY = 12;

const H_EMPTY = 0;
const H_HAIR = 1;
const H_GOLD = 2;
const H_CREAM = 3;
const H_SHADE = 4;
const H_HI = 5;
const H_DEEP = 6;
const H_TIE = 7;
const H_MID = 8;
const H_BLOCK = 9;

type Spans = Record<number, [number, number]>;

class HairGrid {
  readonly c = new Uint8Array(GW * GH);

  get(x: number, y: number): number {
    const gx = x + GOX;
    const gy = y + GOY;
    if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return H_EMPTY;
    return this.c[gy * GW + gx];
  }

  set(x: number, y: number, v: number): void {
    const gx = x + GOX;
    const gy = y + GOY;
    if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return;
    this.c[gy * GW + gx] = v;
  }

  /** Set only if the cell already holds hair (texture pass). */
  tex(x: number, y: number, v: number): void {
    const cur = this.get(x, y);
    if (cur !== H_EMPTY && cur !== H_BLOCK) this.set(x, y, v);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, v = H_HAIR, yMin = -99, yMax = 99, bump = 0, freq = 0): void {
    for (let y = Math.floor(cy - ry - 2); y <= Math.ceil(cy + ry + 2); y++) {
      if (y < yMin || y > yMax) continue;
      for (let x = Math.floor(cx - rx - 2); x <= Math.ceil(cx + rx + 2); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        let lim = 1;
        if (bump) lim += bump * Math.cos(Math.atan2(dy, dx) * freq);
        if (dx * dx + dy * dy <= lim * lim) this.set(x, y, v);
      }
    }
  }

  rect(x: number, y: number, w: number, h: number, v = H_HAIR): void {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.set(xx, yy, v);
  }

  span(y: number, x0: number, x1: number, v = H_HAIR): void {
    for (let x = x0; x <= x1; x++) this.set(x, y, v);
  }

  spans(s: Spans, v = H_HAIR): void {
    for (const k of Object.keys(s)) {
      const y = Number(k);
      this.span(y, s[y][0], s[y][1], v);
    }
  }

  clearBelow(yMax: number, x0 = -99, x1 = 99): void {
    for (let y = yMax + 1; y < GH - GOY; y++) for (let x = x0; x <= x1; x++) this.set(x, y, H_EMPTY);
  }

  block(s: Spans): void {
    this.spans(s, H_BLOCK);
  }

  /** Shift every non-blocked cell at ly >= fromY horizontally by dx (hair sway). */
  shiftRows(fromY: number, dx: number): void {
    if (!dx) return;
    for (let y = fromY; y < GH - GOY; y++) {
      const row: number[] = [];
      for (let x = -GOX; x < GW - GOX; x++) row.push(this.get(x, y));
      for (let x = -GOX; x < GW - GOX; x++) {
        if (this.get(x, y) !== H_BLOCK) this.set(x, y, H_EMPTY);
      }
      for (let i = 0; i < row.length; i++) {
        const v = row[i];
        if (v === H_EMPTY || v === H_BLOCK) continue;
        const nx = i - GOX + dx;
        if (this.get(nx, y) !== H_BLOCK) this.set(nx, y, v);
      }
    }
  }
}

interface HairLayers {
  back: HairGrid;
  front: HairGrid;
  /** Hair top relative to head top (negative = above the base head). */
  top: number;
  /** Where a hat should sit, relative to head top. */
  hatY: number;
}

interface HairParams {
  front: boolean;
  sway: number;
  child: boolean;
}

// Shared face / ear holes (canonical SE front view).
const FACE_OPEN: Spans = {
  8: [8, 16],
  9: [6, 16],
  10: [5, 16],
  11: [5, 16],
  12: [5, 16],
  13: [5, 16],
  14: [5, 16],
  15: [5, 16],
  16: [6, 16],
  17: [5, 16],
  18: [5, 16],
  19: [5, 16],
  20: [5, 16],
  21: [5, 16],
  22: [5, 16],
  23: [5, 16],
};
const FACE_FRINGE: Spans = { ...FACE_OPEN, 8: [20, 19], 9: [7, 16] };
const FACE_SLEEK: Spans = { ...FACE_OPEN, 6: [11, 16], 7: [8, 16], 8: [6, 16] };
const EAR_FRONT: Spans = { 11: [2, 4], 12: [1, 4], 13: [1, 4], 14: [1, 4], 15: [2, 4] };
const EAR_BACK: Spans = { 11: [15, 18], 12: [14, 18], 13: [14, 18], 14: [14, 18], 15: [14, 17], 16: [13, 17] };

function hash2(x: number, y: number): number {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) % 997;
}

/** Sleek pulled-back cap (ponytail, bun, braids). */
function sleekCap(g: HairGrid, p: HairParams): void {
  g.ellipse(10, 8.8, 10.6, 9.6, H_HAIR, -99, p.front ? 14 : 15);
  if (p.front) {
    g.clearBelow(7, 5, 30);
    g.rect(-1, 8, 3, 7);
    g.block(FACE_SLEEK);
    g.block(EAR_FRONT);
    g.span(6, 17, 18);
    g.span(7, 17, 18);
  } else {
    g.rect(0, 10, 20, 6);
    g.span(16, 2, 13);
    g.block(EAR_BACK);
  }
}

function buildHair(style: HairStyle, p: HairParams, child: boolean): HairLayers {
  const back = new HairGrid();
  const front = new HairGrid();
  let top = 0;
  let hatY = 1;
  const f = p.front;
  const s = p.sway;

  switch (style) {
    case 'bob': {
      front.ellipse(10, 8.6, 11.3, 10, H_HAIR, -99, 16);
      if (f) {
        front.block(FACE_FRINGE);
        front.clearBelow(15, 4, 17);
        front.span(16, -1, 3);
        front.span(16, 17, 19);
        front.block({ 15: [5, 16], 16: [5, 16] });
        back.rect(1, 12, 18, 6);
        for (let x = 7; x <= 16; x += 3) front.tex(x, 8, H_SHADE);
      } else {
        front.span(17, 1, 18);
        for (const x of [4, 9, 14]) for (let y = 8; y <= 16; y++) if (y % 4 !== 3) front.tex(x, y, H_SHADE);
        for (let y = 3; y <= 9; y++) if (y % 3 !== 2) front.tex(6, y, H_HI);
      }
      top = -1;
      hatY = 0;
      break;
    }
    case 'long': {
      front.ellipse(10, 8.6, 11.2, 10, H_HAIR, -99, 15);
      if (f) {
        front.rect(-2, 8, 6, 15);
        front.span(23, -2, 2);
        front.span(24, -1, 1);
        front.span(25, 0, 0);
        front.rect(17, 8, 3, 13);
        front.span(21, 17, 18);
        front.span(22, 18, 18);
        front.block({ ...FACE_OPEN, 8: [13, 16], 9: [10, 16] });
        back.rect(-2, 10, 24, 15);
        back.span(25, -1, 20);
        for (const x of [0, 1, 4, 5, 8, 9, 12, 13, 16, 17]) back.set(x, 26, H_HAIR);
        for (let y = 11; y <= 23; y++) {
          if (y % 5 !== 0) front.tex(0, y, H_SHADE);
          if (y <= 15) front.tex(-1, y, H_HI);
          if (y % 4 !== 1) front.tex(18, y, H_SHADE);
        }
      } else {
        front.rect(-1, 8, 22, 19);
        front.span(27, 0, 19);
        for (const x of [1, 2, 5, 6, 9, 10, 13, 14, 17, 18]) front.set(x, 28, H_HAIR);
        for (const x of [2, 6, 13, 17]) front.set(x, 29, H_HAIR);
        for (const x of [3, 8, 12, 16]) for (let y = 11; y <= 27; y++) if (y % 6 !== 0) front.tex(x, y, H_SHADE);
        for (const x of [5, 10]) for (let y = 4; y <= 14; y++) if ((y & 1) === 0 || y < 9) front.tex(x, y, H_HI);
        front.span(1, 8, 11, H_HI);
      }
      front.shiftRows(17, s);
      back.shiftRows(17, s);
      top = -1;
      hatY = 0;
      break;
    }
    case 'ponytail': {
      sleekCap(front, p);
      if (f) {
        front.rect(-2, 5, 2, 3, H_TIE);
        const tail: Spans = {
          4: [-4, -2],
          5: [-5, -3],
          6: [-6, -3],
          7: [-6, -3],
          8: [-6, -3],
          9: [-6, -3],
          10: [-6, -3],
          11: [-6, -3],
          12: [-5, -3],
          13: [-5, -3],
          14: [-5, -4],
          15: [-5, -4],
          16: [-4, -4],
        };
        back.spans(tail);
        back.shiftRows(9, s);
        for (let y = 6; y <= 14; y++) back.tex(-4, y, H_SHADE);
      } else {
        // 3/4 back view: skull back-center sits left of the visible far cheek/ear.
        front.span(8, 6, 9, H_TIE);
        front.span(9, 6, 9, H_TIE);
        front.rect(5, 10, 6, 5);
        front.rect(5, 15, 5, 4);
        front.span(19, 6, 9);
        front.span(20, 6, 8);
        front.span(21, 7, 8);
        front.span(22, 7, 7);
        front.shiftRows(14, s);
        for (let y = 10; y <= 21; y++) {
          const o = y >= 14 ? s : 0;
          if (y % 3 !== 0) front.tex(8 + o, y, H_SHADE);
          front.tex(6 + o, y, H_HI);
        }
      }
      break;
    }
    case 'bun': {
      sleekCap(front, p);
      if (child) {
        for (const bx of f ? [2.5, 16.5] : [3, 17]) {
          front.ellipse(bx, 0.5, 3.3, 3.1);
          front.tex(Math.floor(bx) - 1, -1, H_HI);
          front.tex(Math.floor(bx) + 1, 1, H_SHADE);
          front.tex(Math.floor(bx), 3, H_TIE);
          front.tex(Math.floor(bx) - 1, 3, H_TIE);
        }
        top = -3;
        hatY = 0;
      } else {
        const bx = f ? 8 : 8.5;
        front.ellipse(bx, -3.4, 3.9, 3.5, H_HAIR, -99, -1);
        front.span(0, bx - 2, bx + 1, H_TIE);
        front.span(-1, bx - 1, bx, H_TIE);
        front.tex(bx - 2, -5, H_HI);
        front.tex(bx - 1, -6, H_HI);
        front.tex(bx - 2, -4, H_HI);
        front.tex(bx + 1, -4, H_SHADE);
        front.tex(bx, -3, H_SHADE);
        front.tex(bx - 1, -3, H_SHADE);
        top = -7;
        hatY = 0;
      }
      break;
    }
    case 'afro': {
      front.ellipse(10, 6.6, 14.2, 12.6, H_HAIR, -99, f ? 15 : 16, 0.045, 11);
      if (f) {
        front.block({ ...FACE_OPEN, 8: [8, 16], 9: [6, 17], 10: [5, 17] });
        front.clearBelow(14, 5, 17);
      }
      for (let y = -7; y <= 16; y++) {
        for (let x = -5; x <= 25; x++) {
          const hv = hash2(x, y);
          const dd = Math.hypot((x - 5) / 14, (y + 1) / 12);
          if (hv % 7 === 0 && dd < 0.95) front.tex(x, y, H_HI);
          else if (hv % 9 === 1) front.tex(x, y, H_SHADE);
        }
      }
      top = -6;
      hatY = -3;
      break;
    }
    case 'braids': {
      sleekCap(front, p);
      for (let y = 0; y <= 7; y++) for (let x = 1; x <= 18; x++) if (x % 3 === 0) front.tex(x, y, H_SHADE);
      const braid = (gr: HairGrid, x0: number, y0: number, y1: number, beadAlt: boolean): void => {
        for (let y = y0; y <= y1; y++) {
          gr.set(x0, y, (y & 1) === 0 ? H_HI : H_MID);
          gr.set(x0 + 1, y, (y & 1) === 0 ? H_SHADE : H_MID);
        }
        gr.set(x0, y1 + 1, beadAlt ? H_CREAM : H_GOLD);
        gr.set(x0 + 1, y1 + 1, beadAlt ? H_CREAM : H_GOLD);
        gr.set(x0, y1 + 2, beadAlt ? H_GOLD : H_CREAM);
        gr.set(x0 + 1, y1 + 2, beadAlt ? H_GOLD : H_CREAM);
      };
      if (f) {
        braid(front, -3, 8, 23, false);
        braid(front, 0, 9, 21, true);
        braid(front, 17, 8, 20, false);
        braid(front, 19, 7, 22, true);
        braid(back, -5, 10, 25, true);
        braid(back, 21, 10, 24, false);
        front.shiftRows(16, s);
        back.shiftRows(16, s);
      } else {
        const xs = [0, 3, 6, 9, 12, 15, 18];
        xs.forEach((x, i) => braid(front, x, 11, 22 + ((i * 5) % 4), (i & 1) === 1));
        front.shiftRows(18, s);
      }
      break;
    }
    case 'curly': {
      front.ellipse(10, 8.2, 12.4, 10.8, H_HAIR, -99, f ? 18 : 19, 0.06, 12);
      if (f) {
        front.block({ ...FACE_OPEN, 8: [20, 19], 9: [7, 16] });
        front.set(8, 9, H_HAIR);
        front.set(12, 9, H_HAIR);
        front.set(15, 9, H_HAIR);
        front.clearBelow(15, 5, 16);
        front.block({ 16: [5, 16], 17: [5, 16], 18: [5, 16] });
        back.rect(0, 13, 20, 7);
      }
      for (let y = -4; y <= 19; y++) {
        for (let x = -4; x <= 23; x++) {
          const hv = hash2(x + 31, y + 17);
          if (hv % 5 === 0) {
            const dd = Math.hypot((x - 5) / 12, (y + 1) / 10);
            if (front.get(x, y) === H_HAIR && dd < 1.05) {
              front.tex(x, y, H_HI);
              if (front.get(x + 1, y + 1) === H_HAIR) front.tex(x + 1, y + 1, H_SHADE);
            } else front.tex(x, y, H_SHADE);
          }
        }
      }
      top = -3;
      hatY = -1;
      break;
    }
    case 'hijab': {
      front.ellipse(10, 8.4, 11.2, 10.2, H_HAIR, -99, 15);
      if (f) {
        front.span(15, -1, 20);
        front.rect(-1, 16, 22, 4);
        front.span(20, 0, 19);
        front.span(21, 1, 18);
        front.span(22, 3, 16);
        front.span(23, 6, 13);
        front.block({ 8: [9, 15], 9: [7, 16], 10: [6, 16], 11: [6, 16], 12: [6, 16], 13: [6, 16], 14: [6, 16], 15: [7, 15], 16: [8, 14] });
        for (let x = 8; x <= 15; x++) front.tex(x, 7, H_DEEP);
        // Two soft folds converging at the drape point + a lit upper edge.
        for (let y = 17; y <= 22; y++) {
          front.tex(y - 13, y, H_SHADE);
          front.tex(32 - y, y, H_SHADE);
        }
        for (let x = 0; x <= 5; x++) front.tex(x, 16, H_HI);
        back.rect(-2, 14, 24, 9);
      } else {
        front.rect(-1, 12, 22, 11);
        front.span(23, 0, 19);
        front.span(24, 2, 17);
        front.span(25, 5, 14);
        for (const x of [4, 15]) for (let y = 15; y <= 24; y++) front.tex(x, y, H_SHADE);
        for (let y = 18; y <= 25; y++) front.tex(9, y, H_SHADE);
        for (let y = 15; y <= 22; y++) front.tex(5, y, H_HI);
      }
      top = -1;
      hatY = 0;
      break;
    }
    case 'bald':
      if (f) {
        front.set(5, 2, H_HI);
        front.set(6, 2, H_HI);
        front.set(5, 3, H_HI);
      } else {
        front.set(7, 2, H_HI);
        front.set(8, 2, H_HI);
        front.set(7, 3, H_HI);
      }
      break;
    case 'short':
    default:
      break;
  }
  return { back, front, top, hatY };
}

/** Facial hair on the front-facing rows (canonical SE coordinates). */
function buildFacialHair(fh: FacialHair): HairGrid | null {
  if (fh === 'none') return null;
  const g = new HairGrid();
  if (fh === 'stubble') {
    const cells: Array<[number, number]> = [
      [5, 13], [5, 15], [6, 14], [6, 16], [7, 15], [8, 16], [9, 15], [10, 14], [12, 14],
      [13, 15], [14, 16], [15, 15], [16, 14], [10, 16], [12, 16], [11, 17], [16, 12],
    ];
    for (const [x, y] of cells) g.set(x, y, H_SHADE);
  } else if (fh === 'mustache') {
    g.span(14, 8, 15, H_MID);
    g.set(10, 14, H_HI);
    g.set(11, 14, H_HI);
    g.span(15, 8, 9, H_SHADE);
    g.span(15, 14, 15, H_SHADE);
    g.set(8, 14, H_SHADE);
    g.set(15, 14, H_SHADE);
  } else if (fh === 'beard') {
    g.spans({
      11: [5, 5],
      12: [5, 5],
      13: [5, 6],
      14: [5, 16],
      15: [5, 16],
      16: [5, 16],
      17: [6, 16],
      18: [7, 15],
      19: [8, 14],
      20: [10, 12],
    });
    g.set(16, 12, H_HAIR);
    g.set(16, 13, H_HAIR);
    g.span(14, 7, 8, H_EMPTY);
    g.set(15, 14, H_EMPTY);
    for (const x of [9, 10, 11, 12, 13, 14]) g.set(x, 14, H_MID);
    g.set(10, 14, H_HI);
    g.set(11, 14, H_HI);
    g.set(11, 15, H_BLOCK);
    g.set(12, 15, H_BLOCK);
    for (const [x, y] of [[7, 17], [10, 18], [13, 17], [9, 16], [14, 19]] as Array<[number, number]>) g.tex(x, y, H_SHADE);
    for (const [x, y] of [[6, 15], [8, 17], [12, 17], [11, 19]] as Array<[number, number]>) g.tex(x, y, H_HI);
  }
  return g;
}

interface PaintOpts {
  ramp: Ramp;
  tie: string;
  mapX: (lx: number) => number;
  mapY: (ly: number) => number;
  outline: boolean;
  outlineMinLy?: number;
  skipAutoShade?: boolean;
  alpha?: number;
}

function paintGrid(ctx: CanvasRenderingContext2D, g: HairGrid, o: PaintOpts): void {
  const { ramp } = o;
  const hi = css(ramp.hi);
  const mid = css(ramp.mid);
  const sh = css(ramp.sh);
  const deep = css(mulRgb(ramp.sh, 0.7));
  const ms = css(mixRgb(ramp.mid, ramp.sh, 0.5));
  const filled = (v: number): boolean => v !== H_EMPTY && v !== H_BLOCK;
  const prevAlpha = ctx.globalAlpha;
  if (o.alpha !== undefined) ctx.globalAlpha = prevAlpha * o.alpha;

  // Outline first so hair cells always win.
  if (o.outline) {
    ctx.fillStyle = OUTLINE;
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        if (g.c[gy * GW + gx] !== H_EMPTY) continue;
        const x = gx - GOX;
        const y = gy - GOY;
        if (o.outlineMinLy !== undefined && y < o.outlineMinLy) continue;
        if (filled(g.get(x - 1, y)) || filled(g.get(x + 1, y)) || filled(g.get(x, y - 1)) || filled(g.get(x, y + 1))) {
          ctx.fillRect(o.mapX(x), o.mapY(y), 1, 1);
        }
      }
    }
  }

  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      const v = g.c[gy * GW + gx];
      if (!filled(v)) continue;
      const x = gx - GOX;
      const y = gy - GOY;
      let col: string;
      switch (v) {
        case H_GOLD:
          col = BEAD_GOLD;
          break;
        case H_CREAM:
          col = BEAD_CREAM;
          break;
        case H_SHADE:
          col = sh;
          break;
        case H_HI:
          col = hi;
          break;
        case H_DEEP:
          col = deep;
          break;
        case H_TIE:
          col = o.tie;
          break;
        case H_MID:
          col = mid;
          break;
        default: {
          if (o.skipAutoShade) {
            col = mid;
            break;
          }
          const below = g.get(x, y + 1);
          const right = g.get(x + 1, y);
          const nearFace =
            g.get(x - 1, y) === H_BLOCK || right === H_BLOCK || below === H_BLOCK || g.get(x, y - 1) === H_BLOCK;
          const dd = Math.hypot((x - 5) / 11, (y + 1) / 10);
          if (below === H_EMPTY || nearFace || (right === H_EMPTY && y > 2)) col = sh;
          else if (dd < 0.36 || (dd < 0.52 && ((x + y) & 1) === 0)) col = hi;
          else if (g.get(x, y + 2) === H_EMPTY || (g.get(x + 2, y) === H_EMPTY && y > 2) || dd > 1.3) col = ms;
          else col = mid;
        }
      }
      ctx.fillStyle = col;
      ctx.fillRect(o.mapX(x), o.mapY(y), 1, 1);
    }
  }
  ctx.globalAlpha = prevAlpha;
}

// ---------------------------------------------------------------------------
// Frame composition & pixel-exact build proportions
// ---------------------------------------------------------------------------

const PAD_TOP = 12;
const BUF_W = 64;
const BUF_H = 76;
/** Feet anchor inside the 64x76 buffer (matches the classic draw at -32, -58). */
const FOOT_X = 32;
const FOOT_Y = 58 + PAD_TOP;

interface BuildSpec {
  scale: number;
  /** Head-relative rows (from head top T) to drop. */
  headRows: number[];
  /** Body rows relative to head top T to drop. */
  bodyRows: number[];
  /** Fixed sheet rows (legs, relative to the frame) to drop. */
  legRows: number[];
  /** Drop two symmetric body columns (child: wider-looking stubby body). */
  narrowBody: boolean;
  /** Elder: 1px forward / down head nod. */
  nod: boolean;
}

const BUILD_SPECS: Record<HumanBuild, BuildSpec> = {
  child: {
    scale: 0.78,
    headRows: [3, 6],
    bodyRows: [20, 22, 25, 28, 31, 34],
    legRows: [46, 49, 52, 55],
    narrowBody: true,
    nod: false,
  },
  youth: { scale: 0.94, headRows: [5], bodyRows: [24, 30], legRows: [50], narrowBody: false, nod: false },
  adult: { scale: 1, headRows: [], bodyRows: [], legRows: [], narrowBody: false, nod: false },
  elder: { scale: 0.94, headRows: [], bodyRows: [23, 28], legRows: [48, 53], narrowBody: false, nod: true },
};

export interface HumanRig {
  headX: number;
  headY: number;
  eyeX: number;
  eyeY: number;
  neckX: number;
  neckY: number;
  backX: number;
  backY: number;
  handX: number;
  handY: number;
  topY: number;
  scale: number;
  shadowRx: number;
  mini: boolean;
  /** True on SE / SW rows (face visible): glasses, blush, flowers belong here. */
  facingFront: boolean;
}

interface ComposedFrame {
  canvas: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
  rig: HumanRig;
}

const FRAME_CACHE_MAX = 640;
const frameCache = new Map<string, ComposedFrame>();

let scratch: HTMLCanvasElement | null = null;

function composeFrame(
  base: HTMLImageElement | HTMLCanvasElement,
  look: HumanLook,
  dir: IsoDir,
  frame: number,
  sway: number,
): ComposedFrame | null {
  const an = analyseSheet(base);
  if (!an) return null;
  const sheet = getHumanWalkSheet(base, look);
  const cols = Math.max(1, Math.floor(an.w / 64));
  const row = DIR_ROW[dir] ?? 0;
  const fi = row * cols + frame;
  const f = an.frames[fi] ?? an.frames[0];
  const sx = frame * 64;
  const sy = row * 64;
  const L = f.L - sx;
  const T = f.T - sy;
  const mirror = f.mirror;
  const front = f.front;
  const spec = BUILD_SPECS[look.build];
  const hdx = spec.nod ? (mirror ? -1 : 1) : 0;
  const hdy = spec.nod ? 1 : 0;

  if (!scratch) {
    scratch = document.createElement('canvas');
    scratch.width = BUF_W;
    scratch.height = BUF_H;
  }
  const b = scratch.getContext('2d', { willReadFrequently: true });
  if (!b) return null;
  b.imageSmoothingEnabled = false;
  b.clearRect(0, 0, BUF_W, BUF_H);

  const hairRamp = look.hair === 'hijab' ? hijabRamp(look.scarf, look.coat) : HAIR_RAMPS[look.hairColor];
  const tie = look.scarf === 'none' ? css(rampFromBase([196, 70, 64]).mid) : css(HUMAN_SCARF_BASE[look.scarf]);
  const layers = buildHair(look.hair, { front, sway, child: look.build === 'child' }, look.build === 'child');
  const mapX = (lx: number): number => (mirror ? L + 19 - lx : L + lx) + hdx;
  const mapY = (ly: number): number => T + ly + PAD_TOP + hdy;

  // 1. Hair behind the body.
  paintGrid(b, layers.back, { ramp: hairRamp, tie, mapX, mapY, outline: true });

  // 2. Body (+ elder head nod: head rows drawn shifted).
  if (hdx || hdy) {
    const split = T + 17;
    b.drawImage(sheet, sx, sy + split, 64, 64 - split, 0, split + PAD_TOP, 64, 64 - split);
    b.drawImage(sheet, sx, sy, 64, split, hdx, PAD_TOP + hdy, 64, split);
  } else {
    b.drawImage(sheet, sx, sy, 64, 64, 0, PAD_TOP, 64, 64);
  }

  // 3. Hair over the body, then facial hair on front-facing rows.
  paintGrid(b, layers.front, { ramp: look.hair === 'bald' ? SKIN_BALD(look.skin) : hairRamp, tie, mapX, mapY, outline: look.hair !== 'bald' });
  if (front) {
    const fg = buildFacialHair(look.facialHair);
    if (fg) {
      paintGrid(b, fg, {
        ramp: HAIR_RAMPS[look.hairColor],
        tie,
        mapX,
        mapY,
        outline: look.facialHair === 'beard',
        outlineMinLy: 17,
        alpha: look.facialHair === 'stubble' ? 0.62 : 1,
      });
    }
  }

  // 4. Pixel-exact build proportions: drop whole rows / columns.
  const dropRow = new Uint8Array(BUF_H);
  for (const r of spec.headRows) dropRow[T + r + PAD_TOP + hdy] = 1;
  for (const r of spec.bodyRows) dropRow[T + r + PAD_TOP] = 1;
  for (const r of spec.legRows) dropRow[r + PAD_TOP] = 1;
  const keptRowsBefore = new Int16Array(BUF_H + 1);
  for (let y = 0; y < BUF_H; y++) keptRowsBefore[y + 1] = keptRowsBefore[y] + (dropRow[y] ? 0 : 1);
  const outH = keptRowsBefore[BUF_H];
  const neckRow = T + 17 + PAD_TOP;
  const cL = L + 5;
  const cR = L + 14;
  const bodyColOut = (x: number): number => {
    if (!spec.narrowBody) return x;
    if (x < cL) return x + 1;
    if (x > cR) return x - 1;
    return x;
  };

  const src = b.getImageData(0, 0, BUF_W, BUF_H);
  const out = document.createElement('canvas');
  out.width = BUF_W;
  out.height = outH;
  const og = out.getContext('2d');
  if (!og) return null;
  const dst = og.createImageData(BUF_W, outH);
  for (let y = 0; y < BUF_H; y++) {
    if (dropRow[y]) continue;
    const oy = keptRowsBefore[y];
    const isBody = y >= neckRow;
    for (let x = 0; x < BUF_W; x++) {
      if (isBody && spec.narrowBody && (x === cL || x === cR)) continue;
      const ox = isBody ? bodyColOut(x) : x;
      if (ox < 0 || ox >= BUF_W) continue;
      const si = (y * BUF_W + x) * 4;
      if (src.data[si + 3] === 0) continue;
      const di = (oy * BUF_W + ox) * 4;
      dst.data[di] = src.data[si];
      dst.data[di + 1] = src.data[si + 1];
      dst.data[di + 2] = src.data[si + 2];
      dst.data[di + 3] = src.data[si + 3];
    }
  }
  og.putImageData(dst, 0, 0);

  // 5. Rig anchors (right-facing local space, origin = feet).
  const anchorX = FOOT_X;
  const anchorY = keptRowsBefore[FOOT_Y];
  const mapBX = (bx: number, body: boolean): number => (body ? bodyColOut(bx) : bx) - anchorX;
  const mapBY = (by: number): number => keptRowsBefore[Math.max(0, Math.min(BUF_H, by))] - anchorY;
  const rx = (physicalLocal: number): number => (mirror ? -physicalLocal : physicalLocal);
  // Canonical head-space boundary -> physical buffer boundary.
  const headBX = (b0: number): number => (mirror ? L + 20 - b0 : L + b0) + hdx;
  const headBY = (ly: number): number => T + ly + PAD_TOP + hdy;
  const bodyBX = (b0: number): number => (mirror ? L + 20 - b0 : L + b0);

  const hairTop = Math.min(0, layers.top);
  const rig: HumanRig = {
    headX: rx(mapBX(headBX(10), false)),
    headY: mapBY(headBY(layers.hatY)),
    eyeX: rx(mapBX(headBX(12), false)),
    eyeY: mapBY(headBY(12)),
    neckX: rx(mapBX(headBX(10), false)),
    neckY: mapBY(headBY(17)),
    backX: rx(mapBX(bodyBX(2), true)),
    backY: mapBY(T + 19 + PAD_TOP),
    handX: rx(mapBX(bodyBX(18), true)),
    handY: mapBY(T + 28 + PAD_TOP),
    topY: mapBY(headBY(hairTop)) - 8,
    scale: spec.scale,
    shadowRx: look.build === 'child' ? 9 : 11,
    mini: false,
    facingFront: front,
  };
  return { canvas: out, anchorX, anchorY, rig };
}

function SKIN_BALD(skin: SkinTone): Ramp {
  const r = SKIN_RAMPS[skin];
  return { hi: mixRgb(r.hi, [255, 246, 228], 0.45), mid: r.mid, sh: r.sh };
}

function frameKey(look: HumanLook, dir: IsoDir, frame: number, sway: number): string {
  return `${sheetKeyOf(look)}|${look.hair}|${look.hairColor}|${look.facialHair}|${look.build}|${dir}|${frame}|${sway}`;
}

function getComposedFrame(
  base: HTMLImageElement | HTMLCanvasElement,
  look: HumanLook,
  dir: IsoDir,
  frame: number,
  sway: number,
): ComposedFrame | null {
  const key = frameKey(look, dir, frame, sway);
  const hit = lruGet(frameCache, key);
  if (hit) return hit;
  const res = composeFrame(base, look, dir, frame, sway);
  if (res) lruSet(frameCache, key, res, FRAME_CACHE_MAX);
  return res;
}

// ---------------------------------------------------------------------------
// Public draw API
// ---------------------------------------------------------------------------

export interface DrawHumanOptions {
  x: number;
  y: number;
  dir: IsoDir;
  moving: boolean;
  animTime: number;
  avatar: Partial<AvatarConfig>;
  reducedMotion?: boolean;
  time: number;
}

const SWAY_STRIDE = [0, 0, 1, 1, 0, 0, -1, -1];

/** Legs-together frame per facing in cook_coat_walk.png, used whenever a human stands still. */
export const HUMAN_STAND_FRAME: Record<IsoDir, number> = { SE: 6, SW: 6, NE: 2, NW: 2 };

function hairMoves(hair: HairStyle): boolean {
  return hair === 'long' || hair === 'ponytail' || hair === 'braids';
}

/** Default rig for the classic adult silhouette (used when the sheet is missing). */
export const HUMAN_DEFAULT_RIG: HumanRig = {
  headX: 1,
  headY: -53,
  eyeX: 3,
  eyeY: -42,
  neckX: 1,
  neckY: -37,
  backX: -7,
  backY: -35,
  handX: 9,
  handY: -26,
  topY: -62,
  scale: 1,
  shadowRx: 11,
  mini: false,
  facingFront: true,
};

/**
 * Draw a diverse human neighbor with feet at (x, y) and return the fitted rig
 * anchors in right-facing local space (mirror x for SW / NW, exactly like the
 * animal rigs in avatarRenderer.ts).
 */
export function drawHumanSprite(ctx: CanvasRenderingContext2D, assets: PixelAssets, opt: DrawHumanOptions): HumanRig {
  return renderHuman(ctx, assets, opt);
}

/**
 * Same rig as `drawHumanSprite` returns, without drawing anything. Use it to
 * mount gear that sits BEHIND the body (backpack) before drawing the sprite.
 */
export function getHumanRig(assets: PixelAssets, opt: DrawHumanOptions): HumanRig {
  return renderHuman(null, assets, opt);
}

function renderHuman(ctx: CanvasRenderingContext2D | null, assets: PixelAssets, opt: DrawHumanOptions): HumanRig {
  const look = normalizeHumanLook(opt.avatar);
  const rx = Math.round(opt.x);
  const ry = Math.round(opt.y);
  const base = assets.cookCoatWalk;
  if (!base || !sheetReady(base)) {
    const t = assets.traveler;
    if (t && ctx) ctx.drawImage(t, rx - Math.round(t.width / 2), ry - t.height);
    return { ...HUMAN_DEFAULT_RIG, facingFront: opt.dir === 'SE' || opt.dir === 'SW' };
  }
  // Standing still uses the legs-together passing frame (frame 0 is mid-stride)
  const frame = opt.moving ? Math.floor(opt.animTime * 9) % 8 : HUMAN_STAND_FRAME[opt.dir];
  let sway = 0;
  if (!opt.reducedMotion && hairMoves(look.hair)) {
    sway = opt.moving ? SWAY_STRIDE[frame] : Math.round(Math.sin(opt.time * 1.7 + rx * 0.05) * 0.6);
  }
  const fr = getComposedFrame(base, look, opt.dir, frame, sway);
  if (!fr) return { ...HUMAN_DEFAULT_RIG };
  const bounce = look.build === 'child' && opt.moving && !opt.reducedMotion && frame % 4 === 2 ? -1 : 0;
  if (ctx) {
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fr.canvas, rx - fr.anchorX, ry - fr.anchorY + bounce);
    ctx.imageSmoothingEnabled = prevSmooth;
  }
  if (!bounce) return { ...fr.rig };
  const r = fr.rig;
  return {
    ...r,
    headY: r.headY + bounce,
    eyeY: r.eyeY + bounce,
    neckY: r.neckY + bounce,
    backY: r.backY + bounce,
    handY: r.handY + bounce,
    topY: r.topY + bounce,
  };
}

// ---------------------------------------------------------------------------
// Wardrobe Studio tile icons (18x18 pixel art, drawn 2x)
// ---------------------------------------------------------------------------

const ICON_HAIR: Record<HairStyle, string[]> = {
  short: [
    '..................',
    '..................',
    '.....oooooooo.....',
    '....ohhhhmmmmo....',
    '...ohhmmmmmmmso...',
    '..ohmmmmmmmmmsso..',
    '..ommsmkkkksmmso..',
    '..omskkkkkkkksmo..',
    '..oskekkkkkkekso..',
    '..okkekkkkkkekko..',
    '..okrkkkkkkkkrko..',
    '...okkkkkkkkkko...',
    '...okkkkrrkkkko...',
    '....ookkkkkkoo....',
    '......oqqqqo......',
    '.......okko.......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  bob: [
    '..................',
    '......oooooo......',
    '....oohhhhmmoo....',
    '...ohhhmmmmmmso...',
    '..ohhmmmmmmmmmso..',
    '..ohmmmmmmmmmmso..',
    '.ohmmmmmmmmmmmmso.',
    '.ommmskkkkkksmmso.',
    '.omskkekkkkekksso.',
    '.omskkekkkkekksso.',
    '.omskrkkkkkkrksso.',
    '.ommskkkkkkkksmso.',
    '.ommmskkrrkksmmso.',
    '.osmmmokkkkommsso.',
    '..ossoooqqqoossso.',
    '...oo..okko..oo...',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  long: [
    '..................',
    '......oooooo......',
    '....oohhhhmmoo....',
    '...ohhhmmmmmmso...',
    '..ohhmmmmmmmmmso..',
    '..ohmmmmmmmmmmso..',
    '.ohmmmmskkkkmmmso.',
    '.ommmskkkkkkksmso.',
    '.omsmkekkkkekmsso.',
    '.omsmkekkkkekmsso.',
    '.omsmrkkkkkkrmsso.',
    '.omsmokkkkkkomsso.',
    '.omsmokkrrkkomsso.',
    '.omsmoookkooomsso.',
    '.omsmo.oqqo.omsso.',
    '.omsmo.okko.omsso.',
    '.omsmonnnnnnomsso.',
    '.ossoonnnnnnnosso.',
  ],
  ponytail: [
    '..................',
    '.....oooooooo.....',
    '....ohhhhmmmmo....',
    '...ohhmmmmmmmsoo..',
    '..ohmmmmmmmmmsbbo.',
    '..ommmmmmmmmmmsbho',
    '..omskkkkkkkksohmo',
    '..oskkkkkkkkksomso',
    '..okkekkkkkkekomso',
    '..okkekkkkkkekomso',
    '..okrkkkkkkkkromso',
    '...okkkkkkkkkoomso',
    '...okkkkrrkkko.oso',
    '....ookkkkkkoo.oso',
    '......oqqqqo....oo',
    '.......okko.......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  bun: [
    '......oooooo......',
    '.....ohhhmmso.....',
    '.....ommmmsso.....',
    '....oobbbbbboo....',
    '...ohhhhmmmmmso...',
    '..ohmmmmmmmmmsso..',
    '..ommmmkkkkmmmso..',
    '..omskkkkkkkksso..',
    '..oskekkkkkkekso..',
    '..okkekkkkkkekko..',
    '..okrkkkkkkkkrko..',
    '...okkkkkkkkkko...',
    '...okkkkrrkkkko...',
    '....ookkkkkkoo....',
    '......oqqqqo......',
    '.......okko.......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  afro: [
    '...oooo.oooooo....',
    '..ohhhhohhmmmmoo..',
    '.ohhmhmhmmmmsmmso.',
    'ohhmmmmmmmhmmmmsso',
    'ohmmhmmmmmmmmsmmso',
    'ommmmmmmmmmmmmmsso',
    'ommmhmmkkkkmmsmmso',
    'omsmmskkkkkksmmsso',
    'ommskekkkkkkeksmso',
    'osmskekkkkkkeksmso',
    'ommskrkkkkkkrksmso',
    '.osmmokkkkkkomsso.',
    '.osssokkrrkkossso.',
    '..ooo.okkkkoo.oo..',
    '......oqqqqo......',
    '.......okko.......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  braids: [
    '..................',
    '.....oooooooo.....',
    '....ohshshshso....',
    '...ohmhmhmhmhso...',
    '..ohshshshshshso..',
    '..omsmsmsmsmsmso..',
    '.ohsmkkkkkkkkmsho.',
    '.omhskkkkkkkkshmo.',
    '.ohskkekkkkekkmho.',
    '.omhkkekkkkekkhmo.',
    '.ohsokrkkkkrkomho.',
    '.omhookkkkkkoohmo.',
    '.ohmo.okrrko.ohmo.',
    '.omho..okko..omho.',
    '.ohmo.oqqqqo.ohmo.',
    '.obco..okko..ocbo.',
    '..oooonnnnnnoooo..',
    '...onnnnnnnnnnno..',
  ],
  curly: [
    '....oo.oo.oo......',
    '...ohhohhohmoo....',
    '..ohmhmhmmmmmmo...',
    '.ohmmmhmmmmmsmso..',
    '.ommhmmmmhmmmmmso.',
    'ohmmmmmmmmmmmsmso.',
    'ommhmskkkkkksmmmso',
    'omsmskkkkkkkksmsso',
    'ommskekkkkkkeksmso',
    'osmskekkkkkkeksmso',
    'ommskrkkkkkkrksmso',
    '.osmokkkkkkkkomso.',
    '.ommsokkrrkkosmso.',
    '..osoookkkkooosoo.',
    '...o..oqqqqo..o...',
    '.......okko.......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  bald: [
    '..................',
    '..................',
    '......oooooo......',
    '....oowlllkkoo....',
    '...olwllkkkkkko...',
    '...ollkkkkkkkqo...',
    '..olkkkkkkkkkkqo..',
    '..okkkkkkkkkkkqo..',
    '..okkekkkkkkekqo..',
    '..okkekkkkkkekqo..',
    '..okrkkkkkkkkrqo..',
    '...okkkkkkkkkqo...',
    '...okkkkrrkkkqo...',
    '....ookkkkkkoo....',
    '......oqqqqo......',
    '.......okko.......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  hijab: [
    '..................',
    '.....oooooooo.....',
    '....ohhhhmmmmo....',
    '...ohhmmmmmmmso...',
    '..ohmmmmmmmmmsso..',
    '..ohmmsssssssmso..',
    '..ommskkkkkksmso..',
    '.ohmskkkkkkkksmso.',
    '.ohmskekkkkeksmso.',
    '.ommskekkkkeksmso.',
    '.ommskrkkkkrksmso.',
    '.ommmskkkkkksmmso.',
    '.ommmmskrrksmmsso.',
    '.ohmmmmskkksmmsso.',
    '.ohmmmmmsssmmmsso.',
    '.ommmmmmmmmmmmsso.',
    '..osmmmmmmmmmssoo.',
    '...oossssssssoo...',
  ],
};

const ICON_FACE_BASE = [
  '..................',
  '...oooooooooooo...',
  '..ommmmmmmmmmmmo..',
  '..omskkkkkkkksmo..',
  '..okkkkkkkkkkkko..',
  '..okkeekkkkeekko..',
  '..okkeekkkkeekko..',
  '..okkkkkkkkkkkko..',
  '..okkkkkqqkkkkko..',
];

const ICON_FACIAL: Record<FacialHair, string[]> = {
  none: [
    ...ICON_FACE_BASE,
    '..okrrkkkkkkrrko..',
    '..okkkkkkkkkkkko..',
    '..okkkkrrrrkkkko..',
    '...okkkkkkkkkko...',
    '....okkkkkkkko....',
    '.....oookkooo.....',
    '.......okko.......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  stubble: [
    ...ICON_FACE_BASE,
    '..ogkgkkkkkkgkgo..',
    '..okgkgkgkgkgkgo..',
    '..ogkgkrrrrkgkgo..',
    '...okgkgkgkgkgo...',
    '....ogkgkgkgko....',
    '.....oookkooo.....',
    '.......okko.......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  mustache: [
    ...ICON_FACE_BASE,
    '..okkkohhhhokkko..',
    '..okkohmmmmmhoko..',
    '..okkosmrrmsokko..',
    '...okkokkkkokko...',
    '....okkkkkkkko....',
    '.....oookkooo.....',
    '.......okko.......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnnno..',
  ],
  beard: [
    '..................',
    '...oooooooooooo...',
    '..ommmmmmmmmmmmo..',
    '..omskkkkkkkksmo..',
    '..okkkkkkkkkkkko..',
    '..okkeekkkkeekko..',
    '..okkeekkkkeekko..',
    '..omkkkkkkkkkkmo..',
    '..ommkkkkqqkkmmo..',
    '..ommmohhhhommmo..',
    '..ohmmhmmmmmhmmo..',
    '..ohmmmsrrsmmmso..',
    '..ommhmmmmmmmmso..',
    '...ommmhmmmmsso...',
    '....osmmmmmssso...',
    '.....ossmmsso.....',
    '......oossoo......',
    '........oo........',
  ],
};

const ICON_BUILD: Record<HumanBuild, string[]> = {
  child: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '......oooooo......',
    '.....ommmmmmo.....',
    '.....omkkkkmo.....',
    '.....okekkeko.....',
    '.....okkkkkko.....',
    '......oorroo......',
    '.....onnnnnno.....',
    '....onnnnnnnno....',
    '....oknnnnnnko....',
    '.....onnnnnno.....',
    '.....oddoddo......',
    '.....oooooooo.....',
  ],
  youth: [
    '..................',
    '..................',
    '..................',
    '......oooooo......',
    '.....ommmmmmo.....',
    '.....omkkkkmo.....',
    '.....okekkeko.....',
    '.....okkkkkko.....',
    '......okkkko......',
    '.....onnnnnno.....',
    '....onnnnnnnno....',
    '....onnnnnnnno....',
    '....oknnnnnnko....',
    '.....onnnnnno.....',
    '.....oddooddo.....',
    '.....oddooddo.....',
    '.....oddooddo.....',
    '.....oooooooo.....',
  ],
  adult: [
    '..................',
    '......oooooo......',
    '.....ommmmmmo.....',
    '.....omkkkkmo.....',
    '.....okekkeko.....',
    '.....okkkkkko.....',
    '......okkkko......',
    '....oonnnnnnoo....',
    '...onnnnnnnnnno...',
    '...onnnnnnnnnno...',
    '...onnnnnnnnnno...',
    '...oknnnnnnnnko...',
    '....onnnnnnnno....',
    '.....oddooddo.....',
    '.....oddooddo.....',
    '.....oddooddo.....',
    '.....oddooddo.....',
    '.....oooooooo.....',
  ],
  elder: [
    '..................',
    '......oooo........',
    '.....ogggo........',
    '.....oooooooo.....',
    '....ogggggggo.....',
    '....ogkkkkkgo.....',
    '....okekkekko.....',
    '....okkkkkkko.....',
    '.....okkkkko......',
    '....onnnnnnnoo....',
    '...onnnnnnnnnno...',
    '...onnnnnnnnnnoto.',
    '...onnnnnnnnnkoto.',
    '....onnnnnnnno.to.',
    '.....oddooddo..to.',
    '.....oddooddo..to.',
    '.....oddooddo..to.',
    '.....oooooooo..oo.',
  ],
};

const ICON_OUTFIT: Record<OutfitStyle, string[]> = {
  coat: [
    '..................',
    '..................',
    '.......oooo.......',
    '....ooocffcooo....',
    '...onnnffffnnno...',
    '..onNnnoffonnnno..',
    '..onNnnnonnnnndo..',
    '..onNnnnonnnnndo..',
    '..onNnnnonnnnndo..',
    '..onnndnonnnndno..',
    '..ondodnonndoddo..',
    '..oko.onnnnno.ko..',
    '...o..onnonno.o...',
    '......oddoddo.....',
    '......oooooo......',
    '..................',
    '..................',
    '..................',
  ],
  long_coat: [
    '..................',
    '.......oooo.......',
    '....ooocffcooo....',
    '...onnnffffnnno...',
    '..onNnnoffonnnno..',
    '..onNnnnonnnnndo..',
    '..onNnnnonnnnndo..',
    '..onNnnnonnnnndo..',
    '..onnndnonnnndno..',
    '..ondodnonndoddo..',
    '..oko.onnnnno.ko..',
    '...o.onnnonnno.o..',
    '.....onnnonnno....',
    '....onnnnonnnno...',
    '....onndnondnno...',
    '....oNNNNoNNNNo...',
    '....oooooooooo....',
    '..................',
  ],
  puffer: [
    '..................',
    '..................',
    '......oooooo......',
    '....oonNNNNnoo....',
    '...onNNNNNNNNno...',
    '..onNNNNNoNNNNno..',
    '..oddddddoddddddo.',
    '..onNNNNNoNNNNnno.',
    '..oddddddoddddddo.',
    '..onNNNNNoNNNNnno.',
    '..oddddddoddddddo.',
    '..oko.oNNoNNNo.ko.',
    '...o..oddoddo..o..',
    '......oooooo......',
    '..................',
    '..................',
    '..................',
    '..................',
  ],
};

type IconPalette = Partial<Record<string, string>>;

const ICON_SKIN = SKIN_RAMPS.warm;
const ICON_SLATE = rampFromBase([84, 98, 130]);

function baseIconPalette(): IconPalette {
  return {
    o: OUTLINE,
    l: css(ICON_SKIN.hi),
    k: css(ICON_SKIN.mid),
    q: css(ICON_SKIN.sh),
    w: css(mixRgb(ICON_SKIN.hi, [255, 250, 240], 0.6)),
    e: '#1a1e28',
    r: '#d66c64',
    b: BEAD_GOLD,
    c: BEAD_CREAM,
    n: css(ICON_SLATE.mid),
    d: css(ICON_SLATE.sh),
    N: css(ICON_SLATE.hi),
    t: '#b98a52',
    g: '#c9ccd8',
    f: '#ba3e38',
  };
}

function withHairRamp(pal: IconPalette, ramp: Ramp): IconPalette {
  return { ...pal, h: css(ramp.hi), m: css(ramp.mid), s: css(ramp.sh) };
}

function blitIcon(canvas: HTMLCanvasElement, rows: string[], pal: IconPalette): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const B = 18;
  const buf = document.createElement('canvas');
  buf.width = B;
  buf.height = B;
  const bctx = buf.getContext('2d');
  if (!bctx) return;
  for (let y = 0; y < Math.min(B, rows.length); y++) {
    const row = rows[y];
    for (let x = 0; x < Math.min(B, row.length); x++) {
      const col = pal[row[x]];
      if (!col) continue;
      bctx.fillStyle = col;
      bctx.fillRect(x, y, 1, 1);
    }
  }
  const scale = Math.max(1, Math.floor(Math.min(canvas.width / B, canvas.height / B)));
  const dw = B * scale;
  ctx.drawImage(buf, Math.floor((canvas.width - dw) / 2), Math.floor((canvas.height - dw) / 2), dw, dw);
}

/** Crisp 2x hairstyle tile (hijab is tinted with the scarf color). */
export function renderHairTileIcon(
  canvas: HTMLCanvasElement,
  hair: HairStyle,
  hairColor: HairColor,
  scarf: ScarfColor = 'none',
): void {
  const ramp = hair === 'hijab' ? hijabRamp(scarf, 'natural') : HAIR_RAMPS[hairColor] ?? HAIR_RAMPS.ink;
  const pal = withHairRamp(baseIconPalette(), ramp);
  blitIcon(canvas, ICON_HAIR[hair] ?? ICON_HAIR.short, pal);
}

/** Crisp 2x age / build silhouette tile. */
export function renderBuildTileIcon(canvas: HTMLCanvasElement, build: HumanBuild): void {
  const pal = withHairRamp(baseIconPalette(), HAIR_RAMPS.ink);
  blitIcon(canvas, ICON_BUILD[build] ?? ICON_BUILD.adult, pal);
}

/** Crisp 2x outfit silhouette tile tinted in the chosen coat color. */
export function renderOutfitTileIcon(canvas: HTMLCanvasElement, outfit: OutfitStyle, coat: CoatColor): void {
  const ramp = coatRamp(coat);
  const pal: IconPalette = { ...baseIconPalette(), n: css(ramp.mid), d: css(ramp.sh), N: css(ramp.hi) };
  blitIcon(canvas, ICON_OUTFIT[outfit] ?? ICON_OUTFIT.coat, pal);
}

/** Crisp 2x facial hair tile tinted in the chosen hair color. */
export function renderFacialHairTileIcon(canvas: HTMLCanvasElement, facialHair: FacialHair, hairColor: HairColor): void {
  const ramp = HAIR_RAMPS[hairColor] ?? HAIR_RAMPS.ink;
  const pal = withHairRamp(baseIconPalette(), ramp);
  pal.g = css(mixRgb(ICON_SKIN.mid, ramp.sh, 0.62));
  blitIcon(canvas, ICON_FACIAL[facialHair] ?? ICON_FACIAL.none, pal);
}
