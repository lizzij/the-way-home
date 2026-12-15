/**
 * Geometry-adhering isometric scene lighting for all 6 scenes in The Way Home (640×360 world).
 *
 * Every coordinate, polygon, and window quad here was measured directly on the pixel assets
 * (`public/assets/pixel/iso_*.png`, `occ_*.png`, `prop_taxi.png`, `prop_car.png`,
 * `prop_subway_car.png`) so that:
 * - Floor & road light pools lie on the 2:1 isometric ground plane, are polygon-clipped to
 *   sidewalks/roads/stoops/floors (never climbing walls or spilling over curbs), and draw
 *   BEFORE character sprites so figures stand IN light rather than under blobs.
 * - Window glows use slanted isometric polygons (never axis-aligned rectangles bleeding across
 *   awnings, cornices, or brick).
 * - Lamp halos sit dead-center inside their actual glass globes.
 * - Yellow cab headlights project 2:1 isometric trapezoidal beams along `CAR_DIR = (-2, +1)`
 *   clipped to the wet asphalt road, paired with an accurate rooftop NYC taxi medallion glow
 *   and rear brake light glow when stopped.
 */
import { type Rgb, rgba, TINTS } from './fx/dither';
import {
  drawClippedLightCone,
  drawIsoLightPool,
  drawIsoQuadBeam,
  drawLampHalo,
  drawQuadWindowGlow,
  tracePoly,
} from './fx/light';

export interface StreetLampSpec {
  x: number;
  y: number;
  h: number;
}

// ---------------------------------------------------------------------------
// Measured lamp globe anchors (exported so snow illumination matches globes)
// ---------------------------------------------------------------------------

/** Corner streetlamp hanging glass globe in iso_street.png / occ_street_lamp.png. */
export const STREET_CORNER_LAMP_GLOBE = { x: 460, y: 218 } as const;
/** Painted streetlamp glass globe in iso_last_block.png. */
export const LB_LAMP_GLOBE = { x: 138, y: 119 } as const;
/** Exterior stoop wall sconce glass globe in iso_building_entrance.png. */
export const BUILDING_STOOP_LAMP_GLOBE = { x: 260, y: 125 } as const;
/** Interior vestibule ceiling dome lamp in iso_building_entrance.png. */
export const BUILDING_VESTIBULE_LAMP_GLOBE = { x: 458, y: 86 } as const;
/** Hanging kitchen pendant bulb in iso_apartment.png. */
export const APARTMENT_PENDANT_GLOBE = { x: 362, y: 136 } as const;

// ---------------------------------------------------------------------------
// 1. Subway Platform (mirrored iso_subway_platform.png + prop_subway_car.png)
// ---------------------------------------------------------------------------

/** Concrete platform + yellow tactile strip in mirrored world space (excludes track pit & stairs). */
const SUBWAY_PLATFORM_POLY: readonly number[] = [
  0, 301, 426, 88, 426, 178, 418, 198, 522, 250, 640, 191, 640, 250, 420, 360, 0, 360,
];

/** Lit cabin window & door-glass spans along the mirrored prop_subway_car.png side. */
const SUBWAY_CAR_WINDOWS: ReadonlyArray<{ dx: number; w: number }> = [
  { dx: 78, w: 14 },
  { dx: 105, w: 18 },
  { dx: 130, w: 14 },
  { dx: 158, w: 18 },
  { dx: 183, w: 14 },
  { dx: 210, w: 18 },
  { dx: 236, w: 14 },
];

/**
 * Crisp 2:1 isometric slanted cabin window light parallelograms sweeping across the platform
 * floor from the departing subway car. Call right after drawing the train and BEFORE
 * `occPlatformColumns` & character `items` so steel columns and walkers stand cleanly in front.
 */
export function drawSubwayTrainFloorLights(
  ctx: CanvasRenderingContext2D,
  trainMx: number,
  fadeA: number,
): void {
  const a = Math.max(0, Math.min(1, fadeA));
  if (a <= 0.01) return;
  for (const win of SUBWAY_CAR_WINDOWS) {
    const x0 = trainMx + win.dx - win.w * 0.5;
    const x1 = trainMx + win.dx + win.w * 0.5;
    if (x1 < -10 || x0 > 432) continue;
    // Platform yellow tactile edge runs along y = 301 - 0.5 * x
    const y0 = 301 - 0.5 * x0;
    const y1 = 301 - 0.5 * x1;
    // Project perpendicular across the platform along 2:1 SE vector (+64, +32)
    drawIsoQuadBeam(ctx, x0, y0, x1, y1, x1 + 64, y1 + 32, x0 + 64, y0 + 32, {
      tint: 'amber',
      intensity: a,
      maxAlpha: 0.32,
      bands: 3,
      ditherWidth: 0.55,
      sideSoftness: 0.16,
      clipPoly: SUBWAY_PLATFORM_POLY,
    });
  }
}

