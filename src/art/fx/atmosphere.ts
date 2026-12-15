/**
 * Atmosphere: snow with three depth layers, visible breath and rising steam.
 * All positions are analytic functions of `time` and a seed: no per-frame state, no
 * Math.random, no shared RNG draws, so a capture frame at time t is always identical.
 * Every pixel lands on the integer grid; fades are done by Bayer dropout, not alpha ramps.
 */
import { bayer, fxHash, mulberryLite, type Rgb, rgba, TINTS } from './dither';

// ---------------------------------------------------------------------------
// Snow
// ---------------------------------------------------------------------------

export type SnowLayer = 0 | 1 | 2; // 0 far, 1 mid, 2 near

interface Flake {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  amp: number;
  freq: number;
  phase: number;
  layer: SnowLayer;
}

export interface SnowField {
  readonly seed: number;
  readonly w: number;
  readonly h: number;
  readonly flakes: readonly Flake[];
}

export interface SnowFieldOptions {
  /** Multiplier on flake counts (1 ≈ 64 far + 48 mid + 16 near). */
  density?: number;
  /** Horizontal drift in px/s (negative = toward the left). Default -8. */
  wind?: number;
  w?: number;
  h?: number;
}

const LAYER_STYLE: { rgb: Rgb; a: number; size: number }[] = [
  { rgb: [196, 210, 236], a: 0.42, size: 1 }, // far: dim, cool, slow
  { rgb: [234, 240, 250], a: 0.78, size: 1 }, // mid
  { rgb: [250, 252, 255], a: 0.95, size: 2 }, // near: big, bright, fast
];

export function createSnowField(seed: number, opts: SnowFieldOptions = {}): SnowField {
  const rnd = mulberryLite(seed * 2654435761 + 97);
  const density = opts.density ?? 1;
  const wind = opts.wind ?? -8;
  const w = opts.w ?? 640;
  const h = opts.h ?? 360;
  const flakes: Flake[] = [];
  const spec: [SnowLayer, number, number, number, number][] = [
    // layer, count, vyMin, vyMax, windScale
    [0, 64, 7, 12, 0.45],
    [1, 48, 15, 24, 0.75],
    [2, 16, 32, 46, 1.15],
  ];
  for (const [layer, count, vyMin, vyMax, ws] of spec) {
    const n = Math.round(count * density);
    for (let i = 0; i < n; i++) {
      flakes.push({
        x0: rnd() * (w + 16),
        y0: rnd() * (h + 16),
        vy: vyMin + rnd() * (vyMax - vyMin),
        vx: wind * ws * (0.7 + rnd() * 0.6),
        amp: (layer + 1) * (0.8 + rnd() * 1.6),
        freq: 0.5 + rnd() * 0.9,
        phase: rnd() * Math.PI * 2,
        layer,
      });
    }
  }
  return { seed, w, h, flakes };
}

export interface SnowLight {
  x: number;
  y: number;
  /** Radius (px) in which flakes catch the light. */
  r: number;
  tint?: keyof typeof TINTS;
}

export interface DrawSnowOptions {
  /** 'back' = far + mid (after the backdrop), 'front' = near (after sprites), 'all' = everything. */
  layer: 'back' | 'front' | 'all';
  reducedMotion: boolean;
  /** Only draw flakes inside this rect (e.g. a window). */
  clip?: { x: number; y: number; w: number; h: number };
  /** Never draw flakes inside these polygons (flat [x0,y0,x1,y1,...]): interiors such as the apartment cutaway or the vestibule. */
  exclude?: readonly (readonly number[])[];
  /** Flakes inside these circles pick up the lamp colour. */
  lights?: readonly SnowLight[];
  /** 0..1 fade-in (e.g. leaving the subway). Drops flakes deterministically. */
  amount?: number;
}

