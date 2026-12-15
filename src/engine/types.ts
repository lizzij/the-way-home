/**
 * The Way Home / 回家的路 (v0.8) shared engine types.
 */

export type SceneId = 'title' | 'subway_platform' | 'street' | 'last_block' | 'building' | 'apartment';

/** Short context verbs (identical union to `VerbKey` in i18n/strings.ts). */
export type ContextVerbKey =
  | 'hold'
  | 'release'
  | 'light'
  | 'keys'
  | 'hang'
  | 'slippers'
  | 'pull'
  | 'sit'
  | 'pet'
  | 'return'
  | 'enter'
  | 'exit'
  | 'catch'
  | 'makeRoom'
  | 'crosswalk'
  | 'brushSnow'
  | 'umbrella'
  | 'wave';

export type Species =
  | 'human'
  | 'cat'
  | 'rat'
  | 'pigeon'
  | 'shiba'
  | 'raccoon'
  | 'fox'
  | 'panda'
  | 'redpanda'
  | 'bunny'
  | 'bear'
  | 'owl'
  | 'duck'
  | 'frog'
  | 'capybara'
  | 'robot'
  | 'tinbot'
  | 'snowman'
  | 'dog'
  | 'bird'
  | 'octopus'
  | 'anteater'
  | 'croc'
  | 'cow'
  | 'squirrel';
export type SkinTone = 'porcelain' | 'warm' | 'olive' | 'golden' | 'chestnut' | 'deep';
export type HairStyle = 'short' | 'bob' | 'long' | 'ponytail' | 'bun' | 'afro' | 'braids' | 'curly' | 'bald' | 'hijab';
export type HairColor = 'ink' | 'espresso' | 'chestnut' | 'auburn' | 'honey' | 'silver' | 'rose';
export type FacialHair = 'none' | 'stubble' | 'beard' | 'mustache';
export type HumanBuild = 'child' | 'youth' | 'adult' | 'elder';
export type OutfitStyle = 'coat' | 'long_coat' | 'puffer';
export type CoatColor = 'natural' | 'navy' | 'pine' | 'camel' | 'ochre' | 'burgundy' | 'plum' | 'charcoal' | 'snow';
export type ScarfColor = 'none' | 'cream' | 'gold' | 'red' | 'sage' | 'sky';
export type HatStyle = 'none' | 'beanie' | 'santa' | 'earmuffs' | 'beret' | 'ushanka' | 'turban' | 'kippah' | 'crown' | 'halo';
export type AccessoryStyle = 'none' | 'glasses' | 'shades' | 'blush' | 'headphones' | 'backpack' | 'cane' | 'flower';
export type CarryItem = 'none' | 'umbrella' | 'coffee' | 'lantern' | 'pizza' | 'mandarin' | 'sparkler' | 'boba' | 'chrysanthemum' | 'zongzi';
export type WishKey = 'safe_home' | 'warm_noodles' | 'walk_together' | 'cold_night';
export type EmoteKey = 'nod' | 'wave' | 'cold' | 'safe';

export interface AvatarConfig {
  species: Species;
  skin: SkinTone;
  hair: HairStyle;
  hairColor: HairColor;
  facialHair: FacialHair;
  build: HumanBuild;
  outfit: OutfitStyle;
  coat: CoatColor;
  scarf: ScarfColor;
  hat: HatStyle;
  accessory: AccessoryStyle;
  carry: CarryItem;
}

export interface WalkerProfile {
  name: string;
  avatar: AvatarConfig;
  wish: WishKey;
}

export interface LedgerEntry {
  id: string;
  name: string;
  avatar: AvatarConfig;
  wish: WishKey;
  completedAt: string;
}

export interface LedgerSummary {
  totalWalks: number;
  recent: LedgerEntry[];
}

export interface RemoteWalker {
  id: string;
  name: string;
  avatar: AvatarConfig;
  wish: WishKey;
  x: number;
  y: number;
  dir: IsoDir;
  moving: boolean;
  umbrellaOpen: boolean;
  holdingDoor: boolean;
  emote: EmoteKey | null;
}

export interface SharedJackyState {
  x: number;
  y: number;
  dir: IsoDir;
  moving: boolean;
  nodTimer: number;
  tension: number;
  coatSnow: number;
  hasMandarinBag: boolean;
  shelteredByUmbrella: boolean;
  stage: string;
}