// ---------------------------------------------------------------------------
// 2. Snowy Brooklyn Street (iso_street.png + occ_street_lamp.png + prop_taxi.png)
// ---------------------------------------------------------------------------

/** Upper-left awning shop & corner bodega sidewalk (building wall base to street curb). */
const STREET_SIDEWALK_POLY: readonly number[] = [
  0, 121, 185, 189, 242, 214, 304, 243, 322, 236, 345, 236, 362, 243, 420, 216, 488, 184, 562, 149,
  562, 177, 468, 224, 382, 268, 342, 284, 302, 285, 264, 274, 174, 237, 0, 163,
];

/** Wet asphalt road & crosswalk stripes (strictly inside street curbs). */
export const STREET_ROAD_CLIP_POLY: readonly number[] = [
  562, 177, 468, 224, 382, 268, 342, 284, 302, 285, 264, 274, 174, 237, 0, 163,
  0, 284, 142, 360, 492, 360, 472, 346, 458, 336, 456, 323, 468, 311, 514, 288, 562, 262,
];

/** Ground plane under the corner lamp (crosswalk + corner curb island, excluding walls/trash/rail). */
const STREET_CORNER_GROUND_POLY: readonly number[] = [
  342, 284, 382, 268, 468, 224, 562, 177,
  562, 262, 504, 288, 502, 304, 520, 315, 564, 336, 584, 360, 342, 360,
];

/** Exact measured storefront glass quads in iso_street.png (2:1 slanted parallelograms). */
const STREET_STOREFRONT_QUADS: ReadonlyArray<{ poly: readonly number[]; intensity: number; spill: number }> = [
  // Corner bodega left produce window (slope +0.5)
  { poly: [247, 166, 303, 194, 303, 228, 247, 200], intensity: 0.62, spill: 2 },
  // Corner bodega left chamfer sidelight
  { poly: [307, 195, 317, 199, 317, 223, 307, 228], intensity: 0.52, spill: 1 },
  // Corner bodega center glass door (front-facing chamfer)
  { poly: [325, 194, 342, 194, 342, 235, 325, 235], intensity: 0.6, spill: 2 },
  // Corner bodega right chamfer sidelight
  { poly: [349, 199, 358, 195, 358, 228, 349, 223], intensity: 0.52, spill: 1 },
  // Corner bodega right shelving window (slope -0.5)
  { poly: [363, 192, 415, 166, 415, 200, 363, 226], intensity: 0.62, spill: 2 },
  // Striped-awning shop left window (slope +0.5)
  { poly: [70, 93, 114, 115, 114, 148, 70, 126], intensity: 0.48, spill: 2 },
  // Striped-awning shop door glass (slope +0.5)
  { poly: [123, 118, 135, 124, 135, 147, 123, 141], intensity: 0.45, spill: 1 },
  // Striped-awning shop right window (follows awning corner notch — zero bleed onto awning!)
  { poly: [144, 124, 163, 135, 177, 128, 177, 174, 144, 158], intensity: 0.48, spill: 2 },
];

const CORNER_LAMP_POOL = { x: 456, y: 310 } as const;

/**
 * Ground-level street lights (sidewalk-clipped storefront spills, procedural streetlamp pools,
 * and corner-lamp crosswalk/island pool). Call BEFORE character `items` so walkers stand ON the
 * lit pavement instead of having glowing pools drawn on top of them.
 * For the Title screen (no procedural sidewalk lamps), omit `streetLamps` or pass `[]`.
 */
