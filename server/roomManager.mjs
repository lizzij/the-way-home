/**
 * Authoritative multiplayer room manager for The Way Home / 回家的路.
 *
 * Each room runs Jacky's journey alongside up to 8 live registered players
 * across all 5 scenes:
 *   subway_platform -> street -> last_block -> building -> apartment
 *
 * Players control their own registered neighbor avatar, interact with Jacky
 * (catch rolled mandarin, make room, press crosswalk, share umbrella, brush snow,
 * return Santa hat, hold outer door, flip hall light, wave goodbye at the stoop),
 * send quiet curated emotes, and watch the glowing family dinner together.
 */
import crypto from 'node:crypto';
import { sanitizeAvatar, sanitizeName, sanitizeWish } from './ledgerStore.mjs';

const MAX_PLAYERS_PER_ROOM = 8;
const TICK_HZ = 20;
const TICK_DT = 1 / TICK_HZ;
const VALID_EMOTES = new Set(['nod', 'wave', 'cold', 'safe']);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function dirFromDelta(dx, dy, fallback = 'SE') {
  if (Math.hypot(dx, dy) < 0.25) return fallback;
  if (dx >= 0 && dy >= 0) return 'SE';
  if (dx < 0 && dy >= 0) return 'SW';
  if (dx >= 0 && dy < 0) return 'NE';
  return 'NW';
}

function makeRoomCode(existing) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) code += alphabet[bytes[i] % alphabet.length];
    if (!existing.has(code)) return code;
  }
  return `R${Math.floor(100 + Math.random() * 899)}`;
}

// Per-scene spawn coordinates for live players (offset nicely around Jacky's starting lane)
const SCENE_PLAYER_SPAWNS = {
  subway_platform: [
    { x: 184, y: 248, dir: 'SE' },
    { x: 162, y: 264, dir: 'SE' },
    { x: 206, y: 266, dir: 'SE' },
    { x: 146, y: 244, dir: 'SE' },
    { x: 222, y: 242, dir: 'SE' },
    { x: 176, y: 280, dir: 'SE' },
    { x: 132, y: 262, dir: 'SE' },
    { x: 196, y: 282, dir: 'SE' },
  ],
  street: [
    { x: 64, y: 164, dir: 'SE' },
    { x: 48, y: 158, dir: 'SE' },
    { x: 84, y: 186, dir: 'SE' },
    { x: 38, y: 152, dir: 'SE' },
    { x: 56, y: 176, dir: 'SE' },
    { x: 74, y: 192, dir: 'SE' },
    { x: 42, y: 170, dir: 'SE' },
    { x: 96, y: 194, dir: 'SE' },
  ],
  last_block: [
    { x: 92, y: 184, dir: 'SE' },
    { x: 72, y: 174, dir: 'SE' },
    { x: 108, y: 188, dir: 'SE' },
    { x: 58, y: 170, dir: 'SE' },
    { x: 118, y: 182, dir: 'SE' },
    { x: 82, y: 170, dir: 'SE' },
    { x: 46, y: 164, dir: 'SE' },
    { x: 100, y: 176, dir: 'SE' },
  ],
  building: [
    { x: 222, y: 318, dir: 'NE' },
    { x: 186, y: 326, dir: 'NE' },
    { x: 256, y: 312, dir: 'NW' },
    { x: 158, y: 334, dir: 'NE' },
    { x: 206, y: 336, dir: 'NE' },
    { x: 242, y: 328, dir: 'NW' },
    { x: 140, y: 326, dir: 'NE' },
    { x: 274, y: 320, dir: 'NW' },
  ],
  apartment: [
    { x: 211, y: 231, dir: 'SE' },
    { x: 211, y: 231, dir: 'SE' },
  ],
};

class WalkRoom {
  constructor(code, ledger, onEmpty) {
    this.code = code;
    this.ledger = ledger;
    this.onEmpty = onEmpty;
    this.players = new Map(); // clientId -> player state
    this.clients = new Map(); // clientId -> WsClient
    this.pastWalkers = [];
    this.time = 0;
    this.scene = 'subway_platform';
    this.sceneTime = 0;
    this.walkRecorded = false;
    this.emptyTimer = 0;

    this.jacky = {
      x: 214,
      y: 230,
      dir: 'SE',
      moving: false,
      nodTimer: 0,
      tension: 1.0,
      coatSnow: 0,
      hasMandarinBag: true,
      shelteredByUmbrella: false,
      stage: 'start',
    };

    this.world = this.freshWorldState();
    this.refreshPastWalkers();
    this.enterScene('subway_platform', false);
  }

