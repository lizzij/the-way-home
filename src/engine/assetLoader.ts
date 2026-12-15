import type { Rect, Vec2 } from './types';

export interface ApartmentLayout {
  worldSize: { w: number; h: number };
  door: Vec2;
  coatHook: Vec2;
  sink: Vec2;
  sinkStand: Vec2;
  stovePot: Vec2;
  windowRect: Rect;
  bookshelf: Rect;
  pendantLamp: Vec2;
  fridgeDrawing: Rect;
  tableCenter: Vec2;
  seatMother: Vec2;
  seatPartner: Vec2;
  seatChild: Vec2;
  chairTucked: Vec2;
  chairPulled: Vec2;
  cookSeated: Vec2;
  bowlMother: Vec2;
  bowlPartner: Vec2;
  bowlChild: Vec2;
  bowlCook: Vec2;
  bagOnTable: Vec2;
  /** Foot point (bottom-centre) of prop_bag_closed sitting on the front-left
   * backdrop chair's seat. Draw AFTER occ_apt_table so it sits in front of
   * the table end: drawImage(bag, x - 8, y - 22). */
  bagOnChair: Vec2;
  /** Top-left of prop_boots.png (his outdoor boots on the entry mat). */
  bootsOnMat: Vec2;
  /** Top-left of prop_peeled_mandarin.png in the gap between the two family
   * bowls, where it stays visible above Jacky's head once he is seated. */
  peeledOnTable: Vec2;
  doorGreet: {
    cook: Vec2;
    child: Vec2;
    partner: Vec2;
    mother: Vec2;
  };
}

export const DEFAULT_APARTMENT_LAYOUT: ApartmentLayout = {
  worldSize: { w: 640, h: 360 },
  door: { x: 211, y: 231 },
  coatHook: { x: 242, y: 166 },
  sink: { x: 304, y: 170 },
  sinkStand: { x: 307, y: 201 },
  stovePot: { x: 341, y: 143 },
  windowRect: { x: 378, y: 105, w: 38, h: 75 },
  bookshelf: { x: 427, y: 202, w: 37, h: 45 },
  pendantLamp: { x: 362, y: 135 },
  fridgeDrawing: { x: 283, y: 194, w: 19, h: 21 },
  tableCenter: { x: 359, y: 209 },
  seatMother: { x: 333, y: 249 },
  seatPartner: { x: 338, y: 215 },
  seatChild: { x: 384, y: 209 },
  chairTucked: { x: 382, y: 236 },
  chairPulled: { x: 400, y: 246 },
  cookSeated: { x: 384, y: 247 },
  bowlMother: { x: 344, y: 215 },
  bowlPartner: { x: 346, y: 204 },
  bowlChild: { x: 374, y: 202 },
  bowlCook: { x: 371, y: 214 },
  bagOnTable: { x: 360, y: 207 },
  bagOnChair: { x: 336, y: 240 },
  bootsOnMat: { x: 218, y: 234 },
  peeledOnTable: { x: 354, y: 200 },
  doorGreet: {
    cook: { x: 222, y: 238 },
    child: { x: 245, y: 241 },
    partner: { x: 258, y: 230 },
    mother: { x: 278, y: 236 },
  },
};

/**
 * Building entrance (v0.8) coordinates in the 640x360 world of
 * `iso_building_entrance.png`. All positions are feet / floor points unless
 * noted. Walk path: stoopStart -> stoopTop -> outerDoorPos -> (east along
 * pillarWalkY, hidden behind occ_building_doorframe pillar x 339..389) ->
 * vestibuleEntry -> vestibuleCenter -> innerDoorPos.
 */
