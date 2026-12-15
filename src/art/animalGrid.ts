/**
 * Shared pixel-art grid, chibi/kawaii facial & cozy scarf primitives, and
 * palette utilities for The Way Home's 14 adorable animal companions.
 */
import type { Species } from '../engine/types';

export type AnimalSpecies = Exclude<Species, 'human'>;

/** Anchor points (local right-facing space, origin = feet centre) for gear. */
export interface AnimalRig {
  /** Centre x of the top of the head, where hats sit. */
  headX: number;
  /** Top row of the head (hat brim sits on y..y+3). */
  headY: number;
  /** Midpoint between the eyes (glasses span eyeX-4..eyeX+4). */
  eyeX: number;
  /** Eye row (glasses span eyeY-1..eyeY+1). */
  eyeY: number;
  neckX: number;
  neckY: number;
  /** Top-left of a mini backpack (5x6) resting on the back. */
  backX: number;
  backY: number;
  /** Paw / beak / snout hold spot for carry props. */
  handX: number;
  handY: number;
  /** Highest silhouette pixel (ears, tufts), for emote badges. */
  topY: number;
  shadowRx: number;
  mini: boolean;
}

export type RGB = readonly [number, number, number];
export type Palette = Record<string, RGB>;

export const COMMON: Palette = {
  o: [22, 26, 36], // #161a24 crisp outline
  k: [26, 20, 30], // warm espresso-black glossy eye pupil
  K: [64, 40, 48], // warm cocoa-plum tiny smile / nose / detail accent
  w: [255, 250, 240], // soft warm cream highlight
  W: [255, 255, 255], // crisp bright starlight eye catchlight
  R: [252, 148, 168], // rosy pink cheek blush
  H: [255, 194, 200], // soft pastel peach-pink blush / inner ear highlight
  x: [240, 234, 224], // whiskers
};

/** Mirrors COAT_PALETTES in avatarRenderer (kept local to avoid an import cycle). */
export const COAT_TINTS: Record<string, RGB> = {
  navy: [58, 82, 120],
  pine: [46, 98, 78],
  camel: [168, 124, 78],
  burgundy: [132, 49, 61],
  charcoal: [78, 85, 98],
  plum: [110, 68, 118],
  ochre: [212, 138, 59],
  snow: [222, 218, 206],
};

/** Mirrors SCARF_PALETTES in avatarRenderer. */
export const SCARF_TINTS: Record<string, RGB> = {
  cream: [232, 220, 192],
  gold: [224, 174, 74],
  red: [186, 62, 56],
  sage: [128, 168, 138],
  sky: [122, 172, 214],
};

export function clamp8(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    clamp8(a[0] + (b[0] - a[0]) * t),
    clamp8(a[1] + (b[1] - a[1]) * t),
    clamp8(a[2] + (b[2] - a[2]) * t),
  ];
}

export function mul(a: RGB, r: number, g: number, b: number): RGB {
  return [clamp8(a[0] * r), clamp8(a[1] * g), clamp8(a[2] * b)];
}

/** Warm-highlight / cool-shadow 4-tone ramp generated from one swatch colour. */
export function coatRamp(base: RGB): [RGB, RGB, RGB, RGB] {
  return [
    mix(base, [255, 246, 228], 0.36),
    base,
    mul(mix(base, [56, 44, 80], 0.11), 0.78, 0.75, 0.82),
    mul(mix(base, [44, 34, 68], 0.2), 0.56, 0.54, 0.62),
  ];
}

// ---------------------------------------------------------------------------
// Pixel grid
// ---------------------------------------------------------------------------

export const GW = 52;
export const GH = 48;
export const OX = 26;
export const OY = 42;

export type Mode = 'f' | 'p' | 'o';

export class Grid {
  readonly f: string[] = new Array<string>(GW * GH).fill('');
  readonly ov: string[] = new Array<string>(GW * GH).fill('');