export function drawStreetFloorLights(
  ctx: CanvasRenderingContext2D,
  streetLamps: readonly StreetLampSpec[] = [],
  opts: { changfenLit?: number; changfenPos?: { x: number; y: number }; intensity?: number } = {},
): void {
  const k = Math.max(0, Math.min(1, opts.intensity ?? 1));
  if (k <= 0.01) return;

  // Storefront window light spills clipped strictly to the sidewalk plane
  drawIsoLightPool(ctx, 94, 152, 34, 15, {
    tint: 'amber',
    intensity: 0.42 * k,
    maxAlpha: 0.42,
    bands: 4,
    ditherWidth: 0.65,
    clipPoly: STREET_SIDEWALK_POLY,
  });
  drawIsoLightPool(ctx, 158, 180, 26, 14, {
    tint: 'amber',
    intensity: 0.38 * k,
    maxAlpha: 0.38,
    bands: 4,
    ditherWidth: 0.65,
    clipPoly: STREET_SIDEWALK_POLY,
  });
  drawIsoLightPool(ctx, 272, 232, 36, 16, {
    tint: 'amber',
    intensity: 0.52 * k,
    maxAlpha: 0.48,
    bands: 4,
    ditherWidth: 0.65,
    clipPoly: STREET_SIDEWALK_POLY,
  });
  drawIsoLightPool(ctx, 332, 250, 26, 24, {
    tint: 'amber',
    intensity: 0.46 * k,
    maxAlpha: 0.44,
    bands: 4,
    ditherWidth: 0.65,
    clipPoly: STREET_SIDEWALK_POLY,
  });
  drawIsoLightPool(ctx, 392, 230, 16, 34, {
    tint: 'amber',
    intensity: 0.52 * k,
    maxAlpha: 0.48,
    bands: 4,
    ditherWidth: 0.65,
    clipPoly: STREET_SIDEWALK_POLY,
  });

  // Procedural curb-side streetlamps: 2:1 SE sidewalk pool + faint separate wet-asphalt curb spill
  for (const L of streetLamps) {
    drawIsoLightPool(ctx, L.x - 10, L.y - 8, 42, 18, {
      tint: 'sodium',
      intensity: 0.85 * k,
      maxAlpha: 0.72,
      bands: 5,
      ditherWidth: 0.68,
      clipPoly: STREET_SIDEWALK_POLY,
    });
    drawIsoLightPool(ctx, L.x - 4, L.y + 10, 26, 10, {
      tint: 'sodium',
      intensity: 0.35 * k,
      maxAlpha: 0.28,
      bands: 3,
      ditherWidth: 0.7,
      clipPoly: STREET_ROAD_CLIP_POLY,
    });
  }

  // Painted corner lamp pool across the right crosswalk & corner curb island (warm amber, no white blowout)
  drawIsoLightPool(ctx, CORNER_LAMP_POOL.x, CORNER_LAMP_POOL.y, 46, 54, {
    tint: 'sodium',
    intensity: 0.72 * k,
    maxAlpha: 0.56,
    bands: 5,
    ditherWidth: 0.65,
    clipPoly: STREET_CORNER_GROUND_POLY,
  });
}

/**
 * Post-grade street lights: slanted isometric storefront glass glows, changfen cart bulb/cabinet
 * glow, subtle clipped corner-lamp air cone, and accurate halos centered inside each lamp globe.
 * Call AFTER `applySceneGrade(ctx, 'street')` (and front snow).
 */
export function drawStreetTopLights(
  ctx: CanvasRenderingContext2D,
  streetLamps: readonly StreetLampSpec[] = [],
  opts: { changfenLit?: number; changfenPos?: { x: number; y: number }; intensity?: number } = {},
): void {
  const k = Math.max(0, Math.min(1, opts.intensity ?? 1));
  if (k <= 0.01) return;

  // Slanted isometric storefront window glass glows (zero bleed onto awnings/brick)
  for (const w of STREET_STOREFRONT_QUADS) {
    drawQuadWindowGlow(ctx, w.poly, {
      tint: 'amber',
      intensity: w.intensity * k,
      spill: w.spill,
      pane: 0.32,
      bands: 3,
    });
  }

  // Optional 肠粉 cart post-grade bare bulb & glass cabinet glow
  const cartLit = Math.max(0, Math.min(1, opts.changfenLit ?? 0));
  if (cartLit > 0.01) {
    const cp = opts.changfenPos ?? { x: 120, y: 180 };
    const L = Math.round(cp.x) - 17;
    const T = Math.round(cp.y) - 34;
    drawLampHalo(ctx, L + 24, T + 7, 7, { tint: 'amber', intensity: 0.75 * cartLit * k, bands: 3 });
    drawQuadWindowGlow(ctx, [L + 4, T + 10, L + 20, T + 10, L + 20, T + 19, L + 4, T + 19], {
      tint: 'amber',
      intensity: 0.42 * cartLit * k,
      spill: 2,
      pane: 0.35,
    });
  }

  // Whisper-subtle volumetric cone from the true corner lamp globe (460, 218)
  drawClippedLightCone(ctx, STREET_CORNER_LAMP_GLOBE.x, STREET_CORNER_LAMP_GLOBE.y, CORNER_LAMP_POOL.x, CORNER_LAMP_POOL.y, 26, {
    tint: 'sodium',
    intensity: 0.85 * k,
    maxAlpha: 0.14,
  });

  // Procedural streetlamp halos (head is at L.x - 6, L.y - L.h + 6 when armDir = -1)
  for (const L of streetLamps) {
    drawLampHalo(ctx, L.x - 6, L.y - L.h + 6, 9, { tint: 'sodium', intensity: k });
  }

  // Painted corner lamp halo dead-center inside its glass globe (460, 218) — NOT on the metal pole!
  drawLampHalo(ctx, STREET_CORNER_LAMP_GLOBE.x, STREET_CORNER_LAMP_GLOBE.y, 12, { tint: 'sodium', intensity: k });
}