export interface BuildingLayout {
  worldSize: { w: number; h: number };
  stoopStart: Vec2; // sidewalk at the foot of the stoop steps
  stoopTop: Vec2; // top landing of the stoop
  holdDoorPos: Vec2; // where Jacky stands on the landing to hold the outer door
  outerDoorPos: Vec2; // threshold centre of the outer doorway
  outerDoorHinge: Vec2; // bottom of the hinge (left) jamb
  outerDoorHingeTop: Vec2; // top of the hinge (left) jamb
  outerDoorWidth: number; // empty opening width (px)
  outerDoorHeight: number; // leaf height from hinge top to hinge bottom (px)
  outerDoorRect: Rect; // bounding box of the empty opening (door leaf drawn by code)
  pillarWalkY: number; // y to walk along from doorway into the vestibule
  vestibuleEntry: Vec2; // first floor point inside the vestibule cutaway
  vestibuleCenter: Vec2;
  vestibuleFloor: Vec2[]; // floor diamond: left, back, right, front
  lightSwitchPos: Vec2; // wall switch plate centre (not a floor point)
  innerDoorPos: Vec2; // floor point in front of the inner vestibule door
  innerDoorRect: Rect;
  neighborStart: Vec2;
  neighborWaitInner: Vec2;
  stoopLampPos: Vec2; // exterior sconce glow centre
  vestibuleLampPos: Vec2; // vestibule ceiling light centre
}

export const DEFAULT_BUILDING_LAYOUT: BuildingLayout = {
  worldSize: { w: 640, h: 360 },
  stoopStart: { x: 232, y: 330 },
  stoopTop: { x: 292, y: 236 },
  holdDoorPos: { x: 296, y: 228 },
  outerDoorPos: { x: 323, y: 222 },
  outerDoorHinge: { x: 308, y: 218 },
  outerDoorHingeTop: { x: 308, y: 130 },
  outerDoorWidth: 31,
  outerDoorHeight: 88,
  outerDoorRect: { x: 308, y: 130, w: 31, h: 92 },
  pillarWalkY: 222,
  vestibuleEntry: { x: 410, y: 222 },
  vestibuleCenter: { x: 470, y: 220 },
  vestibuleFloor: [
    { x: 390, y: 222 },
    { x: 480, y: 178 },
    { x: 560, y: 215 },
    { x: 455, y: 262 },
  ],
  lightSwitchPos: { x: 491, y: 124 },
  innerDoorPos: { x: 518, y: 204 },
  innerDoorRect: { x: 503, y: 76, w: 46, h: 126 },
  neighborStart: { x: 120, y: 334 },
  neighborWaitInner: { x: 538, y: 212 },
  stoopLampPos: { x: 261, y: 123 },
  vestibuleLampPos: { x: 458, y: 84 },
};

export interface PixelAssets {
  // 640x360 true-pixel 2:1 isometric backdrops
  isoStreet: HTMLImageElement | null;
  isoSubwayPlatform: HTMLImageElement | null;
  isoLastBlock: HTMLImageElement | null;
  isoApartment: HTMLImageElement | null;
  isoBuildingEntrance: HTMLImageElement | null;

  // Foreground depth-occlusion layers
  occStreetLamp: HTMLImageElement | null;
  occPlatformColumns: HTMLImageElement | null;
  occBlockTree: HTMLImageElement | null;
  occAptTable: HTMLImageElement | null;
  occBuildingDoorframe: HTMLImageElement | null; // right jamb/brick pillar + right stoop railing

  // Animated studio_64 character sprite sheets
  cookCoatWalk: HTMLImageElement | null; // 512x256 (8 frames x 4 rows: SE, SW, NE, NW)
  cookEatBowl: HTMLImageElement | null; // 256x128 (4 frames x 2 rows: SE, SW)
  cookIndoor: HTMLImageElement | null;

  // Family cast (standing & true knees-bent seated sprites)
  partner: HTMLImageElement | null;
  child: HTMLImageElement | null;
  partnerSeated: HTMLImageElement | null;
  childSeated: HTMLImageElement | null;

  // Neighborhood cast & 9 diverse SantaCon Santas
  shopper: HTMLImageElement | null;
  commuterSeated: HTMLImageElement | null;
  traveler: HTMLImageElement | null; // 31x56 commuter, faces SW, left hand reaching for luggage
  santaHatless: HTMLImageElement | null;
  santaBeard: HTMLImageElement | null;
  santaWave: HTMLImageElement | null;
  santaPuffy: HTMLImageElement | null;
  santaSweater: HTMLImageElement | null;
  santaElf: HTMLImageElement | null;
  santaCool: HTMLImageElement | null;
  santaCocoa: HTMLImageElement | null;
  santaReindeer: HTMLImageElement | null;

