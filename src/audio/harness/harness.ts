/**
 * Offline audio harness (dev only; not part of the shipped bundle).
 *
 * Served by `vite` at /src/audio/harness/index.html. Renders the real SoundEngine into an
 * OfflineAudioContext, so the numbers describe exactly what the game produces.
 * Driven by src/audio/harness/run.mjs (Playwright).
 */
import { SCHEDULER_TICK, SoundEngine } from '../soundEngine';

export interface TimelineEvent {
  /** Seconds from render start. */
  t: number;
  /** SoundEngine method name (play*, set*). */
  m: string;
  a?: unknown[];
}

export interface RenderRequest {
  duration: number;
  events: TimelineEvent[];
  seed?: number;
  beds?: boolean;
  /** Scene set before start() (so its space and beds are already settled at t=0). */
  scene?: string;
  sampleRate?: number;
}

const SR = 48000;

function quantum(t: number, sr: number): number {
  return Math.round((t * sr) / 128) * 128 / sr;
}

function call(engine: SoundEngine, ev: TimelineEvent): void {
  const fn = (engine as unknown as Record<string, unknown>)[ev.m];
  if (typeof fn === 'function') (fn as (...a: unknown[]) => void).apply(engine, ev.a ?? []);
  else throw new Error(`SoundEngine has no method ${ev.m}`);
}

export async function render(req: RenderRequest): Promise<AudioBuffer> {
  const sr = req.sampleRate ?? SR;
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: Math.ceil(req.duration * sr), sampleRate: sr });
  const engine = new SoundEngine({ context: ctx, seed: req.seed ?? 1, beds: req.beds ?? true });
  if (req.scene) engine.setScene(req.scene);
  engine.start();

  // Group events by render quantum; add ambient-scheduler ticks.
  const groups = new Map<number, TimelineEvent[]>();
  const add = (t: number, ev: TimelineEvent) => {
    const q = quantum(Math.max(0, t), sr);
    const list = groups.get(q) ?? [];
    list.push(ev);
    groups.set(q, list);
  };
  for (const ev of req.events) add(ev.t, ev);
  for (let t = SCHEDULER_TICK; t < req.duration; t += SCHEDULER_TICK) add(t, { t, m: 'tickScheduler' });

  const times = [...groups.keys()].sort((x, y) => x - y);
  for (const q of times) {
    const evs = groups.get(q)!;
    if (q <= 0) {
      evs.forEach((ev) => call(engine, ev));
      continue;
    }
    if (q >= req.duration) continue;
    void ctx.suspend(q).then(() => {
      evs.forEach((ev) => call(engine, ev));
      void ctx.resume();
    });
  }
  return ctx.startRendering();
}

/** 32-bit float stereo WAV, base64 (so out-of-range samples survive for analysis). */
export function toWavBase64(buf: AudioBuffer): string {
  const n = buf.length;
  const ch = buf.numberOfChannels;
  const dataBytes = n * ch * 4;
  const ab = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(ab);
  const wr = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  wr(0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  wr(8, 'WAVE');
  wr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 3, true); // IEEE float
  v.setUint16(22, ch, true);
  v.setUint32(24, buf.sampleRate, true);
  v.setUint32(28, buf.sampleRate * ch * 4, true);
  v.setUint16(32, ch * 4, true);
  v.setUint16(34, 32, true);
  wr(36, 'data');
  v.setUint32(40, dataBytes, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      v.setFloat32(o, chans[c][i], true);
      o += 4;
    }
  }
  const bytes = new Uint8Array(ab);
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode(...bytes.subarray(i, i + CH));
  return btoa(s);
}

