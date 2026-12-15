import './styles.css';
import {
  COAT_PALETTES,
  renderAvatarPreview,
  renderItemIcon,
  renderSpeciesPortrait,
  SCARF_PALETTES,
} from './art/avatarRenderer';
import {
  HAIR_PALETTES,
  renderBuildTileIcon,
  renderFacialHairTileIcon,
  renderHairTileIcon,
  renderOutfitTileIcon,
  SKIN_PALETTES,
} from './art/humanSprites';
import { SoundEngine } from './audio/soundEngine';
import { createEmptyAssets, loadPixelAssets, type PixelAssets } from './engine/assetLoader';
import { type CompanionHooks, type EngineCallbacks, GameEngine } from './engine/gameEngine';
import type {
  AccessoryStyle,
  AvatarConfig,
  CarryItem,
  CoatColor,
  EmoteKey,
  FacialHair,
  HairColor,
  HairStyle,
  HatStyle,
  HumanBuild,
  LedgerSummary,
  OutfitStyle,
  ScarfColor,
  SkinTone,
  Species,
  WalkerProfile,
  WishKey,
} from './engine/types';
import { type Lang, type VerbKey, STRINGS } from './i18n/strings';
import { fetchCommunityLedger, MultiplayerClient, recordLocalLedgerWalk } from './net/mpClient';

type EngineAction = Parameters<NonNullable<EngineCallbacks['onContextActionChange']>>[0];
type CaptureShot = 1 | 2 | 3 | 4 | 5 | 6;
type HoldSource = 'key' | 'pill';
type StudioTab = 'human' | 'animal';

interface Settings {
  lang: Lang;
  captions: boolean;
  reducedMotion: boolean;
  doorToggle: boolean;
  muted: boolean;
}

const SETTINGS_KEY = 'theWayHome.settings.v1';
const PROFILE_KEY = 'theWayHome.profile.v1';
/** Below this stage width the action pill docks bottom-center instead of floating in-world. */
const NARROW_PILL_DOCK_PX = 600;
/** Jacky's sprite height in world px (studio_64 ~56px plus a little headroom). */
const JACKY_HEIGHT_WORLD = 62;

const HUMAN_SPECIES: Species = 'human';
const ANIMAL_SPECIES: Species[] = [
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
];
const ALL_SPECIES: Species[] = [HUMAN_SPECIES, ...ANIMAL_SPECIES];
const ALL_SKINS: SkinTone[] = ['porcelain', 'warm', 'olive', 'golden', 'chestnut', 'deep'];
const ALL_HAIRS: HairStyle[] = ['short', 'bob', 'long', 'ponytail', 'bun', 'afro', 'braids', 'curly', 'bald', 'hijab'];
const ALL_HAIR_COLORS: HairColor[] = ['ink', 'espresso', 'chestnut', 'auburn', 'honey', 'silver', 'rose'];
const ALL_FACIAL: FacialHair[] = ['none', 'stubble', 'beard', 'mustache'];
const ALL_BUILDS: HumanBuild[] = ['child', 'youth', 'adult', 'elder'];
const ALL_OUTFITS: OutfitStyle[] = ['coat', 'long_coat', 'puffer'];
const ALL_COATS: CoatColor[] = ['natural', 'navy', 'pine', 'camel', 'ochre', 'burgundy', 'plum', 'charcoal', 'snow'];
const ALL_SCARVES: ScarfColor[] = ['none', 'cream', 'gold', 'red', 'sage', 'sky'];
const ALL_HATS: HatStyle[] = [
  'none',
  'beanie',
  'santa',
  'earmuffs',
  'beret',
  'ushanka',
  'turban',
  'kippah',
  'crown',
  'halo',
];
const ALL_ACCESSORIES: AccessoryStyle[] = [
  'none',
  'glasses',
  'shades',
  'blush',
  'headphones',
  'backpack',
  'cane',
  'flower',
];
const ALL_CARRIES: CarryItem[] = [
  'none',
  'umbrella',
  'coffee',
  'lantern',
  'pizza',
  'mandarin',
  'sparkler',
  'boba',
  'chrysanthemum',
  'zongzi',
];

const ACTION_ICONS: Partial<Record<VerbKey, string>> = {
  catch: '<svg viewBox="0 0 18 18" width="16" height="16"><circle cx="9" cy="10" r="5.5" fill="#eb7d26"/><path d="M9 4.5c1.5-2 3.4-2 4-1.2-.8 1.5-2.2 2-4 1.2Z" fill="#5aa854"/></svg>',
  makeRoom: '<svg viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 9h12M11 5l4 4-4 4"/></svg>',
  crosswalk: '<svg viewBox="0 0 18 18" width="16" height="16" fill="currentColor"><circle cx="9.5" cy="3.8" r="1.7"/><path d="M8.5 6.4 6.2 10l1.6.9 1.1-1.9 1.3 1.4-1.5 4.2 1.7.6 1.8-5.1-1.6-1.8 1.4-1.2 1.8 1.2.9-1.4-2.5-1.7-1.6.1-2.1 1.1Z"/></svg>',
  brushSnow: '<svg viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 2.5v13M3.5 5.8l11 6.4M14.5 5.8l-11 6.4"/></svg>',
  pet: '<svg viewBox="0 0 18 18" width="16" height="16" fill="#ee7a72"><path d="M9 15.2 7.8 14C3.8 10.5 1.6 8.4 1.6 5.8c0-2 1.6-3.6 3.6-3.6 1.2 0 2.3.6 3 1.5.7-.9 1.8-1.5 3-1.5 2 0 3.6 1.6 3.6 3.6 0 2.6-2.2 4.7-6.2 8.2L9 15.2z"/></svg>',
  return: '<svg viewBox="0 0 18 18" width="16" height="16"><path d="M3 13c1.2-5 4.2-8.2 7.6-8.4 1.6 0 2.8 1 3.4 2.4L12.5 9l1.2 4H3Z" fill="#c83e36"/><rect x="2.2" y="12.2" width="12.2" height="2.6" rx="1.3" fill="#f6efe0"/><circle cx="14.5" cy="7.5" r="1.8" fill="#f6efe0"/></svg>',
  hold: '<svg viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="4" y="2.5" width="9" height="13" rx="1"/><circle cx="10.8" cy="9.2" r="1" fill="currentColor"/></svg>',
  release: '<svg viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="4" y="2.5" width="9" height="13" rx="1"/><path d="M13 9h3"/></svg>',
  light: '<svg viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="9" cy="7.5" r="3.6" fill="rgba(246,208,116,0.32)"/><path d="M7.2 13.5h3.6M8 15.6h2"/></svg>',
  wave: '<svg viewBox="0 0 18 18" width="16" height="16" fill="#f7d27a"><path d="M9 2 10.6 7 15.8 8.6 10.6 10.2 9 15.4 7.4 10.2 2.2 8.6 7.4 7Z"/></svg>',
};

const DEFAULT_AVATAR: AvatarConfig = {
  species: 'human',
  skin: 'warm',
  hair: 'short',
  hairColor: 'ink',
  facialHair: 'none',
  build: 'adult',
  outfit: 'coat',
  coat: 'pine',
  scarf: 'gold',
  hat: 'beanie',
  accessory: 'none',
  carry: 'lantern',
};

const DEFAULT_PROFILE: WalkerProfile = {
  name: '',
  avatar: { ...DEFAULT_AVATAR },
  wish: 'safe_home',
};

function oneOf<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

/**
 * Fill any missing or unknown avatar field with a sensible default, so profiles saved by
 * older builds (6 species, no human options) keep loading cleanly.
 */
function normalizeAvatarConfig(raw: Partial<AvatarConfig> | undefined | null): AvatarConfig {
  const a = raw ?? {};
  const species = oneOf(ALL_SPECIES, a.species, DEFAULT_AVATAR.species);
  return {
    species,
    skin: oneOf(ALL_SKINS, a.skin, DEFAULT_AVATAR.skin),
    hair: oneOf(ALL_HAIRS, a.hair, DEFAULT_AVATAR.hair),
    hairColor: oneOf(ALL_HAIR_COLORS, a.hairColor, DEFAULT_AVATAR.hairColor),
    facialHair: oneOf(ALL_FACIAL, a.facialHair, DEFAULT_AVATAR.facialHair),
    build: oneOf(ALL_BUILDS, a.build, DEFAULT_AVATAR.build),
    outfit: oneOf(ALL_OUTFITS, a.outfit, DEFAULT_AVATAR.outfit),
    coat: oneOf(ALL_COATS, a.coat, species === 'human' ? DEFAULT_AVATAR.coat : 'natural'),
    scarf: oneOf(ALL_SCARVES, a.scarf, DEFAULT_AVATAR.scarf),
    hat: oneOf(ALL_HATS, a.hat, DEFAULT_AVATAR.hat),
    accessory: oneOf(ALL_ACCESSORIES, a.accessory, DEFAULT_AVATAR.accessory),
    carry: oneOf(ALL_CARRIES, a.carry, DEFAULT_AVATAR.carry),
  };
}

function loadSavedProfile(): WalkerProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return { name: DEFAULT_PROFILE.name, avatar: { ...DEFAULT_PROFILE.avatar }, wish: DEFAULT_PROFILE.wish };
    const p = JSON.parse(raw) as Partial<WalkerProfile>;
    return {
      name: typeof p.name === 'string' ? p.name.slice(0, 14) : '',
      avatar: normalizeAvatarConfig(p.avatar),
      wish: (p.wish ?? DEFAULT_PROFILE.wish) as WishKey,
    };
  } catch {
    return { name: DEFAULT_PROFILE.name, avatar: { ...DEFAULT_PROFILE.avatar }, wish: DEFAULT_PROFILE.wish };
  }
}

