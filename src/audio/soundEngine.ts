/**
 * The Way Home / 回家的路 — hybrid Web Audio mix:
 * real recorded CC0/PD/CC-BY sound effects + original winter Christmas piano/strings score,
 * with seamless procedural fallback while loading or in offline/headless contexts.
 *
 * Signal flow
 *   sources ─┬─ sfxBus ──────────────┬──────────────► mix
 *            │                       └─► space reverb (generated IR per scene, A/B crossfaded) ─► mix
 *            ├─ outdoorBus ─► "wall" low-pass ─► outdoorLevel ─► ambBus ─► mix
 *            ├─ indoorBus  ─► indoorLevel ──────────────────────► ambBus
 *            └─ musicBus   (original winter score: scene-adaptive level + LPF + train duck) ────► mix
 *   mix ─► DC-block HPF (22 Hz) ─► pause duck (gain + LPF) ─► trim ─► compressor/limiter
 *       ─► soft-clip ceiling (−1 dBFS, linear below −3 dBFS) ─► mute ─► destination
 *
 * - Every envelope starts at ~0 and ramps (≥2 ms); looped beds are seam-crossfaded;
 *   continuous beds only ever move by setTargetAtTime, so nothing can click.
 * - Deterministic when constructed with a seed (offline harness and montage render):
 *   no Math.random(), no network fetches, and the ambient scheduler is driven by tickScheduler().
 */

export type SoundScene = 'title' | 'subway_platform' | 'street' | 'last_block' | 'building' | 'apartment';
export type FootstepSurface = 'tile' | 'pavement' | 'snow' | 'wood' | 'slipper';

export interface SoundEngineOptions {
  /** Render into this context (e.g. an OfflineAudioContext) instead of creating an AudioContext. */
  context?: BaseAudioContext;
  /** Seeded RNG for deterministic renders. Omit for Math.random. */
  seed?: number;
  /** Set false to keep every ambience bed silent (isolated foley renders). Default true. */
  beds?: boolean;
}

/** 'christmas' enables the original winter piano/strings score; 'dinner' = pad only; 'none' = silent score. */
export const MUSIC: 'none' | 'dinner' | 'christmas' = 'christmas';

/** Seconds between ambient-scheduler ticks (random diegetic details). */
export const SCHEDULER_TICK = 0.25;

const ENV = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

function audioAssetUrl(file: string): string {
  const base = ENV.BASE_URL ?? './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}assets/audio/${file}`;
}

type SampleKey =
  | 'subwayTrain'
  | 'subwayAmbience'
  | 'snowFootsteps'
  | 'cityWinterNight'
  | 'doorOpenClose'
  | 'bowlClink'
  | 'kitchenSimmer'
  | 'sleighBells'
  | 'christmasMusic';

const SAMPLE_FILES: Record<SampleKey, string> = {
  subwayTrain: 'subway_train.ogg',
  subwayAmbience: 'subway_ambience.ogg',
  snowFootsteps: 'snow_footsteps.ogg',
  cityWinterNight: 'city_winter_night.ogg',
  doorOpenClose: 'door_open_close.ogg',
  bowlClink: 'bowl_clink.ogg',
  kitchenSimmer: 'kitchen_simmer.ogg',
  sleighBells: 'sleigh_bells.ogg',
  christmasMusic: 'christmas_music.ogg',
};

// Exact sprite coordinates (seconds) matching build_sfx.py
const SNOW_STEP_SLOTS = 8;
const SNOW_STEP_STRIDE = 0.8;
const DOOR_OPEN_SLICE: readonly [number, number] = [0.0, 0.6];
const DOOR_CLOSE_SLICE: readonly [number, number] = [1.0, 0.66];
const BOWL_PLACE_SLICE: readonly [number, number] = [0.0, 1.28];
const CHOPSTICK_SLICE: readonly [number, number] = [1.4, 0.5];

type NoiseColor = 'white' | 'pink' | 'brown';

interface NoiseOpts {
  color?: NoiseColor;
  type?: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  gain: number;
  attack?: number;
  hold?: number;
  decay: number;
  at?: number;
  pan?: number;
  panEnd?: number;
  dest?: AudioNode;
}

interface ToneOpts {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  gain: number;
  attack?: number;
  hold?: number;
  decay: number;
  at?: number;
  pan?: number;
  detune?: number;
  lowpass?: number;
  dest?: AudioNode;
}

interface SceneMix {
  wind: number;
  windFreq: number;
  city: number;
  rumble: number;
  stationAir: number;
  hum: number;
  crowd: number;
  room: number;
  fridge: number;
  radiator: number;
  simmer: number;
  outdoorCutoff: number;
  outdoorLevel: number;
  indoorLevel: number;
}

interface SpaceDef {
  /** RT60 of the low band, seconds. */
  rt: number;
  /** High-band RT as a fraction of rt (snow and soft furnishings absorb highs). */
  hf: number;
  /** Pre-delay before the diffuse tail, seconds. */
  pre: number;
  /** Discrete early reflections: [time s, relative gain]. */
  er: Array<[number, number]>;
  /** Send level from the foley bus. */
  wet: number;
}

interface ReverbSlot {
  scene: SoundScene;
  send: GainNode;
  conv: ConvolverNode;
  out: GainNode;
  releasedAt: number;
}

interface Walla {
  out: GainNode;
  sources: AudioScheduledSourceNode[];
}

// Gain staging (linear). Bus trims are applied before the limiter; the compressor's
// automatic make-up gain (~+3 dB with these settings) is included in the harness numbers.
const MASTER_TRIM = 4.0;
const AMB_TRIM = 1.0;
const SFX_TRIM = 1.0;
const EPS = 0.0001;
const SOFT_CLIP_KNEE = 0.708; // −3 dBFS: purely linear below this
const SOFT_CLIP_CEIL = 0.891; // −1 dBFS absolute ceiling

// Jacky's quiet hum on the snowy stretch home (playQuietHum).
const HUM_LEVEL = 0.011; // phrase peak into sfxBus: under the snow crunch, never a feature
const HUM_COOLDOWN = 20; // seconds; at most one hum per 20 s of context time
const HUM_GLIDE = 0.11; // portamento between notes, seconds
/** D3 E3 G3 A3 G3 (major pentatonic, baritone): [Hz, seconds held, relative swell]. ~4.1 s. */
const HUM_PHRASE: Array<[number, number, number]> = [
  [146.83, 0.72, 0.85],
  [164.81, 0.66, 0.9],
  [196.0, 0.82, 1.0],
  [220.0, 0.74, 0.92],
  [196.0, 1.16, 0.78],
];

const SCENE_MIX: Record<SoundScene, SceneMix> = {
  title: {
    wind: 0.05, windFreq: 320, city: 0, rumble: 0, stationAir: 0, hum: 0, crowd: 0,
    room: 0, fridge: 0, radiator: 0, simmer: 0,
    outdoorCutoff: 1600, outdoorLevel: 1, indoorLevel: 0,
  },
  subway_platform: {
    wind: 0.012, windFreq: 260, city: 0, rumble: 0.11, stationAir: 0.045, hum: 0.010, crowd: 0,
    room: 0, fridge: 0, radiator: 0, simmer: 0,
    outdoorCutoff: 3000, outdoorLevel: 1, indoorLevel: 0,
  },
  street: {
    wind: 0.22, windFreq: 420, city: 0.08, rumble: 0.012, stationAir: 0, hum: 0, crowd: 0,
    room: 0, fridge: 0, radiator: 0, simmer: 0,
    outdoorCutoff: 5200, outdoorLevel: 1, indoorLevel: 0,
  },
  last_block: {
    wind: 0.18, windFreq: 400, city: 0.065, rumble: 0, stationAir: 0, hum: 0, crowd: 0.5,
    room: 0, fridge: 0, radiator: 0, simmer: 0,
    outdoorCutoff: 4800, outdoorLevel: 1, indoorLevel: 0,
  },
  building: {
    wind: 0.15, windFreq: 380, city: 0.065, rumble: 0, stationAir: 0, hum: 0, crowd: 0,
    room: 0.04, fridge: 0, radiator: 0.02, simmer: 0,
    outdoorCutoff: 3600, outdoorLevel: 0.9, indoorLevel: 0.7,
  },
  apartment: {
    wind: 0.08, windFreq: 340, city: 0.04, rumble: 0, stationAir: 0, hum: 0, crowd: 0,
    room: 0.06, fridge: 0.008, radiator: 0.008, simmer: 0.025,
    outdoorCutoff: 3400, outdoorLevel: 0.9, indoorLevel: 0.6,
  },
};

const SPACES: Record<SoundScene, SpaceDef> = {
  title: { rt: 1.0, hf: 0.5, pre: 0.01, er: [], wet: 0 },
  // Tiled, concrete, long and bright with a clear slap off the far wall.
  subway_platform: {
    rt: 1.8, hf: 0.55, pre: 0.012, wet: 0.28,
    er: [[0.011, 0.5], [0.019, 0.42], [0.031, 0.35], [0.047, 0.3], [0.066, 0.22], [0.089, 0.16], [0.14, 0.12]],
  },
  // Brownstone facades give a short slap; snow eats the highs.
  street: { rt: 0.85, hf: 0.35, pre: 0.008, wet: 0.12, er: [[0.038, 0.35], [0.072, 0.2], [0.115, 0.14]] },
  last_block: { rt: 0.95, hf: 0.38, pre: 0.008, wet: 0.13, er: [[0.029, 0.38], [0.061, 0.24], [0.097, 0.15]] },
  // Small hard tiled vestibule: dense, early, bright.
  building: {
    rt: 0.75, hf: 0.7, pre: 0.003, wet: 0.24,
    er: [[0.004, 0.6], [0.007, 0.5], [0.011, 0.45], [0.016, 0.38], [0.023, 0.3]],
  },
  // Small furnished kitchen: short and dark.
  apartment: { rt: 0.3, hf: 0.45, pre: 0.004, wet: 0.14, er: [[0.006, 0.4], [0.01, 0.3], [0.015, 0.22]] },
};

/**
 * Pin a node to 2 channels. Web Audio otherwise sizes a node to its widest input
 * ('max' mode), so a bus that is mono flips to stereo when the first panned one-shot
 * connects, and a BiquadFilter/Convolver downstream starts the new channel from a zeroed
 * state: an audible click. Every bus and every node on the master chain is stereo always.
 */
