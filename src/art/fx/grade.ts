/**
 * Per-scene colour grade: a cold multiply over the exterior, a warm soft-light inside
 * `warmZones` and a subtle stepped, dithered vignette, baked once into cached layers
 * (one multiply + one bounded additive drawImage per frame); no readback.
 *
 * Call once per scene AFTER the world and sprites and BEFORE additive lights, front snow
 * and UI cues, with an identity transform on the buffer context.
 */
import { falloffSprite, type FxCanvas, type Rgb, rgba } from './dither';

export type SceneGradeId = 'title' | 'subway' | 'street' | 'last_block' | 'building' | 'apartment';

interface GradePreset {
  /** Multiply colour for the cold exterior at strength 1. */
  cold: Rgb;
  /** Reserved: coloured shadow floor (dropped from the per-frame path for cost; see bench). */
  lift: Rgb;
  /** Soft-light colour and alpha inside warm zones. */
  warm: Rgb;
  warmAlpha: number;
  /** Darkest scene colour: vignette ink and transition colour. */
  darkest: Rgb;
  /** Corner darkening of the vignette (director cap: ≤ 0.12). */
  vignette: number;
}

const PRESETS: Record<SceneGradeId, GradePreset> = {
  // Fluorescent-lit tiled platform underground: green-teal, flat, tired.
  subway: { cold: [206, 222, 222], lift: [8, 14, 16], warm: [255, 196, 120], warmAlpha: 0.18, darkest: [12, 17, 20], vignette: 0.12 },
  // Snowy street at night: blue cold that the lamps cut warm holes into.
  street: { cold: [222, 233, 255], lift: [6, 10, 24], warm: [255, 176, 92], warmAlpha: 0.2, darkest: [10, 13, 26], vignette: 0.08 },
  // SantaCon block: still cold, a touch less blue so the festive warm reads.
  last_block: { cold: [224, 232, 255], lift: [8, 10, 24], warm: [255, 176, 96], warmAlpha: 0.22, darkest: [12, 12, 26], vignette: 0.08 },
  // Stoop outside, lit vestibule inside: the cold/warm split is the point.
  building: { cold: [178, 192, 228], lift: [6, 9, 22], warm: [255, 178, 98], warmAlpha: 0.26, darkest: [10, 12, 24], vignette: 0.1 },
  // Cutaway apartment: the night city is cold and quiet, the room is the only warm thing.
  apartment: { cold: [150, 166, 214], lift: [5, 8, 20], warm: [255, 172, 96], warmAlpha: 0.24, darkest: [24, 16, 12], vignette: 0.12 },
  title: { cold: [222, 233, 255], lift: [6, 10, 24], warm: [255, 176, 92], warmAlpha: 0.2, darkest: [10, 13, 26], vignette: 0.1 },
};

/**
 * Warm zones that match the fixed backdrops (world px polygons, flat [x0,y0,x1,y1,...]).
 * The engine can pass these straight through or add its own (e.g. only once the
 * vestibule light is on).
 */
export const SCENE_WARM_ZONES: Record<SceneGradeId, number[][]> = {
  title: [],
  subway: [],
  // Street storefronts are lit facades, not interiors: drawWindowGlow warms them instead
  // of a clip, so the brick around them stays cold with no visible zone edge.
  street: [],
  last_block: [],
  building: [
    // Lit vestibule cutaway (back walls, inner door, tiled floor)
    [389, 102, 514, 50, 567, 75, 567, 215, 456, 260, 389, 225],
    // Open outer doorway at the top of the stoop
    [300, 108, 341, 108, 341, 222, 300, 222],
  ],
  apartment: [
    // Cutaway room interior: back walls + floor (iso_apartment.png)
    [186, 127, 333, 67, 452, 124, 456, 234, 334, 290, 186, 240],
  ],
};

/**
 * Interiors where outdoor snow must never draw (director P0.3). Pass as
 * drawSnowField(..., { exclude: SCENE_SNOW_EXCLUDE[scene] }). The apartment window is
 * drawn separately with `clip: windowRect`.
 */
export const SCENE_SNOW_EXCLUDE: Record<SceneGradeId, number[][]> = {
  title: [],
  subway: [],
  street: [],
  last_block: [],
  building: SCENE_WARM_ZONES.building,
  apartment: SCENE_WARM_ZONES.apartment,
};

export function gradeDarkest(id: SceneGradeId): Rgb {
  return PRESETS[id].darkest;
}

const vignetteCache = new Map<string, FxCanvas>();

function vignetteSprite(id: SceneGradeId, w: number, h: number): FxCanvas {
  const key = `${id}|${w}x${h}`;
  const hit = vignetteCache.get(key);
  if (hit) return hit;
  const P = PRESETS[id];
  const cx = w / 2;
  const cy = h / 2;
  const s = falloffSprite(`vignette|${key}`, {
    w,
    h,
    // 0 = darkest (corners), ≥1 = untouched (inner ellipse).
    dist: (x, y) => {
      const nx = (x + 0.5 - cx) / cx;
      const ny = (y + 0.5 - cy) / cy;
      const r = Math.sqrt(nx * nx + ny * ny) / Math.SQRT2; // corners = 1
      const e = (r - 0.62) / 0.38;
      return 1 - Math.max(0, Math.min(1, e));
    },
    rgb: P.darkest,
    maxAlpha: P.vignette,
    bands: 3,
    ditherWidth: 0.5,
    phaseX: 0,
    phaseY: 0,
  });
  vignetteCache.set(key, s);
  return s;
}

