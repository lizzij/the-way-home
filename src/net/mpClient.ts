/**
 * Multiplayer WebSocket client + offline Local Companion fallback for
 * The Way Home / 回家的路.
 */
import type {
  AvatarConfig,
  EmoteKey,
  IsoDir,
  LedgerEntry,
  LedgerSummary,
  RoomEvent,
  RoomSnapshot,
  SceneId,
  WalkerProfile,
} from '../engine/types';

export interface MpClientCallbacks {
  onConnected?: (mode: 'live' | 'local', roomCode: string, playerId: string) => void;
  onSnapshot?: (snapshot: RoomSnapshot) => void;
  onSceneChange?: (scene: SceneId, snapshot: RoomSnapshot) => void;
  onEvent?: (ev: RoomEvent) => void;
  onLedger?: (ledger: LedgerSummary) => void;
  onDisconnected?: () => void;
}

const LOCAL_LEDGER_KEY = 'theWayHome.localLedger.v1';

function normalizeAvatar(raw: Partial<AvatarConfig> | undefined): AvatarConfig {
  const a = raw ?? {};
  const species = a.species ?? 'human';
  return {
    species,
    skin: a.skin ?? 'warm',
    hair: a.hair ?? 'short',
    hairColor: a.hairColor ?? 'ink',
    facialHair: a.facialHair ?? 'none',
    build: a.build ?? 'adult',
    outfit: a.outfit ?? 'coat',
    coat: a.coat ?? (species === 'human' ? 'pine' : 'natural'),
    scarf: a.scarf ?? 'cream',
    hat: a.hat ?? 'beanie',
    accessory: a.accessory ?? 'none',
    carry: a.carry ?? 'none',
  };
}

const FALLBACK_PAST_WALKERS: LedgerEntry[] = [
  {
    id: 'f-1',
    name: 'Mochi',
    avatar: { species: 'cat', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'red', hat: 'santa', accessory: 'blush', carry: 'lantern' },
    wish: 'safe_home',
    completedAt: '2026-12-10T22:15:00Z',
  },
  {
    id: 'f-2',
    name: 'Grandma Mei',
    avatar: { species: 'human', skin: 'warm', hair: 'bun', hairColor: 'silver', facialHair: 'none', build: 'elder', outfit: 'long_coat', coat: 'plum', scarf: 'cream', hat: 'none', accessory: 'cane', carry: 'mandarin' },
    wish: 'warm_noodles',
    completedAt: '2026-12-10T23:02:00Z',
  },
  {
    id: 'f-3',
    name: 'Marcus',
    avatar: { species: 'human', skin: 'deep', hair: 'afro', hairColor: 'ink', facialHair: 'stubble', build: 'adult', outfit: 'puffer', coat: 'ochre', scarf: 'gold', hat: 'none', accessory: 'headphones', carry: 'boba' },
    wish: 'walk_together',
    completedAt: '2026-12-11T00:18:00Z',
  },
  {
    id: 'f-4',
    name: 'Pip',
    avatar: { species: 'pigeon', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'cream', hat: 'santa', accessory: 'shades', carry: 'coffee' },
    wish: 'safe_home',
    completedAt: '2026-12-11T01:05:00Z',
  },
  {
    id: 'f-5',
    name: 'Nadia',
    avatar: { species: 'human', skin: 'olive', hair: 'hijab', hairColor: 'espresso', facialHair: 'none', build: 'adult', outfit: 'long_coat', coat: 'navy', scarf: 'sage', hat: 'none', accessory: 'glasses', carry: 'lantern' },
    wish: 'safe_home',
    completedAt: '2026-12-11T19:40:00Z',
  },
  {
    id: 'f-6',
    name: 'Rizzo',
    avatar: { species: 'rat', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'gold', hat: 'crown', accessory: 'none', carry: 'pizza' },
    wish: 'walk_together',
    completedAt: '2026-12-11T21:12:00Z',
  },
  {
    id: 'f-7',
    name: 'Harpreet',
    avatar: { species: 'human', skin: 'chestnut', hair: 'short', hairColor: 'ink', facialHair: 'beard', build: 'adult', outfit: 'long_coat', coat: 'camel', scarf: 'gold', hat: 'turban', accessory: 'glasses', carry: 'umbrella' },
    wish: 'safe_home',
    completedAt: '2026-12-12T00:25:00Z',
  },
  {
    id: 'f-8',
    name: 'Capy',
    avatar: { species: 'capybara', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'sage', hat: 'none', accessory: 'flower', carry: 'mandarin' },
    wish: 'walk_together',
    completedAt: '2026-12-14T00:15:00Z',
  },
];

const ENV = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const CONFIGURED_API_BASE = (ENV.VITE_API_URL || '').replace(/\/+$/, '');
const CONFIGURED_WS_URL = ENV.VITE_WS_URL || '';

export async function fetchCommunityLedger(): Promise<LedgerSummary> {
  try {
    const url = CONFIGURED_API_BASE ? `${CONFIGURED_API_BASE}/api/ledger` : './api/ledger';
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as LedgerSummary;
      if (typeof data.totalWalks === 'number' && Array.isArray(data.recent)) {
        return data;
      }
    }
  } catch {
    // Offline static fallback
  }
  return loadLocalLedger();
}