  private idx(x: number, y: number): number {
    const ix = Math.round(x) + OX;
    const iy = Math.round(y) + OY;
    return ix < 0 || iy < 0 || ix >= GW || iy >= GH ? -1 : iy * GW + ix;
  }

  put(x: number, y: number, k: string, mode: Mode = 'f'): void {
    const i = this.idx(x, y);
    if (i < 0) return;
    if (mode === 'o') this.ov[i] = k;
    else if (mode === 'p') {
      if (this.f[i]) this.f[i] = k;
    } else this.f[i] = k;
  }

  /** Paint only where the pixel already holds one of `keys`. */
  paintOver(x: number, y: number, k: string, keys: string): void {
    const i = this.idx(x, y);
    if (i >= 0 && this.f[i] && keys.includes(this.f[i])) this.f[i] = k;
  }

  rect(x: number, y: number, w: number, h: number, k: string, mode: Mode = 'f'): void {
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) this.put(x + xx, y + yy, k, mode);
  }

  /** Shaded ellipse lit from the upper left. `ramp` is 4 keys, light -> deep. */
  blob(cx: number, cy: number, rx: number, ry: number, ramp: string, mode: Mode = 'f'): void {
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        const d = nx * nx + ny * ny;
        if (d > 1) continue;
        const l = -0.46 * nx - 0.88 * ny;
        let t = l > 0.38 ? 0 : l > -0.32 ? 1 : l > -0.72 ? 2 : 3;
        if (t === 1 && d > 0.74 && l < -0.1) t = 2;
        this.put(x, y, ramp[t], mode);
      }
    }
  }

  /** Flat-filled ellipse. */
  disc(cx: number, cy: number, rx: number, ry: number, k: string, mode: Mode = 'f'): void {
    this.blob(cx, cy, rx, ry, k + k + k + k, mode);
  }

  grid(rows: readonly string[], x: number, y: number, mode: Mode = 'f'): void {
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch !== '.' && ch !== ' ') this.put(x + c, y + r, ch, mode);
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, k: string, mode: Mode = 'f'): void {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.put(x0, y0, k, mode);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** Remap keys inside a rect, e.g. recolor(x, y, w, h, '1234', 'deef'). */
  recolor(x: number, y: number, w: number, h: number, from: string, to: string): void {
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        const i = this.idx(x + xx, y + yy);
        if (i < 0 || !this.f[i]) continue;
        const j = from.indexOf(this.f[i]);
        if (j >= 0) this.f[i] = to[j];
      }
    }
  }

  /** Auto 1px outline around every filled pixel (4-neighbourhood, crisp corners). */
  outline(): void {
    const add: number[] = [];
    for (let iy = 0; iy < GH; iy++) {
      for (let ix = 0; ix < GW; ix++) {
        const i = iy * GW + ix;
        if (this.f[i]) continue;
        if (
          (ix > 0 && this.f[i - 1]) ||
          (ix < GW - 1 && this.f[i + 1]) ||
          (iy > 0 && this.f[i - GW]) ||
          (iy < GH - 1 && this.f[i + GW])
        ) {
          add.push(i);
        }
      }
    }
    for (const i of add) this.f[i] = 'o';
  }
}

// ---------------------------------------------------------------------------
// Pose, SpeciesDef & adorable body-part helpers
// ---------------------------------------------------------------------------

export interface Pose {
  step: number;
  moving: boolean;
  blink: boolean;
  /** Idle/walk secondary-motion phase 0..3 (tails, wings, ear bounce). */
  ph: number;
  /** Tail sway -1..1 derived from ph. */
  sway: number;
  ear: number;
  scarf: boolean;
}

export const SWAY = [0, 1, 0, -1];

export interface SpeciesDef {
  pal: Palette;
  /** Keys that take the coat tint (default the main ramp '1234'). */
  tint?: string;
  /** Lighten the coat tint toward cream (pandas, bunnies stay soft). */
  lighten?: number;
  /** Blend a little of the natural ramp back in (0..1). */
  keep?: number;
  blinkOffset: number;
  draw(g: Grid, p: Pose): void;
}