  freshWorldState() {
    return {
      // Subway
      mandarinRolled: false,
      mandarinReturned: false,
      mandarinReturnedBy: null,
      mandarinPos: { x: 312, y: 264 },
      subwayMadeRoom: false,
      subwayMadeRoomBy: null,
      // Street
      crosswalkPressed: false,
      crosswalkPressedBy: null,
      crosswalkForceWalkAt: 999,
      signal: 'wait',
      snowBrushed: false,
      snowBrushedBy: null,
      catPetted: false,
      catPettedBy: null,
      // SantaCon block
      hatReturned: false,
      hatReturnedBy: null,
      blockLaneOpened: false,
      blockLaneOpenedBy: null,
      // Building entrance
      doorHolders: [], // array of player IDs holding outer door
      outerDoorOpen: 0,
      doorHeldForJacky: false,
      doorHeldBy: null,
      lightOn: false,
      lightBy: null,
      wavedGoodbye: false,
      wavedGoodbyeBy: [],
      jackyEnteredBuilding: false,
      // Apartment dinner
      dinnerStartedAt: 0,
    };
  }

  refreshPastWalkers() {
    const liveNames = new Set();
    for (const p of this.players.values()) liveNames.add(p.name);
    this.pastWalkers = this.ledger.pickPastWalkers(liveNames, 6);
  }

  addPlayer(client, rawProfile) {
    const name = sanitizeName(rawProfile?.name);
    const avatar = sanitizeAvatar(rawProfile?.avatar);
    const wish = sanitizeWish(rawProfile?.wish);
    const idx = this.players.size % SCENE_PLAYER_SPAWNS[this.scene].length;
    const sp = SCENE_PLAYER_SPAWNS[this.scene][idx];

    const player = {
      id: client.id,
      name,
      avatar,
      wish,
      x: sp.x,
      y: sp.y,
      dir: sp.dir,
      moving: false,
      umbrellaOpen: avatar.carry === 'umbrella',
      holdingDoor: false,
      emote: null,
      emoteUntil: 0,
      joinedAt: Date.now(),
    };

    this.clients.set(client.id, client);
    this.players.set(client.id, player);
    this.emptyTimer = 0;
    this.refreshPastWalkers();

    client.sendJson({
      type: 'welcome',
      playerId: client.id,
      roomCode: this.code,
      snapshot: this.snapshot(),
      ledger: this.ledger.getSummary(20),
    });

    this.broadcast({
      type: 'event',
      kind: 'player_joined',
      actorId: client.id,
      actorName: name,
    });
  }

  removePlayer(clientId) {
    const p = this.players.get(clientId);
    this.players.delete(clientId);
    this.clients.delete(clientId);
    this.world.doorHolders = this.world.doorHolders.filter((id) => id !== clientId);
    if (p) {
      this.broadcast({
        type: 'event',
        kind: 'player_left',
        actorId: clientId,
        actorName: p.name,
      });
    }
  }

