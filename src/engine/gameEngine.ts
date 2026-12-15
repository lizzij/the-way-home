/**
 * The Way Home / 回家的路 (v0.8) — direct-control pixel game engine.
 *
 * - Jacky is steered directly (WASD/Arrows via setMoveInput, or tap-to-walk) inside
 *   walkable isometric lanes with gentle sliding collision (never traps progress).
 * - One nearby ContextAction at a time (Hold / Light / Keys / Hang / Slippers / Pull /
 *   Sit / Pet / Enter / Exit) with a crisp in-world pixel focus outline.
 * - Five grounded scenes: subway platform -> snowy street -> SantaCon block ->
 *   building entrance -> apartment (doorway greeting + cozy cutaway dinner, open-ended).
 * - Deterministic capture mode (enterCaptureShot + stepFrame) drives the exact same
 *   simulation and renderer with scripted genuine input for the 16:9 montage
 *   (pure gameplay: no rings, outlines, pills or text are ever drawn in capture).
 */
import { drawNeighborAvatar } from '../art/avatarRenderer';
import { HUMAN_COAT_PALETTES, HUMAN_STAND_FRAME, SKIN_PALETTES } from '../art/humanSprites';
import {
  applySceneGrade,
  createSnowField,
  drawBreath,
  drawGroundShadow,
  drawLightPool,
  drawPedSignal,
  drawPixelBench,
  drawPixelFocusOutline,
  drawPixelInputRing,
  drawPixelLamppost,
  drawSnowCover,
  drawSnowField,
  drawSnowFootprint,
  drawSteam,
  drawTransition,
  drawWarmPixelGlow,
  hash2,
  mulberry32,
  type Rng,
  SCENE_SHADOW_LEAN,
  SCENE_SNOW_EXCLUDE,
  type SceneGradeId,
  type SnowField,
  type SnowLight,
} from '../art/pixelHelpers';
import {
  BUILDING_STOOP_LAMP_GLOBE,
  drawApartmentFloorLights,
  drawApartmentWarmthLights,
  drawBuildingFloorLights,
  drawBuildingTopLights,
  drawCabLights,
  drawLastBlockFloorLights,
  drawLastBlockTopLights,
  drawStreetFloorLights,
  drawStreetTopLights,
  drawSubwayTrainFloorLights,
  LB_LAMP_GLOBE,
  STREET_CORNER_LAMP_GLOBE,
  STREET_ROAD_CLIP_POLY,
} from '../art/sceneLighting';
import { drawApartmentTributes, drawChangfenCart, drawNeighborWindows, drawNightWorkerAndZongzi } from '../art/tributeDetails';
import { dialogLine, type Lang, STRINGS } from '../i18n/strings';
import { animDuration, animRect, type AnimKey, type BuildingLayout, type PixelAssets } from './assetLoader';
import type {
  AvatarConfig,
  CaptureShot,
  ContextAction,
  ContextVerbKey,
  DiscoveryToast,
  EmoteKey,
  EngineSound,
  EngineStateSnapshot,
  FootSurface,
  IsoDir,
  LedgerEntry,
  RoomEvent,
  RoomSnapshot,
  SceneId,
  SharedJackyState,
  SharedWorldState,
  SubtitleState,
  Vec2,
  WalkerProfile,
} from './types';

export interface CompanionHooks {
  onLocalMove?: (x: number, y: number, dir: IsoDir, moving: boolean, umbrellaOpen: boolean, force?: boolean) => void;
  onInteract?: (action: string) => void;
  onDoorHold?: (held: boolean) => void;
  onEmote?: (emote: EmoteKey) => void;
  onUmbrellaToggle?: (open: boolean) => void;
  onRosterChange?: (
    roomCode: string,
    mode: 'live' | 'local',
    players: Array<{ id: string; name: string; avatar: AvatarConfig }>,
  ) => void;
  onLocalWalkComplete?: (profile: WalkerProfile) => void;
}

interface RemoteRenderState {
  id: string;
  name: string;
  avatar: AvatarConfig;
  x: number;
  y: number;
  tx: number;
  ty: number;
  dir: IsoDir;
  moving: boolean;
  animTime: number;
  stepDist: number;
  stepSide: number;
  umbrellaOpen: boolean;
  holdingDoor: boolean;
  emote: EmoteKey | null;
}

interface LocalWalkerState extends PlayerState {
  umbrellaOpen: boolean;
  emote: EmoteKey | null;
  emoteUntil: number;
}

export const WORLD_W = 640;
export const WORLD_H = 360;

const SCENE_ORDER: SceneId[] = ['subway_platform', 'street', 'last_block', 'building', 'apartment'];
const CAPTURE_DT = 1 / 30;

export interface EngineCallbacks {
  onHudUpdate: (sceneIndex: number, showHud: boolean) => void;
  onSubtitleChange: (subtitle: SubtitleState | null) => void;
  onHintChange: (hint: string | null) => void;
  onDiscoveryChange: (toast: DiscoveryToast | null) => void;
  onContextActionChange: (action: ContextAction | null) => void;
  onFamilyMessage: (visible: boolean) => void;
  onDedicationChange: (showDedication: boolean, showReplay: boolean) => void;
}

export interface ViewportInfo {
  scale: number; // css px per world px
  deviceScale: number; // device px per world px
  camX: number;
  camY: number;
  viewW: number;
  viewH: number;
  cssW: number;
  cssH: number;
  dpr: number;
}

