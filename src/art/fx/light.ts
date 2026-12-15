/**
 * Light: floor pools, lamp halos, window glow, faint volumetric cones and wet-pavement
 * reflections. Every falloff is a cached stepped+dithered sprite drawn additively at an
 * integer position. No pulsing or shimmer on steady lights: real lamps don't breathe.
 */
import { falloffSprite, type FxTint, fxHash, type Rgb, rgba, TINTS } from './dither';

export type { FxTint } from './dither';

export interface LightOptions {
  tint?: FxTint;
  /** 0..1, quantised to 8 steps so the sprite cache stays small. */
  intensity?: number;
  /** Discrete brightness steps (default 4). */
  bands?: number;
  /** Fraction of each band that is dithered into the next (pools default 0.4; higher = softer rim). */
  ditherWidth?: number;
}

function q(v: number, steps = 8): number {
  return Math.round(Math.max(0, Math.min(1, v)) * steps) / steps;
}

/** Elliptical floor pool under a lamp or window. Draw after the grade, before sprites standing in it. */
export function drawLightPool(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, opts: LightOptions = {}): void {
  const I = q(opts.intensity ?? 1);
  if (I <= 0) return;
  const tint = opts.tint ?? 'sodium';
  const bands = opts.bands ?? 4;
  const RX = Math.max(2, Math.round(rx));
  const RY = Math.max(1, Math.round(ry));
  const ox = Math.round(x) - RX;
  const oy = Math.round(y) - RY;
  const dw = opts.ditherWidth ?? 0.4;
  const spr = falloffSprite(`pool|${RX}|${RY}|${tint}|${I}|${bands}|${dw}`, {
    w: RX * 2 + 1,
    h: RY * 2 + 1,
    dist: (px, py) => {
      const dx = (px - RX) / RX;
      const dy = (py - RY) / RY;
      return Math.sqrt(dx * dx + dy * dy);
    },
    rgb: TINTS[tint],
    maxAlpha: 0.95 * I,
    bands,
    ditherWidth: dw,
    phaseX: ox,
    phaseY: oy,
    gamma: 1.25,
  });
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(spr as CanvasImageSource, ox, oy);
  ctx.restore();
}

/** Steady lamp head: stepped halo + hot pixel core. Replaces drawStreetlightCore's pulsing look. */
export function drawLampHalo(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, opts: LightOptions = {}): void {
  const I = q(opts.intensity ?? 1);
  const lx = Math.round(x);
  const ly = Math.round(y);
  if (I <= 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(130, 152, 190, 0.5)';
    ctx.fillRect(lx - 1, ly - 1, 3, 3);
    ctx.restore();
    return;
  }
  const tint = opts.tint ?? 'sodium';
  const R = Math.max(3, Math.round(r));
  const ox = lx - R;
  const oy = ly - R;
  const spr = falloffSprite(`halo|${R}|${tint}|${I}`, {
    w: R * 2 + 1,
    h: R * 2 + 1,
    dist: (px, py) => Math.hypot(px - R, py - R) / R,
    rgb: TINTS[tint],
    maxAlpha: 0.5 * I,
    bands: opts.bands ?? 3,
    // Full-band ordered dither: no band edge reads as a ring, even at 2×.
    ditherWidth: 1,
    phaseX: ox,
    phaseY: oy,
    gamma: 2.2,
  });
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(spr as CanvasImageSource, ox, oy);
  ctx.globalCompositeOperation = 'source-over';
  const t = TINTS[tint];
  ctx.fillStyle = rgba([Math.min(255, t[0]), Math.min(255, t[1] + 20), Math.min(255, t[2] + 40)] as Rgb, 0.9 * I);
  ctx.fillRect(lx - 2, ly - 1, 5, 3);
  ctx.fillRect(lx - 1, ly - 2, 3, 5);
  ctx.fillStyle = `rgba(255, 252, 236, ${I.toFixed(3)})`;
  ctx.fillRect(lx - 1, ly - 1, 3, 3);
  ctx.restore();
}

export interface WindowGlowOptions extends LightOptions {
  /** How far (px) the glow spills past the window frame. Default 10. */
  spill?: number;
  /** Extra glow inside the pane (0..1). Default 0.35. */
  pane?: number;
}

/** Lit window: soft fill on the pane and a stepped, dithered spill onto wall and snow. */
export function drawWindowGlow(ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }, opts: WindowGlowOptions = {}): void {
  const I = q(opts.intensity ?? 1);
  if (I <= 0) return;
  const tint = opts.tint ?? 'amber';
  const S = Math.max(2, Math.round(opts.spill ?? 10));
  const rx = Math.round(rect.x);
  const ry = Math.round(rect.y);
  const rw = Math.max(1, Math.round(rect.w));
  const rh = Math.max(1, Math.round(rect.h));
  const ox = rx - S;
  const oy = ry - S;
  const spr = falloffSprite(`win|${rw}|${rh}|${S}|${tint}|${I}`, {
    w: rw + S * 2,
    h: rh + S * 2,
    dist: (px, py) => {
      const dx = Math.max(S - px, 0, px - (S + rw - 1));
      const dy = Math.max(S - py, 0, py - (S + rh - 1));
      return Math.hypot(dx, dy) / S;
    },
    rgb: TINTS[tint],
    maxAlpha: 0.32 * I,
    bands: opts.bands ?? 3,
    ditherWidth: 0.55,
    phaseX: ox,
    phaseY: oy,
  });
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(spr as CanvasImageSource, ox, oy);
  const pane = opts.pane ?? 0.35;
  if (pane > 0) {
    ctx.fillStyle = rgba(TINTS[tint], 0.18 * pane * I);
    ctx.fillRect(rx, ry, rw, rh);
  }
  ctx.restore();
}