  // NYC protective animals
  bodegaCat: HTMLImageElement | null;
  ratGuard: HTMLImageElement | null;

  // True-pixel isometric props & vehicles
  bowl: HTMLImageElement | null;
  bagClosed: HTMLImageElement | null;
  mandarin: HTMLImageElement | null;
  anthora: HTMLImageElement | null;
  santaHat: HTMLImageElement | null;
  car: HTMLImageElement | null;
  taxi: HTMLImageElement | null;
  subwayCar: HTMLImageElement | null;
  chairFr: HTMLImageElement | null;
  suitcase: HTMLImageElement | null; // 18x22
  slippers: HTMLImageElement | null; // 16x10
  peeledMandarin: HTMLImageElement | null; // 12x10
  boots: HTMLImageElement | null; // 11x5, his brown boots left on the mat

  // Authored exact coordinate manifests
  apartmentLayout: ApartmentLayout;
  buildingLayout: BuildingLayout;

  // Optional frame sheets derived from the stills (anim_manifest.json).
  // A missing sheet or clip means "draw the still" (see animRect).
  anims: Partial<Record<AnimKey, SpriteAnim>>;
}

export type ImageAssetKey = Exclude<
  keyof PixelAssets,
  'apartmentLayout' | 'buildingLayout' | 'anims'
>;

/** Asset keys that may have a frame sheet, plus sheet-only keys. */
export type AnimKey = ImageAssetKey | 'cookCoatIdle';

/**
 * One clip = one row of the sheet. `frames[i]` is a column index and `ms[i]`
 * how long it holds. Every cell is cellW x cellH with the foot anchor at the
 * bottom-centre, identical to the still it was derived from.
 */
export interface AnimClip {
  row: number;
  frames: number[];
  ms: number[];
  loop: boolean;
}

export interface SpriteAnim {
  img: HTMLImageElement;
  cellW: number;
  cellH: number;
  clips: Record<string, AnimClip>;
}

export interface AnimRect {
  img: HTMLImageElement;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Column index within the clip's row (handy for syncing footsteps). */
  frame: number;
}

interface RawClip {
  row: number;
  frames: number | number[];
  ms: number | number[];
  loop?: boolean;
}

interface RawAnimEntry {
  file: string;
  cellW: number;
  cellH: number;
  clips: Record<string, RawClip>;
}

function normalizeClip(raw: RawClip): AnimClip | null {
  const frames = typeof raw.frames === 'number' ? Array.from({ length: raw.frames }, (_, i) => i) : raw.frames;
  if (!Array.isArray(frames) || frames.length === 0) return null;
  const ms = typeof raw.ms === 'number' ? frames.map(() => raw.ms as number) : raw.ms;
  if (!Array.isArray(ms) || ms.length !== frames.length || ms.some((m) => !(m > 0))) return null;
  return { row: raw.row | 0, frames, ms, loop: raw.loop !== false };
}

/**
 * Pick the source rect for `clip` at time `tMs` (any deterministic clock:
 * scene time or capture frame time, never wall time). Looping clips wrap;
 * one-shot clips hold their last frame. Returns null when the sheet or clip is
 * missing, in which case the caller draws the still exactly as before.
 */
export function animRect(assets: PixelAssets, key: AnimKey, clip: string, tMs: number): AnimRect | null {
  const a = assets.anims?.[key];
  if (!a) return null;
  const c = a.clips[clip];
  if (!c) return null;
  const total = c.ms.reduce((s, m) => s + m, 0);
  let t = Number.isFinite(tMs) ? Math.max(0, tMs) : 0;
  t = c.loop ? t % total : Math.min(t, total - 0.001);
  let i = 0;
  while (i < c.frames.length - 1 && t >= c.ms[i]) {
    t -= c.ms[i];
    i++;
  }
  const col = c.frames[i];
  return { img: a.img, sx: col * a.cellW, sy: c.row * a.cellH, sw: a.cellW, sh: a.cellH, frame: col };
}