function stereo<T extends AudioNode>(node: T): T {
  node.channelCount = 2;
  node.channelCountMode = 'explicit';
  node.channelInterpretation = 'speakers';
  return node;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function isSoundScene(s: string): s is SoundScene {
  return s in SCENE_MIX;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SoundEngine {
  private readonly opts: SoundEngineOptions;
  private rand: () => number;

  private ctx: BaseAudioContext | null = null;
  private realtime: AudioContext | null = null;
  private mix: GainNode | null = null;
  private muteGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private duckFilter: BiquadFilterNode | null = null;
  private ambBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;

  private outdoorBus: GainNode | null = null;
  private outdoorWall: BiquadFilterNode | null = null;
  private outdoorLevel: GainNode | null = null;
  private indoorBus: GainNode | null = null;
  private indoorLevel: GainNode | null = null;

  private whiteBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;
  private brownBuf: AudioBuffer | null = null;

  // Continuous beds
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private cityGain: GainNode | null = null;
  private rumbleGain: GainNode | null = null;
  private stationAirGain: GainNode | null = null;
  private humGain: GainNode | null = null;
  private crowd: Walla | null = null;
  private roomGain: GainNode | null = null;
  private fridgeGain: GainNode | null = null;
  private radiatorGain: GainNode | null = null;
  private simmerGain: GainNode | null = null;
  private family: Walla | null = null;
  private warmthGain: GainNode | null = null;

  // Real recorded SFX & original winter Christmas score buffers + bed nodes
  private samples: Partial<Record<SampleKey, AudioBuffer>> = {};
  private sampleSources: AudioBufferSourceNode[] = [];
  private subwayBedGain: GainNode | null = null;
  private cityBedGain: GainNode | null = null;
  private simmerBedGain: GainNode | null = null;
  private christmasMusicGain: GainNode | null = null;
  private christmasMusicFilter: BiquadFilterNode | null = null;
  private christmasMusicDuck: GainNode | null = null;
  private loadGen = 0;
  private lastSnowSlot = -1;

  private reverbs: ReverbSlot[] = [];
  private irCache = new Map<SoundScene, AudioBuffer>();

  private muted = false;
  private paused = false;
  private started = false;
  private scene: SoundScene = 'title';
  private santaLevel = 0;
  private indoorMuffled = false;
  private dinnerWarmth = 0;
  private doorDriven = false;
  private doorOpen = 0;
  private doorClosing = false;
  private intervalId: number | null = null;
  private tickCount = 0;
  private lastHumAt = Number.NEGATIVE_INFINITY;

  constructor(opts: SoundEngineOptions = {}) {
    this.opts = opts;
    this.rand = opts.seed === undefined ? Math.random : mulberry32(opts.seed);
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  public start(): void {
    if (this.started) {
      if (this.realtime && this.realtime.state === 'suspended') void this.realtime.resume();
      return;
    }
    let ctx: BaseAudioContext;
    if (this.opts.context) {
      ctx = this.opts.context;
    } else {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.realtime = new AudioCtx({ latencyHint: 'interactive' });
      ctx = this.realtime;
    }
    this.ctx = ctx;
    this.buildMasterChain(ctx);

    this.whiteBuf = this.createNoiseBuffer(ctx, 'white');
    this.pinkBuf = this.createNoiseBuffer(ctx, 'pink');
    this.brownBuf = this.createNoiseBuffer(ctx, 'brown');

    if (this.opts.beds !== false) this.setupBeds(ctx);
    if (MUSIC === 'dinner') this.setupWarmthPad(ctx);
    this.started = true;
    this.applySceneMix(0.05);
    this.applyWalls(0.05);
    this.applyWarmth(0.05);
    this.switchReverb(true);

    if (this.realtime) {
      this.intervalId = window.setInterval(() => this.onTick(), SCHEDULER_TICK * 1000);
      void this.loadSampleAssets(ctx, ++this.loadGen);
    }
  }

  public dispose(): void {
    this.loadGen++;
    if (this.intervalId !== null) window.clearInterval(this.intervalId);
    this.intervalId = null;
    for (const src of this.sampleSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    this.sampleSources = [];
    this.subwayBedGain = null;
    this.cityBedGain = null;
    this.simmerBedGain = null;
    this.christmasMusicGain = null;
    this.christmasMusicFilter = null;
    this.christmasMusicDuck = null;
    this.samples = {};
    void this.realtime?.close();
    this.realtime = null;
    this.ctx = null;
    this.started = false;
  }

  /** Offline harness: run one ambient-scheduler tick (realtime contexts tick on their own). */
  public tickScheduler(): void {
    this.onTick();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.muteGain) return;
    const now = this.ctx.currentTime;
    this.muteGain.gain.cancelScheduledValues(now);
    this.muteGain.gain.setTargetAtTime(muted ? 0 : 1, now, 0.06);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Pause menu: duck about 12 dB and darken; resume restores. */
  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx || !this.duckGain || !this.duckFilter) return;
    const now = this.ctx.currentTime;
    this.duckGain.gain.setTargetAtTime(paused ? 0.25 : 1, now, 0.12);
    this.duckFilter.frequency.setTargetAtTime(paused ? 900 : 20000, now, 0.12);
  }

  /** Accepts any scene id; unknown ids fall back to the quiet title bed. */
  public setScene(scene: string): void {
    const next = isSoundScene(scene) ? scene : 'title';
    const changed = next !== this.scene;
    this.scene = next;
    if (this.scene !== 'last_block') this.santaLevel = 0;
    if (this.scene !== 'apartment') {
      this.indoorMuffled = false;
      this.dinnerWarmth = 0;
    }
    this.doorDriven = false;
    this.doorOpen = 0;
    this.doorClosing = false;
    if (!this.started) return;
    // Scene transitions dissolve over ~0.9 s; tc 0.3 s puts the beds at 95% in ~0.9 s.
    this.applySceneMix(0.3);
    this.applyWalls(0.3);
    this.applyWarmth(0.6);
    if (changed) this.switchReverb(false);
  }

  /**
   * Apartment door shut: outdoor beds fall behind the wall, the kitchen comes close.
   */
  public setIndoorMuffled(muffled: boolean): void {
    const wasMuffled = this.indoorMuffled;
    this.indoorMuffled = muffled;
    if (!this.started) return;
    this.applyWalls(0.35);
    this.applySceneMix(0.8);
    if (muffled && !wasMuffled) this.playDoorClose();
  }

  /** 0..1 dinner settle: the family's conversation resumes and the room relaxes. */
  public setDinnerWarmth(amount: number): void {
    const v = clamp01(amount);
    if (Math.abs(v - this.dinnerWarmth) < 0.01 && v !== 0 && v !== 1) return;
    this.dinnerWarmth = v;
    this.applyWarmth(0.6);
  }

  /**
   * 0..1 how open the door of the current space is (building outer door, apartment
   * front door before it shuts). Opens the outdoor wall; the street closes off as it shuts.
   */
  public setDoorOpenness(open: number): void {
    const v = clamp01(open);
    if (this.doorDriven && Math.abs(v - this.doorOpen) < 0.01 && v !== 0 && v !== 1) return;
    this.doorClosing = v < this.doorOpen;
    this.doorDriven = true;
    this.doorOpen = v;
    if (!this.started) return;
    this.applyWalls(0.06);
  }

  /** Alias kept for compatibility with external callers. */
  public setDoorOpen(open: number): void {
    this.setDoorOpenness(open);
  }

  /** 0..1 festive crowd presence on the SantaCon block. */
  public setLastBlockMix(santaLevel = 0, _doorProx?: number): void {
    this.santaLevel = clamp01(santaLevel);
    if (!this.started) return;
    this.applySceneMix(0.8);
    this.applyMusicMix(0.8);
  }

  // ---------------------------------------------------------------------------
  // Master chain, mix helpers
  // ---------------------------------------------------------------------------

  private buildMasterChain(ctx: BaseAudioContext): void {
    const muteGain = stereo(ctx.createGain());
    muteGain.gain.value = this.muted ? 0 : 1;
    muteGain.connect(ctx.destination);
    this.muteGain = muteGain;

    // Soft-clip ceiling: linear below −3 dBFS, tanh knee to −1 dBFS. Input pre-scaled by
    // 0.5 so the curve covers ±2.0 (6 dB over full scale) before it saturates.
    const pre = stereo(ctx.createGain());
    pre.gain.value = 0.5;
    const shaper = stereo(ctx.createWaveShaper());
    const n = 8193;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = ((i / (n - 1)) * 2 - 1) * 2;
      const a = Math.abs(u);
      const y =
        a <= SOFT_CLIP_KNEE
          ? a
          : SOFT_CLIP_KNEE + (SOFT_CLIP_CEIL - SOFT_CLIP_KNEE) * Math.tanh((a - SOFT_CLIP_KNEE) / (SOFT_CLIP_CEIL - SOFT_CLIP_KNEE));
      curve[i] = Math.sign(u) * y;
    }
    shaper.curve = curve;
    shaper.oversample = '4x';
    pre.connect(shaper);
    shaper.connect(muteGain);

    const comp = stereo(ctx.createDynamicsCompressor());
    comp.threshold.value = -10;
    comp.knee.value = 4;
    comp.ratio.value = 12;
    comp.attack.value = 0.002;
    comp.release.value = 0.18;
    comp.connect(pre);

    const trim = stereo(ctx.createGain());
    trim.gain.value = MASTER_TRIM;
    trim.connect(comp);

    const duck = stereo(ctx.createGain());
    duck.gain.value = this.paused ? 0.25 : 1;
    duck.connect(trim);
    this.duckGain = duck;
    const duckLp = stereo(ctx.createBiquadFilter());
    duckLp.type = 'lowpass';
    duckLp.frequency.value = this.paused ? 900 : 20000;
    duckLp.Q.value = 0.5;
    duckLp.connect(duck);
    this.duckFilter = duckLp;

    const dc = stereo(ctx.createBiquadFilter());
    dc.type = 'highpass';
    dc.frequency.value = 22;
    dc.Q.value = 0.707;
    dc.connect(duckLp);

    const mix = stereo(ctx.createGain());
    mix.gain.value = 1;
    mix.connect(dc);
    this.mix = mix;

    this.ambBus = this.makeGain(AMB_TRIM, mix);
    this.sfxBus = this.makeGain(SFX_TRIM, mix);
    this.musicBus = this.makeGain(MUSIC === 'none' ? 0 : MUSIC === 'christmas' ? 1.0 : 0.2, mix);

    const wall = stereo(ctx.createBiquadFilter());
    wall.type = 'lowpass';
    wall.frequency.value = SCENE_MIX[this.scene].outdoorCutoff;
    wall.Q.value = 0.5;
    this.outdoorLevel = this.makeGain(1, this.ambBus);
    wall.connect(this.outdoorLevel);
    this.outdoorWall = wall;
    this.outdoorBus = this.makeGain(1, wall);
    this.indoorLevel = this.makeGain(0, this.ambBus);
    this.indoorBus = this.makeGain(1, this.indoorLevel);
  }

  private applySceneMix(tc: number): void {
    if (!this.ctx) return;
    this.syncWallas();
    const now = this.ctx.currentTime;
    const m = SCENE_MIX[this.scene];
    const set = (g: GainNode | null, v: number) => g?.gain.setTargetAtTime(v, now, tc);
    const hasSubwayBed = !!this.subwayBedGain;
    const hasCityBed = !!this.cityBedGain;
    const hasSimmerBed = !!this.simmerBedGain;
    set(this.windGain, m.wind * (hasCityBed ? 0.62 : 1));
    this.windFilter?.frequency.setTargetAtTime(m.windFreq, now, tc);
    set(this.cityGain, m.city * (hasCityBed ? 0.25 : 1));
    set(this.rumbleGain, m.rumble * (hasSubwayBed ? 0.35 : 1));
    set(this.stationAirGain, m.stationAir);
    set(this.humGain, m.hum);
    // Real recorded ambient beds (crossfaded cleanly when decoded).
    set(this.subwayBedGain, this.scene === 'subway_platform' ? 0.095 : 0);
    const cityReal =
      this.scene === 'street' ? 0.105
      : this.scene === 'last_block' ? 0.085
      : this.scene === 'building' ? 0.068
      : this.scene === 'apartment' ? 0.048
      : this.scene === 'title' ? 0.032
      : 0;
    set(this.cityBedGain, cityReal);
    // Crowd walla on the block rises when the Santas gather and cheer.
    set(this.crowd?.out ?? null, this.scene === 'last_block' ? m.crowd * (0.35 + 0.65 * this.santaLevel) * 0.06 : 0);
    // Once the apartment door shuts the kitchen comes close: room, fridge and simmer lift.
    const close = this.scene === 'apartment' && this.indoorMuffled ? 1.25 : 1;
    set(this.roomGain, m.room * close);
    set(this.fridgeGain, m.fridge * close);
    set(this.radiatorGain, m.radiator);
    set(this.simmerGain, m.simmer * close * (hasSimmerBed ? 0.2 : 1));
    set(this.simmerBedGain, this.scene === 'apartment' ? 0.08 * close : 0);
    this.applyMusicMix(tc);
  }

  private applyWalls(tc: number): void {
    if (!this.ctx || !this.outdoorWall || !this.outdoorLevel || !this.indoorLevel) return;
    const now = this.ctx.currentTime;
    const m = SCENE_MIX[this.scene];
    let cutoff = m.outdoorCutoff;
    let outLevel = m.outdoorLevel;
    let inLevel = m.indoorLevel;
    if (this.scene === 'building' && this.doorDriven) {
      // Outer door: wide open lets the street in; shut leaves a dull wash through glass.
      cutoff = lerp(1100, 5000, this.doorOpen);
      outLevel = lerp(0.55, 1.0, this.doorOpen);
    }
    if (this.scene === 'apartment') {
      if (this.indoorMuffled) {
        cutoff = 350;
        outLevel = 0.22;
        inLevel = 1.0;
      } else if (this.doorDriven) {
        cutoff = lerp(500, m.outdoorCutoff, this.doorOpen);
        outLevel = lerp(0.4, m.outdoorLevel, this.doorOpen);
      }
    }
    this.outdoorWall.frequency.setTargetAtTime(cutoff, now, tc);
    this.outdoorLevel.gain.setTargetAtTime(outLevel, now, tc);
    this.indoorLevel.gain.setTargetAtTime(inLevel, now, tc);
  }

  private applyWarmth(tc: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const w = this.scene === 'apartment' ? this.dinnerWarmth : 0;
    // Conversation is present quietly from the greeting, pauses while he sits and eats,
    // then resumes as he settles (spec §4: "the conversation resumes").
    const talk = this.scene === 'apartment' ? 0.35 + 0.65 * w : 0;
    this.family?.out.gain.setTargetAtTime(talk * 0.045, now, tc);
    this.warmthGain?.gain.setTargetAtTime(MUSIC === 'dinner' ? w * 0.25 : 0, now, tc * 1.5);
    this.applyMusicMix(tc * 1.2);
  }

  /**
   * Scene-adaptive level and warmth filter for the original winter Christmas score:
   * subtly ducked in the subway, delicate outdoors, warming on SantaCon, blooming tenderly at dinner.
   */
  private applyMusicMix(tc: number): void {
    if (!this.ctx || !this.christmasMusicGain || !this.christmasMusicFilter) return;
    if (MUSIC !== 'christmas') {
      this.christmasMusicGain.gain.setTargetAtTime(0, this.ctx.currentTime, tc);
      return;
    }
    const now = this.ctx.currentTime;
    let level = 0.14;
    let cutoff = 11000;
    switch (this.scene) {
      case 'title':
        level = 0.15;
        cutoff = 12000;
        break;
      case 'subway_platform':
        level = 0.075;
        cutoff = 4200;
        break;
      case 'street':
        level = 0.14;
        cutoff = 10000;
        break;
      case 'last_block':
        level = 0.165 + this.santaLevel * 0.03;
        cutoff = 12500;
        break;
      case 'building':
        level = 0.16;
        cutoff = 11000;
        break;
      case 'apartment':
        level = 0.195 + this.dinnerWarmth * 0.095 + (this.indoorMuffled ? 0.02 : 0);
        cutoff = 18000;
        break;
    }
    this.christmasMusicGain.gain.setTargetAtTime(level, now, tc);
    this.christmasMusicFilter.frequency.setTargetAtTime(cutoff, now, tc);
  }

  /**
   * Asynchronously fetch and decode bundled real SFX and winter score (.ogg) in browser contexts.
   * Each asset fails gracefully back to procedural synthesis if missing or offline.
   */
  private async loadSampleAssets(ctx: BaseAudioContext, gen: number): Promise<void> {
    if (typeof fetch !== 'function') return;
    const entries = Object.entries(SAMPLE_FILES) as Array<[SampleKey, string]>;
    await Promise.all(
      entries.map(async ([key, file]) => {
        try {
          const resp = await fetch(audioAssetUrl(file));
          if (!resp.ok || gen !== this.loadGen || !this.started) return;
          const ab = await resp.arrayBuffer();
          if (gen !== this.loadGen || !this.started) return;
          const decoded = await ctx.decodeAudioData(ab);
          if (gen !== this.loadGen || !this.started || this.ctx !== ctx) return;
          this.samples[key] = decoded;
          this.onSampleDecoded(ctx, key, decoded);
        } catch {
          // Graceful fallback to existing procedural synthesis.
        }
      }),
    );
  }

  private onSampleDecoded(ctx: BaseAudioContext, key: SampleKey, buf: AudioBuffer): void {
    if (this.opts.beds !== false) {
      if (key === 'subwayAmbience' && !this.subwayBedGain && this.outdoorBus) {
        this.subwayBedGain = this.startLoopedSample(ctx, buf, this.outdoorBus);
        this.applySceneMix(0.6);
      } else if (key === 'cityWinterNight' && !this.cityBedGain && this.outdoorBus) {
        this.cityBedGain = this.startLoopedSample(ctx, buf, this.outdoorBus);
        this.applySceneMix(0.6);
      } else if (key === 'kitchenSimmer' && !this.simmerBedGain && this.indoorBus) {
        this.simmerBedGain = this.startLoopedSample(ctx, buf, this.indoorBus);
        this.applySceneMix(0.6);
      }
    }
    if (key === 'christmasMusic' && MUSIC === 'christmas' && !this.christmasMusicGain && this.musicBus) {
      const lp = stereo(ctx.createBiquadFilter());
      lp.type = 'lowpass';
      lp.frequency.value = 11000;
      lp.Q.value = 0.5;
      const duck = stereo(ctx.createGain());
      duck.gain.value = 1;
      const g = stereo(ctx.createGain());
      g.gain.value = 0;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(lp);
      lp.connect(duck);
      duck.connect(g);
      g.connect(this.musicBus);
      src.start(0);
      this.sampleSources.push(src);
      this.christmasMusicFilter = lp;
      this.christmasMusicDuck = duck;
      this.christmasMusicGain = g;
      this.applyMusicMix(1.0);
    }
  }

  private startLoopedSample(ctx: BaseAudioContext, buf: AudioBuffer, dest: AudioNode): GainNode {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = stereo(ctx.createGain());
    g.gain.value = 0;
    src.connect(g);
    g.connect(dest);
    src.start(0, this.rand() * Math.max(0.1, buf.duration * 0.5));
    this.sampleSources.push(src);
    return g;
  }

  private playSampleSlice(
    buf: AudioBuffer,
    opts: {
      offset?: number;
      duration?: number;
      gain: number;
      rate?: number;
      pan?: number;
      panEnd?: number;
      attack?: number;
      release?: number;
      at?: number;
      dest?: AudioNode;
    },
  ): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (opts.at ?? 0);
    const offset = Math.max(0, Math.min(buf.duration - 0.02, opts.offset ?? 0));
    const maxDur = Math.max(0.02, buf.duration - offset);
    const rate = opts.rate ?? 1;
    const rawDur = Math.min(maxDur, opts.duration ?? maxDur);
    const playDur = rawDur / rate;
    const attack = Math.max(0.004, Math.min(playDur * 0.35, opts.attack ?? 0.006));
    const release = Math.max(0.015, Math.min(playDur * 0.5, opts.release ?? 0.04));

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(rate, t0);

    const g = stereo(ctx.createGain());
    g.gain.value = 0;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(Math.max(EPS, opts.gain), t0 + attack);
    const fadeStart = Math.max(t0 + attack, t0 + playDur - release);
    g.gain.setValueAtTime(Math.max(EPS, opts.gain), fadeStart);
    g.gain.linearRampToValueAtTime(0, t0 + playDur);

    const dest = opts.dest ?? this.sfxBus;
    src.connect(g);
    g.connect(this.panNode(opts.pan, opts.panEnd, t0, t0 + playDur, dest));
    src.start(t0, offset, rawDur);
    src.stop(t0 + playDur + 0.02);
  }

  private makeGain(value: number, dest: AudioNode): GainNode {
    const g = stereo(this.ctx!.createGain());
    g.gain.value = value;
    g.connect(dest);
    return g;
  }

  private canPlay(): boolean {
    return !!this.ctx && !!this.sfxBus && !this.muted;
  }

  private createNoiseBuffer(ctx: BaseAudioContext, color: NoiseColor): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 3);
    const fade = Math.floor(ctx.sampleRate * 0.08);
    const total = len + fade;
    const d = new Float32Array(total);
    let last = 0;
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < total; i++) {
      const w = this.rand() * 2 - 1;
      if (color === 'white') {
        d[i] = w;
      } else if (color === 'pink') {
        // Paul Kellet's refined pink filter.
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else {
        last = (last + 0.035 * w) / 1.035;
        d[i] = last * 3.2;
      }
    }
    // Remove DC from the buffer so loops and one-shots never carry an offset.
    let mean = 0;
    for (let i = 0; i < total; i++) mean += d[i];
    mean /= total;
    for (let i = 0; i < total; i++) d[i] -= mean;
    // Crossfade the tail into the head so the loop seam is inaudible.
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      d[i] = d[i] * Math.sqrt(t) + d[len + i] * Math.sqrt(1 - t);
    }
    const out = ctx.createBuffer(1, len, ctx.sampleRate);
    out.getChannelData(0).set(d.subarray(0, len));
    return out;
  }

  private bufferFor(color: NoiseColor): AudioBuffer | null {
    return color === 'white' ? this.whiteBuf : color === 'pink' ? this.pinkBuf : this.brownBuf;
  }

  private loopNoise(
    ctx: BaseAudioContext,
    color: NoiseColor,
    type: BiquadFilterType,
    freq: number,
    q: number,
    dest: AudioNode,
  ): { gain: GainNode; filter: BiquadFilterNode } {
    const src = ctx.createBufferSource();
    src.buffer = this.bufferFor(color);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(0, this.rand() * 2.5);
    return { gain, filter };
  }

  private lfo(ctx: BaseAudioContext, freq: number, depth: number, target: AudioParam, type: OscillatorType = 'sine', track?: AudioScheduledSourceNode[]): OscillatorNode {
    const osc = ctx.createOscillator();
    track?.push(osc);
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = depth;
    osc.connect(g);
    g.connect(target);
    osc.start(0);
    return osc;
  }

  private setupBeds(ctx: BaseAudioContext): void {
    const outdoor = this.outdoorBus!;
    const indoor = this.indoorBus!;

    // Winter wind: two incommensurate gust LFOs so the gusting never repeats audibly.
    const wind = this.loopNoise(ctx, 'pink', 'bandpass', 380, 0.8, outdoor);
    const gust = ctx.createGain();
    gust.gain.value = 0.7;
    wind.gain.disconnect();
    wind.gain.connect(gust);
    gust.connect(outdoor);
    this.lfo(ctx, 0.09, 0.2, gust.gain);
    this.lfo(ctx, 0.037, 0.12, gust.gain);
    this.lfo(ctx, 0.09, 80, wind.filter.frequency);
    this.lfo(ctx, 0.053, 50, wind.filter.frequency);
    this.windGain = wind.gain;
    this.windFilter = wind.filter;

    // Distant city wash, muffled by snow.
    const city = this.loopNoise(ctx, 'brown', 'lowpass', 190, 0.6, outdoor);
    this.lfo(ctx, 0.021, 30, city.filter.frequency);
    this.cityGain = city.gain;
    // Subway tunnel rumble.
    this.rumbleGain = this.loopNoise(ctx, 'brown', 'lowpass', 95, 0.8, outdoor).gain;
    // Station ventilation air.
    this.stationAirGain = this.loopNoise(ctx, 'pink', 'bandpass', 700, 0.5, outdoor).gain;
    // Fluorescent ballast hum (120 Hz + harmonics, band-limited).
    {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 120;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 240;
      bp.Q.value = 1.2;
      const g = ctx.createGain();
      g.gain.value = 0;
      osc.connect(bp);
      bp.connect(g);
      g.connect(outdoor);
      osc.start(0);
      this.humGain = g;
    }

    // Apartment / vestibule room tone (band-passed so it is air, not sub-bass rumble).
    this.roomGain = this.loopNoise(ctx, 'brown', 'bandpass', 320, 0.45, indoor).gain;
    // Refrigerator compressor hum: 60 Hz fundamental plus a weak 120/180 Hz, slowly breathing.
    {
      const g = ctx.createGain();
      g.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      const body = ctx.createGain();
      body.gain.value = 0.8;
      lp.connect(body);
      body.connect(g);
      for (const [f, a] of [[60, 1], [120, 0.45], [180, 0.18]] as Array<[number, number]>) {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = a;
        o.connect(og);
        og.connect(lp);
        o.start(0);
      }
      this.lfo(ctx, 0.07, 0.2, body.gain);
      g.connect(indoor);
      this.fridgeGain = g;
    }
    // Radiator: soft steady steam hiss (band-limited; no bright 8 kHz+ fizz).
    this.radiatorGain = this.loopNoise(ctx, 'pink', 'bandpass', 3000, 0.7, indoor).gain;
    // Kitchen simmer, gently breathing.
    const simmer = this.loopNoise(ctx, 'pink', 'bandpass', 2400, 0.8, indoor);
    this.lfo(ctx, 0.23, 450, simmer.filter.frequency);
    this.simmerGain = simmer.gain;
  }

  /**
   * The walla voices are the most expensive beds, so they exist only in their own scene:
   * created on entry, faded and stopped (then garbage-collected) on exit.
   */
  private syncWallas(): void {
    const ctx = this.ctx;
    if (!ctx || this.opts.beds === false || !this.outdoorBus || !this.indoorBus) return;
    if (this.scene === 'last_block' && !this.crowd) {
      // SantaCon block: muffled nonverbal crowd, outdoors.
      this.crowd = this.makeWalla(ctx, this.outdoorBus, [
        [128, -0.6], [176, -0.3], [150, 0], [205, 0.35], [118, 0.6], [240, -0.1],
      ], 900);
    } else if (this.scene !== 'last_block' && this.crowd) {
      this.releaseWalla(this.crowd);
      this.crowd = null;
    }
    if (this.scene === 'apartment' && !this.family) {
      // Family conversation at the table: one adult and one child, never words.
      this.family = this.makeWalla(ctx, this.indoorBus, [[185, -0.25], [290, 0.3]], 1300);
    } else if (this.scene !== 'apartment' && this.family) {
      this.releaseWalla(this.family);
      this.family = null;
    }
  }

  private releaseWalla(w: Walla): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    w.out.gain.cancelScheduledValues(now);
    w.out.gain.setTargetAtTime(0, now, 0.3);
    for (const src of w.sources) src.stop(now + 2.5);
  }

  /**
   * Nonverbal "walla": per voice a band-limited buzz through two moving formants, gated
   * into syllables and phrases by summed LFOs through a half-wave rectifier.
   */
  private makeWalla(ctx: BaseAudioContext, dest: AudioNode, voices: Array<[number, number]>, lowpass: number): Walla {
    const out = stereo(ctx.createGain());
    out.gain.value = 0;
    const sources: AudioScheduledSourceNode[] = [];
    const lp = stereo(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.value = lowpass;
    lp.Q.value = 0.5;
    lp.connect(out);
    out.connect(dest);
    const rect = new Float32Array(1025);
    for (let i = 0; i < rect.length; i++) {
      const x = (i / (rect.length - 1)) * 2 - 1;
      rect[i] = x > 0 ? Math.min(1, x * 1.6) : 0;
    }
    voices.forEach(([f0, pan], vi) => {
      const r = () => this.rand();
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f0;
      sources.push(osc);
      this.lfo(ctx, 0.31 + r() * 0.4, 90, osc.detune, 'sine', sources); // intonation
      this.lfo(ctx, 2.1 + r() * 1.3, 35, osc.detune, 'sine', sources); // syllable pitch motion
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.value = 520 + vi * 30;
      f1.Q.value = 3;
      this.lfo(ctx, 3.3 + r() * 1.5, 180, f1.frequency, 'sine', sources);
      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.value = 1450 + vi * 60;
      f2.Q.value = 4;
      this.lfo(ctx, 2.7 + r() * 1.7, 420, f2.frequency, 'sine', sources);
      const f2g = ctx.createGain();
      f2g.gain.value = 0.55;
      osc.connect(f1);
      osc.connect(f2);
      f2.connect(f2g);
      const gate = ctx.createGain();
      gate.gain.value = 0;
      f1.connect(gate);
      f2g.connect(gate);
      // Gate control = rect(syllable + phrase + bias)
      const sum = ctx.createGain();
      sum.gain.value = 1;
      const syl = ctx.createOscillator();
      syl.frequency.value = 3.6 + r() * 1.8;
      this.lfo(ctx, 0.19 + r() * 0.2, 1.2, syl.frequency, 'sine', sources);
      const sylG = ctx.createGain();
      sylG.gain.value = 0.55;
      syl.connect(sylG);
      sylG.connect(sum);
      syl.start(0);
      sources.push(syl);
      const phrase = ctx.createOscillator();
      phrase.frequency.value = 0.11 + r() * 0.12;
      const phraseG = ctx.createGain();
      phraseG.gain.value = 0.7;
      phrase.connect(phraseG);
      phraseG.connect(sum);
      phrase.start(r() * 0.01);
      sources.push(phrase);
      const bias = ctx.createConstantSource();
      bias.offset.value = -0.15 + (vi % 2) * -0.1;
      bias.connect(sum);
      bias.start(0);
      sources.push(bias);
      const shaper = ctx.createWaveShaper();
      shaper.curve = rect;
      sum.connect(shaper);
      // Smooth the gate so syllable edges are soft (no buzz clicks).
      const smooth = ctx.createBiquadFilter();
      smooth.type = 'lowpass';
      smooth.frequency.value = 18;
      shaper.connect(smooth);
      smooth.connect(gate.gain);
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      gate.connect(p);
      p.connect(lp);
      osc.start(0);
    });
    return { out, sources };
  }

  private setupWarmthPad(ctx: BaseAudioContext): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    filter.Q.value = 0.6;
    const pad = ctx.createGain();
    pad.gain.value = 0;
    for (const [type, freq, level] of [
      ['triangle', 65.41, 0.16],
      ['sine', 98.0, 0.15],
      ['sine', 130.81, 0.17],
    ] as Array<[OscillatorType, number, number]>) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(g);
      g.connect(filter);
      osc.start(0);
    }
    filter.connect(pad);
    pad.connect(this.musicBus!);
    this.warmthGain = pad;
  }

  // ---------------------------------------------------------------------------
  // Spaces: generated impulse responses, A/B crossfaded per scene
  // ---------------------------------------------------------------------------

  private impulseFor(scene: SoundScene): AudioBuffer {
    const cached = this.irCache.get(scene);
    if (cached) return cached;
    const ctx = this.ctx!;
    const sp = SPACES[scene];
    const sr = ctx.sampleRate;
    const len = Math.max(256, Math.ceil((sp.pre + sp.rt * 1.1) * sr));
    const buf = ctx.createBuffer(2, len, sr);
    const sceneIdx = Object.keys(SPACES).indexOf(scene);
    const a = Math.exp((-2 * Math.PI * 1600) / sr);
    for (let ch = 0; ch < 2; ch++) {
      const rnd = mulberry32(9157 + sceneIdx * 31 + ch * 7);
      const d = buf.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const n = rnd() * 2 - 1;
        low = (1 - a) * n + a * low;
        const hi = n - low;
        if (t < sp.pre) continue;
        const td = t - sp.pre;
        const envL = Math.exp((-6.91 * td) / sp.rt);
        const envH = Math.exp((-6.91 * td) / (sp.rt * sp.hf));
        const fadeIn = Math.min(1, td / 0.006);
        d[i] = (low * 2.2 * envL + hi * envH) * fadeIn * 0.35;
      }
      sp.er.forEach(([tt, g], k) => {
        const jitter = ch === 0 ? 0 : (k % 2 ? 1 : -1) * 0.0011;
        const idx = Math.round((tt + jitter) * sr);
        const sign = rnd() < 0.5 ? -1 : 1;
        for (const [o, w] of [[-1, 0.5], [0, 1], [1, 0.5]] as Array<[number, number]>) {
          const j = idx + o;
          if (j > 0 && j < len) d[j] += sign * g * w;
        }
      });
      // Raised-cosine tail fade over the last 15% so the IR ends at exactly 0.
      const fadeLen = Math.floor(len * 0.15);
      for (let i = 0; i < fadeLen; i++) {
        d[len - fadeLen + i] *= 0.5 + 0.5 * Math.cos((Math.PI * i) / fadeLen);
      }
      let e = 0;
      for (let i = 0; i < len; i++) e += d[i] * d[i];
      const s = e > 0 ? 1 / Math.sqrt(e) : 0;
      for (let i = 0; i < len; i++) d[i] *= s;
    }
    this.irCache.set(scene, buf);
    return buf;
  }

  /** Harness only: the generated impulse response for a scene's space (null before start). */
  public getImpulseResponse(scene: string): AudioBuffer | null {
    if (!this.ctx || !isSoundScene(scene) || SPACES[scene].wet <= 0) return null;
    return this.impulseFor(scene);
  }

  private switchReverb(immediate: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.mix) return;
    const now = ctx.currentTime;
    // Release the active slot: its send fades, the tail rings out naturally.
    for (const s of this.reverbs) {
      if (s.releasedAt < 0) {
        s.send.gain.setTargetAtTime(0, now, immediate ? 0.01 : 0.25);
        s.releasedAt = now;
      }
    }
    // Drop slots whose tails have fully decayed (send faded > RT + 1.5 s ago).
    this.reverbs = this.reverbs.filter((s) => {
      const gone = s.releasedAt >= 0 && now - s.releasedAt > SPACES[s.scene].rt * 1.2 + 1.5;
      if (gone) {
        s.send.disconnect();
        s.conv.disconnect();
        s.out.disconnect();
      }
      return !gone;
    });
    const sp = SPACES[this.scene];
    if (sp.wet <= 0) return;
    const conv = stereo(ctx.createConvolver());
    conv.normalize = false;
    conv.buffer = this.impulseFor(this.scene);
    const send = stereo(ctx.createGain());
    send.gain.value = 0;
    send.gain.setValueAtTime(0, now);
    send.gain.setTargetAtTime(sp.wet, now, immediate ? 0.01 : 0.3);
    const out = stereo(ctx.createGain());
    out.gain.value = 1;
    this.sfxBus.connect(send);
    send.connect(conv);
    conv.connect(out);
    out.connect(this.mix);
    this.reverbs.push({ scene: this.scene, send, conv, out, releasedAt: -1 });
  }

  // ---------------------------------------------------------------------------
  // Ambient scheduler: sparse diegetic details (no music)
  // ---------------------------------------------------------------------------

  private onTick(): void {
    if (!this.ctx || this.muted) return;
    if (this.realtime && this.realtime.state !== 'running') return;
    if (this.opts.beds === false) return;
    this.tickCount++;
    const r = this.rand();
    switch (this.scene) {
      case 'subway_platform':
        if (r < 0.018) this.distantClack();
        else if (r < 0.026) this.tunnelSwell();
        break;
      case 'street':
        if (r < 0.014) this.carPass(this.rand() < 0.5 ? -1 : 1);
        break;
      case 'last_block':
        if (r < 0.03 + this.santaLevel * 0.05) this.jingle(0.008 + this.santaLevel * 0.012, 0, this.rand() * 1.2 - 0.6);
        else if (r < 0.04 + this.santaLevel * 0.05) this.carPass(this.rand() < 0.5 ? -1 : 1, 0.6);
        break;
      case 'building':
        if (r < 0.025) this.radiatorTick(0.6);
        break;
      case 'apartment': {
        const w = this.dinnerWarmth;
        if (r < 0.02) this.radiatorTick(this.indoorMuffled ? 1 : 0.6);
        else if (r < 0.05) this.simmerBubble();
        else if (r < 0.065 + w * 0.03) this.dishClink(this.indoorMuffled ? 1 : 0.6);
        else if (w > 0.5 && r < 0.12) this.chopstickTap();
        break;
      }
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Synthesis primitives
  // ---------------------------------------------------------------------------

  private panNode(pan: number | undefined, panEnd: number | undefined, at: number, end: number, dest: AudioNode): AudioNode {
    if (pan === undefined || !this.ctx) return dest;
    const p = this.ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, at);
    if (panEnd !== undefined) p.pan.linearRampToValueAtTime(panEnd, end);
    p.connect(dest);
    return p;
  }

  private envelope(g: GainNode, t0: number, peak: number, attack: number, hold: number, decay: number): number {
    // A GainNode's default value (1.0) applies until its first automation event;
    // zero it first so a source starting mid-quantum can't leak a click.
    g.gain.value = 0;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(Math.max(EPS, peak), t0 + attack);
    if (hold > 0) g.gain.setValueAtTime(Math.max(EPS, peak), t0 + attack + hold);
    const end = t0 + attack + hold + decay;
    g.gain.exponentialRampToValueAtTime(EPS, end);
    g.gain.linearRampToValueAtTime(0, end + 0.01);
    return end + 0.01;
  }

  private noise(o: NoiseOpts): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const buf = this.bufferFor(o.color ?? 'white');
    if (!buf) return;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const attack = Math.max(0.002, o.attack ?? 0.004);
    const hold = o.hold ?? 0;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = o.type ?? 'bandpass';
    const g = ctx.createGain();
    const end = this.envelope(g, t0, o.gain, attack, hold, o.decay);
    filter.frequency.setValueAtTime(o.freq, t0);
    if (o.freqEnd !== undefined) filter.frequency.exponentialRampToValueAtTime(o.freqEnd, end);
    filter.Q.value = o.q ?? 1;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.panNode(o.pan, o.panEnd, t0, end, o.dest ?? this.sfxBus));
    src.start(t0, this.rand() * 2.2);
    src.stop(end + 0.05);
  }

  private tone(o: ToneOpts): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const attack = Math.max(0.002, o.attack ?? 0.004);
    const hold = o.hold ?? 0;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    const g = ctx.createGain();
    const end = this.envelope(g, t0, o.gain, attack, hold, o.decay);
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.freqEnd !== undefined) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, end);
    if (o.detune) osc.detune.value = o.detune;
    if (o.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = o.lowpass;
      osc.connect(lp);
      lp.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(this.panNode(o.pan, undefined, t0, end, o.dest ?? this.sfxBus));
    osc.start(t0);
    osc.stop(end + 0.05);
  }

  private distantClack(): void {
    if (!this.outdoorBus) return;
    for (const at of [0, 0.15, 0.6, 0.75]) {
      this.noise({ color: 'brown', freq: 200, q: 2, gain: 0.05, attack: 0.008, decay: 0.08, at, dest: this.outdoorBus });
    }
  }

  private tunnelSwell(): void {
    if (!this.outdoorBus) return;
    this.noise({ color: 'brown', type: 'lowpass', freq: 120, freqEnd: 160, q: 0.7, gain: 0.1, attack: 2.2, hold: 0.6, decay: 2.8, pan: -0.5, panEnd: 0.3, dest: this.outdoorBus });
  }

  private carPass(dir: number, level = 1): void {
    if (!this.outdoorBus) return;
    // Tyres on slush: a filtered swell that pans across, brighter at its closest point.
    this.noise({ color: 'pink', type: 'bandpass', freq: 500, freqEnd: 380, q: 0.6, gain: 0.07 * level, attack: 1.4, decay: 1.8, pan: -0.8 * dir, panEnd: 0.8 * dir, dest: this.outdoorBus });
    this.noise({ color: 'white', type: 'bandpass', freq: 2600, freqEnd: 1800, q: 0.8, gain: 0.012 * level, attack: 1.3, decay: 1.2, pan: -0.8 * dir, panEnd: 0.8 * dir, dest: this.outdoorBus });
  }

  private radiatorTick(level: number): void {
    if (!this.indoorBus) return;
    const f = 900 + this.rand() * 500;
    this.noise({ color: 'white', freq: f, q: 6, gain: 0.05 * level, attack: 0.002, decay: 0.03, pan: 0.5, dest: this.indoorBus });
    this.tone({ freq: f * 0.5, gain: 0.01 * level, attack: 0.002, decay: 0.12, pan: 0.5, dest: this.indoorBus });
  }

  private simmerBubble(): void {
    if (!this.indoorBus) return;
    const f = 500 + this.rand() * 400;
    for (let i = 0; i < 2 + Math.floor(this.rand() * 3); i++) {
      this.tone({ freq: f * (1 + i * 0.13), freqEnd: f * 1.6, gain: 0.006, attack: 0.003, decay: 0.03, at: i * 0.06 + this.rand() * 0.04, pan: -0.45, dest: this.indoorBus });
    }
  }

  private dishClink(level: number): void {
    const f = 1650 + this.rand() * 450;
    this.tone({ freq: f, gain: 0.022 * level, attack: 0.003, decay: 0.18, pan: -0.3, dest: this.indoorBus ?? undefined });
    this.tone({ freq: f * 1.8, gain: 0.008 * level, attack: 0.003, decay: 0.1, pan: -0.3, dest: this.indoorBus ?? undefined });
  }

  private chopstickTap(): void {
    const f = 2100 + this.rand() * 500;
    const pan = this.rand() < 0.5 ? -0.35 : 0.3;
    this.noise({ color: 'white', freq: f, q: 5, gain: 0.03, attack: 0.002, decay: 0.015, pan, dest: this.indoorBus ?? undefined });
    this.tone({ freq: f * 0.62, gain: 0.006, attack: 0.002, decay: 0.08, pan, dest: this.indoorBus ?? undefined });
  }

  // ---------------------------------------------------------------------------
  // Foley (public API used by the engine)
  // ---------------------------------------------------------------------------

  /** Muffled NYC subway train departing: real canned metro traction/rail departure with procedural fallback. */
  public playTrainDepart(): void {
    if (!this.canPlay()) return;
    if (this.samples.subwayTrain && this.ctx) {
      this.playSampleSlice(this.samples.subwayTrain, {
        offset: 0,
        duration: 8.8,
        gain: 0.28,
        pan: -0.3,
        panEnd: 0.42,
        attack: 0.14,
        release: 1.1,
      });
      // Subtle low sub-rumble floor under the real recording
      this.noise({ color: 'brown', type: 'lowpass', freq: 95, freqEnd: 75, q: 0.7, gain: 0.08, attack: 0.8, hold: 1.4, decay: 2.8 });
      // Gently duck the Christmas score while the train pulls out, then recover smoothly
      if (this.christmasMusicDuck) {
        const now = this.ctx.currentTime;
        this.christmasMusicDuck.gain.cancelScheduledValues(now);
        this.christmasMusicDuck.gain.setTargetAtTime(0.55, now, 0.25);
        this.christmasMusicDuck.gain.setTargetAtTime(1.0, now + 4.8, 1.0);
      }
      return;
    }
    this.noise({ color: 'brown', type: 'lowpass', freq: 140, freqEnd: 110, q: 0.7, gain: 0.2, attack: 1.1, hold: 0.5, decay: 2.6 });
    this.tone({ type: 'sawtooth', freq: 70, freqEnd: 170, gain: 0.025, attack: 0.6, hold: 0.6, decay: 2.2, lowpass: 320, pan: -0.2 });
    this.noise({ color: 'pink', freq: 700, freqEnd: 1900, q: 0.7, gain: 0.07, attack: 1.2, decay: 2.2, pan: -0.7, panEnd: 0.8 });
    let t = 0.1;
    let gap = 0.44;
    for (let i = 0; i < 10; i++) {
      const v = 0.06 * (1 - i / 12);
      const pan = -0.6 + (i / 9) * 1.3;
      this.noise({ color: 'brown', freq: 230, q: 2.2, gain: v, attack: 0.006, decay: 0.08, at: t, pan });
      this.noise({ color: 'brown', freq: 230, q: 2.2, gain: v * 0.8, attack: 0.006, decay: 0.08, at: t + 0.12, pan });
      t += gap;
      gap = Math.max(0.2, gap * 0.88);
    }
  }

  /** Distinct, subtle surfaces: real canned snow crunch vs pavement vs tile vs warm wood/slippers. */
  public playFootstep(surface: FootstepSurface): void {
    if (!this.canPlay()) return;
    const pan = (this.rand() - 0.5) * 0.16;
    const r = 0.9 + this.rand() * 0.2;
    const k = 0.7; // footstep level trim
    switch (surface) {
      case 'snow': {
        if (this.samples.snowFootsteps) {
          let slot = Math.floor(this.rand() * SNOW_STEP_SLOTS);
          if (slot === this.lastSnowSlot) slot = (slot + 1) % SNOW_STEP_SLOTS;
          this.lastSnowSlot = slot;
          this.playSampleSlice(this.samples.snowFootsteps, {
            offset: slot * SNOW_STEP_STRIDE + 0.01,
            duration: 0.62,
            gain: 0.145 * r,
            rate: 0.94 + this.rand() * 0.12,
            pan,
            attack: 0.006,
            release: 0.055,
          });
          break;
        }
        // Compacting crunch fallback: tiny bright ice grains over a soft padded thud.
        this.noise({ color: 'brown', type: 'lowpass', freq: 260, q: 0.7, gain: k * 0.2 * r, attack: 0.015, decay: 0.11, pan });
        const grains = 6 + Math.floor(this.rand() * 4);
        for (let i = 0; i < grains; i++) {
          this.noise({
            color: 'white',
            freq: 2400 + this.rand() * 2600,
            q: 1.6,
            gain: k * (0.05 + this.rand() * 0.06) * r,
            attack: 0.004,
            decay: 0.012 + this.rand() * 0.018,
            at: 0.01 + this.rand() * 0.12,
            pan,
          });
        }
        break;
      }
      case 'pavement':
        this.noise({ color: 'white', freq: 1500 * r, q: 1.1, gain: k * 0.16, attack: 0.002, decay: 0.045, pan });
        this.noise({ color: 'brown', type: 'lowpass', freq: 320, q: 0.8, gain: k * 0.22 * r, attack: 0.003, decay: 0.05, pan });
        this.noise({ color: 'white', freq: 3200, q: 0.9, gain: k * 0.04, attack: 0.01, decay: 0.05, at: 0.03, pan });
        break;
      case 'tile':
        // Hard heel click; the room (tiled platform or vestibule) supplies the reflection.
        this.noise({ color: 'white', freq: 2500 * r, q: 1.4, gain: k * 0.2, attack: 0.002, decay: 0.04, pan });
        this.tone({ type: 'triangle', freq: 190 * r, freqEnd: 130, gain: k * 0.11, attack: 0.002, decay: 0.045, pan });
        break;
      case 'wood':
        this.tone({ type: 'triangle', freq: 150 * r, freqEnd: 92, gain: k * 0.11, attack: 0.003, decay: 0.08, pan });
        this.noise({ color: 'brown', freq: 520, q: 1.8, gain: k * 0.1, attack: 0.003, decay: 0.06, pan });
        this.noise({ color: 'white', freq: 1900, q: 3, gain: k * 0.012, attack: 0.02, decay: 0.05, at: 0.05, pan }); // board creak tick
        break;
      case 'slipper':
        this.noise({ color: 'brown', freq: 680 * r, q: 0.7, gain: k * 0.13, attack: 0.02, decay: 0.1, pan });
        this.noise({ color: 'pink', freq: 1800, q: 0.6, gain: k * 0.025, attack: 0.03, decay: 0.08, pan });
        break;
    }
  }

  /**
   * Brass latch. Opening: bolt retract + catch + swing. When the engine reports the door
   * closing (setDoorOpenness), it plays the shut instead: thud, latch catch, glass rattle.
   */
  public playDoorLatch(): void {
    if (!this.canPlay()) return;
    if (this.doorDriven && this.doorClosing && this.doorOpen < 0.2) {
      this.doorShut(this.scene === 'building');
      return;
    }
    if (this.samples.doorOpenClose) {
      this.playSampleSlice(this.samples.doorOpenClose, {
        offset: DOOR_OPEN_SLICE[0],
        duration: DOOR_OPEN_SLICE[1],
        gain: 0.19,
        rate: 0.97 + this.rand() * 0.06,
        pan: 0.08,
        attack: 0.004,
        release: 0.04,
      });
      this.playDoorSwing(0.14);
      return;
    }
    this.noise({ color: 'white', freq: 3200, q: 4, gain: 0.14, attack: 0.002, decay: 0.016 });
    this.tone({ freq: 2650, gain: 0.02, attack: 0.002, decay: 0.09 });
    this.noise({ color: 'white', freq: 2400, q: 3.5, gain: 0.1, attack: 0.002, decay: 0.02, at: 0.085 });
    this.tone({ type: 'triangle', freq: 185, freqEnd: 110, gain: 0.08, attack: 0.003, decay: 0.1, at: 0.085 });
    this.playDoorSwing(0.15);
  }

  /** Soft air movement of a door swinging, with a whisper of hinge. */
  public playDoorSwing(delay = 0): void {
    if (!this.canPlay()) return;
    this.noise({ color: 'brown', freq: 320, freqEnd: 520, q: 0.8, gain: 0.06, attack: 0.2, decay: 0.6, at: delay, pan: 0.1 });
    this.tone({ type: 'triangle', freq: 440, freqEnd: 520, gain: 0.005, attack: 0.15, decay: 0.3, at: delay + 0.05, lowpass: 900 });
  }

  private doorShut(glass: boolean): void {
    if (this.samples.doorOpenClose) {
      this.playSampleSlice(this.samples.doorOpenClose, {
        offset: DOOR_CLOSE_SLICE[0],
        duration: DOOR_CLOSE_SLICE[1],
        gain: 0.19,
        rate: 0.96 + this.rand() * 0.06,
        pan: 0.08,
        attack: 0.004,
        release: 0.05,
      });
      if (glass) {
        for (let i = 0; i < 3; i++) {
          this.noise({ color: 'white', freq: 3400 + i * 260, q: 9, gain: 0.012 * (1 - i / 4), attack: 0.002, decay: 0.03, at: 0.14 + i * 0.022, pan: 0.15 });
        }
      }
      return;
    }
    // Heavy door body meeting the frame, the latch catching, the glass pane buzzing.
    this.noise({ color: 'brown', freq: 380, freqEnd: 260, q: 0.8, gain: 0.05, attack: 0.08, decay: 0.12 });
    this.tone({ type: 'triangle', freq: 95, freqEnd: 58, gain: 0.14, attack: 0.003, decay: 0.2, at: 0.1 });
    this.noise({ color: 'brown', type: 'lowpass', freq: 240, q: 0.7, gain: 0.16, attack: 0.003, decay: 0.14, at: 0.1 });
    this.noise({ color: 'white', freq: 3000, q: 4, gain: 0.08, attack: 0.002, decay: 0.018, at: 0.115 });
    if (glass) {
      for (let i = 0; i < 4; i++) {
        this.noise({ color: 'white', freq: 3400 + i * 260, q: 9, gain: 0.018 * (1 - i / 5), attack: 0.002, decay: 0.03, at: 0.13 + i * 0.022, pan: 0.15 });
      }
    }
  }

  /** Apartment door closing behind him: the street falls away. */
  public playDoorClose(): void {
    if (!this.canPlay()) return;
    if (this.samples.doorOpenClose) {
      this.playSampleSlice(this.samples.doorOpenClose, {
        offset: DOOR_CLOSE_SLICE[0],
        duration: DOOR_CLOSE_SLICE[1],
        gain: 0.18,
        at: 0.12,
        pan: -0.06,
        attack: 0.004,
        release: 0.06,
      });
      return;
    }
    this.noise({ color: 'brown', freq: 420, freqEnd: 300, q: 0.8, gain: 0.04, attack: 0.15, decay: 0.25 });
    this.tone({ type: 'triangle', freq: 110, freqEnd: 66, gain: 0.14, attack: 0.004, decay: 0.18, at: 0.32 });
    this.noise({ color: 'brown', type: 'lowpass', freq: 220, q: 0.7, gain: 0.1, attack: 0.003, decay: 0.12, at: 0.32 });
    this.noise({ color: 'white', freq: 2800, q: 3, gain: 0.06, attack: 0.002, decay: 0.02, at: 0.34 });
  }

  /** Quiet hallway wall light switch click. */
  public playSwitchClick(): void {
    if (!this.canPlay()) return;
    this.noise({ color: 'white', freq: 4200, q: 3, gain: 0.14, attack: 0.002, decay: 0.009 });
    this.noise({ color: 'white', freq: 1800, q: 2, gain: 0.07, attack: 0.002, decay: 0.02, at: 0.004 });
    this.tone({ freq: 620, gain: 0.03, attack: 0.002, decay: 0.025, at: 0.003 });
  }

  /** Soft pocket rustle and a brief clink of keys. */
  public playKeysReach(): void {
    if (!this.canPlay()) return;
    this.noise({ color: 'pink', freq: 1600, q: 0.8, gain: 0.05, attack: 0.04, decay: 0.18 });
    for (const at of [0.14, 0.2, 0.27, 0.31]) {
      const f = 3200 + this.rand() * 2000;
      this.tone({ freq: f, gain: 0.025 + this.rand() * 0.01, attack: 0.002, decay: 0.12 + this.rand() * 0.08, at, pan: 0.15 });
      this.tone({ freq: f * 2.76, gain: 0.008, attack: 0.002, decay: 0.06, at, pan: 0.15 });
    }
  }

  /** Soft fabric brush-off of winter snow from coat shoulders. */
  public playSnowBrush(): void {
    if (!this.canPlay()) return;
    [0, 0.28, 0.52].forEach((at, i) => {
      const pan = i % 2 === 0 ? -0.2 : 0.2;
      this.noise({ color: 'pink', freq: 2200, freqEnd: 1300, q: 0.6, gain: 0.1, attack: 0.05, decay: 0.2, at, pan });
      for (let k = 0; k < 3; k++) {
        this.noise({ color: 'white', type: 'highpass', freq: 5200, q: 0.7, gain: 0.01, attack: 0.002, decay: 0.012, at: at + 0.08 + k * 0.05, pan });
      }
    });
  }

  /** Signature dinner moment: ceramic bowl sliding across wood, then a real ceramic placement ring. */
  public playCeramicBowl(): void {
    if (!this.canPlay()) return;
    // Gentle ceramic foot sliding across the wooden table
    this.noise({ color: 'brown', freq: 900, freqEnd: 700, q: 1.4, gain: 0.045, attack: 0.07, hold: 0.12, decay: 0.1 });
    if (this.samples.bowlClink) {
      this.playSampleSlice(this.samples.bowlClink, {
        offset: BOWL_PLACE_SLICE[0],
        duration: BOWL_PLACE_SLICE[1],
        gain: 0.21,
        rate: 0.98 + this.rand() * 0.04,
        at: 0.24,
        pan: 0.06,
        attack: 0.004,
        release: 0.12,
      });
      return;
    }
    this.noise({ color: 'pink', freq: 2400, q: 1.2, gain: 0.015, attack: 0.08, hold: 0.1, decay: 0.1 });
    const at = 0.32;
    this.tone({ type: 'triangle', freq: 200, freqEnd: 86, gain: 0.1, attack: 0.004, decay: 0.14, at });
    const partials: Array<[number, number, number]> = [
      [1180, 0.036, 0.9],
      [2140, 0.021, 0.55],
      [3290, 0.01, 0.3],
    ];
    for (const [f, g, d] of partials) {
      this.tone({ freq: f, gain: g, attack: 0.003, decay: d, at });
      this.tone({ freq: f * 1.003, gain: g * 0.5, attack: 0.003, decay: d * 0.9, at });
    }
  }

  /** Alias kept for callers invoking playBowlPlace. */
  public playBowlPlace(): void {
    this.playCeramicBowl();
  }

  /** Bamboo chopsticks / tableware set down beside the bowl. */
  public playChopsticks(): void {
    if (!this.canPlay()) return;
    if (this.samples.bowlClink) {
      this.playSampleSlice(this.samples.bowlClink, {
        offset: CHOPSTICK_SLICE[0],
        duration: CHOPSTICK_SLICE[1],
        gain: 0.14,
        rate: 0.96 + this.rand() * 0.08,
        pan: -0.08,
        attack: 0.004,
        release: 0.05,
      });
      return;
    }
    this.noise({ color: 'white', freq: 1150, q: 3, gain: 0.07, attack: 0.002, decay: 0.03 });
    this.tone({ type: 'triangle', freq: 1100, freqEnd: 800, gain: 0.06, attack: 0.002, decay: 0.04 });
    this.noise({ color: 'white', freq: 1500, q: 3, gain: 0.06, attack: 0.002, decay: 0.03, at: 0.07 });
    this.tone({ type: 'triangle', freq: 1450, freqEnd: 1050, gain: 0.05, attack: 0.002, decay: 0.04, at: 0.07 });
    this.tone({ freq: 2400, gain: 0.012, attack: 0.002, decay: 0.06, at: 0.14 });
  }

  /** Paper bag crinkle. */
  public playPaperRustle(): void {
    if (!this.canPlay()) return;
    this.noise({ color: 'pink', freq: 1800, q: 1.2, gain: 0.07, attack: 0.03, decay: 0.24 });
    for (let i = 0; i < 6; i++) {
      this.noise({
        color: 'white',
        freq: 2500 + this.rand() * 1600,
        q: 1.5,
        gain: 0.035 + this.rand() * 0.035,
        attack: 0.002,
        decay: 0.02 + this.rand() * 0.03,
        at: this.rand() * 0.25,
      });
    }
  }

  /** Wooden chair legs gliding over floorboards, settling with a light tap. */
  public playChairMove(): void {
    if (!this.canPlay()) return;
    this.noise({ color: 'brown', freq: 240, freqEnd: 330, q: 3, gain: 0.15, attack: 0.04, hold: 0.1, decay: 0.26 });
    this.noise({ color: 'white', freq: 900, freqEnd: 1100, q: 2.5, gain: 0.014, attack: 0.04, hold: 0.1, decay: 0.2 });
    this.tone({ type: 'triangle', freq: 160, freqEnd: 100, gain: 0.07, attack: 0.003, decay: 0.08, at: 0.42 });
  }

  /** Bodega cat purr: amplitude-modulated low rumble. */
  public playCatPurr(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxBus || !this.brownBuf) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.brownBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const am = ctx.createGain();
    am.gain.value = 0.55;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 25;
    const depth = ctx.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth);
    depth.connect(am.gain);
    const out = ctx.createGain();
    const end = this.envelope(out, t0, 0.1, 0.25, 0.9, 0.5);
    src.connect(lp);
    lp.connect(am);
    am.connect(out);
    out.connect(this.sfxBus);
    src.start(t0, this.rand() * 1.5);
    lfo.start(t0);
    src.stop(end + 0.05);
    lfo.stop(end + 0.05);
  }

  /**
   * Past the SantaCon block, on the quiet snowy stretch home: Jacky, tired after the shift,
   * humming five unhurried notes to himself under his breath. A closed-mouth "mm": one voice
   * (sine + triangle fundamental, soft 2nd harmonic) gliding between pitches, shaped by a low
   * nasal formant (~320 Hz) and a faint upper one (~850 Hz) behind closed lips, with a slow
   * tiny vibrato and a whisper of breath through the nose, ending in a soft exhale.
   * Sits under the snow crunch; at most once per HUM_COOLDOWN seconds; skipped while paused.
   */
  public playQuietHum(): void {
    if (!this.canPlay() || this.paused || !this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (now - this.lastHumAt < HUM_COOLDOWN) return;
    this.lastHumAt = now;

    const t0 = now + 0.03;
    const starts: number[] = [];
    let end = t0;
    for (const [, dur] of HUM_PHRASE) {
      starts.push(end);
      end += dur;
    }
    const stopAt = end + 0.06;
    const last = HUM_PHRASE.length - 1;
    const nodes: AudioNode[] = [];
    const sources: AudioScheduledSourceNode[] = [];
    const track = <T extends AudioNode>(n: T): T => {
      nodes.push(n);
      return n;
    };

    // Voice: three partials sharing one legato pitch contour (scoop in, glide, sag at the end).
    const voice = track(ctx.createGain());
    const partials: Array<[OscillatorType, number, number]> = [
      ['sine', 1, 0.6],
      ['triangle', 1, 0.32],
      ['sine', 2, 0.14],
    ];
    const oscs: OscillatorNode[] = [];
    for (const [type, mult, level] of partials) {
      const osc = track(ctx.createOscillator());
      osc.type = type;
      const f = osc.frequency;
      f.setValueAtTime(HUM_PHRASE[0][0] * mult * 0.985, t0);
      f.exponentialRampToValueAtTime(HUM_PHRASE[0][0] * mult, t0 + 0.16);
      for (let i = 1; i <= last; i++) {
        f.setValueAtTime(HUM_PHRASE[i - 1][0] * mult, starts[i] - HUM_GLIDE * 0.5);
        f.exponentialRampToValueAtTime(HUM_PHRASE[i][0] * mult, starts[i] + HUM_GLIDE * 0.5);
      }
      f.setValueAtTime(HUM_PHRASE[last][0] * mult, end - 0.5);
      f.exponentialRampToValueAtTime(HUM_PHRASE[last][0] * mult * 0.992, end);
      const pg = track(ctx.createGain());
      pg.gain.value = level;
      osc.connect(pg);
      pg.connect(voice);
      oscs.push(osc);
      sources.push(osc);
    }

    // Vibrato (~4.8 Hz) settling in from nothing to ±4 cents, plus a slower ±2 cent drift.
    const vib = track(ctx.createOscillator());
    vib.frequency.value = 4.6 + this.rand() * 0.4;
    const vibDepth = track(ctx.createGain());
    vibDepth.gain.value = 0;
    vibDepth.gain.setValueAtTime(0, t0);
    vibDepth.gain.linearRampToValueAtTime(2, t0 + 0.5);
    vibDepth.gain.linearRampToValueAtTime(4, end - 0.6);
    vibDepth.gain.linearRampToValueAtTime(2.5, end);
    const drift = track(ctx.createOscillator());
    drift.frequency.value = 0.35 + this.rand() * 0.15;
    const driftDepth = track(ctx.createGain());
    driftDepth.gain.value = 2;
    vib.connect(vibDepth);
    drift.connect(driftDepth);
    for (const o of oscs) {
      vibDepth.connect(o.detune);
      driftDepth.connect(o.detune);
    }
    sources.push(vib, drift);

    // Closed mouth: low nasal formant + faint upper formant + dry chest body, behind the lips.
    const lips = track(ctx.createBiquadFilter());
    lips.type = 'lowpass';
    lips.frequency.value = 1900;
    lips.Q.value = 0.5;
    const branches: Array<[BiquadFilterType, number, number, number]> = [
      ['bandpass', 320, 1.1, 0.9],
      ['bandpass', 850, 2.8, 0.22],
      ['lowpass', 520, 0.5, 0.55],
    ];
    for (const [type, freq, q, level] of branches) {
      const filter = track(ctx.createBiquadFilter());
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const bg = track(ctx.createGain());
      bg.gain.value = level;
      voice.connect(filter);
      filter.connect(bg);
      bg.connect(lips);
    }

    // Phrase envelope: soft onset, a gentle swell on each note, a small dip through each glide,
    // and the last note easing away as the breath runs out.
    const out = track(stereo(ctx.createGain()));
    const g = out.gain;
    g.value = 0;
    g.setValueAtTime(0, t0);
    g.linearRampToValueAtTime(HUM_LEVEL * HUM_PHRASE[0][2], t0 + 0.3);
    for (let i = 0; i < last; i++) {
      const swell = HUM_LEVEL * HUM_PHRASE[i][2];
      const next = starts[i + 1];
      g.linearRampToValueAtTime(swell * 0.92, next - HUM_GLIDE * 0.5);
      g.linearRampToValueAtTime(swell * 0.8, next);
      g.linearRampToValueAtTime(HUM_LEVEL * HUM_PHRASE[i + 1][2], next + 0.2);
    }
    const tail = HUM_LEVEL * HUM_PHRASE[last][2];
    g.linearRampToValueAtTime(tail * 0.7, end - 0.75);
    g.linearRampToValueAtTime(tail * 0.12, end - 0.12);
    g.exponentialRampToValueAtTime(EPS, end);
    g.linearRampToValueAtTime(0, end + 0.01);
    lips.connect(out);
    out.connect(this.sfxBus);

    // Breath: a whisper of air through the nose under the hum, then one soft exhale.
    this.noise({ color: 'pink', freq: 1300, freqEnd: 900, q: 0.7, gain: HUM_LEVEL * 0.32, attack: 0.5, hold: end - t0 - 1.5, decay: 1.0, at: t0 - now });
    this.noise({ color: 'pink', freq: 800, freqEnd: 600, q: 0.8, gain: HUM_LEVEL * 0.55, attack: 0.1, decay: 0.55, at: end - now - 0.12 });

    // Release every node once all sources have ended.
    let live = sources.length;
    for (const s of sources) {
      s.onended = () => {
        if (--live > 0) return;
        for (const n of nodes) n.disconnect();
      };
      s.start(t0);
      s.stop(stopAt);
    }
  }

  /**
   * Jacky hands a warm bamboo-leaf zongzi from his paper bag to a tired night-shift neighbor:
   * a short waxy leaf-and-paper rustle (~140 ms), then its soft weight settling into a gloved
   * hand with a barely-there warm body underneath.
   */
  public playZongziHandover(): void {
    if (!this.canPlay()) return;
    const pan = 0.12;
    // Leaf and paper: waxier and lower than the bag crinkle.
    this.noise({ color: 'pink', freq: 1500, freqEnd: 1050, q: 0.9, gain: 0.05, attack: 0.018, decay: 0.12, pan });
    for (let i = 0; i < 4; i++) {
      this.noise({
        color: 'white',
        freq: 1900 + this.rand() * 1300,
        q: 2.2,
        gain: 0.014 + this.rand() * 0.012,
        attack: 0.002,
        decay: 0.014 + this.rand() * 0.016,
        at: 0.01 + this.rand() * 0.1,
        pan,
      });
    }
    // Settling into the hand: felt-soft low contact and a faint warm wooden body.
    this.noise({ color: 'brown', type: 'lowpass', freq: 300, q: 0.7, gain: 0.05, attack: 0.006, decay: 0.07, at: 0.11, pan });
    this.tone({ type: 'triangle', freq: 205, freqEnd: 150, gain: 0.022, attack: 0.004, decay: 0.12, at: 0.11, pan, lowpass: 700 });
    this.tone({ freq: 172, gain: 0.006, attack: 0.03, decay: 0.32, at: 0.12, pan, lowpass: 600 });
  }

  /** Accessible pedestrian signal: a short locator-style double beep from the pole. */
  public playWalkChime(): void {
    if (!this.canPlay()) return;
    this.tone({ freq: 880, gain: 0.035, attack: 0.004, decay: 0.09, pan: 0.35, lowpass: 2400 });
    this.tone({ freq: 880, gain: 0.035, attack: 0.004, decay: 0.09, at: 0.16, pan: 0.35, lowpass: 2400 });
  }

  /** Apartment door opening onto the family: real door latch, swing, and the warm room spilling out. */
  public playDoorGreeting(): void {
    if (!this.canPlay()) return;
    if (this.samples.doorOpenClose) {
      this.playSampleSlice(this.samples.doorOpenClose, {
        offset: DOOR_OPEN_SLICE[0],
        duration: DOOR_OPEN_SLICE[1],
        gain: 0.18,
        pan: 0.06,
        attack: 0.004,
        release: 0.05,
      });
      this.playDoorSwing(0.08);
    } else {
      this.noise({ color: 'white', freq: 2900, q: 4, gain: 0.09, attack: 0.002, decay: 0.018 });
      this.playDoorSwing(0.06);
    }
    if (MUSIC === 'dinner' && this.musicBus) {
      [261.63, 329.63, 392.0].forEach((f, i) => {
        this.tone({ type: 'triangle', freq: f, gain: 0.04, attack: 0.25, decay: 2.6, at: 0.15 + i * 0.07, lowpass: 1200, dest: this.musicBus! });
      });
    }
  }

  /** Jacky blowing gently on hot noodles. */
  public playSoftBlow(): void {
    if (!this.canPlay()) return;
    this.noise({ color: 'pink', freq: 950, freqEnd: 700, q: 1.6, gain: 0.1, attack: 0.14, decay: 0.45 });
    this.noise({ color: 'pink', type: 'bandpass', freq: 3200, q: 0.8, gain: 0.008, attack: 0.12, decay: 0.35 });
  }

  /** Cars easing to a stop in slush: a soft tyre hiss settling into a low idle. No squeal. */
  public playCarBrake(): void {
    if (!this.canPlay()) return;
    this.noise({ color: 'pink', freq: 1100, freqEnd: 600, q: 0.7, gain: 0.04, attack: 0.25, decay: 0.9, pan: 0.3 });
    this.tone({ type: 'sawtooth', freq: 38, gain: 0.02, attack: 0.6, hold: 0.8, decay: 1.2, at: 0.5, lowpass: 140, pan: 0.3 });
  }

  /** Small soft object contact (hat, slippers on the mat): a felt-damped tok. */
  public playSoftPop(): void {
    if (!this.canPlay()) return;
    this.tone({ type: 'triangle', freq: 260, freqEnd: 180, gain: 0.06, attack: 0.004, decay: 0.08, lowpass: 1200 });
    this.noise({ color: 'pink', freq: 900, q: 0.8, gain: 0.03, attack: 0.004, decay: 0.05 });
  }

  public playRatSqueak(): void {
    if (!this.canPlay()) return;
    // Far and small (director: peaks at or below −30 dBFS, never a startle).
    this.tone({ freq: 3400, freqEnd: 4200, gain: 0.005, attack: 0.01, decay: 0.06, pan: -0.4 });
    this.tone({ freq: 3800, freqEnd: 3200, gain: 0.004, attack: 0.01, decay: 0.05, at: 0.09, pan: -0.4 });
    for (let i = 0; i < 4; i++) {
      this.noise({ color: 'white', freq: 3000, q: 2, gain: 0.003, attack: 0.003, decay: 0.01, at: 0.15 + i * 0.05, pan: -0.4 + i * 0.1 });
    }
  }

  public playWindGust(): void {
    if (!this.canPlay()) return;
    this.noise({ color: 'pink', freq: 280, freqEnd: 600, q: 1.6, gain: 0.12, attack: 0.3, decay: 0.8, dest: this.outdoorBus ?? undefined });
  }

  public playSelectCue(): void {
    if (!this.canPlay()) return;
    this.tone({ type: 'triangle', freq: 660, gain: 0.025, attack: 0.006, decay: 0.08, lowpass: 2000 });
  }

  /**
   * Kept for API stability; intentionally silent (director: SantaCon is "making room",
   * not a cheer). The block's crowd walla still follows setLastBlockMix.
   */
  public playSantaCheer(): void {
    // no-op
  }

  private jingle(volume: number, at = 0, pan = 0): void {
    if (this.samples.sleighBells) {
      this.playSampleSlice(this.samples.sleighBells, {
        offset: this.rand() * Math.max(0.1, this.samples.sleighBells.duration - 1.2),
        duration: 1.05,
        gain: Math.min(0.09, volume * 3.8),
        rate: 0.96 + this.rand() * 0.08,
        at,
        pan,
        attack: 0.08,
        release: 0.32,
        dest: this.outdoorBus ?? undefined,
      });
      return;
    }
    for (let i = 0; i < 3; i++) {
      const f = 2350 + this.rand() * 900;
      this.tone({ freq: f, gain: volume, attack: 0.002, decay: 0.22, at: at + i * 0.045, pan, dest: this.outdoorBus ?? undefined });
      this.tone({ freq: f * 1.5, gain: volume * 0.35, attack: 0.002, decay: 0.12, at: at + i * 0.045, pan, dest: this.outdoorBus ?? undefined });
    }
  }

  // ---------------------------------------------------------------------------
  // Legacy v0.7 API (kept so older callers still compile; quiet & safe)
  // ---------------------------------------------------------------------------

  public playPhoneChime(): void {
    if (!this.canPlay()) return;
    this.tone({ freq: 587.33, gain: 0.04, attack: 0.012, decay: 0.3 });
    this.tone({ freq: 880, gain: 0.04, attack: 0.012, decay: 0.3, at: 0.12 });
  }

  public playSubwayChime(): void {
    if (!this.canPlay()) return;
    this.tone({ freq: 659.25, gain: 0.05, attack: 0.02, decay: 0.5 });
    this.tone({ freq: 523.25, gain: 0.05, attack: 0.02, decay: 0.5, at: 0.28 });
  }

  public playCrosswalkClick(): void {
    this.playSwitchClick();
  }

  public playWarmAck(): void {
    this.playSelectCue();
  }

  public playDoorUnlock(): void {
    this.playKeysReach();
  }

  public playWashHands(): void {
    if (!this.canPlay()) return;
    this.noise({ color: 'pink', freq: 1450, q: 0.7, gain: 0.06, attack: 0.25, hold: 1.0, decay: 0.4, dest: this.indoorBus ?? undefined });
  }

  public playLampLightUp(_stepIndex?: number): void {
    // Streetlights are already lit; intentionally silent.
  }

  public playPigeonCoo(): void {
    if (!this.canPlay()) return;
    this.tone({ freq: 420, freqEnd: 360, gain: 0.025, attack: 0.05, decay: 0.3, lowpass: 700 });
  }
}