const SQRT5 = Math.sqrt(5);
const CAB_UX = -2 / SQRT5;
const CAB_UY = 1 / SQRT5;
// Perpendicular along front bumper (+2, +1) in 2:1 isometric ground plane
const CAB_PX = 2 / SQRT5;
const CAB_PY = 1 / SQRT5;

/**
 * Yellow Cab & car lighting adhering to `prop_taxi.png` (83×56) / `prop_car.png` (89×56):
 * - Twin 2:1 isometric trapezoidal headlight beams projected along `CAR_DIR = (-2, +1)` with
 *   realistic road-pitch drop, clipped strictly to the wet asphalt road (`cabRoadClip`).
 * - Crisp lit NYC rooftop taxi medallion glow right on the slanted roof sign (`kind === 'taxi'`).
 * - Accurate red rear brake-light glow + subtle rear asphalt reflection when `stopped`.
 *
 * Call inside the car's depth-sorted draw callback right after `ctx.drawImage(carImg, ...)`.
 */
export function drawCabLights(
  ctx: CanvasRenderingContext2D,
  cpX: number,
  cpY: number,
  imgW: number,
  imgH: number,
  stopped: boolean,
  cabRoadClip: readonly number[] = STREET_ROAD_CLIP_POLY,
  kind: 'taxi' | 'car' = 'taxi',
): void {
  const ox = Math.round(cpX - imgW / 2);
  const oy = Math.round(cpY - imgH + 6);

  // Exact pixel-measured headlight, roof-sign, and brake-light offsets
  const isTaxi = kind === 'taxi';
  const hl1x = ox + (isTaxi ? 4.5 : 3.5);
  const hl1y = oy + (isTaxi ? 33.5 : 34.5);
  const hl2x = ox + 24.5;
  const hl2y = oy + (isTaxi ? 43.5 : 44);
  const brakeX = ox + (isTaxi ? 80 : 86);
  const brakeY = oy + (isTaxi ? 18 : 16);

  // Twin 2:1 isometric trapezoidal headlight beams along CAR_DIR = (-2, +1), pitched +6px onto road
  const beamLen = 96;
  const pitchY = 6;
  const nearHW = 2.5;
  const farHW = 11.5;
  for (const [hx, hy] of [
    [hl1x, hl1y],
    [hl2x, hl2y],
  ] as const) {
    const fx = hx + CAB_UX * beamLen;
    const fy = hy + CAB_UY * beamLen + pitchY;
    drawIsoQuadBeam(
      ctx,
      hx - CAB_PX * nearHW,
      hy - CAB_PY * nearHW,
      hx + CAB_PX * nearHW,
      hy + CAB_PY * nearHW,
      fx + CAB_PX * farHW,
      fy + CAB_PY * farHW,
      fx - CAB_PX * farHW,
      fy - CAB_PY * farHW,
      {
        tint: 'cream',
        intensity: 0.92,
        maxAlpha: 0.36,
        bands: 4,
        ditherWidth: 0.6,
        sideSoftness: 0.28,
        gamma: 1.4,
        clipPoly: cabRoadClip,
      },
    );
  }

  // Crisp headlight lens hot spots right on the two glass lenses
  drawLampHalo(ctx, hl1x, hl1y, 5, { tint: 'cream', intensity: 0.8, bands: 2 });
  drawLampHalo(ctx, hl2x, hl2y, 5, { tint: 'cream', intensity: 0.8, bands: 2 });

  // Lit NYC rooftop taxi medallion sign right on prop_taxi.png's slanted yellow roof box
  if (isTaxi) {
    const roofQuad = [ox + 36, oy + 3, ox + 47, oy + 8, ox + 47, oy + 11, ox + 36, oy + 6];
    drawQuadWindowGlow(ctx, roofQuad, {
      tint: 'cream',
      intensity: 0.9,
      spill: 2,
      pane: 0.72,
      bands: 2,
    });
    drawLampHalo(ctx, ox + 42, oy + 6.5, 6, { tint: 'amber', intensity: 0.55, bands: 2 });
  }

  // Rear red brake light glow + subtle road bounce when stopped behind the crosswalk
  if (stopped) {
    drawIsoLightPool(ctx, brakeX + 6, brakeY + 14, 10, 14, {
      tint: 'red',
      intensity: 0.45,
      maxAlpha: 0.32,
      bands: 3,
      ditherWidth: 0.65,
      clipPoly: cabRoadClip,
    });
    drawLampHalo(ctx, brakeX, brakeY, 7, { tint: 'red', intensity: 0.9, bands: 3 });
  }
}