/**
 * Faint light cone from a lamp head down to its pool: stepped rows, sparse Bayer dither,
 * reads as lit air/snow, not as a shape.
 */
export function drawLightCone(
  ctx: CanvasRenderingContext2D,
  lampX: number,
  lampY: number,
  poolX: number,
  poolY: number,
  halfWidth: number,
  opts: LightOptions = {},
): void {
  const I = q(opts.intensity ?? 1);
  if (I <= 0) return;
  const tint = TINTS[opts.tint ?? 'sodium'];
  const x0 = Math.round(lampX);
  const y0 = Math.round(lampY) + 2;
  const x1 = Math.round(poolX);
  const y1 = Math.round(poolY);
  const rows = y1 - y0;
  if (rows <= 2) return;
  const HW = Math.round(halfWidth);
  const left = Math.min(x0, x1) - HW - 1;
  const right = Math.max(x0, x1) + HW + 1;
  // Stepped trapezoid of lit air: 3 hard steps, Bayer only on the seams.
  const spr = falloffSprite(`cone|${x0}|${y0}|${x1}|${y1}|${HW}|${opts.tint ?? 'sodium'}|${I}`, {
    w: right - left + 1,
    h: rows,
    dist: (px, py) => {
      const t = py / rows;
      const cx = x0 + (x1 - x0) * t - left;
      const hw = 2 + (HW - 2) * t;
      return Math.max(Math.abs(px - cx) / (hw + 0.5), 0.15 + t * 0.75);
    },
    rgb: tint,
    maxAlpha: 0.26 * I,
    bands: 3,
    ditherWidth: 0.35,
    phaseX: left,
    phaseY: y0,
  });
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(spr as CanvasImageSource, left, y0);
  ctx.restore();
}

export interface ReflectionOptions {
  tint?: FxTint;
  intensity?: number;
  /** Half width of the streak at the top. Default 3. */
  halfWidth?: number;
  time?: number;
  reducedMotion?: boolean;
}

/**
 * Broken, interlaced streak under a light on wet pavement. The ripple is stepped at
 * 6 fps (not per frame) and frozen with reduced motion.
 */
export function drawLightReflection(ctx: CanvasRenderingContext2D, x: number, axisY: number, len: number, opts: ReflectionOptions = {}): void {
  const I = q(opts.intensity ?? 1);
  if (I <= 0 || len < 2) return;
  const tint = TINTS[opts.tint ?? 'sodium'];
  const hw0 = opts.halfWidth ?? 3;
  const tick = opts.reducedMotion ? 0 : Math.floor((opts.time ?? 0) * 6);
  const bx = Math.round(x);
  const by = Math.round(axisY);
  const L = Math.round(len);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < L; i += 2) {
    const t = i / L;
    const a = Math.round((1 - t) * 4) / 4; // 4 hard alpha steps
    if (a <= 0) continue;
    const jitter = Math.round((fxHash(bx, i, tick) - 0.5) * (1 + t * 3));
    const hw = Math.max(0, Math.round(hw0 * (1 - t * 0.6) + (fxHash(i, bx, tick + 7) - 0.5) * 2));
    // Gaps: drop some rows entirely for the broken-water look.
    if (fxHash(bx + 3, i, tick) < 0.18 + t * 0.35) continue;
    ctx.fillStyle = rgba(tint, 0.25 * a * I); // director cap: ≤ 25% alpha
    ctx.fillRect(bx - hw + jitter, by + i, hw * 2 + 1, 1);
  }
  ctx.restore();
}

export interface SpriteReflectionOptions {
  /** Starting alpha at the feet. Default 0.28. */
  alpha?: number;
  /** How many source rows (from the feet up) are reflected. Default 60% of the sprite. */
  rows?: number;
  flipX?: boolean;
  /** Source rect inside a sheet (defaults to the whole image). */
  sx?: number;
  sy?: number;
  sw?: number;
  sh?: number;
}

/**
 * Upside-down, row-skipped reflection of a sprite on wet ground, anchored at its feet
 * (x = centre, footY = bottom). Every other row is dropped and alpha falls in 3 steps.
 */
export function drawSpriteReflection(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource & { width: number; height: number },
  x: number,
  footY: number,
  opts: SpriteReflectionOptions = {},
): void {
  const sx = opts.sx ?? 0;
  const sy = opts.sy ?? 0;
  const sw = opts.sw ?? img.width;
  const sh = opts.sh ?? img.height;
  const rows = Math.min(sh, Math.round(opts.rows ?? sh * 0.6));
  const a0 = opts.alpha ?? 0.28;
  const dx = Math.round(x - sw / 2);
  const fy = Math.round(footY);
  ctx.save();
  if (opts.flipX) {
    ctx.translate(dx * 2 + sw, 0);
    ctx.scale(-1, 1);
  }
  for (let r = 0; r < rows; r += 2) {
    const a = a0 * (Math.ceil((1 - r / rows) * 3) / 3);
    if (a <= 0.01) continue;
    ctx.globalAlpha = a;
    ctx.drawImage(img, sx, sy + sh - 1 - r, sw, 1, dx, fy + r, sw, 1);
  }
  ctx.restore();
}