export interface Gait {
  a: number;
  b: number;
  dxA: number;
  dxB: number;
  bob: number;
}

/** Diagonal 4-frame bouncy walk: pair A (near-back + far-front) and pair B swap. */
export function gait(p: Pose, lift = 2): Gait {
  if (!p.moving) return { a: 0, b: 0, dxA: 0, dxB: 0, bob: 0 };
  const s = p.step & 3;
  return {
    a: s === 3 ? lift : 0,
    b: s === 1 ? lift : 0,
    dxA: [1, 0, -1, 0][s],
    dxB: [-1, 0, 1, 0][s],
    bob: s === 1 || s === 3 ? -1 : 0,
  };
}

/** A cute stubby leg column from `top` (hidden under the body) down to feet at y=-2. */
export function leg(
  g: Grid,
  x: number,
  w: number,
  top: number,
  lift: number,
  dx: number,
  ramp: string,
  paw: string,
  pawRows = 1,
): void {
  const bottom = -2 - lift;
  const x0 = x + dx;
  for (let y = top - lift; y <= bottom; y++) {
    const isPaw = y > bottom - pawRows;
    for (let i = 0; i < w; i++) {
      const edge = i === w - 1 && w > 1;
      let k = isPaw ? paw[edge && paw.length > 1 ? 1 : 0] : edge ? ramp[1] : ramp[0];
      if (!isPaw && i === 0 && w > 2 && ramp.length > 2) k = ramp[2];
      g.put(x0 + i, y, k);
    }
  }
}

export function bez(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  n: number,
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return out;
}

/** Soft triangular ear with apex up. `lean` shifts the apex sideways. */
export function ear(
  g: Grid,
  cx: number,
  baseY: number,
  w: number,
  h: number,
  lean: number,
  outer: string,
  inner: string,
  tip = '',
  tipRows = 0,
): void {
  for (let r = 0; r < h; r++) {
    const t = h === 1 ? 1 : r / (h - 1);
    const wr = Math.max(1, Math.round(1 + t * (w - 1)));
    const center = cx + lean * (1 - t);
    const x0 = Math.round(center - (wr - 1) / 2);
    const y = baseY - h + 1 + r;
    for (let i = 0; i < wr; i++) {
      let k = outer;
      if (inner && r >= 1 && wr >= 3 && i > 0 && i < wr - 1) k = inner;
      if (tip && r < tipRows) k = tip;
      g.put(x0 + i, y, k);
    }
  }
}

/** Plush rounded ear (bears, pandas, red pandas, mice/rats, capybaras) with cozy inner tint. */
export function roundEar(
  g: Grid,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  outerRamp: string,
  innerKey = 'H',
): void {
  g.blob(cx, cy, rx, ry, outerRamp);
  if (innerKey && rx >= 1.8 && ry >= 1.8) {
    g.disc(cx + 0.2, cy + 0.3, Math.max(0.8, rx - 1.1), Math.max(0.8, ry - 1.1), innerKey, 'p');
  }
}

export type CuteEyeStyle = 'glossy2' | 'kawaii23' | 'serene';

/**
 * Glossy adorable animal eye with crisp bright `W` catchlight and happy-curved blink.
 * - `glossy2`: 2x2 soulful dark eye with bright top-left sparkle (great for smaller faces).
 * - `kawaii23`: 2x3 big plush kawaii eye with bright top-left sparkle + soft lower rim glint.
 * - `serene`: cozy peaceful smiling squint eye (e.g. capybara).
 */
