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

// ---------------------------------------------------------------------------
// Geometry-adhering isometric lighting primitives
// ---------------------------------------------------------------------------

/** Trace a flat [x0, y0, x1, y1, ...] polygon path onto ctx. */
export function tracePoly(ctx: CanvasRenderingContext2D, poly: readonly number[]): void {
  if (poly.length < 6) return;
  ctx.beginPath();
  ctx.moveTo(poly[0], poly[1]);
  for (let i = 2; i < poly.length; i += 2) ctx.lineTo(poly[i], poly[i + 1]);
  ctx.closePath();
}

export interface IsoLightPoolOptions extends LightOptions {
  /**
   * Isometric ground slope |dy/dx| (default 0.5 for exact 2:1 isometric).
   * The SE ground axis runs along (1, +slope) and the NE ground axis along (1, -slope).
   */
  slope?: number;
  /** Optional world-space polygon [x0,y0,...] to clip the pool strictly to a ground plane. */
  clipPoly?: readonly number[];
  /** Peak alpha of the brightest band (default 0.85). */
  maxAlpha?: number;
  /** Falloff curve exponent (default 1.3). */
  gamma?: number;
}

/**
 * Stepped, Bayer-dithered light pool aligned to the 2:1 isometric ground plane.
 * `rSE` is the half-length (in screen X px) along the SE axis `(1, +slope)`;
 * `rNE` is the half-length (in screen X px) along the NE axis `(1, -slope)`.
 * Always pass `clipPoly` for sidewalks, roads, stoops, or floors so light never climbs walls or curbs.
 */