export interface SharedWorldState {
  mandarinRolled: boolean;
  mandarinReturned: boolean;
  mandarinReturnedBy: string | null;
  mandarinPos: Vec2;
  subwayMadeRoom: boolean;
  subwayMadeRoomBy: string | null;
  crosswalkPressed: boolean;
  crosswalkPressedBy: string | null;
  crosswalkForceWalkAt: number;
  signal: 'wait' | 'walk';
  snowBrushed: boolean;
  snowBrushedBy: string | null;
  catPetted: boolean;
  catPettedBy: string | null;
  hatReturned: boolean;
  hatReturnedBy: string | null;
  blockLaneOpened: boolean;
  blockLaneOpenedBy: string | null;
  doorHolders: string[];
  outerDoorOpen: number;
  doorHeldForJacky: boolean;
  doorHeldBy: string | null;
  lightOn: boolean;
  lightBy: string | null;
  wavedGoodbye: boolean;
  wavedGoodbyeBy: string[];
  jackyEnteredBuilding: boolean;
  dinnerStartedAt: number;
}

export interface RoomSnapshot {
  roomCode: string;
  scene: SceneId;
  sceneTime: number;
  time: number;
  jacky: SharedJackyState;
  world: SharedWorldState;
  players: RemoteWalker[];
  pastWalkers: LedgerEntry[];
}

export interface RoomEvent {
  kind: string;
  actorId?: string;
  actorName?: string;
  emote?: EmoteKey;
  held?: boolean;
  lightOn?: boolean;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The single nearby context action offered to the player. */
export interface ContextAction {
  id: string;
  verbKey: ContextVerbKey;
  worldPos: Vec2;
  holdable: boolean;
  active: boolean;
}

export interface SubtitleState {
  speaker: string;
  text: string;
  translation?: string;
  until: number; // engine clock seconds
}

export interface DiscoveryToast {
  text: string;
  until: number; // engine clock seconds
}

export type CaptureShot = 1 | 2 | 3 | 4 | 5 | 6;

export type FootSurface = 'tile' | 'pavement' | 'snow' | 'wood' | 'slipper';

export type IsoDir = 'SE' | 'SW' | 'NE' | 'NW';

/**
 * Structural sound contract used by the engine. Every method is optional so the
 * engine never breaks if a sound effect is missing; `SoundEngine` satisfies it.
 */
export interface EngineSound {
  start?(): void;
  setScene?(scene: string): void;
  setIndoorMuffled?(muffled: boolean): void;
  setDinnerWarmth?(level: number): void;
  playTrainDepart?(): void;
  playFootstep?(surface: FootSurface): void;
  playDoorLatch?(): void;
  playDoorSwing?(): void;
  playSwitchClick?(): void;
  playKeysReach?(): void;
  playSnowBrush?(): void;
  playCeramicBowl?(): void;
  playChopsticks?(): void;
  playPaperRustle?(): void;
  playChairMove?(): void;
  playCatPurr?(): void;
  playWalkChime?(): void;
  playCarBrake?(): void;
  playDoorGreeting?(): void;
  playSoftBlow?(): void;
  playSoftPop?(): void;
  playRatSqueak?(): void;
  playQuietHum?(): void;
  playZongziHandover?(): void;
  playSantaCheer?(): void;
  setLastBlockMix?(santaLevel?: number, doorProx?: number): void;
  /** 0 closed .. 1 open: how much outdoor sound comes through the door being held / opened. */
  setDoorOpenness?(open01: number): void;
}

/** Plain JSON snapshot for QA automation (`window.__theWayHome.getState()`). */
export interface EngineStateSnapshot {
  scene: SceneId;
  apartmentPhase: 'door' | 'inside';
  time: number;
  sceneTime: number;
  frame: number;
  capture: boolean;
  captureShot: number;
  paused: boolean;
  player: {
    x: number;
    y: number;
    dir: IsoDir;
    moving: boolean;
    outfit: 'coat' | 'indoor';
    seated: boolean;
    tension: number;
    holdingDoor: boolean;
  };
  hasMandarinBag: boolean;
  coatSnow: number;
  footprints: number;
  surface: FootSurface;
  contextAction: ContextAction | null;
  doorToggleMode: boolean;
  destination: Vec2 | null;
  subway: { trainGone: boolean; suitcaseBlocking: boolean; messageVisible: boolean };
  street: { signal: 'wait' | 'walk'; catPetted: boolean; onCrosswalk: boolean };
  lastBlock: { hatReturned: boolean; hatOnHead: boolean; santas: number; madeRoom: number; walkersAtStoop: number };
  building: {
    outerDoorOpen: number;
    neighborState: string;
    neighborThroughDoor: boolean;
    heldForNeighbor: boolean;
    lightOn: boolean;
  };
  apartment: {
    doorOpen: number;
    greeted: boolean;
    coatHung: boolean;
    slippersOn: boolean;
    chairPulled: boolean;
    seated: boolean;
    bowlServed: number;
    dinnerStage: number;
    indoorMuffled: boolean;
  };
  dinnerReached: boolean;
  transitioning: boolean;
}
