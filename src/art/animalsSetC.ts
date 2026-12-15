/**
 * Set C of The Way Home's cute winter & city companions: classic retro robot,
 * boombox tin robot, winter snowman, floppy-eared hound, little orange
 * songbird, subway octopus, fluffy anteater, baby crocodile, spotted cow,
 * and park squirrel.
 *
 * Authored on the exact same chibi / mochi grid (`animalGrid.ts`) as Set A and
 * Set B so every companion shares identical 1px #161a24 outlines, glossy
 * sparkling `kawaii23` eyes, happy `^ ^` blinks, rosy `R` cheeks, and curved
 * cozy knitted scarves (`cuteScarf`), staying cleanly inside x∈[-17,17], y∈[-31,0].
 */
import {
  type AnimalRig,
  type Gait,
  type Grid,
  type Pose,
  type SpeciesDef,
  SWAY,
  bez,
  cheekBlush,
  cuteEye,
  cuteScarf,
  ear,
  gait,
  leg,
  roundEar,
} from './animalGrid';

export type SetCSpeciesDef = SpeciesDef & {
  drawBack?(g: Grid, p: Pose): void;
};

export type SetCSpecies =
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

export const RIGS_SET_C: Record<SetCSpecies, AnimalRig> = {
  robot: { headX: 2, headY: -24, eyeX: 4, eyeY: -19, neckX: 2, neckY: -13, backX: -6, backY: -15, handX: 11, handY: -9, topY: -30, shadowRx: 9, mini: true },
  tinbot: { headX: 2, headY: -24, eyeX: 4, eyeY: -19, neckX: 2, neckY: -13, backX: -6, backY: -15, handX: 12, handY: -9, topY: -29, shadowRx: 10, mini: true },
  snowman: { headX: 2, headY: -24, eyeX: 3, eyeY: -19, neckX: 2, neckY: -13, backX: -7, backY: -15, handX: 12, handY: -10, topY: -25, shadowRx: 10, mini: true },
  dog: { headX: 5, headY: -24, eyeX: 6, eyeY: -18, neckX: 5, neckY: -11, backX: -8, backY: -16, handX: 14, handY: -10, topY: -25, shadowRx: 11, mini: true },
  bird: { headX: 3, headY: -23, eyeX: 4, eyeY: -18, neckX: 3, neckY: -13, backX: -8, backY: -15, handX: 11, handY: -16, topY: -27, shadowRx: 8, mini: true },
  octopus: { headX: 2, headY: -23, eyeX: 3, eyeY: -15, neckX: 2, neckY: -9, backX: -7, backY: -15, handX: 11, handY: -8, topY: -24, shadowRx: 10, mini: true },
  anteater: { headX: 4, headY: -21, eyeX: 5, eyeY: -17, neckX: 4, neckY: -11, backX: -8, backY: -15, handX: 15, handY: -12, topY: -23, shadowRx: 11, mini: true },
  croc: { headX: 4, headY: -20, eyeX: 5, eyeY: -17, neckX: 4, neckY: -11, backX: -8, backY: -14, handX: 15, handY: -11, topY: -21, shadowRx: 11, mini: true },
  cow: { headX: 5, headY: -24, eyeX: 6, eyeY: -18, neckX: 5, neckY: -11, backX: -8, backY: -16, handX: 14, handY: -10, topY: -27, shadowRx: 11, mini: true },
  squirrel: { headX: 4, headY: -23, eyeX: 5, eyeY: -18, neckX: 4, neckY: -11, backX: -7, backY: -16, handX: 12, handY: -10, topY: -27, shadowRx: 10, mini: true },
};

// ---------------------------------------------------------------------------
// Shared chibi helpers (matches Set A & Set B proportions)
// ---------------------------------------------------------------------------

function stubbyLegs(
  g: Grid,
  gt: Gait,
  farRamp: string,
  farPaw: string,
  nearRamp: string,
  nearPaw: string,
  xs: readonly [number, number, number, number] = [-9, -6, 0, 3],
  pawRows = 2,
): void {
  const [backNear, backFar, frontFar, frontNear] = xs;
  leg(g, backFar, 3, -7, gt.b, gt.dxB, farRamp, farPaw, pawRows);
  leg(g, frontFar, 3, -7, gt.a, gt.dxA, farRamp, farPaw, pawRows);
  leg(g, backNear, 3, -7, gt.a, gt.dxA, nearRamp, nearPaw, pawRows);
  leg(g, frontNear, 3, -7, gt.b, gt.dxB, nearRamp, nearPaw, pawRows);
}

function mochiHead(g: Grid, cx: number, cy: number, rx: number, ry: number, ramp: string, cheek = 2.4): void {
  g.blob(cx - rx + 1.6, cy + ry - 2.6, cheek, cheek * 0.85, ramp);
  g.blob(cx + rx - 1.4, cy + ry - 2.6, cheek, cheek * 0.85, ramp);
  g.blob(cx, cy, rx, ry, ramp);
}

function puffTail(
  g: Grid,
  pts: [number, number][],
  radius: (i: number) => number,
  ramp: (i: number) => string,
): void {
  for (let i = 0; i < pts.length; i++) {
    const r = radius(i);
    g.blob(pts[i][0], pts[i][1], r, r * 0.92, ramp(i));
  }
}

/** Rounded box with soft upper-left highlight & warm lower-right shading. */
function roundBox(g: Grid, x: number, y: number, w: number, h: number, ramp: string): void {
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const corner = (r === 0 || r === h - 1) && (c === 0 || c === w - 1);
      if (corner) continue;
      let k = ramp[1];
      if (r === 0 || (c === 0 && r < h - 2)) k = ramp[0];
      else if (r === h - 1 || c === w - 1) k = ramp[3];
      else if (r === h - 2 || c === w - 2) k = ramp[2];
      g.put(x + c, y + r, k);
    }
  }
}

/** Cozy knitted scarf seen from 3/4 back view: collar wrap + knot + fluttering back tail. */
function backScarf(
  g: Grid,
  p: Pose,
  x: number,
  y: number,
  w: number,
  knotX: number,
  tailLen = 4,
): void {
  if (!p.scarf || w < 3) return;
  const mid = (w - 1) / 2;
  for (let i = 0; i < w; i++) {
    const norm = mid > 0 ? Math.abs(i - mid) / mid : 0;
    const dy = norm < 0.6 ? 0 : 1;
    const edge = i === 0 || i === w - 1;
    g.put(x + i, y + dy, edge ? 'T' : i % 3 === 1 ? 'V' : 'S');
    g.put(x + i, y + dy + 1, edge ? 'U' : i % 3 === 2 ? 'U' : 'T');
  }
  const knotY = y + 1;
  g.put(knotX, knotY, 'V');
  g.put(knotX + 1, knotY, 'S');
  g.put(knotX, knotY + 1, 'T');
  g.put(knotX + 1, knotY + 1, 'U');
  const flutter = p.moving ? (p.step & 1 ? -1 : 0) : p.sway < 0 ? -1 : 0;
  for (let j = 1; j <= tailLen; j++) {
    const drift = j >= 2 ? Math.round((j - 1) * -0.5) + (j >= tailLen - 1 ? flutter : 0) : 0;
    const last = j === tailLen;
    g.put(knotX + drift, knotY + j, last ? 'V' : j === 1 ? 'S' : 'T');
    g.put(knotX + 1 + drift, knotY + j, last ? 'S' : 'U');
  }
}