export function cuteEye(
  g: Grid,
  x: number,
  y: number,
  blink: boolean,
  style: CuteEyeStyle = 'glossy2',
  iris = 'k',
  shine = 'W',
): void {
  if (style === 'serene') {
    // Cozy warm peaceful curved eye (happy squint)
    g.put(x, y + 1, 'k', 'p');
    g.put(x + 1, y, 'k', 'p');
    g.put(x + 2, y + 1, 'k', 'p');
    if (!blink) g.put(x + 1, y + 1, 'K', 'p');
    return;
  }
  if (blink) {
    // Happy curved closed eye (^ ^) instead of a flat dead dash!
    const by = style === 'kawaii23' ? y + 1 : y + 1;
    g.put(x, by, 'k', 'p');
    g.put(x + 1, by - 1, 'k', 'p');
    g.put(x + 2, by, 'k', 'p');
    return;
  }
  if (style === 'kawaii23') {
    g.put(x, y, shine, 'p');
    g.put(x + 1, y, iris, 'p');
    g.put(x, y + 1, iris, 'p');
    g.put(x + 1, y + 1, iris, 'p');
    g.put(x, y + 2, iris, 'p');
    g.put(x + 1, y + 2, 'K', 'p');
    return;
  }
  // glossy2 (2x2 crisp sparkle)
  g.put(x, y, shine, 'p');
  g.put(x + 1, y, iris, 'p');
  g.put(x, y + 1, iris, 'p');
  g.put(x + 1, y + 1, iris, 'p');
}

/** Backwards-compatible alias for 2x2 glossy cute eye. */
export function eye2(g: Grid, x: number, y: number, blink: boolean, iris = 'k'): void {
  cuteEye(g, x, y, blink, 'glossy2', iris);
}

/** Soft rosy pink cheek blush tucked gently under the eye (`p` mode stays inside face). */
export function cheekBlush(g: Grid, x: number, y: number, w = 2, key = 'R'): void {
  for (let i = 0; i < w; i++) g.put(x + i, y, key, 'p');
}

/**
 * Cozy curved knitted winter scarf that hugs the neck gently in a U-contour
 * (NEVER a stiff flat horizontal bar!) with a plump little collar knot and
 * softly fluttering angled fringed tail.
 */
export function cuteScarf(
  g: Grid,
  p: Pose,
  x: number,
  y: number,
  w: number,
  tailX: number,
  tailLen = 4,
  dip = 1,
): void {
  if (!p.scarf || w < 3) return;
  const mid = (w - 1) / 2;
  for (let i = 0; i < w; i++) {
    const norm = mid > 0 ? Math.abs(i - mid) / mid : 0;
    // Center dips down gently by `dip` px so the scarf cradles the chin & neck!
    const dy = norm < 0.65 ? dip : 0;
    const edge = i === 0 || i === w - 1;
    // Top knit rim (highlight + rib)
    g.put(x + i, y + dy, edge ? 'T' : i % 3 === 1 ? 'V' : 'S');
    // Cozy lower fold (warm shadow + knit texture)
    g.put(x + i, y + dy + 1, edge ? 'U' : i % 3 === 2 ? 'U' : 'T');
    // Extra plush center tuck on wider necks (keeps a rounded silhouette, not a square bar)
    if (!edge && norm < 0.45 && w >= 6) {
      g.put(x + i, y + dy + 2, 'U');
    }
  }
  // Cute cozy knot + gently fluttering angled scarf tail with fringe
  const knotY = y + dip + 1;
  g.put(tailX, knotY, 'S');
  g.put(tailX + 1, knotY, 'T');
  const flutter = p.moving ? (p.step & 1 ? -1 : 0) : p.sway < 0 ? -1 : 0;
  for (let j = 1; j <= tailLen; j++) {
    const drift = j >= 2 ? Math.round((j - 1) * -0.45) + (j >= tailLen - 1 ? flutter : 0) : 0;
    const last = j === tailLen;
    g.put(tailX + drift, knotY + j, last ? 'V' : j === 1 ? 'S' : 'T');
    g.put(tailX + 1 + drift, knotY + j, last ? 'S' : 'U');
  }
}