// ---------------------------------------------------------------------------
// 3. SantaCon Snowy Block (iso_last_block.png)
// ---------------------------------------------------------------------------

/** Brownstone sidewalk polygon (iron fences/stoop bases to street curb). */
const LB_SIDEWALK_POLY: readonly number[] = [
  0, 118, 314, 266, 348, 248, 476, 185, 476, 232, 434, 254, 434, 274, 486, 298, 519, 314, 576, 344, 616, 324, 640, 336,
  640, 360, 474, 360, 400, 328, 300, 287, 200, 245, 100, 204, 0, 164,
];

/** Wet street asphalt strictly below the sidewalk curb. */
const LB_ROAD_POLY: readonly number[] = [
  0, 164, 100, 204, 200, 245, 300, 287, 400, 328, 474, 360, 0, 360,
];

/** Right-side brownstone stoop top landing & stair treads (strictly inside snowy railings). */
const LB_STOOP_STEPS_POLY: readonly number[] = [
  528, 250, 546, 260, 519, 308, 491, 293, 518, 256,
];

/** Right brownstone door transom glass quad & wall sconce globe. */
const LB_STOOP_TRANSOM: readonly number[] = [536, 199, 552, 207, 552, 213, 536, 205];
const LB_STOOP_SCONCE_GLOBE = { x: 516, y: 207 } as const;

/** Exact measured painted bulb coordinates along all 3 sagging catenary string-light spans. */
const LB_GARLAND_BULBS: ReadonlyArray<{ x: number; y: number; tint: 'amber' | 'cream' | 'red' }> = [
  // Upper garland (lamppost -> first stoop cornice)
  { x: 159, y: 119, tint: 'amber' },
  { x: 161, y: 123, tint: 'cream' },
  { x: 169, y: 124, tint: 'red' },
  { x: 176, y: 124, tint: 'amber' },
  { x: 184, y: 122, tint: 'cream' },
  { x: 191, y: 118, tint: 'amber' },
  // Lower garland 1 (across first stoop)
  { x: 166, y: 128, tint: 'amber' },
  { x: 173, y: 134, tint: 'red' },
  { x: 180, y: 137, tint: 'cream' },
  { x: 188, y: 139, tint: 'amber' },
  { x: 196, y: 140, tint: 'red' },
  { x: 203, y: 139, tint: 'cream' },
  { x: 210, y: 136, tint: 'amber' },
  // Lower garland 2 (middle stoop -> second stoop beneath fire escape)
  { x: 228, y: 128, tint: 'amber' },
  { x: 232, y: 134, tint: 'cream' },
  { x: 237, y: 139, tint: 'red' },
  { x: 244, y: 142, tint: 'amber' },
  { x: 252, y: 144, tint: 'cream' },
  { x: 258, y: 144, tint: 'amber' },
  { x: 264, y: 143, tint: 'red' },
];

/**
 * Ground-level SantaCon block lights: sidewalk-clipped main lamp pool (aligned to block slope
 * 0.42), subtle wet-asphalt curb spill, and right stoop steps + landing pools (zero wall bleed!).
 * Call BEFORE character `items`.
 */
export function drawLastBlockFloorLights(ctx: CanvasRenderingContext2D): void {
  // Main painted lamppost pool strictly clipped to the snowy sidewalk
  drawIsoLightPool(ctx, 158, 210, 64, 22, {
    tint: 'sodium',
    slope: 0.42,
    intensity: 0.95,
    maxAlpha: 0.78,
    bands: 5,
    ditherWidth: 0.65,
    clipPoly: LB_SIDEWALK_POLY,
  });
  // Subtle separate wet-asphalt reflection strictly below the curb
  drawIsoLightPool(ctx, 154, 238, 42, 14, {
    tint: 'sodium',
    slope: 0.42,
    intensity: 0.42,
    maxAlpha: 0.26,
    bands: 3,
    ditherWidth: 0.7,
    clipPoly: LB_ROAD_POLY,
  });
  // Right-side brownstone stoop treads + continuous sidewalk landing warm pools (zero wall/curb bleed!)
  drawIsoLightPool(ctx, 522, 272, 18, 34, {
    tint: 'amber',
    intensity: 0.72,
    maxAlpha: 0.5,
    bands: 4,
    ditherWidth: 0.6,
    clipPoly: LB_STOOP_STEPS_POLY,
  });
  drawIsoLightPool(ctx, 500, 320, 46, 24, {
    tint: 'amber',
    slope: 0.42,
    intensity: 0.75,
    maxAlpha: 0.54,
    bands: 4,
    ditherWidth: 0.65,
    clipPoly: LB_SIDEWALK_POLY,
  });
}