/** Back-view quadruped legs: front pair steps further up-right (behind), hind pair closer. */
function backStubbyLegs(
  g: Grid,
  gt: Gait,
  farRamp: string,
  farPaw: string,
  nearRamp: string,
  nearPaw: string,
  xs: readonly [number, number, number, number] = [-9, -6, 0, 3],
  pawRows = 2,
): void {
  const [backNear, backFar, frontFar, frontNear] = xs;
  leg(g, frontFar, 3, -7, gt.a + 1, gt.dxA, farRamp, farPaw, pawRows);
  leg(g, frontNear, 3, -7, gt.b + 1, gt.dxB, farRamp, farPaw, pawRows);
  leg(g, backFar, 3, -7, gt.b, gt.dxB, farRamp, farPaw, pawRows);
  leg(g, backNear, 3, -7, gt.a, gt.dxA, nearRamp, nearPaw, pawRows);
}

// ---------------------------------------------------------------------------
// 10 cozy retro & storybook city companions
// ---------------------------------------------------------------------------

export const ANIMALS_SET_C: Record<SetCSpecies, SetCSpeciesDef> = {
  // 1. Classic Retro Tin Robot — silver-blue buddy with glowing antenna & chest heart
  robot: {
    pal: {
      1: [216, 228, 242],
      2: [168, 188, 212],
      3: [120, 142, 170],
      4: [78, 96, 122],
      a: [246, 250, 255],
      b: [198, 212, 228],
      c: [96, 112, 134],
      y: [255, 228, 118],
      z: [238, 168, 56],
      m: [246, 118, 142],
    },
    keep: 0.16,
    blinkOffset: 0.4,
    draw(g, p) {
      const s = p.moving ? p.step & 3 : 0;
      const bob = p.moving ? (s === 1 || s === 3 ? -1 : 0) : 0;
      const liftF = p.moving && s === 3 ? 2 : 0;
      const liftN = p.moving && s === 1 ? 2 : 0;
      const dxF = p.moving ? [2, 1, -2, 0][s] : 1;
      const dxN = p.moving ? [-2, 0, 2, -1][s] : -1;
      const sw = p.moving ? SWAY[s] : p.sway;
      const armSw = p.moving ? [2, 1, -2, -1][s] : 0;

      // 3/4 rightward striding robot boots with forward-pointing toes
      leg(g, 3, 3, -6 + bob, liftF, dxF, '34', 'c4', 2);
      g.put(6 + dxF, -2 - liftF, 'c');
      leg(g, -2, 3, -6 + bob, liftN, dxN, '231', 'bc', 2);
      g.put(1 + dxN, -2 - liftN, 'b');

      // Far-right arm peeking ahead on the right side
      const farArmX = 7 + Math.max(0, armSw);
      g.rect(farArmX, -11 + bob, 2, 4, '3');
      g.put(farArmX + 1, -8 + bob, 'c');

      // Plump rounded metal torso turned 3/4 right (shaded left depth wall + right-shifted chest panel)
      roundBox(g, -4, -13 + bob, 12, 8, '1234');
      g.rect(-4, -12 + bob, 3, 6, '3', 'p');
      g.rect(-4, -8 + bob, 3, 2, '4', 'p');
      g.rect(1, -11 + bob, 6, 4, '4', 'p');
      g.rect(2, -10 + bob, 4, 2, 'c', 'p');
      // Tiny glowing rosy-heart & amber indicator on chest
      g.put(2, -10 + bob, 'm', 'p');
      g.put(3, -9 + bob, 'm', 'p');
      g.put(4, -10 + bob, 'm', 'p');
      g.put(5, -10 + bob, 'y', 'p');

      // Near-left swinging arm on the camera-facing left side of the torso
      const nearArmDx = Math.round(-armSw * 0.5);
      g.put(-4, -11 + bob, 'z');
      g.rect(-5 + nearArmDx, -10 + bob, 2, 3, '2');
      g.put(-4 + nearArmDx, -7 + bob, 'b');

      // Glowing amber antenna bobbing atop the head
      const hy = bob;
      g.put(2, -25 + hy, 'c');
      g.put(2, -26 + hy, 'c');
      g.blob(2.2 + sw * 0.4, -28 + hy, 1.8, 1.7, 'yyzz');
      g.put(1 + Math.round(sw * 0.4), -29 + hy, 'W', 'p');

      // Big rounded retro robot head turned strongly 3/4 right (wide shaded left side + right-wrapping faceplate)
      roundBox(g, -5, -24 + hy, 14, 11, '1234');
      g.rect(-5, -23 + hy, 4, 9, '3', 'p');
      g.rect(-5, -16 + hy, 4, 2, '4', 'p');
      g.put(-4, -22 + hy, 'a', 'p');
      roundBox(g, 0, -22 + hy, 9, 7, 'aabb');
      // Prominent near-left ear bolt
      g.rect(-6, -20 + hy, 2, 3, 'z');
      g.put(-6, -20 + hy, 'y');

      // Glossy kawaii eyes + rosy blush + sweet smile shifted strongly 3/4 right
      cuteEye(g, 1, -21 + hy, p.blink, 'kawaii23');
      cuteEye(g, 6, -21 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 0, -17 + hy, 2, 'R');
      cheekBlush(g, 7, -17 + hy, 2, 'R');
      g.put(4, -17 + hy, 'K', 'p');
      g.put(5, -16 + hy, 'K', 'p');
      g.put(6, -17 + hy, 'K', 'p');

      cuteScarf(g, p, -3, -13 + bob, 10, -3, 4, 1);
    },
    drawBack(g, p) {
      const s = p.moving ? p.step & 3 : 0;
      const bob = p.moving ? (s === 1 || s === 3 ? -1 : 0) : 0;
      const liftF = p.moving && s === 3 ? 2 : 0;
      const liftN = p.moving && s === 1 ? 2 : 0;
      const dxF = p.moving ? [-1, 0, 2, 1][s] : 1;
      const dxN = p.moving ? [1, 0, -2, -1][s] : -1;
      const sw = p.moving ? SWAY[s] : p.sway;
      const armSw = p.moving ? [1, 0, -1, 0][s] : 0;

      // Walking boots stepping up-right (far right boot slightly higher/further)
      leg(g, 2, 3, -6 + bob, liftF + 1, dxF, '34', 'c4', 2);
      leg(g, -2, 3, -6 + bob, liftN, dxN, '231', 'bc', 2);

      // Swinging side arms
      g.rect(7 + armSw, -11 + bob, 2, 4, '3');
      g.put(8 + armSw, -8 + bob, 'c');
      g.rect(-6 - armSw, -11 + bob, 2, 4, '2');
      g.put(-6 - armSw, -8 + bob, 'b');

      // Back of metal torso with retro golden wind-up key!
      roundBox(g, -4, -13 + bob, 12, 8, '1234');
      g.rect(-2, -11 + bob, 6, 4, '3', 'p');
      const kw = s % 2 === 1 ? 1 : 0;
      g.put(0, -9 + bob, 'z', 'p');
      g.put(1, -9 + bob, 'z', 'p');
      g.rect(-1, -10 + bob - kw, 1, 3, 'y', 'p');
      g.rect(2, -10 + bob + kw, 1, 3, 'y', 'p');

      // Antenna on crown
      const hy = bob;
      g.put(2, -25 + hy, 'c');
      g.put(2, -26 + hy, 'c');
      g.blob(2.2 + sw * 0.4, -28 + hy, 1.8, 1.7, 'yyzz');
      g.put(1 + Math.round(sw * 0.4), -29 + hy, 'W', 'p');

      // Ear bolts (far subtle right, near left)
      g.rect(9, -20 + hy, 1, 3, 'z');
      g.rect(-6, -20 + hy, 2, 3, 'z');
      g.put(-6, -20 + hy, 'y');

      // Rounded back of retro robot head: riveted plate + glowing amber status dot
      roundBox(g, -5, -24 + hy, 14, 11, '1234');
      g.rect(-3, -22 + hy, 8, 7, '2', 'p');
      g.rect(-3, -16 + hy, 8, 1, '3', 'p');
      g.put(-2, -21 + hy, 'a', 'p');
      g.put(3, -21 + hy, 'a', 'p');
      g.put(0, -19 + hy, 'y', 'p');
      g.put(1, -19 + hy, 'z', 'p');

      backScarf(g, p, -3, -13 + bob, 10, -2, 4);
    },
  },

  // 2. Boombox Tin Robot — mint-teal & warm brass retro boombox buddy
  tinbot: {
    pal: {
      1: [172, 232, 218],
      2: [110, 196, 180],
      3: [72, 148, 138],
      4: [46, 102, 98],
      a: [250, 246, 234],
      b: [228, 220, 202],
      d: [252, 218, 126],
      e: [218, 166, 66],
      f: [58, 64, 80],
      g: [106, 116, 138],
    },
    keep: 0.14,
    blinkOffset: 1.7,
    draw(g, p) {
      const s = p.moving ? p.step & 3 : 0;
      const bob = p.moving ? (s === 1 || s === 3 ? -1 : 0) : 0;
      const liftF = p.moving && s === 3 ? 2 : 0;
      const liftN = p.moving && s === 1 ? 2 : 0;
      const dxF = p.moving ? [2, 1, -2, 0][s] : 1;
      const dxN = p.moving ? [-2, 0, 2, -1][s] : -1;
      const armSw = p.moving ? [2, 1, -2, -1][s] : 0;

      // 3/4 marching brass-cuffed boots with forward-right toes
      leg(g, 3, 3, -6 + bob, liftF, dxF, '34', 'ed', 2);
      g.put(6 + dxF, -2 - liftF, 'e');
      leg(g, -3, 3, -6 + bob, liftN, dxN, '23', 'de', 2);
      g.put(0 + dxN, -2 - liftN, 'd');

      // Far-right mechanical arm peeking ahead
      const farArmX = 9 + Math.max(0, armSw);
      g.rect(farArmX, -11 + bob, 2, 4, '3');
      g.put(farArmX + 1, -8 + bob, 'e');

      // Iconic rounded boombox torso turned 3/4 right (shaded left side panel + brass knob)
      roundBox(g, -6, -13 + bob, 16, 8, '1234');
      g.rect(-6, -12 + bob, 3, 6, '3', 'p');
      g.rect(-6, -8 + bob, 3, 2, '4', 'p');
      g.put(-5, -10 + bob, 'd', 'p');
      // Near speaker (fuller), center cassette deck shifted right, far speaker slightly foreshortened
      g.disc(-1, -9 + bob, 2.0, 2.1, 'e', 'p');
      g.disc(-1, -9 + bob, 1.2, 1.3, 'f', 'p');
      g.put(-1, -9 + bob, 'g', 'p');
      g.rect(2, -11 + bob, 4, 3, 'f', 'p');
      g.put(3, -10 + bob, p.ph % 2 === 0 ? 'd' : 'a', 'p');
      g.put(4, -10 + bob, p.ph % 2 === 1 ? 'd' : 'a', 'p');
      g.rect(2, -7 + bob, 4, 1, 'd', 'p');
      g.disc(7.6, -9 + bob, 1.6, 2.0, 'd', 'p');
      g.disc(7.6, -9 + bob, 1.0, 1.2, 'f', 'p');
      g.put(8, -9 + bob, 'g', 'p');

      // Near-left swinging mechanical arm on camera-facing left side
      const nearArmDx = Math.round(-armSw * 0.5);
      g.put(-6, -11 + bob, 'e');
      g.rect(-7 + nearArmDx, -10 + bob, 2, 3, '2');
      g.put(-6 + nearArmDx, -7 + bob, 'd');

      // Twin bouncy brass coil antennae at 3/4 depth
      const hy = bob;
      const bounce = p.moving ? (s % 2 === 1 ? -1 : 0) : 0;
      g.put(0, -25 + hy, 'e');
      g.put(0, -26 + hy + bounce, 'd');
      g.put(-1, -27 + hy + bounce, 'd');
      g.put(5, -25 + hy, 'e');
      g.put(5, -26 + hy + bounce, 'd');
      g.put(6, -27 + hy + bounce, 'd');

      // Cute rounded mint-enamel head turned strongly 3/4 right + shaded left wall + right-wrapping screen
      roundBox(g, -4, -24 + hy, 13, 10, '1234');
      g.rect(-4, -23 + hy, 3, 8, '3', 'p');
      g.rect(-4, -17 + hy, 3, 2, '4', 'p');
      roundBox(g, 0, -22 + hy, 9, 6, 'aabb');
      cuteEye(g, 1, -21 + hy, p.blink, 'kawaii23');
      cuteEye(g, 6, -21 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 0, -17 + hy, 2, 'R');
      cheekBlush(g, 7, -17 + hy, 2, 'R');
      g.put(4, -17 + hy, 'K', 'p');
      g.put(5, -17 + hy, 'K', 'p');

      cuteScarf(g, p, -4, -14 + bob, 12, -4, 4, 1);
    },
    drawBack(g, p) {
      const s = p.moving ? p.step & 3 : 0;
      const bob = p.moving ? (s === 1 || s === 3 ? -1 : 0) : 0;
      const liftF = p.moving && s === 3 ? 2 : 0;
      const liftN = p.moving && s === 1 ? 2 : 0;
      const dxF = p.moving ? [-1, 0, 2, 1][s] : 1;
      const dxN = p.moving ? [1, 0, -2, -1][s] : -1;
      const armSw = p.moving ? [1, 0, -1, 0][s] : 0;

      // Stepping brass-cuffed boots
      leg(g, 3, 3, -6 + bob, liftF + 1, dxF, '34', 'ed', 2);
      leg(g, -3, 3, -6 + bob, liftN, dxN, '23', 'de', 2);

      // Side arms
      g.rect(9 + armSw, -11 + bob, 2, 4, '3');
      g.put(10 + armSw, -8 + bob, 'e');
      g.rect(-7 - armSw, -11 + bob, 2, 4, '2');
      g.put(-7 - armSw, -8 + bob, 'd');

      // Back of boombox torso: brass carry handle + battery hatch + speaker vents
      roundBox(g, -6, -13 + bob, 16, 8, '1234');
      g.rect(-2, -13 + bob, 8, 1, 'd', 'p');
      g.rect(-3, -11 + bob, 9, 4, '3', 'p');
      g.rect(-2, -10 + bob, 3, 2, 'f', 'p');
      g.put(-1, -10 + bob, 'g', 'p');
      g.rect(2, -10 + bob, 3, 2, '4', 'p');
      g.put(3, -10 + bob, 'e', 'p');

      // Twin bouncy brass coil antennae
      const hy = bob;
      const bounce = p.moving ? (s % 2 === 1 ? -1 : 0) : 0;
      g.put(0, -25 + hy, 'e');
      g.put(0, -26 + hy + bounce, 'd');
      g.put(-1, -27 + hy + bounce, 'd');
      g.put(5, -25 + hy, 'e');
      g.put(5, -26 + hy + bounce, 'd');
      g.put(6, -27 + hy + bounce, 'd');

      // Back of mint-enamel head with brass corner rivets
      roundBox(g, -4, -24 + hy, 12, 10, '1234');
      g.rect(-2, -22 + hy, 7, 6, '2', 'p');
      g.put(-2, -22 + hy, 'd', 'p');
      g.put(4, -22 + hy, 'd', 'p');
      g.put(-2, -17 + hy, 'e', 'p');
      g.put(4, -17 + hy, 'e', 'p');

      backScarf(g, p, -4, -14 + bob, 12, -3, 4);
    },
  },

  // 3. Cozy Winter Snowman — squishy 2-snowball dumpling with carrot nose & twig arms
  snowman: {
    pal: {
      1: [255, 255, 255],
      2: [238, 246, 254],
      3: [200, 218, 238],
      4: [154, 178, 208],
      c: [252, 138, 48],
      d: [216, 86, 26],
      t: [138, 92, 58],
      u: [96, 62, 38],
    },
    lighten: 0.65,
    keep: 0.22,
    blinkOffset: 2.3,
    draw(g, p) {
      const s = p.moving ? p.step & 3 : 0;
      const hop = p.moving ? [0, -2, -1, 0][s] : 0;
      const lean = p.moving ? [0, 1, 1, 0][s] : 0;
      const sway = p.moving ? SWAY[s] : p.sway;
      const waveL = p.moving ? (s & 1 ? -1 : 1) : sway;
      const waveR = -waveL;

      // Far-right twig arm reaching forward-right (drawn behind body)
      g.line(6 + lean, -10 + hop, 11 + lean, -12 + hop + waveR, 't');
      g.put(12 + lean, -13 + hop + waveR, 'u');
      g.put(11 + lean, -11 + hop + waveR, 't');

      // Plump bottom snowball (grounded at y=-2 when standing)
      g.blob(0.5, -7.8 + hop, 7.8, 5.9, '1234');
      // Coal belly buttons curved along the 3/4 right belly
      g.put(4, -10 + hop, 'k', 'p');
      g.put(5, -10 + hop, 'K', 'p');
      g.put(5, -7 + hop, 'k', 'p');
      g.put(6, -7 + hop, 'K', 'p');

      // Near-left twig arm anchored on camera-facing left side, swinging as it hops
      const armDx = p.moving ? [1, 0, -1, 0][s] : 0;
      g.line(-4 + armDx, -10 + hop, -10 + armDx, -12 + hop + waveL, 't');
      g.put(-11 + armDx, -13 + hop + waveL, 'u');
      g.put(-9 + armDx, -13 + hop + waveL, 't');

      // Big squishy top snowball head leaning gently forward-right
      g.blob(1.8 + lean, -18.5 + hop, 6.5, 5.6, '1234');

      // Glossy coal eyes + rosy pink snow-cheeks + bold carrot nose pointing right + happy smile
      cuteEye(g, 0 + lean, -20 + hop, p.blink, 'kawaii23');
      cuteEye(g, 5 + lean, -20 + hop, p.blink, 'kawaii23');
      cheekBlush(g, -1 + lean, -16 + hop, 2, 'R');
      cheekBlush(g, 6 + lean, -16 + hop, 2, 'R');
      // Prominent 3/4 carrot nose sticking happily out to the RIGHT!
      g.put(4 + lean, -18 + hop, 'c');
      g.put(5 + lean, -18 + hop, 'c');
      g.put(6 + lean, -18 + hop, 'c');
      g.put(7 + lean, -18 + hop, 'd');
      g.put(8 + lean, -18 + hop, 'd');
      g.put(4 + lean, -17 + hop, 'd');
      g.put(5 + lean, -17 + hop, 'd');
      g.put(6 + lean, -17 + hop, 'd');
      // Sweet coal-dot grin shifted right
      g.put(2 + lean, -16 + hop, 'K', 'p');
      g.put(3 + lean, -15 + hop, 'K', 'p');
      g.put(4 + lean, -15 + hop, 'K', 'p');
      g.put(5 + lean, -16 + hop, 'K', 'p');

      cuteScarf(g, p, -4 + lean, -13 + hop, 11, -4 + lean, 4, 1);
    },
    drawBack(g, p) {
      const s = p.moving ? p.step & 3 : 0;
      const hop = p.moving ? [0, -2, -1, 0][s] : 0;
      const lean = p.moving ? [0, 1, 1, 0][s] : 0;
      const sway = p.moving ? SWAY[s] : p.sway;
      const waveL = p.moving ? (s & 1 ? -1 : 1) : sway;
      const waveR = -waveL;

      // Tiny carrot nose tip peeking past the far-right profile!
      g.put(8 + lean, -18 + hop, 'c');
      g.put(9 + lean, -18 + hop, 'd');

      // Twig arms waving cheerfully at the sides
      g.line(6 + lean, -10 + hop, 11 + lean, -12 + hop + waveR, 't');
      g.put(12 + lean, -13 + hop + waveR, 'u');
      g.line(-5, -10 + hop, -10, -12 + hop + waveL, 't');
      g.put(-11, -13 + hop + waveL, 'u');
      g.put(-9, -13 + hop + waveL, 't');

      // Clean rounded back of both snowballs (no face or front buttons)
      g.blob(0.5, -7.8 + hop, 7.8, 5.9, '1234');
      g.blob(1.8 + lean, -18.5 + hop, 6.5, 5.6, '1234');

      backScarf(g, p, -4 + lean, -13 + hop, 11, -2 + lean, 4);
    },
  },

  // 4. Floppy-Eared City Hound — warm honey pup with bouncing drooping ears
  dog: {
    pal: {
      1: [250, 212, 150],
      2: [228, 174, 102],
      3: [186, 130, 70],
      4: [132, 86, 46],
      a: [255, 246, 228],
      b: [240, 222, 192],
      c: [204, 182, 150],
      e: [176, 114, 60],
      f: [132, 78, 40],
      p: [248, 148, 166],
    },
    blinkOffset: 0.9,
    draw(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;

      // Happy wagging honey tail
      const tp = bez([-8, -8 + bob], [-15, -11 + bob], [-12 + sw, -18 + bob], 7);
      puffTail(
        g,
        tp,
        (i) => (i < 2 ? 1.5 : 1.8),
        () => '1234',
      );

      stubbyLegs(g, gt, '43', 'c', '231', 'ab');

      // Plump cozy pup body + soft cream chest fluff
      g.blob(-2.2, -8.6 + bob, 7.6, 5.0, '1234');
      g.blob(4.0, -7.8 + bob, 2.8, 3.6, 'aabb', 'p');

      // Big round mochi head
      const hy = bob;
      const earBounce = p.moving ? (p.step & 1 ? -1 : 0) : p.ear;
      // Far floppy ear behind head
      g.blob(10.8, -19.5 + hy + earBounce, 2.0, 4.2, 'eeff');
      mochiHead(g, 5.4, -18.2 + hy, 6.4, 5.6, '1234', 2.4);
      // Cream muzzle & chin
      g.blob(8.0, -15.4 + hy, 3.2, 2.2, 'aabb', 'p');
      // Near floppy drooping Lab ear hugging left cheek
      g.blob(-0.4, -17.8 + hy + earBounce, 2.3, 4.6, '2eef');

      // Big soulful glossy eyes + rosy cheeks + shiny dark nose + happy smile & tongue
      cuteEye(g, 3, -20 + hy, p.blink, 'kawaii23');
      cuteEye(g, 8, -20 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 2, -16 + hy, 2, 'R');
      cheekBlush(g, 10, -16 + hy, 2, 'R');
      g.put(10, -17 + hy, 'k');
      g.put(11, -17 + hy, 'k');
      g.put(10, -18 + hy, 'w', 'p');
      g.put(8, -15 + hy, 'K', 'p');
      g.put(9, -15 + hy, 'K', 'p');
      g.put(9, -14 + hy, 'p', 'p'); // sweet little pink tongue peek

      cuteScarf(g, p, 0, -12 + bob, 10, 1, 4, 1);
    },
    drawBack(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      const hy = bob;
      const earBounce = p.moving ? (p.step & 1 ? -1 : 0) : p.ear;

      backStubbyLegs(g, gt, '43', 'c', '231', 'ab');

      // Slight cream snout edge peeking right, then back of mochi head & floppy ears
      g.blob(10.4, -15.8 + hy, 2.0, 1.5, 'aabb');
      g.blob(10.6, -18.4 + hy + earBounce, 2.1, 4.3, 'eeff');
      mochiHead(g, 5.4, -18.2 + hy, 6.4, 5.6, '1234', 2.2);
      g.blob(-0.4, -17.8 + hy + earBounce, 2.3, 4.6, '2eef');

      // Plump back/rump in foreground
      g.blob(-2.2, -8.6 + bob, 7.6, 5.0, '1234');
      backScarf(g, p, -1, -12 + bob, 10, 0, 4);

      // Happy wagging honey tail prominently in foreground!
      const tp = bez([-7, -8 + bob], [-14, -11 + bob], [-11 + sw, -18 + bob], 7);
      puffTail(
        g,
        tp,
        (i) => (i < 2 ? 1.6 : 1.9),
        () => '1234',
      );
    },
  },

  // 5. Plump Orange Songbird — sunny winter borb with head crest
  bird: {
    pal: {
      1: [255, 190, 114],
      2: [244, 134, 62],
      3: [204, 88, 42],
      4: [148, 56, 30],
      a: [255, 248, 228],
      b: [242, 224, 190],
      y: [255, 214, 92],
      z: [222, 156, 40],
    },
    blinkOffset: 3.1,
    draw(g, p) {
      const hop = p.moving ? [0, -2, -3, -1][p.step & 3] : 0;
      const flap = p.moving ? (p.step & 1 ? 2 : 0) : p.ph === 1 ? 1 : 0;

      // Dainty hopping golden bird feet
      const fx = p.moving ? [1, 0, -1, 0][p.step & 3] : 0;
      g.rect(-2 + fx, -4 + hop, 2, 2, 'z');
      g.rect(-3 + fx, -2 + hop, 4, 1, 'y');
      g.rect(2 - fx, -4 + hop, 2, 2, 'z');
      g.rect(1 - fx, -2 + hop, 4, 1, 'y');

      // Cute fanned tail feathers
      g.line(-6, -9 + hop, -11, -12 + hop, '3');
      g.line(-6, -8 + hop, -11, -10 + hop, '2');
      g.line(-6, -7 + hop, -10, -8 + hop, '4');

      // Plump round borb body + cream chest fluff
      g.blob(-0.5, -10.2 + hop, 6.8, 5.8, '1234');
      g.blob(1.8, -8.5 + hop, 4.4, 4.0, 'aabb', 'p');

      // Cheerful flapping stubby side wing
      g.blob(-4.0, -10.5 + hop - flap, 3.6, 2.4, '2344');
      g.put(-5, -11 + hop - flap, '1', 'p');

      // Perky little 2-feather head crest tuft
      g.put(2, -24 + hop, '2');
      g.put(1, -25 + hop, '1');
      g.put(4, -24 + hop, '2');
      g.put(4, -26 + hop, '1');

      // Big round songbird head
      g.blob(3.4, -18.2 + hop, 5.5, 5.0, '1234');

      // Glossy eyes + rosy cheeks + petite sunny-gold beak
      cuteEye(g, 1, -20 + hop, p.blink, 'kawaii23');
      cuteEye(g, 6, -20 + hop, p.blink, 'kawaii23');
      cheekBlush(g, -1, -16 + hop, 2, 'R');
      cheekBlush(g, 7, -16 + hop, 2, 'R');
      g.put(8, -18 + hop, 'y');
      g.put(9, -18 + hop, 'y');
      g.put(10, -17 + hop, 'z');
      g.put(8, -17 + hop, 'z');
      g.put(9, -17 + hop, 'z');

      cuteScarf(g, p, -1, -13 + hop, 9, 0, 4, 1);
    },
    drawBack(g, p) {
      const hop = p.moving ? [0, -2, -3, -1][p.step & 3] : 0;
      const flap = p.moving ? (p.step & 1 ? 2 : 0) : p.ph === 1 ? 1 : 0;
      const fx = p.moving ? [1, 0, -1, 0][p.step & 3] : 0;

      g.rect(2 - fx, -4 + hop, 2, 2, 'z');
      g.rect(1 - fx, -2 + hop, 4, 1, 'y');
      g.rect(-2 + fx, -4 + hop, 2, 2, 'z');
      g.rect(-3 + fx, -2 + hop, 4, 1, 'y');

      // Beak tip peeking past far-right edge
      g.put(9, -18 + hop, 'y');
      g.put(10, -17 + hop, 'z');

      // Head crest + round back of head
      g.put(2, -24 + hop, '2');
      g.put(1, -25 + hop, '1');
      g.put(4, -24 + hop, '2');
      g.put(4, -26 + hop, '1');
      g.blob(3.4, -18.2 + hop, 5.5, 5.0, '1234');

      // Plump back + folded back wings
      g.blob(-0.5, -10.2 + hop, 6.8, 5.8, '1234');
      g.blob(-3.6, -10.5 + hop - flap, 3.8, 2.6, '2344');
      g.put(-4, -11 + hop - flap, '1', 'p');
      g.blob(3.4, -10.2 + hop - flap, 2.8, 2.3, '2344', 'p');

      backScarf(g, p, -1, -13 + hop, 9, -1, 4);

      // Fanned tail feathers in foreground
      g.line(-5, -8 + hop, -11, -11 + hop, '3');
      g.line(-5, -7 + hop, -11, -9 + hop, '2');
      g.line(-5, -6 + hop, -10, -7 + hop, '4');
    },
  },

  // 6. Subway Busker Octopus — squishy coral-pink mochi dome with wiggly curling tentacles
  octopus: {
    pal: {
      1: [255, 184, 188],
      2: [242, 130, 146],
      3: [204, 88, 114],
      4: [148, 56, 84],
      a: [255, 232, 228],
      b: [236, 188, 194],
    },
    blinkOffset: 1.2,
    draw(g, p) {
      const s = p.moving ? p.step & 3 : p.ph;
      const bob = p.moving ? [0, -1, -2, -1][s] : p.sway > 0 ? -1 : 0;

      // 6 wiggly tentacles scurrying rightward: back tentacles push left, front tentacles reach right!
      const specs: readonly [number, number, string][] = [
        [-9, -2, '34'],
        [-6, -1, '23'],
        [-2, -1, '23'],
        [2, 1, '23'],
        [6, 2, '23'],
        [9, 2, '34'],
      ];
      for (let i = 0; i < specs.length; i++) {
        const [tx, curl, ramp] = specs[i];
        const lift = (i + s) % 2 === 0 ? (p.moving ? 2 : 1) : 0;
        const stepX = p.moving ? ((i + s) % 2 === 0 ? 1 : 0) : 0;
        g.rect(tx, -8 + bob, 3, 5 - Math.min(2, lift), ramp[0]);
        g.put(tx + 2, -6 + bob, ramp[1]);
        const footY = -2 - lift;
        g.rect(tx + curl + stepX, footY - 1, 3, 2, ramp[0]);
        g.put(tx + curl + stepX + 1, footY, 'a', 'p');
      }

      // Directional 3/4 mochi octopus dome: plump mantle trailing upper-left, face dome forward-right
      g.blob(-0.8, -17.4 + bob, 6.2, 5.8, '1234');
      g.blob(2.2, -15.4 + bob, 7.6, 7.2, '1234');
      // Soft glossy specular droplet on upper-left mantle
      g.put(-3, -20 + bob, 'a', 'p');
      g.put(-4, -19 + bob, 'w', 'p');
      g.put(-2, -21 + bob, 'a', 'p');

      // Oversized glossy eyes + rosy cheeks + cute tiny smile shifted 3/4 right
      cuteEye(g, 0, -16 + bob, p.blink, 'kawaii23');
      cuteEye(g, 5, -16 + bob, p.blink, 'kawaii23');
      cheekBlush(g, -2, -12 + bob, 2, 'R');
      cheekBlush(g, 7, -12 + bob, 2, 'R');
      g.put(3, -12 + bob, 'K', 'p');
      g.put(4, -11 + bob, 'K', 'p');
      g.put(5, -12 + bob, 'K', 'p');

      cuteScarf(g, p, -4, -9 + bob, 12, -4, 4, 1);
    },
    drawBack(g, p) {
      const s = p.moving ? p.step & 3 : p.ph;
      const bob = p.moving ? [0, -1, -2, -1][s] : p.sway > 0 ? -1 : 0;

      // Scurrying tentacles (front tentacles further up-right, back tentacles closer in foreground)
      const specs: readonly [number, number, string, number][] = [
        [9, 2, '34', 1],
        [6, 2, '34', 1],
        [2, 1, '23', 0],
        [-2, -1, '23', 0],
        [-6, -1, '23', 0],
        [-9, -2, '23', 0],
      ];
      for (let i = 0; i < specs.length; i++) {
        const [tx, curl, ramp, depthLift] = specs[i];
        const lift = (i + s) % 2 === 0 ? (p.moving ? 2 : 1) : 0;
        g.rect(tx, -8 + bob, 3, 5 - Math.min(2, lift), ramp[0]);
        g.put(tx + 2, -6 + bob, ramp[1]);
        const footY = -2 - lift - depthLift;
        g.rect(tx + curl, footY - 1, 3, 2, ramp[0]);
        g.put(tx + curl + 1, footY, 'a', 'p');
      }

      // Back of plump coral mochi dome (glossy highlight + cute soft spots, no eyes)
      g.blob(2.2, -15.4 + bob, 7.6, 7.2, '1234');
      g.blob(-0.8, -17.4 + bob, 6.2, 5.8, '1234');
      g.put(-3, -20 + bob, 'a', 'p');
      g.put(-4, -19 + bob, 'w', 'p');
      g.put(1, -18 + bob, 'a', 'p');
      g.put(2, -18 + bob, 'b', 'p');
      g.put(-1, -14 + bob, 'a', 'p');

      backScarf(g, p, -4, -9 + bob, 12, -2, 4);
    },
  },

  // 7. Fluffy Anteater — cream-and-cocoa mochi anteater with curved snoot & plume tail
  anteater: {
    pal: {
      1: [236, 218, 190],
      2: [202, 174, 142],
      3: [158, 130, 102],
      4: [110, 86, 68],
      a: [254, 248, 238],
      b: [232, 222, 206],
      d: [78, 62, 60],
      e: [52, 40, 44],
      p: [248, 156, 170],
    },
    blinkOffset: 2.6,
    draw(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;

      // Huge fluffy broom-plume tail sweeping behind
      const tp = bez([-7, -9 + bob], [-15, -12 + bob], [-13 + sw, -19 + bob], 7);
      puffTail(
        g,
        tp,
        (i) => (i < 2 ? 2.2 : i < 5 ? 3.0 : 2.5),
        (i) => (i % 2 === 1 ? '34de' : '1234'),
      );

      // Stubby paws (dark front socks with crisp cream ankle band)
      stubbyLegs(g, gt, '43', 'e', '231', 'ad');

      // Plump bean body with iconic diagonal dark-cocoa shoulder stripe + white trim
      g.blob(-2.2, -8.8 + bob, 7.6, 5.2, '1234');
      g.line(-3, -13 + bob, 3, -7 + bob, 'a', 'p');
      g.line(-4, -12 + bob, 2, -6 + bob, 'd', 'p');
      g.line(-5, -11 + bob, 1, -5 + bob, 'd', 'p');
      g.line(-6, -10 + bob, 0, -5 + bob, 'e', 'p');

      // Cute round head + tiny plush round ears
      const hy = bob;
      roundEar(g, 1.8, -20.5 + hy, 1.8, 1.8, '2344', 'H');
      roundEar(g, 6.2, -20.5 + hy, 1.8, 1.8, '1234', 'H');
      g.blob(4.2, -16.6 + hy, 5.4, 4.6, '1234');

      // Adorable gently curved tapering anteater snoot with tiny pink button tip!
      g.blob(9.6, -15.4 + hy, 3.4, 2.5, '1234');
      g.blob(12.6, -14.2 + hy, 2.4, 1.8, '2344');
      g.put(15, -14 + hy, 'p');
      g.put(15, -13 + hy, 'K');

      // Glossy eyes + rosy cheeks
      cuteEye(g, 2, -18 + hy, p.blink, 'kawaii23');
      cuteEye(g, 6, -18 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 0, -14 + hy, 2, 'R');
      cheekBlush(g, 8, -14 + hy, 2, 'R');

      cuteScarf(g, p, -1, -12 + bob, 9, 0, 4, 1);
    },
    drawBack(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      const hy = bob;

      backStubbyLegs(g, gt, '43', 'e', '231', 'ad');

      // Tapering snoot peeking forward-right, back of round ears (no pink inside) + back of head
      g.blob(10.0, -15.4 + hy, 3.0, 2.2, '1234');
      g.blob(12.6, -14.4 + hy, 2.2, 1.6, '2344');
      g.put(15, -14 + hy, 'p');
      g.blob(6.2, -20.5 + hy, 1.8, 1.8, '2344');
      g.blob(1.8, -20.5 + hy, 1.8, 1.8, '1234');
      g.blob(4.2, -16.6 + hy, 5.4, 4.6, '1234');

      // Plump back with iconic diagonal shoulder stripe
      g.blob(-2.2, -8.8 + bob, 7.6, 5.2, '1234');
      g.line(-3, -13 + bob, 3, -7 + bob, 'a', 'p');
      g.line(-4, -12 + bob, 2, -6 + bob, 'd', 'p');
      g.line(-5, -11 + bob, 1, -5 + bob, 'e', 'p');
      backScarf(g, p, -1, -12 + bob, 9, -1, 4);

      // Huge fluffy broom-plume tail in foreground
      const tp = bez([-6, -9 + bob], [-14, -12 + bob], [-12 + sw, -19 + bob], 7);
      puffTail(
        g,
        tp,
        (i) => (i < 2 ? 2.3 : i < 5 ? 3.1 : 2.6),
        (i) => (i % 2 === 1 ? '34de' : '1234'),
      );
    },
  },

  // 8. Cozy Baby Crocodile — squishy mint-jade gator with butter belly & smile tooth
  croc: {
    pal: {
      1: [168, 228, 148],
      2: [112, 188, 102],
      3: [74, 142, 74],
      4: [48, 98, 54],
      a: [252, 242, 190],
      b: [230, 212, 142],
      d: [84, 158, 78],
    },
    blinkOffset: 0.7,
    draw(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;

      // Chubby wagging gator tail with tiny cute dorsal bumps
      const tp = bez([-8, -7 + bob], [-14, -7 + bob], [-16 + sw, -10 + bob], 6);
      puffTail(
        g,
        tp,
        (i) => Math.max(1.2, 2.5 - i * 0.22),
        () => '1234',
      );
      g.put(-11, -10 + bob, 'd');
      g.put(-14, -10 + bob, 'd');

      stubbyLegs(g, gt, '43', '4', '231', '34');

      // Plump mint body + cute dorsal bumps + butter-cream belly
      g.blob(-2.2, -8.2 + bob, 7.6, 4.8, '1234');
      g.blob(-1.2, -6.2 + bob, 5.4, 2.4, 'aabb', 'p');
      g.put(-5, -13 + bob, 'd');
      g.put(-2, -13 + bob, 'd');

      // Friendly rounded baby-gator head & wide smiling snout
      const hy = bob;
      g.blob(4.2, -15.4 + hy, 6.0, 4.5, '1234');
      g.blob(10.6, -14.2 + hy, 4.4, 2.9, '1234');
      g.blob(10.6, -12.4 + hy, 3.6, 1.3, 'aabb', 'p');
      // Tiny nostril + friendly smile + one adorable peeking white tooth!
      g.put(13, -16 + hy, '4', 'p');
      g.line(9, -13 + hy, 14, -13 + hy, 'K', 'p');
      g.put(12, -12 + hy, 'W', 'p');

      // Raised dome eyes with glossy sparkle + rosy cheeks
      g.blob(3.2, -18.5 + hy, 2.1, 2.1, '1123');
      g.blob(7.6, -18.5 + hy, 2.1, 2.1, '1123');
      cuteEye(g, 2, -19 + hy, p.blink, 'kawaii23');
      cuteEye(g, 7, -19 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 0, -14 + hy, 2, 'R');
      cheekBlush(g, 9, -14 + hy, 2, 'R');

      cuteScarf(g, p, -1, -11 + bob, 10, 0, 4, 1);
    },
    drawBack(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      const hy = bob;

      backStubbyLegs(g, gt, '43', '4', '231', '34');

      // Snout peeking right + back of head + smooth green backs of eye domes
      g.blob(10.6, -14.2 + hy, 4.2, 2.6, '1234');
      g.blob(7.6, -18.5 + hy, 2.0, 2.0, '2344');
      g.blob(3.2, -18.5 + hy, 2.0, 2.0, '1123');
      g.blob(4.2, -15.4 + hy, 6.0, 4.5, '1234');

      // Plump mint back with cute dorsal bumps running along the spine
      g.blob(-2.2, -8.2 + bob, 7.6, 4.8, '1234');
      g.put(-5, -13 + bob, 'd');
      g.put(-2, -13 + bob, 'd');
      g.put(1, -12 + bob, 'd', 'p');
      g.put(-3, -10 + bob, '3', 'p');
      g.put(0, -9 + bob, '3', 'p');
      backScarf(g, p, -1, -11 + bob, 10, -1, 4);

      // Chubby wagging gator tail in foreground
      const tp = bez([-7, -7 + bob], [-13, -7 + bob], [-15 + sw, -10 + bob], 6);
      puffTail(
        g,
        tp,
        (i) => Math.max(1.3, 2.6 - i * 0.22),
        () => '1234',
      );
      g.put(-10, -10 + bob, 'd');
      g.put(-13, -10 + bob, 'd');
    },
  },

  // 9. Gentle Spotted Cow — marshmallow cream-and-cocoa cow with butter horns & blush muzzle
  cow: {
    pal: {
      1: [255, 251, 244],
      2: [242, 236, 224],
      3: [214, 204, 190],
      4: [170, 158, 144],
      d: [76, 62, 68],
      e: [50, 40, 46],
      p: [252, 184, 194],
      q: [232, 142, 158],
      y: [246, 218, 156],
      z: [212, 178, 114],
    },
    lighten: 0.45,
    keep: 0.2,
    blinkOffset: 2.0,
    draw(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;

      // Swishing cow tail with cute cocoa tuft
      const tp = bez([-9, -9 + bob], [-14, -8 + bob], [-13 + sw, -4 + bob], 6);
      for (const [x, y] of tp) g.put(x, y, '3');
      g.blob(tp[6][0], tp[6][1], 1.7, 1.6, 'ddee');

      stubbyLegs(g, gt, '43', 'e', '231', 'de');

      // Plump marshmallow cow body + organic cocoa spots
      g.blob(-2.2, -8.6 + bob, 7.8, 5.2, '1234');
      g.disc(-5.5, -10.5 + bob, 2.8, 2.4, 'd', 'p');
      g.disc(-0.2, -7.2 + bob, 2.2, 2.0, 'd', 'p');
      g.disc(-7.2, -6.8 + bob, 1.8, 1.6, 'e', 'p');

      // Cute floppy ears + tiny butter horns + big round mochi head
      const hy = bob;
      // Side ears
      g.blob(-1.6, -20.5 + hy, 2.4, 1.6, 'ddee');
      g.put(-2, -20 + hy, 'H', 'p');
      g.blob(11.6, -20.5 + hy, 2.4, 1.6, '1234');
      g.put(12, -20 + hy, 'H', 'p');
      // Tiny butter horns
      g.rect(1, -26 + hy, 2, 3, 'y');
      g.put(1, -26 + hy, 'z');
      g.rect(8, -26 + hy, 2, 3, 'y');
      g.put(9, -26 + hy, 'z');

      mochiHead(g, 5.2, -18.4 + hy, 6.5, 5.6, '1234', 2.4);
      // Iconic cocoa eye-patch spot on upper-left brow
      g.disc(1.8, -21.2 + hy, 2.8, 2.4, 'd', 'p');

      // Wide squishy blush-pink cow muzzle with cute nostril dots & smile
      g.blob(7.2, -14.8 + hy, 4.4, 2.7, 'pppq');
      g.put(6, -15 + hy, 'q', 'p');
      g.put(9, -15 + hy, 'q', 'p');
      g.put(7, -13 + hy, 'K', 'p');
      g.put(8, -13 + hy, 'K', 'p');

      // Big glossy eyes + rosy cheeks
      cuteEye(g, 3, -20 + hy, p.blink, 'kawaii23');
      cuteEye(g, 8, -20 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 1, -16 + hy, 2, 'R');
      cheekBlush(g, 10, -16 + hy, 2, 'R');

      cuteScarf(g, p, -1, -12 + bob, 10, 0, 4, 1);
    },
    drawBack(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      const hy = bob;

      backStubbyLegs(g, gt, '43', 'e', '231', 'de');

      // Blush muzzle peeking subtly on far-right, back of floppy ears, butter horns, back of head
      g.blob(10.6, -15.2 + hy, 2.0, 1.8, 'pppq');
      g.blob(11.6, -20.5 + hy, 2.4, 1.6, '2344');
      g.blob(-1.6, -20.5 + hy, 2.4, 1.6, 'ddee');
      g.rect(1, -26 + hy, 2, 3, 'y');
      g.put(1, -26 + hy, 'z');
      g.rect(8, -26 + hy, 2, 3, 'y');
      g.put(9, -26 + hy, 'z');
      mochiHead(g, 5.2, -18.4 + hy, 6.5, 5.6, '1234', 2.2);
      g.disc(1.8, -20.4 + hy, 2.6, 2.2, 'd', 'p');

      // Plump marshmallow back with cocoa spots
      g.blob(-2.2, -8.6 + bob, 7.8, 5.2, '1234');
      g.disc(-5.2, -10.2 + bob, 2.8, 2.4, 'd', 'p');
      g.disc(0.0, -7.8 + bob, 2.4, 2.1, 'd', 'p');
      g.disc(-6.8, -6.6 + bob, 1.8, 1.6, 'e', 'p');
      backScarf(g, p, -1, -12 + bob, 10, -1, 4);

      // Swishing cow tail in foreground!
      const tp = bez([-8, -9 + bob], [-13, -8 + bob], [-12 + sw, -4 + bob], 6);
      for (const [x, y] of tp) g.put(x, y, '3');
      g.blob(tp[6][0], tp[6][1], 1.7, 1.6, 'ddee');
    },
  },

  // 10. Park Squirrel — fluffy russet buddy with giant bouncy S-plume tail
  squirrel: {
    pal: {
      1: [242, 168, 104],
      2: [208, 122, 64],
      3: [164, 84, 44],
      4: [112, 54, 30],
      a: [255, 246, 228],
      b: [242, 224, 194],
      c: [206, 184, 154],
      p: [248, 152, 168],
    },
    blinkOffset: 1.5,
    draw(g, p) {
      const gt = gait(p, 2);
      const hop = p.moving ? [0, -2, -1, 0][p.step & 3] : 0;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;

      // Giant bouncy curled cloud-plume tail rising high behind!
      const tp = bez([-6, -6 + hop], [-17, -14 + hop], [-8 + sw, -25 + hop], 9);
      puffTail(
        g,
        tp,
        (i) => (i < 2 ? 2.1 : i < 7 ? 3.2 : 2.8),
        (i) => (i >= 7 ? '1123' : '1234'),
      );
      // Soft cream underside highlight inside tail curl
      g.blob(-11 + sw * 0.4, -19 + hop, 2.0, 2.6, 'aabb', 'p');

      stubbyLegs(g, gt, '43', 'c', '231', 'ab', [-7, -4, 0, 3], 2);

      // Compact plump upright-ish squirrel body + creamy fluffy tummy
      g.blob(-1.2, -8.8 + hop, 6.2, 5.2, '1234');
      g.blob(2.4, -8.0 + hop, 3.2, 4.0, 'aabb', 'p');

      // Tufted little squirrel ears + big puffy acorn-cheek head
      const hy = hop;
      const tw = p.ear ? 1 : 0;
      ear(g, 1, -21 + hy, 4, 5, -0.5 - tw, '2', 'p');
      ear(g, 7, -21 + hy, 4, 5, 0.5, '2', 'p');
      mochiHead(g, 4.2, -18.0 + hy, 5.8, 5.1, '1234', 2.6);
      // Cream puffy cheeks & muzzle
      g.blob(6.4, -15.2 + hy, 3.6, 2.2, 'aabb', 'p');

      // Glossy sparkling eyes + rosy cheeks + tiny cute button nose & happy smile
      cuteEye(g, 2, -20 + hy, p.blink, 'kawaii23');
      cuteEye(g, 7, -20 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 0, -16 + hy, 2, 'R');
      cheekBlush(g, 8, -16 + hy, 2, 'R');
      g.put(8, -17 + hy, 'K', 'p');
      g.put(7, -15 + hy, 'K', 'p');
      g.put(8, -15 + hy, 'W', 'p'); // tiny cute squirrel tooth smile!

      cuteScarf(g, p, -1, -12 + hop, 10, 0, 4, 1);
    },
    drawBack(g, p) {
      const gt = gait(p, 2);
      const hop = p.moving ? [0, -2, -1, 0][p.step & 3] : 0;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      const hy = hop;
      const tw = p.ear ? 1 : 0;

      backStubbyLegs(g, gt, '43', 'c', '231', 'ab', [-7, -4, 0, 3], 2);

      // Back of tufted ears (outer russet fur) + back of head
      ear(g, 7, -21 + hy, 4, 5, 0.5, '3', '2');
      ear(g, 1, -21 + hy, 4, 5, -0.5 - tw, '2', '3');
      mochiHead(g, 4.2, -18.0 + hy, 5.8, 5.1, '1234', 2.4);

      // Plump russet back
      g.blob(-1.2, -8.8 + hop, 6.2, 5.2, '1234');
      backScarf(g, p, -1, -12 + hop, 10, -1, 4);

      // Giant bouncy curled cloud-plume tail prominently in foreground!
      const tp = bez([-5, -6 + hop], [-15, -14 + hop], [-7 + sw, -25 + hop], 9);
      puffTail(
        g,
        tp,
        (i) => (i < 2 ? 2.1 : i < 7 ? 3.2 : 2.8),
        (i) => (i >= 7 ? '1123' : '1234'),
      );
      g.blob(-10 + sw * 0.4, -19 + hop, 2.0, 2.6, 'aabb', 'p');
    },
  },
};