  handleMessage(clientId, msg) {
    const p = this.players.get(clientId);
    if (!p || !msg || typeof msg.type !== 'string') return;

    if (msg.type === 'move') {
      if (typeof msg.x === 'number' && typeof msg.y === 'number' && Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
        p.x = clamp(msg.x, 10, 630);
        p.y = clamp(msg.y, 40, 355);
      }
      if (msg.dir === 'SE' || msg.dir === 'SW' || msg.dir === 'NE' || msg.dir === 'NW') {
        p.dir = msg.dir;
      }
      p.moving = Boolean(msg.moving);
      if (typeof msg.umbrellaOpen === 'boolean' && p.avatar.carry === 'umbrella') {
        p.umbrellaOpen = msg.umbrellaOpen;
      }
      return;
    }

    if (msg.type === 'emote') {
      if (!VALID_EMOTES.has(msg.emote)) return;
      p.emote = msg.emote;
      p.emoteUntil = this.time + 2.8;
      if (dist(p.x, p.y, this.jacky.x, this.jacky.y) < 110) {
        this.jacky.nodTimer = 0.75;
        this.jacky.tension = Math.max(0.25, this.jacky.tension - 0.05);
      }
      if (this.scene === 'building' && msg.emote === 'wave' && this.jacky.stage === 'goodbye_wait') {
        this.triggerGoodbye(p);
      }
      this.broadcast({
        type: 'event',
        kind: 'emote',
        actorId: p.id,
        actorName: p.name,
        emote: msg.emote,
      });
      return;
    }

    if (msg.type === 'umbrella') {
      if (p.avatar.carry !== 'umbrella') return;
      p.umbrellaOpen = !p.umbrellaOpen;
      return;
    }

    if (msg.type === 'door_hold') {
      const held = Boolean(msg.held);
      p.holdingDoor = held;
      const set = new Set(this.world.doorHolders);
      if (held) set.add(p.id);
      else set.delete(p.id);
      this.world.doorHolders = Array.from(set);
      if (held) {
        this.world.doorHeldBy = p.name;
        this.broadcast({ type: 'event', kind: 'door_hold', actorId: p.id, actorName: p.name, held: true });
      }
      return;
    }

    if (msg.type === 'interact') {
      this.handleInteract(p, String(msg.action || ''));
      return;
    }

    if (msg.type === 'restart') {
      // Allow restarting a fresh walk together once dinner is reached (or anytime if solo)
      if (this.scene === 'apartment' || this.players.size <= 1) {
        this.walkRecorded = false;
        this.jacky.coatSnow = 0;
        this.jacky.tension = 1.0;
        this.jacky.hasMandarinBag = true;
        this.world = this.freshWorldState();
        this.enterScene('subway_platform', true);
      }
    }
  }

  handleInteract(p, action) {
    const w = this.world;

    if (action === 'catch_mandarin' && this.scene === 'subway_platform' && w.mandarinRolled && !w.mandarinReturned) {
      w.mandarinReturned = true;
      w.mandarinReturnedBy = p.name;
      this.jacky.nodTimer = 0.85;
      this.jacky.tension = Math.max(0.35, this.jacky.tension - 0.12);
      this.broadcast({ type: 'event', kind: 'catch_mandarin', actorId: p.id, actorName: p.name });
      return;
    }

    if (action === 'make_room_subway' && this.scene === 'subway_platform' && !w.subwayMadeRoom) {
      w.subwayMadeRoom = true;
      w.subwayMadeRoomBy = p.name;
      this.jacky.nodTimer = 0.7;
      this.broadcast({ type: 'event', kind: 'make_room_subway', actorId: p.id, actorName: p.name });
      return;
    }

    if (action === 'press_crosswalk' && this.scene === 'street' && !w.crosswalkPressed) {
      w.crosswalkPressed = true;
      w.crosswalkPressedBy = p.name;
      w.crosswalkForceWalkAt = Math.min(w.crosswalkForceWalkAt, this.sceneTime + 0.65);
      this.jacky.nodTimer = 0.65;
      this.broadcast({ type: 'event', kind: 'press_crosswalk', actorId: p.id, actorName: p.name });
      return;
    }

    if (action === 'brush_snow' && (this.scene === 'street' || this.scene === 'last_block' || this.scene === 'building') && this.jacky.coatSnow > 0.05) {
      this.jacky.coatSnow = 0;
      w.snowBrushed = true;
      w.snowBrushedBy = p.name;
      this.jacky.nodTimer = 0.8;
      this.jacky.tension = Math.max(0.25, this.jacky.tension - 0.1);
      this.broadcast({ type: 'event', kind: 'brush_snow', actorId: p.id, actorName: p.name });
      return;
    }

    if (action === 'pet_cat' && this.scene === 'street') {
      w.catPetted = true;
      w.catPettedBy = p.name;
      this.broadcast({ type: 'event', kind: 'pet_cat', actorId: p.id, actorName: p.name });
      return;
    }

    if (action === 'return_hat' && this.scene === 'last_block' && !w.hatReturned) {
      w.hatReturned = true;
      w.hatReturnedBy = p.name;
      this.jacky.nodTimer = 0.7;
      this.broadcast({ type: 'event', kind: 'return_hat', actorId: p.id, actorName: p.name });
      return;
    }

    if (action === 'open_lane' && this.scene === 'last_block' && !w.blockLaneOpened) {
      w.blockLaneOpened = true;
      w.blockLaneOpenedBy = p.name;
      this.jacky.nodTimer = 0.7;
      this.broadcast({ type: 'event', kind: 'open_lane', actorId: p.id, actorName: p.name });
      return;
    }

    if (action === 'toggle_light' && this.scene === 'building') {
      w.lightOn = !w.lightOn;
      w.lightBy = p.name;
      this.broadcast({ type: 'event', kind: 'toggle_light', actorId: p.id, actorName: p.name, lightOn: w.lightOn });
      return;
    }

    if (action === 'wave_goodbye' && this.scene === 'building') {
      this.triggerGoodbye(p);
    }
  }