export function drawIsoLightPool(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rSE: number,
  rNE: number,
  opts: IsoLightPoolOptions = {},
): void {
  const I = q(opts.intensity ?? 1, 16);
  if (I <= 0) return;
  const tint = opts.tint ?? 'sodium';
  const bands = opts.bands ?? 4;
  const dw = opts.ditherWidth ?? 0.5;
  const slope = Math.max(0.2, Math.min(1, opts.slope ?? 0.5));
  const R1 = Math.max(3, Math.round(rSE));
  const R2 = Math.max(3, Math.round(rNE));
  const maxAlpha = opts.maxAlpha ?? 0.85;
  const gamma = opts.gamma ?? 1.3;

  // Tight bounding box of the isometric ground ellipse
  const halfW = Math.ceil(Math.hypot(R1, R2)) + 1;
  const halfH = Math.ceil(slope * Math.hypot(R1, R2)) + 1;
  const cx = Math.round(x);
  const cy = Math.round(y);
  const ox = cx - halfW;
  const oy = cy - halfH;
  const invSlope = 1 / slope;
  const sKey = Math.round(slope * 100);
  const aKey = Math.round(maxAlpha * 100);
  const gKey = Math.round(gamma * 100);

  const spr = falloffSprite(`isopool|${R1}|${R2}|${sKey}|${tint}|${I}|${bands}|${dw}|${aKey}|${gKey}`, {
    w: halfW * 2 + 1,
    h: halfH * 2 + 1,
    dist: (px, py) => {
      const dx = px - halfW;
      const dy = py - halfH;
      const u = (dx + dy * invSlope) * 0.5;
      const v = (dx - dy * invSlope) * 0.5;
      return Math.hypot(u / R1, v / R2);
    },
    rgb: TINTS[tint],
    maxAlpha: maxAlpha * I,
    bands,
    ditherWidth: dw,
    phaseX: ox,
    phaseY: oy,
    gamma,
  });

  ctx.save();
  if (opts.clipPoly && opts.clipPoly.length >= 6) {
    tracePoly(ctx, opts.clipPoly);
    ctx.clip();
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(spr as CanvasImageSource, ox, oy);
  ctx.restore();
}

function pointInFlatPoly(poly: readonly number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

function distToFlatPolyEdge(poly: readonly number[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const ax = poly[j];
    const ay = poly[j + 1];
    const dx = poly[i] - ax;
    const dy = poly[i + 1] - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
    if (d < best) best = d;
  }
  return best;
}

export interface QuadWindowGlowOptions extends LightOptions {
  /** Tight frame/mullion spill (px) outside the glass polygon. Default 3 (never bleeds onto awnings/walls). */
  spill?: number;
  /** Additive glow inside the glass pane itself (0..1). Default 0.32. */
  pane?: number;
  /** Optional clip polygon to keep spill off overhanging awnings or dark trims. */
  clipPoly?: readonly number[];
}

/**
 * Geometry-adhering lit window glow for slanted isometric window polygons (4+ vertices).
 * Replaces axis-aligned `drawWindowGlow` rectangles so glowing corners never bleed across
 * awnings, cornices, or brickwork.
 */
export function drawQuadWindowGlow(
  ctx: CanvasRenderingContext2D,
  poly: readonly number[],
  opts: QuadWindowGlowOptions = {},
): void {
  const I = q(opts.intensity ?? 1, 16);
  if (I <= 0 || poly.length < 6) return;
  const tint = opts.tint ?? 'amber';
  const S = Math.max(0, Math.round(opts.spill ?? 3));
  const pane = opts.pane ?? 0.32;
  const bands = opts.bands ?? 3;
  const dw = opts.ditherWidth ?? 0.6;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    if (poly[i] < minX) minX = poly[i];
    if (poly[i] > maxX) maxX = poly[i];
    if (poly[i + 1] < minY) minY = poly[i + 1];
    if (poly[i + 1] > maxY) maxY = poly[i + 1];
  }
  const ox = Math.floor(minX) - S;
  const oy = Math.floor(minY) - S;
  const w = Math.ceil(maxX) + S - ox + 1;
  const h = Math.ceil(maxY) + S - oy + 1;
  if (w <= 0 || h <= 0) return;

  ctx.save();
  if (opts.clipPoly && opts.clipPoly.length >= 6) {
    tracePoly(ctx, opts.clipPoly);
    ctx.clip();
  }
  ctx.globalCompositeOperation = 'lighter';

  if (S > 0) {
    const rel: number[] = new Array(poly.length);
    for (let i = 0; i < poly.length; i += 2) {
      rel[i] = poly[i] - ox;
      rel[i + 1] = poly[i + 1] - oy;
    }
    const polyKey = rel.map((v) => Math.round(v)).join(',');
    const spr = falloffSprite(`qwin|${polyKey}|${S}|${tint}|${I}|${bands}|${dw}`, {
      w,
      h,
      dist: (px, py) => {
        if (pointInFlatPoly(rel, px + 0.5, py + 0.5)) return 0;
        return distToFlatPolyEdge(rel, px + 0.5, py + 0.5) / S;
      },
      rgb: TINTS[tint],
      maxAlpha: 0.28 * I,
      bands,
      ditherWidth: dw,
      phaseX: ox,
      phaseY: oy,
      gamma: 1.5,
    });
    ctx.drawImage(spr as CanvasImageSource, ox, oy);
  }

  if (pane > 0) {
    tracePoly(ctx, poly);
    ctx.fillStyle = rgba(TINTS[tint], 0.22 * pane * I);
    ctx.fill();
  }
  ctx.restore();
}

export interface IsoQuadBeamOptions extends LightOptions {
  /** Peak alpha near the source edge (0..1, default 0.34). */
  maxAlpha?: number;
  /** Falloff curve exponent along the beam length (default 1.35). */
  gamma?: number;
  /** Softness of the two side edges as a fraction of half-width (0..0.5, default 0.22). */
  sideSoftness?: number;
  /** Optional world-space polygon to clip the beam strictly to the ground plane. */
  clipPoly?: readonly number[];
}

/**
 * Directional stepped+dithered light quad (parallelogram or trapezoid) laid flat on a ground plane:
 * source edge `(x0,y0)-(x1,y1)` -> far edge `(x3,y3)-(x2,y2)`.
 * Used for subway train window sweeps, taxi headlight beams, and doorway light spills.
 */
export function drawIsoQuadBeam(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  opts: IsoQuadBeamOptions = {},
): void {
  const I = q(opts.intensity ?? 1, 16);
  if (I <= 0) return;
  const tint = opts.tint ?? 'amber';
  const bands = opts.bands ?? 4;
  const dw = opts.ditherWidth ?? 0.55;
  const maxAlpha = opts.maxAlpha ?? 0.34;
  const gamma = opts.gamma ?? 1.35;
  const sideSoft = Math.max(0.05, Math.min(0.49, opts.sideSoftness ?? 0.22));

  // Snap vertices to integer pixel coordinates for crisp pixel-art & exact sprite cache keys.
  const ix0 = Math.round(x0);
  const iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const ix2 = Math.round(x2);
  const iy2 = Math.round(y2);
  const ix3 = Math.round(x3);
  const iy3 = Math.round(y3);

  // Source midpoint -> far midpoint defines longitudinal axis; source/far half-vectors define lateral span.
  const sMx = (ix0 + ix1) * 0.5;
  const sMy = (iy0 + iy1) * 0.5;
  const fMx = (ix3 + ix2) * 0.5;
  const fMy = (iy3 + iy2) * 0.5;
  const lx = fMx - sMx;
  const ly = fMy - sMy;
  const len2 = lx * lx + ly * ly;
  if (len2 < 4) return;
  const len = Math.sqrt(len2);
  const ux = lx / len;
  const uy = ly / len;
  // Perpendicular to beam centerline in screen space
  const nx = -uy;
  const ny = ux;

  // Signed lateral projection at (ix1, iy1) so shear handles either winding order cleanly
  const lat1 = (ix1 - sMx) * nx + (iy1 - sMy) * ny;
  const hw0 = Math.max(1, Math.abs(lat1));
  const hw1 = Math.max(1, Math.abs((ix2 - fMx) * nx + (iy2 - fMy) * ny));
  const shear0 = Math.abs(lat1) > 0.5 ? ((ix1 - sMx) * ux + (iy1 - sMy) * uy) / lat1 : 0;

  const minX = Math.min(ix0, ix1, ix2, ix3) - 1;
  const minY = Math.min(iy0, iy1, iy2, iy3) - 1;
  const maxX = Math.max(ix0, ix1, ix2, ix3) + 1;
  const maxY = Math.max(iy0, iy1, iy2, iy3) + 1;
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  if (w <= 1 || h <= 1 || w > 520 || h > 360) return;

  // Cache by shape geometry (translation-invariant!) so moving trains & cabs hit the sprite cache!
  const q1x = ix1 - ix0;
  const q1y = iy1 - iy0;
  const q2x = ix2 - ix0;
  const q2y = iy2 - iy0;
  const q3x = ix3 - ix0;
  const q3y = iy3 - iy0;
  const aKey = Math.round(maxAlpha * 100);
  const gKey = Math.round(gamma * 100);
  const ssKey = Math.round(sideSoft * 100);
  const rsMx = sMx - minX;
  const rsMy = sMy - minY;
  const relPoly = [ix0 - minX, iy0 - minY, ix1 - minX, iy1 - minY, ix2 - minX, iy2 - minY, ix3 - minX, iy3 - minY];

  const spr = falloffSprite(`qbeam|${q1x},${q1y},${q2x},${q2y},${q3x},${q3y}|${tint}|${I}|${bands}|${dw}|${aKey}|${gKey}|${ssKey}`, {
    w,
    h,
    dist: (px, py) => {
      if (!pointInFlatPoly(relPoly, px + 0.5, py + 0.5)) return 1;
      const dx = px + 0.5 - rsMx;
      const dy = py + 0.5 - rsMy;
      const lat = dx * nx + dy * ny;
      const along = dx * ux + dy * uy - lat * shear0;
      const t = Math.max(0, Math.min(1, along / len));
      const hw = hw0 + (hw1 - hw0) * t;
      const latFrac = Math.abs(lat) / Math.max(1, hw);
      const sideFade = latFrac > 1 - sideSoft ? (latFrac - (1 - sideSoft)) / sideSoft : 0;
      return Math.max(t, sideFade);
    },
    rgb: TINTS[tint],
    maxAlpha: maxAlpha * I,
    bands,
    ditherWidth: dw,
    phaseX: minX,
    phaseY: minY,
    gamma,
  });

  ctx.save();
  if (opts.clipPoly && opts.clipPoly.length >= 6) {
    tracePoly(ctx, opts.clipPoly);
    ctx.clip();
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(spr as CanvasImageSource, minX, minY);
  ctx.restore();
}

export interface ClippedLightConeOptions extends LightOptions {
  /** Optional world-space clip polygon so the cone never bleeds past roof/floor/walls. */
  clipPoly?: readonly number[];
  /** Peak alpha of the cone (default 0.16 — keep cones whisper-subtle). */
  maxAlpha?: number;
}

/** Subtle volumetric light cone with optional polygon clip. */
export function drawClippedLightCone(
  ctx: CanvasRenderingContext2D,
  lampX: number,
  lampY: number,
  poolX: number,
  poolY: number,
  halfWidth: number,
  opts: ClippedLightConeOptions = {},
): void {
  const I = q(opts.intensity ?? 1, 16);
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
  const maxAlpha = opts.maxAlpha ?? 0.16;
  const aKey = Math.round(maxAlpha * 100);
  const spr = falloffSprite(`ccone|${x1 - x0}|${rows}|${HW}|${opts.tint ?? 'sodium'}|${I}|${aKey}`, {
    w: right - left + 1,
    h: rows,
    dist: (px, py) => {
      const t = py / rows;
      const cx = x0 + (x1 - x0) * t - left;
      const hw = 2 + (HW - 2) * t;
      return Math.max(Math.abs(px - cx) / (hw + 0.5), 0.12 + t * 0.82);
    },
    rgb: tint,
    maxAlpha: maxAlpha * I,
    bands: opts.bands ?? 3,
    ditherWidth: opts.ditherWidth ?? 0.55,
    phaseX: left,
    phaseY: y0,
    gamma: 1.4,
  });
  ctx.save();
  if (opts.clipPoly && opts.clipPoly.length >= 6) {
    tracePoly(ctx, opts.clipPoly);
    ctx.clip();
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(spr as CanvasImageSource, left, y0);
  ctx.restore();
}