// ---------------------------------------------------------------------------
// Math & geometry helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOut(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function pointInPoly(p: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i];
    const yi = p[i + 1];
    const xj = p[j];
    const yj = p[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

type Shape =
  | { k: 'poly'; p: number[] }
  | { k: 'cap'; ax: number; ay: number; bx: number; by: number; r: number }
  | { k: 'circ'; x: number; y: number; r: number }
  | { k: 'ell'; x: number; y: number; rx: number; ry: number };

function inShape(s: Shape, x: number, y: number): boolean {
  switch (s.k) {
    case 'poly':
      return pointInPoly(s.p, x, y);
    case 'cap':
      return distToSeg(x, y, s.ax, s.ay, s.bx, s.by) <= s.r;
    case 'circ':
      return dist(x, y, s.x, s.y) <= s.r;
    case 'ell': {
      const dx = (x - s.x) / s.rx;
      const dy = (y - s.y) / s.ry;
      return dx * dx + dy * dy <= 1;
    }
  }
}

function dirFromDelta(dx: number, dy: number, fallback: IsoDir): IsoDir {
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return fallback;
  // True isometric quadrant mapping with a tiny (~6%) deadband hysteresis around
  // the horizontal and vertical axes so near-axis walking never flickers NE <-> SE.
  const dead = len * 0.06;
  const east = Math.abs(dx) < dead ? fallback === 'SE' || fallback === 'NE' : dx > 0;
  const south = Math.abs(dy) < dead ? fallback === 'SE' || fallback === 'SW' : dy > 0;
  if (south) return east ? 'SE' : 'SW';
  return east ? 'NE' : 'NW';
}

// --- Isometric floor axes -------------------------------------------------
// Sprites only have 4 diagonal facings, so anyone walking on another heading looks like they
// are crab-walking. Escorts therefore walk strictly along the two 2:1 floor axes.
type IsoAxis = 'u' | 'w';
const ISO_U: Vec2 = { x: 2 / Math.sqrt(5), y: 1 / Math.sqrt(5) }; // + = SE, - = NW
const ISO_W: Vec2 = { x: 2 / Math.sqrt(5), y: -1 / Math.sqrt(5) }; // + = NE, - = SW
const ISO_K = 1 / (0.8 * Math.sqrt(5));

/** Decompose a screen vector into components along ISO_U (a) and ISO_W (b). */
function isoComponents(vx: number, vy: number): { a: number; b: number } {
  return { a: (vx + 2 * vy) * ISO_K, b: (vx - 2 * vy) * ISO_K };
}

function isoUnit(d: IsoDir): Vec2 {
  return d === 'SE' ? ISO_U : d === 'NW' ? { x: -ISO_U.x, y: -ISO_U.y } : d === 'NE' ? ISO_W : { x: -ISO_W.x, y: -ISO_W.y };
}

/**
 * Follow a group heading: keep motion inside a narrow cone around the heading's diagonal so a
 * walker always faces where they go (never a staircase of NE/SE flips). Null = target is behind.
 */
function coneVector(vx: number, vy: number, heading: IsoDir, tan = 0.45): Vec2 | null {
  const H = isoUnit(heading);
  const along = vx * H.x + vy * H.y;
  if (along <= 0.5) return null;
  const P = { x: -H.y, y: H.x };
  const lim = along * tan + 0.3;
  const perp = clamp(vx * P.x + vy * P.y, -lim, lim);
  return { x: H.x * along + P.x * perp, y: H.y * along + P.y * perp };
}

function isoDirFor(axis: IsoAxis, sgn: number): IsoDir {
  return axis === 'u' ? (sgn >= 0 ? 'SE' : 'NW') : sgn >= 0 ? 'NE' : 'SW';
}

/** Keep walking on the current axis until the other one clearly dominates (no zig-zag flicker). */
function pickIsoAxis(cur: IsoAxis, a: number, b: number): IsoAxis {
  const ca = Math.abs(a);
  const cb = Math.abs(b);
  if (cur === 'u') return (ca < 1.5 && cb > 1.5) || cb > ca * 2.2 ? 'w' : 'u';
  return (cb < 1.5 && ca > 1.5) || ca > cb * 2.2 ? 'u' : 'w';
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

interface PlayerState {
  x: number;
  y: number;
  dir: IsoDir;
  moving: boolean;
  anim: number;
  outfit: 'coat' | 'indoor';
  hasBag: boolean;
  seated: boolean;
  tension: number;
  coatSnow: number;
  holdingDoor: boolean;
  lockT: number; // > 0 while a short action animation plays (input ignored)
  reachT: number; // keys reach animation timer
  brushT: number; // snow brush animation timer
  nodT: number;
  stepAcc: number;
  stepSide: number;
  bagSway: number;
  speedScale: number;
  walkPhase: number; // 0..1 through the two-step walk cycle (distance driven)
  speedK: number; // 0..1 eased walk speed (weight on start/stop)
  lastUx: number;
  lastUy: number;
  dirHoldT: number;
  turnDir: IsoDir; // camera-facing in-between pose shown briefly on a reversal
  turnT: number;
}

type NpcSprite =
  | 'traveler'
  | 'santaHatless'
  | 'santaSweater'
  | 'santaBeard'
  | 'santaWave'
  | 'santaPuffy'
  | 'santaElf'
  | 'santaCool'
  | 'santaCocoa'
  | 'santaReindeer'
  | 'shopper'
  | 'partner'
  | 'child'
  | 'commuter';

interface Npc {
  id: string;
  sprite: NpcSprite;
  nativeFacesLeft: boolean;
  x: number;
  y: number;
  dir: IsoDir;
  moving: boolean;
  anim: number;
  visible: boolean;
  alpha: number;
  path: Vec2[];
  speed: number;
  state: string;
  t: number;
  nodT: number;
  carry: 'bag' | 'shopping' | 'suitcase' | null;
  seated: boolean;
  vk?: number; // eased walk speed 0..1
  /** Walking extras use the 4-direction neighbor rig (real back/side views) instead of a front-only still. */
  avatar?: AvatarConfig;
  /** Only use `avatar` while walking (painted sprite when standing or seated). */
  avatarWhenMoving?: boolean;
}

/** 4-direction neighbor-rig looks for extras who walk (front-only stills can't turn). */
const SANTA_WALKER_GREEN: AvatarConfig = {
  species: 'human', skin: 'golden', hair: 'short', hairColor: 'espresso', facialHair: 'none', build: 'adult',
  outfit: 'coat', coat: 'pine', scarf: 'cream', hat: 'santa', accessory: 'none', carry: 'none',
};
const SANTA_WALKER_STRIPE: AvatarConfig = {
  species: 'human', skin: 'olive', hair: 'curly', hairColor: 'ink', facialHair: 'none', build: 'youth',
  outfit: 'puffer', coat: 'burgundy', scarf: 'sage', hat: 'santa', accessory: 'none', carry: 'none',
};
const STREET_CROSSER: AvatarConfig = {
  species: 'human', skin: 'warm', hair: 'short', hairColor: 'chestnut', facialHair: 'stubble', build: 'adult',
  outfit: 'long_coat', coat: 'charcoal', scarf: 'red', hat: 'beanie', accessory: 'none', carry: 'none',
};

const JACKY_INDOOR: AvatarConfig = {
  species: 'human', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult',
  outfit: 'coat', coat: 'snow', scarf: 'none', hat: 'none', accessory: 'none', carry: 'none',
};
const FAMILY_PARTNER_WALK: AvatarConfig = {
  species: 'human', skin: 'warm', hair: 'long', hairColor: 'ink', facialHair: 'none', build: 'adult',
  outfit: 'coat', coat: 'pine', scarf: 'none', hat: 'none', accessory: 'none', carry: 'none',
};
const FAMILY_CHILD_WALK: AvatarConfig = {
  species: 'human', skin: 'warm', hair: 'bob', hairColor: 'ink', facialHair: 'none', build: 'child',
  outfit: 'coat', coat: 'ochre', scarf: 'none', hat: 'none', accessory: 'none', carry: 'none',
};

function makeNpc(id: string, sprite: NpcSprite, x: number, y: number, nativeFacesLeft = false): Npc {
  return {
    id,
    sprite,
    nativeFacesLeft,
    x,
    y,
    dir: 'SE',
    moving: false,
    anim: 0,
    visible: true,
    alpha: 1,
    path: [],
    speed: 34,
    state: 'idle',
    t: 0,
    nodT: 0,
    carry: null,
    seated: false,
  };
}

interface Footprint {
  x: number;
  y: number;
  dirX: number;
  age: number;
}

interface StreetCar {
  kind: 'taxi' | 'car';
  s: number; // distance along path from spawn
  speed: number;
  braked: boolean;
}

interface ActionDef {
  id: string;
  verbKey: ContextVerbKey;
  pos: Vec2; // object focus point (floor) for outline & pill anchor
  stand: Vec2; // proximity measured from Jacky's feet to here
  radius: number;
  holdable: boolean;
  outline: { rx: number; ry: number; top: number };
  isActive?: () => boolean;
  setHeld?: (held: boolean) => void;
  trigger?: () => void;
}

interface SceneGeom {
  walk: Shape[];
  blockers: Shape[];
  nav: Vec2[];
}

interface TransitionState {
  to: SceneId;
  phase: 'out' | 'hold' | 'in';
  t: number;
  kind: 'dither' | 'warm';
  outS: number;
  holdS: number;
  inS: number;
}

/** One of the SantaCon neighbors on the last block. */
interface Santa {
  n: Npc;
  home: Vec2; // where they stand with friends before Jacky arrives
  phase: number; // per-Santa animation phase (seconds)
  yieldK: number; // px stepped toward the building line (grows only)
  walkTo: Vec2 | null; // walkers: their own stoop a stretch down the block
  slot: Vec2; // walkers: offset from Jacky while walking alongside
  wState: 'home' | 'walk' | 'stopped';
  axis?: IsoAxis;
}

// --- Street path constants (2:1 diagonal avenue crossing the right crosswalk) ---
const CAR_PATH_START: Vec2 = { x: 780, y: 118 };
const CAR_DIR: Vec2 = { x: -2 / Math.sqrt(5), y: 1 / Math.sqrt(5) };
const CAR_STOP_S = 330; // centre distance where cars wait behind the crosswalk
const CAR_END_S = 1060;

const CROSSWALK_POLY = [326, 277, 372, 255, 494, 314, 454, 342];
const SNOW_LANE_POLY = [0, 151, 60, 168, 205, 220, 244, 241, 268, 259, 300, 279, 250, 266, 200, 246, 150, 226, 100, 206, 50, 186, 0, 167];
const SNOW_RIDGE = { ax: 62, ay: 172, bx: 206, by: 224, r: 4 };
const STREET_LAMPS: Array<{ x: number; y: number; h: number }> = [
  { x: 82, y: 199, h: 60 },
  { x: 198, y: 246, h: 60 },
];
/** 肠粉 rice-roll cart resting by the striped-awning shop window (bottom-center). */
const CHANGFEN_CART: Vec2 = { x: 120, y: 180 };
/** Tired night-shift neighbor by the corner, a step from where Jacky waits for the light. */
const NIGHT_WORKER: Vec2 = { x: 386, y: 246 };
/** Zongzi share takes ~2.2 s from Jacky's nod to the heart fading. */
const ZONGZI_SHARE_S = 2.2;

interface AmbientWalkerState {
  id: string;
  name: string;
  avatar: AvatarConfig;
  x: number;
  y: number;
  dir: IsoDir;
  moving: boolean;
  animTime: number;
  stepDist: number;
  stepSide: number;
  slotDx: number;
  slotDy: number;
  speed: number;
  phase: number;
  vxSmooth: number;
  vySmooth: number;
  dirHoldT: number;
  axis: IsoAxis;
  emote: EmoteKey | null;
  emoteT: number;
  nextEmoteAt: number;
}

const DEFAULT_ESCORT_WALKERS: LedgerEntry[] = [
  {
    id: 'escort-1',
    name: 'Robot',
    avatar: { species: 'robot', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'gold', hat: 'santa', accessory: 'blush', carry: 'lantern' },
    wish: 'walk_together',
    completedAt: '',
  },
  {
    id: 'escort-2',
    name: 'Grandma Mei',
    avatar: { species: 'human', skin: 'warm', hair: 'bun', hairColor: 'silver', facialHair: 'none', build: 'elder', outfit: 'long_coat', coat: 'plum', scarf: 'cream', hat: 'none', accessory: 'cane', carry: 'chrysanthemum' },
    wish: 'warm_noodles',
    completedAt: '',
  },
  {
    id: 'escort-3',
    name: 'Snowman',
    avatar: { species: 'snowman', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'red', hat: 'santa', accessory: 'blush', carry: 'mandarin' },
    wish: 'safe_home',
    completedAt: '',
  },
  {
    id: 'escort-4',
    name: 'Marcus',
    avatar: { species: 'human', skin: 'deep', hair: 'afro', hairColor: 'ink', facialHair: 'stubble', build: 'adult', outfit: 'puffer', coat: 'ochre', scarf: 'gold', hat: 'none', accessory: 'headphones', carry: 'boba' },
    wish: 'walk_together',
    completedAt: '',
  },
  {
    id: 'escort-5',
    name: 'Mochi',
    avatar: { species: 'cat', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'red', hat: 'santa', accessory: 'blush', carry: 'zongzi' },
    wish: 'safe_home',
    completedAt: '',
  },
  {
    id: 'escort-6',
    name: 'Nadia',
    avatar: { species: 'human', skin: 'olive', hair: 'hijab', hairColor: 'espresso', facialHair: 'none', build: 'adult', outfit: 'long_coat', coat: 'navy', scarf: 'sage', hat: 'none', accessory: 'glasses', carry: 'lantern' },
    wish: 'safe_home',
    completedAt: '',
  },
];

// --- Subway (mirrored platform) constants ---
const STAIR_A: Vec2 = { x: 418, y: 200 };
const STAIR_B: Vec2 = { x: 536, y: 257 };

// --- SantaCon block (iso_last_block.png) constants ---
// Snowy brownstone sidewalk running SE from the upper-left edge to the right-side stoop.
// Upper-right vertices stay cleanly in front of the iron brownstone stoop fence.
const LB_WALK_POLY = [
  0, 127, 100, 163, 200, 199, 330, 245, 434, 282, 474, 304, 508, 304, 522, 326, 470, 336, 400, 311, 300, 275, 200, 239,
  100, 203, 0, 167,
];
const LB_TREE: Vec2 = { x: 391, y: 310 }; // foreground curb tree trunk base (occBlockTree)
const LB_LAMP = { x: 154, y: 218, headX: 137, headY: 117 }; // painted lamppost base + lamp head
const LB_STOOP: Vec2 = { x: 500, y: 312 }; // foot of the right-side stoop (-> building)
const LB_HAT: Vec2 = { x: 316, y: 274 }; // fallen Santa hat on the sidewalk
/**
 * Six neighbors in Santa suits, loosely gathered by the string-light stoop. They
 * make room as he passes (a short step toward the building line); two of them
 * happen to be going his way and walk a stretch beside him to their own stoop.
 */
const SANTA_CREW: Array<{ sprite: NpcSprite; home: Vec2; walkTo?: Vec2; slot?: Vec2 }> = [
  { sprite: 'santaWave', home: { x: 112, y: 171 } },
  { sprite: 'santaBeard', home: { x: 168, y: 191 }, walkTo: { x: 266, y: 224 }, slot: { x: -42, y: 0 } },
  { sprite: 'santaCocoa', home: { x: 212, y: 207 } },
  { sprite: 'santaSweater', home: { x: 256, y: 222 }, walkTo: { x: 318, y: 244 }, slot: { x: 40, y: 0 } },
  { sprite: 'santaReindeer', home: { x: 298, y: 237 } },
  { sprite: 'santaHatless', home: { x: 348, y: 255 } },
];
/** Unit step from the sidewalk toward the building line (perpendicular to the block). */
const LB_TO_BUILDING: Vec2 = { x: 0.34, y: -0.94 };

// --- Apartment threshold beats (seconds from arriving at the door) ---
const G_DOOR = 0.35; // the door opens from inside before his key reach completes
const G_STEP = 0.95; // he steps gently over the threshold
const G_GREET = 2.05; // a warm beat held in the doorway, then 回来啦。
const G_SLIPPERS = 2.45; // the child sets the slippers down, turned toward him
const G_ACK = 3.15; // he nods softly: 嗯。
const G_BAG = 3.25; // the adult takes the mandarin bag
const G_BRUSH = 3.65; // snow brushed off his shoulders onto the mat
const G_DONE = 5.1; // family heads to the table
const SPARE_CHAIR_SEAT: Vec2 = { x: 330, y: 230 }; // front-left chair seat (the bag rests here)
const SIT_S = 0.45; // easing down onto the chair
/** The whole apartment cutaway up to the ceiling line: no flake draws on the room (the window has its own). */
const APT_CUTAWAY = [335, 58, 460, 118, 460, 236, 310, 308, 176, 242, 176, 132];

/** y range of the last-block sidewalk at a given x (feet), for keeping Santas on it. */
function lbBand(x: number): { top: number; bot: number } {
  const lerpPts = (pts: number[][], xx: number) => {
    if (xx <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (xx <= pts[i][0]) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        return y0 + ((y1 - y0) * (xx - x0)) / (x1 - x0);
      }
    }
    return pts[pts.length - 1][1];
  };
  const top = lerpPts([[0, 127], [100, 163], [200, 199], [330, 245], [440, 262], [482, 300], [508, 302]], x);
  const bot = lerpPts([[0, 167], [100, 203], [200, 239], [300, 275], [400, 311], [470, 336], [522, 336]], x);
  return { top, bot };
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private buffer: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private assets: PixelAssets;
  private sound: EngineSound;
  private cb: EngineCallbacks;

  private lang: Lang = 'en';
  private reducedMotion = false;
  private paused = false;
  private doorToggleMode = false;

  private scene: SceneId = 'title';
  private apartmentPhase: 'door' | 'inside' = 'door';
  private time = 0;
  private sceneTime = 0;
  private frame = 0;
  private rng: Rng = Math.random;

  private capture = false;
  /** Warm light that follows Jacky so he reads at a glance among companions (0 = off). */
  public heroLight = 0.6;
  private captureShot = 0;
  private captureFrame = 0;
  private captureViewH = 320;

  private transition: TransitionState | null = null;
  private fade = 0;

  private player!: PlayerState;
  // Companion multiplayer state (when active, player = Jacky AI/server & localWalker = user!)
  private companionMode = false;
  private companionNetMode: 'live' | 'local' = 'local';
  private myPlayerId = 'local-self';
  private mpRoomCode = 'LOCAL';
  private localProfile: WalkerProfile = {
    name: 'Neighbor',
    avatar: {
      species: 'human',
      skin: 'warm',
      hair: 'short',
      hairColor: 'ink',
      facialHair: 'none',
      build: 'adult',
      outfit: 'coat',
      coat: 'pine',
      scarf: 'cream',
      hat: 'beanie',
      accessory: 'none',
      carry: 'none',
    },
    wish: 'safe_home',
  };
  private localWalker!: LocalWalkerState;
  private remoteWalkers = new Map<string, RemoteRenderState>();
  private pastWalkers: LedgerEntry[] = [];
  private ambientWalkers: AmbientWalkerState[] = [];
  private ambientByeEmoted = false;
  private mpJacky: SharedJackyState = {
    x: 162,
    y: 298,
    dir: 'NE',
    moving: false,
    nodTimer: 0,
    tension: 1,
    coatSnow: 0,
    hasMandarinBag: true,
    shelteredByUmbrella: false,
    stage: 'start',
  };
  private mpWorld: SharedWorldState = {
    mandarinRolled: false,
    mandarinReturned: false,
    mandarinReturnedBy: null,
    mandarinPos: { x: 344, y: 278 },
    subwayMadeRoom: false,
    subwayMadeRoomBy: null,
    crosswalkPressed: false,
    crosswalkPressedBy: null,
    crosswalkForceWalkAt: 999,
    signal: 'wait',
    snowBrushed: false,
    snowBrushedBy: null,
    catPetted: false,
    catPettedBy: null,
    hatReturned: false,
    hatReturnedBy: null,
    blockLaneOpened: false,
    blockLaneOpenedBy: null,
    doorHolders: [],
    outerDoorOpen: 0,
    doorHeldForJacky: false,
    doorHeldBy: null,
    lightOn: false,
    lightBy: null,
    wavedGoodbye: false,
    wavedGoodbyeBy: [],
    jackyEnteredBuilding: false,
    dinnerStartedAt: 0,
  };
  private companionHooks: CompanionHooks | null = null;
  private localStageStartT = 0;
  private localAptStep = 0;
  private localAptStepT = 0;
  private localWalkRecorded = false;
  private lastRosterKey = '';
  private umbrellaShelterHinted = false;
  private visualPops: Array<{ x: number; y: number; kind: 'heart' | 'star' | 'ring'; t: number }> = [];

  private moveInput: Vec2 = { x: 0, y: 0 };
  private path: Vec2[] = [];
  private destination: Vec2 | null = null;
  private stuckT = 0;
  private slideSide = 0;
  private tapRing: { x: number; y: number; t: number } | null = null;
  private hasMoved = false;

  private geom: SceneGeom = { walk: [], blockers: [], nav: [] };
  private actionDefs: ActionDef[] = [];
  private currentAction: ActionDef | null = null;
  private lastActionKey = '';
  private heldAction: ActionDef | null = null;
  private holdSource: 'input' | 'pointer' | null = null;
  private pointerHoldId: number | null = null;

  private subtitle: SubtitleState | null = null;
  private subtitleKey = '';
  private discovery: DiscoveryToast | null = null;
  private discoveryKey = '';
  private hintKey = '';
  private familyMessageUntil = 0;
  private dinnerReached = false;
  private dedicationShown = false;

  // Subway
  private sub = {
    trainT: 0,
    trainSoundPlayed: false,
    travelerState: 'adjust' as 'adjust' | 'zip' | 'aside' | 'gone',
    travelerT: 0,
    travelerNoticed: false,
    suitcase: { x: 432, y: 228 },
    suitcaseUpright: 0,
    nodDone: false,
    ratT: -1,
    rat: { x: 96, y: 346 },
  };
  private traveler!: Npc;
  private commuter!: Npc;
  private commuterBlockT = 0;
  private commuterPassT = 0;

  // Street
  private st = {
    cycleT: 0,
    phase: 'cars' as 'cars' | 'clear' | 'walk',
    footprints: [] as Footprint[],
    cars: [] as StreetCar[],
    catAwake: 0,
    catPetted: false,
    catPetT: 0,
    lastSignal: 'wait' as 'wait' | 'walk',
    changfenLit: 0,
    changfenWoke: false,
    zongziShare: 0,
    zongziStarted: false,
    zongziSoundPlayed: false,
  };
  private pedestrian!: Npc;
  private bystander!: Npc;

  // SantaCon block
  private lb = {
    hatReturned: false,
    hatFlyT: -1,
    hatOnHead: false,
    quietHumPlayed: false,
  };
  private santas: Santa[] = [];
  private lbOcc: { lamp: HTMLCanvasElement | null; tree: HTMLCanvasElement | null } | null = null;

  // Building
  private bd = {
    doorAngle: 0,
    held: false,
    pushT: 0,
    selfOpenT: 0,
    lightOn: false,
    lightLevel: 0,
    innerDoor: 0,
    thanked: false,
    heldForNeighbor: false,
    neighborThrough: false,
    latchPlayed: false,
  };
  private neighbor!: Npc;

  // Apartment
  private ap = {
    greetT: -1,
    greeted: false,
    ackDone: false,
    bagGiven: false,
    slippersOut: 0,
    snowOnMat: 0,
    brushed: false,
    greetSounded: false,
    insideDoor: 1,
    coatHung: false,
    slippersOn: false,
    chairPull: 0,
    chairPulled: false,
    seated: false,
    dinnerT: -1,
    partnerShift: 0,
    bagOnTable: false,
    peeled: 0,
    muffled: false,
    sideFrom: null as Vec2 | null,
    sitT: -1,
    sitFrom: null as Vec2 | null,
    dinnerFlags: { bowl: false, chop: false, line: false, blow: false, bite: false },
  };
  private partner!: Npc;
  private child!: Npc;

  // Seated frame with resting hands (bowl & chopsticks masked out) before the bowl arrives
  private seatedEmpty: HTMLCanvasElement | null = null;
  // Coat-snow pixel maps per sprite frame (shoulder & hair top surfaces)
  private coatSnowMaps: Array<Array<[number, number]>> = [];

  private rafId = 0;
  private lastMs = 0;
  private vp: ViewportInfo = {
    scale: 2,
    deviceScale: 2,
    camX: 0,
    camY: 0,
    viewW: WORLD_W,
    viewH: WORLD_H,
    cssW: 1280,
    cssH: 720,
    dpr: 1,
  };
  private camX = 0;
  private camY = 0;
  private camSnap = true;
  /** Posture arc: tension eases toward this as people make room for him along the way. */
  private tensionTarget = 1;

  constructor(canvas: HTMLCanvasElement, assets: PixelAssets, sound: EngineSound, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context.');
    this.ctx = ctx;
    this.buffer = document.createElement('canvas');
    this.buffer.width = WORLD_W;
    this.buffer.height = WORLD_H;
    const bctx = this.buffer.getContext('2d');
    if (!bctx) throw new Error('Could not initialize offscreen pixel buffer.');
    bctx.imageSmoothingEnabled = false;
    this.bctx = bctx;
    this.assets = assets;
    this.sound = sound;
    this.cb = callbacks;
    this.resetState();
    this.resize();
    if (typeof location !== 'undefined' && /[?&]debug=/.test(location.search)) {
      (window as unknown as Record<string, unknown>).__engine = this;
    }
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  public setAssets(assets: PixelAssets): void {
    this.assets = assets;
    this.buildCoatSnowMaps();
    this.buildSeatedEmpty();
    this.lbOcc = null;
    if (this.scene !== 'title') this.buildGeometry();
  }

  public setLanguage(lang: Lang): void {
    this.lang = lang;
    // Re-localize anything currently on screen
    if (this.subtitle && this.subtitleKey) this.showLine(this.subtitleKey as 'greet' | 'ack' | 'dinner' | 'thanks', this.subtitle.until - this.time, true);
    if (this.discovery && this.discoveryKey) this.showDiscovery(this.discoveryKey as 'catDiscovery' | 'neighborNod', this.discovery.until - this.time, true);
    const hk = this.hintKey;
    this.hintKey = '';
    this.setHint(hk || null);
  }

  public setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.moveInput = { x: 0, y: 0 };
      if (this.holdSource && !this.doorToggleMode) this.releaseHeld();
    }
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public getScene(): SceneId {
    return this.scene;
  }

  public isCaptureMode(): boolean {
    return this.capture;
  }

  public getViewport(): ViewportInfo {
    return this.vp;
  }

  public setDoorToggleMode(on: boolean): void {
    this.doorToggleMode = on;
  }

  public getDoorToggleMode(): boolean {
    return this.doorToggleMode;
  }

  public getContextAction(): ContextAction | null {
    return this.currentAction ? this.toContextAction(this.currentAction) : null;
  }

  public getContextActionCss(): Vec2 | null {
    const a = this.currentAction;
    if (!a) return null;
    const p = this.controlled();
    let y = a.outline.top - 10;
    // Never let the pill cover the controlled walker's or Jacky's face
    if (Math.abs(a.pos.x - p.x) < 30 && y > p.y - 70) y = p.y - 70;
    if (this.companionMode && Math.abs(a.pos.x - this.player.x) < 30 && y > this.player.y - 70) {
      y = Math.min(y, this.player.y - 70);
    }
    return this.worldToCss(a.pos.x, y);
  }

  public worldToCss(wx: number, wy: number): Vec2 {
    return { x: (wx - this.vp.camX) * this.vp.scale, y: (wy - this.vp.camY) * this.vp.scale };
  }

  public cssToWorld(cx: number, cy: number): Vec2 {
    return { x: cx / this.vp.scale + this.vp.camX, y: cy / this.vp.scale + this.vp.camY };
  }

  public startLoop(): void {
    if (this.rafId) return;
    this.lastMs = performance.now();
    const tick = (now: number) => {
      const raw = (now - this.lastMs) / 1000;
      this.lastMs = now;
      if (!this.capture) {
        const dt = clamp(raw, 0.001, 0.05);
        if (!this.paused) this.update(dt);
        this.render();
      }
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public stopLoop(): void {
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  public startGame(): void {
    this.companionMode = false;
    this.capture = false;
    this.paused = false;
    this.rng = Math.random;
    this.resetState();
    this.sound.start?.();
    this.enterScene('subway_platform');
    // Dissolve in from the title (the DOM title card fades out over the same beat)
    this.transition = { to: 'subway_platform', phase: 'in', t: 0, kind: 'dither', outS: 0.01, holdS: 0, inS: 0.7 };
    this.fade = 1;
    this.familyMessageUntil = this.time + 3.5;
    this.cb.onFamilyMessage(true);
  }

  /**
   * Launch multiplayer companion mode: the user controls their own registered
   * neighbor avatar walking alongside Jacky (synced over WebSocket or local AI).
   */
  public startCompanionWalk(
    profile: WalkerProfile,
    mode: 'live' | 'local',
    playerId: string,
    roomCode: string,
    hooks?: CompanionHooks,
    initialPastWalkers?: LedgerEntry[],
  ): void {
    this.companionMode = true;
    this.companionNetMode = mode;
    this.myPlayerId = playerId;
    this.mpRoomCode = roomCode;
    this.localProfile = { name: profile.name, avatar: { ...profile.avatar }, wish: profile.wish };
    this.companionHooks = hooks ?? null;
    this.capture = false;
    this.paused = false;
    this.rng = Math.random;
    this.resetState();
    this.remoteWalkers.clear();
    if (initialPastWalkers && initialPastWalkers.length > 0) {
      this.pastWalkers = initialPastWalkers.filter((w) => w.name !== profile.name).slice(0, 6);
    }
    this.localWalkRecorded = false;
    this.lastRosterKey = '';
    this.umbrellaShelterHinted = false;
    this.resetMpWorld();
    this.sound.start?.();
    this.enterScene('subway_platform');
    this.placeCompanionAtSceneStart('subway_platform');
    this.transition = { to: 'subway_platform', phase: 'in', t: 0, kind: 'dither', outS: 0.01, holdS: 0, inS: 0.7 };
    this.fade = 1;
    this.familyMessageUntil = this.time + 3.8;
    this.cb.onFamilyMessage(true);
    this.emitRoster();
  }

  public isCompanionMode(): boolean {
    return this.companionMode;
  }

  public applyRoomSnapshot(snapshot: RoomSnapshot): void {
    if (!this.companionMode || this.companionNetMode !== 'live') return;
    this.mpRoomCode = snapshot.roomCode;
    this.mpJacky = { ...snapshot.jacky };
    this.mpWorld = { ...snapshot.world, doorHolders: [...snapshot.world.doorHolders], wavedGoodbyeBy: [...snapshot.world.wavedGoodbyeBy] };
    if (snapshot.pastWalkers) this.pastWalkers = snapshot.pastWalkers;

    if (snapshot.scene !== this.scene && !this.transition) {
      this.applyRoomSceneChange(snapshot.scene, snapshot);
      return;
    }

    const seen = new Set<string>();
    for (const rp of snapshot.players) {
      if (rp.id === this.myPlayerId) {
        this.localWalker.holdingDoor = rp.holdingDoor;
        continue;
      }
      seen.add(rp.id);
      const cur = this.remoteWalkers.get(rp.id);
      if (!cur) {
        this.remoteWalkers.set(rp.id, {
          id: rp.id,
          name: rp.name,
          avatar: { ...rp.avatar },
          x: rp.x,
          y: rp.y,
          tx: rp.x,
          ty: rp.y,
          dir: rp.dir,
          moving: rp.moving,
          animTime: 0,
          stepDist: 0,
          stepSide: 0,
          umbrellaOpen: rp.umbrellaOpen,
          holdingDoor: rp.holdingDoor,
          emote: rp.emote,
        });
      } else {
        cur.tx = rp.x;
        cur.ty = rp.y;
        cur.dir = rp.dir;
        cur.moving = rp.moving;
        cur.umbrellaOpen = rp.umbrellaOpen;
        cur.holdingDoor = rp.holdingDoor;
        cur.emote = rp.emote;
      }
    }
    for (const id of Array.from(this.remoteWalkers.keys())) {
      if (!seen.has(id)) this.remoteWalkers.delete(id);
    }
    this.emitRoster();
  }

  public applyRoomSceneChange(next: SceneId, snapshot: RoomSnapshot): void {
    if (!this.companionMode) return;
    this.mpJacky = { ...snapshot.jacky };
    this.mpWorld = { ...snapshot.world, doorHolders: [...snapshot.world.doorHolders], wavedGoodbyeBy: [...snapshot.world.wavedGoodbyeBy] };
    if (snapshot.pastWalkers) this.pastWalkers = snapshot.pastWalkers;
    if (next !== this.scene) {
      this.enterScene(next);
      this.placeCompanionAtSceneStart(next);
      const me = snapshot.players.find((rp) => rp.id === this.myPlayerId);
      if (me && next !== 'apartment') {
        const safe = this.nearestStandable(me.x, me.y, 28);
        this.localWalker.x = safe ? safe.x : me.x;
        this.localWalker.y = safe ? safe.y : me.y;
        this.localWalker.dir = me.dir;
      }
      this.transition = { to: next, phase: 'in', t: 0, kind: 'dither', outS: 0.01, holdS: 0, inS: 0.55 };
      this.fade = 1;
      for (const rp of snapshot.players) {
        if (rp.id === this.myPlayerId) continue;
        const cur = this.remoteWalkers.get(rp.id);
        if (cur) {
          cur.x = rp.x;
          cur.y = rp.y;
          cur.tx = rp.x;
          cur.ty = rp.y;
          cur.dir = rp.dir;
        }
      }
      this.emitRoster();
    }
  }

  public applyRoomEvent(ev: RoomEvent): void {
    if (!this.companionMode) return;
    const actorPos =
      ev.actorId === this.myPlayerId
        ? { x: this.localWalker.x, y: this.localWalker.y }
        : this.remoteWalkers.get(ev.actorId || '') ?? { x: this.player.x, y: this.player.y };

    if (ev.kind === 'player_joined' && ev.actorId !== this.myPlayerId) {
      this.spawnVisualPop(actorPos.x, actorPos.y, 'ring');
      this.spawnVisualPop(actorPos.x, actorPos.y - 26, 'star');
    } else if (ev.kind === 'catch_mandarin') {
      this.sound.playSoftPop?.();
      this.sound.playPaperRustle?.();
      this.player.nodT = 0.85;
      this.spawnVisualPop(this.player.x, this.player.y - 54, 'heart');
      this.spawnVisualPop(actorPos.x, actorPos.y - 24, 'star');
    } else if (ev.kind === 'make_room_subway') {
      this.player.nodT = 0.7;
      this.spawnVisualPop(this.player.x, this.player.y - 54, 'star');
    } else if (ev.kind === 'press_crosswalk') {
      this.sound.playWalkChime?.();
      this.st.phase = 'walk';
      this.st.cycleT = 0;
      this.spawnVisualPop(356, 250, 'star');
      this.spawnVisualPop(this.player.x, this.player.y - 54, 'heart');
    } else if (ev.kind === 'brush_snow') {
      this.sound.playSnowBrush?.();
      this.player.coatSnow = 0;
      this.player.brushT = 0;
      this.player.nodT = 0.8;
      this.spawnVisualPop(this.player.x, this.player.y - 54, 'heart');
    } else if (ev.kind === 'pet_cat') {
      this.petCat();
    } else if (ev.kind === 'return_hat') {
      this.returnSantaHat(true);
      this.spawnVisualPop(actorPos.x, actorPos.y - 28, 'heart');
    } else if (ev.kind === 'door_hold' && ev.held) {
      this.sound.playDoorLatch?.();
      this.spawnVisualPop(this.player.x, this.player.y - 54, 'heart');
    } else if (ev.kind === 'toggle_light') {
      this.bd.lightOn = Boolean(ev.lightOn);
      this.sound.playSwitchClick?.();
    } else if (ev.kind === 'wave_goodbye') {
      this.player.nodT = 0.9;
      this.spawnVisualPop(this.player.x, this.player.y - 54, 'heart');
      this.spawnVisualPop(actorPos.x, actorPos.y - 26, 'star');
    }
  }

  public sendEmote(emote: EmoteKey): void {
    if (!this.companionMode || this.paused || this.scene === 'title') return;
    this.localWalker.emote = emote;
    this.localWalker.emoteUntil = this.time + 2.8;
    if (dist(this.localWalker.x, this.localWalker.y, this.player.x, this.player.y) < 110) {
      this.player.nodT = 0.75;
    }
    if (this.companionNetMode === 'live') {
      this.companionHooks?.onEmote?.(emote);
    } else if (this.scene === 'building' && emote === 'wave' && this.mpJacky.stage === 'goodbye_wait') {
      this.mpWorld.wavedGoodbye = true;
      if (!this.mpWorld.wavedGoodbyeBy.includes(this.localProfile.name)) {
        this.mpWorld.wavedGoodbyeBy.push(this.localProfile.name);
      }
      this.applyRoomEvent({ kind: 'wave_goodbye', actorId: this.myPlayerId, actorName: this.localProfile.name });
    }
  }

  public toggleUmbrella(): boolean {
    if (!this.companionMode || this.localProfile.avatar.carry !== 'umbrella') return false;
    this.localWalker.umbrellaOpen = !this.localWalker.umbrellaOpen;
    this.sound.playPaperRustle?.();
    if (this.companionNetMode === 'live') {
      this.companionHooks?.onUmbrellaToggle?.(this.localWalker.umbrellaOpen);
    }
    return this.localWalker.umbrellaOpen;
  }

  public getCompanionState(): {
    active: boolean;
    mode: 'live' | 'local';
    roomCode: string;
    playerId: string;
    profile: WalkerProfile;
    localWalker: { x: number; y: number; dir: IsoDir; moving: boolean; umbrellaOpen: boolean; emote: EmoteKey | null };
    jacky: { x: number; y: number; dir: IsoDir; moving: boolean; coatSnow: number; stage: string };
    remotePlayers: Array<{ id: string; name: string; x: number; y: number; emote: EmoteKey | null }>;
    world: SharedWorldState;
  } {
    return {
      active: this.companionMode,
      mode: this.companionNetMode,
      roomCode: this.mpRoomCode,
      playerId: this.myPlayerId,
      profile: this.localProfile,
      localWalker: {
        x: Math.round(this.localWalker.x * 10) / 10,
        y: Math.round(this.localWalker.y * 10) / 10,
        dir: this.localWalker.dir,
        moving: this.localWalker.moving,
        umbrellaOpen: this.localWalker.umbrellaOpen,
        emote: this.localWalker.emote,
      },
      jacky: {
        x: Math.round(this.player.x * 10) / 10,
        y: Math.round(this.player.y * 10) / 10,
        dir: this.player.dir,
        moving: this.player.moving,
        coatSnow: Math.round(this.player.coatSnow * 100) / 100,
        stage: this.mpJacky.stage,
      },
      remotePlayers: Array.from(this.remoteWalkers.values()).map((r) => ({
        id: r.id,
        name: r.name,
        x: Math.round(r.x * 10) / 10,
        y: Math.round(r.y * 10) / 10,
        emote: r.emote,
      })),
      world: this.mpWorld,
    };
  }

  private spawnVisualPop(x: number, y: number, kind: 'heart' | 'star' | 'ring'): void {
    this.visualPops.push({ x, y, kind, t: 0 });
    if (this.visualPops.length > 24) this.visualPops.shift();
  }

  private controlled(): PlayerState {
    return this.companionMode ? this.localWalker : this.player;
  }

  private resetMpWorld(): void {
    this.mpWorld = {
      mandarinRolled: false,
      mandarinReturned: false,
      mandarinReturnedBy: null,
      mandarinPos: { x: 344, y: 278 },
      subwayMadeRoom: false,
      subwayMadeRoomBy: null,
      crosswalkPressed: false,
      crosswalkPressedBy: null,
      crosswalkForceWalkAt: 999,
      signal: 'wait',
      snowBrushed: false,
      snowBrushedBy: null,
      catPetted: false,
      catPettedBy: null,
      hatReturned: false,
      hatReturnedBy: null,
      blockLaneOpened: false,
      blockLaneOpenedBy: null,
      doorHolders: [],
      outerDoorOpen: 0,
      doorHeldForJacky: false,
      doorHeldBy: null,
      lightOn: false,
      lightBy: null,
      wavedGoodbye: false,
      wavedGoodbyeBy: [],
      jackyEnteredBuilding: false,
      dinnerStartedAt: 0,
    };
  }

  private placeCompanionAtSceneStart(scene: SceneId): void {
    this.localStageStartT = 0;
    this.localAptStep = 0;
    this.localAptStepT = 0;
    this.localWalker.holdingDoor = false;
    this.localWalker.moving = false;
    this.localWalker.speedK = 0;
    this.localWalker.walkPhase = 0;
    this.companionOverlays = [];
    this.path = [];
    this.destination = null;

    if (scene === 'subway_platform') {
      this.player.x = 162;
      this.player.y = 294;
      this.player.dir = 'NE';
      this.localWalker.x = 198;
      this.localWalker.y = 312;
      this.localWalker.dir = 'NE';
      this.mpJacky.stage = 'start';
      this.mpJacky.x = 162;
      this.mpJacky.y = 294;
      this.mpJacky.dir = 'NE';
    } else if (scene === 'street') {
      this.player.x = 104;
      this.player.y = 198;
      this.player.dir = 'SE';
      this.localWalker.x = 62;
      this.localWalker.y = 184;
      this.localWalker.dir = 'SE';
      this.mpJacky.stage = 'walk_curb';
      this.mpJacky.x = 104;
      this.mpJacky.y = 198;
      this.mpJacky.dir = 'SE';
    } else if (scene === 'last_block') {
      this.player.x = 114;
      this.player.y = 196;
      this.player.dir = 'SE';
      this.localWalker.x = 74;
      this.localWalker.y = 184;
      this.localWalker.dir = 'SE';
      this.mpJacky.stage = 'walk_block';
      this.mpJacky.x = 114;
      this.mpJacky.y = 196;
      this.mpJacky.dir = 'SE';
    } else if (scene === 'building') {
      this.player.x = 234;
      this.player.y = 326;
      this.player.dir = 'NE';
      this.localWalker.x = 196;
      this.localWalker.y = 322;
      this.localWalker.dir = 'NE';
      this.mpJacky.stage = 'climb_stoop';
      this.mpJacky.x = 234;
      this.mpJacky.y = 326;
      this.mpJacky.dir = 'NE';
    } else if (scene === 'apartment') {
      this.localWalker.x = -100;
      this.localWalker.y = -100;
      this.mpJacky.stage = 'dinner_watch';
      if (this.companionNetMode === 'local' && !this.localWalkRecorded) {
        this.localWalkRecorded = true;
        this.companionHooks?.onLocalWalkComplete?.(this.localProfile);
      }
    }
    this.initAmbientWalkersForScene(scene);
    this.camSnap = true;
    this.updateCamera(0);
  }

  /**
   * Build a balanced roster of living animal + human neighbors who walk alongside
   * Jacky through every walk scene even when no other live players are online.
   */
  private pickAmbientRoster(targetCount: number): LedgerEntry[] {
    const exclude = new Set<string>([this.localProfile.name]);
    for (const r of this.remoteWalkers.values()) exclude.add(r.name);
    const merged: LedgerEntry[] = [];
    const seen = new Set<string>();
    for (const w of [...this.pastWalkers, ...DEFAULT_ESCORT_WALKERS]) {
      if (!w || exclude.has(w.name) || seen.has(w.name)) continue;
      seen.add(w.name);
      merged.push(w);
    }
    const animals = merged.filter((w) => w.avatar.species !== 'human');
    const humans = merged.filter((w) => w.avatar.species === 'human');
    const out: LedgerEntry[] = [];
    const maxPairs = Math.ceil(targetCount / 2);
    for (let i = 0; i < maxPairs && out.length < targetCount; i++) {
      if (i < animals.length && out.length < targetCount) out.push(animals[i]);
      if (i < humans.length && out.length < targetCount) out.push(humans[i]);
    }
    for (const w of merged) {
      if (out.length >= targetCount) break;
      if (!out.includes(w)) out.push(w);
    }
    return out.slice(0, targetCount);
  }

  private initAmbientWalkersForScene(scene: SceneId): void {
    this.ambientWalkers = [];
    this.ambientByeEmoted = false;
    if (!this.companionMode || scene === 'title' || scene === 'apartment') return;

    const targetCount = Math.max(2, Math.min(5, 5 - this.remoteWalkers.size));
    const chosen = this.pickAmbientRoster(targetCount);

    type SpawnSlot = { x: number; y: number; dx: number; dy: number; dir: IsoDir };
    const configs: Record<string, SpawnSlot[]> = {
      subway_platform: [
        { x: 206, y: 274, dx: 44, dy: -16, dir: 'NE' },
        { x: 190, y: 344, dx: 22, dy: 48, dir: 'NE' },
        { x: 246, y: 262, dx: 84, dy: -26, dir: 'NE' },
        { x: 252, y: 298, dx: 88, dy: 10, dir: 'NE' },
        { x: 232, y: 330, dx: 64, dy: 38, dir: 'NE' },
      ],
      street: [
        { x: 196, y: 208, dx: 84, dy: 24, dir: 'SE' },
        { x: 190, y: 230, dx: 76, dy: 42, dir: 'SE' },
        { x: 156, y: 194, dx: 48, dy: 8, dir: 'SE' },
        { x: 148, y: 216, dx: 40, dy: 26, dir: 'SE' },
        { x: 28, y: 172, dx: -52, dy: -16, dir: 'SE' },
      ],
      last_block: [
        { x: 156, y: 210, dx: 42, dy: 16, dir: 'SE' },
        { x: 40, y: 172, dx: -72, dy: -22, dir: 'SE' },
        { x: 78, y: 164, dx: -38, dy: -16, dir: 'SE' },
        { x: 198, y: 228, dx: 84, dy: 32, dir: 'SE' },
        { x: 14, y: 158, dx: -110, dy: -36, dir: 'SE' },
      ],
      building: [
        { x: 154, y: 298, dx: 0, dy: 0, dir: 'NE' },
        { x: 108, y: 282, dx: 0, dy: 0, dir: 'NE' },
        { x: 142, y: 336, dx: 0, dy: 0, dir: 'NE' },
        { x: 244, y: 340, dx: 0, dy: 0, dir: 'NW' },
        { x: 82, y: 314, dx: 0, dy: 0, dir: 'NE' },
      ],
    };

    const slots = configs[scene] ?? configs.street;
    for (let i = 0; i < chosen.length; i++) {
      const entry = chosen[i];
      const sp = slots[i % slots.length];
      const safe = this.ambientCanStand(sp.x, sp.y) ? { x: sp.x, y: sp.y } : (this.nearestStandable(sp.x, sp.y, 28) ?? { x: sp.x, y: sp.y });
      this.ambientWalkers.push({
        id: entry.id || `amb-${i}`,
        name: entry.name,
        avatar: { ...entry.avatar },
        x: safe.x,
        y: safe.y,
        dir: sp.dir,
        moving: false,
        animTime: i * 0.43,
        stepDist: 0,
        stepSide: i & 1,
        slotDx: sp.dx,
        slotDy: sp.dy,
        speed: 37 + (i % 3) * 3.5,
        phase: i * 1.37,
        vxSmooth: 0,
        vySmooth: 0,
        dirHoldT: 0,
        axis: sp.dir === 'NE' || sp.dir === 'SW' ? 'w' : 'u',
        emote: null,
        emoteT: 0,
        nextEmoteAt: this.time + 5 + i * 3.2,
      });
    }
    this.relaxAmbientWalkers(4);
  }

  private ambientCanStand(x: number, y: number): boolean {
    if (!this.canStand(x, y, true)) return false;
    // Keep ambient walkers comfortably back from the subway platform yellow tactile edge.
    if (this.scene === 'subway_platform' && y < 334 - x * 0.5 + 12) return false;
    // On building, keep ambient walkers cleanly on the snowy sidewalk & bottom landing (never mid-stair or inside vestibule).
    if (this.scene === 'building' && (x > 282 || (x >= 195 && y < 298 + (x - 205) * 0.3 + 6))) return false;
    return true;
  }

  private ellipticalRadii(aHuman: boolean, bHuman: boolean): { rx: number; ry: number } {
    return aHuman && bHuman ? { rx: 32, ry: 19 } : { rx: 26, ry: 16 };
  }

  private collectImmovableObstacles(forHuman: boolean): Array<{ x: number; y: number; rx: number; ry: number }> {
    const out: Array<{ x: number; y: number; rx: number; ry: number }> = [];
    const add = (x: number, y: number, otherHuman: boolean, scale = 1): void => {
      const r = this.ellipticalRadii(forHuman, otherHuman);
      out.push({ x, y, rx: r.rx * scale, ry: r.ry * scale });
    };
    add(this.player.x, this.player.y, true);
    add(this.localWalker.x, this.localWalker.y, this.localProfile.avatar.species === 'human');
    for (const r of this.remoteWalkers.values()) {
      add(r.x, r.y, r.avatar.species === 'human');
    }
    if (this.scene === 'subway_platform') {
      if (this.traveler.visible) add(this.traveler.x, this.traveler.y, true);
      if (this.commuter.visible) add(this.commuter.x, this.commuter.y, true, 0.9);
      if (this.sub.travelerState === 'adjust' || this.sub.travelerState === 'zip') {
        out.push({ x: this.sub.suitcase.x, y: this.sub.suitcase.y, rx: 24, ry: 14 });
      }
    } else if (this.scene === 'street') {
      if (this.pedestrian.visible) add(this.pedestrian.x, this.pedestrian.y, true);
      add(NIGHT_WORKER.x, NIGHT_WORKER.y, true);
      out.push({ x: CHANGFEN_CART.x, y: CHANGFEN_CART.y - 2, rx: 28, ry: 16 });
      if (this.bystander.visible) add(this.bystander.x, this.bystander.y, true, 0.85);
    } else if (this.scene === 'last_block') {
      for (const s of this.santas) add(s.n.x, s.n.y, true);
    } else if (this.scene === 'building') {
      if (this.neighbor.visible) add(this.neighbor.x, this.neighbor.y, true);
    }
    return out;
  }

  /**
   * Iterative hard multi-entity isometric elliptical separation solver: keeps all
   * ambient walkers clearly separated from each other, Jacky, live players, and
   * scene NPCs/obstacles even while paused, clamped inside `ambientCanStand`.
   */
  private relaxAmbientWalkers(iterations = 4, maxShift = Infinity): void {
    const n = this.ambientWalkers.length;
    if (n === 0) return;
    const before = this.ambientWalkers.map((w) => ({ x: w.x, y: w.y }));
    this.relaxAmbientWalkersInner(iterations);
    if (maxShift === Infinity) return;
    for (let i = 0; i < n; i++) {
      const w = this.ambientWalkers[i];
      const dx = w.x - before[i].x;
      const dy = w.y - before[i].y;
      const m = Math.hypot(dx, dy);
      if (m <= maxShift) continue;
      const nx = before[i].x + (dx / m) * maxShift;
      const ny = before[i].y + (dy / m) * maxShift;
      if (this.ambientCanStand(nx, ny)) {
        w.x = nx;
        w.y = ny;
      } else {
        w.x = before[i].x;
        w.y = before[i].y;
      }
    }
  }

  private relaxAmbientWalkersInner(iterations: number): void {
    const n = this.ambientWalkers.length;

    const tryNudge = (aw: AmbientWalkerState, dx: number, dy: number): boolean => {
      const mag = Math.hypot(dx, dy);
      if (mag < 1e-4) return false;
      const base = Math.atan2(dy, dx);
      for (const ang of [0, 0.45, -0.45, 0.95, -0.95, 1.4, -1.4]) {
        const nx = aw.x + Math.cos(base + ang) * mag;
        const ny = aw.y + Math.sin(base + ang) * mag;
        if (this.ambientCanStand(nx, ny)) {
          aw.x = nx;
          aw.y = ny;
          return true;
        }
      }
      return false;
    };

    for (let iter = 0; iter < iterations; iter++) {
      // 1. Pairwise ambient <-> ambient separation
      for (let i = 0; i < n; i++) {
        const a = this.ambientWalkers[i];
        const aHuman = a.avatar.species === 'human';
        for (let j = i + 1; j < n; j++) {
          const b = this.ambientWalkers[j];
          const { rx, ry } = this.ellipticalRadii(aHuman, b.avatar.species === 'human');
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let ex = dx / rx;
          let ey = dy / ry;
          let ed = Math.hypot(ex, ey);
          if (ed >= 1) continue;
          if (ed < 1e-3) {
            const seedAng = ((i + 1) * 1.9 + (j + 1) * 0.7) % (Math.PI * 2);
            ex = Math.cos(seedAng);
            ey = Math.sin(seedAng);
            ed = 1e-3;
          }
          const pushFrac = (1.03 - ed) * 0.52;
          const px = (ex / Math.max(ed, 1e-3)) * rx * pushFrac;
          const py = (ey / Math.max(ed, 1e-3)) * ry * pushFrac;
          const movedA = tryNudge(a, -px, -py);
          const movedB = tryNudge(b, px, py);
          if (!movedA && movedB) tryNudge(b, px * 0.85, py * 0.85);
          else if (movedA && !movedB) tryNudge(a, -px * 0.85, -py * 0.85);
        }
      }

      // 2. Ambient <-> all immovable characters & scene obstacles
      for (let i = 0; i < n; i++) {
        const aw = this.ambientWalkers[i];
        const obsList = this.collectImmovableObstacles(aw.avatar.species === 'human');
        for (const obs of obsList) {
          let ex = (aw.x - obs.x) / obs.rx;
          let ey = (aw.y - obs.y) / obs.ry;
          let ed = Math.hypot(ex, ey);
          if (ed >= 1) continue;
          if (ed < 1e-3) {
            const ang = (i * 1.47 + 0.5) % (Math.PI * 2);
            ex = Math.cos(ang);
            ey = Math.sin(ang);
            ed = 1e-3;
          }
          const pushFrac = 1.03 - ed;
          const px = (ex / Math.max(ed, 1e-3)) * obs.rx * pushFrac;
          const py = (ey / Math.max(ed, 1e-3)) * obs.ry * pushFrac;
          tryNudge(aw, px, py);
        }
      }
    }
  }

  private updateAmbientWalkers(dt: number): void {
    if (!this.companionMode || this.scene === 'title' || this.scene === 'apartment') return;
    if (this.ambientWalkers.length === 0) {
      this.initAmbientWalkersForScene(this.scene);
      if (this.ambientWalkers.length === 0) return;
    }

    const p = this.player;
    const buildingSlots: Vec2[] = [
      { x: 154, y: 298 },
      { x: 108, y: 282 },
      { x: 142, y: 336 },
      { x: 244, y: 340 },
      { x: 82, y: 314 },
    ];
    // Five cleanly staggered bodega-sidewalk waiting slots ordered front-to-back matching street slotDx
    // so nobody reverses direction, overlaps pedestrian (326,266) or NIGHT_WORKER (386,246), or stacks vertically!
    const streetWaitSlots: Vec2[] = [
      { x: 296, y: 250 },
      { x: 262, y: 260 },
      { x: 228, y: 232 },
      { x: 192, y: 232 },
      { x: 158, y: 218 },
    ];

    // Trigger quiet staggered farewell emotes on the stoop when Jacky enters and looks back!
    const farewellNow =
      this.scene === 'building' &&
      (this.mpWorld.jackyEnteredBuilding || this.mpJacky.stage === 'goodbye_wait' || this.mpJacky.stage === 'walk_inner_door');
    if (farewellNow && !this.ambientByeEmoted) {
      this.ambientByeEmoted = true;
      for (let i = 0; i < this.ambientWalkers.length; i++) {
        const aw = this.ambientWalkers[i];
        aw.emote = i % 2 === 0 ? 'wave' : 'nod';
        aw.emoteT = 2.6 + (i % 3) * 0.35;
      }
    }

    const decayK = Math.exp(-dt * 8);

    for (let i = 0; i < this.ambientWalkers.length; i++) {
      const aw = this.ambientWalkers[i];
      if (aw.emoteT > 0) {
        aw.emoteT = Math.max(0, aw.emoteT - dt);
        if (aw.emoteT <= 0) aw.emote = null;
      } else if (!this.reducedMotion && this.time >= aw.nextEmoteAt && dist(aw.x, aw.y, p.x, p.y) < 120) {
        const pool: EmoteKey[] = aw.avatar.carry === 'lantern' ? ['safe', 'nod'] : ['nod', 'wave'];
        aw.emote = pool[i % pool.length];
        aw.emoteT = 2.2;
        aw.nextEmoteAt = this.time + 13 + (i % 4) * 3.5;
      }

      // Compute organic escort goal around Jacky
      const driftX = this.reducedMotion ? 0 : Math.sin(this.time * 0.65 + aw.phase) * 3.5;
      const driftY = this.reducedMotion ? 0 : Math.cos(this.time * 0.5 + aw.phase * 1.2) * 2.2;
      let tx = p.x + aw.slotDx + driftX;
      let ty = p.y + aw.slotDy + driftY;

      if (this.scene === 'building') {
        const bs = buildingSlots[i % buildingSlots.length];
        tx = bs.x;
        ty = bs.y;
      } else if (this.scene === 'street') {
        // Wait in clean staggered sidewalk slots behind the curb while signal says WAIT; cross TOGETHER on WALK!
        if (this.signalState() === 'wait' && !pointInPoly(CROSSWALK_POLY, aw.x, aw.y) && aw.x < 368) {
          if (p.x > 195 || tx > 298) {
            const ws = streetWaitSlots[i % streetWaitSlots.length];
            tx = ws.x;
            ty = ws.y;
          }
        }
        // Keep trailing companions safely below the shoveled snow ridge when left of the changfen cart
        if (aw.x < 146 && ty < 176 + Math.max(0, aw.x - 62) * 0.36 + 10) {
          ty = 176 + Math.max(0, aw.x - 62) * 0.36 + 12;
        }
      } else if (this.scene === 'last_block') {
        // Keep escort targets on the open mid-curb lane, well clear of Santas along the stoop fence
        tx = clamp(tx, 14, 500);
        const band = lbBand(tx);
        ty = clamp(ty, band.top + 18, band.bot - 4);
      } else if (this.scene === 'subway_platform') {
        // Stay comfortably on the open platform tiles (never crowding the tactile line or off-screen)
        tx = clamp(tx, 76, 510);
        ty = clamp(ty, Math.max(198, 334 - tx * 0.5 + 18), 348);
      }

      // Soft isometric elliptical personal-space repulsion from EVERY entity & obstacle
      let sepX = 0;
      let sepY = 0;
      const awHuman = aw.avatar.species === 'human';
      const pushEll = (ox: number, oy: number, rx: number, ry: number, weight: number): void => {
        const ex = (aw.x - ox) / (rx * 1.25);
        const ey = (aw.y - oy) / (ry * 1.25);
        const ed = Math.hypot(ex, ey);
        if (ed > 0.01 && ed < 1) {
          const k = (1 - ed) * weight;
          sepX += (ex / ed) * k * (rx / 24);
          sepY += (ey / ed) * k * (ry / 14);
        }
      };
      for (const obs of this.collectImmovableObstacles(awHuman)) {
        pushEll(obs.x, obs.y, obs.rx, obs.ry, 22);
      }
      for (let j = 0; j < this.ambientWalkers.length; j++) {
        if (i === j) continue;
        const o = this.ambientWalkers[j];
        const { rx, ry } = this.ellipticalRadii(awHuman, o.avatar.species === 'human');
        pushEll(o.x, o.y, rx, ry, 20);
      }

      const vx = tx - aw.x + sepX;
      const vy = ty - aw.y + sepY;
      const d = Math.hypot(vx, vy);

      // Pause gently when already comfortably at escort slot
      const settleR = this.scene === 'building' ? 5 : p.moving ? 8 : 11;
      if (d <= settleR) {
        aw.moving = false;
        aw.vxSmooth *= decayK;
        aw.vySmooth *= decayK;
        aw.dirHoldT = 0;
        if (this.scene === 'building') {
          aw.dir = dirFromDelta(p.x - aw.x, p.y - aw.y, 'NE');
        } else {
          // Face Jacky's travel direction when paused beside him (never snap sideways!)
          aw.dir = p.dir;
        }
        continue;
      }

      // Facing must always match motion (sprites only have 4 diagonal facings):
      //  - while Jacky walks, escorts move inside a narrow cone around his heading and face it;
      //  - otherwise they step strictly along the 2:1 floor axes.
      const speed = aw.speed * (d > 64 ? 1.28 : 1.0);
      let moved = false;
      const commitStep = (nx: number, ny: number, dir: IsoDir, len: number): void => {
        aw.x = nx;
        aw.y = ny;
        aw.dir = dir;
        aw.moving = true;
        aw.animTime += dt;
        aw.dirHoldT = 0;
        aw.stepDist += len;
        if (aw.stepDist >= 22) {
          aw.stepDist = 0;
          aw.stepSide = 1 - aw.stepSide;
          if (this.scene === 'street' && pointInPoly(SNOW_LANE_POLY, aw.x, aw.y)) {
            const dirX = aw.dir === 'SE' || aw.dir === 'NE' ? 1 : -1;
            const side = aw.stepSide ? 2 : -2;
            this.st.footprints.push({ x: aw.x - 1, y: aw.y + side * 0.5 - 1, dirX, age: 0 });
            if (this.st.footprints.length > 260) this.st.footprints.shift();
          }
        }
        moved = true;
      };
      const heading: IsoDir | null = this.scene !== 'building' && p.moving ? p.dir : null;
      let headingHold = false;
      if (heading) {
        const cv = coneVector(vx, vy, heading);
        if (cv) {
          const ml = Math.hypot(cv.x, cv.y);
          const len = Math.min(speed * dt, ml);
          for (const t of [1, 0.6, 0.3]) {
            const nx = aw.x + (cv.x / ml) * len * t;
            const ny = aw.y + (cv.y / ml) * len * t;
            if (this.ambientCanStand(nx, ny)) {
              commitStep(nx, ny, heading, len * t);
              break;
            }
          }
          if (!moved) {
            // Blocked inside the cone: walk straight along the heading if possible
            const H = isoUnit(heading);
            const nx = aw.x + H.x * len;
            const ny = aw.y + H.y * len;
            if (this.ambientCanStand(nx, ny)) commitStep(nx, ny, heading, len);
          }
        } else {
          headingHold = true; // slot is beside/behind: wait facing the way everyone walks
        }
      }
      if (!moved && !headingHold && !heading) {
        const iso = isoComponents(vx, vy);
        const pref = pickIsoAxis(aw.axis, iso.a, iso.b);
        const order: IsoAxis[] = pref === 'u' ? ['u', 'w'] : ['w', 'u'];
        for (const ax of order) {
          const comp = ax === 'u' ? iso.a : iso.b;
          if (Math.abs(comp) < 0.6) continue;
          const unit = ax === 'u' ? ISO_U : ISO_W;
          const sgn = Math.sign(comp);
          const step = Math.min(speed * dt, Math.abs(comp));
          const nx = aw.x + unit.x * sgn * step;
          const ny = aw.y + unit.y * sgn * step;
          if (!this.ambientCanStand(nx, ny)) continue;
          aw.axis = ax;
          commitStep(nx, ny, isoDirFor(ax, sgn), step);
          break;
        }
      }
      if (!moved) {
        aw.moving = false;
        aw.dir = this.scene === 'building' ? dirFromDelta(p.x - aw.x, p.y - aw.y, 'NE') : p.dir;
      }
    }

    // Hard multi-entity post-step relaxation: guarantees zero overlap even when paused or converging!
    this.relaxAmbientWalkers(2, 0.1);
  }

  private emitRoster(): void {
    const list: Array<{ id: string; name: string; avatar: AvatarConfig }> = [
      { id: this.myPlayerId, name: this.localProfile.name, avatar: { ...this.localProfile.avatar } },
      ...Array.from(this.remoteWalkers.values()).map((r) => ({ id: r.id, name: r.name, avatar: { ...r.avatar } })),
    ];
    const key = `${this.mpRoomCode}|${this.companionNetMode}|${list.map((p) => `${p.id}:${p.name}:${p.avatar.species}`).join(',')}`;
    if (key !== this.lastRosterKey) {
      this.lastRosterKey = key;
      this.companionHooks?.onRosterChange?.(this.mpRoomCode, this.companionNetMode, list);
    }
  }

  public restartGame(): void {
    this.cb.onDedicationChange(false, false);
    this.cb.onSubtitleChange(null);
    this.cb.onDiscoveryChange(null);
    this.startGame();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(160, rect.width || this.canvas.clientWidth || 640);
    const cssH = Math.max(160, rect.height || this.canvas.clientHeight || 360);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.ctx.imageSmoothingEnabled = false;
    this.vp.cssW = cssW;
    this.vp.cssH = cssH;
    this.vp.dpr = dpr;
    this.camSnap = true;
    this.updateCamera(0);
  }

  public setMoveInput(dx: number, dy: number): void {
    const len = Math.hypot(dx, dy);
    let next = len > 1 ? { x: dx / len, y: dy / len } : { x: dx, y: dy };
    if (len > 0.05) {
      // Straight up/down has no matching sprite facing: lean it onto the iso diagonal on the side
      // the walker already faces, so feet and facing always agree.
      const ang = (Math.atan2(next.y, next.x) * 180) / Math.PI;
      const off = Math.min(...[26.57, 153.43, -26.57, -153.43].map((g) => Math.abs(((ang - g + 540) % 360) - 180)));
      if (off > 40) {
        const m = Math.min(1, Math.hypot(next.x, next.y));
        const faceRight = this.controlled().dir === 'SE' || this.controlled().dir === 'NE';
        const sx = faceRight ? 1 : -1;
        const sy = next.y >= 0 ? 1 : -1;
        next = { x: sx * ISO_U.x * m, y: sy * ISO_U.y * m };
      }
    }
    if (next.x !== this.moveInput.x || next.y !== this.moveInput.y) this.slideSide = 0;
    this.moveInput = next;
    if (len > 0.05) {
      this.path = [];
      this.destination = null;
    }
  }

  public setActionHeld(held: boolean): void {
    if (this.paused || this.transition) return;
    if (held) {
      const a = this.currentAction;
      if (!a) return;
      if (a.holdable) {
        if (this.doorToggleMode) {
          this.toggleHeld(a);
        } else {
          this.beginHeld(a, 'input');
        }
      } else {
        a.trigger?.();
      }
    } else if (this.holdSource === 'input' && !this.doorToggleMode) {
      this.releaseHeld();
    }
  }

  public triggerContextAction(): void {
    if (this.paused || this.transition) return;
    const a = this.currentAction;
    if (!a) return;
    if (a.holdable) this.toggleHeld(a);
    else a.trigger?.();
  }

  public handlePointerDown(cssX: number, cssY: number, pointerId: number): void {
    if (this.paused || this.scene === 'title' || (this.transition && this.transition.phase !== 'in')) return;
    const w = this.cssToWorld(cssX, cssY);
    const a = this.currentAction;
    if (a) {
      const hitR = Math.max(16, a.outline.rx + 8);
      const onObj =
        dist(w.x, w.y, a.pos.x, a.pos.y) <= hitR ||
        (Math.abs(w.x - a.pos.x) <= hitR && w.y >= a.outline.top - 8 && w.y <= a.pos.y + 6);
      if (onObj) {
        if (a.holdable) {
          if (this.doorToggleMode) this.toggleHeld(a);
          else {
            this.beginHeld(a, 'pointer');
            this.pointerHoldId = pointerId;
          }
        } else {
          a.trigger?.();
        }
        return;
      }
    }
    const p = this.controlled();
    if (this.companionMode && this.scene === 'apartment') return;
    if (!p.seated && Math.abs(w.x - p.x) <= 10 && w.y >= p.y - 56 && w.y <= p.y + 4) {
      // Tapping self stops immediately
      this.path = [];
      this.destination = null;
      return;
    }
    if (p.seated || p.lockT > 0) return;
    if (p.holdingDoor && this.heldAction) {
      this.releaseHeld();
    }
    this.walkTo(w.x, w.y, true);
  }

  public handlePointerMove(_cssX: number, _cssY: number, _pointerId: number): void {
    // Direct control: movement is driven by taps & keys; nothing to drag.
  }

  public handlePointerUp(_cssX: number, _cssY: number, pointerId: number): void {
    if (this.pointerHoldId === pointerId) {
      this.pointerHoldId = null;
      if (this.holdSource === 'pointer' && !this.doorToggleMode) this.releaseHeld();
    }
  }

  public handlePointerLeave(): void {
    // Keep holds alive while the pointer is captured; nothing else to do.
  }

  public enterCaptureShot(shot: CaptureShot): void {
    this.companionMode = false;
    this.capture = true;
    this.captureShot = shot;
    this.captureFrame = 0;
    this.paused = false;
    this.rng = mulberry32(7919 * shot + 17);
    this.resetState();
    this.cb.onFamilyMessage(false);
    this.cb.onSubtitleChange(null);
    this.cb.onHintChange(null);
    this.cb.onDiscoveryChange(null);
    this.cb.onDedicationChange(false, false);
    // Pure-gameplay 16:9: the whole 640x360 world fills the frame (exact 3x at 1920x1080);
    // shots 4-6 punch in to 2x that (6x device) on the door, the doorway and the table.
    this.captureViewH = shot >= 4 ? WORLD_H / 2 : WORLD_H;
    this.setupCaptureShot(shot);
    this.camSnap = true;
    this.resize();
    this.render();
  }

  public stepFrame(dt: number = CAPTURE_DT): void {
    if (!this.capture) {
      // Outside capture mode stepFrame still advances deterministically (QA helper)
      this.update(dt);
      this.render();
      return;
    }
    this.applyCaptureScript(this.captureFrame);
    this.update(dt);
    this.captureFrame++;
    this.render();
  }

  /** QA helper: jump straight into a scene (keeps carried state such as coat snow). */
  public debugEnterScene(scene: SceneId): void {
    if (scene === 'title') return;
    this.transition = null;
    this.fade = 0;
    this.enterScene(scene);
  }

  public getState(): EngineStateSnapshot {
    const p = this.player;
    return {
      scene: this.scene,
      apartmentPhase: this.apartmentPhase,
      time: +this.time.toFixed(3),
      sceneTime: +this.sceneTime.toFixed(3),
      frame: this.frame,
      capture: this.capture,
      captureShot: this.captureShot,
      paused: this.paused,
      player: {
        x: +p.x.toFixed(2),
        y: +p.y.toFixed(2),
        dir: p.dir,
        moving: p.moving,
        outfit: p.outfit,
        seated: p.seated,
        tension: +p.tension.toFixed(3),
        holdingDoor: p.holdingDoor,
      },
      hasMandarinBag: p.hasBag,
      coatSnow: +p.coatSnow.toFixed(3),
      footprints: this.st.footprints.length,
      surface: this.surfaceAt(p.x, p.y),
      contextAction: this.getContextAction(),
      doorToggleMode: this.doorToggleMode,
      destination: this.destination ? { ...this.destination } : null,
      subway: {
        trainGone: this.sub.trainT > 6,
        suitcaseBlocking: this.sub.travelerState === 'adjust' || this.sub.travelerState === 'zip',
        messageVisible: this.time < this.familyMessageUntil,
      },
      street: {
        signal: this.signalState(),
        catPetted: this.st.catPetted,
        onCrosswalk: this.scene === 'street' && pointInPoly(CROSSWALK_POLY, p.x, p.y),
      },
      lastBlock: {
        hatReturned: this.lb.hatReturned,
        hatOnHead: this.lb.hatOnHead,
        santas: this.santas.length,
        madeRoom: this.santas.filter((s) => s.yieldK > 0.5 || s.wState !== 'home').length,
        walkersAtStoop: this.santas.filter((s) => s.wState === 'stopped').length,
      },
      building: {
        outerDoorOpen: +this.bd.doorAngle.toFixed(3),
        neighborState: this.neighbor?.state ?? 'none',
        neighborThroughDoor: this.bd.neighborThrough,
        heldForNeighbor: this.bd.heldForNeighbor,
        lightOn: this.bd.lightOn,
      },
      apartment: {
        doorOpen: +this.ap.insideDoor.toFixed(3),
        greeted: this.ap.greeted,
        coatHung: this.ap.coatHung,
        slippersOn: this.ap.slippersOn,
        chairPulled: this.ap.chairPulled,
        seated: this.ap.seated,
        bowlServed: +this.bowlSlideT().toFixed(3),
        dinnerStage: this.dinnerStage(),
        indoorMuffled: this.ap.muffled,
      },
      dinnerReached: this.dinnerReached,
      transitioning: this.transition !== null,
    };
  }

  // -------------------------------------------------------------------------
  // State & scenes
  // -------------------------------------------------------------------------

  private resetState(): void {
    this.tensionTarget = 1;
    this.time = 0;
    this.sceneTime = 0;
    this.frame = 0;
    this.transition = null;
    this.fade = 0;
    this.player = {
      x: 162,
      y: 298,
      dir: 'NE',
      moving: false,
      anim: 0,
      outfit: 'coat',
      hasBag: true,
      seated: false,
      tension: 1,
      coatSnow: 0,
      holdingDoor: false,
      lockT: 0,
      reachT: -1,
      brushT: -1,
      nodT: 0,
      stepAcc: 0,
      stepSide: 0,
      bagSway: 0,
      speedScale: 1,
      walkPhase: 0,
      speedK: 0,
      lastUx: 1,
      lastUy: 0,
      dirHoldT: 0,
      turnDir: 'SW',
      turnT: 0,
    };
    this.localWalker = {
      ...this.player,
      x: 118,
      y: 326,
      dir: 'NE',
      hasBag: false,
      umbrellaOpen: this.localProfile.avatar.carry === 'umbrella',
      emote: null,
      emoteUntil: 0,
    };
    this.moveInput = { x: 0, y: 0 };
    this.path = [];
    this.destination = null;
    this.tapRing = null;
    this.hasMoved = false;
    this.currentAction = null;
    this.lastActionKey = '';
    this.heldAction = null;
    this.holdSource = null;
    this.pointerHoldId = null;
    this.subtitle = null;
    this.subtitleKey = '';
    this.discovery = null;
    this.discoveryKey = '';
    this.hintKey = '';
    this.familyMessageUntil = 0;
    this.dinnerReached = false;
    this.dedicationShown = false;
    this.apartmentPhase = 'door';

    this.sub = {
      trainT: 0,
      trainSoundPlayed: false,
      travelerState: 'adjust',
      travelerT: 0,
      travelerNoticed: false,
      suitcase: { x: 432, y: 228 },
      suitcaseUpright: 0,
      nodDone: false,
      ratT: -1,
      rat: { x: 96, y: 346 },
    };
    this.traveler = makeNpc('traveler', 'traveler', 454, 248, true);
    this.traveler.dir = 'SW';
    this.traveler.carry = 'suitcase';
    // Walks away down-left (SW): the shopper sheet has a real walk cycle and faces left
    this.commuter = makeNpc('commuter', 'shopper', 334, 336, true);
    this.commuter.speed = 40;
    this.commuterBlockT = 0;
    this.commuterPassT = 0;
    this.commuter.state = 'wait';

    this.st = {
      cycleT: 0,
      phase: 'cars',
      footprints: [],
      cars: [
        { kind: 'taxi', s: 135, speed: 54, braked: false },
        { kind: 'car', s: 460, speed: 66, braked: false },
      ],
      catAwake: 0,
      catPetted: false,
      catPetT: 0,
      lastSignal: 'wait',
      changfenLit: 0,
      changfenWoke: false,
      zongziShare: 0,
      zongziStarted: false,
      zongziSoundPlayed: false,
    };
    // Crosses down-right (SE): the beard-Santa sheet has a walk cycle and faces right
    this.pedestrian = makeNpc('pedestrian', 'santaBeard', 326, 266);
    this.pedestrian.avatar = STREET_CROSSER;
    this.pedestrian.state = 'wait';
    this.pedestrian.speed = 33;
    this.bystander = makeNpc('bystander', 'santaSweater', 532, 194, true);

    this.bd = {
      doorAngle: 0,
      held: false,
      pushT: 0,
      selfOpenT: 0,
      lightOn: false,
      lightLevel: 0,
      innerDoor: 0,
      thanked: false,
      heldForNeighbor: false,
      neighborThrough: false,
      latchPlayed: false,
    };
    this.neighbor = makeNpc('neighbor', 'shopper', -20, 330);
    this.neighbor.state = 'offscreen';
    this.neighbor.carry = 'shopping';
    this.neighbor.speed = 34;

    this.ap = {
      greetT: -1,
      greeted: false,
      ackDone: false,
      bagGiven: false,
      slippersOut: 0,
      snowOnMat: 0,
      brushed: false,
      greetSounded: false,
      insideDoor: 1,
      coatHung: false,
      slippersOn: false,
      chairPull: 0,
      chairPulled: false,
      seated: false,
      dinnerT: -1,
      partnerShift: 0,
      bagOnTable: false,
      peeled: 0,
      muffled: false,
      sideFrom: null,
      sitT: -1,
      sitFrom: null,
      dinnerFlags: { bowl: false, chop: false, line: false, blow: false, bite: false },
    };
    this.partner = makeNpc('partner', 'partner', 0, 0, true);
    this.partner.visible = false;
    this.child = makeNpc('child', 'child', 0, 0);
    this.child.visible = false;
    this.partner.avatar = FAMILY_PARTNER_WALK;
    this.partner.avatarWhenMoving = true;
    this.child.avatar = FAMILY_CHILD_WALK;
    this.child.avatarWhenMoving = true;

    this.lb = { hatReturned: false, hatFlyT: -1, hatOnHead: false, quietHumPlayed: false };
    this.santas = SANTA_CREW.map((c, i) => {
      const n = makeNpc(`santa_${i}`, c.sprite, c.home.x, c.home.y);
      n.dir = c.sprite === 'santaHatless' ? 'SW' : i % 2 === 0 ? 'SE' : 'SW';
      n.speed = 46;
      // Their sheets only face the camera, so walking them sideways looked wrong: the two who
      // walk a stretch with Jacky use the 4-direction neighbor rig in matching Christmas sweaters.
      if (c.walkTo) n.avatar = c.sprite === 'santaBeard' ? SANTA_WALKER_GREEN : SANTA_WALKER_STRIPE;
      return {
        n,
        home: { ...c.home },
        phase: i * 0.83,
        yieldK: 0,
        walkTo: c.walkTo ? { ...c.walkTo } : null,
        slot: c.slot ? { ...c.slot } : { x: 0, y: 0 },
        wState: 'home' as const,
      };
    });
  }

  private enterScene(scene: SceneId): void {
    this.scene = scene;
    this.sceneTime = 0;
    this.path = [];
    this.destination = null;
    this.tapRing = null;
    this.heldAction = null;
    this.holdSource = null;
    this.player.holdingDoor = false;
    this.player.lockT = 0;
    this.camSnap = true;
    const p = this.player;
    switch (scene) {
      case 'subway_platform':
        p.x = 162;
        p.y = 298;
        p.dir = 'NE';
        break;
      case 'street':
        p.x = 10;
        p.y = 150;
        p.dir = 'SE';
        this.st.cycleT = 0;
        this.st.phase = 'cars';
        this.st.cars = [
          { kind: 'taxi', s: 135, speed: 54, braked: false },
          { kind: 'car', s: 460, speed: 66, braked: false },
        ];
        break;
      case 'last_block':
        p.x = 10;
        p.y = 149;
        p.dir = 'SE';
        break;
      case 'building':
        p.x = 40;
        p.y = 268;
        p.dir = 'SE';
        break;
      case 'apartment':
        if (p.coatSnow < 0.35 && !this.capture) p.coatSnow = 0.45;
        this.setupApartmentDoor();
        break;
      case 'title':
        break;
    }
    this.buildGeometry();
    this.prewarmGrade(scene);
    this.sound.setScene?.(scene);
    // Posture arc: tired off the train, a little looser with each kindness on the way
    const arc: Partial<Record<SceneId, number>> = { subway_platform: 1, street: 1, last_block: 0.92, building: 0.8, apartment: 0.7 };
    if (arc[scene] !== undefined) this.tensionTarget = Math.min(this.tensionTarget, arc[scene]!);
    if (scene === 'apartment') this.sound.setIndoorMuffled?.(this.ap.muffled);
    if (scene === 'last_block') this.sound.setLastBlockMix?.(0.5);
    if (scene !== 'title') {
      const idx = Math.max(0, SCENE_ORDER.indexOf(scene));
      this.cb.onHudUpdate(idx, !this.capture);
    }
    this.setHint(null);
    this.updateCamera(0);
  }

  /**
   * Jacky arrives right at the real wooden front door of the iso_apartment.png
   * cutaway; the family greets him inside the doorway before the dinner flow.
   */
  private setupApartmentDoor(): void {
    const L = this.assets.apartmentLayout;
    const p = this.player;
    this.apartmentPhase = 'door';
    p.x = L.door.x - 5;
    p.y = L.door.y - 3;
    p.dir = 'SE';
    this.ap.greetT = 0;
    this.ap.greeted = false;
    this.ap.ackDone = false;
    this.ap.greetSounded = false;
    this.ap.bagGiven = false;
    this.ap.brushed = false;
    this.ap.slippersOut = 0;
    this.ap.snowOnMat = 0;
    this.ap.insideDoor = 0;
    this.ap.muffled = false;
    for (const [n, at] of [
      [this.partner, this.greetSpot('partner')],
      [this.child, this.greetSpot('child')],
    ] as Array<[Npc, Vec2]>) {
      n.visible = true;
      n.alpha = 1;
      n.x = at.x;
      n.y = at.y;
      n.dir = 'SW';
      n.seated = false;
      n.state = 'greet';
      n.path = [];
      n.moving = false;
      n.carry = null;
    }
  }

  /** After the doorway greeting the family heads to the compact table. */
  private sendFamilyToTable(): void {
    const L = this.assets.apartmentLayout;
    this.apartmentPhase = 'inside';
    this.partner.visible = true;
    this.partner.carry = this.ap.bagGiven ? 'bag' : null;
    this.partner.seated = false;
    this.partner.state = 'toTable';
    this.partner.speed = 30;
    this.partner.path = [
      { x: 290, y: 236 },
      { x: 318, y: 214 },
      { x: L.seatPartner.x - 8, y: L.seatPartner.y - 2 },
    ];
    this.child.visible = true;
    this.child.seated = false;
    this.child.state = 'toTable';
    this.child.speed = 32;
    this.child.path = [
      { x: 300, y: 252 },
      { x: 360, y: 240 },
      { x: 404, y: 222 },
      { x: L.seatChild.x + 6, y: L.seatChild.y + 2 },
    ];
  }

  private beginTransition(to: SceneId): void {
    if (this.transition) return;
    this.releaseHeld();
    this.moveInput = { x: 0, y: 0 };
    this.path = [];
    this.destination = null;
    // One transition language: an ordered dissolve through the scene's own dark.
    // Coming home (building -> apartment) is slower and passes through warm amber.
    const home = to === 'apartment';
    this.transition = home
      ? { to, phase: 'out', t: 0, kind: 'warm', outS: 0.8, holdS: 0.35, inS: 0.9 }
      : { to, phase: 'out', t: 0, kind: 'dither', outS: 0.55, holdS: 0.15, inS: 0.65 };
  }

  /** main.ts: the engine dissolves the first scene in itself (no DOM veil needed). */
  public hasEntryTransition(): boolean {
    return true;
  }

  // -------------------------------------------------------------------------
  // Geometry & walkability
  // -------------------------------------------------------------------------

  private buildGeometry(): void {
    switch (this.scene) {
      case 'subway_platform':
        this.geom = {
          walk: [
            { k: 'poly', p: [0, 334, 418, 125, 416, 199, 536, 256, 640, 206, 640, 262, 446, 360, 0, 360] },
            // Step band onto the bottom stair (exit trigger)
            { k: 'cap', ax: 428, ay: 200, bx: 520, by: 244, r: 8 },
          ],
          blockers: [
            { k: 'ell', x: 316, y: 204, rx: 22, ry: 10 }, // column 2 base
            { k: 'ell', x: 116, y: 298, rx: 22, ry: 10 }, // column 1 base
            { k: 'cap', ax: 150, ay: 318, bx: 182, by: 334, r: 6 }, // bench
          ],
          nav: [
            { x: 300, y: 280 },
            { x: 380, y: 296 },
            { x: 470, y: 280 },
            { x: 492, y: 252 },
            { x: 404, y: 214 },
            { x: 380, y: 170 },
            { x: 240, y: 300 },
            { x: 200, y: 340 },
          ],
        };
        break;
      case 'street':
        this.geom = {
          walk: [
            {
              k: 'poly',
              p: [
                0, 130, 60, 152, 140, 178, 185, 194, 234, 210, 247, 226, 330, 242, 400, 224, 452, 208, 458, 226, 400, 250,
                350, 270, 322, 282, 290, 280, 250, 266, 200, 246, 150, 226, 100, 206, 50, 186, 0, 166,
              ],
            },
            { k: 'poly', p: CROSSWALK_POLY },
            { k: 'poly', p: [446, 340, 470, 312, 502, 300, 532, 314, 566, 332, 610, 336, 640, 340, 640, 360, 440, 360] },
          ],
          blockers: [
            { k: 'cap', ...SNOW_RIDGE },
            { k: 'circ', x: STREET_LAMPS[0].x, y: STREET_LAMPS[0].y, r: 3 },
            { k: 'circ', x: STREET_LAMPS[1].x, y: STREET_LAMPS[1].y, r: 3 },
            { k: 'circ', x: 488, y: 334, r: 5 }, // corner lamp
            { k: 'circ', x: 513, y: 343, r: 6 }, // hydrant
            { k: 'circ', x: 515, y: 296, r: 9 }, // trash can
            {
              k: 'poly', // 肠粉 cart footprint, sealed up to the shop wall (no squeezing in behind it)
              p: [CHANGFEN_CART.x - 18, 150, CHANGFEN_CART.x + 18, 150, CHANGFEN_CART.x + 18, CHANGFEN_CART.y + 2, CHANGFEN_CART.x - 18, CHANGFEN_CART.y + 2],
            },
            { k: 'circ', x: NIGHT_WORKER.x, y: NIGHT_WORKER.y - 1, r: 5 }, // night-shift neighbor
          ],
          nav: [
            { x: 30, y: 150 },
            { x: 40, y: 172 },
            { x: 236, y: 220 },
            { x: 230, y: 250 },
            { x: 300, y: 262 },
            { x: 340, y: 262 },
            { x: 360, y: 276 },
            { x: 466, y: 330 },
            { x: 474, y: 348 },
            { x: 502, y: 322 },
            { x: 540, y: 334 },
            { x: 620, y: 350 },
            { x: 420, y: 228 },
          ],
        };
        break;
      case 'last_block':
        this.geom = {
          walk: [{ k: 'poly', p: LB_WALK_POLY }],
          blockers: [
            { k: 'circ', x: LB_LAMP.x, y: LB_LAMP.y, r: 4 }, // lamppost base
            { k: 'circ', x: LB_TREE.x, y: LB_TREE.y - 1, r: 6 }, // curb tree trunk
          ],
          nav: [
            { x: 60, y: 168 },
            { x: 150, y: 196 },
            { x: 230, y: 226 },
            { x: 320, y: 262 },
            { x: 380, y: 284 },
            { x: 436, y: 296 },
            { x: 474, y: 312 },
            { x: LB_STOOP.x, y: LB_STOOP.y },
          ],
        };
        break;
      case 'building': {
        const B = this.bl();
        const f = B.vestibuleFloor;
        this.geom = {
          walk: [
            { k: 'poly', p: [0, 222, 40, 218, 182, 290, 205, 298, 285, 322, 300, 360, 0, 360] },
            { k: 'poly', p: [205, 300, 256, 242, 290, 222, 336, 222, 334, 238, 286, 322] },
            { k: 'cap', ax: B.outerDoorPos.x - 6, ay: B.outerDoorPos.y, bx: B.vestibuleEntry.x + 4, by: B.pillarWalkY, r: 6 },
            {
              k: 'poly',
              p: [f[0].x + 3, f[0].y, f[1].x, f[1].y + 6, f[2].x - 6, f[2].y, f[3].x, f[3].y - 5],
            },
          ],
          blockers: [],
          nav: [
            { x: 200, y: 312 },
            { x: B.stoopStart.x, y: B.stoopStart.y - 8 },
            { x: B.stoopTop.x, y: B.stoopTop.y },
            { x: B.outerDoorPos.x, y: B.outerDoorPos.y },
            { x: B.vestibuleEntry.x, y: B.pillarWalkY },
            { x: B.vestibuleCenter.x, y: B.vestibuleCenter.y },
            { x: B.innerDoorPos.x, y: B.innerDoorPos.y + 2 },
          ],
        };
        break;
      }
      case 'apartment':
        {
          const L = this.assets.apartmentLayout;
          this.geom = {
            walk: [
              {
                k: 'poly',
                p: [200, 238, 236, 222, 268, 218, 300, 210, 330, 195, 356, 186, 412, 212, 414, 234, 440, 237, 318, 294, 300, 290],
              },
            ],
            blockers: [
              { k: 'ell', x: L.tableCenter.x + 2, y: L.tableCenter.y + 6, rx: 36, ry: 16 },
              { k: 'circ', x: 330, y: 240, r: 9 }, // front-left chair
            ],
            nav: [
              { x: 250, y: 236 },
              { x: 300, y: 262 },
              { x: 360, y: 262 },
              { x: 412, y: 252 },
              { x: 404, y: 226 },
              { x: 300, y: 226 },
            ],
          };
        }
        break;
      default:
        this.geom = { walk: [], blockers: [], nav: [] };
    }
  }

  private bl(): BuildingLayout {
    return this.assets.buildingLayout;
  }

  /** Static + dynamic walkability for Jacky's feet. */
  private canStand(x: number, y: number, forPath = false): boolean {
    let inWalk = false;
    for (const s of this.geom.walk) {
      if (inShape(s, x, y)) {
        inWalk = true;
        break;
      }
    }
    if (!inWalk) return false;
    for (const s of this.geom.blockers) if (inShape(s, x, y)) return false;
    return !this.dynamicBlocked(x, y, forPath);
  }

  private dynamicBlocked(x: number, y: number, forPath: boolean): boolean {
    switch (this.scene) {
      case 'subway_platform': {
        if (this.sub.travelerState === 'adjust' || this.sub.travelerState === 'zip') {
          if (dist(x, y, this.sub.suitcase.x - 2, this.sub.suitcase.y - 4) < 15) return true;
        }
        if (this.traveler.visible && dist(x, y, this.traveler.x, this.traveler.y) < 8) return true;
        if (!forPath && this.commuter.visible && dist(x, y, this.commuter.x, this.commuter.y) < 6) return true;
        return false;
      }
      case 'street': {
        const onCross = pointInPoly(CROSSWALK_POLY, x, y);
        const actor = this.controlled();
        if (onCross && this.signalState() === 'wait' && !pointInPoly(CROSSWALK_POLY, actor.x, actor.y)) return true;
        return false;
      }
      case 'building': {
        const B = this.bl();
        const actor = this.controlled();
        // Closed outer door blocks the whole doorway (no slipping around the leaf)
        if (this.bd.doorAngle < 0.55 && x > B.outerDoorPos.x - 10 && x < B.outerDoorPos.x + 22 && y < B.outerDoorPos.y + 9) return true;
        if (!forPath && this.neighbor.visible && dist(x, y, this.neighbor.x, this.neighbor.y) < 7 && !actor.holdingDoor) return true;
        return false;
      }
      case 'apartment': {
        const L = this.assets.apartmentLayout;
        const chair = this.chairPos();
        if (!this.ap.seated && this.ap.sitT < 0 && dist(x, y, chair.x, chair.y + 10) < 7) return true;
        if (dist(x, y, L.door.x - 12, L.door.y - 4) < 6) return true;
        return false;
      }
      default:
        return false;
    }
  }

  private lineClear(ax: number, ay: number, bx: number, by: number): boolean {
    const d = dist(ax, ay, bx, by);
    const n = Math.max(1, Math.ceil(d / 3));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (!this.canStand(ax + (bx - ax) * t, ay + (by - ay) * t, true)) return false;
    }
    return true;
  }

  private nearestStandable(x: number, y: number, maxR = 40): Vec2 | null {
    if (this.canStand(x, y, true)) return { x, y };
    for (let r = 2; r <= maxR; r += 2) {
      const steps = Math.max(8, Math.round(r * 1.5));
      let best: Vec2 | null = null;
      let bestD = Infinity;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r * 0.6;
        if (this.canStand(px, py, true)) {
          const actor = this.controlled();
          const dd = dist(px, py, actor.x, actor.y);
          if (dd < bestD) {
            bestD = dd;
            best = { x: px, y: py };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  private walkTo(wx: number, wy: number, ring: boolean): boolean {
    const target = this.nearestStandable(wx, wy, 44);
    if (!target) return false;
    if (ring) this.tapRing = { x: target.x, y: target.y, t: 0 };
    this.destination = target;
    this.path = this.computePath(target);
    this.stuckT = 0;
    this.moveInput = { x: 0, y: 0 };
    return true;
  }

  private computePath(target: Vec2): Vec2[] {
    const p = this.controlled();
    if (this.lineClear(p.x, p.y, target.x, target.y)) return [target];
    const nodes: Vec2[] = [{ x: p.x, y: p.y }, ...this.geom.nav.filter((n) => this.canStand(n.x, n.y, true)), target];
    const N = nodes.length;
    const distArr = new Array<number>(N).fill(Infinity);
    const prev = new Array<number>(N).fill(-1);
    const done = new Array<boolean>(N).fill(false);
    distArr[0] = 0;
    for (let iter = 0; iter < N; iter++) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < N; i++) {
        if (!done[i] && distArr[i] < best) {
          best = distArr[i];
          u = i;
        }
      }
      if (u < 0 || u === N - 1) break;
      done[u] = true;
      for (let v = 0; v < N; v++) {
        if (done[v] || v === u) continue;
        const d = dist(nodes[u].x, nodes[u].y, nodes[v].x, nodes[v].y);
        if (distArr[u] + d < distArr[v] && this.lineClear(nodes[u].x, nodes[u].y, nodes[v].x, nodes[v].y)) {
          distArr[v] = distArr[u] + d;
          prev[v] = u;
        }
      }
    }
    if (prev[N - 1] < 0) return [target];
    const out: Vec2[] = [];
    let c = N - 1;
    while (c > 0) {
      out.unshift(nodes[c]);
      c = prev[c];
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Context actions
  // -------------------------------------------------------------------------

  private toContextAction(a: ActionDef): ContextAction {
    const active = a.isActive ? a.isActive() : false;
    return {
      id: a.id,
      verbKey: a.holdable && active ? 'release' : a.verbKey,
      worldPos: { x: a.pos.x, y: a.pos.y },
      holdable: a.holdable,
      active,
    };
  }

  private beginHeld(a: ActionDef, source: 'input' | 'pointer'): void {
    this.heldAction = a;
    this.holdSource = source;
    a.setHeld?.(true);
  }

  private toggleHeld(a: ActionDef): void {
    const active = a.isActive ? a.isActive() : false;
    if (active) {
      a.setHeld?.(false);
      this.heldAction = null;
      this.holdSource = null;
    } else {
      this.heldAction = a;
      this.holdSource = 'input';
      a.setHeld?.(true);
    }
  }

  private releaseHeld(): void {
    if (this.heldAction) this.heldAction.setHeld?.(false);
    this.heldAction = null;
    this.holdSource = null;
  }

  private refreshActions(): void {
    const p = this.controlled();
    this.actionDefs =
      this.transition || (p.seated && this.scene !== 'apartment') || (this.companionMode && this.scene === 'apartment')
        ? []
        : this.companionMode
          ? this.buildCompanionActionDefs()
          : this.buildActionDefs();
    let best: ActionDef | null = null;
    let bestD = Infinity;
    if (this.heldAction && this.heldAction.isActive?.()) {
      best = this.actionDefs.find((d) => d.id === this.heldAction!.id) ?? this.heldAction;
    } else if (p.lockT <= 0) {
      for (const d of this.actionDefs) {
        const dd = dist(p.x, p.y, d.stand.x, d.stand.y);
        if (dd <= d.radius && dd < bestD) {
          best = d;
          bestD = dd;
        }
      }
    }
    this.currentAction = best;
    const ca = best ? this.toContextAction(best) : null;
    const key = ca ? `${ca.id}|${ca.verbKey}|${ca.active}` : '';
    if (key !== this.lastActionKey) {
      this.lastActionKey = key;
      this.cb.onContextActionChange(this.capture ? null : ca);
    }
  }

  private fireCompanionInteract(action: string): void {
    if (this.companionNetMode === 'live') {
      this.companionHooks?.onInteract?.(action);
      return;
    }
    // Local companion mode applies immediately!
    const me = this.localProfile.name;
    const w = this.mpWorld;
    if (action === 'catch_mandarin' && w.mandarinRolled && !w.mandarinReturned) {
      w.mandarinReturned = true;
      w.mandarinReturnedBy = me;
      this.applyRoomEvent({ kind: 'catch_mandarin', actorId: this.myPlayerId, actorName: me });
    } else if (action === 'make_room_subway' && !w.subwayMadeRoom) {
      w.subwayMadeRoom = true;
      w.subwayMadeRoomBy = me;
      this.applyRoomEvent({ kind: 'make_room_subway', actorId: this.myPlayerId, actorName: me });
    } else if (action === 'press_crosswalk' && !w.crosswalkPressed) {
      w.crosswalkPressed = true;
      w.crosswalkPressedBy = me;
      w.crosswalkForceWalkAt = this.sceneTime + 0.4;
      this.applyRoomEvent({ kind: 'press_crosswalk', actorId: this.myPlayerId, actorName: me });
    } else if (action === 'brush_snow' && this.player.coatSnow > 0.05) {
      w.snowBrushed = true;
      w.snowBrushedBy = me;
      this.applyRoomEvent({ kind: 'brush_snow', actorId: this.myPlayerId, actorName: me });
    } else if (action === 'pet_cat') {
      w.catPetted = true;
      w.catPettedBy = me;
      this.applyRoomEvent({ kind: 'pet_cat', actorId: this.myPlayerId, actorName: me });
    } else if (action === 'return_hat' && !w.hatReturned) {
      w.hatReturned = true;
      w.hatReturnedBy = me;
      this.applyRoomEvent({ kind: 'return_hat', actorId: this.myPlayerId, actorName: me });
    } else if (action === 'open_lane' && !w.blockLaneOpened) {
      w.blockLaneOpened = true;
      w.blockLaneOpenedBy = me;
      this.player.nodT = 0.7;
      this.spawnVisualPop(this.player.x, this.player.y - 54, 'star');
    } else if (action === 'toggle_light') {
      w.lightOn = !w.lightOn;
      this.applyRoomEvent({ kind: 'toggle_light', actorId: this.myPlayerId, actorName: me, lightOn: w.lightOn });
    } else if (action === 'wave_goodbye') {
      w.wavedGoodbye = true;
      if (!w.wavedGoodbyeBy.includes(me)) w.wavedGoodbyeBy.push(me);
      this.localWalker.emote = 'wave';
      this.localWalker.emoteUntil = this.time + 2.8;
      this.applyRoomEvent({ kind: 'wave_goodbye', actorId: this.myPlayerId, actorName: me });
    }
  }

  private setCompanionDoorHeld(held: boolean): void {
    this.localWalker.holdingDoor = held;
    if (this.companionNetMode === 'live') {
      this.companionHooks?.onDoorHold?.(held);
      return;
    }
    const set = new Set(this.mpWorld.doorHolders);
    if (held) set.add(this.myPlayerId);
    else set.delete(this.myPlayerId);
    this.mpWorld.doorHolders = Array.from(set);
    if (held) {
      this.mpWorld.doorHeldBy = this.localProfile.name;
      this.applyRoomEvent({ kind: 'door_hold', actorId: this.myPlayerId, actorName: this.localProfile.name, held: true });
    }
  }

  private buildCompanionActionDefs(): ActionDef[] {
    const out: ActionDef[] = [];
    const w = this.mpWorld;
    switch (this.scene) {
      case 'subway_platform': {
        if (w.mandarinRolled && !w.mandarinReturned) {
          out.push({
            id: 'catch_mandarin',
            verbKey: 'catch',
            pos: { x: w.mandarinPos.x, y: w.mandarinPos.y },
            stand: { x: w.mandarinPos.x, y: w.mandarinPos.y },
            radius: 44,
            holdable: false,
            outline: { rx: 14, ry: 6, top: w.mandarinPos.y - 16 },
            trigger: () => this.fireCompanionInteract('catch_mandarin'),
          });
        }
        if (!w.subwayMadeRoom) {
          out.push({
            id: 'make_room_subway',
            verbKey: 'makeRoom',
            pos: { x: this.sub.suitcase.x, y: this.sub.suitcase.y + 8 },
            stand: { x: this.sub.suitcase.x - 10, y: this.sub.suitcase.y + 18 },
            radius: 44,
            holdable: false,
            outline: { rx: 16, ry: 7, top: this.sub.suitcase.y - 24 },
            trigger: () => this.fireCompanionInteract('make_room_subway'),
          });
        }
        break;
      }
      case 'street': {
        if (!w.crosswalkPressed && this.signalState() === 'wait') {
          out.push({
            id: 'press_crosswalk',
            verbKey: 'crosswalk',
            pos: { x: 356, y: 266 },
            stand: { x: 348, y: 268 },
            radius: 46,
            holdable: false,
            outline: { rx: 16, ry: 7, top: 240 },
            trigger: () => this.fireCompanionInteract('press_crosswalk'),
          });
        }
        if (this.player.coatSnow > 0.08) {
          out.push({
            id: 'brush_snow',
            verbKey: 'brushSnow',
            pos: { x: this.player.x, y: this.player.y - 4 },
            stand: { x: this.player.x, y: this.player.y },
            radius: 36,
            holdable: false,
            outline: { rx: 14, ry: 6, top: this.player.y - 54 },
            trigger: () => this.fireCompanionInteract('brush_snow'),
          });
        }
        if (!this.st.catPetted || this.st.catPetT > 0) {
          out.push({
            id: 'bodega_cat',
            verbKey: 'pet',
            pos: { x: 270, y: 226 },
            stand: { x: 276, y: 244 },
            radius: 28,
            holdable: false,
            outline: { rx: 14, ry: 6, top: 200 },
            trigger: () => this.fireCompanionInteract('pet_cat'),
          });
        }
        break;
      }
      case 'last_block': {
        if (!w.hatReturned && !this.lb.hatReturned && this.lb.hatFlyT < 0) {
          out.push({
            id: 'santa_hat',
            verbKey: 'return',
            pos: { x: LB_HAT.x, y: LB_HAT.y },
            stand: { x: LB_HAT.x - 4, y: LB_HAT.y - 6 },
            radius: 38,
            holdable: false,
            outline: { rx: 13, ry: 5, top: LB_HAT.y - 16 },
            trigger: () => this.fireCompanionInteract('return_hat'),
          });
        }
        if (this.player.coatSnow > 0.08) {
          out.push({
            id: 'brush_snow',
            verbKey: 'brushSnow',
            pos: { x: this.player.x, y: this.player.y - 4 },
            stand: { x: this.player.x, y: this.player.y },
            radius: 34,
            holdable: false,
            outline: { rx: 14, ry: 6, top: this.player.y - 54 },
            trigger: () => this.fireCompanionInteract('brush_snow'),
          });
        }
        break;
      }
      case 'building': {
        const B = this.bl();
        if (!w.jackyEnteredBuilding || this.localWalker.holdingDoor) {
          out.push({
            id: 'outer_door',
            verbKey: 'hold',
            pos: { x: B.outerDoorPos.x - 2, y: B.outerDoorPos.y },
            stand: { x: B.holdDoorPos.x - 6, y: B.holdDoorPos.y + 8 },
            radius: 36,
            holdable: true,
            outline: { rx: 15, ry: 6, top: B.outerDoorRect.y },
            isActive: () => this.localWalker.holdingDoor,
            setHeld: (h) => this.setCompanionDoorHeld(h),
          });
        }
        out.push({
          id: 'light_switch',
          verbKey: 'light',
          pos: { x: B.lightSwitchPos.x, y: B.lightSwitchPos.y + 70 },
          stand: { x: B.lightSwitchPos.x - 6, y: B.lightSwitchPos.y + 74 },
          radius: 30,
          holdable: false,
          outline: { rx: 8, ry: 4, top: B.lightSwitchPos.y - 4 },
          trigger: () => this.fireCompanionInteract('toggle_light'),
        });
        if (w.jackyEnteredBuilding && !w.wavedGoodbye) {
          out.push({
            id: 'wave_goodbye',
            verbKey: 'wave',
            pos: { x: this.player.x, y: this.player.y - 6 },
            stand: { x: B.outerDoorPos.x + 20, y: B.outerDoorPos.y + 4 },
            radius: 170,
            holdable: false,
            outline: { rx: 14, ry: 6, top: this.player.y - 54 },
            trigger: () => this.fireCompanionInteract('wave_goodbye'),
          });
        }
        break;
      }
      default:
        break;
    }
    return out;
  }

  private buildActionDefs(): ActionDef[] {
    const out: ActionDef[] = [];
    const p = this.player;
    switch (this.scene) {
      case 'subway_platform': {
        const mid = { x: (STAIR_A.x + STAIR_B.x) / 2, y: (STAIR_A.y + STAIR_B.y) / 2 };
        out.push({
          id: 'subway_exit',
          verbKey: 'exit',
          pos: mid,
          stand: { x: mid.x - 4, y: mid.y + 10 },
          radius: 40,
          holdable: false,
          outline: { rx: 22, ry: 10, top: mid.y - 34 },
          trigger: () => this.beginTransition('street'),
        });
        break;
      }
      case 'street': {
        if (!this.st.catPetted || this.st.catPetT > 0) {
          out.push({
            id: 'bodega_cat',
            verbKey: 'pet',
            pos: { x: 270, y: 226 },
            stand: { x: 276, y: 244 },
            radius: 24,
            holdable: false,
            outline: { rx: 14, ry: 6, top: 200 },
            trigger: () => this.petCat(),
          });
        }
        break;
      }
      case 'building': {
        const B = this.bl();
        if (!this.bd.neighborThrough || this.player.holdingDoor) {
          out.push({
            id: 'outer_door',
            verbKey: 'hold',
            pos: { x: B.outerDoorPos.x - 2, y: B.outerDoorPos.y },
            stand: { x: B.holdDoorPos.x - 8, y: B.holdDoorPos.y + 8 },
            radius: 22,
            holdable: true,
            outline: { rx: 14, ry: 6, top: B.outerDoorRect.y },
            isActive: () => this.bd.held,
            setHeld: (h) => this.setDoorHeld(h),
          });
        }
        out.push({
          id: 'light_switch',
          verbKey: 'light',
          pos: { x: B.lightSwitchPos.x, y: B.lightSwitchPos.y + 70 },
          stand: { x: B.lightSwitchPos.x - 6, y: B.lightSwitchPos.y + 74 },
          radius: 26,
          holdable: false,
          outline: { rx: 8, ry: 4, top: B.lightSwitchPos.y - 4 },
          trigger: () => this.toggleHallLight(),
        });
        out.push({
          id: 'inner_door',
          verbKey: 'enter',
          pos: { x: B.innerDoorPos.x, y: B.innerDoorPos.y },
          stand: { x: B.innerDoorPos.x - 4, y: B.innerDoorPos.y + 6 },
          radius: 24,
          holdable: false,
          outline: { rx: 14, ry: 6, top: B.innerDoorRect.y },
          trigger: () => this.beginTransition('apartment'),
        });
        break;
      }
      case 'last_block': {
        if (!this.lb.hatReturned && this.lb.hatFlyT < 0) {
          out.push({
            id: 'santa_hat',
            verbKey: 'return',
            pos: { x: LB_HAT.x, y: LB_HAT.y },
            stand: { x: LB_HAT.x - 4, y: LB_HAT.y - 6 },
            radius: 30,
            holdable: false,
            outline: { rx: 12, ry: 5, top: LB_HAT.y - 16 },
            trigger: () => this.returnSantaHat(true),
          });
        }
        break;
      }
      case 'apartment': {
        if (this.ap.greeted) {
          const L = this.assets.apartmentLayout;
          if (!this.ap.coatHung) {
            out.push({
              id: 'coat_hook',
              verbKey: 'hang',
              pos: { x: L.coatHook.x + 4, y: 218 },
              stand: { x: L.coatHook.x + 4, y: 226 },
              radius: 22,
              holdable: false,
              outline: { rx: 10, ry: 5, top: L.coatHook.y - 6 },
              trigger: () => this.hangCoat(),
            });
          }
          if (!this.ap.slippersOn) {
            const sp = this.slipperSpot();
            out.push({
              id: 'slippers',
              verbKey: 'slippers',
              pos: { x: sp.x, y: sp.y },
              stand: { x: sp.x - 4, y: sp.y - 2 },
              radius: 20,
              holdable: false,
              outline: { rx: 12, ry: 5, top: L.door.y - 6 },
              trigger: () => this.changeSlippers(),
            });
          }
          if (this.ap.coatHung && this.ap.slippersOn && !this.ap.chairPulled) {
            const c = this.chairPos();
            out.push({
              id: 'chair',
              verbKey: 'pull',
              pos: { x: c.x, y: c.y + 14 },
              stand: { x: c.x + 18, y: c.y + 14 },
              radius: 30,
              holdable: false,
              outline: { rx: 13, ry: 6, top: c.y - 22 },
              trigger: () => this.pullChair(),
            });
          }
          if (this.ap.chairPulled && !this.ap.seated && this.ap.chairPull >= 0.98) {
            const c = this.chairPos();
            const ss = this.sitStandSpot();
            out.push({
              id: 'sit',
              verbKey: 'sit',
              pos: { x: c.x, y: c.y + 14 },
              stand: { x: ss.x, y: ss.y },
              radius: 30,
              holdable: false,
              outline: { rx: 13, ry: 6, top: c.y - 22 },
              trigger: () => this.sitDown(),
            });
          }
        }
        break;
      }
      default:
        break;
    }
    void p;
    return out;
  }

  // -------------------------------------------------------------------------
  // Simulation
  // -------------------------------------------------------------------------

  private update(dt: number): void {
    this.time += dt;
    this.sceneTime += dt;
    this.frame++;
    if (this.scene === 'title') {
      this.updateCamera(dt);
      return;
    }

    // Scene transition fade (hard cuts in capture: capture never transitions)
    if (this.transition) {
      const tr = this.transition;
      tr.t += dt;
      if (tr.phase === 'out') {
        this.fade = easeInOut(tr.t / tr.outS);
        if (tr.t >= tr.outS) {
          this.enterScene(tr.to);
          if (this.companionMode && this.companionNetMode === 'local') {
            this.placeCompanionAtSceneStart(tr.to);
          }
          tr.phase = 'hold';
          tr.t = 0;
          this.fade = 1;
        }
      } else if (tr.phase === 'hold') {
        this.fade = 1;
        if (tr.t >= tr.holdS) {
          tr.phase = 'in';
          tr.t = 0;
        }
      } else {
        this.fade = 1 - easeInOut(tr.t / tr.inS);
        if (tr.t >= tr.inS) {
          this.transition = null;
          this.fade = 0;
        }
      }
    }

    if (this.familyMessageUntil > 0 && this.time >= this.familyMessageUntil) {
      this.familyMessageUntil = 0;
      this.cb.onFamilyMessage(false);
    }

    const p = this.player;
    p.lockT = Math.max(0, p.lockT - dt);
    if (this.companionMode) {
      this.localWalker.lockT = Math.max(0, this.localWalker.lockT - dt);
      this.localWalker.nodT = Math.max(0, this.localWalker.nodT - dt);
      this.localWalker.turnT = Math.max(0, this.localWalker.turnT - dt);
      if (this.localWalker.emote && this.time >= this.localWalker.emoteUntil) {
        this.localWalker.emote = null;
      }
    }
    if (!p.seated && this.ap.dinnerT < 0) {
      const k = 1 - Math.exp(-dt / 1.2);
      p.tension += (this.tensionTarget - p.tension) * k;
    }
    p.nodT = Math.max(0, p.nodT - dt);
    p.turnT = Math.max(0, p.turnT - dt);
    if (p.reachT >= 0) p.reachT += dt;
    if (p.brushT >= 0) p.brushT += dt;
    if (this.tapRing) {
      this.tapRing.t += dt / 0.42;
      if (this.tapRing.t >= 1) this.tapRing = null;
    }
    if (this.visualPops.length > 0) {
      for (let i = this.visualPops.length - 1; i >= 0; i--) {
        this.visualPops[i].t += dt / 1.35;
        if (this.visualPops[i].t >= 1) this.visualPops.splice(i, 1);
      }
    }

    // Toggle-mode door hold is released by walking away
    const actor = this.controlled();
    if (actor.holdingDoor && this.doorToggleMode && Math.hypot(this.moveInput.x, this.moveInput.y) > 0.3) {
      this.releaseHeld();
    }

    if (!this.transition || this.transition.phase === 'in') this.movePlayer(dt);
    else {
      actor.moving = false;
    }

    if (this.companionMode && (!this.transition || this.transition.phase === 'in')) {
      this.updateCompanion(dt);
    }

    switch (this.scene) {
      case 'subway_platform':
        this.updateSubway(dt);
        break;
      case 'street':
        this.updateStreet(dt);
        break;
      case 'last_block':
        this.updateLastBlock(dt);
        break;
      case 'building':
        this.updateBuilding(dt);
        break;
      case 'apartment':
        this.updateInterior(dt);
        if (this.companionMode && !this.transition) this.updateCompanionApartment(dt);
        break;
      default:
        break;
    }

    this.refreshActions();
    this.updateTexts();
    this.updateCamera(dt);
  }

  private movePlayer(dt: number): void {
    const p = this.controlled();
    if (this.companionMode && this.scene === 'apartment') {
      p.moving = false;
      p.speedK = 0;
      return;
    }
    const wasMoving = p.moving;
    if (p.seated || p.lockT > 0 || (p.holdingDoor && !this.doorToggleMode) || this.paused) {
      p.moving = false;
      p.speedK = 0;
      this.settleWalk(dt);
      if (wasMoving && this.companionMode && this.companionNetMode === 'live') {
        this.companionHooks?.onLocalMove?.(p.x, p.y, p.dir, false, this.localWalker.umbrellaOpen, true);
      }
      return;
    }
    let vx = this.moveInput.x;
    let vy = this.moveInput.y;
    if (Math.hypot(vx, vy) < 0.05 && this.path.length > 0) {
      const wp = this.path[0];
      const dx = wp.x - p.x;
      const dy = wp.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 2.2) {
        this.path.shift();
        if (this.path.length === 0) this.destination = null;
        vx = 0;
        vy = 0;
      } else {
        const slow = this.path.length === 1 ? clamp(d / 10, 0.45, 1) : 1;
        vx = (dx / d) * slow;
        vy = (dy / d) * slow;
      }
    }
    let mag = Math.hypot(vx, vy);
    // Weight: ease into a walk (~0.16 s) and out of it (~0.1 s) instead of starting/stopping dead
    if (mag >= 0.05) {
      p.speedK = Math.min(mag, p.speedK + dt / 0.16);
      p.lastUx = vx / mag;
      p.lastUy = vy / mag;
    } else {
      p.speedK = Math.max(0, p.speedK - dt / 0.1);
    }
    if (p.speedK < 0.02) {
      p.moving = false;
      p.speedK = 0;
      p.bagSway *= 0.9;
      this.settleWalk(dt);
      if (wasMoving && this.companionMode && this.companionNetMode === 'live') {
        this.companionHooks?.onLocalMove?.(p.x, p.y, p.dir, false, this.localWalker.umbrellaOpen, true);
      }
      return;
    }
    mag = p.speedK;
    if (p.holdingDoor) this.releaseHeld();
    const indoor = this.scene === 'apartment' || (this.scene === 'building' && p.x > 330);
    const speed = (indoor ? 40 : 50) * this.walkSpeedScale();
    const ox = p.x;
    const oy = p.y;
    const stepLen = mag * speed * dt;
    const keyboard = Math.hypot(this.moveInput.x, this.moveInput.y) >= 0.05;
    const ux = p.lastUx;
    const uy = p.lastUy;
    const res = this.steerStep(ux, uy, stepLen, keyboard);
    if (res) {
      p.x += res.x;
      p.y += res.y;
    }
    // Pushing toward a closed door opens it, whether or not the steering found a way to slide
    this.onPlayerPush(ux, uy, dt, !res || Math.hypot(res.x, res.y) < stepLen * 0.35);
    const moved = dist(ox, oy, p.x, p.y);
    p.moving = moved > 0.05;
    if (moved > 0.01) {
      this.hasMoved = true;
      this.faceToward(p.x - ox, p.y - oy, ux, uy, dt);
      p.bagSway = clamp(p.bagSway + (p.x - ox) * -0.25, -2, 2) * 0.92;
      this.advanceWalk(moved);
      this.stuckT = 0;
    } else {
      p.speedK = Math.min(p.speedK, 0.3);
      this.faceToward(ux, uy, ux, uy, dt);
      this.settleWalk(dt);
      if (this.path.length) {
        this.stuckT += dt;
        if (this.stuckT > 0.6) {
          this.path = [];
          this.destination = null;
          this.stuckT = 0;
        }
      }
    }
    if (this.companionMode && this.companionNetMode === 'live' && (moved > 0.01 || wasMoving !== p.moving)) {
      this.companionHooks?.onLocalMove?.(p.x, p.y, p.dir, p.moving, this.localWalker.umbrellaOpen, wasMoving !== p.moving);
    }
  }

  /** Tired at the start of the route, a touch looser once people have made room for him. */
  private walkSpeedScale(): number {
    if (this.companionMode) return 1.18;
    return this.player.speedScale * (0.9 + 0.1 * (1 - clamp(this.player.tension, 0, 1)));
  }

  /** Walk-cycle length in world px (two steps); the coat sheet has 8 frames, contacts at 0 and 4. */
  private static readonly CYCLE_PX = 44;

  /** Distance-driven walk cycle: frames follow the ground covered, footsteps land on contact frames. */
  private advanceWalk(moved: number, target: PlayerState = this.controlled()): void {
    const p = target;
    const before = p.walkPhase;
    p.walkPhase += moved / GameEngine.CYCLE_PX;
    const crossed = Math.floor(before * 2) !== Math.floor(p.walkPhase * 2);
    p.walkPhase %= 1;
    if (crossed) this.onFootstep(p);
  }

  /** After stopping, finish the stride to the feet-together frame instead of popping to it. */
  private settleWalk(dt: number, target: PlayerState = this.controlled()): void {
    const p = target;
    const f = p.walkPhase;
    if (f === 0) return;
    if (f < 0.07 || this.reducedMotion) {
      p.walkPhase = 0;
      return;
    }
    const next = f + dt * 2.4;
    if (f < 0.5 && next >= 0.5) this.onFootstep(p);
    p.walkPhase = next >= 1 ? 0 : next;
  }

  /**
   * Facing follows actual motion with a short hysteresis (no flicker while sliding
   * along a wall); a reversal turns through the camera-facing side for a beat.
   */
  private faceToward(mx: number, my: number, ix: number, iy: number, dt: number): void {
    const p = this.controlled();
    const cand = dirFromDelta(mx, my, p.dir);
    const intent = dirFromDelta(ix, iy, p.dir);
    if (cand === p.dir) {
      p.dirHoldT = 0;
      return;
    }
    p.dirHoldT += dt;
    if (cand !== intent && p.dirHoldT < 0.09) return;
    const opposite: Record<IsoDir, IsoDir> = { SE: 'NW', NW: 'SE', SW: 'NE', NE: 'SW' };
    if (opposite[p.dir] === cand && !this.reducedMotion) {
      p.turnDir = cand === 'NW' || cand === 'SE' ? 'SW' : 'SE';
      p.turnT = 0.08;
    }
    p.dir = cand;
    p.dirHoldT = 0;
  }

  /**
   * One movement step with wall sliding and corridor funnelling.
   *
   * (ux, uy) is the unit input direction in screen space; the iso floor is
   * foreshortened vertically (0.86). If the direct step is blocked we try
   * deflected directions (both sides, increasing angle). Shallow deflections
   * (oblique walls) slide immediately; steep ones (head-on walls) only slide
   * toward a side where a short probe finds an opening that lets the original
   * direction continue (a corridor mouth, the gap past a chair or a pillar).
   * If Jacky is somehow standing inside a dynamic blocker (a chair pulled
   * into him, an NPC stepping onto him) any step that leaves it is allowed.
   */
  private steerStep(ux: number, uy: number, len: number, keyboard: boolean): Vec2 | null {
    const p = this.controlled();
    const FY = 0.86;
    const at = (a: number, l: number): Vec2 => {
      const c = Math.cos(a);
      const s = Math.sin(a);
      return { x: (ux * c - uy * s) * l, y: (ux * s + uy * c) * l * FY };
    };
    const d0 = at(0, len);
    if (this.canStand(p.x + d0.x, p.y + d0.y)) {
      this.slideSide = 0;
      return d0;
    }
    // Escape hatch: never trapped inside a dynamic blocker
    if (!this.canStand(p.x, p.y) && this.staticWalkable(p.x + d0.x, p.y + d0.y)) return d0;

    // Companion avatars only take shallow deflections, so their facing always matches their feet
    const ANG = this.companionMode ? [0.3, 0.55] : [0.3, 0.55, 0.8, 1.05, 1.3, 1.5];
    const firstFree = (side: number, x: number, y: number, l: number): number => {
      for (let i = 0; i < ANG.length; i++) {
        const d = at(side * ANG[i], l);
        if (this.canStand(x + d.x, y + d.y)) return i;
      }
      return -1;
    };
    // How far (px) along the wall on this side until the original direction is free again
    const probe = (side: number): number => {
      let x = p.x;
      let y = p.y;
      for (let i = 0; i < 84; i++) {
        const f = at(0, 1.5);
        if (i > 0 && this.canStand(x + f.x, y + f.y) && this.canStand(x + f.x * 3, y + f.y * 3)) return i;
        const k = firstFree(side, x, y, 1);
        if (k < 0) return Infinity;
        const d = at(side * ANG[k], 1);
        x += d.x;
        y += d.y;
      }
      return Infinity;
    };
    const kL = firstFree(-1, p.x, p.y, len);
    const kR = firstFree(1, p.x, p.y, len);
    let side = 0;
    if (this.slideSide !== 0 && (this.slideSide < 0 ? kL : kR) >= 0) {
      side = this.slideSide; // keep sliding the same way (no jitter at corners)
    } else if (kL >= 0 || kR >= 0) {
      const shallow = 2; // index of the steepest angle that counts as an oblique wall (~46 deg)
      const lOk = kL >= 0;
      const rOk = kR >= 0;
      if (lOk && rOk && kL !== kR && Math.min(kL, kR) <= shallow) side = kL < kR ? -1 : 1;
      else {
        const pl = lOk && keyboard ? probe(-1) : Infinity;
        const pr = rOk && keyboard ? probe(1) : Infinity;
        if (pl < Infinity || pr < Infinity) side = pl <= pr ? -1 : 1;
        else if (lOk && kL <= shallow && (!rOk || kL <= kR)) side = -1;
        else if (rOk && kR <= shallow) side = 1;
      }
    }
    if (side === 0) {
      this.slideSide = 0;
      return null;
    }
    this.slideSide = side;
    const k = side < 0 ? kL : kR;
    const a = ANG[k];
    // Slide a little slower the harder we deflect, but never crawl
    return at(side * a, len * Math.max(0.55, Math.cos(a) * 0.5 + 0.5));
  }

  /** Inside the scene's walkable floor, ignoring static and dynamic blockers. */
  private staticWalkable(x: number, y: number): boolean {
    for (const s of this.geom.walk) if (inShape(s, x, y)) return true;
    return false;
  }

  private onPlayerPush(ux: number, uy: number, dt: number, blocked: boolean): void {
    // Pushing against a closed outer door opens it in single-player (progress never locks)
    if (this.companionMode || this.scene !== 'building' || this.bd.doorAngle >= 0.55) {
      this.bd.pushT = 0;
      return;
    }
    const B = this.bl();
    const p = this.controlled();
    const dx = B.outerDoorPos.x - p.x;
    const dy = B.outerDoorPos.y - p.y;
    const d = Math.hypot(dx, dy);
    const toward = d > 0.01 ? (ux * dx + uy * dy) / d : 1;
    // Toward the door, or pressing on into the vestibule from the landing (the door is in the way)
    const onward = ux > 0.5 && p.x > B.outerDoorPos.x - 34 && p.y < B.outerDoorPos.y + 26;
    if (d < 30 && (toward > 0.35 || (onward && blocked)) && (blocked || d < 14)) {
      this.bd.pushT += dt;
      if (this.bd.pushT > 0.22) {
        this.bd.selfOpenT = 1.8;
        this.bd.pushT = 0;
      }
    } else {
      this.bd.pushT = 0;
    }
  }

  private surfaceAt(x: number, y: number): FootSurface {
    switch (this.scene) {
      case 'subway_platform':
        return 'tile';
      case 'street':
        return pointInPoly(SNOW_LANE_POLY, x, y) ? 'snow' : 'pavement';
      case 'last_block':
        return 'snow';
      case 'building': {
        if (x > 330) return 'tile';
        return y > 240 && x < 210 ? 'pavement' : 'snow';
      }
      case 'apartment':
        return this.ap.slippersOn ? 'slipper' : 'wood';
      default:
        return 'pavement';
    }
  }

  private onFootstep(target: PlayerState = this.controlled()): void {
    const p = target;
    const surf = this.surfaceAt(p.x, p.y);
    this.sound.playFootstep?.(surf);
    p.stepSide = 1 - p.stepSide;
    if (this.scene === 'street' && surf === 'snow') {
      const dirX = p.dir === 'SE' || p.dir === 'NE' ? 1 : -1;
      const side = p.stepSide ? 2 : -2;
      this.st.footprints.push({ x: p.x - 1, y: p.y + side * 0.5 - 1, dirX, age: 0 });
      if (this.st.footprints.length > 260) this.st.footprints.shift();
    }
  }

  private moveNpc(n: Npc, dt: number, blocked?: (nx: number, ny: number) => boolean): boolean {
    if (n.path.length === 0) {
      n.moving = false;
      return true;
    }
    const wp = n.path[0];
    const dx = wp.x - n.x;
    const dy = wp.y - n.y;
    const d = Math.hypot(dx, dy);
    // Ease into the walk and slow into the final stop (no instant start/stop)
    n.vk = Math.min(1, (n.vk ?? 0) + dt / 0.25);
    const arrive = n.path.length === 1 ? clamp(d / 9, 0.35, 1) : 1;
    const step = n.speed * dt * n.vk * arrive;
    if (d <= step + 0.3) {
      if (blocked && blocked(wp.x, wp.y)) {
        n.moving = false;
        n.vk = 0;
        return false;
      }
      n.anim += d;
      n.x = wp.x;
      n.y = wp.y;
      n.path.shift();
    } else {
      const nx = n.x + (dx / d) * step;
      const ny = n.y + (dy / d) * step;
      if (blocked && blocked(nx, ny)) {
        n.moving = false;
        n.vk = 0;
        return false;
      }
      n.x = nx;
      n.y = ny;
      n.anim += step;
      n.dir = dirFromDelta(dx, dy, n.dir);
    }
    n.moving = true;
    if (n.path.length === 0) {
      n.moving = false;
      n.vk = 0;
    }
    return n.path.length === 0;
  }

  // --- Companion multiplayer simulation (live WS sync + offline local fallback)

  private moveJackyLocally(tx: number, ty: number, speed: number, dt: number): boolean {
    const p = this.player;
    if (this.scene === 'apartment') {
      // Split an off-diagonal leg into two diagonal legs (SE/NW first, then NE/SW)
      const c = isoComponents(tx - p.x, ty - p.y);
      if (Math.abs(c.a) > 2 && Math.abs(c.b) > 2) {
        const mx = tx - ISO_W.x * c.b;
        const my = ty - ISO_W.y * c.b;
        this.moveJackyLocallyStraight(mx, my, speed, dt);
        return false;
      }
    }
    return this.moveJackyLocallyStraight(tx, ty, speed, dt);
  }

  private moveJackyLocallyStraight(tx: number, ty: number, speed: number, dt: number): boolean {
    const p = this.player;
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d <= speed * dt + 0.6) {
      p.x = tx;
      p.y = ty;
      p.moving = false;
      this.settleWalk(dt, p);
      return true;
    }
    const step = speed * dt;
    p.dir = dirFromDelta(dx, dy, p.dir);
    p.x += (dx / d) * step;
    p.y += (dy / d) * step;
    p.moving = true;
    this.advanceWalk(step, p);
    return false;
  }

  private updateCompanion(dt: number): void {
    const w = this.mpWorld;
    const p = this.player;

    // 1. Interpolate remote live companions smoothly
    for (const r of this.remoteWalkers.values()) {
      const ox = r.x;
      const oy = r.y;
      const k = 1 - Math.exp(-dt * 12);
      r.x += (r.tx - r.x) * k;
      r.y += (r.ty - r.y) * k;
      const moved = dist(ox, oy, r.x, r.y);
      if (r.moving || moved > 0.15) {
        r.animTime += dt;
        r.stepDist += moved;
        if (r.stepDist >= 22) {
          r.stepDist = 0;
          r.stepSide = 1 - r.stepSide;
          if (this.scene === 'street' && pointInPoly(SNOW_LANE_POLY, r.x, r.y)) {
            const dirX = r.dir === 'SE' || r.dir === 'NE' ? 1 : -1;
            const side = r.stepSide ? 2 : -2;
            this.st.footprints.push({ x: r.x - 1, y: r.y + side * 0.5 - 1, dirX, age: 0 });
            if (this.st.footprints.length > 260) this.st.footprints.shift();
          }
        }
      }
    }

    // 2. Drive Jacky from live WebSocket snapshot OR offline local companion pacing
    if (this.scene !== 'apartment') {
      if (this.companionNetMode === 'live') {
        const ox = p.x;
        const oy = p.y;
        const k = 1 - Math.exp(-dt * 12);
        p.x += (this.mpJacky.x - p.x) * k;
        p.y += (this.mpJacky.y - p.y) * k;
        const moved = dist(ox, oy, p.x, p.y);
        p.dir = this.mpJacky.dir;
        p.moving = this.mpJacky.moving || moved > 0.12;
        if (moved > 0.05) this.advanceWalk(moved, p);
        else this.settleWalk(dt, p);
        p.coatSnow = this.mpJacky.coatSnow;
        this.tensionTarget = this.mpJacky.tension;
        if (this.mpJacky.nodTimer > p.nodT) p.nodT = this.mpJacky.nodTimer;
      } else {
        this.tickLocalCompanionJacky(dt);
      }
    }

    // 3. Shared umbrella check: gentle visual heart when sheltering Jacky in snow
    if ((this.scene === 'street' || this.scene === 'last_block') && !this.umbrellaShelterHinted) {
      const localShelter =
        this.localWalker.umbrellaOpen &&
        dist(this.localWalker.x, this.localWalker.y, p.x, p.y) < 48;
      if (localShelter || this.mpJacky.shelteredByUmbrella) {
        this.umbrellaShelterHinted = true;
        this.spawnVisualPop(p.x, p.y - 56, 'heart');
      }
    }

    // 4. Update autonomous ambient animal + human escort walkers alongside Jacky
    this.updateAmbientWalkers(dt);

    // 5. Reflect shared world flags into each scene's visuals
    if (this.scene === 'subway_platform' && w.subwayMadeRoom && this.sub.travelerState === 'adjust') {
      this.sub.travelerState = 'zip';
      this.sub.travelerT = 0;
    }
    if (this.scene === 'last_block' && w.hatReturned && !this.lb.hatReturned && this.lb.hatFlyT < 0) {
      this.returnSantaHat(true);
    }
  }

  private tickLocalCompanionJacky(dt: number): void {
    const w = this.mpWorld;
    const p = this.player;
    const dLocal = dist(this.localWalker.x, this.localWalker.y, p.x, p.y);
    const pace = dLocal < 78 ? 1.0 : dLocal < 130 ? 0.72 : 0.45;
    const umbrellaNear = this.localWalker.umbrellaOpen && dLocal < 48;
    this.mpJacky.shelteredByUmbrella = umbrellaNear;

    if (this.scene === 'subway_platform') {
      if (this.mpJacky.stage === 'start') {
        if (this.sceneTime >= 2.0) this.mpJacky.stage = 'walk_to_mandarin';
      } else if (this.mpJacky.stage === 'walk_to_mandarin') {
        if (this.moveJackyLocally(266, 270, 42 * pace, dt)) {
          w.mandarinRolled = true;
          w.mandarinPos = { x: 318, y: 256 };
          this.mpJacky.stage = 'mandarin_pause';
          this.localStageStartT = this.sceneTime;
        }
      } else if (this.mpJacky.stage === 'mandarin_pause') {
        p.moving = false;
        p.dir = 'NE';
        this.settleWalk(dt, p);
        if (w.mandarinReturned || this.sceneTime - this.localStageStartT >= 7.5) {
          w.mandarinReturned = true;
          this.mpJacky.stage = 'walk_bottleneck';
        }
      } else if (this.mpJacky.stage === 'walk_bottleneck') {
        const tx = w.subwayMadeRoom ? 378 : 436;
        const ty = w.subwayMadeRoom ? 224 : 268;
        if (this.moveJackyLocally(tx, ty, 44 * pace, dt)) {
          this.mpJacky.stage = 'walk_stairs';
        }
      } else if (this.mpJacky.stage === 'walk_stairs') {
        const sx = w.subwayMadeRoom ? 456 : 520;
        const sy = w.subwayMadeRoom ? 214 : 244;
        if (this.moveJackyLocally(sx, sy, 46 * pace, dt)) {
          this.beginTransition('street');
        }
      }
    } else if (this.scene === 'street') {
      const cycle = this.sceneTime % 19;
      const isWalk = this.sceneTime >= w.crosswalkForceWalkAt || cycle >= 10.5;
      w.signal = isWalk ? 'walk' : 'wait';
      if (p.moving && !umbrellaNear && p.x > 110 && p.x < 405) {
        p.coatSnow = clamp(p.coatSnow + dt * 0.16, 0, 1);
      }
      if (this.mpJacky.stage === 'walk_curb') {
        if (this.moveJackyLocally(264, 238, 40 * pace, dt)) this.mpJacky.stage = 'walk_to_corner';
      } else if (this.mpJacky.stage === 'walk_to_corner') {
        if (this.moveJackyLocally(358, 260, 42 * pace, dt)) this.mpJacky.stage = 'wait_crosswalk';
      } else if (this.mpJacky.stage === 'wait_crosswalk') {
        p.moving = false;
        p.dir = 'SE';
        this.settleWalk(dt, p);
        if (w.signal === 'walk') this.mpJacky.stage = 'cross_street';
      } else if (this.mpJacky.stage === 'cross_street') {
        if (this.moveJackyLocally(516, 336, 46 * Math.max(0.75, pace), dt)) {
          this.beginTransition('last_block');
        }
      }
    } else if (this.scene === 'last_block') {
      if (p.moving && !umbrellaNear) p.coatSnow = clamp(p.coatSnow + dt * 0.08, 0, 1);
      if (this.mpJacky.stage === 'walk_block') {
        if (this.moveJackyLocally(234, 240, 40 * pace, dt)) {
          this.mpJacky.stage = 'santacon_pause';
          this.localStageStartT = this.sceneTime;
        }
      } else if (this.mpJacky.stage === 'santacon_pause') {
        p.moving = false;
        p.dir = 'SE';
        this.settleWalk(dt, p);
        if (w.hatReturned || w.blockLaneOpened || this.sceneTime - this.localStageStartT >= 4.5) {
          this.mpJacky.stage = 'walk_past_tree';
        }
      } else if (this.mpJacky.stage === 'walk_past_tree') {
        if (this.moveJackyLocally(434, 314, 42 * pace, dt)) this.mpJacky.stage = 'walk_to_stoop';
      } else if (this.mpJacky.stage === 'walk_to_stoop') {
        if (this.moveJackyLocally(504, 314, 42 * Math.max(0.75, pace), dt)) {
          this.beginTransition('building');
        }
      }
    } else if (this.scene === 'building') {
      const playerHolding = w.doorHolders.length > 0;
      const jackyInDoor = p.x > 304 && p.x < 356;
      const wantOpen =
        playerHolding ||
        jackyInDoor ||
        this.mpJacky.stage === 'open_self' ||
        this.mpJacky.stage === 'enter_vestibule';
      w.outerDoorOpen = clamp(w.outerDoorOpen + (wantOpen ? 1 : -1) * dt * 2.8, 0, 1);

      if (this.mpJacky.stage === 'climb_stoop') {
        if (this.moveJackyLocally(292, 236, 38 * pace, dt)) {
          this.mpJacky.stage = 'door_wait';
          this.localStageStartT = this.sceneTime;
        }
      } else if (this.mpJacky.stage === 'door_wait') {
        p.moving = false;
        p.dir = 'NE';
        this.settleWalk(dt, p);
        if (playerHolding && w.outerDoorOpen > 0.65) {
          w.doorHeldForJacky = true;
          p.nodT = 0.85;
          this.mpJacky.stage = 'enter_vestibule';
        } else if (this.sceneTime - this.localStageStartT >= 6.5) {
          this.mpJacky.stage = 'open_self';
          this.localStageStartT = this.sceneTime;
        }
      } else if (this.mpJacky.stage === 'open_self') {
        p.moving = false;
        if (w.outerDoorOpen > 0.8) this.mpJacky.stage = 'enter_vestibule';
      } else if (this.mpJacky.stage === 'enter_vestibule') {
        if (this.moveJackyLocally(424, 222, 46, dt)) {
          w.jackyEnteredBuilding = true;
          this.mpJacky.stage = 'goodbye_wait';
          this.localStageStartT = this.sceneTime;
        }
      } else if (this.mpJacky.stage === 'goodbye_wait') {
        p.moving = false;
        p.dir = 'SW';
        this.settleWalk(dt, p);
        const waited = this.sceneTime - this.localStageStartT;
        if ((w.wavedGoodbye && waited >= 1.2) || waited >= 5.5) {
          this.mpJacky.stage = 'walk_inner_door';
        }
      } else if (this.mpJacky.stage === 'walk_inner_door') {
        if (this.moveJackyLocally(514, 206, 46, dt)) {
          this.beginTransition('apartment');
        }
      }
    }

    this.mpJacky.x = p.x;
    this.mpJacky.y = p.y;
    this.mpJacky.dir = p.dir;
    this.mpJacky.moving = p.moving;
    this.mpJacky.coatSnow = p.coatSnow;
  }

  /**
   * In companion mode, players say goodbye at the stoop and watch Jacky settle
   * into his warm family dinner automatically (no awkward strangers inside his kitchen).
   */
  private updateCompanionApartment(dt: number): void {
    const ap = this.ap;
    const p = this.player;
    const L = this.assets.apartmentLayout;
    if (!ap.greeted || ap.seated || ap.sitT >= 0) return;
    if (p.lockT > 0) return;

    this.localAptStepT += dt;
    if (this.localAptStep === 0) {
      // Unhurried quiet beat after the doorway greeting before stepping to the coat hook
      if (this.localAptStepT >= 0.6) {
        this.localAptStep = 1;
        this.localAptStepT = 0;
      }
    } else if (this.localAptStep === 1) {
      if (!ap.coatHung) {
        if (this.moveJackyLocally(L.coatHook.x + 4, 226, 34, dt)) {
          this.hangCoat();
          this.localAptStep = 2;
          this.localAptStepT = 0;
        }
      } else {
        this.localAptStep = 2;
      }
    } else if (this.localAptStep === 2) {
      if (this.localAptStepT < 0.25) return;
      if (!ap.slippersOn) {
        const sp = this.slipperSpot();
        if (this.moveJackyLocally(sp.x - 4, sp.y - 2, 34, dt)) {
          this.changeSlippers();
          this.localAptStep = 3;
          this.localAptStepT = 0;
        }
      } else {
        this.localAptStep = 3;
      }
    } else if (this.localAptStep === 3) {
      if (this.localAptStepT < 0.35) return;
      if (!ap.chairPulled) {
        if (this.moveJackyLocally(L.chairTucked.x + 18, L.chairTucked.y + 14, 34, dt)) {
          this.pullChair();
          this.localAptStep = 4;
          this.localAptStepT = 0;
        }
      } else {
        this.localAptStep = 4;
      }
    } else if (this.localAptStep === 4) {
      if (ap.chairPull >= 0.99 && this.localAptStepT >= 0.25 && !ap.seated && ap.sitT < 0) {
        this.sitDown();
        this.localAptStep = 5;
      }
    }
  }

  // --- Scene 1: subway platform ---------------------------------------------

  private updateSubway(dt: number): void {
    const s = this.sub;
    const p = this.player;
    s.trainT += dt;
    if (!s.trainSoundPlayed) {
      s.trainSoundPlayed = true;
      this.sound.playTrainDepart?.();
    }

    // Commuter heads for the exit stairs
    const c = this.commuter;
    c.t += dt;
    if (c.state === 'wait' && c.t > 0.2) {
      c.state = 'walk';
      // Heads along the foreground edge toward the far exit (never crowds Jacky or companions)
      c.path = [
        { x: 254, y: 354 },
        { x: 170, y: 378 },
        { x: 80, y: 404 },
      ];
    }
    if (c.state === 'walk') {
      // Polite but never stuck: pauses briefly for Jacky, keeps >=12px from the traveler
      const tv = this.traveler;
      const before = { x: c.x, y: c.y };
      const done = this.moveNpc(
        c,
        dt,
        (nx, ny) =>
          this.commuterPassT <= 0 &&
          (dist(nx, ny, p.x, p.y) < 10 || (tv.visible && dist(nx, ny, tv.x, tv.y) < 13)),
      );
      this.commuterPassT = Math.max(0, this.commuterPassT - dt);
      if (dist(before.x, before.y, c.x, c.y) < 0.01) {
        this.commuterBlockT += dt;
        if (this.commuterBlockT > 0.8) {
          this.commuterBlockT = 0;
          this.commuterPassT = 1.0;
        }
      } else {
        this.commuterBlockT = 0;
      }
      if (done) {
        c.state = 'gone';
        c.visible = false;
      }
    }

    // Traveler bottleneck: adjust suitcase ~4.5s after Jacky approaches, zip, move aside
    const t = this.traveler;
    const dJ = dist(p.x, p.y, t.x, t.y);
    if (!s.travelerNoticed && (dJ < 130 || this.sceneTime > 9)) s.travelerNoticed = true;
    if (s.travelerState === 'adjust') {
      if (s.travelerNoticed) s.travelerT += dt;
      if (s.travelerT >= 4.5) {
        s.travelerState = 'zip';
        s.travelerT = 0;
        this.sound.playSoftPop?.();
      }
    } else if (s.travelerState === 'zip') {
      s.travelerT += dt;
      s.suitcaseUpright = clamp(s.travelerT / 0.6, 0, 1);
      if (s.travelerT >= 0.7) {
        s.travelerState = 'aside';
        s.travelerT = 0;
        t.path = [
          { x: 438, y: 268 },
          { x: 400, y: 292 },
          { x: 330, y: 326 },
          { x: 250, y: 352 },
          { x: 170, y: 372 },
        ];
        t.speed = 30;
      }
    } else if (s.travelerState === 'aside') {
      s.travelerT += dt;
      const done = this.moveNpc(t, dt, (nx, ny) => dist(nx, ny, p.x, p.y) < 10);
      s.suitcase.x = t.x - 14;
      s.suitcase.y = t.y - 2;
      if (done) {
        s.travelerState = 'gone';
        t.visible = false;
      }
    }
    // Small mutual nod when passing close by
    if (!s.nodDone && t.visible && dJ < 34) {
      s.nodDone = true;
      t.nodT = 0.7;
      p.nodT = 0.7;
    }
    t.nodT = Math.max(0, t.nodT - dt);

    // A subway rat briefly scurries beneath the bench (ordinary city detail)
    if (s.ratT < 0 && this.sceneTime > 2.2) {
      s.ratT = 0;
      this.sound.playRatSqueak?.();
    }
    if (s.ratT >= 0) s.ratT += dt;

    // Exit: stepping onto the bottom stair (single-player only; companion mode uses Jacky's journey)
    const cross = (p.x - STAIR_A.x) * (STAIR_B.y - STAIR_A.y) - (p.y - STAIR_A.y) * (STAIR_B.x - STAIR_A.x);
    const sd = cross / Math.hypot(STAIR_B.x - STAIR_A.x, STAIR_B.y - STAIR_A.y);
    if (!this.capture && !this.companionMode && sd > 2.5) this.beginTransition('street');
  }

  // --- Scene 2: street -------------------------------------------------------

  private signalState(): 'wait' | 'walk' {
    return this.st.phase === 'walk' ? 'walk' : 'wait';
  }

  private updateStreet(dt: number): void {
    const s = this.st;
    const p = this.player;
    // Signal cycle: cars 6s -> clearance 1.5s -> WALK 8s (in companion mode, synced with mpWorld.signal)
    s.cycleT += dt;
    const pedOnCross =
      pointInPoly(CROSSWALK_POLY, p.x, p.y) ||
      (this.companionMode && pointInPoly(CROSSWALK_POLY, this.localWalker.x, this.localWalker.y)) ||
      (this.companionMode && this.ambientWalkers.some((aw) => pointInPoly(CROSSWALK_POLY, aw.x, aw.y))) ||
      (this.companionMode && Array.from(this.remoteWalkers.values()).some((r) => pointInPoly(CROSSWALK_POLY, r.x, r.y))) ||
      pointInPoly(CROSSWALK_POLY, this.pedestrian.x, this.pedestrian.y);
    if (this.companionMode) {
      if (this.mpWorld.signal === 'walk' && s.phase !== 'walk') {
        s.phase = 'walk';
        s.cycleT = 0;
        this.sound.playWalkChime?.();
      } else if (this.mpWorld.signal === 'wait' && s.phase === 'walk' && !pedOnCross) {
        s.phase = 'cars';
        s.cycleT = 0;
      }
    } else {
      if (s.phase === 'cars' && s.cycleT >= 6) {
        s.phase = 'clear';
        s.cycleT = 0;
      } else if (s.phase === 'clear' && s.cycleT >= 1.5) {
        s.phase = 'walk';
        s.cycleT = 0;
        this.sound.playWalkChime?.();
      } else if (s.phase === 'walk' && s.cycleT >= 8 && !pedOnCross) {
        s.phase = 'cars';
        s.cycleT = 0;
      }
    }
    const sig = this.signalState();
    s.lastSignal = sig;

    // Cars stop cleanly behind the crosswalk unless they have green; the iconic yellow cab
    // pulls up cleanly to CAR_STOP_S and waits patiently as Jacky approaches the corner and crosses!
    const carsMayGo = s.phase === 'cars' && !pedOnCross;
    const jackyNearCorner = !this.capture && p.x > 130 && p.x < 525;
    const sorted = [...s.cars].sort((a, b) => b.s - a.s);
    for (let i = 0; i < sorted.length; i++) {
      const car = sorted[i];
      const ahead = i > 0 ? sorted[i - 1] : null;
      let target = car.kind === 'taxi' ? 60 : 66;
      let limit = Infinity;
      const cabYields = car.kind === 'taxi' && (jackyNearCorner || this.sceneTime > 1.8) && p.x < 525;
      if ((!carsMayGo || cabYields) && car.s <= CAR_STOP_S + 4) limit = CAR_STOP_S;
      if (ahead && ahead.s > car.s) limit = Math.min(limit, ahead.s - 128);
      const gap = limit - car.s;
      // Constant gentle deceleration profile (~26 px/s^2): cars roll to a stop, never jolt
      if (gap < 120) target = Math.min(target, Math.sqrt(2 * 26 * Math.max(0, gap)));
      if (gap <= 0.5) target = 0;
      if (target < car.speed - 1 && car.speed > 20 && !car.braked && gap < 90) {
        car.braked = true; // eases to a stop (no brake squeal: nothing startles on the way home)
      }
      if (target > 30) car.braked = false;
      car.speed += clamp(target - car.speed, -34 * dt, 30 * dt);
      car.s += car.speed * dt;
      if (car.s > CAR_END_S) {
        car.s = -180 - this.rng() * 100;
        car.speed = 64;
      }
    }

    // Pedestrian waits at the corner, crosses with Jacky on WALK
    const ped = this.pedestrian;
    ped.t += dt;
    if (ped.state === 'wait' && sig === 'walk' && (dist(p.x, p.y, 330, 262) < 90 || ped.t > 16)) {
      ped.state = 'cross';
      ped.path = [
        { x: 362, y: 272 },
        { x: 474, y: 322 },
        { x: 560, y: 344 },
        { x: 668, y: 352 },
      ];
    }
    if (ped.state === 'cross') {
      const done = this.moveNpc(ped, dt, (nx, ny) => dist(nx, ny, p.x, p.y) < 8);
      if (done) {
        ped.state = 'gone';
        ped.visible = false;
      }
    }
    this.bystander.t += dt;

    // Snowy lane: coat dusting + persistent footprints soften slowly
    if (!this.companionMode && pointInPoly(SNOW_LANE_POLY, p.x, p.y)) {
      p.coatSnow = clamp(p.coatSnow + dt * 0.16, 0, 1);
    }
    for (const f of s.footprints) f.age += dt;

    // Bodega cat lifts its head when Jacky (or your companion) is near
    const near =
      dist(p.x, p.y, 276, 244) < 40 ||
      (this.companionMode && dist(this.localWalker.x, this.localWalker.y, 276, 244) < 44);
    s.catAwake = clamp(s.catAwake + (near ? dt * 2 : -dt * 0.6), 0, 1);
    if (s.catPetT > 0) s.catPetT = Math.max(0, s.catPetT - dt);

    // 肠粉 cart: resting for the night until Jacky comes along the shop fronts, then its bulb
    // warms and the steamer breathes again (stays lit once woken; capture keeps it soft)
    if (!s.changfenWoke && Math.abs(p.x - CHANGFEN_CART.x) < 64 && Math.abs(p.y - CHANGFEN_CART.y) < 44) s.changfenWoke = true;
    const litGoal = s.changfenWoke ? (this.capture ? 0.85 : 1) : 0;
    s.changfenLit = s.changfenLit < litGoal ? Math.min(litGoal, s.changfenLit + dt * 0.8) : Math.max(litGoal, s.changfenLit - dt * 0.8);

    // A warm zongzi for the tired night-shift neighbor: a small nod from Jacky as he comes near,
    // the parcel passes hand to hand, a tiny heart rises. Never blocks him, never any text.
    if (!s.zongziStarted && dist(p.x, p.y, NIGHT_WORKER.x, NIGHT_WORKER.y) < 54) {
      s.zongziStarted = true;
      p.nodT = Math.max(p.nodT, 0.7);
      if (!this.companionMode && !p.moving) p.dir = NIGHT_WORKER.x >= p.x ? 'NE' : 'NW';
    }
    if (s.zongziStarted && s.zongziShare < 1) {
      s.zongziShare = clamp(s.zongziShare + dt / ZONGZI_SHARE_S, 0, 1);
      if (s.zongziShare >= 0.35 && !s.zongziSoundPlayed) {
        s.zongziSoundPlayed = true;
        this.sound.playZongziHandover?.();
      }
    }

    // Hint: waiting at the curb
    const actor = this.controlled();
    const atCurb = dist(actor.x, actor.y, 342, 272) < 18 && sig === 'wait';
    if (!this.capture) this.setHint(atCurb ? 'hintWaitSignal' : null);

    if (!this.capture && !this.companionMode && p.x > 596 && p.y > 334) this.beginTransition('last_block');
  }

  private petCat(): void {
    this.st.catPetted = true;
    this.st.catPetT = 1.6;
    this.st.catAwake = 1;
    this.player.lockT = 0.8;
    this.player.dir = 'NW';
    this.sound.playCatPurr?.();
    if (!this.capture) this.showDiscovery('catDiscovery', 3.2);
  }

  private carPos(car: StreetCar): Vec2 {
    return { x: CAR_PATH_START.x + CAR_DIR.x * car.s, y: CAR_PATH_START.y + CAR_DIR.y * car.s };
  }

  // --- Scene 3: building entrance -------------------------------------------

  private setDoorHeld(held: boolean): void {
    const p = this.player;
    const B = this.bl();
    if (held) {
      this.bd.held = true;
      p.holdingDoor = true;
      this.path = [];
      this.destination = null;
      // Step beside the swinging leaf and face the stoop (toward whoever is coming)
      const hx = B.holdDoorPos.x - 16;
      const hy = B.holdDoorPos.y + 12;
      if (this.canStand(hx, hy) || dist(p.x, p.y, hx, hy) < 30) {
        p.x = hx;
        p.y = hy;
      }
      p.dir = 'SE';
      if (!this.bd.latchPlayed) {
        this.bd.latchPlayed = true;
        this.sound.playDoorLatch?.();
      }
      this.sound.playDoorSwing?.();
    } else {
      this.bd.held = false;
      p.holdingDoor = false;
      this.bd.latchPlayed = false;
    }
  }

  private toggleHallLight(): void {
    this.bd.lightOn = !this.bd.lightOn;
    this.player.lockT = 0.35;
    this.sound.playSwitchClick?.();
  }

  private someoneInDoorway(): boolean {
    const B = this.bl();
    const zx = B.outerDoorPos.x - 6;
    const zy = B.outerDoorPos.y + 2;
    // The whole landing in front of the door counts: it never closes on someone about to step through
    const inZone = (x: number, y: number) => dist(x, y, zx, zy) < 16 || (x > 292 && x < 348 && y > 212 && y < 246);
    return inZone(this.player.x, this.player.y) || (this.neighbor.visible && inZone(this.neighbor.x, this.neighbor.y));
  }

  private updateBuilding(dt: number): void {
    const B = this.bl();
    const p = this.player;
    const n = this.neighbor;
    const bd = this.bd;

    if (this.companionMode) {
      // In companion mode, players themselves hold the door for Jacky and say goodbye on the stoop!
      n.visible = false;
      n.state = 'gone';
      bd.doorAngle = this.mpWorld.outerDoorOpen;
      bd.lightOn = this.mpWorld.lightOn;
      bd.lightLevel = clamp(bd.lightLevel + (bd.lightOn ? dt * 2.5 : -dt * 2.5), 0, 1);
      bd.innerDoor = this.mpJacky.stage === 'walk_inner_door' ? clamp(bd.innerDoor + dt * 2.5, 0, 1) : 0;
      this.sound.setDoorOpenness?.(bd.doorAngle);
      if (!this.capture) {
        const nearDoor = this.currentAction?.id === 'outer_door' && !this.localWalker.holdingDoor;
        this.setHint(nearDoor ? (this.doorToggleMode ? 'hintToggleDoor' : 'hintHoldDoor') : null);
      }
      return;
    }

    // Neighbor with shopping bags approaches behind Jacky
    n.t += dt;
    if (n.state === 'offscreen' && (p.x > 150 || this.sceneTime > 4.5)) {
      n.state = 'approach';
      n.visible = true;
      n.x = -18;
      n.y = 330;
      n.path = [
        { x: 120, y: 330 },
        { x: B.stoopStart.x + 14, y: B.stoopStart.y - 6 },
        { x: B.stoopTop.x + 8, y: B.stoopTop.y + 14 },
        { x: B.holdDoorPos.x + 14, y: B.holdDoorPos.y + 4 },
      ];
    }
    const blockByJacky = (nx: number, ny: number) => !p.holdingDoor && dist(nx, ny, p.x, p.y) < 10;
    if (n.state === 'approach') {
      if (this.moveNpc(n, dt, blockByJacky)) {
        n.state = 'atDoor';
        n.t = 0;
      }
    } else if (n.state === 'atDoor') {
      if (bd.doorAngle > 0.7) {
        n.state = 'through';
        if (bd.held) bd.heldForNeighbor = true;
        n.path = [
          { x: B.outerDoorPos.x, y: B.outerDoorPos.y },
          { x: B.vestibuleEntry.x, y: B.pillarWalkY },
          { x: B.vestibuleCenter.x + 10, y: B.vestibuleCenter.y - 4 },
          { x: B.neighborWaitInner.x, y: B.neighborWaitInner.y },
        ];
      } else if (n.t > 1.3) {
        // Opens it themselves — ordinary cooperation, nobody is stuck
        bd.selfOpenT = Math.max(bd.selfOpenT, 1.4);
        if (n.t < 1.35) this.sound.playDoorLatch?.();
      }
    } else if (n.state === 'through') {
      if (!bd.thanked && bd.heldForNeighbor && dist(n.x, n.y, p.x, p.y) < 40 && n.x > B.stoopTop.x) {
        bd.thanked = true;
        this.tensionTarget = Math.min(this.tensionTarget, 0.65);
        n.nodT = 0.8;
        p.nodT = 0.6;
        if (!this.capture) this.showLine('thanks', 2.2);
      }
      if (n.x > B.outerDoorPos.x + 10) bd.neighborThrough = true;
      if (this.moveNpc(n, dt, (nx, ny) => nx > B.vestibuleEntry.x && dist(nx, ny, p.x, p.y) < 10)) {
        n.state = 'holdInner';
        n.dir = 'SW';
      }
    } else if (n.state === 'holdInner') {
      bd.innerDoor = clamp(bd.innerDoor + dt * 2, 0, 1);
      if (!bd.thanked && dist(p.x, p.y, n.x, n.y) < 70) {
        bd.thanked = true;
        this.tensionTarget = Math.min(this.tensionTarget, 0.65);
        n.nodT = 0.8;
        if (!this.capture) this.showLine('thanks', 2.2);
      }
    }
    n.nodT = Math.max(0, n.nodT - dt);

    // Door physics: held / self-opened / safety (never closes through anyone)
    bd.selfOpenT = Math.max(0, bd.selfOpenT - dt);
    const wantOpen = bd.held || bd.selfOpenT > 0 || this.someoneInDoorway();
    if (wantOpen) bd.doorAngle = clamp(bd.doorAngle + dt * 2.6, 0, 1);
    else bd.doorAngle = clamp(bd.doorAngle - dt * 0.9, 0, 1);
    if (!wantOpen && bd.doorAngle > 0 && bd.doorAngle - dt * 0.9 <= 0) this.sound.playDoorLatch?.();

    this.sound.setDoorOpenness?.(bd.doorAngle);

    // Hallway light warms the vestibule
    bd.lightLevel = clamp(bd.lightLevel + (bd.lightOn ? dt * 2.5 : -dt * 2.5), 0, 1);

    // Hints near the outer door (only before the neighbor passes)
    if (!this.capture) {
      const nearDoor = this.currentAction?.id === 'outer_door' && !bd.held && n.state !== 'through' && n.state !== 'holdInner';
      this.setHint(nearDoor ? (this.doorToggleMode ? 'hintToggleDoor' : 'hintHoldDoor') : null);
    }

    if (!this.capture && dist(p.x, p.y, B.innerDoorPos.x, B.innerDoorPos.y) < 9) this.beginTransition('apartment');
  }

  // --- Scene 3: SantaCon block ----------------------------------------------

  private hatlessSanta(): Santa | undefined {
    return this.santas.find((s) => s.n.sprite === 'santaHatless');
  }

  /** Jacky hands the fallen hat back (or its owner scoops it up as Jacky walks past). */
  private returnSantaHat(byJacky: boolean): void {
    const lb = this.lb;
    if (lb.hatReturned || lb.hatFlyT >= 0) return;
    lb.hatFlyT = 0;
    const owner = this.hatlessSanta();
    if (byJacky) {
      const p = this.player;
      p.lockT = 0.45;
      p.dir = owner && owner.n.x < p.x ? 'NW' : 'NE';
      this.path = [];
      this.destination = null;
    }
    if (owner) owner.n.dir = byJacky && owner.n.x > this.player.x ? 'SW' : 'SE';
    this.sound.playSoftPop?.();
  }

  private updateLastBlock(dt: number): void {
    const lb = this.lb;
    const p = this.player;

    // Keep a little fresh snow settling on his coat (carried into the building)
    if (!this.companionMode) p.coatSnow = clamp(p.coatSnow + dt * 0.04, 0, 1);

    // Walking past without stopping: the owner scoops the hat up himself
    const hatAutoX = this.companionMode ? 405 : 344;
    if (!lb.hatReturned && lb.hatFlyT < 0 && p.x > hatAutoX) this.returnSantaHat(false);

    if (lb.hatFlyT >= 0 && !lb.hatReturned) {
      lb.hatFlyT += dt;
      if (lb.hatFlyT >= 0.5) {
        lb.hatReturned = true;
        lb.hatOnHead = true;
        lb.hatFlyT = -1;
        if (!this.capture) this.showLine('thanks', 2.2);
      }
    }

    const pSpeed = p.moving ? 50 * this.walkSpeedScale() * Math.max(0.3, p.speedK) : 0;
    // Sidewalk frame: along the block (SE) and across it toward the building line
    const AX = 0.94;
    const AY = 0.34;
    const NX = LB_TO_BUILDING.x;
    const NY = LB_TO_BUILDING.y;
    let anyNear = false;
    for (const s of this.santas) {
      const n = s.n;
      const ox = n.x;
      const oy = n.y;
      const dJ = dist(p.x, p.y, n.x, n.y);
      if (dJ < 70) anyNear = true;
      const relA = (s.home.x - p.x) * AX + (s.home.y - p.y) * AY; // + ahead of him
      const relN = (s.home.x - p.x) * NX + (s.home.y - p.y) * NY; // + building side of his line
      if (s.walkTo && s.wState === 'home' && relA < 18 && dJ < 60) {
        s.wState = 'walk';
        this.tensionTarget = Math.min(this.tensionTarget, 0.82);
      }
      if (s.wState === 'walk' && s.walkTo) {
        // Going his way: hugging the building-side lane cleanly clear of Jacky and companions
        const goal = s.walkTo;
        let tx = p.x + AX * s.slot.x + NX * 26;
        let ty = p.y + AY * s.slot.x + NY * 26;
        const band = lbBand(tx);
        ty = clamp(ty, band.top - 1, band.top + 8);
        if (tx >= goal.x) {
          tx = goal.x;
          ty = goal.y;
        }
        tx = Math.max(tx, n.x); // only ever onward
        const d = Math.hypot(tx - n.x, ty - n.y);
        const v = Math.min(Math.max(pSpeed + d * 2.2, d > 4 ? 26 : 0), 64) * dt; // catch up, then keep his pace
        const frontHeading = p.moving && (p.dir === 'SE' || p.dir === 'SW');
        const cvS = frontHeading ? coneVector(tx - n.x, ty - n.y, p.dir, 0.4) : null;
        if (!cvS && frontHeading && tx >= goal.x) {
          s.wState = 'stopped';
        } else if (cvS && v > 0 && cvS.y >= -0.2 * Math.abs(cvS.x)) {
          const ml = Math.hypot(cvS.x, cvS.y);
          const st = Math.min(v, ml);
          n.x += (cvS.x / ml) * st;
          n.y += (cvS.y / ml) * st;
        }
        if (tx === goal.x && dist(n.x, n.y, goal.x, goal.y) < 1.2) {
          n.x = goal.x;
          n.y = goal.y;
          s.wState = 'stopped';
        }
      } else if (s.wState === 'home') {
        // Already framed cleanly near the brownstone fence; a subtle step aside keeps the lane wide open
        if (relA > -16 && relA < 64 && dJ < 72) {
          const need = clamp(24 - relN, 0, 8);
          s.yieldK = Math.max(s.yieldK, need);
        }
        // Stay put (front-facing sprites cannot step up-right without moonwalking)
        n.x = s.home.x;
        n.y = s.home.y;
      }
      const moved = dist(ox, oy, n.x, n.y);
      n.moving = moved > 0.12 * dt * 60;
      if (moved > 0.01) {
        n.anim += moved;
        n.dir = s.wState === 'walk' && p.moving ? p.dir : dirFromDelta(n.x - ox, n.y - oy, n.dir);
      }
      if (s.wState === 'stopped') {
        n.dir = 'SE'; // front-facing sprite: settle facing the street
      } else if (!n.moving && s.wState === 'home' && dJ < 80) {
        n.dir = p.x >= n.x ? 'SE' : 'SW'; // a glance at the passer-by
      }
    }
    // Past the Santa crowd and its music, on the quiet snowy stretch toward home, his shoulders
    // drop and he hums a few soft notes to himself (once; capture stays silent)
    if (!lb.quietHumPlayed && !anyNear && p.x > 340) {
      lb.quietHumPlayed = true;
      this.tensionTarget = Math.min(this.tensionTarget, 0.8);
      if (!this.capture) this.sound.playQuietHum?.();
    }
    this.sound.setLastBlockMix?.(anyNear ? 0.65 : 0.45);

    if (!this.capture) this.setHint(null);
    if (!this.capture && !this.companionMode && p.x > 486 && p.y > 296) this.beginTransition('building');
  }

  // --- Scene 5: apartment doorway greeting (iso_apartment.png) --------------

  /** Where the family stands to greet him just inside the wooden front door. */
  private greetSpot(who: 'partner' | 'child'): Vec2 {
    const L = this.assets.apartmentLayout;
    return who === 'partner' ? { x: L.door.x + 31, y: L.door.y + 1 } : { x: L.door.x + 43, y: L.door.y + 15 };
  }

  /** Where the child nudges his slippers on the entry mat. */
  private slipperSpot(): Vec2 {
    const L = this.assets.apartmentLayout;
    return { x: L.door.x + 19, y: L.door.y + 12 };
  }

  private updateDoorGreeting(dt: number): void {
    const ap = this.ap;
    const p = this.player;
    const L = this.assets.apartmentLayout;
    const par = this.partner;
    const ch = this.child;
    ap.greetT += dt;
    const t = ap.greetT;
    // Input waits while the family greets him in the doorway
    p.lockT = Math.max(p.lockT, 0.05);
    this.sound.setDoorOpenness?.(ap.insideDoor);

    // He reaches for his keys, but the door opens from inside before he finds them
    if (t < 0.02 && p.reachT < 0) {
      p.reachT = 0;
      this.sound.playKeysReach?.();
    }
    if (t >= G_DOOR && ap.insideDoor < 1) {
      if (ap.insideDoor <= 0) {
        this.sound.playDoorLatch?.();
        this.sound.playDoorSwing?.();
      }
      ap.insideDoor = clamp((t - G_DOOR) / 0.55, 0.001, 1);
    }
    // He steps gently over the threshold into the warm light
    if (t >= G_STEP && t < G_STEP + 0.8) {
      const q = easeInOut((t - G_STEP) / 0.8);
      const ox = p.x;
      const oy = p.y;
      p.x = lerp(L.door.x - 5, L.door.x + 8, q);
      p.y = lerp(L.door.y - 3, L.door.y + 9, q);
      const moved = dist(ox, oy, p.x, p.y);
      p.moving = true;
      p.dir = 'SE';
      this.advanceWalk(moved * 2.2, p);
    } else {
      p.moving = false;
      this.settleWalk(dt, p);
    }
    // A warm held beat in the doorway, then 回来啦。
    if (t >= G_GREET && !ap.greetSounded) {
      ap.greetSounded = true;
      par.nodT = 0.7;
      this.sound.playDoorGreeting?.();
      this.tensionTarget = Math.min(this.tensionTarget, 0.55);
      if (!this.capture) this.showLine('greet', 2.4);
    }
    if (t >= G_SLIPPERS) {
      if (ap.slippersOut <= 0) this.sound.playSoftPop?.();
      ap.slippersOut = clamp((t - G_SLIPPERS) / 0.65, 0.001, 1);
    }
    // Jacky nods softly (嗯。) as he hands over the paper bag of mandarins
    if (t >= G_ACK && !ap.ackDone) {
      ap.ackDone = true;
      p.nodT = 0.9;
      this.tensionTarget = Math.min(this.tensionTarget, 0.45);
      if (!this.capture) this.showLine('ack', 1.7);
    }
    if (t >= G_BAG && !ap.bagGiven) {
      ap.bagGiven = true;
      p.hasBag = false;
      par.carry = 'bag';
      this.sound.playPaperRustle?.();
    }
    if (t >= G_BRUSH && p.coatSnow > 0 && !ap.brushed) {
      if (p.brushT < 0) {
        p.brushT = 0;
        this.sound.playSnowBrush?.();
      }
      const shed = Math.min(p.coatSnow, dt * 1.15);
      p.coatSnow -= shed;
      ap.snowOnMat = clamp(ap.snowOnMat + shed, 0, 1);
      if (p.coatSnow <= 0.001) {
        p.coatSnow = 0;
        ap.brushed = true;
      }
    }
    if (p.brushT > 0.9) p.brushT = -1;
    par.nodT = Math.max(0, par.nodT - dt);
    par.dir = 'SW';
    ch.dir = 'SW';
    if (t >= G_DONE && !ap.greeted) {
      ap.greeted = true;
      p.lockT = 0;
      p.reachT = -1;
      this.sendFamilyToTable();
    }
  }

  // --- Scene 4b: apartment interior dinner ----------------------------------

  private chairPos(): Vec2 {
    const L = this.assets.apartmentLayout;
    const seatedAt = { x: L.cookSeated.x + 5, y: L.cookSeated.y - 19 };
    if (this.ap.seated) return seatedAt;
    const t = easeOutCubic(this.ap.chairPull);
    const pulled = { x: lerp(L.chairTucked.x, L.chairPulled.x, t), y: lerp(L.chairTucked.y, L.chairPulled.y, t) };
    if (this.ap.sitT >= 0) {
      const q = easeInOut(this.ap.sitT / SIT_S);
      return { x: lerp(pulled.x, seatedAt.x, q), y: lerp(pulled.y, seatedAt.y, q) };
    }
    return pulled;
  }

  private hangCoat(): void {
    const p = this.player;
    p.lockT = 0.9;
    p.dir = 'NE';
    this.ap.coatHung = true;
    p.outfit = 'indoor';
    p.coatSnow = 0;
    this.sound.playPaperRustle?.();
  }

  private changeSlippers(): void {
    const p = this.player;
    p.lockT = 0.8;
    p.dir = 'SW';
    this.ap.slippersOn = true;
    this.sound.playSoftPop?.();
  }

  /** Where Jacky stands beside the pulled-out chair (clear of it, on the floor). */
  private sitStandSpot(): Vec2 {
    const L = this.assets.apartmentLayout;
    return { x: L.chairPulled.x + 12, y: L.chairPulled.y - 2 };
  }

  private pullChair(): void {
    const p = this.player;
    this.ap.chairPulled = true;
    p.lockT = 0.7;
    p.dir = 'NW';
    // He eases back half a step as the chair comes out toward him (never inside it)
    this.ap.sideFrom = { x: p.x, y: p.y };
    this.path = [];
    this.destination = null;
    this.sound.playChairMove?.();
  }

  private sitDown(): void {
    const p = this.player;
    if (this.ap.sitT >= 0) return;
    // He eases down onto the chair over a beat; the chair comes in with him
    this.ap.sitT = 0;
    this.ap.sitFrom = { x: p.x, y: p.y };
    p.lockT = 0.5;
    p.dir = 'SW';
    this.path = [];
    this.destination = null;
    this.sound.playChairMove?.();
  }

  private finishSit(): void {
    const L = this.assets.apartmentLayout;
    const p = this.player;
    p.seated = true;
    p.moving = false;
    p.x = L.cookSeated.x;
    p.y = L.cookSeated.y;
    p.dir = 'SW';
    this.ap.seated = true;
    this.ap.sitT = -1;
    this.ap.dinnerT = 0;
  }

  private bowlSlideT(): number {
    return this.ap.dinnerT < 0 ? 0 : easeOutCubic(this.ap.dinnerT / 0.85);
  }

  private dinnerStage(): number {
    const t = this.ap.dinnerT;
    if (t < 0) return 0;
    if (t < 0.9) return 1; // steaming bowl slides gently closer
    if (t < 1.35) return 2; // chopsticks arrive
    if (t < 2.25) return 3; // blows softly on the steam
    if (t < 3.4) return 4; // first warm mouthful, warm exhale, shoulders drop to rest
    return 5; // open-ended living dinner
  }

  private updateInterior(dt: number): void {
    const ap = this.ap;
    const p = this.player;
    const L = this.assets.apartmentLayout;
    const par = this.partner;
    const ch = this.child;
    if (!ap.greeted && ap.greetT >= 0) this.updateDoorGreeting(dt);

    // Family moves naturally around the tight table, then sits
    if (par.state === 'toTable') {
      if (this.moveNpc(par, dt)) {
        par.state = 'seated';
        par.seated = true;
        par.x = L.seatPartner.x;
        par.y = L.seatPartner.y;
        if (par.carry === 'bag') {
          par.carry = null;
          ap.bagOnTable = true;
          this.sound.playPaperRustle?.();
        }
      }
    }
    if (ch.state === 'toTable') {
      if (this.moveNpc(ch, dt)) {
        ch.state = 'seated';
        ch.seated = true;
        ch.x = L.seatChild.x;
        ch.y = L.seatChild.y;
      }
    }
    if (ch.seated) ap.peeled = clamp(ap.peeled + dt * 0.5, 0, 1);

    // Door closes once he has changed into slippers -> street sounds fall away
    if (ap.slippersOn && ap.insideDoor > 0) {
      ap.insideDoor = clamp(ap.insideDoor - dt * 1.3, 0, 1);
      if (ap.insideDoor <= 0 && !ap.muffled) {
        ap.muffled = true;
        this.sound.setIndoorMuffled?.(true);
      }
    }

    if (ap.chairPulled) ap.chairPull = clamp(ap.chairPull + dt * 1.8, 0, 1);
    if (ap.sitT >= 0 && ap.sitFrom) {
      ap.sitT += dt;
      const q = easeInOut(ap.sitT / SIT_S);
      p.x = lerp(ap.sitFrom.x, L.cookSeated.x, q);
      p.y = lerp(ap.sitFrom.y, L.cookSeated.y, q);
      p.lockT = Math.max(p.lockT, 0.05);
      if (ap.sitT >= SIT_S) this.finishSit();
    }
    if (ap.sideFrom && !ap.seated) {
      const to = this.sitStandSpot();
      const q = easeInOut(ap.chairPull);
      const nx = lerp(ap.sideFrom.x, to.x, q);
      const ny = lerp(ap.sideFrom.y, to.y, q);
      this.advanceWalk(dist(p.x, p.y, nx, ny), p);
      p.x = nx;
      p.y = ny;
      p.moving = ap.chairPull < 1;
      if (ap.chairPull >= 1) ap.sideFrom = null;
    }

    // Partner shifts slightly to make room when Jacky comes to the table
    const nearTable = dist(p.x, p.y, L.chairPulled.x, L.chairPulled.y) < 56 || ap.seated;
    ap.partnerShift = clamp(ap.partnerShift + (nearTable ? dt * 2 : -dt * 2), 0, 1);

    if (ap.dinnerT >= 0) {
      ap.dinnerT += dt;
      const t = ap.dinnerT;
      const f = ap.dinnerFlags;
      if (!f.bowl && t >= 0.05) {
        f.bowl = true;
        const bowlFn = (this.sound as { playBowlPlace?: () => void }).playBowlPlace;
        if (typeof bowlFn === 'function') bowlFn.call(this.sound);
        else this.sound.playCeramicBowl?.();
      }
      if (!f.chop && t >= 0.95) {
        f.chop = true;
        this.sound.playChopsticks?.();
      }
      if (!f.line && t >= 1.15) {
        f.line = true;
        if (!this.capture) this.showLine('dinner', 3.6);
      }
      if (!f.blow && t >= 1.45) {
        f.blow = true;
        this.sound.playSoftBlow?.();
      }
      if (!f.bite && t >= 2.3) {
        f.bite = true;
      }
      // Tension holds gently until his first warm bite, then melts smoothly all the way to 0
      p.tension = t < 2.25 ? Math.max(0.86, Math.min(1, p.tension)) : 0.86 * (1 - easeInOut((t - 2.25) / 1.1));
      this.tensionTarget = p.tension;
      this.sound.setDinnerWarmth?.(clamp((t - 0.25) / 3.0, 0, 1) * 0.95);
      if (t >= 3.2 && !this.dinnerReached) this.dinnerReached = true;
      if (!this.capture && t >= 6.5 && !this.dedicationShown) {
        this.dedicationShown = true;
        this.cb.onDedicationChange(true, true);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Text callbacks (subtitles, hints, discoveries)
  // -------------------------------------------------------------------------

  private showLine(id: 'greet' | 'ack' | 'dinner' | 'thanks', seconds: number, silent = false): void {
    const line = dialogLine(id, this.lang);
    this.subtitle = { speaker: line.speaker, text: line.text, translation: line.translation, until: this.time + Math.max(0.2, seconds) };
    this.subtitleKey = id;
    void silent;
    this.cb.onSubtitleChange(this.subtitle);
  }

  private showDiscovery(key: 'catDiscovery' | 'neighborNod', seconds: number, silent = false): void {
    const s = STRINGS[this.lang];
    this.discovery = { text: s[key], until: this.time + Math.max(0.2, seconds) };
    this.discoveryKey = key;
    void silent;
    this.cb.onDiscoveryChange(this.discovery);
  }

  private setHint(key: string | null): void {
    // Companion mode is visual-first: rely on in-world focus outlines & action pills, no text hint banners!
    const k = this.companionMode ? '' : (key ?? '');
    if (k === this.hintKey) return;
    this.hintKey = k;
    if (!k || this.capture) {
      this.cb.onHintChange(null);
      return;
    }
    const s = STRINGS[this.lang] as unknown as Record<string, unknown>;
    const text = s[k];
    this.cb.onHintChange(typeof text === 'string' ? text : null);
  }

  private updateTexts(): void {
    if (this.subtitle && this.time >= this.subtitle.until) {
      this.subtitle = null;
      this.subtitleKey = '';
      this.cb.onSubtitleChange(null);
    }
    if (this.discovery && this.time >= this.discovery.until) {
      this.discovery = null;
      this.discoveryKey = '';
      this.cb.onDiscoveryChange(null);
    }
    if (this.capture) return;
    // Gentle opening move hint until Jacky first moves
    if (this.scene === 'subway_platform' && !this.hasMoved && this.familyMessageUntil === 0 && this.sceneTime > 3.8) {
      this.setHint('hintMove');
    } else if (this.hintKey === 'hintMove' && this.hasMoved) {
      this.setHint(null);
    }
  }

  // -------------------------------------------------------------------------
  // Camera (portrait follows Jacky + active object; crisp integer scaling)
  // -------------------------------------------------------------------------

  private cameraFocus(): Vec2 {
    const p = this.player;
    let fx = p.x;
    let fy = p.y - 26;
    if (this.companionMode && this.scene !== 'apartment') {
      fx = lerp(this.localWalker.x, p.x, 0.45);
      fy = lerp(this.localWalker.y - 26, p.y - 26, 0.45);
    }
    const a = this.currentAction;
    if (a) {
      fx = lerp(fx, a.pos.x, 0.35);
      fy = lerp(fy, (a.pos.y + a.outline.top) / 2, 0.3);
    }
    if (this.scene === 'building' && this.neighbor.visible && (this.neighbor.state === 'atDoor' || this.player.holdingDoor)) {
      fx = lerp(fx, this.neighbor.x, 0.3);
    }
    if (this.scene === 'apartment' && this.apartmentPhase === 'door') {
      const L = this.assets.apartmentLayout;
      fx = lerp(fx, L.door.x + 24, 0.4);
      fy = lerp(fy, L.door.y - 34, 0.5);
    }
    if (this.scene === 'apartment' && this.apartmentPhase === 'inside' && this.ap.seated) {
      const L = this.assets.apartmentLayout;
      fx = L.tableCenter.x + 6;
      fy = L.tableCenter.y - 8;
    }
    // Landscape: the whole room is in frame, so hold the camera still on it (no drift)
    if (this.scene === 'apartment' && this.vp.viewW >= 300) {
      fx = 318;
      fy = 186;
    }
    if (this.capture) {
      const o = this.captureFocusOverride();
      if (o) return o;
    }
    return { x: fx, y: fy };
  }

  /** Whole-number device scales only (crisp, even pixels): crop slightly, else floor and letterbox. */
  private crispScale(fit: number, noCrop = false): number {
    const up = Math.ceil(fit - 1e-6);
    if (!noCrop && up / fit <= 1.15) return Math.max(1, up);
    return Math.max(1, Math.floor(fit + 1e-6));
  }

  /** World rows the camera may show: the small apartment room should fill the frame. */
  private maxViewH(): number {
    return this.scene === 'apartment' ? 240 : WORLD_H;
  }

  private updateCamera(dt: number): void {
    const v = this.vp;
    const dW = v.cssW * v.dpr;
    const dH = v.cssH * v.dpr;
    let s: number;
    if (this.capture) {
      s = Math.max(1, Math.round(dH / this.captureViewH));
    } else {
      const fit =
        dW / dH >= 1.2
          ? Math.max(Math.min(dW / WORLD_W, dH / WORLD_H), dH / this.maxViewH())
          : dH / Math.min(WORLD_H, this.maxViewH());
      s = this.crispScale(fit);
      // Keep at least ~150 world px of width visible on narrow phones
      if (dW / s < 150) s = this.crispScale(dW / 150, true);
    }
    const viewW = dW / s;
    const viewH = dH / s;
    const f = this.scene === 'title' ? { x: WORLD_W / 2, y: WORLD_H / 2 } : this.cameraFocus();
    const tx = viewW >= WORLD_W ? (WORLD_W - viewW) / 2 : clamp(f.x - viewW / 2, 0, WORLD_W - viewW);
    const ty = viewH >= WORLD_H ? (WORLD_H - viewH) / 2 : clamp(f.y - viewH * 0.48, 0, WORLD_H - viewH);
    if (this.camSnap || this.reducedMotion && !this.capture) {
      this.camX = tx;
      this.camY = ty;
      this.camSnap = false;
    } else {
      const k = 1 - Math.exp(-dt * 4.2);
      this.camX += (tx - this.camX) * k;
      this.camY += (ty - this.camY) * k;
    }
    // Snap camera to whole device pixels for perfectly crisp nearest-neighbour blits
    const camX = Math.round(this.camX * s) / s;
    const camY = Math.round(this.camY * s) / s;
    this.vp = {
      scale: s / v.dpr,
      deviceScale: s,
      camX,
      camY,
      viewW,
      viewH,
      cssW: v.cssW,
      cssH: v.cssH,
      dpr: v.dpr,
    };
  }

  // -------------------------------------------------------------------------
  // Capture mode: genuine scripted input through the same simulation
  // -------------------------------------------------------------------------

  private setupCaptureShot(shot: CaptureShot): void {
    const p = this.player;
    const pre = (frames: number, script?: (i: number) => void) => {
      for (let i = 0; i < frames; i++) {
        script?.(i);
        this.update(CAPTURE_DT);
      }
    };
    switch (shot) {
      case 1: {
        // Subway platform: mid-stride NE along the tiles with the mandarin bag as the train departs
        this.enterScene('subway_platform');
        p.x = 162;
        p.y = 298;
        p.dir = 'NE';
        this.sub.trainSoundPlayed = true;
        this.sound.playTrainDepart?.(); // the montage soundtrack records setup-time calls
        this.sub.travelerNoticed = false;
        this.sub.trainT = 1.5;
        pre(22, (i) => {
          if (i >= 8) this.setMoveInput(0.89, -0.45);
        });
        break;
      }
      case 2: {
        // Snowy curb lane: footprints, coat snow, cab stopped behind the crosswalk
        this.enterScene('street');
        p.x = 16;
        p.y = 166;
        p.dir = 'SE';
        p.coatSnow = 0.5;
        this.st.phase = 'walk';
        this.st.cycleT = 0;
        this.st.cars = [
          { kind: 'taxi', s: CAR_STOP_S, speed: 0, braked: true },
          { kind: 'car', s: CAR_STOP_S - 104, speed: 0, braked: true },
        ];
        pre(72, () => this.setMoveInput(0.92, 0.42));
        break;
      }
      case 3: {
        // SantaCon block: neighbors by the string-light stoop make room; two fall in beside him
        this.enterScene('last_block');
        p.coatSnow = 0.78;
        p.x = 150;
        p.y = 201;
        p.dir = 'SE';
        p.tension = 0.85;
        const lb = this.lb;
        lb.hatReturned = true;
        lb.hatOnHead = true;
        pre(14, () => this.setMoveInput(0.92, 0.39));
        break;
      }
      case 4: {
        // Building entrance: holding the outer glass door for the grocery-bag neighbor
        this.enterScene('building');
        const B = this.bl();
        p.coatSnow = 0.85;
        p.x = B.holdDoorPos.x - 14;
        p.y = B.holdDoorPos.y + 12;
        this.bd.lightOn = true;
        this.bd.lightLevel = 1;
        this.neighbor.state = 'approach';
        this.neighbor.visible = true;
        this.neighbor.x = B.stoopTop.x + 8;
        this.neighbor.y = B.stoopTop.y + 14;
        this.neighbor.path = [{ x: B.holdDoorPos.x + 14, y: B.holdDoorPos.y + 4 }];
        this.neighbor.speed = 34;
        this.refreshActions();
        this.setActionHeld(true);
        pre(10);
        break;
      }
      case 5: {
        // Family greeting right at the wooden front door of the walk-up cutaway
        p.coatSnow = 0.9;
        p.hasBag = true;
        this.enterScene('apartment');
        // Start just before the held beat ends: 回来啦。, the slippers, the hand for the bag
        pre(Math.round((G_GREET - 0.2) / CAPTURE_DT));
        break;
      }
      case 6: {
        // Family dinner: seated, the bowl slides closer, blow, first warm bite
        this.enterScene('apartment');
        const L = this.assets.apartmentLayout;
        p.outfit = 'indoor';
        p.hasBag = false;
        p.coatSnow = 0;
        this.ap.greetT = 3;
        this.ap.greeted = true;
        this.ap.ackDone = true;
        this.ap.greetSounded = true;
        this.ap.bagGiven = true;
        this.ap.brushed = true;
        this.ap.slippersOut = 1;
        this.ap.coatHung = true;
        this.ap.slippersOn = true;
        this.ap.insideDoor = 0;
        this.ap.muffled = true;
        this.ap.chairPulled = true;
        this.ap.chairPull = 1;
        this.ap.bagOnTable = true;
        this.ap.peeled = 1;
        this.ap.partnerShift = 1;
        this.apartmentPhase = 'inside';
        for (const [n, seat] of [
          [this.partner, L.seatPartner],
          [this.child, L.seatChild],
        ] as Array<[Npc, Vec2]>) {
          n.visible = true;
          n.alpha = 1;
          n.seated = true;
          n.state = 'seated';
          n.path = [];
          n.carry = null;
          n.x = seat.x;
          n.y = seat.y;
        }
        p.lockT = 0;
        p.x = L.chairPulled.x + 14;
        p.y = L.chairPulled.y + 12;
        this.refreshActions();
        this.triggerContextAction(); // Sit
        // He eases down onto the chair before the shot starts; the bowl beat opens shot 6
        pre(Math.ceil(SIT_S / CAPTURE_DT - 1e-6));
        if (!this.ap.seated) this.finishSit();
        this.ap.dinnerT = 0;
        this.ap.dinnerFlags = { bowl: false, chop: false, line: false, blow: false, bite: false };
        break;
      }
    }
    this.tapRing = null;
    this.captureFrame = 0;
  }

  private applyCaptureScript(_f: number): void {
    switch (this.captureShot) {
      case 1:
        this.setMoveInput(0.89, -0.45);
        break;
      case 2:
        this.setMoveInput(0.92, 0.42);
        break;
      case 3:
        this.setMoveInput(0.92, 0.39);
        break;
      default:
        break;
    }
  }

  private captureFocusOverride(): Vec2 | null {
    const p = this.player;
    switch (this.captureShot) {
      case 1:
        return { x: p.x + 10, y: p.y - 40 };
      case 2:
        return { x: p.x - 16, y: p.y - 30 };
      case 3:
        return { x: p.x, y: p.y - 30 };
      case 4: {
        const B = this.bl();
        return { x: B.outerDoorPos.x - 6, y: B.outerDoorPos.y - 26 };
      }
      case 5: {
        const L = this.assets.apartmentLayout;
        return { x: L.door.x + 22, y: L.door.y - 28 };
      }
      case 6: {
        const L = this.assets.apartmentLayout;
        return { x: L.tableCenter.x - 14, y: L.tableCenter.y - 6 };
      }
      default:
        return null;
    }
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  private streetStatic: HTMLCanvasElement | null = null;
  private debugGeom = typeof location !== 'undefined' && /[?&]debug=geom/.test(location.search);

  private renderDebugGeom(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (let y = 0; y < WORLD_H; y += 3) {
      for (let x = 0; x < WORLD_W; x += 3) {
        if (this.canStand(x, y)) {
          ctx.fillStyle = 'rgba(0, 255, 120, 0.35)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    ctx.fillStyle = '#ff00ff';
    for (const n of this.geom.nav) ctx.fillRect(Math.round(n.x) - 1, Math.round(n.y) - 1, 3, 3);
    for (const a of this.actionDefs) {
      ctx.fillStyle = '#00e0ff';
      ctx.fillRect(Math.round(a.stand.x) - 1, Math.round(a.stand.y) - 1, 3, 3);
    }
    ctx.restore();
  }

  private render(): void {
    const b = this.bctx;
    b.imageSmoothingEnabled = false;
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.globalAlpha = 1;
    b.globalCompositeOperation = 'source-over';
    b.fillStyle = '#0f1420';
    b.fillRect(0, 0, WORLD_W, WORLD_H);

    switch (this.scene) {
      case 'title':
        this.renderTitle(b);
        break;
      case 'subway_platform':
        this.renderSubway(b);
        break;
      case 'street':
        this.renderStreet(b);
        break;
      case 'last_block':
        this.renderLastBlock(b);
        break;
      case 'building':
        this.renderBuilding(b);
        break;
      case 'apartment':
        this.renderInterior(b);
        break;
    }

    // Interaction cues are UI: never drawn in pure-gameplay capture mode
    if (this.scene !== 'title' && !this.capture) this.renderCues(b);
    if (this.debugGeom) this.renderDebugGeom(b);

    if (this.fade > 0.003) {
      drawTransition(b, this.transition?.kind ?? 'dither', this.fade, { scene: this.gradeId() });
    }

    // Blit the crisp 640x360 buffer with nearest-neighbour scaling (never smoothed)
    const ctx = this.ctx;
    const v = this.vp;
    const s = v.deviceScale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0b0f19';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const ox = Math.round(-v.camX * s);
    const oy = Math.round(-v.camY * s);
    ctx.drawImage(this.buffer, 0, 0, WORLD_W, WORLD_H, ox, oy, Math.round(WORLD_W * s), Math.round(WORLD_H * s));

    this.renderDeviceOverlay(ctx, ox, oy, s);
  }

  private companionOverlays: Array<{
    x: number;
    y: number;
    name?: string;
    isSelf?: boolean;
    isGhost?: boolean;
  }> = [];

  /** Crisp device-resolution text overlays (never in capture mode). */
  private renderDeviceOverlay(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): void {
    if (this.capture || this.fade > 0.5) return;

    if (this.scene === 'street') {
      const walk = this.signalState() === 'walk';
      const str = STRINGS[this.lang];
      const label = walk ? str.walkSignalGo : str.walkSignalWait;
      const sx = ox + (476 + 5) * s;
      const sy = oy + (247 - 3) * s;
      const fs = Math.max(10, Math.round(4.2 * s));
      ctx.save();
      ctx.font = `700 ${fs}px "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const w = ctx.measureText(label).width + fs * 0.6;
      ctx.fillStyle = 'rgba(8, 10, 14, 0.82)';
      ctx.fillRect(Math.round(sx - w / 2), Math.round(sy - fs * 1.15), Math.round(w), Math.round(fs * 1.2));
      ctx.fillStyle = walk ? '#f4f6f8' : '#ffb067';
      ctx.fillText(label, Math.round(sx), Math.round(sy));
      ctx.restore();
    }

    if (this.companionMode && this.scene !== 'title' && this.scene !== 'apartment' && this.companionOverlays.length > 0) {
      ctx.save();
      const dpr = this.vp.dpr || 1;
      const nameFs = Math.max(10.5, Math.round(11 * dpr));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Light vertical de-collision so nearby live players' name pills never overlap.
      const placed: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
      for (const item of this.companionOverlays) {
        if (!item.name) continue;
        const sx = Math.round(ox + item.x * s);
        const sy = Math.round(oy + item.y * s);
        ctx.font = `600 ${nameFs}px system-ui, -apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif`;
        const tw = Math.ceil(ctx.measureText(item.name).width);
        const pw = tw + Math.round(10 * dpr);
        const ph = Math.round(17 * dpr);
        const px = Math.round(sx - pw / 2);
        let py = Math.round(sy + 4 * s);
        for (let tries = 0; tries < 4; tries++) {
          const hit = placed.find((b) => px < b.x1 + 3 && px + pw > b.x0 - 3 && py < b.y1 + 2 && py + ph > b.y0 - 2);
          if (!hit) break;
          py = hit.y1 + Math.round(3 * dpr);
        }
        placed.push({ x0: px, x1: px + pw, y0: py, y1: py + ph });
        ctx.fillStyle = item.isSelf
          ? 'rgba(15, 20, 32, 0.86)'
          : item.isGhost
            ? 'rgba(14, 19, 31, 0.58)'
            : 'rgba(14, 19, 31, 0.74)';
        ctx.fillRect(px, py, pw, ph);
        ctx.strokeStyle = item.isSelf
          ? 'rgba(243, 189, 105, 0.72)'
          : 'rgba(244, 235, 216, 0.24)';
        ctx.lineWidth = Math.max(1, Math.round(dpr));
        ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
        ctx.fillStyle = item.isSelf ? '#fae5b8' : 'rgba(244, 235, 216, 0.9)';
        ctx.fillText(item.name, sx, py + ph / 2 + 0.5);
      }
      ctx.restore();
    }
  }

  /**
   * Render a crisp, watermark-free 1920x1080 (3x nearest-neighbor) shareable
   * postcard PNG of the current scene — zero HUD controls, action pills, focus
   * rings, room codes, or overlapping nameplates.
   */
  public renderPostcardCanvas(dedicationAlpha = 1, opts: { jackyTag?: number } = {}): HTMLCanvasElement {
    const scale = 3;
    const out = document.createElement('canvas');
    out.width = WORLD_W * scale;
    out.height = WORLD_H * scale;
    const octx = out.getContext('2d');
    if (!octx) return out;
    octx.imageSmoothingEnabled = false;

    const snap = document.createElement('canvas');
    snap.width = WORLD_W;
    snap.height = WORLD_H;
    const sctx = snap.getContext('2d');
    if (sctx) {
      sctx.imageSmoothingEnabled = false;
      sctx.fillStyle = '#0f1420';
      sctx.fillRect(0, 0, WORLD_W, WORLD_H);
      const prevCapture = this.capture;
      this.capture = true;
      try {
        switch (this.scene) {
          case 'title':
            this.renderTitle(sctx);
            break;
          case 'subway_platform':
            this.renderSubway(sctx);
            break;
          case 'street':
            this.renderStreet(sctx);
            break;
          case 'last_block':
            this.renderLastBlock(sctx);
            break;
          case 'building':
            this.renderBuilding(sctx);
            break;
          case 'apartment':
            this.renderInterior(sctx);
            break;
        }
      } finally {
        this.capture = prevCapture;
      }
      octx.drawImage(snap, 0, 0, WORLD_W, WORLD_H, 0, 0, out.width, out.height);
    }

    // Jacky's name, set on a small ink-lacquer plaque above his head (video: opening beat only).
    const tagA = clamp(opts.jackyTag ?? 0, 0, 1);
    if (tagA > 0.01 && this.scene !== 'apartment' && this.scene !== 'title') {
      const S = out.width / WORLD_W;
      const cx = Math.round(this.player.x * S);
      const bottom = Math.round((this.player.y - 62) * S) - 6;
      drawInkPlaque(octx, cx, bottom, tagA, [
        { text: '梁杰财', font: '600 34px "TWH Serif", "Noto Serif SC", "Songti SC", serif', color: '#fbf1dc', tracking: 6 },
        { text: 'JACKY', font: '600 17px "TWH Serif", Georgia, serif', color: '#e8c27a', tracking: 5 },
      ], { pointer: true, padX: 26, padY: 14, gap: 6 });
    }

    // At the family dinner ending: one quiet line on an ink-lacquer plaque with a vermilion seal.
    const dedA = clamp(dedicationAlpha, 0, 1);
    if (this.scene === 'apartment' && this.ap.seated && dedA > 0.01) {
      drawInkPlaque(octx, out.width / 2, out.height - 40, dedA, [
        { text: '面煮好了，平安回家', font: '400 27px "TWH Serif", "Noto Serif SC", "Songti SC", serif', color: 'rgba(250, 241, 222, 0.94)', tracking: 7 },
        { text: 'noodles ready, come home safe', font: '400 16px "TWH Serif", Georgia, serif', color: 'rgba(232, 194, 122, 0.9)', tracking: 2.2 },
      ], { seal: '平安', padX: 40, padY: 14, gap: 7, subtle: true });
    }

    return out;
  }

  public getCurrentScene(): SceneId {
    return this.scene;
  }

  private renderCues(ctx: CanvasRenderingContext2D): void {
    const a = this.currentAction;
    if (a && !this.transition && !this.capture) {
      const active = a.isActive ? a.isActive() : false;
      drawPixelFocusOutline(ctx, a.pos.x, a.pos.y, a.outline.rx, a.outline.ry, a.outline.top, this.time, this.reducedMotion, active);
    }
    if (this.tapRing && !this.capture) drawPixelInputRing(ctx, this.tapRing.x, this.tapRing.y, this.tapRing.t);
    if (!this.capture && this.visualPops.length > 0) {
      for (const pop of this.visualPops) {
        const q = clamp(pop.t, 0, 1);
        const alpha = Math.sin(q * Math.PI);
        const px = Math.round(pop.x);
        const py = Math.round(pop.y - q * 16);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (pop.kind === 'heart') {
          ctx.fillStyle = '#ee6d66';
          ctx.fillRect(px - 3, py - 3, 2, 2);
          ctx.fillRect(px + 1, py - 3, 2, 2);
          ctx.fillRect(px - 2, py - 2, 4, 2);
          ctx.fillRect(px - 1, py, 2, 1);
          ctx.fillStyle = '#ffc4b8';
          ctx.fillRect(px - 2, py - 3, 1, 1);
        } else if (pop.kind === 'star') {
          ctx.fillStyle = '#f8d278';
          ctx.fillRect(px, py - 3, 1, 7);
          ctx.fillRect(px - 3, py, 7, 1);
          ctx.fillStyle = '#fff8dc';
          ctx.fillRect(px - 1, py - 1, 3, 3);
        } else if (pop.kind === 'ring') {
          ctx.strokeStyle = 'rgba(248, 210, 120, 0.85)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(px, Math.round(pop.y), 6 + q * 16, 2.5 + q * 6, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  private renderTitle(ctx: CanvasRenderingContext2D): void {
    if (this.assets.isoStreet) ctx.drawImage(this.assets.isoStreet, 0, 0);
    drawStreetFloorLights(ctx, [], { intensity: 0.9 });
    this.snowLayer(ctx, 'back', 'title');
    applySceneGrade(ctx, 'title');
    this.snowLayer(ctx, 'front', 'title');
    drawStreetTopLights(ctx, [], { intensity: 0.9 });
  }

  // --- Atmospheric & lighting look layer --------------------------------------

  private snowField: SnowField = createSnowField(7919);
  private windowSnow: SnowField = createSnowField(31, { density: 0.35, wind: -4 });

  private prewarmGrade(scene: SceneId): void {
    try {
      const c = document.createElement('canvas');
      c.width = WORLD_W;
      c.height = WORLD_H;
      const g = c.getContext('2d');
      if (g) applySceneGrade(g, this.gradeId(scene));
    } catch {
      // Prewarming is an optimisation only
    }
  }

  private gradeId(scene: SceneId = this.scene): SceneGradeId {
    return scene === 'subway_platform' ? 'subway' : scene;
  }

  private sceneLights(): SnowLight[] {
    switch (this.scene) {
      case 'street':
      case 'title':
        return [
          { x: STREET_CORNER_LAMP_GLOBE.x, y: STREET_CORNER_LAMP_GLOBE.y + 28, r: 44 },
          ...STREET_LAMPS.map((L) => ({ x: L.x - 6, y: L.y - L.h + 24, r: 30 })),
        ];
      case 'last_block':
        return [{ x: LB_LAMP_GLOBE.x, y: LB_LAMP_GLOBE.y + 28, r: 44 }];
      case 'building':
        return [{ x: BUILDING_STOOP_LAMP_GLOBE.x, y: BUILDING_STOOP_LAMP_GLOBE.y + 18, r: 36, tint: 'amber' }];
      default:
        return [];
    }
  }

  private snowLayer(ctx: CanvasRenderingContext2D, layer: 'back' | 'front', g: SceneGradeId = this.gradeId()): void {
    drawSnowField(ctx, this.snowField, this.time, {
      layer,
      reducedMotion: this.reducedMotion,
      lights: this.sceneLights(),
      exclude: g === 'apartment' ? [...SCENE_SNOW_EXCLUDE[g], APT_CUTAWAY] : SCENE_SNOW_EXCLUDE[g],
    });
  }

  /** Contact shadow with the scene's single light direction. */
  private shadow(ctx: CanvasRenderingContext2D, x: number, footY: number, rx: number, ry: number, alpha = 0.42): void {
    drawGroundShadow(ctx, x, footY, rx, ry, { alpha, lean: SCENE_SHADOW_LEAN[this.gradeId()] });
  }

  // --- Sprite helpers --------------------------------------------------------

  private drawFoot(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement | null,
    x: number,
    y: number,
    opts: { mirror?: boolean; shadow?: boolean; alpha?: number; dy?: number; dx?: number } = {},
  ): void {
    if (!img) return;
    const { mirror = false, shadow = true, alpha = 1, dy = 0, dx = 0 } = opts;
    const rx = Math.round(x);
    const ry = Math.round(y);
    if (shadow) this.shadow(ctx, rx, ry - 1, Math.max(6, Math.round(img.width * 0.42)), 3, 0.4 * alpha);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(rx + Math.round(dx), ry + Math.round(dy));
    if (mirror) ctx.scale(-1, 1);
    ctx.drawImage(img, -Math.round(img.width / 2), -img.height);
    ctx.restore();
  }

  private npcImg(n: Npc): HTMLImageElement | null {
    const A = this.assets;
    switch (n.sprite) {
      case 'traveler':
        return A.traveler ?? A.santaHatless;
      case 'santaHatless':
        return A.santaHatless;
      case 'santaSweater':
        return A.santaSweater;
      case 'santaBeard':
        return A.santaBeard;
      case 'santaWave':
        return A.santaWave;
      case 'santaPuffy':
        return A.santaPuffy;
      case 'santaElf':
        return A.santaElf;
      case 'santaCool':
        return A.santaCool;
      case 'santaCocoa':
        return A.santaCocoa;
      case 'santaReindeer':
        return A.santaReindeer;
      case 'shopper':
        return A.shopper;
      case 'partner':
        return n.seated ? (A.partnerSeated ?? A.partner) : A.partner;
      case 'child':
        return n.seated ? (A.childSeated ?? A.child) : A.child;
      case 'commuter':
        return A.commuterSeated;
    }
  }

  private npcKey(n: Npc): AnimKey {
    switch (n.sprite) {
      case 'partner':
        return n.seated ? 'partnerSeated' : 'partner';
      case 'child':
        return n.seated ? 'childSeated' : 'child';
      case 'commuter':
        return 'commuterSeated';
      default:
        return n.sprite;
    }
  }

  /** NPC walk-cycle length in world px (two steps) for distance-driven walk clips. */
  private static readonly NPC_CYCLE_PX = 40;

  /**
   * Draw a character from its frame sheet when one exists (`anim_manifest.json`),
   * otherwise the still with a small fallback: a 1 px stride bob while walking and a
   * slow 1 px breath (upper body only) while standing. Walk frames follow distance
   * covered so feet never skate; idle and seated clips run on the engine clock plus a
   * per-character phase so nobody breathes or blinks in unison.
   */
  private drawCharacter(
    ctx: CanvasRenderingContext2D,
    key: AnimKey,
    still: HTMLImageElement | null,
    x: number,
    y: number,
    o: { mirror?: boolean; moving?: boolean; animPx?: number; phase?: number; clip?: string; shadow?: boolean; dy?: number; alpha?: number },
  ): void {
    const rm = this.reducedMotion;
    const phase = o.phase ?? 0;
    let clip = o.clip ?? (o.moving ? 'walk' : 'idle');
    let tMs = (this.time + phase) * 1000;
    if (clip === 'walk') {
      const total = animDuration(this.assets, key, 'walk');
      tMs = ((o.animPx ?? 0) / GameEngine.NPC_CYCLE_PX) * total;
    }
    if (rm && clip !== 'walk') tMs = 0;
    let r = animRect(this.assets, key, clip, tMs);
    if (!r && clip !== 'idle' && clip !== 'walk') {
      clip = 'idle';
      r = animRect(this.assets, key, 'idle', rm ? 0 : (this.time + phase) * 1000);
    }
    const rx = Math.round(x);
    const ry = Math.round(y);
    const w = r ? r.sw : still ? still.width : 0;
    const h = r ? r.sh : still ? still.height : 0;
    if (!w) return;
    const alpha = o.alpha ?? 1;
    if (o.shadow !== false) this.shadow(ctx, rx, ry - 1, Math.max(6, Math.round(w * 0.42)), 3, 0.4 * alpha);
    let dy = Math.round(o.dy ?? 0);
    let breath = 0;
    if (!r && !rm) {
      if (o.moving) dy += Math.floor(((o.animPx ?? 0) / GameEngine.NPC_CYCLE_PX) * 4) % 2 === 1 ? -1 : 0;
      else breath = ((this.time + phase) % 3.6) < 1.3 ? 1 : 0;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(rx, ry + dy);
    if (o.mirror) ctx.scale(-1, 1);
    const left = -Math.round(w / 2);
    if (r) ctx.drawImage(r.img, r.sx, r.sy, r.sw, r.sh, left, -h, w, h);
    else if (still) {
      ctx.drawImage(still, left, -h);
      // Inhale: the upper body rises one pixel (shoulders and head), feet stay planted
      if (breath) ctx.drawImage(still, 0, 0, w, Math.round(h * 0.42), left, -h - 1, w, Math.round(h * 0.42));
    }
    ctx.restore();
  }

  private drawNpcAvatar(ctx: CanvasRenderingContext2D, n: Npc): void {
    if (!n.avatar) return;
    drawNeighborAvatar(ctx, this.assets, {
      x: n.x,
      y: n.y,
      dir: n.dir,
      moving: n.moving,
      animTime: n.anim / 40,
      avatar: n.avatar,
      coldAir: this.scene === 'street' || this.scene === 'last_block',
      reducedMotion: this.reducedMotion,
      time: this.time + n.id.length * 0.7,
    });
    if (n.carry === 'bag' && this.assets.bagClosed) {
      const right = n.dir === 'SE' || n.dir === 'NE';
      ctx.drawImage(this.assets.bagClosed, Math.round(n.x + (right ? 3 : -17)), Math.round(n.y - 25));
    }
  }

  private drawNpc(ctx: CanvasRenderingContext2D, n: Npc, extraDy = 0): void {
    if (!n.visible || n.alpha <= 0.01) return;
    if (n.avatar && !n.seated && (!n.avatarWhenMoving || n.moving)) {
      this.drawNpcAvatar(ctx, n);
      return;
    }
    const img = this.npcImg(n);
    if (!img) return;
    const wantLeft = n.dir === 'SW' || n.dir === 'NW';
    const mirror = n.seated ? false : wantLeft !== n.nativeFacesLeft;
    const nod = n.nodT > 0 ? (Math.sin((1 - n.nodT / 0.8) * Math.PI) > 0.3 ? 1 : 0) : 0;
    const phase = n.id === 'child' ? 1.7 : n.id === 'partner' ? 0.4 : (n.id.length * 0.53) % 3;
    this.drawCharacter(ctx, this.npcKey(n), img, n.x, n.y, {
      mirror,
      moving: n.moving,
      animPx: n.anim,
      phase,
      alpha: n.alpha,
      dy: nod + extraDy,
      shadow: !n.seated,
    });
    const bob = 0;
    if (n.carry === 'bag' && this.assets.bagClosed) {
      const fx = mirror !== n.nativeFacesLeft ? -1 : 1;
      ctx.save();
      ctx.globalAlpha = n.alpha;
      ctx.drawImage(this.assets.bagClosed, Math.round(n.x + (fx > 0 ? 3 : -17)), Math.round(n.y - 25 + bob));
      ctx.restore();
    }
  }

  private buildCoatSnowMaps(): void {
    this.coatSnowMaps = [];
    const sheet = this.assets.cookCoatWalk;
    if (!sheet) return;
    try {
      const c = document.createElement('canvas');
      c.width = sheet.width;
      c.height = sheet.height;
      const g = c.getContext('2d');
      if (!g) return;
      g.drawImage(sheet, 0, 0);
      const data = g.getImageData(0, 0, c.width, c.height).data;
      const alphaAt = (x: number, y: number) => data[(y * c.width + x) * 4 + 3];
      const lumAt = (x: number, y: number) => {
        const i = (y * c.width + x) * 4;
        return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
      };
      for (let row = 0; row < 4; row++) {
        for (let fr = 0; fr < 8; fr++) {
          const ox = fr * 64;
          const oy = row * 64;
          const pts: Array<[number, number]> = [];
          const op = (x: number, y: number) => x >= 0 && x < 64 && y >= 0 && y < 64 && alphaAt(ox + x, oy + y) > 0;
          // Frames are re-grounded (feet on row 61), so measure from each frame's own head top
          let top = 0;
          while (top < 40 && ![...Array(64).keys()].some((x) => op(x, top))) top++;
          const d = top - 3; // the scan rows below were tuned for a head top at row 3
          // Head span at the neck line (y=18) — shoulders are outside it
          let hx0 = 64;
          let hx1 = -1;
          for (let x = 0; x < 64; x++) {
            if (op(x, 18 + d)) {
              hx0 = Math.min(hx0, x);
              hx1 = Math.max(hx1, x);
            }
          }
          const firstY = (x: number, y0: number, y1: number) => {
            for (let y = y0; y < y1; y++) if (op(x, y)) return y;
            return -1;
          };
          const hair = Array.from({ length: 64 }, (_, x) => firstY(x, 0, 14 + d));
          const sh = Array.from({ length: 64 }, (_, x) => (x < hx0 || x > hx1 ? firstY(x, 18 + d, 30 + d) : -1));
          const flat = (arr: number[], x: number) =>
            arr[x] >= 0 &&
            x > 0 &&
            x < 63 &&
            arr[x - 1] >= 0 &&
            arr[x + 1] >= 0 &&
            Math.abs(arr[x - 1] - arr[x]) <= 1 &&
            Math.abs(arr[x + 1] - arr[x]) <= 1;
          for (let x = 1; x < 63; x++) {
            // Snow caught on the crown of the head (upward-facing only)
            if (flat(hair, x) && x % 3 === 0 && hash2(x * 3 + row, fr * 5 + 1) < 0.45 && op(x, hair[x] + 1)) pts.push([x, hair[x] + 1]);
            // Shoulder tops
            if (flat(sh, x)) {
              const y = sh[x];
              if (op(x, y + 1)) pts.push([x, y + 1]);
              if (op(x, y + 2) && (row >= 2 || x % 2 === 1)) pts.push([x, y + 2]);
            }
          }
          // Light dusting across the top of the scarf / upper coat (interior pixels only)
          for (let y = 20 + d; y < 27 + d; y++) {
            for (let x = 1; x < 63; x++) {
              if (!op(x, y) || !op(x - 1, y) || !op(x + 1, y) || !op(x, y - 1)) continue;
              if (!op(x - 2, y) || !op(x + 2, y)) continue;
              const i = ((oy + y) * c.width + ox + x) * 4;
              const r = data[i];
              const g2 = data[i + 1];
              const b = data[i + 2];
              if (r > 180 && g2 > 120 && b < 150 && r > b + 40) continue; // skin
              if (lumAt(ox + x, oy + y) < 30) continue; // outline
              if (hash2(x * 5 + row, y * 11 + fr) < (row >= 2 ? 0.3 : 0.18)) pts.push([x, y]);
            }
          }
          this.coatSnowMaps.push(pts);
        }
      }
    } catch {
      this.coatSnowMaps = [];
    }
  }

  private buildSeatedEmpty(): void {
    this.seatedEmpty = null;
    const sheet = this.assets.cookEatBowl;
    if (!sheet) return;
    try {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const g = c.getContext('2d');
      if (!g) return;
      g.drawImage(sheet, 0, 64, 64, 64, 0, 0, 64, 64);
      const img = g.getImageData(0, 0, 64, 64);
      const src = new Uint8ClampedArray(img.data);
      const d = img.data;
      const at = (x: number, y: number) => (y * 64 + x) * 4;
      const lum = (i: number) => 0.3 * src[i] + 0.59 * src[i + 1] + 0.11 * src[i + 2];
      const isShirt = (i: number) => src[i + 3] > 0 && lum(i) > 150 && Math.abs(src[i] - src[i + 2]) < 60 && src[i] < 235;
      const put = (dst: number, from: number) => {
        d[dst] = src[from];
        d[dst + 1] = src[from + 1];
        d[dst + 2] = src[from + 2];
        d[dst + 3] = 255;
      };
      for (let y = 33; y < 40; y++) {
        for (let x = 19; x < 34; x++) {
          const i = at(x, y);
          if (src[i + 3] === 0 || lum(i) < 45) continue;
          let found = -1;
          for (let yy = y - 1; yy > 24; yy--) {
            if (isShirt(at(x, yy))) {
              found = at(x, yy);
              break;
            }
          }
          if (found >= 0) put(i, found);
          else {
            d[i] = 214;
            d[i + 1] = 200;
            d[i + 2] = 184;
          }
        }
      }
      for (let y = 24; y < 37; y++) {
        for (let x = 24; x < 38; x++) {
          const i = at(x, y);
          if (src[i + 3] === 0) continue;
          const r = src[i];
          const gg = src[i + 1];
          const b = src[i + 2];
          if (r > 60 && r < 190 && r > gg + 20 && gg >= b - 10 && lum(i) < 140) {
            for (const dx of [-1, 1, -2, 2]) {
              const n = at(clamp(x + dx, 0, 63), y);
              if (isShirt(n)) {
                put(i, n);
                break;
              }
            }
          }
        }
      }
      g.putImageData(img, 0, 0);
      this.seatedEmpty = c;
    } catch {
      this.seatedEmpty = null;
    }
  }

  /**
   * Shoulders up 1 px while he's holding himself together. Fully tense he never lets
   * them down; as tension eases they only rise on the in-breath; settled, a slow breath.
   */
  private shoulderLift(): number {
    const p = this.player;
    const T = clamp(p.tension, 0, 1);
    if (T >= 0.85) return 1;
    if (this.reducedMotion) return 0;
    const period = 3.4 + 1.4 * (1 - T);
    const c = (this.time % period) / period;
    return c < Math.max(0.16, T * 0.6) ? 1 : 0;
  }

  /** A warm lamplight pool + soft back-glow under Jacky, drawn before characters (companion walks). */
  private drawHeroLight(ctx: CanvasRenderingContext2D): void {
    if (!this.companionMode || this.heroLight <= 0.01 || this.scene === 'apartment' || this.scene === 'title') return;
    const p = this.player;
    const k = clamp(this.heroLight, 0, 1);
    drawLightPool(ctx, p.x, p.y + 1, 28, 12, { tint: 'amber', intensity: 0.62 * k, bands: 4, ditherWidth: 0.7 });
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawWarmPixelGlow(ctx, p.x, p.y - 28, 30, 0.2 * k, 'amber');
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    const A = this.assets;
    const rx = Math.round(p.x);
    const ry = Math.round(p.y);
    const tenseLift = this.shoulderLift();

    if (p.seated && A.cookEatBowl) {
      const sheet = A.cookEatBowl;
      const t = this.ap.dinnerT;
      const holding = t >= 1.35;
      let frame = 3;
      if (t >= 2.25 && t < 2.8) frame = 1; // first warm mouthful
      else if (t >= 2.8 && t < 3.45) frame = 2; // eyes close softly, shoulders drop
      else if (t >= 3.45) {
        const seq = [0, 1, 2, 0, 3, 0];
        frame = this.reducedMotion ? 0 : seq[Math.floor((t - 3.45) * 1.0) % seq.length];
      }
      if (!holding && this.seatedEmpty) {
        ctx.drawImage(this.seatedEmpty, rx - 32, ry - 58);
        if (tenseLift) ctx.drawImage(this.seatedEmpty, 0, 0, 64, 30, rx - 32, ry - 59, 64, 30);
      } else {
        const sx = frame * 64;
        const sy = 64;
        ctx.drawImage(sheet, sx, sy, 64, 64, rx - 32, ry - 58, 64, 64);
        if (tenseLift) ctx.drawImage(sheet, sx, sy, 64, 30, rx - 32, ry - 59, 64, 30);
        // Rich fragrant steam rising from the warm bowl in his hands (drifts as he blows softly)
        const blowing = t >= 1.4 && t < 2.25;
        drawSteam(ctx, rx - 6, ry - 25, this.time, {
          reducedMotion: this.reducedMotion,
          width: 5,
          height: 18,
          density: 2,
          alpha: 0.56,
          seed: 3,
          blowDx: blowing ? -1 : 0,
        });
        if (blowing && !this.reducedMotion) {
          const q = ((t - 1.4) / 0.42) % 1;
          ctx.fillStyle = `rgba(255, 246, 230, ${Math.sin(q * Math.PI) * 0.65})`;
          ctx.fillRect(rx - 9 - Math.round(q * 5), ry - 33, 2, 1);
          ctx.fillRect(rx - 11 - Math.round(q * 6), ry - 32, 2, 1);
        }
      }
      // Visible warm exhale puff as his shoulders visibly drop and tension melts to 0
      if (t > 2.45 && t < 3.55 && !this.reducedMotion) {
        const q = (t - 2.45) / 1.1;
        const a = Math.sin(q * Math.PI);
        ctx.fillStyle = `rgba(255, 246, 224, ${(a * 0.68).toFixed(2)})`;
        ctx.fillRect(rx - 12 - Math.round(q * 7), ry - 44 - Math.round(q * 7), 3, 2);
        ctx.fillRect(rx - 15 - Math.round(q * 9), ry - 46 - Math.round(q * 8), 2, 2);
        ctx.fillStyle = `rgba(255, 236, 198, ${(a * 0.45).toFixed(2)})`;
        ctx.fillRect(rx - 17 - Math.round(q * 11), ry - 48 - Math.round(q * 10), 2, 1);
      }
      return;
    }

    this.shadow(ctx, rx, ry - 1, 10, 3, 0.42);
    const face: IsoDir = p.turnT > 0 ? p.turnDir : p.dir;
    const facingRight = face === 'SE' || face === 'NE';
    const standing = !p.moving && p.walkPhase === 0;
    const frame = standing ? HUMAN_STAND_FRAME[face] : Math.floor(p.walkPhase * 8) % 8;
    const reachDx = p.reachT >= 0 && p.reachT < 0.5 ? (facingRight ? 1 : -1) : 0;
    const nodY = p.nodT > 0 && !this.reducedMotion ? (Math.sin((1 - p.nodT / 0.7) * Math.PI) > 0.35 ? 1 : 0) : 0;

    if (p.outfit === 'coat' && A.cookCoatWalk) {
      const row = { SE: 0, SW: 1, NE: 2, NW: 3 }[face];
      const sx = frame * 64;
      const sy = row * 64;
      const dx = rx - 32 + reachDx;
      const dy = ry - 61 + nodY;
      ctx.drawImage(A.cookCoatWalk, sx, sy, 64, 64, dx, dy, 64, 64);
      if (tenseLift) ctx.drawImage(A.cookCoatWalk, sx, sy, 64, 24, dx, dy - 1, 64, 24);
      // Persistent light snow dusting on coat shoulders & hair
      if (p.coatSnow > 0.01) {
        const map = this.coatSnowMaps[row * 8 + frame];
        if (map) {
          for (const [mx, my] of map) {
            const h = hash2(mx * 7 + 3, my * 13 + 5);
            if (h < p.coatSnow * 0.85) {
              ctx.fillStyle = h < p.coatSnow * 0.35 ? '#ffffff' : '#dfe8f4';
              ctx.fillRect(dx + mx, dy + my - (tenseLift && my < 24 ? 1 : 0), 1, 1);
            }
          }
        }
      }
    } else {
      const walking = p.moving || p.walkPhase > 0;
      drawNeighborAvatar(ctx, A, {
        x: rx,
        y: ry + nodY,
        dir: face,
        moving: walking,
        animTime: (p.walkPhase * 8) / 9,
        avatar: JACKY_INDOOR,
        reducedMotion: this.reducedMotion,
        time: this.time,
      });
      if (this.ap.slippersOn) {
        ctx.fillStyle = '#26324a';
        ctx.fillRect(rx - 5, ry - 1, 4, 2);
        ctx.fillRect(rx + 1, ry - 1, 4, 2);
        ctx.fillStyle = '#e9dcc0';
        ctx.fillRect(rx - 4, ry - 1, 2, 1);
        ctx.fillRect(rx + 2, ry - 1, 2, 1);
      }
    }

    // Keys glint while reaching into the coat pocket
    if (p.reachT >= 0 && p.reachT < 0.9) {
      ctx.fillStyle = '#f2cf6a';
      ctx.fillRect(rx + (facingRight ? 5 : -6), ry - 26, 2, 1);
      ctx.fillStyle = '#fff2b8';
      ctx.fillRect(rx + (facingRight ? 6 : -5), ry - 27, 1, 1);
    }

    // Mandarin paper bag in hand
    if (p.hasBag && A.bagClosed) {
      const offer = this.scene === 'apartment' && this.apartmentPhase === 'door' ? clamp((this.ap.greetT - (G_BAG - 0.7)) / 0.5, 0, 1) : 0;
      const bx = rx + (facingRight ? 5 : -21) + Math.round(p.bagSway) + Math.round(offer * 4);
      const by = ry - 25 + (p.moving && frame % 4 < 2 ? 0 : 1) - Math.round(offer * 4);
      ctx.drawImage(A.bagClosed, bx, by);
    }
    // Holding the outer door: arm reaches to the leaf's handle
    if (p.holdingDoor && this.scene === 'building') {
      const h = this.doorHandlePos();
      const sx0 = rx + (facingRight ? 5 : -5);
      const sy0 = ry - 31;
      const len = Math.max(1, Math.round(Math.hypot(h.x - sx0, h.y - sy0)));
      for (let i = 0; i <= len; i++) {
        const x = Math.round(sx0 + ((h.x - sx0) * i) / len);
        const y = Math.round(sy0 + ((h.y - sy0) * i) / len);
        ctx.fillStyle = i >= len - 1 ? '#e8b894' : '#1c2433';
        ctx.fillRect(x, y, 2, 2);
        if (i < len - 1) {
          ctx.fillStyle = '#34465e';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    // Snow brushed off the shoulders falls to the mat
    if (p.brushT >= 0 && p.brushT < 0.8 && !this.reducedMotion) {
      for (let i = 0; i < 9; i++) {
        const q = (p.brushT * 1.4 + i * 0.11) % 1;
        const ox = ((i * 37) % 13) - 6;
        ctx.fillStyle = `rgba(240, 246, 255, ${1 - q})`;
        ctx.fillRect(rx + ox, Math.round(ry - 36 + q * 34), 1, 1);
      }
    }

    // Visible winter breath outdoors (not in the warm subway): quicker while he's tired
    const outdoors = this.scene === 'street' || this.scene === 'last_block' || (this.scene === 'building' && p.x < 330);
    if (outdoors && p.outfit === 'coat') {
      const rate = this.scene === 'street' ? 1.35 : this.scene === 'last_block' ? 0.9 : 1.0;
      drawBreath(ctx, rx + (facingRight ? 5 : -5), ry - 46, facingRight ? 1 : -1, this.time, { reducedMotion: this.reducedMotion, rate });
    }
  }

  // --- Scene renderers -------------------------------------------------------

  private drawMirrored(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x = 0, y = 0): void {
    if (!img) return;
    ctx.save();
    ctx.translate(WORLD_W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, x, y);
    ctx.restore();
  }

  private trainOriginal(): Vec2 {
    // Departing train glides away up-right (in mirrored world) into the tunnel
    const t = this.sub.trainT;
    const d = 0.5 * 40 * t * t;
    return { x: 344 - (2 / Math.sqrt(5)) * d, y: 88 - (1 / Math.sqrt(5)) * d };
  }

  private drawCompanionDoorArm(ctx: CanvasRenderingContext2D, x: number, y: number, dir: IsoDir, avatar: AvatarConfig): void {
    const h = this.doorHandlePos();
    const facingRight = dir === 'SE' || dir === 'NE';
    // Shoulder height follows the neighbor's build (child 0.78 .. adult 1).
    const scale = avatar.build === 'child' ? 0.78 : avatar.build === 'youth' || avatar.build === 'elder' ? 0.94 : 1;
    const sx0 = Math.round(x) + (facingRight ? 5 : -5);
    const sy0 = Math.round(y) - Math.round(31 * scale);
    const len = Math.max(1, Math.round(Math.hypot(h.x - sx0, h.y - sy0)));
    if (len > 48) return;
    const hand = (SKIN_PALETTES[avatar.skin] ?? SKIN_PALETTES.warm).swatch;
    const sleeve = (HUMAN_COAT_PALETTES[avatar.coat] ?? HUMAN_COAT_PALETTES.natural).base;
    const sleeveCss = `rgb(${Math.round(sleeve[0] * 0.62)},${Math.round(sleeve[1] * 0.62)},${Math.round(sleeve[2] * 0.62)})`;
    for (let i = 0; i <= len; i++) {
      const px = Math.round(sx0 + ((h.x - sx0) * i) / len);
      const py = Math.round(sy0 + ((h.y - sy0) * i) / len);
      ctx.fillStyle = i >= len - 1 ? hand : sleeveCss;
      ctx.fillRect(px, py, 2, 2);
    }
  }

  private pushCompanionDrawItems(
    ctx: CanvasRenderingContext2D,
    items: Array<{ y: number; draw: () => void }>,
    outdoors: boolean,
  ): void {
    this.companionOverlays = [];
    if (!this.companionMode || this.scene === 'apartment') return;

    // 1. Local registered player avatar
    const lw = this.localWalker;
    const lwCold = outdoors && !(this.scene === 'building' && lw.x > 330);
    this.companionOverlays.push({
      x: lw.x,
      y: lw.y,
      name: this.localProfile.name,
      isSelf: true,
    });
    items.push({
      y: lw.y,
      draw: () => {
        drawNeighborAvatar(ctx, this.assets, {
          x: lw.x,
          y: lw.y,
          dir: lw.turnT > 0 ? lw.turnDir : lw.dir,
          moving: lw.moving || lw.walkPhase > 0.01,
          animTime: (lw.walkPhase * 8) / 9,
          avatar: this.localProfile.avatar,
          isSelf: !this.capture,
          umbrellaOpen: lw.umbrellaOpen,
          emote: lw.emote,
          coldAir: lwCold,
          reducedMotion: this.reducedMotion,
          time: this.time,
        });
        if (lw.holdingDoor && this.scene === 'building' && this.localProfile.avatar.species === 'human') {
          this.drawCompanionDoorArm(ctx, lw.x, lw.y, lw.dir, this.localProfile.avatar);
        }
      },
    });

    // 2. Live remote companions in the same room
    for (const r of this.remoteWalkers.values()) {
      const rCold = outdoors && !(this.scene === 'building' && r.x > 330);
      this.companionOverlays.push({
        x: r.x,
        y: r.y,
        name: r.name,
        isSelf: false,
      });
      items.push({
        y: r.y,
        draw: () => {
          drawNeighborAvatar(ctx, this.assets, {
            x: r.x,
            y: r.y,
            dir: r.dir,
            moving: r.moving,
            animTime: r.animTime,
            avatar: r.avatar,
            isSelf: false,
            umbrellaOpen: r.umbrellaOpen,
            emote: r.emote,
            coldAir: rCold,
            reducedMotion: this.reducedMotion,
            time: this.time,
          });
          if (r.holdingDoor && this.scene === 'building' && r.avatar.species === 'human') {
            this.drawCompanionDoorArm(ctx, r.x, r.y, r.dir, r.avatar);
          }
        },
      });
    }

    // 3. Autonomous animal + human escort companions actively walking alongside Jacky
    // (always present even with zero other live players; zero noisy nameplate clutter!)
    for (let i = 0; i < this.ambientWalkers.length; i++) {
      const aw = this.ambientWalkers[i];
      const awCold = outdoors && !(this.scene === 'building' && aw.x > 330);
      items.push({
        y: aw.y,
        draw: () => {
          drawNeighborAvatar(ctx, this.assets, {
            x: aw.x,
            y: aw.y,
            dir: aw.dir,
            moving: aw.moving,
            animTime: aw.animTime,
            avatar: aw.avatar,
            isSelf: false,
            isGhost: false,
            umbrellaOpen: outdoors && aw.avatar.carry === 'umbrella',
            emote: aw.emote,
            coldAir: awCold,
            reducedMotion: this.reducedMotion,
            time: this.time + i * 1.1,
          });
        },
      });
    }
  }

  private renderSubway(ctx: CanvasRenderingContext2D): void {
    const A = this.assets;
    this.drawMirrored(ctx, A.isoSubwayPlatform);

    // Departing subway car (clipped to the track bed, sliding into the tunnel)
    const tr = this.trainOriginal();
    const trainVisible = tr.y > -200;
    if (A.subwayCar && trainVisible) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(425, 0);
      ctx.lineTo(425, 108);
      ctx.lineTo(0, 322);
      ctx.closePath();
      ctx.clip();
      this.drawMirrored(ctx, A.subwayCar, Math.round(tr.x), Math.round(tr.y));
      ctx.restore();
      // Isometric cabin-window light parallelograms sweeping across the platform floor BEFORE columns & characters
      const mx = WORLD_W - tr.x - 266;
      const fadeA = clamp(1 - this.sub.trainT / 5.5, 0, 1);
      if (fadeA > 0.01) {
        drawSubwayTrainFloorLights(ctx, mx, fadeA);
      }
    }

    // Riveted green steel columns + girders in front of the track
    this.drawMirrored(ctx, A.occPlatformColumns);

    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    items.push({ y: this.player.y, draw: () => this.drawPlayer(ctx) });
    this.pushCompanionDrawItems(ctx, items, false);
    if (this.companionMode && this.mpWorld.mandarinRolled && !this.mpWorld.mandarinReturned) {
      const mp = this.mpWorld.mandarinPos;
      items.push({
        y: mp.y,
        draw: () => {
          this.shadow(ctx, mp.x, mp.y + 1, 5, 2, 0.36);
          ctx.save();
          if (!this.capture) {
            const pulse = this.reducedMotion ? 0.6 : 0.45 + 0.35 * Math.sin(this.time * 4.5);
            ctx.strokeStyle = `rgba(255, 206, 114, ${pulse.toFixed(2)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(Math.round(mp.x), Math.round(mp.y + 1), 8, 3.5, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          if (A.mandarin) {
            ctx.drawImage(A.mandarin, Math.round(mp.x - A.mandarin.width / 2), Math.round(mp.y - A.mandarin.height + 2));
          } else {
            ctx.fillStyle = '#e87822';
            ctx.fillRect(Math.round(mp.x - 3), Math.round(mp.y - 5), 6, 5);
            ctx.fillStyle = '#f8a54a';
            ctx.fillRect(Math.round(mp.x - 2), Math.round(mp.y - 4), 2, 2);
          }
          ctx.restore();
        },
      });
    }
    items.push({ y: 332, draw: () => drawPixelBench(ctx, 150, 318, 34) });

    // Subway rat scurries beneath the bench
    if (this.sub.ratT >= 0 && this.sub.ratT < 2.2 && A.ratGuard) {
      const q = clamp(this.sub.ratT / 1.1, 0, 1);
      const rx = lerp(92, 166, easeInOut(q));
      const ry = lerp(352, 334, easeInOut(q));
      const vis = this.sub.ratT < 1.25;
      if (vis) {
        items.push({
          y: ry - 6,
          draw: () => this.drawFoot(ctx, A.ratGuard, rx, ry, { mirror: true, dy: !this.reducedMotion && Math.floor(this.time * 18) % 2 ? -1 : 0 }),
        });
      }
    }

    const tv = this.traveler;
    const s = this.sub;
    if (tv.visible) {
      items.push({
        y: tv.y,
        draw: () => {
          const crouch = s.travelerState === 'adjust' && !this.reducedMotion ? (Math.floor(this.time * 1.6) % 2 === 0 ? 1 : 0) : 0;
          this.drawNpc(ctx, tv, crouch);
        },
      });
    }
    if (A.suitcase && (tv.visible || s.travelerState !== 'gone')) {
      const sc = s.suitcase;
      items.push({
        y: sc.y,
        draw: () => {
          const img = A.suitcase!;
          this.shadow(ctx, sc.x, sc.y - 1, 9, 3, 0.34);
          if (s.travelerState === 'adjust' || (s.travelerState === 'zip' && s.suitcaseUpright < 0.5)) {
            // Lying open on its side while he rearranges it
            ctx.save();
            ctx.translate(Math.round(sc.x), Math.round(sc.y));
            ctx.rotate(-Math.PI / 2);
            ctx.drawImage(img, -Math.round(img.width / 2) + 4, -Math.round(img.height / 2) - 6);
            ctx.restore();
            if (s.travelerState === 'adjust') {
              // Open lid edge + folded clothes peeking out
              ctx.fillStyle = '#3a4252';
              ctx.fillRect(Math.round(sc.x - 12), Math.round(sc.y - 14), 22, 2);
              ctx.fillStyle = '#c9b48a';
              ctx.fillRect(Math.round(sc.x - 8), Math.round(sc.y - 16), 6, 2);
              ctx.fillStyle = '#8a4a46';
              ctx.fillRect(Math.round(sc.x), Math.round(sc.y - 16), 5, 2);
            }
          } else {
            ctx.drawImage(img, Math.round(sc.x - img.width / 2), Math.round(sc.y - img.height));
          }
        },
      });
    }
    if (this.commuter.visible) items.push({ y: this.commuter.y, draw: () => this.drawNpc(ctx, this.commuter) });

    this.drawHeroLight(ctx);
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    applySceneGrade(ctx, 'subway');
  }

  private ensureStreetStatic(): HTMLCanvasElement | null {
    if (this.streetStatic) return this.streetStatic;
    const c = document.createElement('canvas');
    c.width = WORLD_W;
    c.height = WORLD_H;
    const g = c.getContext('2d');
    if (!g) return null;
    g.imageSmoothingEnabled = false;
    // Snowy curb-side lane (uncleared fresh snow)
    drawSnowCover(g, SNOW_LANE_POLY, 0.72);
    // Shoveled snow ridge dividing the cleared sheltered lane from the snowy lane
    const R = SNOW_RIDGE;
    const len = Math.hypot(R.bx - R.ax, R.by - R.ay);
    for (let i = 0; i <= len; i++) {
      const t = i / len;
      const x = Math.round(R.ax + (R.bx - R.ax) * t);
      const y = Math.round(R.ay + (R.by - R.ay) * t);
      const hgt = 2 + Math.round(hash2(x, 99) * 1.6);
      g.fillStyle = 'rgba(120, 138, 176, 0.75)';
      g.fillRect(x, y + 1, 1, 3);
      g.fillStyle = '#e9eff8';
      g.fillRect(x, y - hgt, 1, hgt + 1);
      g.fillStyle = '#ffffff';
      g.fillRect(x, y - hgt, 1, 1);
      if (hash2(x, y) < 0.25) {
        g.fillStyle = '#c9d4e6';
        g.fillRect(x, y - 1, 1, 1);
      }
    }
    // Dry sheltered pavement under the awning reads slightly warmer
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(255, 214, 150, 0.06)';
    g.beginPath();
    g.moveTo(20, 140);
    g.lineTo(200, 202);
    g.lineTo(196, 214);
    g.lineTo(16, 152);
    g.closePath();
    g.fill();
    g.restore();
    this.streetStatic = c;
    return c;
  }

  private renderStreet(ctx: CanvasRenderingContext2D): void {
    const A = this.assets;
    if (A.isoStreet) ctx.drawImage(A.isoStreet, 0, 0);
    const stat = this.ensureStreetStatic();
    if (stat) ctx.drawImage(stat, 0, 0);

    // Persistent crisp footprints in the snow, back snow, then geometry-clipped floor light pools BEFORE characters
    for (const f of this.st.footprints) drawSnowFootprint(ctx, f.x, f.y, f.dirX, clamp(f.age / 60, 0, 1));
    this.snowLayer(ctx, 'back');
    drawStreetFloorLights(ctx, STREET_LAMPS, { changfenLit: this.st.changfenLit, changfenPos: CHANGFEN_CART });
    drawSteam(ctx, 156, 238, this.time, { reducedMotion: this.reducedMotion, width: 16, height: 30, density: 4, tint: 'cool', alpha: 0.4, drift: -8 });

    // Bodega cat in the warm window (behind glass)
    if (A.bodegaCat) {
      const lift = this.st.catAwake > 0.5 ? -1 : 0;
      const hop = this.st.catPetT > 0 && !this.reducedMotion ? -Math.round(Math.abs(Math.sin(this.st.catPetT * 6)) * 1) : 0;
      ctx.save();
      ctx.beginPath();
      ctx.rect(248, 186, 62, 44);
      ctx.clip();
      ctx.drawImage(A.bodegaCat, 252, 202 + 1 + lift + hop);
      if (this.st.catAwake < 0.3 && !this.reducedMotion) {
        const q = (this.time * 0.5) % 1;
        ctx.fillStyle = `rgba(255, 244, 220, ${Math.sin(q * Math.PI) * 0.8})`;
        ctx.fillRect(282 + Math.round(q * 3), 200 - Math.round(q * 8), 2, 1);
      }
      ctx.fillStyle = 'rgba(220, 236, 255, 0.08)';
      ctx.fillRect(248, 186, 62, 44);
      ctx.restore();
      if (this.st.catPetT > 0) {
        const q = 1 - this.st.catPetT / 1.6;
        ctx.fillStyle = `rgba(255, 196, 196, ${1 - q})`;
        ctx.fillRect(280, Math.round(198 - q * 10), 2, 2);
        ctx.fillRect(279, Math.round(199 - q * 10), 1, 1);
        ctx.fillRect(282, Math.round(199 - q * 10), 1, 1);
      }
    }

    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    items.push({ y: this.player.y, draw: () => this.drawPlayer(ctx) });
    this.pushCompanionDrawItems(ctx, items, true);
    for (const L of STREET_LAMPS) items.push({ y: L.y, draw: () => drawPixelLamppost(ctx, L.x, L.y, L.h, -1) });
    // 肠粉 cart by the awning shop and the night-shift neighbor by the corner (feet-sorted)
    items.push({
      y: CHANGFEN_CART.y,
      draw: () => drawChangfenCart(ctx, CHANGFEN_CART.x, CHANGFEN_CART.y, this.st.changfenLit, this.time, this.reducedMotion),
    });
    items.push({
      y: NIGHT_WORKER.y,
      draw: () => drawNightWorkerAndZongzi(ctx, NIGHT_WORKER.x, NIGHT_WORKER.y, this.st.zongziShare, this.time, this.reducedMotion),
    });
    const zs = this.st.zongziShare;
    if (zs > 0.08 && zs < 0.35) {
      // The little parcel passes from his bag hand to theirs in a short, gentle arc
      const jp = this.player;
      items.push({
        y: Math.max(jp.y, NIGHT_WORKER.y) + 0.5,
        draw: () => {
          const q = easeInOut((zs - 0.08) / 0.27);
          const fx = jp.x + (NIGHT_WORKER.x >= jp.x ? 7 : -7);
          const fy = jp.y - 16;
          const tx = NIGHT_WORKER.x - 5;
          const ty = NIGHT_WORKER.y - 17;
          const x = Math.round(lerp(fx, tx, q)) - 2;
          const y = Math.round(lerp(fy, ty, q) - Math.sin(q * Math.PI) * 5) - 3;
          // 5x4 bamboo-leaf parcel tied with cream twine
          const rows = ['..o..', '.ogo.', 'oGtgo', 'ooooo'];
          const pal: Record<string, string> = { o: '#161a24', g: '#6fa069', G: '#4b7a4f', t: '#eadcb8' };
          for (let r = 0; r < rows.length; r++) {
            for (let c = 0; c < 5; c++) {
              const col = pal[rows[r][c]];
              if (!col) continue;
              ctx.fillStyle = col;
              ctx.fillRect(x + c, y + r, 1, 1);
            }
          }
        },
      });
    }
    if (this.pedestrian.visible) items.push({ y: this.pedestrian.y, draw: () => this.drawNpc(ctx, this.pedestrian) });
    // Far background bystander wearing an inexpensive Santa hat
    items.push({
      y: this.bystander.y,
      draw: () => this.drawNpc(ctx, this.bystander, !this.reducedMotion && Math.floor(this.time * 0.8) % 3 === 0 ? -1 : 0),
    });
    for (const car of this.st.cars) {
      const cp = this.carPos(car);
      if (cp.x < -100 || cp.x > 740) continue;
      const img = car.kind === 'taxi' ? A.taxi : A.car;
      if (!img) continue;
      items.push({
        y: cp.y,
        draw: () => {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, 562, WORLD_H);
          ctx.clip();
          this.shadow(ctx, cp.x, cp.y - 2, Math.round(img.width * 0.42), 6, 0.38);
          ctx.drawImage(img, Math.round(cp.x - img.width / 2), Math.round(cp.y - img.height + 6));
          const stopped = car.speed < 20;
          drawCabLights(ctx, cp.x, cp.y, img.width, img.height, stopped, STREET_ROAD_CLIP_POLY, car.kind);
          if (stopped && car.kind === 'taxi') {
            // Soft winter tailpipe exhaust puff drifting gently while the NYC yellow cab waits
            drawSteam(ctx, cp.x + img.width / 2 - 3, cp.y - 11, this.time, {
              reducedMotion: this.reducedMotion,
              width: 5,
              height: 15,
              density: 2,
              tint: 'cool',
              alpha: 0.42,
              drift: 7,
              seed: 29,
            });
          }
          ctx.restore();
        },
      });
    }
    // Corner lamp post occluder + pedestrian signal head (icon + shape, never colour-only)
    items.push({
      y: 336,
      draw: () => {
        if (A.occStreetLamp) ctx.drawImage(A.occStreetLamp, 0, 0);
        drawPedSignal(ctx, 476, 247, this.signalState() === 'walk');
      },
    });
    this.drawHeroLight(ctx);
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();

    // Cold night grade, front snow, then accurate storefront glass glows & lamp halos AFTER grade
    applySceneGrade(ctx, 'street');
    this.snowLayer(ctx, 'front');
    drawStreetTopLights(ctx, STREET_LAMPS, { changfenLit: this.st.changfenLit, changfenPos: CHANGFEN_CART });
  }


  private doorLeafVector(): Vec2 {
    const B = this.bl();
    const phi = easeInOut(this.bd.doorAngle) * (Math.PI / 2) * 0.74;
    return {
      x: Math.cos(phi) * B.outerDoorWidth + Math.sin(phi) * -27,
      y: Math.cos(phi) * 2 + Math.sin(phi) * 15,
    };
  }

  private doorHandlePos(): Vec2 {
    const B = this.bl();
    const v = this.doorLeafVector();
    return {
      x: Math.round(B.outerDoorHinge.x + v.x * 0.86),
      y: Math.round(B.outerDoorHinge.y + v.y * 0.86 - B.outerDoorHeight * 0.3),
    };
  }

  private drawOuterDoorLeaf(ctx: CanvasRenderingContext2D): void {
    const B = this.bl();
    const hx = B.outerDoorHinge.x;
    const hy = B.outerDoorHinge.y;
    const H = B.outerDoorHeight;
    const W = B.outerDoorWidth;
    // Closed leaf lies along the facade; opening swings outward toward lower-left
    const lv = this.doorLeafVector();
    const vx = lv.x;
    const vy = lv.y;
    void W;
    const cols = Math.max(2, Math.ceil(Math.abs(vx)));
    for (let i = 0; i < cols; i++) {
      const t = (i + 0.5) / cols;
      const x = Math.round(hx + vx * t);
      const yb = Math.round(hy + vy * t);
      const yt = yb - H;
      const edge = i === 0 || i === cols - 1;
      const shade = this.bd.doorAngle > 0.5 ? 0.82 : 1;
      ctx.fillStyle = edge ? '#2a170d' : `rgb(${Math.round(110 * shade)}, ${Math.round(62 * shade)}, ${Math.round(36 * shade)})`;
      ctx.fillRect(x, yt, 1, H);
      if (!edge) {
        // Tall glass panel (warm vestibule light showing through)
        const g0 = yt + Math.round(H * 0.1);
        const g1 = yt + Math.round(H * 0.58);
        if (t > 0.18 && t < 0.82) {
          ctx.fillStyle = this.bd.doorAngle > 0.5 ? '#9fb2c8' : '#e9c98c';
          ctx.fillRect(x, g0, 1, g1 - g0);
          if (hash2(i, 3) < 0.25) {
            ctx.fillStyle = 'rgba(255,255,255,0.6)';
            ctx.fillRect(x, g0 + 3 + (i % 5), 1, 2);
          }
          ctx.fillStyle = '#3d2414';
          ctx.fillRect(x, g0 - 1, 1, 1);
          ctx.fillRect(x, g1, 1, 1);
        }
        // Lower raised panel
        if (t > 0.2 && t < 0.8) {
          ctx.fillStyle = '#5a3420';
          ctx.fillRect(x, yt + Math.round(H * 0.66), 1, 1);
          ctx.fillRect(x, yt + Math.round(H * 0.9), 1, 1);
        }
      }
    }
    // Brass handle near the free edge
    const hp = this.doorHandlePos();
    const kx = hp.x;
    const ky = hp.y - 2;
    ctx.fillStyle = '#e2bd62';
    ctx.fillRect(kx, ky, 1, 4);
    ctx.fillStyle = '#fff0b0';
    ctx.fillRect(kx, ky, 1, 1);
  }

  private renderBuilding(ctx: CanvasRenderingContext2D): void {
    const A = this.assets;
    const B = this.bl();
    if (A.isoBuildingEntrance) ctx.drawImage(A.isoBuildingEntrance, 0, 0);
    else {
      ctx.fillStyle = '#3a2420';
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // Vestibule dim & isometric floor light pools BEFORE characters
    this.snowLayer(ctx, 'back');
    drawBuildingFloorLights(ctx, this.bd.lightLevel, this.bd.doorAngle);

    // Inner vestibule door held open by the neighbor
    if (this.bd.innerDoor > 0.01) {
      const op = this.bd.innerDoor;
      for (let x = 505; x <= 545; x++) {
        const yt = Math.round(80 + (x - 505) * 0.46);
        ctx.fillStyle = `rgba(44, 30, 24, ${op})`;
        ctx.fillRect(x, yt, 1, 102);
        if (x > 512 && x < 540 && hash2(x, 7) < 0.5) {
          ctx.fillStyle = `rgba(232, 176, 104, ${0.35 * op})`;
          ctx.fillRect(x, yt + 30 + ((x * 3) % 20), 1, 6);
        }
      }
      // Leaf swung inward against the side wall (edge-on sliver)
      ctx.fillStyle = `rgba(122, 72, 40, ${op})`;
      const lx = Math.round(505 - 10 * op);
      ctx.fillRect(lx, 84, Math.max(1, Math.round(10 * op)), 98);
    }

    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    items.push({ y: this.player.y, draw: () => this.drawPlayer(ctx) });
    this.pushCompanionDrawItems(ctx, items, true);
    if (this.neighbor.visible) items.push({ y: this.neighbor.y, draw: () => this.drawNpc(ctx, this.neighbor) });
    items.push({ y: B.outerDoorHinge.y + 6, draw: () => this.drawOuterDoorLeaf(ctx) });
    this.drawHeroLight(ctx);
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();

    // Brick doorway jamb / pillar + right stoop handrail in front of walkers
    if (A.occBuildingDoorframe) ctx.drawImage(A.occBuildingDoorframe, 0, 0);

    // Light switch plate glows softly so it reads as interactive
    if (this.bd.lightOn) {
      ctx.fillStyle = '#ffe9b0';
      ctx.fillRect(B.lightSwitchPos.x, B.lightSwitchPos.y - 1, 1, 2);
    }

    // Falling snow outside only (the fx exclude list keeps flakes off the vestibule cutaway)
    applySceneGrade(ctx, 'building', { warmth: this.bd.lightLevel });
    this.snowLayer(ctx, 'front');
    drawBuildingTopLights(ctx, this.bd.lightLevel, this.bd.doorAngle);
  }

  // --- SantaCon block renderer ------------------------------------------------

  /** Clean depth occluders cut from the painted block: lamppost and curb-tree trunk only. */
  private ensureLastBlockOccluders(): { lamp: HTMLCanvasElement | null; tree: HTMLCanvasElement | null } {
    if (this.lbOcc) return this.lbOcc;
    const A = this.assets;
    const cut = (
      img: HTMLImageElement | null,
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      keep: (x: number, y: number, r: number, g: number, b: number, a: number) => boolean,
    ): HTMLCanvasElement | null => {
      if (!img) return null;
      try {
        const c = document.createElement('canvas');
        c.width = WORLD_W;
        c.height = WORLD_H;
        const g = c.getContext('2d');
        if (!g) return null;
        g.drawImage(img, 0, 0);
        const id = g.getImageData(0, 0, WORLD_W, WORLD_H);
        const d = id.data;
        for (let y = 0; y < WORLD_H; y++) {
          for (let x = 0; x < WORLD_W; x++) {
            const i = (y * WORLD_W + x) * 4;
            const inside = x >= x0 && x <= x1 && y >= y0 && y <= y1;
            if (!inside || d[i + 3] === 0 || !keep(x, y, d[i], d[i + 1], d[i + 2], d[i + 3])) d[i + 3] = 0;
          }
        }
        g.putImageData(id, 0, 0);
        return c;
      } catch {
        return null;
      }
    };
    const lum = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b;
    // Lamppost: the slim post column plus its bluish cast-iron base
    const lamp = cut(A.isoLastBlock, 147, 120, 161, 220, (x, y, r, g, b) => {
      if (x >= 151 && x <= 157 && y < 198) return true;
      return b >= r - 8 || lum(r, g, b) < 60;
    });
    // Curb tree: trunk + lower fork only (no copied pavement or brick behind it)
    const tree = cut(A.occBlockTree ?? A.isoLastBlock, 380, 224, 404, 313, (x, y, r, g, b) => {
      const l = lum(r, g, b);
      const halfW = y < 250 ? 10 : 6;
      if (Math.abs(x - 392) > halfW) return false;
      if (r > b + 6 && l < 130) return true; // bark
      return l > 205 && y < 300; // snow caught on the trunk
    });
    this.lbOcc = { lamp, tree };
    return this.lbOcc;
  }

  private drawSanta(ctx: CanvasRenderingContext2D, s: Santa): void {
    const n = s.n;
    if (n.avatar) {
      this.drawNpcAvatar(ctx, n);
      return;
    }
    const img = this.npcImg(n);
    if (!img) return;
    const lb = this.lb;
    const wantLeft = n.dir === 'SW' || n.dir === 'NW';
    const mirror = wantLeft !== n.nativeFacesLeft;
    this.drawCharacter(ctx, this.npcKey(n), img, n.x, n.y, { mirror, moving: n.moving, animPx: n.anim, phase: s.phase });
    const dy = 0;
    // Crimson hat back on the hatless Santa's head
    if (n.sprite === 'santaHatless' && lb.hatOnHead && this.assets.santaHat) {
      const h = this.assets.santaHat;
      const hx = Math.round(n.x) - Math.round(img.width / 2) + (mirror ? 3 : 1);
      const hy = Math.round(n.y) - img.height - 6 + Math.round(dy);
      ctx.save();
      if (mirror) {
        ctx.translate(hx + h.width, hy);
        ctx.scale(-1, 1);
        ctx.drawImage(h, 0, 0);
      } else {
        ctx.drawImage(h, hx, hy);
      }
      ctx.restore();
    }
  }

  private renderLastBlock(ctx: CanvasRenderingContext2D): void {
    const A = this.assets;
    const lb = this.lb;
    if (A.isoLastBlock) ctx.drawImage(A.isoLastBlock, 0, 0);
    else {
      ctx.fillStyle = '#2a2030';
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }
    const occ = this.ensureLastBlockOccluders();
    this.snowLayer(ctx, 'back');
    // Geometry-clipped sidewalk & stoop floor light pools BEFORE characters
    drawLastBlockFloorLights(ctx);

    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    items.push({ y: this.player.y, draw: () => this.drawPlayer(ctx) });
    this.pushCompanionDrawItems(ctx, items, true);
    for (const s of this.santas) items.push({ y: s.n.y, draw: () => this.drawSanta(ctx, s) });
    if (!lb.hatReturned && lb.hatFlyT < 0 && A.santaHat) {
      const h = A.santaHat;
      items.push({
        y: LB_HAT.y - 3,
        draw: () => {
          this.shadow(ctx, LB_HAT.x, LB_HAT.y - 1, 8, 2, 0.3);
          ctx.drawImage(h, Math.round(LB_HAT.x - h.width / 2), Math.round(LB_HAT.y - h.height + 2));
        },
      });
    }
    if (occ.lamp) items.push({ y: LB_LAMP.y, draw: () => ctx.drawImage(occ.lamp!, 0, 0) });
    if (occ.tree) items.push({ y: LB_TREE.y, draw: () => ctx.drawImage(occ.tree!, 0, 0) });
    this.drawHeroLight(ctx);
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();

    // Hat arcing back to its owner
    if (lb.hatFlyT >= 0 && A.santaHat) {
      const owner = this.hatlessSanta();
      if (owner) {
        const q = easeInOut(lb.hatFlyT / 0.5);
        const ox = LB_HAT.x;
        const oy = LB_HAT.y - 8;
        const tx = owner.n.x;
        const ty = owner.n.y - 56;
        const x = lerp(ox, tx, q);
        const y = lerp(oy, ty, q) - Math.sin(q * Math.PI) * 18;
        const h = A.santaHat;
        ctx.drawImage(h, Math.round(x - h.width / 2), Math.round(y - h.height / 2));
      }
    }

    applySceneGrade(ctx, 'last_block');
    this.snowLayer(ctx, 'front');
    drawLastBlockTopLights(ctx, this.time, this.reducedMotion);
  }

  /**
   * The family at the table: they eat, and they listen to him (a small head turn his
   * way). A loose 7 s loop with per-person offsets so they never move in unison.
   */
  private familyClip(offset: number): string {
    const t = this.ap.dinnerT >= 0 ? this.ap.dinnerT : this.sceneTime;
    if (this.ap.dinnerT < 0) return 'idle';
    // While he's served, takes his first mouthful, and sighs in relief, they watch him warmly
    if (this.ap.dinnerT < 3.5) return 'listen';
    const c = (t + offset) % 7;
    if (c < 2.6) return 'eat';
    if (c < 3.8) return 'idle';
    if (c < 5.8) return 'listen';
    return 'idle';
  }

  /**
   * While he is still in the hallway beyond the front door, Jacky is only visible through the
   * open doorway (never painted over the closed door or the wall around it).
   */
  private drawPlayerThroughDoor(ctx: CanvasRenderingContext2D): void {
    const ap = this.ap;
    const inHall = this.apartmentPhase === 'door' && ap.greetT >= 0 && ap.greetT < G_STEP + 0.8;
    if (!inHall) {
      this.drawPlayer(ctx);
      return;
    }
    const op = easeInOut(ap.insideDoor);
    if (op < 0.04) return; // door still shut: he is outside in the hallway
    const wallBot = (x: number) => 232 - (x - 196) * 0.5; // foot of the back-left wall
    const top = (x: number) => 160 - (x - 196) * 0.47; // head of the door opening
    ctx.save();
    ctx.beginPath();
    // the doorway opening...
    ctx.moveTo(197, top(197));
    ctx.lineTo(226, top(226));
    ctx.lineTo(226, wallBot(226) + 1);
    // ...plus the room floor in front of the wall
    ctx.lineTo(WORLD_W, wallBot(WORLD_W) + 1);
    ctx.lineTo(WORLD_W, WORLD_H);
    ctx.lineTo(0, WORLD_H);
    ctx.lineTo(0, wallBot(0) + 1);
    ctx.lineTo(197, wallBot(197) + 1);
    ctx.closePath();
    ctx.clip();
    this.drawPlayer(ctx);
    ctx.restore();
  }

  private renderInterior(ctx: CanvasRenderingContext2D): void {
    const A = this.assets;
    const L = A.apartmentLayout;
    const ap = this.ap;
    const dinnerWarmth = ap.dinnerT >= 0 ? clamp(0.38 + (ap.dinnerT / 3.5) * 0.62, 0.38, 1) : 0.38;
    if (A.isoApartment) ctx.drawImage(A.isoApartment, 0, 0);

    drawSnowField(ctx, this.windowSnow, this.time, { layer: 'all', reducedMotion: this.reducedMotion, clip: L.windowRect });
    this.snowLayer(ctx, 'back');
    // Gentle simmering soup steam above the stove pot
    drawSteam(ctx, L.stovePot.x, L.stovePot.y, this.time, { reducedMotion: this.reducedMotion, width: 5, height: 22, density: 2, alpha: 0.52, seed: 11 });
    // Chopsticks in a cup on the counter; a ticket stub and a child's drawing on the fridge
    drawApartmentTributes(ctx, this.time, this.reducedMotion);

    // Open front door (until he changes into slippers) showing the dim hallway
    if (ap.insideDoor > 0.01) {
      const op = easeInOut(ap.insideDoor);
      for (let x = 197; x <= 225; x++) {
        const top = Math.round(160 - (x - 196) * 0.47);
        const bot = Math.round(232 - (x - 196) * 0.5);
        ctx.fillStyle = `rgba(36, 28, 30, ${op})`;
        ctx.fillRect(x, top, 1, bot - top);
        if (hash2(x, 11) < 0.3) {
          ctx.fillStyle = `rgba(110, 86, 68, ${0.5 * op})`;
          ctx.fillRect(x, top + 10 + ((x * 7) % 30), 1, 4);
        }
      }
      // Leaf swung into the room along the front edge
      const ang = op;
      const len = Math.round(26 * ang);
      for (let i = 0; i <= len; i++) {
        const x = 197 + i;
        const yb = Math.round(232 + i * 0.5);
        ctx.fillStyle = i === 0 || i === len ? '#3a2014' : '#7a4a2a';
        ctx.fillRect(x, yb - 70, 1, 70);
        if (i > 3 && i < len - 3 && i % 6 === 0) {
          ctx.fillStyle = '#5e3820';
          ctx.fillRect(x, yb - 60, 1, 22);
          ctx.fillRect(x, yb - 30, 1, 20);
        }
      }
    }

    // Coat & red scarf hung on the peg
    if (ap.coatHung) {
      const cx = Math.round(L.coatHook.x + 5);
      const cy = Math.round(L.coatHook.y - 4);
      ctx.fillStyle = 'rgba(20, 16, 14, 0.24)';
      ctx.fillRect(cx + 1, cy + 2, 9, 22);
      ctx.fillStyle = '#18202c';
      ctx.fillRect(cx, cy, 9, 23);
      ctx.fillRect(cx - 1, cy + 3, 11, 18);
      ctx.fillStyle = '#33455c';
      ctx.fillRect(cx + 1, cy + 1, 7, 21);
      ctx.fillRect(cx, cy + 4, 9, 16);
      ctx.fillStyle = '#273548';
      ctx.fillRect(cx + 1, cy + 8, 7, 1);
      ctx.fillRect(cx + 1, cy + 13, 7, 1);
      ctx.fillRect(cx + 1, cy + 18, 7, 1);
      ctx.fillStyle = '#9c433c';
      ctx.fillRect(cx + 3, cy + 2, 3, 12);
      ctx.fillStyle = '#b9594f';
      ctx.fillRect(cx + 4, cy + 3, 1, 10);
    }

    // Slippers nudged onto the entry mat by the child
    if (!ap.slippersOn && A.slippers) {
      const sp = this.slipperSpot();
      const q = easeOutCubic(ap.slippersOut);
      const from = this.greetSpot('child');
      const sx = Math.round(lerp(from.x - 4, sp.x, q));
      const sy = Math.round(lerp(from.y + 1, sp.y, q));
      // (prop_slippers is drawn turned toward the door, toes into the room)
      ctx.drawImage(A.slippers, sx - 8, sy - 6);
    }
    // Snow brushed off his coat lands on the mat
    if (ap.snowOnMat > 0.01) {
      for (let i = 0; i < 30; i++) {
        if (hash2(i, 41) > ap.snowOnMat) continue;
        const x = L.door.x + 2 + Math.round(hash2(i, 5) * 18);
        const y = L.door.y + 4 + Math.round(hash2(i, 9) * 6);
        ctx.fillStyle = hash2(i, 2) < 0.5 ? '#f4f8ff' : '#d8e2f0';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    if (ap.slippersOn) {
      // His outdoor boots left neatly on the mat
      if (A.boots) {
        const bm = L.bootsOnMat ?? { x: L.door.x + 7, y: L.door.y + 3 };
        ctx.drawImage(A.boots, Math.round(bm.x), Math.round(bm.y));
      } else {
        ctx.fillStyle = '#2a2220';
        ctx.fillRect(L.door.x + 8, L.door.y + 5, 4, 3);
        ctx.fillRect(L.door.x + 14, L.door.y + 6, 4, 3);
      }
    }

    // Warm isometric apartment floor & doorway threshold spill BEFORE figures
    drawApartmentFloorLights(ctx, dinnerWarmth, ap.insideDoor);

    type Item = { y: number; draw: () => void };
    const back: Item[] = [];
    const front: Item[] = [];
    const split = L.tableCenter.y + 14;
    const leftCut = L.seatMother.x - 24;
    const shiftX = -Math.round(ap.partnerShift * 2);

    const pushNpc = (n: Npc) => {
      if (!n.visible) return;
      // The child bounces eagerly on their toes while greeting him at the door
      const bob = n === this.child && this.apartmentPhase === 'door' && !this.reducedMotion && Math.floor(this.time * 5) % 2 === 0 ? -1 : 0;
      const phase = n === this.child ? 1.7 : 0.4;
      const it: Item = {
        y: n.y,
        draw: () => {
          if (n.seated) {
            this.drawCharacter(ctx, this.npcKey(n), this.npcImg(n), n.x + (n === this.partner ? shiftX : 0), n.y, {
              shadow: false,
              clip: this.familyClip(n === this.child ? 2.3 : 0),
              phase,
            });
          } else {
            this.drawNpc(ctx, n, bob);
          }
        },
      };
      if (n.seated || n.y < split || n.x < leftCut) back.push(it);
      else front.push(it);
    };
    pushNpc(this.partner);
    pushNpc(this.child);
    const p = this.player;
    const playerBack = !p.seated && (p.y < split || p.x < leftCut);
    if (playerBack) back.push({ y: p.y, draw: () => this.drawPlayerThroughDoor(ctx) });
    back.sort((a, b) => a.y - b.y);
    for (const it of back) it.draw();

    // Family member's hand reaching warmly for the mandarin bag at the door
    const par = this.partner;
    if (par.visible && ap.greetT >= 0 && this.apartmentPhase === 'door') {
      const k = ap.greetT;
      const reach = ap.bagGiven ? clamp(1 - (k - G_BAG) / 0.35, 0, 1) : clamp((k - (G_GREET + 0.05)) / 0.7, 0, 1);
      if (reach > 0.02) {
        const ax = par.x - 6;
        const ay = par.y - 33;
        const tx = Math.round(p.x) + 13;
        const ty = Math.round(p.y) - 27;
        const len = Math.max(1, Math.hypot(tx - ax, ty - ay));
        const n = Math.max(1, Math.round(len * easeOutCubic(reach)));
        for (let i = 0; i <= n; i++) {
          const x = Math.round(ax + ((tx - ax) * i) / len);
          const y = Math.round(ay + ((ty - ay) * i) / len);
          ctx.fillStyle = '#2a2420';
          ctx.fillRect(x - 1, y, 1, 2);
          ctx.fillStyle = i >= n - 2 ? '#eab996' : '#93a67c';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }

    if (A.occAptTable) ctx.drawImage(A.occAptTable, 0, 0);

    // Table: family bowls, mandarin bag + peeled mandarin, his bowl sliding closer
    const drawBowl = (x: number, y: number, phase: number, blow = 0) => {
      if (!A.bowl) return;
      ctx.drawImage(A.bowl, Math.round(x - 8), Math.round(y - 6), 16, 13);
      drawSteam(ctx, x, y - 6, this.time, { reducedMotion: this.reducedMotion, width: 5, height: 18, density: 2, alpha: 0.56, seed: Math.round(phase * 10) + 1, blowDx: blow });
    };
    drawBowl(L.bowlPartner.x, L.bowlPartner.y, 0.5);
    drawBowl(L.bowlChild.x, L.bowlChild.y, 1.2);
    if (ap.bagOnTable && A.bagClosed) {
      // The adult set the groceries down on the spare chair: it is never an empty seat
      const at = L.bagOnChair ?? SPARE_CHAIR_SEAT;
      ctx.drawImage(A.bagClosed, Math.round(at.x - 8), Math.round(at.y - 22));
    }
    if (ap.peeled > 0.05 && A.peeledMandarin) {
      ctx.save();
      ctx.globalAlpha = clamp(ap.peeled * 2, 0, 1);
      const pm = L.peeledOnTable ?? { x: L.bowlChild.x + 6, y: L.bowlChild.y + 2 };
      ctx.drawImage(A.peeledMandarin, Math.round(pm.x), Math.round(pm.y));
      ctx.restore();
    }
    if (ap.dinnerT >= 0 && ap.dinnerT < 1.35) {
      const q = this.bowlSlideT();
      const bx = lerp(L.bowlPartner.x + 6, L.bowlCook.x, q);
      const by = lerp(L.bowlPartner.y + 9, L.bowlCook.y, q);
      const blowing = this.dinnerStage() === 3 ? -1 : 0;
      drawBowl(bx, by, 0, blowing);
      // Chopsticks arrive from the side
      const ct = clamp((ap.dinnerT - 0.9) / 0.4, 0, 1);
      if (ct > 0) {
        const e = easeOutCubic(ct);
        const cx = Math.round(lerp(L.bowlChild.x + 14, L.bowlCook.x + 2, e));
        const cy = Math.round(lerp(L.bowlChild.y + 4, L.bowlCook.y + 2, e));
        const lifted = this.dinnerStage() >= 4 && this.dinnerStage() !== 5 ? 0 : 0;
        ctx.fillStyle = '#5a3a22';
        ctx.fillRect(cx - 6, cy - lifted, 12, 1);
        ctx.fillRect(cx - 5, cy + 2 - lifted, 12, 1);
        ctx.fillStyle = '#8a5c36';
        ctx.fillRect(cx - 6, cy - lifted, 3, 1);
      }
    }

    // Pull-out wooden chair (front-right) with Jacky seated on it
    const c = this.chairPos();
    front.push({
      y: p.seated ? L.cookSeated.y : c.y + 14,
      draw: () => {
        if (A.chairFr) {
          this.shadow(ctx, c.x, c.y + 18, 12, 4, 0.28);
          ctx.drawImage(A.chairFr, Math.round(c.x - A.chairFr.width / 2), Math.round(c.y - A.chairFr.height / 2));
        }
        if (p.seated) this.drawPlayer(ctx);
      },
    });
    if (!playerBack && !p.seated) front.push({ y: p.y, draw: () => this.drawPlayerThroughDoor(ctx) });
    front.sort((a, b) => a.y - b.y);
    for (const it of front) it.draw();

    // Snow drifting outside the cutaway (fx exclude list keeps it off the room)
    applySceneGrade(ctx, 'apartment');
    // Neighbors' windows warm one by one around the cutaway as dinner begins (lamplight is drawn
    // over the night grade, like the street's shop windows, so it stays warm amber)
    const walkerCount = this.companionMode ? Math.max(12, this.pastWalkers.length + this.remoteWalkers.size + 1) : 12;
    const dinnerProgress = ap.dinnerT >= 0 ? clamp(ap.dinnerT / 6.5, 0, 1) : 0;
    drawNeighborWindows(ctx, walkerCount, dinnerProgress, this.time, this.reducedMotion);
    drawApartmentWarmthLights(ctx, dinnerWarmth, this.time, this.reducedMotion);
    this.snowLayer(ctx, 'front');
  }
}

interface PlaqueLine {
  text: string;
  font: string;
  color: string;
  tracking?: number;
}

function drawTrackedText(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, tracking: number): void {
  const chars = Array.from(text);
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, chars.length - 1);
  let x = cx - total / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + tracking;
  }
}

function trackedWidth(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  const chars = Array.from(text);
  return chars.reduce((a, c) => a + ctx.measureText(c).width, 0) + tracking * Math.max(0, chars.length - 1);
}

/**
 * Chinese ink-lacquer plaque (same language as the dialogue box): deep ink panel, gold double
 * rule, gold corner brackets, centered lines; optional vermilion seal and a small pointer below.
 * (cx, bottom) is the bottom-centre of the plaque (or of the pointer tip when `pointer`).
 */
function drawInkPlaque(
  ctx: CanvasRenderingContext2D,
  cx: number,
  bottom: number,
  alpha: number,
  lines: PlaqueLine[],
  o: { seal?: string; pointer?: boolean; padX?: number; padY?: number; gap?: number; subtle?: boolean } = {},
): void {
  const padX = o.padX ?? 40;
  const padY = o.padY ?? 18;
  const gap = o.gap ?? 8;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textBaseline = 'alphabetic';
  const metrics = lines.map((l) => {
    ctx.font = l.font;
    const m = ctx.measureText('国Hg');
    const asc = m.actualBoundingBoxAscent || 30;
    const desc = m.actualBoundingBoxDescent || 8;
    return { w: trackedWidth(ctx, l.text, l.tracking ?? 0), asc, desc };
  });
  const contentW = Math.max(...metrics.map((m) => m.w));
  const contentH = metrics.reduce((a, m) => a + m.asc + m.desc, 0) + gap * (lines.length - 1);
  const w = Math.round(contentW + padX * 2);
  const h = Math.round(contentH + padY * 2);
  const ptr = o.pointer ? 12 : 0;
  const x0 = Math.round(cx - w / 2);
  const y0 = Math.round(bottom - ptr - h);

  // soft drop shadow + ink lacquer panel
  ctx.shadowColor = 'rgba(4, 6, 12, 0.6)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
  g.addColorStop(0, o.subtle ? 'rgba(22, 20, 30, 0.72)' : 'rgba(26, 24, 34, 0.94)');
  g.addColorStop(1, o.subtle ? 'rgba(12, 12, 20, 0.76)' : 'rgba(12, 12, 20, 0.95)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x0, y0, w, h, 6);
  ctx.fill();
  if (ptr) {
    ctx.beginPath();
    ctx.moveTo(cx - 11, y0 + h - 1);
    ctx.lineTo(cx + 11, y0 + h - 1);
    ctx.lineTo(cx, y0 + h + ptr);
    ctx.closePath();
    ctx.fill();
  }
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  // warm top sheen
  const sheen = ctx.createRadialGradient(cx, y0, 4, cx, y0, w * 0.6);
  sheen.addColorStop(0, 'rgba(243, 189, 105, 0.14)');
  sheen.addColorStop(1, 'rgba(243, 189, 105, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x0, y0, w, h);

  // gold double rule
  ctx.strokeStyle = o.subtle ? 'rgba(232, 194, 122, 0.6)' : 'rgba(232, 194, 122, 0.85)';
  ctx.lineWidth = o.subtle ? 1.25 : 2;
  ctx.beginPath();
  ctx.roundRect(x0 + 1, y0 + 1, w - 2, h - 2, 5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232, 194, 122, 0.32)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x0 + 7.5, y0 + 7.5, w - 15, h - 15);
  // corner brackets
  ctx.strokeStyle = o.subtle ? 'rgba(232, 194, 122, 0.85)' : '#e8c27a';
  ctx.lineWidth = o.subtle ? 1.5 : 2.5;
  const L = Math.min(o.subtle ? 10 : 18, h * 0.28);
  const k = 4;
  const corners: Array<[number, number, number, number]> = [
    [x0 + k, y0 + k, 1, 1],
    [x0 + w - k, y0 + k, -1, 1],
    [x0 + k, y0 + h - k, 1, -1],
    [x0 + w - k, y0 + h - k, -1, -1],
  ];
  for (const [px, py, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(px, py + sy * L);
    ctx.lineTo(px, py);
    ctx.lineTo(px + sx * L, py);
    ctx.stroke();
  }

  // centered lines
  let y = y0 + padY;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const m = metrics[i];
    y += m.asc;
    ctx.font = l.font;
    ctx.fillStyle = l.color;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    drawTrackedText(ctx, l.text, cx, y, l.tracking ?? 0);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    y += m.desc + gap;
  }

  // vermilion seal, pressed slightly over the right edge
  if (o.seal) {
    const chars = Array.from(o.seal);
    const ss = Math.round(Math.min(h * (o.subtle ? 0.5 : 0.62), 64));
    const sx0 = x0 + w - Math.round(ss * 0.55);
    const sy0 = y0 + Math.round((h - ss) / 2);
    ctx.save();
    ctx.translate(sx0 + ss / 2, sy0 + ss / 2);
    ctx.rotate(-0.06);
    ctx.fillStyle = o.subtle ? 'rgba(170, 44, 36, 0.86)' : 'rgba(178, 42, 34, 0.95)';
    ctx.beginPath();
    ctx.roundRect(-ss / 2, -ss / 2, ss, ss, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 228, 210, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-ss / 2 + 4, -ss / 2 + 4, ss - 8, ss - 8);
    ctx.fillStyle = '#fff1e4';
    const fs = Math.round((ss - 14) / Math.max(1, chars.length));
    ctx.font = `${o.subtle ? 400 : 600} ${fs}px "TWH Serif", "Noto Serif SC", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], 0, -((chars.length - 1) * fs) / 2 + i * fs + 1);
    }
    ctx.restore();
  }
  ctx.restore();
}