interface GradeLayers {
  /** Multiply layer: cold tint × vignette (+ lifted floor) outside warm zones, warm cream inside. */
  mul: FxCanvas;
  /** Additive layer: faint amber inside warm zones only, with its bounding box. */
  warm: FxCanvas | null;
  box: [number, number, number, number];
}

const layerCache = new Map<string, GradeLayers>();
let gradeBuildMs = 0;

/** One-off milliseconds spent building cached grade layers (reported by the lab). */
export function gradeLayerBuildMs(): number {
  return gradeBuildMs;
}

function newCanvas(w: number, h: number): FxCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function polyPath(g: CanvasRenderingContext2D, zones: number[][]): void {
  g.beginPath();
  for (const z of zones) {
    if (z.length < 6) continue;
    g.moveTo(z[0], z[1]);
    for (let i = 2; i < z.length; i += 2) g.lineTo(z[i], z[i + 1]);
    g.closePath();
  }
}

/**
 * Build (once per preset/zones/strength) the three full-frame grade layers, so a frame
 * costs three composited drawImage calls and no per-frame clip paths.
 */
function gradeLayers(preset: SceneGradeId, zones: number[][], k: number, w: number, h: number): GradeLayers {
  const key = `${preset}|${k}|${w}x${h}|${zones.map((z) => z.join(',')).join(';')}`;
  const hit = layerCache.get(key);
  if (hit) return hit;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const P = PRESETS[preset];
  const c = P.cold;
  const mul = newCanvas(w, h);
  const gm = mul.getContext('2d') as CanvasRenderingContext2D;
  gm.fillStyle = `rgb(${Math.round(255 - (255 - c[0]) * k)}, ${Math.round(255 - (255 - c[1]) * k)}, ${Math.round(255 - (255 - c[2]) * k)})`;
  gm.fillRect(0, 0, w, h);
  gm.globalAlpha = k;
  gm.drawImage(vignetteSprite(preset, w, h) as CanvasImageSource, 0, 0);
  gm.globalAlpha = 1;
  let warm: FxCanvas | null = null;
  let box: [number, number, number, number] = [0, 0, 0, 0];
  if (zones.length) {
    // Inside: a warm cream multiply (pulls blue down a touch, never cools).
    polyPath(gm, zones);
    gm.fillStyle = `rgb(255, ${Math.round(255 - 14 * k)}, ${Math.round(255 - 34 * k)})`;
    gm.fill('nonzero');
    warm = newCanvas(w, h);
    const gw = warm.getContext('2d') as CanvasRenderingContext2D;
    polyPath(gw, zones);
    gw.fillStyle = rgba(P.warm, P.warmAlpha * 0.4 * k);
    gw.fill('nonzero');
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    for (const z of zones) {
      for (let i = 0; i < z.length; i += 2) {
        x0 = Math.min(x0, z[i]);
        x1 = Math.max(x1, z[i]);
        y0 = Math.min(y0, z[i + 1]);
        y1 = Math.max(y1, z[i + 1]);
      }
    }
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    box = [x0, y0, Math.min(w, Math.ceil(x1) + 1) - x0, Math.min(h, Math.ceil(y1) + 1) - y0];
  }
  const L = { mul, warm, box };
  layerCache.set(key, L);
  if (typeof performance !== 'undefined') gradeBuildMs += performance.now() - t0;
  return L;
}

export interface SceneGradeOptions {
  /** Polygons kept warm (cold pass and vignette skip them). Defaults to SCENE_WARM_ZONES[preset]. */
  warmZones?: number[][];
  /** 0..1 blend of the whole grade (1 = full preset). Quantised to 8 steps. */
  strength?: number;
  /** 0..1 warmth inside the warm zones (e.g. vestibule light level). Default 1. */
  warmth?: number;
  w?: number;
  h?: number;
}

/**
 * Apply the scene grade to the whole buffer: one multiply of a cached layer (cold tint +
 * vignette outside, warm cream inside the zones) and one additive amber pass limited to
 * the warm zones' bounding box. No per-frame clip paths or gradients.
 */
export function applySceneGrade(ctx: CanvasRenderingContext2D, preset: SceneGradeId, opts: SceneGradeOptions = {}): void {
  const w = opts.w ?? 640;
  const h = opts.h ?? 360;
  const k = Math.round(Math.max(0, Math.min(1, opts.strength ?? 1)) * 8) / 8;
  if (k <= 0) return;
  const zones = opts.warmZones ?? SCENE_WARM_ZONES[preset];
  const warmth = Math.max(0, Math.min(1, opts.warmth ?? 1));
  const L = gradeLayers(preset, zones, k, w, h);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(L.mul as CanvasImageSource, 0, 0);
  if (L.warm && warmth > 0) {
    const [bx, by, bw, bh] = L.box;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = warmth;
    ctx.drawImage(L.warm as CanvasImageSource, bx, by, bw, bh, bx, by, bw, bh);
  }
  ctx.restore();
}