function saveProfile(profile: WalkerProfile): void {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Private browsing mode fallback
  }
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing required DOM element #${id}`);
  return node as T;
}

function loadSettings(): Partial<Settings> {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    return raw ? (JSON.parse(raw) as Partial<Settings>) : {};
  } catch {
    return {};
  }
}

function saveSettings(s: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Storage unavailable (private mode); settings stay session-only.
  }
}

const CJK_RE = /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/;
const TRAILING_CJK_PUNCT_RE = /[。！？，、；：…」』”]$/;

/** Arrow keys by `key`, WASD by physical `code` (layout-agnostic). */
const MOVE_KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
};

/** Keyboard-worded hints and their touch-friendly equivalents. */
const TOUCH_HINTS = [
  ['hintMove', 'hintMoveTouch'],
  ['hintHoldDoor', 'hintHoldDoorTouch'],
  ['hintToggleDoor', 'hintToggleDoorTouch'],
  ['hintAction', 'hintActionTouch'],
] as const;

/** Keep the dedicatee's name on one line wherever it wraps. */
function keepName(text: string): string {
  return text.replace('Jacky Liang', 'Jacky\u00a0Liang');
}

/** Touch-first device before any input has been seen. */
function prefersTouch(): boolean {
  const mq = (q: string): boolean => window.matchMedia?.(q).matches ?? false;
  return mq('(pointer: coarse)') || (navigator.maxTouchPoints > 0 && mq('(hover: none)'));
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

/** Wait for the bundled display face (both weights), but never longer than `capMs`. */
async function displayFontReady(capMs: number): Promise<void> {
  if (!document.fonts?.load) return;
  const loads = Promise.all([
    document.fonts.load("400 16px 'TWH Serif'", '回家的路'),
    document.fonts.load("600 16px 'TWH Serif'", '回家的路'),
  ]).catch(() => undefined);
  await Promise.race([loads, new Promise((r) => window.setTimeout(r, capMs))]);
}

function moveKeyId(e: KeyboardEvent): string | null {
  if (e.key in MOVE_KEYS) return e.key;
  if (e.code in MOVE_KEYS) return e.code;
  return null;
}

async function bootstrap(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const captureMode = params.get('capture') === '1';
  const shotParam = Number.parseInt(params.get('shot') ?? '1', 10);
  const captureShot = (Number.isFinite(shotParam) ? Math.min(6, Math.max(1, shotParam)) : 1) as CaptureShot;

  if (captureMode) document.body.classList.add('capture-mode');

  const canvas = el<HTMLCanvasElement>('game-canvas');
  canvas.tabIndex = -1;
  const hud = el<HTMLElement>('hud');
  const journeyEmblem = el<HTMLElement>('journey-emblem');
  const journeyDots = el<HTMLElement>('journey-dots');
  const roomBadge = el<HTMLButtonElement>('room-badge');
  const roomBadgeCode = el<HTMLElement>('room-badge-code');
  const roomBadgeCount = el<HTMLElement>('room-badge-count');
  const roomBadgeCheck = el<HTMLElement>('room-badge-check');

  const btnCaptions = el<HTMLButtonElement>('btn-captions');
  const btnSound = el<HTMLButtonElement>('btn-sound');
  const btnPause = el<HTMLButtonElement>('btn-pause');
  const btnSnapshot = el<HTMLButtonElement>('btn-snapshot');
  const iconSnapCam = btnSnapshot.querySelector<HTMLElement>('.icon-snap-cam')!;
  const iconSnapDone = btnSnapshot.querySelector<HTMLElement>('.icon-snap-done')!;
  const iconSoundOn = btnSound.querySelector<HTMLElement>('.icon-sound-on')!;
  const iconSoundOff = btnSound.querySelector<HTMLElement>('.icon-sound-off')!;

  const actionPill = el<HTMLButtonElement>('action-pill');
  const actionKey = el<HTMLElement>('action-key');
  const actionIcon = el<HTMLElement>('action-icon');
  const actionVerb = el<HTMLElement>('action-verb');

  const emoteBar = el<HTMLElement>('emote-bar');
  const btnUmbrella = el<HTMLButtonElement>('btn-umbrella');

  const familyMessage = el<HTMLElement>('family-message');
  const familyMessageFrom = el<HTMLElement>('family-message-from');
  const familyMessageText = el<HTMLElement>('family-message-text');
  const familyMessageTrans = el<HTMLElement>('family-message-trans');

  const subtitleBar = el<HTMLElement>('subtitle-bar');
  const subtitleSpeaker = el<HTMLElement>('subtitle-speaker');
  const subtitleText = el<HTMLElement>('subtitle-text');
  const subtitleTranslation = el<HTMLElement>('subtitle-translation');
  const hintBar = el<HTMLElement>('hint-bar');
  const hintText = el<HTMLElement>('hint-text');
  const discoveryBar = el<HTMLElement>('discovery-bar');
  const discoveryText = el<HTMLElement>('discovery-text');

  const titleScreen = el<HTMLElement>('title-screen');
  const titleLoader = el<HTMLElement>('title-loader');
  const loaderFill = el<HTMLElement>('loader-fill');
  const stageVeil = el<HTMLElement>('stage-veil');
  const titleFraming = el<HTMLElement>('title-framing');
  const titleLedgerCount = el<HTMLElement>('title-ledger-count');
  const titleLedgerNum = el<HTMLElement>('title-ledger-num');
  const btnStart = el<HTMLButtonElement>('btn-start');
  const titleLangEn = el<HTMLButtonElement>('title-lang-en');
  const titleLangZh = el<HTMLButtonElement>('title-lang-zh');

  const registerScreen = el<HTMLElement>('register-screen');
  const registerForm = el<HTMLFormElement>('register-form');
  const registerTitle = el<HTMLElement>('register-title');
  const btnRegRandom = el<HTMLButtonElement>('btn-reg-random');
  const regPreview = el<HTMLCanvasElement>('reg-preview');
  const regPreviewName = el<HTMLElement>('reg-preview-name');
  const regName = el<HTMLInputElement>('reg-name');
  const studioTabHuman = el<HTMLButtonElement>('studio-tab-human');
  const studioTabAnimal = el<HTMLButtonElement>('studio-tab-animal');
  const studioPanelHuman = el<HTMLElement>('studio-panel-human');
  const studioPanelAnimal = el<HTMLElement>('studio-panel-animal');
  const regSpeciesGroup = el<HTMLElement>('reg-species-group');
  const regBuildGroup = el<HTMLElement>('reg-build-group');
  const regOutfitGroup = el<HTMLElement>('reg-outfit-group');
  const regSkinGroup = el<HTMLElement>('reg-skin-group');
  const regHairColorGroup = el<HTMLElement>('reg-haircolor-group');
  const regHairGroup = el<HTMLElement>('reg-hair-group');
  const regFacialGroup = el<HTMLElement>('reg-facial-group');
  const regCoatGroup = el<HTMLElement>('reg-coat-group');
  const regScarfGroup = el<HTMLElement>('reg-scarf-group');
  const regHatGroup = el<HTMLElement>('reg-hat-group');
  const regAccGroup = el<HTMLElement>('reg-acc-group');
  const regCarryGroup = el<HTMLElement>('reg-carry-group');
  const regRoom = el<HTMLInputElement>('reg-room');
  const btnRegBack = el<HTMLButtonElement>('btn-reg-back');
  const btnRegJoin = el<HTMLButtonElement>('btn-reg-join');

  const pauseScreen = el<HTMLElement>('pause-screen');
  const pauseTitle = el<HTMLElement>('pause-title');
  const pauseMessageLabel = el<HTMLElement>('pause-message-label');
  const pauseMessageText = el<HTMLElement>('pause-message-text');
  const pauseMessageTrans = el<HTMLElement>('pause-message-trans');
  const btnResume = el<HTMLButtonElement>('btn-resume');
  const labelLanguage = el<HTMLElement>('label-language');
  const menuLangEn = el<HTMLButtonElement>('menu-lang-en');
  const menuLangZh = el<HTMLButtonElement>('menu-lang-zh');
  const labelCaptions = el<HTMLElement>('label-captions');
  const menuCaptions = el<HTMLButtonElement>('menu-captions');
  const labelMotion = el<HTMLElement>('label-motion');
  const btnReducedMotion = el<HTMLButtonElement>('btn-reduced-motion');
  const labelDoor = el<HTMLElement>('label-door');
  const menuDoorHold = el<HTMLButtonElement>('menu-door-hold');
  const menuDoorToggle = el<HTMLButtonElement>('menu-door-toggle');
  const labelSound = el<HTMLElement>('label-sound');
  const menuSound = el<HTMLButtonElement>('menu-sound');
  const btnPauseInvite = el<HTMLButtonElement>('btn-pause-invite');
  const btnRestart = el<HTMLButtonElement>('btn-restart');
  const pauseKeys = el<HTMLElement>('pause-keys');

  const dedicationFooter = el<HTMLElement>('dedication-footer');
  const ledgerFooter = el<HTMLElement>('ledger-footer');
  const dedicationLine1 = el<HTMLElement>('dedication-line1');
  const dedicationLine2 = el<HTMLElement>('dedication-line2');
  const btnDedicationSnap = el<HTMLButtonElement>('btn-dedication-snap');
  const btnCopyInvite = el<HTMLButtonElement>('btn-copy-invite');
  const btnReplay = el<HTMLButtonElement>('btn-replay');

  // ---------------------------------------------------------------------------
  // Settings & state
  // ---------------------------------------------------------------------------

  const stored = captureMode ? {} : loadSettings();
  const urlLang = params.get('lang');
  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const settings: Settings = {
    lang: urlLang === 'zh' || urlLang === 'en' ? urlLang : stored.lang === 'zh' ? 'zh' : 'en',
    captions: stored.captions ?? true,
    reducedMotion: stored.reducedMotion ?? prefersReduced,
    doorToggle: stored.doorToggle ?? false,
    muted: stored.muted ?? false,
  };

  let currentStep = 0;
  let playing = false;
  let currentAction: EngineAction | null = null;
  let holdSource: HoldSource | null = null;
  let familyMessageVisible = false;
  let subtitleVisible = false;
  let discoveryVisible = false;
  let rawHint: string | null = null;
  // Touch users get touch-worded hints; flips with the most recent input type.
  let touchInput = prefersTouch();
  document.body.classList.toggle('touch-input', touchInput);
  const heldMoveKeys = new Set<string>();
  let lastMove: [number, number] = [0, 0];

  // Multiplayer companion state
  let loadedAssets: PixelAssets = createEmptyAssets();
  const draftProfile: WalkerProfile = loadSavedProfile();
  // Each studio tab remembers its own color (animals default to their natural fur) and last animal.
  const studioCoat: Record<StudioTab, CoatColor> =
    draftProfile.avatar.species === 'human'
      ? { human: draftProfile.avatar.coat, animal: 'natural' }
      : { human: DEFAULT_AVATAR.coat, animal: draftProfile.avatar.coat };
  let lastAnimal: Species = draftProfile.avatar.species === 'human' ? 'cat' : draftProfile.avatar.species;
  let activeProfile: WalkerProfile = {
    name: draftProfile.name || 'Neighbor',
    avatar: { ...draftProfile.avatar },
    wish: draftProfile.wish,
  };
  let activeRoomCode = '';
  let activeMpMode: 'live' | 'local' = 'local';
  let activeRoster: Array<{ id: string; name: string; avatar: AvatarConfig }> = [];
  let ledgerSummary: LedgerSummary = { totalWalks: 0, recent: [] };
  let pendingWelcomeSnapshot: Parameters<GameEngine['applyRoomSnapshot']>[0] | null = null;
  let previewRafId = 0;
  let previewStartMs = 0;
  const urlRoom = (params.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (urlRoom) regRoom.value = urlRoom;

  const sound = new SoundEngine();
  sound.setMuted(settings.muted);

  // ---------------------------------------------------------------------------
  // Engine
  // ---------------------------------------------------------------------------

  const engine = new GameEngine(canvas, loadedAssets, sound, {
    onHudUpdate: (sceneIndex, showHud) => {
      currentStep = sceneIndex;
      hud.hidden = !showHud || captureMode;
      const inWalkCompanion = playing && engine.isCompanionMode() && !captureMode;
      roomBadge.hidden = !inWalkCompanion;
      const showEmotes = inWalkCompanion && sceneIndex < 4;
      emoteBar.hidden = !showEmotes;
      document.body.classList.toggle('has-emote-bar', showEmotes);
      journeyDots.querySelectorAll<HTMLElement>('.dot').forEach((dot, idx) => {
        dot.classList.toggle('done', idx < sceneIndex);
        dot.classList.toggle('active', idx === sceneIndex);
      });
      updateProgressLabel();
    },
    onSubtitleChange: (sub) => {
      if (!sub) {
        subtitleVisible = false;
        subtitleBar.hidden = true;
        syncStacking();
        return;
      }
      subtitleSpeaker.textContent = sub.speaker;
      subtitleSpeaker.hidden = !sub.speaker;
      subtitleText.textContent = sub.text;
      subtitleText.lang = CJK_RE.test(sub.text) ? 'zh-Hans' : 'en';
      subtitleText.dataset.trailingPunct = TRAILING_CJK_PUNCT_RE.test(sub.text) ? 'true' : 'false';
      subtitleTranslation.textContent = sub.translation ?? '';
      subtitleTranslation.hidden = !sub.translation;
      subtitleVisible = true;
      subtitleBar.hidden = !settings.captions;
      syncStacking();
    },
    onHintChange: (hint) => {
      rawHint = hint;
      renderHint();
    },
    onDiscoveryChange: (toast) => {
      discoveryVisible = !!toast;
      discoveryText.textContent = toast?.text ?? '';
      discoveryBar.hidden = !toast || !settings.captions;
      syncStacking();
    },
    onContextActionChange: (action) => {
      currentAction = action;
      if (!action && holdSource) releaseHold(holdSource);
      renderActionPill();
    },
    onFamilyMessage: (visible) => {
      familyMessageVisible = visible && !captureMode;
      renderFamilyMessage();
      renderHint();
    },
    onDedicationChange: (show, showReplay) => {
      if (!show) {
        dedicationFooter.hidden = true;
        dedicationFooter.classList.remove('visible');
        btnReplay.hidden = true;
        btnReplay.classList.remove('visible');
        btnCopyInvite.hidden = true;
        btnCopyInvite.classList.remove('visible');
        btnDedicationSnap.hidden = true;
        btnDedicationSnap.classList.remove('visible');
        return;
      }
      if (captureMode) return;
      renderLedgerUi();
      dedicationFooter.hidden = false;
      // Commit display before adding .visible, or the fade is skipped (rAF runs before style).
      void dedicationFooter.offsetWidth;
      dedicationFooter.classList.add('visible');
      btnReplay.hidden = !showReplay;
      const showInvite = showReplay && engine.isCompanionMode() && activeMpMode === 'live' && Boolean(activeRoomCode);
      btnCopyInvite.hidden = !showInvite;
      btnDedicationSnap.hidden = !showReplay;
      if (showReplay) {
        void btnReplay.offsetWidth;
        btnReplay.classList.add('visible');
        void btnDedicationSnap.offsetWidth;
        btnDedicationSnap.classList.add('visible');
      }
      if (showInvite) {
        void btnCopyInvite.offsetWidth;
        btnCopyInvite.classList.add('visible');
      }
    },
  });

  engine.setReducedMotion(settings.reducedMotion);
  engine.setDoorToggleMode(settings.doorToggle);

  const mpClient = new MultiplayerClient({
    onSnapshot: (snap) => {
      if (engine.isCompanionMode()) engine.applyRoomSnapshot(snap);
      else pendingWelcomeSnapshot = snap;
    },
    onSceneChange: (scene, snap) => {
      if (engine.isCompanionMode()) engine.applyRoomSceneChange(scene, snap);
      else pendingWelcomeSnapshot = snap;
    },
    onEvent: (ev) => engine.applyRoomEvent(ev),
    onLedger: (summary) => {
      ledgerSummary = summary;
      renderLedgerUi();
    },
  });

  const companionHooks: CompanionHooks = {
    onLocalMove: (x, y, dir, moving, umbrellaOpen, force) =>
      mpClient.sendMove(x, y, dir, moving, umbrellaOpen, force),
    onInteract: (action) => mpClient.sendInteract(action),
    onDoorHold: (held) => mpClient.sendDoorHold(held),
    onEmote: (emote) => mpClient.sendEmote(emote),
    onUmbrellaToggle: () => mpClient.sendUmbrellaToggle(),
    onRosterChange: (roomCode, mode, players) => {
      activeRoomCode = roomCode;
      activeMpMode = mode;
      activeRoster = players;
      renderRoomBadge();
      renderLedgerUi();
    },
    onLocalWalkComplete: (profile) => {
      ledgerSummary = recordLocalLedgerWalk(profile);
      renderLedgerUi();
    },
  };

  // ---------------------------------------------------------------------------
  // Multiplayer & registration UI helpers
  // ---------------------------------------------------------------------------

  /** Match a canvas's backing store to its CSS box x DPR, so integer-scaled pixels stay crisp. */
  function fitCanvasToBox(c: HTMLCanvasElement): boolean {
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (w <= 0 || h <= 0) return false;
    const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    if (c.width !== bw) c.width = bw;
    if (c.height !== bh) c.height = bh;
    return true;
  }

  function eachTileCanvas(
    group: HTMLElement,
    attr: string,
    paint: (c: HTMLCanvasElement, value: string) => void,
  ): void {
    group.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`).forEach((b) => {
      const c = b.querySelector('canvas');
      const value = b.getAttribute(`data-${attr}`);
      if (!c || !value || !fitCanvasToBox(c)) return;
      paint(c, value);
    });
  }

  function paintWardrobeIcons(): void {
    const av = draftProfile.avatar;
    const animalCoat = av.species === 'human' ? studioCoat.animal : av.coat;
    eachTileCanvas(regSpeciesGroup, 'species', (c, v) => {
      const species = v as Species;
      // One pixel scale for the whole grid: the largest that fits the widest animal (~38x31).
      const portraitScale = Math.max(1, Math.floor(Math.min(c.width / 38, c.height / 31)));
      renderSpeciesPortrait(
        c,
        loadedAssets,
        species,
        animalCoat,
        { ...av, species, coat: animalCoat, hat: 'none', accessory: 'none', carry: 'none' },
        portraitScale,
      );
    });
    eachTileCanvas(regBuildGroup, 'build', (c, v) => renderBuildTileIcon(c, v as HumanBuild));
    eachTileCanvas(regOutfitGroup, 'outfit', (c, v) => renderOutfitTileIcon(c, v as OutfitStyle, av.coat));
    eachTileCanvas(regHairGroup, 'hair', (c, v) => renderHairTileIcon(c, v as HairStyle, av.hairColor, av.scarf));
    eachTileCanvas(regFacialGroup, 'facial', (c, v) => renderFacialHairTileIcon(c, v as FacialHair, av.hairColor));
    eachTileCanvas(regHatGroup, 'hat', (c, v) => renderItemIcon(c, loadedAssets, 'hat', v, av.coat, av.scarf));
    eachTileCanvas(regAccGroup, 'acc', (c, v) => renderItemIcon(c, loadedAssets, 'accessory', v, av.coat));
    eachTileCanvas(regCarryGroup, 'carry', (c, v) => renderItemIcon(c, loadedAssets, 'carry', v, av.coat));
  }

  function paintSwatches(): void {
    regSkinGroup.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach((b) => {
      const pal = SKIN_PALETTES[b.dataset.skin as SkinTone];
      if (pal) b.style.setProperty('--swatch', pal.swatch);
    });
    regHairColorGroup.querySelectorAll<HTMLButtonElement>('[data-haircolor]').forEach((b) => {
      const pal = HAIR_PALETTES[b.dataset.haircolor as HairColor];
      if (pal) b.style.setProperty('--swatch', pal.swatch);
    });
    regCoatGroup.querySelectorAll<HTMLButtonElement>('[data-coat]').forEach((b) => {
      const key = b.dataset.coat as CoatColor;
      if (key !== 'natural' && COAT_PALETTES[key]) b.style.setProperty('--swatch', COAT_PALETTES[key].swatch);
    });
    regScarfGroup.querySelectorAll<HTMLButtonElement>('[data-scarf]').forEach((b) => {
      const key = b.dataset.scarf as ScarfColor;
      if (key !== 'none' && SCARF_PALETTES[key]) b.style.setProperty('--swatch', SCARF_PALETTES[key].swatch);
    });
  }

  function renderLedgerUi(): void {
    const s = STRINGS[settings.lang];
    if (ledgerSummary.totalWalks > 0 && !captureMode) {
      titleLedgerNum.textContent = ledgerSummary.totalWalks.toLocaleString();
      titleLedgerCount.title = s.mpLedgerTitleLabel;
      titleLedgerCount.setAttribute('aria-label', s.mpLedgerTitleCount(ledgerSummary.totalWalks));
      titleLedgerCount.hidden = false;
    } else {
      titleLedgerCount.hidden = true;
    }
    if (engine.isCompanionMode() && ledgerSummary.totalWalks > 0) {
      const baseRoster =
        activeRoster.length > 0
          ? [...activeRoster]
          : [{ id: 'self', name: activeProfile.name, avatar: activeProfile.avatar }];
      // When walking solo or with a small group, include the ambient neighbors who walked alongside you.
      if (baseRoster.length < 5 && ledgerSummary.recent.length > 0) {
        const seen = new Set(baseRoster.map((c) => c.name));
        for (const w of ledgerSummary.recent) {
          if (baseRoster.length >= 5) break;
          if (seen.has(w.name)) continue;
          seen.add(w.name);
          baseRoster.push({ id: w.id, name: w.name, avatar: w.avatar });
        }
      }
      const companions = baseRoster;
      ledgerFooter.innerHTML = '';
      for (const comp of companions) {
        const chip = document.createElement('span');
        chip.className = 'ledger-avatar-chip';
        const c = document.createElement('canvas');
        const chipDpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
        c.width = 28 * chipDpr;
        c.height = 28 * chipDpr;
        renderSpeciesPortrait(c, loadedAssets, comp.avatar.species || 'human', comp.avatar.coat, comp.avatar);
        const nm = document.createElement('span');
        nm.textContent = comp.name;
        chip.append(c, nm);
        ledgerFooter.appendChild(chip);
      }
      const totalPill = document.createElement('span');
      totalPill.className = 'ledger-total-pill';
      totalPill.title = s.mpLedgerTitleLabel;
      totalPill.setAttribute('role', 'note');
      totalPill.setAttribute('aria-label', s.mpLedgerTitleCount(ledgerSummary.totalWalks));
      totalPill.innerHTML = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true"><rect x="4.5" y="3.5" width="7" height="8" rx="3" fill="#e8623d" stroke="#f5cb78" stroke-width="1.3"/><rect x="6.5" y="5.2" width="3" height="4.5" rx="1.2" fill="#ffe498"/></svg><span>${ledgerSummary.totalWalks.toLocaleString()}</span>`;
      ledgerFooter.appendChild(totalPill);
      ledgerFooter.hidden = false;
    } else {
      ledgerFooter.hidden = true;
    }
  }

  function renderRoomBadge(copied = false): void {
    const isLocal = activeMpMode === 'local';
    roomBadge.classList.toggle('is-local', isLocal);
    const count = Math.max(1, activeRoster.length);
    roomBadgeCode.textContent = isLocal ? 'LOCAL' : activeRoomCode || 'WALK';
    roomBadgeCount.textContent = String(count);
    roomBadgeCheck.style.display = copied ? 'inline-block' : 'none';
    roomBadge.title = STRINGS[settings.lang].mpCopyInvite;
    btnPauseInvite.hidden = !engine.isCompanionMode() || isLocal || !activeRoomCode;
  }

  let snapFeedbackTimer = 0;

  async function saveOrShareSnapshot(triggerBtn?: HTMLButtonElement): Promise<void> {
    const postcard = engine.renderPostcardCanvas();
    const scene = engine.getCurrentScene();
    const filename = `the-way-home-${scene}.png`;
    const blob = await new Promise<Blob | null>((resolve) => postcard.toBlob((b) => resolve(b), 'image/png'));
    if (!blob) return;

    // Prefer native share sheet on mobile devices that support PNG file sharing; download cleanly on desktop.
    let shared = false;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
      try {
        const file = new File([blob], filename, { type: 'image/png' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file] });
          shared = true;
        }
      } catch (err) {
        // User cancelled share sheet -> do not force a duplicate download.
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }

    if (!shared) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    // Brief, quiet saved confirmation on the HUD camera icon / dinner button.
    window.clearTimeout(snapFeedbackTimer);
    iconSnapCam.hidden = true;
    iconSnapDone.hidden = false;
    btnSnapshot.classList.add('snap-saved');
    if (triggerBtn === btnDedicationSnap) {
      btnDedicationSnap.textContent = STRINGS[settings.lang].snapSaved;
    }
    snapFeedbackTimer = window.setTimeout(() => {
      iconSnapCam.hidden = false;
      iconSnapDone.hidden = true;
      btnSnapshot.classList.remove('snap-saved');
      btnDedicationSnap.textContent = STRINGS[settings.lang].snapBtn;
    }, 1500);
  }

  async function copyInviteLink(feedbackBtn?: HTMLButtonElement): Promise<void> {
    if (!activeRoomCode) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(activeRoomCode)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback for non-secure or headless contexts
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      ta.remove();
    }
    const s = STRINGS[settings.lang];
    if (feedbackBtn && feedbackBtn !== roomBadge) {
      const prev = feedbackBtn.textContent;
      feedbackBtn.textContent = s.mpInviteCopied;
      window.setTimeout(() => {
        feedbackBtn.textContent = prev;
      }, 2000);
    } else {
      renderRoomBadge(true);
      window.setTimeout(() => renderRoomBadge(false), 2000);
    }
  }

  function setPressed(group: HTMLElement, attr: string, current: string): void {
    group.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`).forEach((b) => {
      b.setAttribute('aria-pressed', b.getAttribute(`data-${attr}`) === current ? 'true' : 'false');
    });
  }

  function currentStudioTab(): StudioTab {
    return draftProfile.avatar.species === 'human' ? 'human' : 'animal';
  }

  function syncRegisterControls(): void {
    const av = draftProfile.avatar;
    regName.value = draftProfile.name;
    regPreviewName.textContent = draftProfile.name.trim() || (settings.lang === 'zh' ? '邻居' : 'Neighbor');

    const tab = currentStudioTab();
    studioTabHuman.setAttribute('aria-selected', tab === 'human' ? 'true' : 'false');
    studioTabAnimal.setAttribute('aria-selected', tab === 'animal' ? 'true' : 'false');
    studioTabHuman.tabIndex = tab === 'human' ? 0 : -1;
    studioTabAnimal.tabIndex = tab === 'animal' ? 0 : -1;
    studioPanelHuman.hidden = tab !== 'human';
    studioPanelAnimal.hidden = tab !== 'animal';
    registerForm.dataset.studioTab = tab;

    setPressed(regSpeciesGroup, 'species', av.species);
    setPressed(regBuildGroup, 'build', av.build);
    setPressed(regOutfitGroup, 'outfit', av.outfit);
    setPressed(regSkinGroup, 'skin', av.skin);
    setPressed(regHairColorGroup, 'haircolor', av.hairColor);
    setPressed(regHairGroup, 'hair', av.hair);
    setPressed(regFacialGroup, 'facial', av.facialHair);
    setPressed(regCoatGroup, 'coat', av.coat);
    setPressed(regScarfGroup, 'scarf', av.scarf);
    setPressed(regHatGroup, 'hat', av.hat);
    setPressed(regAccGroup, 'acc', av.accessory);
    setPressed(regCarryGroup, 'carry', av.carry);
  }

  /** Switch Human <-> Animal, keeping a remembered coat color and last animal per tab. */
  function selectStudioTab(tab: StudioTab, focusTab = false): void {
    const prev = currentStudioTab();
    if (prev !== tab) {
      studioCoat[prev] = draftProfile.avatar.coat;
      draftProfile.avatar.coat = studioCoat[tab];
      draftProfile.avatar.species = tab === 'human' ? 'human' : lastAnimal;
    }
    syncRegisterControls();
    paintWardrobeIcons();
    if (focusTab) (tab === 'human' ? studioTabHuman : studioTabAnimal).focus();
  }

  function randomizeAvatar(): void {
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const chance = (p: number) => Math.random() < p;
    const animal = chance(0.5);
    const build = pick(ALL_BUILDS);
    let hair = pick(ALL_HAIRS);
    if (build === 'child' && hair === 'bald') hair = 'braids';
    const hairColor: HairColor =
      build === 'elder' && chance(0.7) ? 'silver' : pick(ALL_HAIR_COLORS.filter((c) => c !== 'silver' || build === 'elder'));
    const facialHair: FacialHair =
      build === 'child' || build === 'youth' || hair === 'hijab' || chance(0.45) ? 'none' : pick(ALL_FACIAL);
    let hat = pick(ALL_HATS);
    if (hair === 'hijab' && hat !== 'none' && hat !== 'halo') hat = 'none';
    if (hat === 'turban' && (hair === 'afro' || hair === 'ponytail' || hair === 'braids')) hair = 'short';
    const species = animal ? pick(ANIMAL_SPECIES) : HUMAN_SPECIES;
    const humanCoat = pick(ALL_COATS.filter((c) => c !== 'natural'));
    const animalCoat: CoatColor = chance(0.6) ? 'natural' : pick(ALL_COATS);
    studioCoat.human = humanCoat;
    studioCoat.animal = animalCoat;
    if (animal) lastAnimal = species;
    draftProfile.avatar = {
      species,
      skin: pick(ALL_SKINS),
      hair,
      hairColor,
      facialHair,
      build,
      outfit: pick(ALL_OUTFITS),
      coat: animal ? animalCoat : humanCoat,
      scarf: pick(ALL_SCARVES),
      hat,
      accessory: pick(ALL_ACCESSORIES),
      carry: pick(ALL_CARRIES),
    };
    syncRegisterControls();
    paintWardrobeIcons();
  }

  function stopPreviewLoop(): void {
    if (previewRafId) {
      window.cancelAnimationFrame(previewRafId);
      previewRafId = 0;
    }
  }

  function startPreviewLoop(): void {
    stopPreviewLoop();
    previewStartMs = performance.now();
    const tick = (now: number) => {
      if (registerScreen.hidden) {
        previewRafId = 0;
        return;
      }
      const t = settings.reducedMotion ? 0 : (now - previewStartMs) / 1000;
      fitCanvasToBox(regPreview);
      renderAvatarPreview(regPreview, loadedAssets, draftProfile.avatar, t);
      previewRafId = window.requestAnimationFrame(tick);
    };
    previewRafId = window.requestAnimationFrame(tick);
  }

  function openRegister(): void {
    if (captureMode) return;
    syncRegisterControls();
    document.body.classList.add('register-open');
    registerScreen.hidden = false;
    paintSwatches();
    paintWardrobeIcons();
    startPreviewLoop();
    window.setTimeout(() => {
      if (!draftProfile.name.trim()) regName.focus();
      else btnRegJoin.focus();
    }, 20);
  }

  function closeRegister(): void {
    registerScreen.hidden = true;
    document.body.classList.remove('register-open');
    stopPreviewLoop();
    if (!playing && !titleScreen.hidden) btnStart.focus();
  }

  async function joinCompanionWalk(
    overrideProfile?: Partial<WalkerProfile>,
    overrideRoom?: string,
    animate = true,
  ): Promise<'live' | 'local'> {
    const fallbackName = settings.lang === 'zh' ? '邻居' : 'Neighbor';
    const rawName = (overrideProfile?.name ?? draftProfile.name).trim();
    const avatar: AvatarConfig = normalizeAvatarConfig({ ...draftProfile.avatar, ...overrideProfile?.avatar });
    const wish: WishKey = overrideProfile?.wish ?? draftProfile.wish;

    draftProfile.name = rawName.slice(0, 14);
    draftProfile.avatar = { ...avatar };
    draftProfile.wish = wish;
    saveProfile(draftProfile);

    activeProfile = {
      name: draftProfile.name || fallbackName,
      avatar: { ...avatar },
      wish,
    };

    const reqRoom = (overrideRoom ?? regRoom.value).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    btnRegJoin.disabled = true;
    pendingWelcomeSnapshot = null;

    const mode = await mpClient.connect(activeProfile, reqRoom || undefined);
    btnRegJoin.disabled = false;

    registerScreen.hidden = true;
    document.body.classList.remove('register-open');
    stopPreviewLoop();
    leaveTitle(animate);
    playing = true;
    sound.start();
    sound.setMuted(settings.muted);

    activeMpMode = mode;
    activeRoomCode = mpClient.getRoomCode();
    const playerId = mpClient.getPlayerId();
    btnUmbrella.hidden = activeProfile.avatar.carry !== 'umbrella';
    btnUmbrella.setAttribute('aria-pressed', activeProfile.avatar.carry === 'umbrella' ? 'true' : 'false');

    engine.startCompanionWalk(activeProfile, mode, playerId, activeRoomCode, companionHooks, ledgerSummary.recent);
    if (pendingWelcomeSnapshot) {
      const snap = pendingWelcomeSnapshot;
      pendingWelcomeSnapshot = null;
      engine.applyRoomSnapshot(snap);
    }
    btnReplay.textContent = STRINGS[settings.lang].mpWalkAgain;
    renderRoomBadge();
    renderActionPill();
    focusGame();
    return mode;
  }

  // ---------------------------------------------------------------------------
  // Rendering helpers
  // ---------------------------------------------------------------------------

  function persist(): void {
    if (!captureMode) saveSettings(settings);
  }

  function updateProgressLabel(): void {
    const label = STRINGS[settings.lang].journeyProgress(currentStep);
    journeyEmblem.title = label;
    journeyEmblem.setAttribute('aria-label', label);
  }

  function syncStacking(): void {
    const subtitleShown = subtitleVisible && settings.captions;
    discoveryBar.classList.toggle('stacked', subtitleShown);
    actionPill.classList.toggle('stacked', subtitleShown || (discoveryVisible && settings.captions));
  }

  function verbLabel(action: NonNullable<EngineAction>): string {
    const verbs = STRINGS[settings.lang].verbs;
    return verbs[action.verbKey as VerbKey] ?? String(action.verbKey);
  }

  function renderActionPill(): void {
    const a = currentAction;
    if (!a || captureMode || !playing) {
      actionPill.hidden = true;
      actionPill.classList.remove('pressed');
      return;
    }
    const s = STRINGS[settings.lang];
    const verb = verbLabel(a);
    actionIcon.innerHTML = ACTION_ICONS[a.verbKey as VerbKey] ?? '';
    actionVerb.textContent = verb;
    actionKey.textContent = 'E';
    actionPill.dataset.actionId = a.id;
    actionPill.dataset.holdable = a.holdable ? 'true' : 'false';
    actionPill.setAttribute('aria-label', s.actionPillAria(verb, a.holdable, settings.doorToggle));
    if (a.holdable) actionPill.setAttribute('aria-pressed', a.active ? 'true' : 'false');
    else actionPill.removeAttribute('aria-pressed');
    actionPill.hidden = false;
    positionActionPill();
  }

  /** Anchor the pill above the in-world object when the engine reports a CSS point. */
  function positionActionPill(): void {
    if (actionPill.hidden) return;
    const getCss = (engine as unknown as { getContextActionCss?: () => { x: number; y: number } | null })
      .getContextActionCss;
    const pt = typeof getCss === 'function' ? getCss.call(engine) : null;
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
      actionPill.classList.remove('anchored');
      actionPill.style.left = '';
      actionPill.style.top = '';
      return;
    }
    const frameW = canvas.clientWidth;
    const frameH = canvas.clientHeight;
    // Narrow / portrait screens: dock bottom-center (thumb reach, never over a face).
    if (frameW < NARROW_PILL_DOCK_PX) {
      actionPill.classList.remove('anchored');
      actionPill.style.left = '';
      actionPill.style.top = '';
      return;
    }
    const halfW = Math.max(44, actionPill.offsetWidth / 2) + 8;
    const pillH = Math.max(48, actionPill.offsetHeight);
    const minY = pillH + 56;
    const x = Math.min(frameW - halfW, Math.max(halfW, pt.x));
    let y = Math.min(frameH - 12, Math.max(minY, pt.y - 14));

    // Keep Jacky's head and face clear: lift the pill above him when it would cover him.
    const player = (engine.getState() as { player?: { x: number; y: number } }).player;
    if (player) {
      const headTop = engine.worldToCss(player.x, player.y - JACKY_HEIGHT_WORLD).y;
      const feet = engine.worldToCss(player.x, player.y);
      const halfBody = Math.abs(engine.worldToCss(player.x + 14, player.y).x - feet.x);
      const overlapsX = Math.abs(x - feet.x) < halfW + halfBody;
      const overlapsY = y > headTop && y - pillH < feet.y;
      if (overlapsX && overlapsY) y = Math.max(minY, headTop - 8);
    }
    actionPill.classList.add('anchored');
    actionPill.style.left = `${x.toFixed(1)}px`;
    actionPill.style.top = `${y.toFixed(1)}px`;
  }

  /** Swap keyboard-worded hints for touch wording when the player is using touch. */
  function localizeHint(hint: string): string {
    if (!touchInput) return hint;
    for (const lang of ['en', 'zh'] as const) {
      for (const [keyHint, touchHint] of TOUCH_HINTS) {
        if (STRINGS[lang][keyHint] === hint) return STRINGS[settings.lang][touchHint];
      }
    }
    return hint;
  }

  function renderHint(): void {
    const text = rawHint ? localizeHint(rawHint) : '';
    hintText.textContent = text;
    hintBar.hidden = !text || familyMessageVisible;
  }

  function setTouchInput(touch: boolean): void {
    if (touch === touchInput) return;
    touchInput = touch;
    document.body.classList.toggle('touch-input', touch);
    renderHint();
  }

  /** The text from home is always bilingual, like the plaque: Chinese above, English beneath. */
  function renderFamilyMessage(): void {
    const s = STRINGS[settings.lang];
    familyMessageFrom.textContent = s.speakerFamily;
    familyMessageText.textContent = STRINGS.zh.familyMessage;
    familyMessageTrans.textContent = STRINGS.en.familyMessage;
    familyMessage.hidden = !familyMessageVisible;
  }

  function updateSoundUi(): void {
    const s = STRINGS[settings.lang];
    const muted = sound.isMuted();
    btnSound.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btnSound.setAttribute('aria-label', muted ? s.soundUnmuteAria : s.soundMuteAria);
    btnSound.title = muted ? s.unmute : s.mute;
    iconSoundOn.hidden = muted;
    iconSoundOff.hidden = !muted;
    menuSound.setAttribute('aria-pressed', muted ? 'true' : 'false');
    menuSound.textContent = muted ? s.unmute : s.mute;
  }

  function updateCaptionsUi(): void {
    const s = STRINGS[settings.lang];
    const on = settings.captions;
    btnCaptions.setAttribute('aria-pressed', on ? 'true' : 'false');
    btnCaptions.setAttribute('aria-label', on ? s.captionsOnAria : s.captionsOffAria);
    btnCaptions.title = `${s.captions}: ${on ? s.on : s.off}`;
    menuCaptions.setAttribute('aria-pressed', on ? 'true' : 'false');
    menuCaptions.textContent = on ? s.on : s.off;
    subtitleBar.hidden = !(subtitleVisible && on);
    discoveryBar.hidden = !(discoveryVisible && on);
    syncStacking();
  }

  function updateReducedMotionUi(): void {
    const s = STRINGS[settings.lang];
    btnReducedMotion.setAttribute('aria-pressed', settings.reducedMotion ? 'true' : 'false');
    btnReducedMotion.textContent = settings.reducedMotion ? s.on : s.off;
    document.body.classList.toggle('reduced-motion', settings.reducedMotion);
  }

  function updateDoorUi(): void {
    menuDoorHold.setAttribute('aria-pressed', settings.doorToggle ? 'false' : 'true');
    menuDoorToggle.setAttribute('aria-pressed', settings.doorToggle ? 'true' : 'false');
  }

  function updateLangUi(): void {
    const en = settings.lang === 'en';
    for (const [btn, active] of [
      [titleLangEn, en],
      [titleLangZh, !en],
      [menuLangEn, en],
      [menuLangZh, !en],
    ] as const) {
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function applyLanguage(next: Lang): void {
    settings.lang = next;
    const s = STRINGS[next];
    document.documentElement.lang = next === 'zh' ? 'zh-Hans' : 'en';
    document.title = `${s.title} / ${next === 'zh' ? STRINGS.en.title : STRINGS.zh.title}`;
    canvas.setAttribute('aria-label', s.title);

    // The lockup (回家的路 / The Way Home) is fixed and bilingual in index.html.
    titleFraming.textContent = keepName(s.framing);
    titleLoader.setAttribute('aria-label', s.loading);
    btnStart.textContent = s.mpStartCta;

    registerTitle.textContent = s.mpRegisterTitle;
    regName.placeholder = s.mpNamePlaceholder;
    regRoom.placeholder = s.mpRoomPlaceholder;
    btnRegBack.setAttribute('aria-label', s.mpBackBtn);
    btnRegJoin.textContent = s.mpJoinBtn;
    regCarryGroup.setAttribute('aria-label', s.mpCarryLabel);
    regCarryGroup.title = s.mpCarryLabel;
    regCarryGroup.querySelectorAll<HTMLButtonElement>('[data-carry]').forEach((b) => {
      const name = s.mpCarryNames[b.dataset.carry as CarryItem];
      if (!name) return;
      b.setAttribute('aria-label', name);
      b.title = name;
    });
    btnCopyInvite.textContent = s.mpCopyInvite;
    btnPauseInvite.textContent = s.mpCopyInvite;
    btnSnapshot.setAttribute('aria-label', s.snapAria);
    btnSnapshot.title = s.snapAria;
    btnDedicationSnap.textContent = s.snapBtn;

    btnPause.setAttribute('aria-label', s.pauseAria);
    btnPause.title = s.pauseAria;

    pauseTitle.textContent = s.pauseTitle;
    pauseMessageLabel.textContent = s.messageFromHome;
    pauseMessageText.textContent = STRINGS.zh.familyMessage;
    pauseMessageTrans.textContent = STRINGS.en.familyMessage;
    btnResume.textContent = s.resume;
    labelLanguage.textContent = s.language;
    menuLangEn.textContent = s.langEn;
    menuLangZh.textContent = s.langZh;
    titleLangEn.textContent = s.langEn;
    titleLangZh.textContent = s.langZh;
    labelCaptions.textContent = s.captions;
    labelMotion.textContent = s.reducedMotion;
    labelDoor.textContent = s.doorControl;
    menuDoorHold.textContent = s.doorHold;
    menuDoorToggle.textContent = s.doorToggle;
    labelSound.textContent = s.sound;
    btnRestart.textContent = s.replay;
    pauseKeys.textContent = s.pauseKeys;

    dedicationLine1.textContent = s.dedicationLine1;
    dedicationLine2.textContent = s.dedicationLine2;
    btnReplay.textContent = engine.isCompanionMode() ? s.mpWalkAgain : s.replay;

    renderLedgerUi();
    renderRoomBadge();
    updateLangUi();
    updateSoundUi();
    updateCaptionsUi();
    updateReducedMotionUi();
    updateDoorUi();
    updateProgressLabel();
    renderFamilyMessage();
    renderActionPill();
    renderHint();

    engine.setLanguage(next);
    persist();
  }

  // ---------------------------------------------------------------------------
  // Input: movement vector, action hold/toggle routing
  // ---------------------------------------------------------------------------

  function pushMoveInput(): void {
    let dx = 0;
    let dy = 0;
    for (const k of heldMoveKeys) {
      const v = MOVE_KEYS[k];
      if (!v) continue;
      dx += v[0];
      dy += v[1];
    }
    dx = Math.sign(dx);
    dy = Math.sign(dy);
    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len;
    const ny = dy / len;
    if (nx === lastMove[0] && ny === lastMove[1]) return;
    lastMove = [nx, ny];
    engine.setMoveInput(nx, ny);
  }

  function clearMoveInput(): void {
    heldMoveKeys.clear();
    pushMoveInput();
  }

  function pressAction(src: HoldSource): void {
    if (holdSource) return;
    const a = currentAction;
    if (a && a.holdable && !settings.doorToggle) {
      holdSource = src;
      engine.setActionHeld(true);
      if (src === 'pill') actionPill.classList.add('pressed');
    } else {
      engine.triggerContextAction();
    }
  }

  function releaseHold(src: HoldSource): void {
    if (holdSource !== src) return;
    holdSource = null;
    engine.setActionHeld(false);
    actionPill.classList.remove('pressed');
  }

  function releaseAllInput(): void {
    clearMoveInput();
    if (holdSource) releaseHold(holdSource);
  }

  function setDoorToggle(on: boolean): void {
    if (holdSource) releaseHold(holdSource);
    settings.doorToggle = on;
    engine.setDoorToggleMode(on);
    updateDoorUi();
    renderActionPill();
    persist();
  }

  // ---------------------------------------------------------------------------
  // Overlays
  // ---------------------------------------------------------------------------

  const isOpen = (node: HTMLElement): boolean => !node.hidden;

  function focusGame(): void {
    canvas.focus({ preventScroll: true });
  }

  function openPause(): void {
    if (!playing || captureMode || isOpen(pauseScreen)) return;
    releaseAllInput();
    engine.setPaused(true);
    sound.setPaused(true);
    document.body.classList.add('is-paused');
    pauseScreen.hidden = false;
    btnResume.focus();
  }

  function closePause(): void {
    if (!isOpen(pauseScreen)) return;
    pauseScreen.hidden = true;
    document.body.classList.remove('is-paused');
    engine.setPaused(false);
    sound.setPaused(false);
    focusGame();
  }

  let titleHideTimer = 0;

  /**
   * Title -> subway. The lockup fades out while the scene comes up under it. If the engine
   * runs its own entry dissolve (fx 'dither'), the DOM veil stays off so the two never stack.
   */
  function leaveTitle(animate: boolean): void {
    window.clearTimeout(titleHideTimer);
    if (!animate) {
      titleScreen.classList.remove('leaving');
      titleScreen.hidden = true;
      return;
    }
    titleScreen.classList.add('leaving');
    const engineDissolves = (engine as unknown as { hasEntryTransition?: () => boolean }).hasEntryTransition?.() ?? false;
    if (!engineDissolves) {
      stageVeil.classList.remove('lifting');
      stageVeil.classList.add('covering');
      void stageVeil.offsetWidth;
      stageVeil.classList.remove('covering');
      stageVeil.classList.add('lifting');
    }
    titleHideTimer = window.setTimeout(
      () => {
        titleScreen.hidden = true;
        titleScreen.classList.remove('leaving');
      },
      settings.reducedMotion ? 200 : 500,
    );
  }

  function startGame(animate = true): void {
    leaveTitle(animate);
    playing = true;
    sound.start();
    sound.setMuted(settings.muted);
    engine.startGame();
    renderActionPill();
    focusGame();
  }

  function replay(): void {
    pauseScreen.hidden = true;
    document.body.classList.remove('is-paused');
    releaseAllInput();
    engine.setPaused(false);
    sound.start();
    if (engine.isCompanionMode()) {
      dedicationFooter.hidden = true;
      dedicationFooter.classList.remove('visible');
      btnReplay.hidden = true;
      btnReplay.classList.remove('visible');
      btnCopyInvite.hidden = true;
      btnCopyInvite.classList.remove('visible');
      btnDedicationSnap.hidden = true;
      btnDedicationSnap.classList.remove('visible');
      if (activeMpMode === 'live') {
        mpClient.sendRestart();
      } else {
        engine.startCompanionWalk(
          activeProfile,
          'local',
          mpClient.getPlayerId(),
          activeRoomCode || 'LOCAL',
          companionHooks,
          ledgerSummary.recent,
        );
      }
    } else {
      engine.restartGame();
    }
    focusGame();
  }

  function trapFocus(e: KeyboardEvent, container: HTMLElement): void {
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>('button:not([hidden]):not([disabled]), a[href], input:not([hidden]):not([disabled])'),
    ).filter((n) => !n.closest('[hidden]'));
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey && (active === first || !container.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !container.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }

  // ---------------------------------------------------------------------------
  // Event wiring
  // ---------------------------------------------------------------------------

  titleLangEn.addEventListener('click', () => applyLanguage('en'));
  titleLangZh.addEventListener('click', () => applyLanguage('zh'));
  menuLangEn.addEventListener('click', () => applyLanguage('en'));
  menuLangZh.addEventListener('click', () => applyLanguage('zh'));
  btnStart.addEventListener('click', () => openRegister());

  // Registration studio controls
  btnRegRandom.addEventListener('click', randomizeAvatar);
  regName.addEventListener('input', () => {
    draftProfile.name = regName.value.slice(0, 14);
    regPreviewName.textContent = draftProfile.name.trim() || (settings.lang === 'zh' ? '邻居' : 'Neighbor');
  });
  regRoom.addEventListener('input', () => {
    regRoom.value = regRoom.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  });
  studioTabHuman.addEventListener('click', () => selectStudioTab('human'));
  studioTabAnimal.addEventListener('click', () => selectStudioTab('animal'));
  [studioTabHuman, studioTabAnimal].forEach((tabBtn) => {
    tabBtn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        const next: StudioTab =
          e.key === 'Home' ? 'human' : e.key === 'End' ? 'animal' : currentStudioTab() === 'human' ? 'animal' : 'human';
        selectStudioTab(next, true);
      }
    });
  });

  /** Wire one option group: clicking a tile writes its value into the draft avatar. */
  function bindStudioGroup(group: HTMLElement, attr: string, apply: (value: string) => void, repaint = false): void {
    group.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(`[data-${attr}]`);
      const value = btn?.getAttribute(`data-${attr}`);
      if (!btn || !value) return;
      apply(value);
      syncRegisterControls();
      if (repaint) paintWardrobeIcons();
    });
  }

  bindStudioGroup(regSpeciesGroup, 'species', (v) => {
    draftProfile.avatar.species = v as Species;
    if (v !== 'human') lastAnimal = v as Species;
  });
  bindStudioGroup(regBuildGroup, 'build', (v) => (draftProfile.avatar.build = v as HumanBuild));
  bindStudioGroup(regOutfitGroup, 'outfit', (v) => (draftProfile.avatar.outfit = v as OutfitStyle));
  bindStudioGroup(regSkinGroup, 'skin', (v) => (draftProfile.avatar.skin = v as SkinTone));
  bindStudioGroup(regHairColorGroup, 'haircolor', (v) => (draftProfile.avatar.hairColor = v as HairColor), true);
  bindStudioGroup(regHairGroup, 'hair', (v) => (draftProfile.avatar.hair = v as HairStyle));
  bindStudioGroup(regFacialGroup, 'facial', (v) => (draftProfile.avatar.facialHair = v as FacialHair));
  bindStudioGroup(
    regCoatGroup,
    'coat',
    (v) => {
      draftProfile.avatar.coat = v as CoatColor;
      studioCoat[currentStudioTab()] = v as CoatColor;
    },
    true,
  );
  bindStudioGroup(regScarfGroup, 'scarf', (v) => (draftProfile.avatar.scarf = v as ScarfColor), true);
  bindStudioGroup(regHatGroup, 'hat', (v) => (draftProfile.avatar.hat = v as HatStyle));
  bindStudioGroup(regAccGroup, 'acc', (v) => (draftProfile.avatar.accessory = v as AccessoryStyle));
  bindStudioGroup(regCarryGroup, 'carry', (v) => (draftProfile.avatar.carry = v as CarryItem));
  window.addEventListener('resize', () => {
    if (!registerScreen.hidden) paintWardrobeIcons();
  });
  btnRegBack.addEventListener('click', closeRegister);
  registerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    void joinCompanionWalk(undefined, undefined, true);
  });
  registerScreen.addEventListener('click', (e) => {
    if (e.target === registerScreen) closeRegister();
  });

  // Room badge, invite buttons, postcard snapshot, and quiet emote bar
  roomBadge.addEventListener('click', () => void copyInviteLink(roomBadge));
  btnSnapshot.addEventListener('click', () => {
    void saveOrShareSnapshot(btnSnapshot);
    focusGame();
  });
  btnDedicationSnap.addEventListener('click', () => void saveOrShareSnapshot(btnDedicationSnap));
  btnCopyInvite.addEventListener('click', () => void copyInviteLink(btnCopyInvite));
  btnPauseInvite.addEventListener('click', () => void copyInviteLink(btnPauseInvite));

  emoteBar.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-emote]');
    if (btn && btn.dataset.emote) {
      engine.sendEmote(btn.dataset.emote as EmoteKey);
      focusGame();
    }
  });
  btnUmbrella.addEventListener('click', () => {
    const open = engine.toggleUmbrella();
    btnUmbrella.setAttribute('aria-pressed', open ? 'true' : 'false');
    focusGame();
  });

  const toggleCaptions = (): void => {
    settings.captions = !settings.captions;
    updateCaptionsUi();
    persist();
  };
  btnCaptions.addEventListener('click', toggleCaptions);
  menuCaptions.addEventListener('click', toggleCaptions);

  const toggleSound = (): void => {
    settings.muted = !sound.isMuted();
    sound.setMuted(settings.muted);
    updateSoundUi();
    persist();
  };
  btnSound.addEventListener('click', toggleSound);
  menuSound.addEventListener('click', toggleSound);

  btnPause.addEventListener('click', () => (isOpen(pauseScreen) ? closePause() : openPause()));
  btnResume.addEventListener('click', closePause);
  btnReducedMotion.addEventListener('click', () => {
    settings.reducedMotion = !settings.reducedMotion;
    engine.setReducedMotion(settings.reducedMotion);
    updateReducedMotionUi();
    persist();
  });
  menuDoorHold.addEventListener('click', () => setDoorToggle(false));
  menuDoorToggle.addEventListener('click', () => setDoorToggle(true));
  btnRestart.addEventListener('click', replay);
  btnReplay.addEventListener('click', replay);

  // Clicking the dim backdrop resumes from Pause.
  pauseScreen.addEventListener('click', (e) => {
    if (e.target === pauseScreen) closePause();
  });

  // --- Action pill: press-and-hold AND tap-to-toggle -------------------------
  let pillPointerId: number | null = null;
  actionPill.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    pillPointerId = e.pointerId;
    try {
      actionPill.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers may not support capture.
    }
    pressAction('pill');
  });
  const endPill = (e: PointerEvent): void => {
    if (pillPointerId !== e.pointerId) return;
    pillPointerId = null;
    releaseHold('pill');
  };
  actionPill.addEventListener('pointerup', endPill);
  actionPill.addEventListener('pointercancel', endPill);
  actionPill.addEventListener('lostpointercapture', endPill);
  actionPill.addEventListener('contextmenu', (e) => e.preventDefault());
  // Assistive-tech / programmatic activation (no pointer sequence): one-shot trigger.
  actionPill.addEventListener('click', (e) => {
    if (e.detail === 0 && pillPointerId === null) engine.triggerContextAction();
  });

  // Track the most recent input modality for hint wording.
  window.addEventListener(
    'pointerdown',
    (e) => setTouchInput(e.pointerType === 'touch' || e.pointerType === 'pen'),
    { capture: true },
  );

  // --- Keyboard --------------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    if (captureMode) return;
    const activeEl = document.activeElement;
    const inTextInput =
      activeEl instanceof HTMLInputElement ||
      activeEl instanceof HTMLTextAreaElement ||
      activeEl instanceof HTMLSelectElement;

    if (!e.repeat && e.key !== 'Escape' && e.key !== 'Tab') setTouchInput(false);

    if (e.key === 'Escape') {
      if (isOpen(registerScreen)) {
        e.preventDefault();
        closeRegister();
      } else if (isOpen(pauseScreen)) {
        e.preventDefault();
        closePause();
      } else if (playing) {
        e.preventDefault();
        openPause();
      }
      return;
    }

    if (e.key === 'Tab') {
      if (isOpen(registerScreen)) trapFocus(e, registerScreen);
      else if (isOpen(pauseScreen)) trapFocus(e, pauseScreen);
      return;
    }

    if (inTextInput) return;

    // Title: Enter opens registration from anywhere that isn't another control.
    if (!playing && e.key === 'Enter' && !btnStart.disabled && !isOpen(registerScreen)) {
      if (!activeEl || activeEl === document.body || activeEl === canvas) {
        e.preventDefault();
        openRegister();
        return;
      }
    }

    // Modals and the title screen keep normal button semantics.
    if (!playing || isOpen(pauseScreen) || isOpen(registerScreen) || e.metaKey || e.ctrlKey || e.altKey) return;

    if (!e.repeat && (e.code === 'KeyP' || e.key === 'p' || e.key === 'P')) {
      e.preventDefault();
      void saveOrShareSnapshot(btnSnapshot);
      return;
    }

    // Quiet companion gestures (1-4) and umbrella toggle (U)
    if (engine.isCompanionMode() && !e.repeat) {
      if (e.key === '1') {
        e.preventDefault();
        engine.sendEmote('nod');
        return;
      }
      if (e.key === '2') {
        e.preventDefault();
        engine.sendEmote('wave');
        return;
      }
      if (e.key === '3') {
        e.preventDefault();
        engine.sendEmote('cold');
        return;
      }
      if (e.key === '4') {
        e.preventDefault();
        engine.sendEmote('safe');
        return;
      }
      if ((e.code === 'KeyU' || e.key === 'u' || e.key === 'U') && activeProfile.avatar.carry === 'umbrella') {
        e.preventDefault();
        const open = engine.toggleUmbrella();
        btnUmbrella.setAttribute('aria-pressed', open ? 'true' : 'false');
        return;
      }
    }

    const moveId = moveKeyId(e);
    if (moveId) {
      e.preventDefault();
      if (!heldMoveKeys.has(moveId)) {
        heldMoveKeys.add(moveId);
        pushMoveInput();
      }
      return;
    }

    const isE = e.code === 'KeyE' || e.key === 'e' || e.key === 'E';
    const isSpace = e.code === 'Space' || e.key === ' ';
    const isEnterOnPill = e.key === 'Enter' && document.activeElement === actionPill;
    if (!isE && !isSpace && !isEnterOnPill) return;

    // Let Space/Enter activate a focused HUD button or link normally.
    const active = document.activeElement;
    const onOtherControl =
      active instanceof HTMLElement &&
      active !== actionPill &&
      active !== canvas &&
      (active.tagName === 'BUTTON' || active.tagName === 'A');
    if ((isSpace || e.key === 'Enter') && onOtherControl) return;

    e.preventDefault();
    if (e.repeat) return;
    pressAction('key');
  });

  window.addEventListener('keyup', (e) => {
    if (captureMode) return;
    const moveId = moveKeyId(e);
    if (moveId) {
      // Release both aliases (e.g. 'w' typed under a different layout).
      heldMoveKeys.delete(moveId);
      heldMoveKeys.delete(e.code);
      pushMoveInput();
      return;
    }
    if (e.code === 'KeyE' || e.key === 'e' || e.key === 'E' || e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
      releaseHold('key');
    }
  });

  window.addEventListener('blur', releaseAllInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !captureMode) {
      releaseAllInput();
      openPause();
    }
  });

  // --- Canvas pointer / touch: tap-to-walk, tap Jacky to stop, hold on objects
  const localCss = (e: PointerEvent): { x: number; y: number } => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!playing || captureMode) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture errors.
    }
    focusGame();
    const pt = localCss(e);
    engine.handlePointerDown(pt.x, pt.y, e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (captureMode) return;
    const pt = localCss(e);
    engine.handlePointerMove(pt.x, pt.y, e.pointerId);
  });
  const endCanvasPointer = (e: PointerEvent): void => {
    if (captureMode) return;
    const pt = localCss(e);
    engine.handlePointerUp(pt.x, pt.y, e.pointerId);
    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore.
    }
  };
  canvas.addEventListener('pointerup', endCanvasPointer);
  canvas.addEventListener('pointercancel', endCanvasPointer);
  canvas.addEventListener('pointerleave', () => {
    if (!captureMode) engine.handlePointerLeave();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const ro = new ResizeObserver(() => engine.resize());
  ro.observe(canvas);
  window.addEventListener('resize', () => {
    engine.resize();
    renderRoomBadge();
  });

  // Keep the context pill glued to its in-world object.
  const followPill = (): void => {
    positionActionPill();
    window.requestAnimationFrame(followPill);
  };

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------

  applyLanguage(settings.lang);
  if (captureMode) {
    titleScreen.hidden = true;
    hud.hidden = true;
    document.documentElement.classList.add('ui-ready');
  }
  engine.resize();
  engine.startLoop();
  if (!captureMode) window.requestAnimationFrame(followPill);

  // Loading: the loader shows only if this takes longer than a beat (CSS delay). Progress is
  // reported by assetLoader as each image settles.
  const setProgress = (done: number, total: number): void => {
    const f = total > 0 ? Math.min(1, Math.max(0.04, done / total)) : 0;
    loaderFill.style.transform = `scaleX(${f.toFixed(3)})`;
    titleLoader.setAttribute('aria-valuenow', String(Math.round(f * 100)));
  };
  const loaded = await loadPixelAssets(setProgress);
  setProgress(1, 1);
  loadedAssets = loaded;
  engine.setAssets(loaded);
  if (!captureMode) paintWardrobeIcons();

  if (!captureMode) {
    void fetchCommunityLedger().then((summary) => {
      ledgerSummary = summary;
      renderLedgerUi();
    });
  }

  if (captureMode) {
    engine.resize();
    engine.enterCaptureShot(captureShot);
  } else {
    // Reveal the title only once the backdrop has actually been drawn and the display face is in,
    // so there is never an empty canvas or a fallback-font flash under the lockup.
    await displayFontReady(1200);
    await nextFrame();
    await nextFrame();
    btnStart.disabled = false;
    document.documentElement.classList.add('ui-ready');
  }

  // Automation / capture API (exposed once assets are ready).
  const api = {
    ready: true,
    getScene: () => engine.getScene(),
    getState: () => engine.getState(),
    getCompanionState: () => engine.getCompanionState(),
    getLang: () => settings.lang,
    getContextAction: () => (currentAction ? { ...currentAction } : null),
    stepFrame: (dt = 1 / 30) => engine.stepFrame(dt),
    enterCaptureShot: (shot: number) => {
      document.body.classList.add('capture-mode');
      engine.resize();
      engine.enterCaptureShot(Math.min(6, Math.max(1, Math.round(shot))) as CaptureShot);
    },
    isCaptureMode: () => engine.isCaptureMode(),
    start: () => {
      if (!playing) startGame(false);
    },
    openRegister: () => openRegister(),
    joinCompanionWalk: (profile?: Partial<WalkerProfile>, roomCode?: string) =>
      joinCompanionWalk(profile, roomCode, false),
    sendEmote: (emote: EmoteKey) => engine.sendEmote(emote),
    toggleUmbrella: () => {
      const open = engine.toggleUmbrella();
      btnUmbrella.setAttribute('aria-pressed', open ? 'true' : 'false');
      return open;
    },
    setMoveInput: (x: number, y: number) => engine.setMoveInput(x, y),
    worldToCss: (wx: number, wy: number) => engine.worldToCss(wx, wy),
    triggerAction: () => engine.triggerContextAction(),
    setActionHeld: (held: boolean) => engine.setActionHeld(held),
    setDoorToggleMode: (on: boolean) => setDoorToggle(on),
    setLanguage: (lang: Lang) => applyLanguage(lang === 'zh' ? 'zh' : 'en'),
    pause: () => openPause(),
    resume: () => closePause(),
    replay: () => replay(),
    isPaused: () => engine.isPaused(),
    isMuted: () => sound.isMuted(),
    isReducedMotion: () => settings.reducedMotion,
    isCaptionsOn: () => settings.captions,
    isDoorToggleMode: () => settings.doorToggle,
  };
  const w = window as unknown as Record<string, unknown>;
  w.__theWayHome = api;
  w.__homeForDinner = api;
  document.body.dataset.ready = 'true';
}

void bootstrap();
