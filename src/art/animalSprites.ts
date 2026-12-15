/**
 * Studio-quality, ultra-cute pixel-art animal companions for The Way Home.
 *
 * 14 hand-tuned chibi species (NYC street animals + cozy winter friends) are
 * authored in two sets (`animalsSetA.ts`, `animalsSetB.ts`) on the shared pixel
 * grid from `animalGrid.ts`, in right-facing local space with the feet centred
 * on (0, 0). This module assembles them, builds coat/scarf palettes, caches each
 * animation frame, and exposes the public draw entry points, so the world
 * renderer pays a single drawImage per animal per frame.
 *
 * Coats: `natural` renders each animal's iconic palette; any of the 8 swatches
 * tints the main fur/feather ramp while keeping eyes, rosy cheeks, noses, beaks,
 * masks, cream bellies and the pigeon's iridescent collar intact.
 */
import type { CoatColor, ScarfColor, Species } from '../engine/types';
import {
  COAT_TINTS,
  COMMON,
  GH,
  GW,
  Grid,
  OX,
  OY,
  SCARF_TINTS,
  SWAY,
  coatRamp,
  mix,
  mul,
  type AnimalRig,
  type AnimalSpecies,
  type Pose,
  type RGB,
  type SpeciesDef,
} from './animalGrid';
import { ANIMALS_SET_A, RIGS_SET_A } from './animalsSetA';
import { ANIMALS_SET_B, RIGS_SET_B } from './animalsSetB';
import { ANIMALS_SET_C, RIGS_SET_C } from './animalsSetC';

export type { AnimalRig, AnimalSpecies } from './animalGrid';

export const ANIMAL_SPECIES: readonly AnimalSpecies[] = [
  'cat',
  'rat',
  'pigeon',
  'shiba',
  'raccoon',
  'fox',
  'panda',
  'redpanda',
  'bunny',
  'bear',
  'owl',
  'duck',
  'frog',
  'capybara',
  'robot',
  'tinbot',
  'snowman',
  'dog',
  'bird',
  'octopus',
  'anteater',
  'croc',
  'cow',
  'squirrel',
];

/** Gear anchors for every species (Set A + Set B + Set C), tuned to the drawn pixels. */
export const ANIMAL_RIGS: Record<AnimalSpecies, AnimalRig> = { ...RIGS_SET_A, ...RIGS_SET_B, ...RIGS_SET_C };

type DirectionalSpeciesDef = SpeciesDef & {
  drawBack?(g: Grid, p: Pose): void;
};

const DEFS: Record<AnimalSpecies, DirectionalSpeciesDef> = { ...ANIMALS_SET_A, ...ANIMALS_SET_B, ...ANIMALS_SET_C };

// ---------------------------------------------------------------------------
// Palette assembly, frame cache & public draw entry point
// ---------------------------------------------------------------------------

const paletteCache = new Map<string, Map<string, string>>();

function buildPalette(species: AnimalSpecies, coat: CoatColor, scarf: ScarfColor): Map<string, string> {
  const key = `${species}|${coat}|${scarf}`;
  const hit = paletteCache.get(key);
  if (hit) return hit;
  const def = DEFS[species];
  const pal: Record<string, RGB> = { ...COMMON, ...def.pal };
  const base = COAT_TINTS[coat as string];
  if (base) {
    const tintBase = def.lighten ? mix(base, [252, 248, 238], def.lighten) : base;
    const ramp = coatRamp(tintBase);
    const keep = def.keep ?? 0.14;
    const keys = def.tint ?? '1234';
    const order = '1234';
    for (const k of keys) {
      const idx = order.indexOf(k);
      const natural = def.pal[k];
      if (!natural) continue;
      // Extra keys (e.g. tail ring tone) borrow the light end of the ramp.
      const tinted = idx >= 0 ? ramp[idx] : mix(ramp[0], ramp[1], 0.4);
      pal[k] = mix(tinted, natural, keep);
    }
  }
  const sc = SCARF_TINTS[scarf as string] ?? SCARF_TINTS.red;
  pal.S = mix(sc, [255, 250, 236], 0.32);
  pal.T = sc;
  pal.U = mul(sc, 0.7, 0.68, 0.74);
  pal.V = mix(sc, [255, 250, 236], 0.55);
  const css = new Map<string, string>();
  for (const k of Object.keys(pal)) css.set(k, `rgb(${pal[k][0]},${pal[k][1]},${pal[k][2]})`);
  paletteCache.set(key, css);
  return css;
}