/** Even-odd point-in-polygon on a flat [x0,y0,...] list. */
export function pointInPoly(p: readonly number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i];
    const yi = p[i + 1];
    const xj = p[j];
    const yj = p[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inAny(polys: readonly (readonly number[])[], x: number, y: number, size: number): boolean {
  for (const p of polys) {
    if (pointInPoly(p, x, y)) return true;
    if (size > 1 && pointInPoly(p, x + size - 1, y + size - 1)) return true;
  }
  return false;
}

function mod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

/** Draw a snow field at `time`. ~130 fillRects at density 1. */
export function drawSnowField(ctx: CanvasRenderingContext2D, field: SnowField, time: number, opts: DrawSnowOptions): void {
  const t = opts.reducedMotion ? 0 : time;
  const W = field.w + 16;
  const H = field.h + 16;
  const lo = opts.layer === 'front' ? 2 : 0;
  const hi = opts.layer === 'back' ? 1 : 2;
  const amount = opts.amount ?? 1;
  const clip = opts.clip;
  const lights = opts.lights ?? [];
  const exclude = opts.exclude ?? [];
  ctx.save();
  for (let L = lo; L <= hi; L++) {
    const st = LAYER_STYLE[L];
    const base = rgba(st.rgb, st.a);
    ctx.fillStyle = base;
    let i = -1;
    for (const f of field.flakes) {
      if (f.layer !== L) continue;
      i++;
      // Reduced motion: frozen and half as many. Partial amount: stable dropout by index.
      if (opts.reducedMotion && (i & 1)) continue;
      if (amount < 1 && fxHash(i, L, field.seed) >= amount) continue;
      const x = Math.floor(mod(f.x0 + f.vx * t + f.amp * Math.sin(f.freq * t + f.phase), W)) - 8;
      const y = Math.floor(mod(f.y0 + f.vy * t, H)) - 8;
      if (clip && (x < clip.x || y < clip.y || x + st.size > clip.x + clip.w || y + st.size > clip.y + clip.h)) continue;
      if (exclude.length && inAny(exclude, x, y, st.size)) continue;
      let lit: Rgb | null = null;
      for (const lt of lights) {
        const dx = x - lt.x;
        const dy = y - lt.y;
        if (dx * dx + dy * dy < lt.r * lt.r) {
          lit = TINTS[lt.tint ?? 'sodium'];
          break;
        }
      }
      if (lit) {
        ctx.fillStyle = rgba([Math.round((lit[0] + 255) / 2), Math.round((lit[1] + 245) / 2), Math.round((lit[2] + 225) / 2)], Math.min(1, st.a + 0.15));
        ctx.fillRect(x, y, st.size, st.size);
        ctx.fillStyle = base;
      } else {
        ctx.fillRect(x, y, st.size, st.size);
      }
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Breath
// ---------------------------------------------------------------------------

export interface BreathOptions {
  reducedMotion: boolean;
  /** Seconds offset so characters don't breathe in unison. */
  phase?: number;
  /** Breaths per 3.6 s (1 = calm; tired ≈ 1.35; settled ≈ 0.85). */
  rate?: number;
  /** 0..1 how visible (colder = 1). */
  intensity?: number;
}

const BREATH_RGB: Rgb = [232, 238, 248];

/** Puff of breath from the mouth at (x, y), drifting toward dirX. Nothing with reduced motion. */
export function drawBreath(ctx: CanvasRenderingContext2D, x: number, y: number, dirX: number, time: number, opts: BreathOptions): void {
  if (opts.reducedMotion) return;
  const rate = Math.max(0.3, opts.rate ?? 1);
  const period = 3.6 / rate;
  const exhale = Math.min(period * 0.55, 1.5);
  const c = mod(time + (opts.phase ?? 0), period);
  if (c > exhale) return;
  const p = c / exhale;
  const I = opts.intensity ?? 1;
  const dir = dirX >= 0 ? 1 : -1;
  const ease = 1 - (1 - p) * (1 - p);
  ctx.save();
  ctx.fillStyle = rgba(BREATH_RGB, 0.72 * I);
  // Main puff plus a smaller trailing one; both grow and dissolve.
  const puffs: [number, number, number][] = [
    [x + dir * (2 + 9 * ease), y - 1 - 4 * p, 1 + 3.2 * p],
    [x + dir * (1 + 4 * ease), y - 2 * p, 0.6 + 1.8 * p],
  ];
  const level = 15 * Math.pow(1 - p, 1.1);
  for (const [cxf, cyf, r] of puffs) {
    const cx = Math.round(cxf);
    const cy = Math.round(cyf);
    const R = Math.ceil(r);
    const ry = Math.max(0.8, r * 0.7);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d = (dx * dx) / (r * r + 0.01) + (dy * dy) / (ry * ry);
        if (d > 1) continue;
        const px = cx + dx;
        const py = cy + dy;
        if (bayer(px, py) < level * (1 - d * 0.55)) ctx.fillRect(px, py, 1, 1);
      }
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Steam
// ---------------------------------------------------------------------------

export interface SteamOptions {
  reducedMotion: boolean;
  /** Spread of the wisps at the base (px). Default 6. */
  width?: number;
  /** Rise height (px). Default 18. */
  height?: number;
  /** Number of wisps. Default 3. */
  density?: number;
  /** Lean when someone blows on it (-1..1). */
  blowDx?: number;
  seed?: number;
  tint?: 'warm' | 'cool';
  /** Overall opacity of a steam pixel. Default 0.62. */
  alpha?: number;
  /** Wind lean at the top of the column (px, negative = left). Default 0. */
  drift?: number;
}

/**
 * Rising steam: thin sinuous wisps that widen, lean with the air and dissolve by dither
 * as they climb; density pulses travel upward so it reads as rising, not as dots.
 * Reduced motion draws one still pose.
 */
export function drawSteam(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, opts: SteamOptions): void {
  const t = opts.reducedMotion ? 0 : time;
  const width = opts.width ?? 6;
  const height = Math.max(4, Math.round(opts.height ?? 18));
  const n = Math.max(1, Math.round(opts.density ?? 3));
  const seed = opts.seed ?? 1;
  const blow = opts.blowDx ?? 0;
  const wind = opts.drift ?? 0;
  const rgb: Rgb = opts.tint === 'cool' ? [226, 234, 246] : [255, 248, 236];
  const bx = Math.round(x);
  const by = Math.round(y);
  ctx.save();
  ctx.fillStyle = rgba(rgb, opts.alpha ?? 0.62);
  for (let w = 0; w < n; w++) {
    const ph = fxHash(seed, w) * Math.PI * 2;
    const speed = 1.3 + fxHash(w, seed + 5) * 0.7;
    const off = n === 1 ? 0 : (w - (n - 1) / 2) * (width / n);
    const drift = (fxHash(seed + 9, w) - 0.5) * 3 + wind;
    // Each wisp has its own height so the column never reads as a symmetric shape.
    const hw = Math.max(4, Math.round(height * (0.55 + 0.45 * fxHash(seed + 3, w))));
    for (let k = 0; k < hw; k++) {
      const u = k / hw;
      const amp = 0.5 + u * width * 0.32;
      const sx = off + amp * Math.sin(k * 0.3 - t * speed * 2.1 + ph) + blow * k * 0.7 + u * u * drift;
      const m = 0.5 + 0.5 * Math.sin(k * 0.45 - t * speed * 3.2 + ph * 1.7);
      const level = 16 * Math.pow(1 - u, 0.85) * (0.3 + 0.7 * m);
      const wpx = 1 + Math.floor(u * 2.4);
      const px0 = bx + Math.round(sx) - (wpx >> 1);
      const py = by - k;
      for (let j = 0; j < wpx; j++) {
        if (bayer(px0 + j, py) < level) ctx.fillRect(px0 + j, py, 1, 1);
      }
    }
  }
  ctx.restore();
}
