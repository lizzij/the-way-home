/**
 * Set B of The Way Home's ultra-cute animal companions: red panda, bunny,
 * teddy bear, owlet, duckling-mallard, mochi frog and zen capybara.
 *
 * Every species is drawn in right-facing local space with the feet centred on
 * (0, 0) (bottom fill row y = -2), using chibi/mochi proportions: big round
 * plush heads, squishy compact bodies, stubby paws, glossy sparkling eyes,
 * rosy cheeks and a cozy curved scarf tucked into the neck crease.
 */
import type { AnimalRig, Grid, SpeciesDef } from './animalGrid';
import { SWAY, bez, cheekBlush, cuteEye, cuteScarf, ear, gait, leg, roundEar } from './animalGrid';

export type SetBSpecies = 'redpanda' | 'bunny' | 'bear' | 'owl' | 'duck' | 'frog' | 'capybara';

export const RIGS_SET_B: Record<SetBSpecies, AnimalRig> = {
  redpanda: { headX: 5, headY: -22, eyeX: 7, eyeY: -17, neckX: 4, neckY: -11, backX: -8, backY: -14, handX: 13, handY: -11, topY: -25, shadowRx: 11, mini: true },
  bunny: { headX: 4, headY: -21, eyeX: 6, eyeY: -16, neckX: 3, neckY: -10, backX: -8, backY: -13, handX: 11, handY: -10, topY: -29, shadowRx: 10, mini: true },
  bear: { headX: 5, headY: -24, eyeX: 7, eyeY: -18, neckX: 4, neckY: -12, backX: -9, backY: -16, handX: 14, handY: -11, topY: -27, shadowRx: 12, mini: true },
  owl: { headX: 1, headY: -21, eyeX: 1, eyeY: -16, neckX: 1, neckY: -10, backX: -9, backY: -15, handX: 9, handY: -9, topY: -22, shadowRx: 9, mini: true },
  duck: { headX: 5, headY: -20, eyeX: 6, eyeY: -17, neckX: 4, neckY: -11, backX: -6, backY: -13, handX: 13, handY: -13, topY: -21, shadowRx: 10, mini: true },
  frog: { headX: 2, headY: -14, eyeX: 2, eyeY: -12, neckX: 4, neckY: -6, backX: -9, backY: -11, handX: 10, handY: -6, topY: -16, shadowRx: 9, mini: true },
  capybara: { headX: 9, headY: -18, eyeX: 8, eyeY: -15, neckX: 5, neckY: -11, backX: -8, backY: -15, handX: 16, handY: -11, topY: -21, shadowRx: 12, mini: true },
};

/** Glossy 5x5 owlet eye: golden rim, 3x3 pupil, starlight + soft lower glint. */
function owlEye(g: Grid, x: number, y: number, blink: boolean): void {
  if (blink) {
    g.rect(x, y, 5, 5, 'b', 'p');
    g.put(x, y + 3, 'k', 'p');
    g.put(x + 1, y + 2, 'k', 'p');
    g.put(x + 2, y + 2, 'k', 'p');
    g.put(x + 3, y + 2, 'k', 'p');
    g.put(x + 4, y + 3, 'k', 'p');
    return;
  }
  g.grid(['.yyy.', 'yWkky', 'ykkky', 'ykkwy', '.yYy.'], x, y, 'p');
}

