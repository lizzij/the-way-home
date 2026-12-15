/**
 * Set A of The Way Home's ultra-cute animal companions: cat, rat, pigeon,
 * shiba, raccoon, fox and panda.
 *
 * Each species is drawn in right-facing local space with the feet centred on
 * (0, 0) using chibi / mochi proportions: a big plush head (~half the
 * silhouette height) with puffy cheeks, glossy sparkling eyes and rosy
 * blushes, a plump squishy body, stubby paws and a lively tail. Palette keys
 * avoid the shared COMMON keys (o k K w W R H x) and the scarf keys (S T U V)
 * so every coat swatch recolours only the fur/feather ramp.
 */
import {
  type AnimalRig,
  type Grid,
  type Gait,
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

export type SetASpecies = 'cat' | 'rat' | 'pigeon' | 'shiba' | 'raccoon' | 'fox' | 'panda';

export type SetASpeciesDef = SpeciesDef & {
  drawBack?(g: Grid, p: Pose): void;
};

export const RIGS_SET_A: Record<SetASpecies, AnimalRig> = {
  cat: { headX: 5, headY: -24, eyeX: 7, eyeY: -18, neckX: 5, neckY: -11, backX: -8, backY: -16, handX: 13, handY: -10, topY: -27, shadowRx: 11, mini: true },
  rat: { headX: 5, headY: -18, eyeX: 6, eyeY: -13, neckX: 4, neckY: -7, backX: -6, backY: -13, handX: 14, handY: -7, topY: -22, shadowRx: 10, mini: true },
  pigeon: { headX: 5, headY: -24, eyeX: 5, eyeY: -20, neckX: 4, neckY: -14, backX: -7, backY: -15, handX: 12, handY: -18, topY: -25, shadowRx: 8, mini: true },
  shiba: { headX: 5, headY: -24, eyeX: 7, eyeY: -18, neckX: 5, neckY: -11, backX: -8, backY: -16, handX: 14, handY: -10, topY: -28, shadowRx: 11, mini: true },
  raccoon: { headX: 5, headY: -24, eyeX: 7, eyeY: -18, neckX: 5, neckY: -11, backX: -8, backY: -16, handX: 14, handY: -10, topY: -27, shadowRx: 11, mini: true },
  fox: { headX: 5, headY: -24, eyeX: 7, eyeY: -18, neckX: 5, neckY: -11, backX: -7, backY: -16, handX: 14, handY: -10, topY: -29, shadowRx: 11, mini: true },
  panda: { headX: 5, headY: -25, eyeX: 7, eyeY: -18, neckX: 4, neckY: -11, backX: -8, backY: -17, handX: 13, handY: -10, topY: -27, shadowRx: 12, mini: true },
};

// ---------------------------------------------------------------------------
// Shared chibi quadruped helpers
// ---------------------------------------------------------------------------

/** Four stubby paws: far pair (darker) then near pair, in diagonal gait. */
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

/** Puffy mochi head: a round dome plus two soft cheek puffs low on the sides. */
function mochiHead(g: Grid, cx: number, cy: number, rx: number, ry: number, ramp: string, cheek = 2.4): void {
  g.blob(cx - rx + 1.6, cy + ry - 2.6, cheek, cheek * 0.85, ramp);
  g.blob(cx + rx - 1.4, cy + ry - 2.6, cheek, cheek * 0.85, ramp);
  g.blob(cx, cy, rx, ry, ramp);
}

/** A fluffy tail made of overlapping soft puffs following a bezier curve. */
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

// ---------------------------------------------------------------------------
// Species
// ---------------------------------------------------------------------------

export const ANIMALS_SET_A: Record<SetASpecies, SetASpeciesDef> = {
  // 1. Mochi Ginger Bodega Kitty
  cat: {
    pal: {
      1: [255, 200, 128],
      2: [240, 152, 76],
      3: [204, 108, 52],
      4: [140, 66, 40],
      a: [255, 248, 234],
      b: [246, 228, 200],
      c: [214, 188, 158],
      p: [250, 164, 176],
      q: [214, 112, 132],
    },
    blinkOffset: 0,
    draw(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      // Big high curled fluffy tail with a creamy tip
      const tp = bez([-8, -8 + bob], [-17, -11 + bob], [-12 + sw, -21 + bob], 9);
      puffTail(
        g,
        tp,
        (i) => (i < 2 ? 1.6 : 2.1),
        (i) => (i >= 8 ? 'aabc' : i % 3 === 1 ? '3334' : '1234'),
      );
      g.blob(tp[9][0] + 1.6, tp[9][1] + 0.6, 1.5, 1.4, 'aabb');
      stubbyLegs(g, gt, '43', 'c', '231', 'ab');
      // Plump loaf body + tabby stripes + cream chest fluff
      g.blob(-2.5, -8.5 + bob, 7.4, 4.9, '1234');
      for (const sx of [-8, -5, -2]) {
        g.put(sx, -13 + bob, '3', 'p');
        g.put(sx, -12 + bob, '3', 'p');
        g.put(sx - 1, -11 + bob, '3', 'p');
      }
      g.blob(2.8, -7.6 + bob, 2.6, 3.4, 'aabc', 'p');
      // Ears (near one twitches) with soft pink insides
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      ear(g, 0, -22 + hy + tw, 5, 5, -0.8 - tw, '2', 'p');
      ear(g, 10, -22 + hy, 5, 5, 0.8, '2', 'p');
      mochiHead(g, 5, -18 + hy, 7.4, 6.4, '1234');
      // Forehead tabby "M" + cheek stripe
      g.put(4, -24 + hy, '3', 'p');
      g.put(4, -23 + hy, '3', 'p');
      g.put(6, -24 + hy, '3', 'p');
      g.put(6, -23 + hy, '3', 'p');
      g.put(5, -23 + hy, '3', 'p');
      g.put(-1, -18 + hy, '3', 'p');
      g.put(-1, -17 + hy, '3', 'p');
      // Cream muzzle & chin
      g.blob(7.4, -14.4 + hy, 3.6, 2.4, 'aaab', 'p');
      cuteEye(g, 4, -19 + hy, p.blink, 'kawaii23');
      cuteEye(g, 9, -19 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 1, -16 + hy, 2, 'R');
      cheekBlush(g, 11, -16 + hy, 2, 'R');
      // Tiny pink nose + :3 mouth
      g.put(7, -16 + hy, 'p', 'p');
      g.put(6, -15 + hy, 'K', 'p');
      g.put(8, -15 + hy, 'K', 'p');
      g.put(7, -14 + hy, 'q', 'p');
      cuteScarf(g, p, 0, -12 + bob, 10, 1, 4, 1);
      // Soft short whiskers
      g.line(12, -16 + hy, 14, -17 + hy, 'b', 'o');
      g.line(12, -15 + hy, 14, -14 + hy, 'b', 'o');
    },
    drawBack(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      backStubbyLegs(g, gt, '43', 'c', '231', 'ab');
      // Back of triangular ears (outer ginger fur, no pink inside) + round back of head
      ear(g, 10, -22 + hy, 5, 5, 0.8, '3', '2');
      ear(g, 0, -22 + hy + tw, 5, 5, -0.8 - tw, '2', '3');
      mochiHead(g, 5, -18 + hy, 7.4, 6.4, '1234');
      // Subtle tabby crown & nape stripes on the back of the head
      for (const sx of [3, 5, 7]) {
        g.put(sx, -23 + hy, '3', 'p');
        g.put(sx, -22 + hy, '3', 'p');
      }
      g.put(1, -18 + hy, '3', 'p');
      g.put(2, -17 + hy, '3', 'p');
      // Plump striped loaf back in foreground
      g.blob(-2.5, -8.5 + bob, 7.4, 4.9, '1234');
      for (const sx of [-7, -4, -1]) {
        g.put(sx, -12 + bob, '3', 'p');
        g.put(sx, -11 + bob, '3', 'p');
        g.put(sx - 1, -10 + bob, '3', 'p');
      }
      backScarf(g, p, 0, -12 + bob, 10, -1, 4);
      // Big high curled fluffy tabby tail waving prominently in foreground!
      const tp = bez([-7, -8 + bob], [-16, -11 + bob], [-11 + sw, -21 + bob], 9);
      puffTail(
        g,
        tp,
        (i) => (i < 2 ? 1.6 : 2.1),
        (i) => (i >= 8 ? 'aabc' : i % 3 === 1 ? '3334' : '1234'),
      );
      g.blob(tp[9][0] + 1.6, tp[9][1] + 0.6, 1.5, 1.4, 'aabb');
    },
  },

  // 2. Storybook NYC mouse-rat dumpling
  rat: {
    pal: {
      1: [196, 184, 176],
      2: [160, 146, 138],
      3: [122, 110, 106],
      4: [84, 74, 76],
      a: [246, 238, 228],
      b: [222, 210, 198],
      c: [186, 172, 162],
      p: [248, 168, 178],
      q: [214, 118, 136],
    },
    blinkOffset: 1.1,
    draw(g, p) {
      const s = p.step & 3;
      const bob = p.moving ? (s & 1 ? -1 : 0) : 0;
      const la = p.moving && (s === 0 || s === 2) ? 1 : 0;
      const lb = p.moving && (s === 1 || s === 3) ? 1 : 0;
      const wag = p.moving ? SWAY[s] : p.sway;
      // Delicate curling rosy tail
      const tp = bez([-7, -5 + bob], [-16, -3], [-14 + wag, -12 + bob], 14);
      tp.forEach(([x, y], i) => g.put(x, y, i % 5 === 2 ? 'q' : 'p'));
      const [ex, ey] = tp[tp.length - 1];
      g.put(ex + 1, ey - 1, 'p');
      // Scurrying stubby pink paws
      leg(g, -5, 2, -5, lb, 0, '43', 'q');
      leg(g, 4, 2, -5, la, 0, '43', 'q');
      leg(g, -7, 3, -5, la, la, '23', 'p');
      leg(g, 1, 3, -5, lb, -lb, '23', 'p');
      // Chubby bean body + creamy tummy
      g.blob(-1.5, -6.5 + bob, 6.6, 4.4, '1234');
      g.blob(1.5, -4.5 + bob, 4.4, 2, 'bbcc', 'p');
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      // Big round far ear, then head, then near ear
      roundEar(g, 0.6, -17.4 + hy, 3.5, 3.5, '2334', 'q');
      mochiHead(g, 5, -12.6 + hy, 6.2, 5.4, '1234', 2);
      roundEar(g, 9.2, -17.6 + hy - tw, 3.7, 3.7, '1234', 'p');
      // Little round snout + cream muzzle
      g.blob(10.4, -10.8 + hy, 2.4, 1.9, '1123');
      g.blob(9.6, -9.6 + hy, 2.6, 1.2, 'aabb', 'p');
      cuteEye(g, 3, -14 + hy, p.blink, 'kawaii23');
      cuteEye(g, 7, -14 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 1, -11 + hy, 2, 'R');
      cheekBlush(g, 9, -11 + hy, 1, 'R');
      // Twitchy button nose + tiny smile
      const nt = p.moving && s === 2 ? 1 : 0;
      g.put(12 + nt, -11 + hy, 'p');
      g.put(12 + nt, -10 + hy, 'q');
      g.put(10, -9 + hy, 'K', 'p');
      cuteScarf(g, p, 0, -8 + bob, 8, 1, 2, 1);
      g.line(13, -10 + hy, 14, -11 + hy, 'c', 'o');
      g.line(13, -9 + hy, 14, -8 + hy, 'c', 'o');
    },
    drawBack(g, p) {
      const s = p.step & 3;
      const bob = p.moving ? (s & 1 ? -1 : 0) : 0;
      const la = p.moving && (s === 0 || s === 2) ? 1 : 0;
      const lb = p.moving && (s === 1 || s === 3) ? 1 : 0;
      const wag = p.moving ? SWAY[s] : p.sway;
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      leg(g, 4, 2, -5, la + 1, 0, '43', 'q');
      leg(g, 1, 3, -5, lb + 1, -lb, '43', 'q');
      leg(g, -5, 2, -5, lb, 0, '43', 'q');
      leg(g, -7, 3, -5, la, la, '23', 'p');
      // Tiny snout peeking right + back of big round grey ears (outer fur) + round head back
      g.blob(11.0, -10.8 + hy, 1.8, 1.5, '1123');
      g.put(12, -11 + hy, 'p');
      g.blob(9.2, -17.6 + hy - tw, 3.6, 3.6, '2344');
      mochiHead(g, 5, -12.6 + hy, 6.2, 5.4, '1234', 2);
      g.blob(0.6, -17.4 + hy, 3.5, 3.5, '1234');
      // Chubby grey bean back in foreground
      g.blob(-1.5, -6.5 + bob, 6.6, 4.4, '1234');
      backScarf(g, p, 0, -8 + bob, 8, -1, 2);
      // Delicate curling rosy tail in foreground
      const tp = bez([-6, -5 + bob], [-15, -3], [-13 + wag, -12 + bob], 14);
      tp.forEach(([x, y], i) => g.put(x, y, i % 5 === 2 ? 'q' : 'p'));
      const [ex, ey] = tp[tp.length - 1];
      g.put(ex + 1, ey - 1, 'p');
    },
  },

  // 3. Chubby NYC "borb" pigeon
  pigeon: {
    pal: {
      1: [190, 198, 216],
      2: [146, 156, 182],
      3: [108, 118, 146],
      4: [72, 78, 106],
      a: [246, 244, 238],
      d: [52, 56, 76],
      e: [124, 104, 116],
      f: [84, 68, 82],
      g: [86, 214, 164],
      G: [38, 160, 140],
      m: [176, 124, 214],
      n: [118, 80, 168],
      i: [246, 146, 150],
      j: [212, 98, 112],
    },
    keep: 0.1,
    blinkOffset: 2.3,
    draw(g, p) {
      const s = p.step & 3;
      const la = p.moving && s === 3 ? 1 : 0;
      const lb = p.moving && s === 1 ? 1 : 0;
      const bob = p.moving && s & 1 ? -1 : 0;
      const hd = p.moving ? [0, 1, 2, 1][s] : 0; // happy strut head-bob
      const flap = p.moving ? (s === 1 ? -1 : 0) : p.ph === 2 ? -1 : 0;
      // Fanned little tail with a dark band
      const tl = bez([-6, -10 + bob], [-9, -10 + bob], [-11, -7 + bob], 3);
      puffTail(g, tl, (i) => 1.9 - i * 0.2, (i) => (i === 3 ? 'dddd' : '2334'));
      // Tiny coral-pink webbed feet
      const foot = (x: number, lift: number): void => {
        g.rect(x, -4 - lift, 1, 3 - lift, 'j');
        g.rect(x - 1, -2 - lift, 3, 1, 'i');
        g.put(x + 2, -2 - lift, 'j');
      };
      foot(-2, lb);
      foot(1, la);
      // Ultra-round puffed winter body + pale puffed chest
      g.blob(-0.5, -9 + bob, 7, 6.4, '1234');
      g.blob(3, -9.6 + bob, 3, 4.2, '1122', 'p');
      // Neat folded wing with a soft flutter
      g.blob(-3, -8.6 + bob + flap, 4.6, 3.4, '2334', 'p');
      g.line(-6, -9 + bob + flap, -2, -9 + bob + flap, 'd', 'p');
      g.line(-6, -7 + bob + flap, -3, -7 + bob + flap, 'd', 'p');
      g.put(-8, -6 + bob + flap, 'd');
      // Round bobbing head
      const hx = hd;
      g.blob(4 + hx * 0.5, -15 + bob, 3.4, 3, '1234');
      g.blob(4.6 + hx, -19 + bob, 4.8, 4.6, '1234');
      // Iridescent emerald / violet collar shimmer
      for (let x = 0; x <= 8; x++) {
        const cx = x + Math.round(hx * 0.5);
        g.paintOver(cx, -15 + bob, x % 2 ? 'G' : 'g', '1234');
        g.paintOver(cx, -14 + bob, x % 2 ? 'g' : 'm', '1234');
        g.paintOver(cx, -13 + bob, x % 2 ? 'n' : 'm', '1234');
      }
      // Pale cere + petite beak
      g.put(9 + hx, -20 + bob, 'a', 'p');
      g.put(10 + hx, -19 + bob, 'e');
      g.put(11 + hx, -19 + bob, 'e');
      g.put(10 + hx, -18 + bob, 'f');
      cuteEye(g, 5 + hx, -21 + bob, p.blink, 'kawaii23');
      cheekBlush(g, 7 + hx, -18 + bob, 2, 'R');
      cuteScarf(g, p, 1 + Math.round(hx * 0.5), -14 + bob, 7, 1, 3, 1);
    },
    drawBack(g, p) {
      const s = p.step & 3;
      const la = p.moving && s === 3 ? 1 : 0;
      const lb = p.moving && s === 1 ? 1 : 0;
      const bob = p.moving && s & 1 ? -1 : 0;
      const hd = p.moving ? [0, 1, 2, 1][s] : 0;
      const flap = p.moving ? (s === 1 ? -1 : 0) : p.ph === 2 ? -1 : 0;
      const foot = (x: number, lift: number): void => {
        g.rect(x, -4 - lift, 1, 3 - lift, 'j');
        g.rect(x - 1, -2 - lift, 3, 1, 'i');
        g.put(x + 2, -2 - lift, 'j');
      };
      foot(1, la + 1);
      foot(-2, lb);
      // Petite beak tip peeking right + round back of head + full iridescent collar shimmer
      const hx = hd;
      g.put(10 + hx, -19 + bob, 'e');
      g.put(11 + hx, -19 + bob, 'f');
      g.blob(4 + hx * 0.5, -15 + bob, 3.4, 3, '1234');
      g.blob(4.6 + hx, -19 + bob, 4.8, 4.6, '1234');
      for (let x = 0; x <= 8; x++) {
        const cx = x + Math.round(hx * 0.5);
        g.paintOver(cx, -15 + bob, x % 2 ? 'G' : 'g', '1234');
        g.paintOver(cx, -14 + bob, x % 2 ? 'g' : 'm', '1234');
        g.paintOver(cx, -13 + bob, x % 2 ? 'n' : 'm', '1234');
      }
      // Ultra-round puffed back + folded wings with dark wing bars
      g.blob(-0.5, -9 + bob, 7, 6.4, '1234');
      g.blob(-3, -8.6 + bob + flap, 4.6, 3.4, '2334', 'p');
      g.line(-6, -9 + bob + flap, -1, -9 + bob + flap, 'd', 'p');
      g.line(-6, -7 + bob + flap, -2, -7 + bob + flap, 'd', 'p');
      g.blob(3.0, -8.8 + bob + flap, 3.2, 3.0, '2334', 'p');
      g.line(1, -9 + bob + flap, 4, -9 + bob + flap, 'd', 'p');
      backScarf(g, p, 1 + Math.round(hx * 0.5), -14 + bob, 7, 0, 3);
      // Fanned tail with dark band in foreground
      const tl = bez([-5, -9 + bob], [-9, -9 + bob], [-11, -6 + bob], 3);
      puffTail(g, tl, (i) => 1.9 - i * 0.2, (i) => (i === 3 ? 'dddd' : '2334'));
    },
  },

  // 4. Fluffy marshmallow shiba inu
  shiba: {
    pal: {
      1: [252, 190, 104],
      2: [232, 140, 60],
      3: [190, 96, 40],
      4: [126, 60, 32],
      a: [255, 248, 232],
      b: [244, 228, 202],
      c: [212, 190, 160],
      p: [246, 132, 142],
      q: [208, 96, 112],
    },
    blinkOffset: 0.7,
    draw(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const wag = p.moving ? SWAY[p.step & 3] : p.sway;
      stubbyLegs(g, gt, '43', 'c', '231', 'ab');
      // Chubby cozy body + cream underside & chest
      g.blob(-2.5, -8.5 + bob, 7.4, 4.9, '1234');
      g.blob(-2, -5.2 + bob, 5.6, 1.6, 'abbc', 'p');
      g.blob(2.8, -7.6 + bob, 2.6, 3.4, 'aabc', 'p');
      // Extra-fluffy curled cinnamon-roll donut tail with a cream swirl
      const tx = -8 + wag;
      const ty = -14 + bob;
      g.blob(tx, ty, 4, 3.7, '1123');
      g.disc(tx + 0.5, ty + 0.5, 2.1, 1.9, 'b', 'p');
      g.disc(tx + 0.5, ty + 0.5, 0.9, 0.9, '2', 'p');
      g.put(tx - 3, ty + 1, 'b', 'p');
      g.put(tx - 3, ty + 2, 'b', 'p');
      // Perky triangular ears
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      ear(g, 0.5, -22 + hy + tw, 5, 6, -0.4 - tw, '2', 'b');
      ear(g, 9.5, -22 + hy, 5, 6, 0.4, '2', 'b');
      mochiHead(g, 5, -18 + hy, 7.4, 6.4, '1234', 2.6);
      // Plush cream urajiro mask on the lower face & cloud cheeks
      g.blob(6, -13.8 + hy, 7, 2.8, 'aaab', 'p');
      g.blob(11.6, -14.6 + hy, 2.2, 1.8, 'aabc');
      // Maro eyebrow dots
      g.put(4, -21 + hy, 'a', 'p');
      g.put(5, -21 + hy, 'a', 'p');
      g.put(9, -21 + hy, 'a', 'p');
      g.put(10, -21 + hy, 'a', 'p');
      cuteEye(g, 4, -19 + hy, p.blink, 'kawaii23');
      cuteEye(g, 9, -19 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 1, -16 + hy, 2, 'R');
      cheekBlush(g, 11, -16 + hy, 2, 'R');
      // Button nose + happy smile + tongue peek
      g.put(7, -16 + hy, 'k', 'p');
      g.put(8, -16 + hy, 'k', 'p');
      g.put(6, -15 + hy, 'K', 'p');
      g.put(9, -15 + hy, 'K', 'p');
      g.put(7, -14 + hy, 'K', 'p');
      g.put(8, -14 + hy, p.blink ? 'K' : 'p', 'p');
      cuteScarf(g, p, 0, -12 + bob, 10, 1, 4, 1);
    },
    drawBack(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const wag = p.moving ? SWAY[p.step & 3] : p.sway;
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      backStubbyLegs(g, gt, '43', 'c', '231', 'ab');
      // Subtle cream snout edge peeking right, back of perky triangular ears, plush back of head
      g.blob(11.4, -14.8 + hy, 2.0, 1.6, 'aabc');
      ear(g, 9.5, -22 + hy, 5, 6, 0.4, '3', '2');
      ear(g, 0.5, -22 + hy + tw, 5, 6, -0.4 - tw, '2', '3');
      mochiHead(g, 5, -18 + hy, 7.4, 6.4, '1234', 2.4);
      // Chubby golden back in foreground
      g.blob(-2.5, -8.5 + bob, 7.4, 4.9, '1234');
      backScarf(g, p, 0, -12 + bob, 10, -1, 4);
      // Extra-fluffy curled cinnamon-roll donut tail right on the rump in foreground!
      const tx = -6.5 + wag;
      const ty = -12.5 + bob;
      g.blob(tx, ty, 4.1, 3.8, '1123');
      g.disc(tx + 0.4, ty + 0.4, 2.2, 1.9, 'b', 'p');
      g.disc(tx + 0.4, ty + 0.4, 0.9, 0.9, '2', 'p');
    },
  },

  // 5. Chubby trash-panda chonk
  raccoon: {
    pal: {
      1: [204, 204, 212],
      2: [162, 162, 174],
      3: [122, 122, 136],
      4: [84, 84, 100],
      a: [252, 250, 246],
      b: [224, 222, 220],
      c: [180, 178, 180],
      d: [96, 94, 110],
      e: [62, 60, 76],
      f: [40, 38, 52],
    },
    blinkOffset: 1.6,
    draw(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      // Super-bushy plush ringed tail
      const tp = bez([-8, -8 + bob], [-14, -8 + bob], [-12 + sw, -18 + bob], 6);
      for (let i = tp.length - 1; i >= 0; i--) {
        const r = [2.4, 3, 3.4, 3.6, 3.5, 3.2, 2.7][i];
        g.blob(tp[i][0], tp[i][1], r, r * 0.92, i % 2 ? 'deff' : '1234');
      }
      g.blob(tp[6][0] + 0.2, tp[6][1] - 0.6, 2.2, 2, 'deff');
      stubbyLegs(g, gt, 'ef', 'f', 'de', 'e');
      // Round chonk body + chubby pale belly
      g.blob(-2.5, -8.6 + bob, 7.6, 5.2, '1234');
      g.blob(0.5, -5.4 + bob, 5.2, 2.2, 'bbcc', 'p');
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      // Round white-rimmed ears
      roundEar(g, 0.2, -23 + hy + tw, 2.8, 2.8, 'aabb', 'e');
      roundEar(g, 9.8, -23 + hy, 2.8, 2.8, 'aabb', 'e');
      mochiHead(g, 5, -18 + hy, 7.4, 6.4, '1234', 2.6);
      // White brow fluff above the bandit mask
      g.line(2, -22 + hy, 5, -22 + hy, 'a', 'p');
      g.line(9, -22 + hy, 11, -22 + hy, 'a', 'p');
      // Bandit mask (mid-dark so the glossy black eyes still pop)
      g.blob(3.6, -18 + hy, 3.4, 2.2, 'dddd', 'p');
      g.blob(10.4, -18 + hy, 3.2, 2.2, 'dddd', 'p');
      g.rect(6, -19 + hy, 3, 1, 'd', 'p');
      g.put(-1, -17 + hy, 'd', 'p');
      g.put(0, -17 + hy, 'd', 'p');
      // White muzzle & cheek fluff
      g.blob(7.5, -14.2 + hy, 3.4, 2.2, 'aaab', 'p');
      g.blob(0.6, -14.8 + hy, 2, 1.3, 'aabb', 'p');
      g.blob(12, -14.8 + hy, 1.8, 1.4, 'aabb');
      // Oversized sparkling eyes, with a pale under-rim glint inside the mask
      cuteEye(g, 3, -19 + hy, p.blink, 'kawaii23');
      cuteEye(g, 10, -19 + hy, p.blink, 'kawaii23');
      if (!p.blink) {
        g.put(4, -17 + hy, 'c', 'p');
        g.put(11, -17 + hy, 'c', 'p');
      }
      cheekBlush(g, 1, -15 + hy, 2, 'R');
      cheekBlush(g, 12, -15 + hy, 2, 'R');
      // Tiny shiny button nose + smile
      g.put(7, -16 + hy, 'f', 'p');
      g.put(8, -16 + hy, 'f', 'p');
      g.put(7, -17 + hy, 'c', 'p');
      g.put(6, -15 + hy, 'K', 'p');
      g.put(9, -15 + hy, 'K', 'p');
      g.put(7, -14 + hy, 'K', 'p');
      g.put(8, -14 + hy, 'K', 'p');
      cuteScarf(g, p, 0, -12 + bob, 10, 1, 4, 1);
    },
    drawBack(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      backStubbyLegs(g, gt, 'ef', 'f', 'de', 'e');
      // Subtle cheek fluff peeking right, back of white-rimmed ears, plush grey head back
      g.blob(11.8, -14.8 + hy, 1.6, 1.3, 'aabb');
      g.blob(9.8, -23 + hy, 2.8, 2.8, 'aabb');
      g.blob(0.2, -23 + hy + tw, 2.8, 2.8, 'aabb');
      mochiHead(g, 5, -18 + hy, 7.4, 6.4, '1234', 2.4);
      // Round chonk grey back with subtle dark spine shading
      g.blob(-2.5, -8.6 + bob, 7.6, 5.2, '1234');
      g.line(-5, -11 + bob, 1, -11 + bob, 'd', 'p');
      backScarf(g, p, 0, -12 + bob, 10, -1, 4);
      // Super-bushy plush ringed tail waving prominently in foreground!
      const tp = bez([-6, -8 + bob], [-13, -8 + bob], [-11 + sw, -18 + bob], 6);
      for (let i = tp.length - 1; i >= 0; i--) {
        const r = [2.4, 3, 3.4, 3.6, 3.5, 3.2, 2.7][i];
        g.blob(tp[i][0], tp[i][1], r, r * 0.92, i % 2 ? 'deff' : '1234');
      }
      g.blob(tp[6][0] + 0.2, tp[6][1] - 0.6, 2.2, 2, 'deff');
    },
  },

  // 6. Cozy storybook winter fox
  fox: {
    pal: {
      1: [255, 166, 92],
      2: [236, 116, 50],
      3: [188, 78, 34],
      4: [126, 48, 26],
      a: [255, 250, 240],
      b: [244, 230, 210],
      c: [210, 192, 170],
      d: [86, 66, 64],
      e: [58, 44, 46],
      f: [36, 28, 34],
    },
    blinkOffset: 2.9,
    draw(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      // HUGE cloud-like bushy tail with a snowy tip
      const tp = bez([-7, -8 + bob], [-14, -7 + bob], [-11 + sw, -18 + bob], 6);
      const rad = [2.4, 3.2, 3.9, 4.2, 4, 3.6, 3.1];
      for (let i = 0; i < tp.length - 1; i++) g.blob(tp[i][0], tp[i][1], rad[i], rad[i] * 0.94, '1234');
      const end = tp[tp.length - 1];
      g.blob(end[0], end[1] - 0.4, 3.2, 3, 'aabc');
      stubbyLegs(g, gt, 'ef', 'f', '23', 'de', [-9, -6, 0, 3], 2);
      // Plump body + cream chest
      g.blob(-2.5, -8.5 + bob, 7.2, 4.8, '1234');
      g.blob(2.8, -7.8 + bob, 2.6, 3.6, 'aabc', 'p');
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      // Big expressive ears: dark tips + fluffy cream inner tufts
      ear(g, 0.5, -22 + hy + tw, 6, 7, -0.6 - tw, '2', 'b', 'f', 2);
      ear(g, 9.5, -22 + hy, 6, 7, 0.6, '2', 'b', 'f', 2);
      mochiHead(g, 5, -18 + hy, 7.2, 6.3, '1234', 2.6);
      // Fluffy cream cheek ruff following the round jaw, then a sweet little snout
      g.blob(5.6, -12.8 + hy, 7.4, 2.6, 'aaab', 'p');
      g.blob(-1.4, -14 + hy, 2, 1.6, 'aabb');
      g.put(-4, -13 + hy, 'a');
      g.blob(11.6, -15.2 + hy, 2.6, 1.8, '1123');
      g.blob(12.2, -13.9 + hy, 2, 0.8, 'aaaa', 'p');
      cuteEye(g, 4, -19 + hy, p.blink, 'kawaii23');
      cuteEye(g, 9, -19 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 1, -16 + hy, 2, 'R');
      cheekBlush(g, 11, -16 + hy, 1, 'R');
      // Tiny dark button nose + gentle smile
      g.put(14, -16 + hy, 'f', 'p');
      g.put(14, -15 + hy, 'e', 'p');
      g.put(12, -14 + hy, 'K', 'p');
      g.put(13, -14 + hy, 'K', 'p');
      cuteScarf(g, p, 0, -12 + bob, 10, 1, 4, 1);
    },
    drawBack(g, p) {
      const gt = gait(p, 2);
      const bob = gt.bob;
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      const hy = bob;
      const tw = p.ear ? 1 : 0;
      backStubbyLegs(g, gt, 'ef', 'f', '23', 'de', [-9, -6, 0, 3], 2);
      // Cute fox snout peeking right + back of big dark-tipped ears + round back of head
      g.blob(11.6, -15.2 + hy, 2.4, 1.6, '1123');
      g.put(14, -15 + hy, 'f');
      ear(g, 9.5, -22 + hy, 6, 7, 0.6, '3', '2', 'f', 2);
      ear(g, 0.5, -22 + hy + tw, 6, 7, -0.6 - tw, '2', '3', 'f', 2);
      mochiHead(g, 5, -18 + hy, 7.2, 6.3, '1234', 2.4);
      // Plump winter fox back in foreground
      g.blob(-2.5, -8.5 + bob, 7.2, 4.8, '1234');
      backScarf(g, p, 0, -12 + bob, 10, -1, 4);
      // HUGE cloud-like bushy tail with snowy tip in foreground!
      const tp = bez([-6, -8 + bob], [-13, -7 + bob], [-10 + sw, -18 + bob], 6);
      const rad = [2.4, 3.2, 3.9, 4.2, 4, 3.6, 3.1];
      for (let i = 0; i < tp.length - 1; i++) g.blob(tp[i][0], tp[i][1], rad[i], rad[i] * 0.94, '1234');
      const end = tp[tp.length - 1];
      g.blob(end[0], end[1] - 0.4, 3.2, 3, 'aabc');
    },
  },

  // 7. Ultra roly-poly mochi dumpling panda
  panda: {
    pal: {
      1: [255, 254, 248],
      2: [242, 238, 228],
      3: [212, 206, 198],
      4: [168, 160, 160],
      d: [78, 78, 92],
      e: [48, 48, 62],
      f: [28, 28, 40],
      a: [255, 255, 252],
      g: [66, 60, 78],
    },
    lighten: 0.5,
    keep: 0,
    blinkOffset: 0.4,
    draw(g, p) {
      const s = p.step & 3;
      const gt = gait(p, 1);
      const bob = gt.bob;
      const roll = p.moving ? SWAY[s] : 0;
      // Chubby waddling stubby black paws
      leg(g, -6 + roll, 4, -7, gt.b, gt.dxB, 'ef', 'f', 2);
      leg(g, 2 + roll, 4, -7, gt.a, gt.dxA, 'ef', 'f', 2);
      leg(g, -10 + roll, 4, -7, gt.a, gt.dxA, 'de', 'e', 2);
      leg(g, -1 + roll, 4, -7, gt.b, gt.dxB, 'de', 'e', 2);
      // Squishy dumpling body + cozy black shoulder wrap curving down to the paws
      g.blob(-2.5 + roll, -9 + bob, 8, 5.8, '1234');
      for (let y = -16; y <= -3; y++) {
        const x0 = -4 + Math.round((y + 16) * 0.3);
        g.recolor(x0 + roll, y + bob, 6, 1, '1234', 'deef');
      }
      g.put(-11 + roll, -11 + bob, '2');
      const hy = bob;
      const hx = roll;
      // Plush round black ears
      g.blob(-0.4 + hx, -23.4 + hy, 2.8, 2.8, 'deff');
      g.blob(10.4 + hx, -23.4 + hy - (p.ear ? 1 : 0), 2.8, 2.8, 'deff');
      // Big round snow-white head
      mochiHead(g, 5 + hx, -18.4 + hy, 7.6, 6.6, '1234', 2.4);
      // Slightly angled oval eye patches shifted cleanly 3/4 right
      g.blob(3.8 + hx, -18 + hy, 2, 2.5, 'gggg', 'p');
      g.blob(3.2 + hx, -16.6 + hy, 1.3, 1.2, 'gggg', 'p');
      g.blob(9.8 + hx, -18 + hy, 1.9, 2.5, 'gggg', 'p');
      g.blob(10.3 + hx, -16.6 + hy, 1.2, 1.2, 'gggg', 'p');
      // Clean snow-white muzzle & chin shifted 3/4 right
      g.blob(7.4 + hx, -13.8 + hy, 3.2, 1.9, 'aaaa', 'p');
      cuteEye(g, 3 + hx, -19 + hy, p.blink, 'kawaii23', 'k', 'W');
      cuteEye(g, 9 + hx, -19 + hy, p.blink, 'kawaii23', 'k', 'W');
      cheekBlush(g, 1 + hx, -14 + hy, 2, 'R');
      cheekBlush(g, 11 + hx, -14 + hy, 2, 'R');
      // Sweet little nose + gentle smile
      g.put(7 + hx, -15 + hy, 'f', 'p');
      g.put(8 + hx, -15 + hy, 'f', 'p');
      g.put(6 + hx, -14 + hy, 'g', 'p');
      g.put(7 + hx, -13 + hy, 'g', 'p');
      g.put(8 + hx, -13 + hy, 'g', 'p');
      g.put(9 + hx, -14 + hy, 'g', 'p');
      cuteScarf(g, p, -1 + hx, -12 + bob, 11, -1 + hx, 4, 1);
    },
    drawBack(g, p) {
      const s = p.step & 3;
      const gt = gait(p, 1);
      const bob = gt.bob;
      const roll = p.moving ? SWAY[s] : 0;
      const hy = bob;
      const hx = roll;
      leg(g, 2 + roll, 4, -7, gt.a + 1, gt.dxA, 'ef', 'f', 2);
      leg(g, -1 + roll, 4, -7, gt.b + 1, gt.dxB, 'ef', 'f', 2);
      leg(g, -6 + roll, 4, -7, gt.b, gt.dxB, 'ef', 'f', 2);
      leg(g, -10 + roll, 4, -7, gt.a, gt.dxA, 'de', 'e', 2);
      // Plush round black ears + snow-white back of head
      g.blob(10.4 + hx, -23.4 + hy - (p.ear ? 1 : 0), 2.8, 2.8, 'deff');
      g.blob(-0.4 + hx, -23.4 + hy, 2.8, 2.8, 'deff');
      mochiHead(g, 5 + hx, -18.4 + hy, 7.6, 6.6, '1234', 2.4);
      // Plump snow-white rump + iconic black shoulder saddle across the back
      g.blob(-2.5 + roll, -9 + bob, 8, 5.8, '1234');
      for (let y = -15; y <= -6; y++) {
        const x0 = -3 + Math.round((y + 15) * 0.25);
        g.recolor(x0 + roll, y + bob, 7, 1, '1234', 'deef');
      }
      backScarf(g, p, -1 + hx, -12 + bob, 11, -1 + hx, 4);
      // Cute round white pom-pom tail right on the rump in foreground!
      g.blob(-8.2 + roll, -9.8 + bob, 2.1, 2.0, '1234');
    },
  },
};