/** Every public foley method, the scene whose space it belongs to, and render length. */
export const FOLEY: Array<{ id: string; m: string; a?: unknown[]; scene: string; dur: number }> = [
  { id: 'playTrainDepart', m: 'playTrainDepart', scene: 'subway_platform', dur: 6.5 },
  { id: 'playFootstep_tile_subway', m: 'playFootstep', a: ['tile'], scene: 'subway_platform', dur: 3 },
  { id: 'playFootstep_tile_vestibule', m: 'playFootstep', a: ['tile'], scene: 'building', dur: 2 },
  { id: 'playFootstep_pavement', m: 'playFootstep', a: ['pavement'], scene: 'street', dur: 1.5 },
  { id: 'playFootstep_snow', m: 'playFootstep', a: ['snow'], scene: 'street', dur: 1.5 },
  { id: 'playFootstep_wood', m: 'playFootstep', a: ['wood'], scene: 'apartment', dur: 1.2 },
  { id: 'playFootstep_slipper', m: 'playFootstep', a: ['slipper'], scene: 'apartment', dur: 1.2 },
  { id: 'playDoorLatch', m: 'playDoorLatch', scene: 'building', dur: 2.5 },
  { id: 'playDoorSwing', m: 'playDoorSwing', scene: 'building', dur: 2 },
  { id: 'playDoorClose', m: 'playDoorClose', scene: 'apartment', dur: 2 },
  { id: 'playSwitchClick', m: 'playSwitchClick', scene: 'building', dur: 1.5 },
  { id: 'playKeysReach', m: 'playKeysReach', scene: 'building', dur: 2 },
  { id: 'playSnowBrush', m: 'playSnowBrush', scene: 'apartment', dur: 2 },
  { id: 'playCeramicBowl', m: 'playCeramicBowl', scene: 'apartment', dur: 2.5 },
  { id: 'playChopsticks', m: 'playChopsticks', scene: 'apartment', dur: 1.2 },
  { id: 'playPaperRustle', m: 'playPaperRustle', scene: 'apartment', dur: 1.5 },
  { id: 'playChairMove', m: 'playChairMove', scene: 'apartment', dur: 1.8 },
  { id: 'playCatPurr', m: 'playCatPurr', scene: 'street', dur: 2.6 },
  { id: 'playWalkChime', m: 'playWalkChime', scene: 'street', dur: 1.5 },
  { id: 'playCarBrake', m: 'playCarBrake', scene: 'street', dur: 3.8 },
  { id: 'playDoorGreeting', m: 'playDoorGreeting', scene: 'apartment', dur: 2 },
  { id: 'playSoftBlow', m: 'playSoftBlow', scene: 'apartment', dur: 1.5 },
  { id: 'playSoftPop', m: 'playSoftPop', scene: 'apartment', dur: 1 },
  { id: 'playRatSqueak', m: 'playRatSqueak', scene: 'subway_platform', dur: 2.5 },
  { id: 'playSantaCheer', m: 'playSantaCheer', scene: 'last_block', dur: 3 },
  { id: 'playWindGust', m: 'playWindGust', scene: 'street', dur: 2 },
  { id: 'playSelectCue', m: 'playSelectCue', scene: 'title', dur: 1 },
  { id: 'playPhoneChime', m: 'playPhoneChime', scene: 'title', dur: 1 },
  { id: 'playSubwayChime', m: 'playSubwayChime', scene: 'subway_platform', dur: 3 },
  { id: 'playWashHands', m: 'playWashHands', scene: 'apartment', dur: 2.5 },
  { id: 'playPigeonCoo', m: 'playPigeonCoo', scene: 'street', dur: 1.2 },
];

export async function renderFoley(id: string): Promise<string> {
  const f = FOLEY.find((x) => x.id === id);
  if (!f) throw new Error(`unknown foley id ${id}`);
  const buf = await render({ duration: f.dur, scene: f.scene, beds: false, events: [{ t: 0.05, m: f.m, a: f.a }] });
  return toWavBase64(buf);
}

export async function renderTimeline(req: RenderRequest): Promise<string> {
  return toWavBase64(await render(req));
}

/** The generated impulse response of every space, as WAVs (for RT60 measurement). */
export function renderImpulses(): Record<string, string> {
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: 128, sampleRate: SR });
  const engine = new SoundEngine({ context: ctx, seed: 1, beds: false });
  engine.start();
  const out: Record<string, string> = {};
  for (const scene of ['subway_platform', 'street', 'last_block', 'building', 'apartment']) {
    const ir = engine.getImpulseResponse(scene);
    if (ir) out[scene] = toWavBase64(ir);
  }
  return out;
}

const w = window as unknown as Record<string, unknown>;
w.__audioHarness = { render, renderFoley, renderTimeline, renderImpulses, FOLEY, ready: true };
document.body.dataset.ready = 'true';