  triggerGoodbye(p) {
    const w = this.world;
    p.emote = 'wave';
    p.emoteUntil = this.time + 2.8;
    if (!w.wavedGoodbyeBy.includes(p.name)) {
      w.wavedGoodbyeBy = [...w.wavedGoodbyeBy, p.name];
    }
    if (!w.wavedGoodbye) {
      w.wavedGoodbye = true;
      this.jacky.nodTimer = 0.9;
      this.broadcast({ type: 'event', kind: 'wave_goodbye', actorId: p.id, actorName: p.name });
    }
  }

  enterScene(next, notify = true) {
    this.scene = next;
    this.sceneTime = 0;
    this.world.doorHolders = [];
    for (const p of this.players.values()) {
      p.holdingDoor = false;
    }

    if (next === 'subway_platform') {
      this.jacky.x = 214;
      this.jacky.y = 230;
      this.jacky.dir = 'SE';
      this.jacky.moving = false;
      this.jacky.stage = 'start';
      this.world.mandarinRolled = false;
      this.world.mandarinReturned = false;
      this.world.mandarinPos = { x: 266, y: 248 };
      this.world.subwayMadeRoom = false;
    } else if (next === 'street') {
      this.jacky.x = 92;
      this.jacky.y = 176;
      this.jacky.dir = 'SE';
      this.jacky.moving = false;
      this.jacky.stage = 'walk_curb';
      this.world.crosswalkPressed = false;
      this.world.crosswalkForceWalkAt = 999;
      this.world.signal = 'wait';
    } else if (next === 'last_block') {
      this.jacky.x = 122;
      this.jacky.y = 192;
      this.jacky.dir = 'SE';
      this.jacky.moving = false;
      this.jacky.stage = 'walk_block';
      this.world.hatReturned = false;
      this.world.blockLaneOpened = false;
    } else if (next === 'building') {
      this.jacky.x = 232;
      this.jacky.y = 328;
      this.jacky.dir = 'NE';
      this.jacky.moving = false;
      this.jacky.stage = 'climb_stoop';
      this.world.outerDoorOpen = 0;
      this.world.doorHeldForJacky = false;
      this.world.wavedGoodbye = false;
      this.world.wavedGoodbyeBy = [];
      this.world.jackyEnteredBuilding = false;
    } else if (next === 'apartment') {
      this.jacky.x = 211;
      this.jacky.y = 231;
      this.jacky.dir = 'SE';
      this.jacky.moving = false;
      this.jacky.stage = 'dinner_watch';
      this.world.dinnerStartedAt = this.time;
      if (!this.walkRecorded && this.players.size > 0) {
        this.walkRecorded = true;
        for (const p of this.players.values()) {
          this.ledger.recordWalk(p);
        }
        this.broadcast({
          type: 'ledger_update',
          ledger: this.ledger.getSummary(24),
        });
      }
    }

    // Place live players smoothly at the new scene entry spots
    const spawns = SCENE_PLAYER_SPAWNS[next] || SCENE_PLAYER_SPAWNS.subway_platform;
    let idx = 0;
    for (const p of this.players.values()) {
      const sp = spawns[idx % spawns.length];
      p.x = sp.x;
      p.y = sp.y;
      p.dir = sp.dir;
      p.moving = false;
      idx++;
    }

    if (notify) {
      this.broadcast({
        type: 'scene_change',
        scene: next,
        snapshot: this.snapshot(),
      });
    }
  }

  moveJackyToward(tx, ty, speed, dt) {
    const dx = tx - this.jacky.x;
    const dy = ty - this.jacky.y;
    const d = Math.hypot(dx, dy);
    if (d <= speed * dt + 0.6) {
      this.jacky.x = tx;
      this.jacky.y = ty;
      this.jacky.moving = false;
      return true;
    }
    this.jacky.dir = dirFromDelta(dx, dy, this.jacky.dir);
    this.jacky.x += (dx / d) * speed * dt;
    this.jacky.y += (dy / d) * speed * dt;
    this.jacky.moving = true;
    return false;
  }