export const ANIMALS_SET_B: Record<SetBSpecies, SpeciesDef> = {
  // 8. Fluffy Cinnamon Red Panda
  redpanda: {
    pal: {
      1: [240, 140, 72],
      2: [208, 96, 42],
      3: [160, 62, 30],
      4: [106, 40, 24],
      a: [255, 248, 234],
      b: [244, 226, 200],
      c: [212, 188, 160],
      d: [96, 56, 46],
      e: [64, 40, 34],
      f: [40, 26, 26],
      m: [250, 200, 132],
      n: [218, 152, 92],
    },
    tint: '1234n',
    blinkOffset: 3.3,
    draw(g, p) {
      const { a, b, dxA, dxB, bob } = gait(p, 2);
      const sw = p.moving ? SWAY[p.step & 3] : p.sway;
      // Sumptuous huge ringed tail curling up behind
      const tp = bez([-6, -8 + bob], [-14, -8 + bob], [-12 + sw, -18 + bob], 7);
      for (let i = tp.length - 1; i >= 0; i--) {
        const [x, y] = tp[i];
        const r = 2.9 + Math.sin((i / 7) * Math.PI) * 0.8;
        g.blob(x, y, r, r, i % 2 ? 'mmnn' : '1234');
      }
      g.blob(tp[7][0] + 0.2, tp[7][1] - 1, 1.9, 1.6, '3444');
      // Stubby dark-chocolate paws
      leg(g, -4, 3, -7, b, dxB, 'ef', 'f');
      leg(g, 3, 3, -7, a, dxA, 'ef', 'f');
      leg(g, -8, 3, -7, a, dxA, 'de', 'e');
      leg(g, 0, 3, -7, b, dxB, 'de', 'e');
      // Plump body + cozy chocolate tummy
      g.blob(-1.6, -8.6 + bob, 7.2, 4.6, '1234');
      g.blob(0.4, -5.2 + bob, 5.2, 1.6, 'deef', 'p');
      const hy = bob;
      // White-rimmed round ears
      roundEar(g, 0.4 - p.ear * 0.6, -21.2 + hy, 2.7, 2.7, 'abbc', 'e');
      roundEar(g, 10.2, -21.6 + hy, 2.7, 2.7, 'aabc', 'e');
      // Big plush round head
      g.blob(5.2, -16.2 + hy, 7.2, 6, '1234');
      // Fluffy cream cheek puffs + muzzle
      g.blob(-1.2, -13.4 + hy, 2.3, 2, 'aabc');
      g.blob(9.2, -13.2 + hy, 3.6, 2.3, 'aaab', 'p');
      g.blob(12, -13.4 + hy, 2.4, 2, 'aabc');
      // Cream eyebrow dots
      g.rect(4, -20 + hy, 2, 1, 'a', 'p');
      g.rect(9, -20 + hy, 2, 1, 'a', 'p');
      cuteEye(g, 4, -18 + hy, p.blink, 'kawaii23');
      cuteEye(g, 9, -18 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 2, -14 + hy, 2, 'R');
      cheekBlush(g, 9, -14 + hy, 2, 'R');
      // Tiny nose + smile
      g.rect(12, -15 + hy, 2, 1, 'k');
      g.put(12, -14 + hy, 'K', 'p');
      g.put(11, -13 + hy, 'K', 'p');
      cuteScarf(g, p, 0, -11 + bob, 9, 2, 4, 1);
    },
  },

  // 9. Marshmallow Puff Bunny
  bunny: {
    pal: {
      1: [255, 248, 234],
      2: [240, 222, 196],
      3: [208, 184, 156],
      4: [160, 134, 112],
      a: [255, 253, 248],
      b: [246, 238, 228],
      c: [220, 208, 194],
      p: [248, 166, 180],
      q: [214, 118, 138],
    },
    lighten: 0.18,
    blinkOffset: 1.9,
    draw(g, p) {
      const s = p.step & 3;
      const dy = p.moving ? [0, -2, -3, -1][s] : 0;
      const air = p.moving && (s === 1 || s === 2);
      const squish = p.moving && s === 0 ? 0.6 : 0;
      // Hind foot (kicks back mid-hop)
      if (air) {
        g.rect(-10, -5 + dy, 5, 2, 'b');
        g.rect(-10, -4 + dy, 5, 1, 'c');
      } else {
        g.rect(-6, -3, 5, 2, 'b');
        g.rect(-6, -2, 5, 1, 'c');
      }
      // Big fluffy cotton puff tail + cotton-ball body
      g.blob(-7.8, -8.4 + dy, 2.9, 2.7, 'aabc');
      g.blob(-1.4, -7.2 + dy, 6.2 + squish, 5 - squish, '1234');
      g.blob(1.4, -5.2 + dy, 3.4, 2.3, 'abbc', 'p');
      // Front paws
      if (air) {
        g.rect(3, -5 + dy, 2, 2, 'b');
        g.put(4, -4 + dy, 'c');
      } else {
        g.rect(2, -3, 2, 2, 'b');
        g.rect(4, -3, 2, 2, 'a');
        g.put(5, -2, 'c');
      }
      // Tall expressive ears: far one upright, near one tilts & flops on every hop
      const bounce = p.moving ? [0, 1, 2, 1][s] : p.ear;
      const tallEar = (bx: number, near: boolean): void => {
        const base = -18 + dy;
        const len = 10;
        const tip: [number, number] = near ? [bx + 2 + bounce, base - len + 1 + bounce] : [bx - 1 - bounce * 0.5, base - len];
        const ctrl: [number, number] = near ? [bx - 0.4, base - len - 0.5] : [bx - 0.2, base - len * 0.6];
        const n = len * 2;
        const pts = bez([bx, base], ctrl, tip, n);
        pts.forEach(([x, y], r) => {
          const w = r >= n - 2 ? 2 : 3;
          for (let i = 0; i < w; i++) {
            let k = near ? (i === 0 ? '1' : i === w - 1 ? '3' : '2') : i === w - 1 ? '4' : '3';
            if (w === 3 && i === 1 && r >= 2 && r < n - 4) k = near ? 'H' : 'p';
            g.put(Math.round(x) - 1 + i, Math.round(y), k);
          }
        });
      };
      tallEar(2.5, false);
      // Big squishy head with round cheeks
      g.blob(4.4, -14.6 + dy, 6.8, 6, '1234');
      tallEar(6.5, true);
      g.blob(8.8, -12.6 + dy, 2.7, 1.8, 'aaab', 'p');
      cuteEye(g, 3, -17 + dy, p.blink, 'kawaii23');
      cuteEye(g, 8, -17 + dy, p.blink, 'kawaii23');
      cheekBlush(g, 1, -13 + dy, 2, 'R');
      cheekBlush(g, 7, -13 + dy, 2, 'R');
      // Tiny pink Y-nose
      g.rect(10, -14 + dy, 1, 1, 'p');
      g.put(11, -14 + dy, 'p');
      g.put(10, -13 + dy, 'q', 'p');
      cuteScarf(g, p, -1, -10 + dy, 9, 0, 3, 1);
      g.line(11, -13 + dy, 13, -14 + dy, 'x', 'o');
      g.line(11, -12 + dy, 13, -11 + dy, 'x', 'o');
    },
  },

  // 10. Huggable Plush Teddy Bear (a baby polar bear in snow!)
  bear: {
    pal: {
      1: [184, 126, 82],
      2: [146, 94, 56],
      3: [106, 64, 40],
      4: [70, 42, 30],
      a: [248, 226, 188],
      b: [226, 192, 148],
      c: [184, 146, 108],
    },
    blinkOffset: 2.6,
    draw(g, p) {
      const { a, b, dxA, dxB, bob } = gait(p, 2);
      const hb = p.moving && (p.step & 3) === 2 ? 1 : 0; // gentle plush head nod
      // Tiny pom-pom tail
      g.blob(-9.8, -10 + bob, 2, 1.9, '1234');
      leg(g, -5, 4, -8, b, dxB, '43', '4', 2);
      leg(g, 3, 4, -8, a, dxA, '43', '4', 2);
      leg(g, -9, 4, -8, a, dxA, '231', 'bc', 2);
      leg(g, -1, 4, -8, b, dxB, '231', 'bc', 2);
      // Chubby round body + belly patch
      g.blob(-2, -9 + bob, 8.2, 5.6, '1234');
      g.blob(1.2, -6.6 + bob, 4, 3, 'abbc', 'p');
      const hy = bob + hb;
      roundEar(g, 0, -22.4 + hy, 2.8, 2.8, '2334', 'b');
      roundEar(g, 10, -22.8 + hy, 2.8, 2.8, '1234', 'H');
      g.blob(5, -17.4 + hy, 7.6, 6.4, '1234');
      // Big pale cream snout, shiny button nose & gentle smile
      g.blob(10, -14 + hy, 3.8, 2.7, 'aabc');
      g.grid(['wkk', '.k.'], 11, -16 + hy);
      g.put(12, -14 + hy, 'K', 'p');
      g.put(11, -13 + hy, 'K', 'p');
      g.put(13, -13 + hy, 'K', 'p');
      cuteEye(g, 4, -19 + hy, p.blink, 'kawaii23');
      cuteEye(g, 9, -19 + hy, p.blink, 'kawaii23');
      cheekBlush(g, 2, -15 + hy, 2, 'R');
      cheekBlush(g, 8, -15 + hy, 1, 'R');
      cuteScarf(g, p, -1, -12 + bob, 10, 1, 4, 1);
    },
  },

  // 11. Plump Fluffy Owlet Borb
  owl: {
    pal: {
      1: [224, 192, 146],
      2: [186, 146, 102],
      3: [144, 106, 72],
      4: [100, 72, 52],
      a: [255, 249, 236],
      b: [242, 228, 206],
      c: [208, 188, 160],
      y: [255, 210, 80],
      Y: [224, 150, 44],
      j: [246, 168, 64],
      i: [238, 184, 82],
    },
    blinkOffset: 0.9,
    draw(g, p) {
      const s = p.step & 3;
      const bob = p.moving && s & 1 ? -1 : 0;
      const roll = p.moving ? SWAY[s] : 0;
      const flap = p.moving ? [0, 2, 0, 1][s] : p.ph === 1 ? 1 : 0;
      const la = p.moving && s === 3 ? 1 : 0;
      const lb = p.moving && s === 1 ? 1 : 0;
      // Tiny golden talons
      g.grid(['i.i', 'iii'], -3 + roll, -3 - lb);
      g.grid(['i.i', 'iii'], 2 + roll, -3 - la);
      // Fluffy ear tufts
      ear(g, -4 + roll, -18 + bob, 3, 4, -1, '3', '2');
      ear(g, 6 + roll, -18 + bob, 3, 4, 1, '2', '1');
      // Round squishy borb body
      g.blob(1 + roll, -11.4 + bob, 8, 9.2, '1234');
      // Cozy scalloped cream belly
      g.blob(1.4 + roll, -6.2 + bob, 4.8, 3.8, 'abbc', 'p');
      for (const [sx, sy] of [[-2, -8], [1, -8], [4, -8], [-1, -6], [2, -6], [5, -6], [0, -4], [3, -4]] as const) {
        g.put(sx + roll, sy + bob, 'c', 'p');
        g.put(sx + 1 + roll, sy + 1 + bob, 'c', 'p');
      }
      // Joyful fluttering little wings
      const wy = -10.4 + bob - flap * 0.6;
      g.blob(-6.6 + roll, wy, 2.4, 4.8, '2344');
      g.blob(8.6 + roll, wy, 2.4, 4.8, '2234');
      if (flap) {
        g.put(-9 + roll, wy - 2 - flap, '3');
        g.put(11 + roll, wy - 2 - flap, '3');
      }
      // Heart-shaped soft facial disc
      g.blob(-1.6 + roll, -15.2 + bob, 3.9, 3.9, 'aabb', 'p');
      g.blob(4 + roll, -15.2 + bob, 3.9, 3.9, 'aabb', 'p');
      g.blob(1.2 + roll, -12.2 + bob, 3.4, 2.6, 'abbb', 'p');
      // Huge luminous golden-rimmed eyes
      owlEye(g, -4 + roll, -18 + bob, p.blink);
      owlEye(g, 2 + roll, -18 + bob, p.blink);
      cheekBlush(g, -4 + roll, -13 + bob, 2, 'R');
      cheekBlush(g, 5 + roll, -13 + bob, 2, 'R');
      // Tiny amber-gold diamond beak
      g.grid(['.j.', 'jjY', '.Y.'], 0 + roll, -15 + bob, 'p');
      cuteScarf(g, p, -3 + roll, -10 + bob, 9, -2 + roll, 4, 1);
    },
  },

  // 12. Chubby Cozy Duckling-Mallard
  duck: {
    pal: {
      1: [228, 228, 226],
      2: [192, 192, 194],
      3: [148, 148, 156],
      4: [106, 106, 118],
      a: [252, 252, 248],
      d: [200, 120, 78],
      e: [162, 86, 58],
      f: [120, 60, 44],
      g: [100, 210, 140],
      G: [50, 164, 104],
      h: [30, 118, 82],
      q: [18, 76, 60],
      i: [255, 182, 66],
      j: [228, 128, 46],
      v: [92, 106, 216],
    },
    blinkOffset: 3.6,
    draw(g, p) {
      const s = p.step & 3;
      const bob = p.moving && s & 1 ? -1 : 0;
      const roll = p.moving ? SWAY[s] : 0;
      const la = p.moving && s === 3 ? 1 : 0;
      const lb = p.moving && s === 1 ? 1 : 0;
      // Cheerful waddling webbed feet
      g.put(-3, -3 - lb, 'j');
      g.grid(['i.i.', 'iiii'], -5, -3 - lb);
      g.put(2, -3 - la, 'j');
      g.grid(['.i.i', 'iiii'], 1, -3 - la);
      // Bouncy upturned tail feathers
      g.blob(-8.4 + roll, -9.4 + bob, 2.4, 2, '1234');
      g.grid(['.k', 'k2', '22'], -11 + roll, -13 + bob);
      // Round plush body
      g.blob(-1 + roll, -7.4 + bob, 7.2, 5.2, '1234');
      g.blob(4.2 + roll, -7 + bob, 3.2, 3.6, 'deff', 'p');
      g.blob(-2.6 + roll, -7.8 + bob, 4.6, 2.6, '2334', 'p');
      g.rect(-5 + roll, -6 + bob, 3, 1, 'v', 'p');
      g.put(-6 + roll, -6 + bob, 'a', 'p');
      g.put(-2 + roll, -6 + bob, 'a', 'p');
      // Big round glossy emerald head on a white collar ring
      g.blob(4.2 + roll, -11 + bob, 2.6, 2.2, 'gGhq');
      g.blob(5 + roll, -15 + bob, 5.4, 5, 'gGhq');
      g.line(2 + roll, -10 + bob, 6 + roll, -10 + bob, 'a', 'p');
      // Rounded bright orange bill with a gentle smile
      g.grid(['.iii.', 'iiiii', '.jjj.'], 9 + roll, -15 + bob);
      g.put(10 + roll, -14 + bob, 'j');
      cuteEye(g, 3 + roll, -18 + bob, p.blink, 'kawaii23');
      cuteEye(g, 7 + roll, -18 + bob, p.blink, 'kawaii23');
      cheekBlush(g, 1 + roll, -14 + bob, 2, 'R');
      cheekBlush(g, 7 + roll, -14 + bob, 1, 'R');
      cuteScarf(g, p, 1 + roll, -11 + bob, 7, 2 + roll, 3, 1);
    },
  },

  // 13. Squishy Mochi Rain Frog
  frog: {
    pal: {
      1: [186, 224, 142],
      2: [140, 192, 106],
      3: [100, 152, 86],
      4: [66, 108, 68],
      a: [252, 248, 218],
      b: [234, 230, 190],
      c: [198, 198, 156],
    },
    blinkOffset: 2.1,
    draw(g, p) {
      const s = p.step & 3;
      const dy = p.moving ? [0, -3, -4, -1][s] : 0;
      const air = p.moving && (s === 1 || s === 2);
      const squish = p.moving && s === 0 ? 0.6 : 0;
      // Back legs: folded haunch, or springing out mid-hop
      if (air) {
        g.blob(-5.6, -5 + dy, 2.8, 2.2, '1234');
        g.line(-7, -4 + dy, -11, -2 + dy, '3');
        g.line(-7, -5 + dy, -11, -3 + dy, '2');
        g.grid(['bb.', 'bbb'], -13, -3 + dy);
      } else {
        g.blob(-5.4, -4.4, 3.4, 2.6, '1234');
        g.rect(-10, -2, 5, 1, 'b');
        g.put(-10, -3, 'b');
      }
      // Plump dumpling body + creamy butter belly
      g.blob(0.6, -6.6 + dy, 8.4 + squish, 5.2 - squish, '1234');
      g.blob(2.6, -3.8 + dy, 5.4, 2.6, 'aabc', 'p');
      // Stubby webbed front toes
      const fy = -2 + (air ? dy - 1 : 0);
      g.grid(['.2.', 'bbb'], 3, fy - 1);
      g.grid(['.2.', 'bbb'], 7, fy - 1);
      // Oversized glossy dome eyes on top of the head
      const dome = (cx: number): void => {
        g.blob(cx, -11.4 + dy, 3.2, 3.2, '1234');
        const x = Math.round(cx - 0.5);
        if (!p.blink) g.disc(cx, -11.4 + dy, 2.3, 2.3, 'a', 'p');
        cuteEye(g, x, -13 + dy, p.blink, 'kawaii23');
      };
      dome(-1.4);
      dome(5);
      // Wide happy curved smile + big rosy cheek puffs
      g.put(0, -9 + dy, 'K', 'p');
      g.put(1, -8 + dy, 'K', 'p');
      g.rect(2, -7 + dy, 3, 1, 'K', 'p');
      g.put(5, -8 + dy, 'K', 'p');
      g.put(6, -9 + dy, 'K', 'p');
      cheekBlush(g, -3, -8 + dy, 2, 'R');
      cheekBlush(g, 7, -8 + dy, 2, 'R');
      cuteScarf(g, p, 0, -6 + dy, 8, 1, 2, 1);
    },
  },

  // 14. Plush Zen Potato-Loaf Capybara
  capybara: {
    pal: {
      1: [208, 160, 112],
      2: [174, 126, 84],
      3: [136, 94, 62],
      4: [94, 64, 44],
      a: [226, 186, 142],
      f: [62, 42, 34],
    },
    tint: '1234a',
    blinkOffset: 1.3,
    draw(g, p) {
      const { a, b, dxA, dxB, bob } = gait(p, 1);
      leg(g, -6, 3, -6, b, dxB, '43', 'f');
      leg(g, 4, 3, -6, a, dxA, '43', 'f');
      leg(g, -9, 3, -6, a, dxA, '23', '4');
      leg(g, 1, 3, -6, b, dxB, '23', '4');
      // Plump rounded potato-loaf body
      g.blob(-2, -8.4 + bob, 8.6, 5.2, '1234');
      for (const [fx, fy] of [[-8, -10], [-5, -11], [-6, -8], [-2, -10]] as const) g.put(fx, fy + bob, '3', 'p');
      const hy = bob;
      // Tiny round ears
      g.blob(2.8, -18.6 + hy, 1.4, 1.3, '2344');
      g.blob(5.8, -18.8 + hy, 1.4, 1.3, '1234');
      // Soft-cornered flat-crowned head
      g.grid(
        [
          '..1111111111..',
          '.112222222222.',
          '11222222222222',
          '12222222222222',
          '12222222222222',
          '22222222222223',
          '32222222222223',
          '.322222222223.',
          '..3333333333..',
        ],
        2,
        -18 + hy,
      );
      // Sweet gentle snoot
      g.grid(['.aaa', 'aaaa', 'aaa.'], 12, -15 + hy, 'p');
      g.put(15, -15 + hy, 'f', 'p');
      g.put(13, -12 + hy, 'K', 'p');
      g.put(14, -12 + hy, 'K', 'p');
      cuteEye(g, 4, -16 + hy, p.blink, 'serene');
      cuteEye(g, 9, -16 + hy, p.blink, 'serene');
      cheekBlush(g, 4, -13 + hy, 2, 'R');
      cheekBlush(g, 9, -13 + hy, 2, 'R');
      cuteScarf(g, p, 1, -11 + bob, 9, 2, 4, 1);
    },
  },
};