/**
 * Post-grade SantaCon block lights: subtle lamppost air cone, accurate lamppost & stoop sconce
 * halos, slanted stoop transom glass glow, and perspective-aligned twinkling garland bulbs.
 * Call AFTER `applySceneGrade(ctx, 'last_block')` (and front snow).
 */
export function drawLastBlockTopLights(
  ctx: CanvasRenderingContext2D,
  time: number,
  reducedMotion: boolean,
): void {
  // Subtle air cone from the true lamp globe (138, 119) down to the sidewalk pool
  drawClippedLightCone(ctx, LB_LAMP_GLOBE.x, LB_LAMP_GLOBE.y, 148, 214, 24, {
    tint: 'sodium',
    intensity: 0.78,
    maxAlpha: 0.13,
  });

  // Main lamppost glass globe halo (138, 119)
  drawLampHalo(ctx, LB_LAMP_GLOBE.x, LB_LAMP_GLOBE.y, 12, { tint: 'sodium', intensity: 1 });

  // Right brownstone door transom glass & wall sconce lantern halo (516, 207)
  drawQuadWindowGlow(ctx, LB_STOOP_TRANSOM, {
    tint: 'amber',
    intensity: 0.65,
    spill: 2,
    pane: 0.45,
    bands: 2,
  });
  drawLampHalo(ctx, LB_STOOP_SCONCE_GLOBE.x, LB_STOOP_SCONCE_GLOBE.y, 9, { tint: 'amber', intensity: 0.9, bands: 3 });

  // Perspective-aligned string-light bulbs seated dead-on every painted bulb along the 3 garlands
  ctx.save();
  for (let i = 0; i < LB_GARLAND_BULBS.length; i++) {
    const b = LB_GARLAND_BULBS[i];
    const tw = reducedMotion ? 0.85 : 0.68 + 0.32 * Math.sin(time * 2.8 + i * 1.63);
    const rgb: Rgb = TINTS[b.tint];
    const bx = Math.round(b.x);
    const by = Math.round(b.y);
    ctx.globalCompositeOperation = 'lighter';
    // Tight 5×5 stepped warm bulb halo
    ctx.fillStyle = rgba(rgb, 0.24 * tw);
    ctx.fillRect(bx - 2, by - 1, 5, 3);
    ctx.fillRect(bx - 1, by - 2, 3, 5);
    ctx.fillStyle = rgba(rgb, 0.55 * tw);
    ctx.fillRect(bx - 1, by - 1, 3, 3);
    // Crisp 1px hot filament center
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(255, 250, 232, ${(0.9 * tw).toFixed(3)})`;
    ctx.fillRect(bx, by, 1, 1);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 4. Building Entrance (iso_building_entrance.png + occ_building_doorframe.png)
// ---------------------------------------------------------------------------

/** Exact 6-vertex vestibule cutaway interior (walls + ceiling + tiled floor, inside dark bevel). */
const BD_CUTAWAY_POLY: readonly number[] = [389, 104, 513, 52, 566, 78, 566, 214, 457, 264, 389, 232];
/** Exact 5-vertex black-and-white mosaic tiled vestibule floor diamond (inside baseboards). */
const BD_VESTIBULE_FLOOR_POLY: readonly number[] = [389, 217, 479, 174, 564, 215, 457, 261, 389, 229];
/** Exact slanted 2:1 outer doorway transom glass quad. */
const BD_DOOR_TRANSOM_QUAD: readonly number[] = [307, 108, 336, 122, 336, 132, 307, 118];
/** Exact slanted 2:1 outer doorway opening quad (below transom to threshold). */
const BD_DOOR_OPENING_QUAD: readonly number[] = [307, 124, 336, 138, 336, 228, 307, 214];
/** Exact slanted 2:1 inner vestibule door frosted glass pane. */
const BD_INNER_DOOR_GLASS_QUAD: readonly number[] = [512, 104, 533, 115, 533, 158, 512, 147];
/** Exterior brownstone stoop top landing & stair treads (strictly inside iron railings). */
const BD_STOOP_POLY: readonly number[] = [248, 232, 286, 216, 320, 233, 270, 316, 202, 284];

/**
 * Ground-level building entrance lighting & exact cutaway dim.
 * Replaces the old rectangular dim box and unclipped floor pool; call BEFORE character `items`.
 */
export function drawBuildingFloorLights(
  ctx: CanvasRenderingContext2D,
  lightLevel: number,
  doorAngle: number,
): void {
  const ll = Math.max(0, Math.min(1, lightLevel));
  const da = Math.max(0, Math.min(1, doorAngle));

  // Exact 6-vertex vestibule dim overlay until the hallway light is switched on
  const dimA = 0.34 * (1 - ll);
  if (dimA > 0.01) {
    ctx.save();
    tracePoly(ctx, BD_CUTAWAY_POLY);
    ctx.fillStyle = `rgba(16, 24, 50, ${dimA.toFixed(3)})`;
    ctx.fill();
    ctx.restore();
  }

  // Isometric vestibule floor pool strictly clipped to the mosaic tiled floor diamond
  if (ll > 0.01) {
    drawIsoLightPool(ctx, 474, 218, 54, 62, {
      tint: 'amber',
      intensity: 0.72 * ll,
      maxAlpha: 0.38,
      bands: 4,
      ditherWidth: 0.65,
      clipPoly: BD_VESTIBULE_FLOOR_POLY,
    });
  }

  // Exterior stoop sconce warm pool strictly clipped to the stoop landing & steps
  drawIsoLightPool(ctx, 276, 238, 28, 42, {
    tint: 'amber',
    intensity: 0.52,
    maxAlpha: 0.44,
    bands: 4,
    ditherWidth: 0.65,
    clipPoly: BD_STOOP_POLY,
  });

  // Warm threshold light spilling out of the doorway onto the snowy stoop landing as door opens
  const spillI = Math.max(0.22, da) * (0.48 + 0.52 * ll);
  if (spillI > 0.02) {
    drawIsoQuadBeam(ctx, 304, 218, 322, 228, 278, 258, 254, 244, {
      tint: 'amber',
      intensity: spillI,
      maxAlpha: 0.36,
      bands: 4,
      ditherWidth: 0.6,
      sideSoftness: 0.25,
      clipPoly: BD_STOOP_POLY,
    });
  }
}

/**
 * Post-grade building entrance lights: true 2:1 slanted doorway & transom glows, exterior stoop
 * sconce halo, and (when hallway light is on) vestibule ceiling lamp halo + clipped interior cone
 * + inner door frosted glass glow. Call AFTER `applySceneGrade(ctx, 'building', { warmth })`.
 */
export function drawBuildingTopLights(
  ctx: CanvasRenderingContext2D,
  lightLevel: number,
  doorAngle: number,
): void {
  const ll = Math.max(0, Math.min(1, lightLevel));
  const da = Math.max(0, Math.min(1, doorAngle));
  const hallBoost = 0.5 + 0.5 * ll;

  // Slanted 2:1 outer doorway transom & opening glows (never bleeds over snow-capped cornice!)
  drawQuadWindowGlow(ctx, BD_DOOR_TRANSOM_QUAD, {
    tint: 'amber',
    intensity: 0.58 * hallBoost,
    spill: 2,
    pane: 0.42,
    bands: 3,
  });
  drawQuadWindowGlow(ctx, BD_DOOR_OPENING_QUAD, {
    tint: 'amber',
    intensity: 0.5 * Math.max(0.32, da) * hallBoost,
    spill: 2,
    pane: 0.34,
    bands: 3,
  });

  // Exterior stoop sconce glass globe halo (260, 125)
  drawLampHalo(ctx, BUILDING_STOOP_LAMP_GLOBE.x, BUILDING_STOOP_LAMP_GLOBE.y, 13, {
    tint: 'amber',
    intensity: 0.95,
    bands: 3,
  });

  // Vestibule ceiling dome lamp halo, clipped interior cone & inner door glass when lit
  if (ll > 0.01) {
    drawClippedLightCone(
      ctx,
      BUILDING_VESTIBULE_LAMP_GLOBE.x,
      BUILDING_VESTIBULE_LAMP_GLOBE.y,
      472,
      216,
      48,
      {
        tint: 'amber',
        intensity: ll,
        maxAlpha: 0.14,
        clipPoly: BD_CUTAWAY_POLY,
      },
    );
    drawQuadWindowGlow(ctx, BD_INNER_DOOR_GLASS_QUAD, {
      tint: 'amber',
      intensity: 0.48 * ll,
      spill: 2,
      pane: 0.36,
      bands: 2,
    });
    drawLampHalo(ctx, BUILDING_VESTIBULE_LAMP_GLOBE.x, BUILDING_VESTIBULE_LAMP_GLOBE.y, 14, {
      tint: 'amber',
      intensity: 0.95 * ll,
      bands: 3,
    });
  }
}

// ---------------------------------------------------------------------------
// 5. Apartment Dinner Cutaway (iso_apartment.png + occ_apt_table.png)
// ---------------------------------------------------------------------------

/** Full apartment cutaway interior (walls + floor, strictly inside dark cutaway rim). */
const APT_ROOM_POLY: readonly number[] = [188, 130, 334, 65, 449, 122, 449, 228, 312, 296, 188, 235];

/**
 * Visible wooden floor planks diamond strictly bounded by the cutaway lip and front edges of
 * the door, shoe rack, fridge, sink/stove counter, and bookshelf (zero bleed onto cabinets/walls!).
 */
const APT_FLOOR_POLY: readonly number[] = [
  188, 235, 224, 217, 248, 217, 262, 212, 276, 217, 295, 207, 344, 182, 358, 175,
  416, 204, 414, 214, 440, 228, 449, 224, 449, 228, 312, 296,
];

/** Exact 2:1 isometric wooden dining tabletop quad (matches occ_apt_table.png). */
const APT_TABLE_TOP_QUAD: readonly number[] = [364, 190, 394, 205, 356, 224, 326, 209];

/**
 * Warm isometric wooden-floor lamplight pool (and optional open-doorway entry mat glow) drawn
 * BEFORE characters & table in `renderInterior` so family & chairs sit naturally in warm light.
 */
export function drawApartmentFloorLights(
  ctx: CanvasRenderingContext2D,
  dinnerWarmth: number,
  insideDoorOpen = 0,
): void {
  const w = Math.max(0, Math.min(1, dinnerWarmth));
  const floorI = 0.6 + 0.4 * w;

  drawIsoLightPool(ctx, 354, 216, 66, 72, {
    tint: 'amber',
    intensity: floorI,
    maxAlpha: 0.36,
    bands: 5,
    ditherWidth: 0.68,
    clipPoly: APT_FLOOR_POLY,
  });

  // Gentle golden warmth pooling toward the entry mat while the apartment door is open for homecoming
  const op = Math.max(0, Math.min(1, insideDoorOpen));
  if (op > 0.02) {
    drawIsoQuadBeam(ctx, 226, 216, 198, 230, 228, 245, 256, 231, {
      tint: 'amber',
      intensity: 0.65 * op,
      maxAlpha: 0.24,
      bands: 3,
      ditherWidth: 0.65,
      sideSoftness: 0.3,
      clipPoly: APT_FLOOR_POLY,
    });
  }
}

/**
 * Post-grade apartment homecoming warmth: kitchen hanging pendant lamp halo at (362, 136),
 * whisper-subtle room-clipped downward cone, crisp 2:1 isometric dining tabletop glow, and
 * soft wooden-floor warmth clipped strictly to the floor diamond.
 * Call AFTER `applySceneGrade(ctx, 'apartment')` (replacing the old horizontal oval pool).
 */
export function drawApartmentWarmthLights(
  ctx: CanvasRenderingContext2D,
  dinnerWarmth: number,
  time: number,
  reducedMotion: boolean,
): void {
  const w = Math.max(0, Math.min(1, dinnerWarmth));
  const breath = reducedMotion ? 1 : 0.96 + 0.04 * Math.sin(time * 0.7);
  const k = (0.64 + 0.36 * w) * breath;

  // Soft wooden floor warmth strictly clipped to the floor diamond (no wall/cutaway bleed)
  drawIsoLightPool(ctx, 356, 218, 56, 60, {
    tint: 'amber',
    intensity: 0.32 * k,
    maxAlpha: 0.24,
    bands: 4,
    ditherWidth: 0.72,
    clipPoly: APT_FLOOR_POLY,
  });

  // Crisp 2:1 isometric warm pool directly on the wooden dining tabletop & runner (preserves bowl contrast)
  drawQuadWindowGlow(ctx, APT_TABLE_TOP_QUAD, {
    tint: 'amber',
    intensity: 0.34 * k,
    spill: 2,
    pane: 0.26,
    bands: 3,
  });

  // Whisper-subtle downward lamplight cone from pendant (362, 136) onto the dinner table
  drawClippedLightCone(ctx, APARTMENT_PENDANT_GLOBE.x, APARTMENT_PENDANT_GLOBE.y, 360, 212, 44, {
    tint: 'amber',
    intensity: k,
    maxAlpha: 0.11,
    clipPoly: APT_ROOM_POLY,
  });

  // Warm hanging kitchen pendant halo right inside its glowing shade/bulb (362, 136)
  drawLampHalo(ctx, APARTMENT_PENDANT_GLOBE.x, APARTMENT_PENDANT_GLOBE.y, 16, {
    tint: 'amber',
    intensity: 0.88 * k,
    bands: 4,
  });
}