  companionFactor() {
    // If at least one player is walking near Jacky, he strides smoothly; if everyone is far behind, he slows slightly so they can catch up!
    if (this.players.size === 0) return 1;
    let nearest = Infinity;
    let umbrellaNear = false;
    for (const p of this.players.values()) {
      const d = dist(p.x, p.y, this.jacky.x, this.jacky.y);
      if (d < nearest) nearest = d;
      if (p.umbrellaOpen && d < 48) umbrellaNear = true;
    }
    this.jacky.shelteredByUmbrella = umbrellaNear;
    if (nearest < 78) {
      this.jacky.tension = Math.max(0.25, this.jacky.tension - 0.015 * TICK_DT);
      return 1.0;
    }
    if (nearest < 130) return 0.72;
    return 0.45;
  }

  tick(dt) {
    if (this.players.size === 0) {
      this.emptyTimer += dt;
      if (this.emptyTimer > 60) {
        this.onEmpty(this.code);
      }
      return;
    }

    this.time += dt;
    this.sceneTime += dt;
    if (this.jacky.nodTimer > 0) this.jacky.nodTimer = Math.max(0, this.jacky.nodTimer - dt);

    for (const p of this.players.values()) {
      if (p.emote && this.time >= p.emoteUntil) {
        p.emote = null;
      }
    }

    const pace = this.companionFactor();

    if (this.scene === 'subway_platform') {
      this.tickSubway(dt, pace);
    } else if (this.scene === 'street') {
      this.tickStreet(dt, pace);
    } else if (this.scene === 'last_block') {
      this.tickLastBlock(dt, pace);
    } else if (this.scene === 'building') {
      this.tickBuilding(dt, pace);
    } else if (this.scene === 'apartment') {
      // Dinner plays continuously on clients; server just holds room open
    }
  }

  tickSubway(dt, pace) {
    const w = this.world;
    if (this.jacky.stage === 'start') {
      // Brief pause while train departs & family message appears (2.0s)
      if (this.sceneTime >= 2.0) {
        this.jacky.stage = 'walk_to_mandarin';
      }
    } else if (this.jacky.stage === 'walk_to_mandarin') {
      if (this.moveJackyToward(296, 250, 42 * pace, dt)) {
        w.mandarinRolled = true;
        w.mandarinPos = { x: 344, y: 278 };
        this.jacky.stage = 'mandarin_pause';
        this.stageStartedAt = this.sceneTime;
      }
    } else if (this.jacky.stage === 'mandarin_pause') {
      this.jacky.moving = false;
      this.jacky.dir = 'SE';
      const waited = this.sceneTime - (this.stageStartedAt || 0);
      // Give live companions up to 7.5s to scoop up the rolled mandarin for him; otherwise he picks it up himself!
      if (w.mandarinReturned || waited >= 7.5) {
        if (!w.mandarinReturned) {
          w.mandarinReturned = true;
        }
        this.jacky.stage = 'walk_bottleneck';
        this.stageStartedAt = this.sceneTime;
      }
    } else if (this.jacky.stage === 'walk_bottleneck') {
      // Route slightly wide around suitcase (or straight if a player made room!)
      const midY = w.subwayMadeRoom ? 250 : 272;
      if (this.moveJackyToward(416, midY, 44 * pace, dt)) {
        this.jacky.stage = 'walk_stairs';
      }
    } else if (this.jacky.stage === 'walk_stairs') {
      if (this.moveJackyToward(488, 224, 46 * pace, dt)) {
        this.enterScene('street', true);
      }
    }
  }

