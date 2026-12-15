/**
 * Shared pixel-art primitives for the fx layer: a world-anchored 4×4 Bayer matrix,
 * cached dither patterns, a stepped-and-dithered falloff sprite builder, tints and a
 * stateless hash. Everything here is built once and cached; nothing reads back the
 * frame buffer.
 */

/** 4×4 ordered-dither (Bayer) thresholds, 0..15. */
export const BAYER4: readonly number[] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Bayer threshold at a world pixel, 0..15 (anchored to world coordinates so dither never crawls). */
export function bayer(x: number, y: number): number {
  return BAYER4[((y & 3) << 2) | (x & 3)];
}

/** Stateless 2D integer hash → [0, 1). Same inputs, same output, every run. */
export function fxHash(x: number, y: number, seed = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export type Rgb = readonly [number, number, number];

/** mulberry32, local copy (avoids a circular import with pixelHelpers). Used only at build time. */
export function mulberryLite(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type FxTint = 'sodium' | 'amber' | 'cream' | 'cold' | 'red' | 'green';

export const TINTS: Record<FxTint, Rgb> = {
  sodium: [255, 186, 92], // NYC sodium/streetlamp
  amber: [255, 206, 128], // tungsten window / pendant
  cream: [255, 240, 212], // headlights, warm-white bulbs
  cold: [168, 196, 255], // moonlit snow / fluorescent
  red: [236, 92, 78], // tail lights, Christmas bulbs
  green: [150, 236, 170], // subway signal / exit sign
};

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export type FxCanvas = HTMLCanvasElement | OffscreenCanvas;

function ctx2d(c: FxCanvas): CanvasRenderingContext2D {
  return c.getContext('2d') as CanvasRenderingContext2D;
}

const patternCache = new Map<string, CanvasPattern>();

/**
 * A repeating 4×4 pattern where `level` of 16 cells are filled with `css` colour.
 * Pattern space is the context's user space, so with an identity transform the dither
 * is locked to the world grid.
 */
export function ditherPattern(ctx: CanvasRenderingContext2D, css: string, level: number): CanvasPattern | string {
  const L = Math.max(0, Math.min(16, Math.round(level)));
  if (L >= 16) return css;
  const key = `${css}|${L}`;
  let p = patternCache.get(key);
  if (p) return p;
  const c = makeCanvas(4, 4);
  const g = ctx2d(c);
  g.fillStyle = css;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (bayer(x, y) < L) g.fillRect(x, y, 1, 1);
  p = ctx.createPattern(c as CanvasImageSource, 'repeat') as CanvasPattern;
  patternCache.set(key, p);
  return p;
}

export interface FalloffSpec {
  w: number;
  h: number;
  /** 0 at full strength, ≥1 outside. Called once per pixel at build time only. */
  dist: (x: number, y: number) => number;
  rgb: Rgb;
  /** Alpha of the brightest band (0..1). */
  maxAlpha: number;
  /** Number of discrete brightness steps. */
  bands: number;
  /** Fraction (0..1) of each band, at its outer edge, that is Bayer-dithered into the next band. */
  ditherWidth: number;
  /** World x/y of the sprite's top-left, mod 4, so the dither is world-anchored. */
  phaseX: number;
  phaseY: number;
  /** Falloff curve exponent (>1 tightens the hot core). */
  gamma?: number;
}

const spriteCache = new Map<string, FxCanvas>();
let spriteBuildMs = 0;

/** Total milliseconds spent building cached sprites so far (one-off cost, reported by the lab). */
export function fxSpriteBuildMs(): number {
  return spriteBuildMs;
}

/**
 * Build (once) a sprite whose alpha falls off in `bands` hard steps with a dithered seam
 * between steps, the classic pixel-art light pool. Uses ImageData on a small offscreen
 * canvas at build time only; drawing is a single drawImage.
 */
export function falloffSprite(key: string, spec: FalloffSpec): FxCanvas {
  const full = `${key}|${spec.phaseX & 3},${spec.phaseY & 3}`;
  const hit = spriteCache.get(full);
  if (hit) return hit;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const { w, h, rgb, maxAlpha, bands, ditherWidth } = spec;
  const gamma = spec.gamma ?? 1;
  const c = makeCanvas(Math.max(1, w), Math.max(1, h));
  const g = ctx2d(c);
  const img = g.createImageData(Math.max(1, w), Math.max(1, h));
  const d = img.data;
  const dw = Math.max(0.001, Math.min(1, ditherWidth));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = spec.dist(x, y);
      if (r >= 1) continue;
      const s = Math.pow(1 - Math.max(0, r), gamma) * bands; // 0..bands
      let step = Math.floor(s);
      const frac = s - step;
      // Dither only across the outer `dw` part of each band (stepped look, soft seam).
      const t = (frac - (1 - dw)) / dw;
      if (t > 0 && t * 16 > bayer(x + spec.phaseX, y + spec.phaseY)) step += 1;
      if (step <= 0) continue;
      const a = Math.min(1, (Math.min(step, bands) / bands) * maxAlpha);
      const i = (y * w + x) * 4;
      d[i] = rgb[0];
      d[i + 1] = rgb[1];
      d[i + 2] = rgb[2];
      d[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  spriteCache.set(full, c);
  if (typeof performance !== 'undefined') spriteBuildMs += performance.now() - t0;
  return c;
}

/** Build (once) an arbitrary sprite with a painter callback; cached by key. */
export function cachedSprite(key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): FxCanvas {
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const c = makeCanvas(Math.max(1, w), Math.max(1, h));
  paint(ctx2d(c));
  spriteCache.set(key, c);
  if (typeof performance !== 'undefined') spriteBuildMs += performance.now() - t0;
  return c;
}

/** Stepped quantisation of a 0..1 value into `steps` levels (no smooth ramps). */
export function stepped(v: number, steps: number): number {
  return Math.round(Math.max(0, Math.min(1, v)) * steps) / steps;
}

export function rgba(rgb: Rgb, a: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