export function loadLocalLedger(): LedgerSummary {
  try {
    const raw = window.localStorage.getItem(LOCAL_LEDGER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LedgerSummary;
      if (typeof parsed.totalWalks === 'number' && Array.isArray(parsed.recent)) {
        return {
          totalWalks: parsed.totalWalks,
          recent: parsed.recent.map((r) => ({
            ...r,
            avatar: normalizeAvatar(r.avatar),
          })),
        };
      }
    }
  } catch {
    // ignore
  }
  return { totalWalks: FALLBACK_PAST_WALKERS.length, recent: [...FALLBACK_PAST_WALKERS] };
}

export function recordLocalLedgerWalk(profile: WalkerProfile): LedgerSummary {
  const cur = loadLocalLedger();
  const entry: LedgerEntry = {
    id: `local_${Date.now().toString(36)}`,
    name: profile.name,
    avatar: normalizeAvatar(profile.avatar),
    wish: profile.wish,
    completedAt: new Date().toISOString(),
  };
  const next: LedgerSummary = {
    totalWalks: cur.totalWalks + 1,
    recent: [entry, ...cur.recent.filter((r) => r.name !== entry.name)].slice(0, 24),
  };
  try {
    window.localStorage.setItem(LOCAL_LEDGER_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private cb: MpClientCallbacks;
  private mode: 'disconnected' | 'live' | 'local' = 'disconnected';
  private playerId = 'local-self';
  private roomCode = 'SOLO';
  private lastSendMs = 0;

  constructor(callbacks: MpClientCallbacks) {
    this.cb = callbacks;
  }

  public getMode(): 'disconnected' | 'live' | 'local' {
    return this.mode;
  }

  public getPlayerId(): string {
    return this.playerId;
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public connect(profile: WalkerProfile, requestedRoomCode?: string): Promise<'live' | 'local'> {
    this.disconnect();

    return new Promise((resolve) => {
      let settled = false;
      const fallback = () => {
        if (settled) return;
        settled = true;
        this.cleanupWs();
        this.mode = 'local';
        this.playerId = 'local-self';
        this.roomCode = (requestedRoomCode || 'LOCAL').toUpperCase().slice(0, 6) || 'LOCAL';
        this.cb.onConnected?.('local', this.roomCode, this.playerId);
        this.cb.onLedger?.(loadLocalLedger());
        resolve('local');
      };

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = CONFIGURED_WS_URL || `${proto}//${window.location.host}/ws`;

      const timeout = window.setTimeout(fallback, 2400);
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        window.clearTimeout(timeout);
        fallback();
        return;
      }
      this.ws = ws;

      ws.addEventListener('open', () => {
        ws.send(
          JSON.stringify({
            type: 'join',
            profile,
            roomCode: requestedRoomCode || '',
          }),
        );
      });

      ws.addEventListener('message', (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const t = msg.type;
        if (t === 'welcome') {
          window.clearTimeout(timeout);
          this.mode = 'live';
          this.playerId = String(msg.playerId || 'self');
          this.roomCode = String(msg.roomCode || 'ROOM');
          if (!settled) {
            settled = true;
            this.cb.onConnected?.('live', this.roomCode, this.playerId);
            resolve('live');
          }
          if (msg.ledger) this.cb.onLedger?.(msg.ledger as LedgerSummary);
          if (msg.snapshot) this.cb.onSnapshot?.(msg.snapshot as RoomSnapshot);
        } else if (t === 'state' && msg.snapshot) {
          this.cb.onSnapshot?.(msg.snapshot as RoomSnapshot);
        } else if (t === 'scene_change' && msg.snapshot && typeof msg.scene === 'string') {
          this.cb.onSceneChange?.(msg.scene as SceneId, msg.snapshot as RoomSnapshot);
        } else if (t === 'event') {
          this.cb.onEvent?.(msg as unknown as RoomEvent);
        } else if (t === 'ledger_update' && msg.ledger) {
          this.cb.onLedger?.(msg.ledger as LedgerSummary);
        }
      });

      ws.addEventListener('error', () => {
        window.clearTimeout(timeout);
        fallback();
      });

      ws.addEventListener('close', () => {
        window.clearTimeout(timeout);
        if (!settled) {
          fallback();
        } else if (this.mode === 'live') {
          this.mode = 'disconnected';
          this.cb.onDisconnected?.();
        }
      });
    });
  }

  public sendMove(x: number, y: number, dir: IsoDir, moving: boolean, umbrellaOpen: boolean, force = false): void {
    if (this.mode !== 'live' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (!force && now - this.lastSendMs < 48) return;
    this.lastSendMs = now;
    this.ws.send(JSON.stringify({ type: 'move', x, y, dir, moving, umbrellaOpen }));
  }

  public sendInteract(action: string): void {
    if (this.mode !== 'live' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'interact', action }));
  }

  public sendDoorHold(held: boolean): void {
    if (this.mode !== 'live' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'door_hold', held }));
  }

  public sendEmote(emote: EmoteKey): void {
    if (this.mode !== 'live' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'emote', emote }));
  }

  public sendUmbrellaToggle(): void {
    if (this.mode !== 'live' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'umbrella' }));
  }

  public sendRestart(): void {
    if (this.mode !== 'live' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'restart' }));
  }

  public disconnect(): void {
    this.cleanupWs();
    this.mode = 'disconnected';
  }

  private cleanupWs(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