  tickStreet(dt, pace) {
    const w = this.world;
    // Natural signal cycle (WAIT 12.0s / WALK 7.5s), or early WALK if a player pressed the crosswalk button!
    const cycle = this.sceneTime % 19.5;
    const isWalk = this.sceneTime >= w.crosswalkForceWalkAt || cycle >= 12.0;
    w.signal = isWalk ? 'walk' : 'wait';

    // Accumulate light snow on coat shoulders unless sheltered by a companion's umbrella!
    if (this.jacky.moving && !this.jacky.shelteredByUmbrella && this.jacky.x > 110 && this.jacky.x < 405) {
      this.jacky.coatSnow = Math.min(1, this.jacky.coatSnow + dt * 0.16);
    }

    if (this.jacky.stage === 'walk_curb') {
      if (this.moveJackyToward(264, 236, 40 * pace, dt)) {
        this.jacky.stage = 'walk_to_corner';
      }
    } else if (this.jacky.stage === 'walk_to_corner') {
      if (this.moveJackyToward(366, 266, 42 * pace, dt)) {
        this.jacky.stage = 'wait_crosswalk';
      }
    } else if (this.jacky.stage === 'wait_crosswalk') {
      this.jacky.moving = false;
      this.jacky.dir = 'SE';
      if (w.signal === 'walk') {
        this.jacky.stage = 'cross_street';
      }
    } else if (this.jacky.stage === 'cross_street') {
      if (this.moveJackyToward(516, 336, 46 * Math.max(0.75, pace), dt)) {
        this.enterScene('last_block', true);
      }
    }
  }

  tickLastBlock(dt, pace) {
    const w = this.world;
    if (this.jacky.moving && !this.jacky.shelteredByUmbrella) {
      this.jacky.coatSnow = Math.min(1, this.jacky.coatSnow + dt * 0.08);
    }

    if (this.jacky.stage === 'walk_block') {
      if (this.moveJackyToward(232, 236, 40 * pace, dt)) {
        this.jacky.stage = 'santacon_pause';
        this.stageStartedAt = this.sceneTime;
      }
    } else if (this.jacky.stage === 'santacon_pause') {
      this.jacky.moving = false;
      this.jacky.dir = 'SE';
      const waited = this.sceneTime - (this.stageStartedAt || 0);
      // Pause briefly so a player can return the dropped Santa hat or wave a lane open (~6.0s max)
      if (w.hatReturned || w.blockLaneOpened || waited >= 6.0) {
        this.jacky.stage = 'walk_past_tree';
      }
    } else if (this.jacky.stage === 'walk_past_tree') {
      if (this.moveJackyToward(432, 314, 42 * pace, dt)) {
        this.jacky.stage = 'walk_to_stoop';
      }
    } else if (this.jacky.stage === 'walk_to_stoop') {
      if (this.moveJackyToward(506, 312, 42 * Math.max(0.75, pace), dt)) {
        this.enterScene('building', true);
      }
    }
  }

  tickBuilding(dt, pace) {
    const w = this.world;
    const playerHolding = w.doorHolders.length > 0;
    const jackyInDoor = this.jacky.x > 304 && this.jacky.x < 356;
    const wantOpen = playerHolding || jackyInDoor || this.jacky.stage === 'open_self' || this.jacky.stage === 'enter_vestibule';
    w.outerDoorOpen = clamp(w.outerDoorOpen + (wantOpen ? 1 : -1) * dt * 2.8, 0, 1);

    if (this.jacky.stage === 'climb_stoop') {
      if (this.moveJackyToward(292, 236, 38 * pace, dt)) {
        this.jacky.stage = 'door_wait';
        this.stageStartedAt = this.sceneTime;
      }
    } else if (this.jacky.stage === 'door_wait') {
      this.jacky.moving = false;
      this.jacky.dir = 'NE';
      const waited = this.sceneTime - (this.stageStartedAt || 0);
      if (playerHolding && w.outerDoorOpen > 0.65) {
        w.doorHeldForJacky = true;
        this.jacky.nodTimer = 0.85;
        this.jacky.stage = 'enter_vestibule';
      } else if (waited >= 6.5) {
        // Gentle fallback: Jacky can always open his own door if nobody holds it
        this.jacky.stage = 'open_self';
        this.stageStartedAt = this.sceneTime;
      }
    } else if (this.jacky.stage === 'open_self') {
      this.jacky.moving = false;
      if (w.outerDoorOpen > 0.8) {
        this.jacky.stage = 'enter_vestibule';
      }
    } else if (this.jacky.stage === 'enter_vestibule') {
      if (this.moveJackyToward(424, 222, 46, dt)) {
        w.jackyEnteredBuilding = true;
        this.jacky.stage = 'goodbye_wait';
        this.stageStartedAt = this.sceneTime;
      }
    } else if (this.jacky.stage === 'goodbye_wait') {
      // Jacky pauses briefly inside the warm vestibule, turns toward the stoop/doorway for a final goodbye wave!
      this.jacky.moving = false;
      this.jacky.dir = 'SW';
      const waited = this.sceneTime - (this.stageStartedAt || 0);
      if ((w.wavedGoodbye && waited >= 1.2) || waited >= 5.5) {
        this.jacky.stage = 'walk_inner_door';
      }
    } else if (this.jacky.stage === 'walk_inner_door') {
      if (this.moveJackyToward(514, 206, 46, dt)) {
        this.enterScene('apartment', true);
      }
    }
  }