const frameCache = new Map<string, HTMLCanvasElement | null>();
const gridCache = new Map<string, Grid>();

function makePose(
  species: AnimalSpecies,
  scarf: ScarfColor,
  step: number,
  moving: boolean,
  time: number,
  reducedMotion: boolean,
): Pose {
  const def = DEFS[species];
  const t = time + def.blinkOffset;
  const ph = moving ? step & 3 : reducedMotion ? 0 : Math.floor(t * 2.6) & 3;
  return {
    step: moving ? step & 3 : 0,
    moving,
    blink: !reducedMotion && t % 3.9 > 3.74,
    ph,
    sway: SWAY[ph],
    ear: !reducedMotion && !moving && (t * 0.9 + 2) % 5.3 > 5.1 ? 1 : 0,
    scarf: scarf !== 'none',
  };
}

function poseKey(pose: Pose, back = false): string {
  return `${pose.step}|${pose.moving ? 1 : 0}|${pose.blink ? 1 : 0}|${pose.ph}|${pose.ear}|${pose.scarf ? 1 : 0}|${back ? 1 : 0}`;
}

function buildGrid(species: AnimalSpecies, pose: Pose, back = false): Grid {
  const key = `${species}|${poseKey(pose, back)}`;
  const hit = gridCache.get(key);
  if (hit) return hit;
  const g = new Grid();
  const def = DEFS[species];
  if (back && def.drawBack) def.drawBack(g, pose);
  else def.draw(g, pose);
  g.outline();
  if (gridCache.size > 1600) gridCache.clear();
  gridCache.set(key, g);
  return g;
}

function paintGrid(ctx: CanvasRenderingContext2D, g: Grid, pal: Map<string, string>, ox: number, oy: number): void {
  for (let iy = 0; iy < GH; iy++) {
    let run = '';
    let start = 0;
    for (let ix = 0; ix <= GW; ix++) {
      const i = iy * GW + ix;
      const k = ix < GW ? g.ov[i] || g.f[i] : '';
      const col = k ? (pal.get(k) ?? 'rgb(255,0,255)') : '';
      if (col !== run) {
        if (run) {
          ctx.fillStyle = run;
          ctx.fillRect(ox + start, oy + iy, ix - start, 1);
        }
        run = col;
        start = ix;
      }
    }
  }
}

function frameCanvas(
  species: AnimalSpecies,
  coat: CoatColor,
  scarf: ScarfColor,
  pose: Pose,
  back = false,
): HTMLCanvasElement | null {
  const key = `${species}|${coat}|${scarf}|${poseKey(pose, back)}`;
  if (frameCache.has(key)) return frameCache.get(key) ?? null;
  let c: HTMLCanvasElement | null = null;
  if (typeof document !== 'undefined') {
    c = document.createElement('canvas');
    c.width = GW;
    c.height = GH;
    const cx = c.getContext('2d');
    if (cx) {
      cx.imageSmoothingEnabled = false;
      paintGrid(cx, buildGrid(species, pose, back), buildPalette(species, coat, scarf), 0, 0);
    } else c = null;
  }
  if (frameCache.size > 2000) frameCache.clear();
  frameCache.set(key, c);
  return c;
}

function resolveSpecies(species: AnimalSpecies | Species): AnimalSpecies {
  return (species as string) in DEFS ? (species as AnimalSpecies) : 'cat';
}

/**
 * Draw an animal companion (plus its snug scarf when `scarf !== 'none'`) in
 * right-facing local space with the feet centred on (0, 0). Callers mirror
 * the context for left-facing directions.
 *
 * @param step 0..3 walk/hop/waddle frame (ignored while standing)
 * @param back true for 3/4 back-right view (NE, or NW when horizontally mirrored)
 */