/** Total length of a clip in ms (0 when missing). */
export function animDuration(assets: PixelAssets, key: AnimKey, clip: string): number {
  const c = assets.anims?.[key]?.clips[clip];
  return c ? c.ms.reduce((s, m) => s + m, 0) : 0;
}

async function loadAnims(
  base: string,
  onSettle: () => void,
): Promise<Partial<Record<AnimKey, SpriteAnim>>> {
  const out: Partial<Record<AnimKey, SpriteAnim>> = {};
  let manifest: Record<string, RawAnimEntry> = {};
  try {
    const res = await fetch(`${base}anim_manifest.json`);
    if (res.ok) manifest = (await res.json()) as Record<string, RawAnimEntry>;
  } catch {
    manifest = {};
  }
  onSettle();
  await Promise.all(
    Object.entries(manifest).map(async ([key, entry]) => {
      if (!entry || typeof entry.file !== 'string') return;
      const img = await loadImage(`${base}${entry.file}`);
      if (!img || !(entry.cellW > 0) || !(entry.cellH > 0)) return;
      const clips: Record<string, AnimClip> = {};
      for (const [name, raw] of Object.entries(entry.clips ?? {})) {
        const c = normalizeClip(raw);
        if (!c) continue;
        // Reject clips that point outside the sheet rather than draw garbage.
        const cols = Math.floor(img.width / entry.cellW);
        const rows = Math.floor(img.height / entry.cellH);
        if (c.row >= rows || c.frames.some((f) => f < 0 || f >= cols)) continue;
        clips[name] = c;
      }
      out[key as AnimKey] = { img, cellW: entry.cellW, cellH: entry.cellH, clips };
    }),
  );
  return out;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadApartmentLayout(src: string): Promise<ApartmentLayout> {
  try {
    const res = await fetch(src);
    if (!res.ok) return DEFAULT_APARTMENT_LAYOUT;
    const data = (await res.json()) as Partial<ApartmentLayout>;
    return {
      ...DEFAULT_APARTMENT_LAYOUT,
      ...data,
      doorGreet: {
        ...DEFAULT_APARTMENT_LAYOUT.doorGreet,
        ...(data.doorGreet ?? {}),
      },
    };
  } catch {
    return DEFAULT_APARTMENT_LAYOUT;
  }
}

async function loadBuildingLayout(src: string): Promise<BuildingLayout> {
  try {
    const res = await fetch(src);
    if (!res.ok) return DEFAULT_BUILDING_LAYOUT;
    const data = (await res.json()) as Partial<BuildingLayout>;
    return { ...DEFAULT_BUILDING_LAYOUT, ...data };
  } catch {
    return DEFAULT_BUILDING_LAYOUT;
  }
}

export function createEmptyAssets(): PixelAssets {
  return {
    isoStreet: null,
    isoSubwayPlatform: null,
    isoLastBlock: null,
    isoApartment: null,
    isoBuildingEntrance: null,
    occStreetLamp: null,
    occPlatformColumns: null,
    occBlockTree: null,
    occAptTable: null,
    occBuildingDoorframe: null,
    cookCoatWalk: null,
    cookEatBowl: null,
    cookIndoor: null,
    partner: null,
    child: null,
    partnerSeated: null,
    childSeated: null,
    shopper: null,
    commuterSeated: null,
    traveler: null,
    santaHatless: null,
    santaBeard: null,
    santaWave: null,
    santaPuffy: null,
    santaSweater: null,
    santaElf: null,
    santaCool: null,
    santaCocoa: null,
    santaReindeer: null,
    bodegaCat: null,
    ratGuard: null,
    bowl: null,
    bagClosed: null,
    mandarin: null,
    anthora: null,
    santaHat: null,
    car: null,
    taxi: null,
    subwayCar: null,
    chairFr: null,
    suitcase: null,
    slippers: null,
    peeledMandarin: null,
    boots: null,
    apartmentLayout: DEFAULT_APARTMENT_LAYOUT,
    buildingLayout: DEFAULT_BUILDING_LAYOUT,
    anims: {},
  };
}

/**
 * Load every asset. `onProgress(loaded, total)` fires once per image/json as
 * it settles (success or failure both count); total = images + 3 manifests.
 * Animation sheets load after their manifest and are not counted, so the bar
 * never moves backwards.
 */
export async function loadPixelAssets(
  onProgress?: (loaded: number, total: number) => void,
): Promise<PixelAssets> {
  const b = './assets/pixel/';
  const entries: Array<[ImageAssetKey, string]> = [
    ['isoStreet', 'iso_street.png'],
    ['isoSubwayPlatform', 'iso_subway_platform.png'],
    ['isoLastBlock', 'iso_last_block.png'],
    ['isoApartment', 'iso_apartment.png'],
    ['isoBuildingEntrance', 'iso_building_entrance.png'],
    ['occStreetLamp', 'occ_street_lamp.png'],
    ['occPlatformColumns', 'occ_platform_columns.png'],
    ['occBlockTree', 'occ_block_tree.png'],
    ['occAptTable', 'occ_apt_table.png'],
    ['occBuildingDoorframe', 'occ_building_doorframe.png'],
    ['cookCoatWalk', 'cook_coat_walk.png'],
    ['cookEatBowl', 'cook_eat_bowl.png'],
    ['cookIndoor', 'char_cook_indoor.png'],
    ['partner', 'char_partner.png'],
    ['child', 'char_child.png'],
    ['partnerSeated', 'char_partner_seated.png'],
    ['childSeated', 'char_child_seated.png'],
    ['shopper', 'char_shopper.png'],
    ['commuterSeated', 'char_commuter_seated.png'],
    ['traveler', 'char_traveler.png'],
    ['santaHatless', 'char_santa_hatless.png'],
    ['santaBeard', 'char_santa_beard.png'],
    ['santaWave', 'char_santa_wave.png'],
    ['santaPuffy', 'char_santa_puffy.png'],
    ['santaSweater', 'char_santa_sweater.png'],
    ['santaElf', 'char_santa_elf.png'],
    ['santaCool', 'char_santa_cool.png'],
    ['santaCocoa', 'char_santa_cocoa.png'],
    ['santaReindeer', 'char_santa_reindeer.png'],
    ['bodegaCat', 'char_bodega_cat.png'],
    ['ratGuard', 'char_rat_guard.png'],
    ['bowl', 'prop_bowl.png'],
    ['bagClosed', 'prop_bag_closed.png'],
    ['mandarin', 'prop_mandarin.png'],
    ['anthora', 'prop_anthora.png'],
    ['santaHat', 'prop_santa_hat.png'],
    ['car', 'prop_car.png'],
    ['taxi', 'prop_taxi.png'],
    ['subwayCar', 'prop_subway_car.png'],
    ['chairFr', 'prop_chair_fr.png'],
    ['suitcase', 'prop_suitcase.png'],
    ['slippers', 'prop_slippers.png'],
    ['peeledMandarin', 'prop_peeled_mandarin.png'],
    ['boots', 'prop_boots.png'],
  ];

  const total = entries.length + 3;
  let done = 0;
  const settle = () => {
    done++;
    try {
      onProgress?.(done, total);
    } catch {
      // a UI callback must never break loading
    }
  };
  const tick = <T,>(p: Promise<T>): Promise<T> =>
    p.then((v) => {
      settle();
      return v;
    });

  const [loaded, apartmentLayout, buildingLayout, anims] = await Promise.all([
    Promise.all(entries.map(([, file]) => tick(loadImage(`${b}${file}`)))),
    tick(loadApartmentLayout(`${b}apartment_layout.json`)),
    tick(loadBuildingLayout(`${b}building_layout.json`)),
    loadAnims(b, settle),
  ]);

  const out = createEmptyAssets();
  entries.forEach(([key], idx) => {
    out[key] = loaded[idx];
  });
  out.apartmentLayout = apartmentLayout;
  out.buildingLayout = buildingLayout;
  out.anims = anims;
  return out;
}