  snapshot() {
    return {
      roomCode: this.code,
      scene: this.scene,
      sceneTime: Number(this.sceneTime.toFixed(3)),
      time: Number(this.time.toFixed(3)),
      jacky: {
        x: Number(this.jacky.x.toFixed(1)),
        y: Number(this.jacky.y.toFixed(1)),
        dir: this.jacky.dir,
        moving: this.jacky.moving,
        nodTimer: Number(this.jacky.nodTimer.toFixed(2)),
        tension: Number(this.jacky.tension.toFixed(2)),
        coatSnow: Number(this.jacky.coatSnow.toFixed(2)),
        hasMandarinBag: this.jacky.hasMandarinBag,
        shelteredByUmbrella: this.jacky.shelteredByUmbrella,
        stage: this.jacky.stage,
      },
      world: this.world,
      players: Array.from(this.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        wish: p.wish,
        x: Number(p.x.toFixed(1)),
        y: Number(p.y.toFixed(1)),
        dir: p.dir,
        moving: p.moving,
        umbrellaOpen: p.umbrellaOpen,
        holdingDoor: p.holdingDoor,
        emote: p.emote,
      })),
      pastWalkers: this.pastWalkers,
    };
  }

  broadcast(payload) {
    for (const client of this.clients.values()) {
      client.sendJson(payload);
    }
  }

  broadcastState() {
    if (this.clients.size === 0) return;
    this.broadcast({ type: 'state', snapshot: this.snapshot() });
  }
}

export class RoomManager {
  constructor(ledger) {
    this.ledger = ledger;
    this.rooms = new Map();
    this.clientRoom = new Map();

    this.timer = setInterval(() => {
      for (const room of this.rooms.values()) {
        room.tick(TICK_DT);
        room.broadcastState();
      }
    }, Math.round(TICK_DT * 1000));
    this.timer.unref?.();
  }

  stop() {
    clearInterval(this.timer);
  }

  normalizeRoomCode(raw) {
    if (typeof raw !== 'string') return '';
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }

  findOrCreateRoom(requestedCode) {
    const code = this.normalizeRoomCode(requestedCode);
    if (code) {
      let room = this.rooms.get(code);
      if (!room) {
        room = new WalkRoom(code, this.ledger, (c) => this.rooms.delete(c));
        this.rooms.set(code, room);
      }
      if (room.players.size < MAX_PLAYERS_PER_ROOM) return room;
    }

    // Auto-join an active room that is still in the earlier scenes and has space
    for (const room of this.rooms.values()) {
      if (room.players.size > 0 && room.players.size < MAX_PLAYERS_PER_ROOM && room.scene !== 'apartment') {
        return room;
      }
    }

    const freshCode = makeRoomCode(this.rooms);
    const room = new WalkRoom(freshCode, this.ledger, (c) => this.rooms.delete(c));
    this.rooms.set(freshCode, room);
    return room;
  }

  handleConnection(client) {
    client.on('message', (msg) => {
      if (msg.type === 'join') {
        // Leave old room if switching
        const prev = this.clientRoom.get(client.id);
        if (prev) prev.removePlayer(client.id);

        const room = this.findOrCreateRoom(msg.roomCode);
        this.clientRoom.set(client.id, room);
        room.addPlayer(client, msg.profile);
        return;
      }

      const room = this.clientRoom.get(client.id);
      if (room) room.handleMessage(client.id, msg);
    });

    client.on('close', () => {
      const room = this.clientRoom.get(client.id);
      if (room) {
        room.removePlayer(client.id);
        this.clientRoom.delete(client.id);
      }
    });
  }

  listRooms() {
    const out = [];
    for (const r of this.rooms.values()) {
      if (r.players.size > 0) {
        out.push({ code: r.code, scene: r.scene, players: r.players.size });
      }
    }
    return out;
  }
}