export function drawAnimalSprite(
  ctx: CanvasRenderingContext2D,
  species: AnimalSpecies,
  coat: CoatColor,
  scarf: ScarfColor,
  step: number,
  moving: boolean,
  time: number,
  reducedMotion: boolean,
  back = false,
): void {
  const sp = resolveSpecies(species);
  const pose = makePose(sp, scarf, step, moving, time, reducedMotion);
  const img = frameCanvas(sp, coat, scarf, pose, back);
  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  if (img) ctx.drawImage(img, -OX, -OY);
  else paintGrid(ctx, buildGrid(sp, pose, back), buildPalette(sp, coat, scarf), -OX, -OY);
  ctx.imageSmoothingEnabled = prevSmooth;
}

/** Silhouette bounds (incl. outline) of a standing animal, for framing portraits. */
export function getAnimalBounds(
  species: AnimalSpecies,
  scarf: ScarfColor = 'none',
): { minX: number; minY: number; maxX: number; maxY: number } {
  const sp = resolveSpecies(species);
  const g = buildGrid(sp, makePose(sp, scarf, 0, false, 0, true));
  let minX = GW;
  let minY = GH;
  let maxX = -1;
  let maxY = -1;
  for (let iy = 0; iy < GH; iy++) {
    for (let ix = 0; ix < GW; ix++) {
      const i = iy * GW + ix;
      if (!g.f[i] && !g.ov[i]) continue;
      if (ix < minX) minX = ix;
      if (ix > maxX) maxX = ix;
      if (iy < minY) minY = iy;
      if (iy > maxY) maxY = iy;
    }
  }
  return { minX: minX - OX, minY: minY - OY, maxX: maxX - OX, maxY: maxY - OY };
}

/** One eye's open iris + catchlight pixels, in local right-facing space (inclusive). */
export interface AnimalEyeBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const eyeCache = new Map<AnimalSpecies, readonly AnimalEyeBox[]>();

/**
 * Eye boxes of the standing, open-eyed sprite (back eye first), measured from the drawn grid so
 * face gear (glasses, shades, blush, headphones) frames the real eyes instead of covering them.
 */
export function getAnimalEyes(species: AnimalSpecies): readonly AnimalEyeBox[] {
  const sp = resolveSpecies(species);
  const hit = eyeCache.get(sp);
  if (hit) return hit;
  const rig = ANIMAL_RIGS[sp];
  const g = buildGrid(sp, makePose(sp, 'none', 0, false, 0, true));
  const cols = new Map<number, [number, number]>();
  for (let y = rig.eyeY - 2; y <= rig.eyeY + 1; y++) {
    for (let x = rig.eyeX - 7; x <= rig.eyeX + 7; x++) {
      const ix = x + OX;
      const iy = y + OY;
      if (ix < 0 || iy < 0 || ix >= GW || iy >= GH) continue;
      const k = g.f[iy * GW + ix];
      if (k !== 'k' && k !== 'W') continue;
      const c = cols.get(x);
      cols.set(x, c ? [Math.min(c[0], y), Math.max(c[1], y)] : [y, y]);
    }
  }
  const boxes: AnimalEyeBox[] = [];
  for (const x of [...cols.keys()].sort((a, b) => a - b)) {
    const [ya, yb] = cols.get(x)!;
    const last = boxes[boxes.length - 1];
    if (last && x - last.x1 <= 1) {
      last.x1 = x;
      last.y0 = Math.min(last.y0, ya);
      last.y1 = Math.max(last.y1, yb);
    } else boxes.push({ x0: x, x1: x, y0: ya, y1: yb });
  }
  const out: readonly AnimalEyeBox[] = boxes.length
    ? boxes.slice(0, 2)
    : [
        { x0: rig.eyeX - 3, x1: rig.eyeX - 2, y0: rig.eyeY - 1, y1: rig.eyeY + 1 },
        { x0: rig.eyeX + 2, x1: rig.eyeX + 3, y0: rig.eyeY - 1, y1: rig.eyeY + 1 },
      ];
  eyeCache.set(sp, out);
  return out;
}
