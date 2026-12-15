/**
 * Quiet tribute details for Jie Cai "Jacky" Liang (梁傑財): ordinary warmth, generosity and the
 * small things of a working life. Pure Canvas 2D pixel art in the 640x360 world, matching the
 * crisp 1px-outlined Brooklyn night palette.
 *
 * - drawChangfenCart: a steamed rice-roll (肠粉) street cart that wakes up warmly as he passes.
 * - drawNightWorkerAndZongzi: a tired night-shift neighbor who receives a warm zongzi.
 * - drawApartmentTributes: chopsticks in a cup on the counter, a ticket stub and a child's
 *   drawing on the fridge (in this imagined homecoming, the family reunion already happened).
 * - drawNeighborWindows: dark outer windows that softly light up, one by one, at dinner.
 *
 * Every motion is slow and calm; under reducedMotion everything holds still (only the
 * progress-driven light changes remain).
 */
import { drawIsoLightPool, drawQuadWindowGlow } from './fx/light';
import { drawPixelShadow, drawWarmPixelGlow } from './pixelHelpers';

const OUTLINE = '#161a24';
const STEAM = (a: number): string => `rgba(255, 244, 220, ${a.toFixed(3)})`;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(e0: number, e1: number, v: number): number {
  const t = clamp01((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const A = hexRgb(a);
  const B = hexRgb(b);
  const k = clamp01(t);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * k)},${Math.round(A[1] + (B[1] - A[1]) * k)},${Math.round(A[2] + (B[2] - A[2]) * k)})`;
}

type Pal = Record<string, string>;

function blit(ctx: CanvasRenderingContext2D, rows: readonly string[], pal: Pal, ox: number, oy: number): void {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = pal[row[c]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(ox + c, oy + r, 1, 1);
    }
  }
}

/**
 * A slow single-pixel steam wisp rising from (x, y). Animated: 3 puffs drift up and curl,
 * fading as they rise. Reduced motion: one still, faint curl.
 */
function steamWisp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  alpha: number,
  phase: number,
  time: number,
  reducedMotion: boolean,
): void {
  if (alpha <= 0.01) return;
  if (reducedMotion) {
    const curl = [0, 0, 1, 1, 0, -1];
    for (let i = 0; i < Math.min(height, curl.length); i += 2) {
      ctx.fillStyle = STEAM(alpha * (1 - i / height) * 0.8);
      ctx.fillRect(x + curl[i], y - i, 1, 1);
    }
    return;
  }
  for (let k = 0; k < 3; k++) {
    const rise = (time * 4.2 + phase * 3.1 + (k * height) / 3) % height;
    const dx = Math.round(Math.sin(rise * 0.42 + phase) * 1.2);
    const a = alpha * (1 - rise / height) * 0.9;
    ctx.fillStyle = STEAM(a);
    ctx.fillRect(x + dx, Math.round(y - rise), 1, rise < 2 ? 2 : 1);
  }
}

// ---------------------------------------------------------------------------
// Warm bamboo-leaf zongzi (shared by the night worker; the held prop lives in avatarRenderer)
// ---------------------------------------------------------------------------

// o outline, L light leaf, l leaf, d deep leaf, t cream twine.
const ZONGZI_SMALL = ['...o...', '..oLo..', '.oLldo.', '.ottto.', 'oLltddo', 'ooooooo'];
const ZONGZI_PAL: Pal = { o: OUTLINE, L: '#6fa069', l: '#4b7a4f', d: '#355939', t: '#eadcb8' };

function drawZongziSmall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  reducedMotion: boolean,
  steamAlpha = 0.7,
): void {
  // (x, y) = bottom-left of the 7x6 parcel
  blit(ctx, ZONGZI_SMALL, ZONGZI_PAL, x, y - 6);
  steamWisp(ctx, x + 4, y - 8, 7, steamAlpha, 0.6, time, reducedMotion);
}

// ---------------------------------------------------------------------------
// 肠粉 steamed rice-roll cart
// ---------------------------------------------------------------------------

/**
 * A compact Brooklyn street steamed rice-roll cart (~34x34 incl. the bulb rod), grounded with
 * its bottom-center at (x, y). litProgress 0 = resting for the night, 1 = warmly lit as he
 * passes: the hanging bulb glows amber, the glass cabinet warms and steam curls from the steamer.
 */
export function drawChangfenCart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  litProgress: number,
  time: number,
  reducedMotion: boolean,
): void {
  const lit = clamp01(litProgress);
  const L = Math.round(x) - 17;
  const T = Math.round(y) - 34;
  const R = (c: number, r: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(L + c, T + r, w, h);
  };

  ctx.save();
  drawPixelShadow(ctx, Math.round(x), Math.round(y) - 1, 18, 3, 0.36);
  // Warm light pooled along the 2:1 isometric sidewalk plane under the cart once the bulb is on.
  if (lit > 0.01) {
    drawIsoLightPool(ctx, x + 2, y - 1, 24, 10, {
      tint: 'amber',
      intensity: 0.42 * lit,
      bands: 3,
      ditherWidth: 0.65,
      maxAlpha: 0.55,
    });
  }

  // --- Overhead frame: pole on the right, rod across the top -----------------------------
  R(29, 1, 3, 20, OUTLINE);
  R(30, 1, 1, 20, '#5a6270');
  R(30, 2, 1, 6, '#8a94a2');
  R(2, 0, 30, 3, OUTLINE);
  R(3, 1, 28, 1, '#6a7280');
  R(4, 1, 10, 1, '#949eac');

  // --- Sign header (red and gold, three gold glyph marks for 肠粉 / 布拉) ------------------
  R(2, 3, 20, 6, OUTLINE);
  R(3, 4, 18, 4, '#b8342c');
  R(3, 7, 18, 1, '#8a2420');
  R(3, 4, 18, 1, '#e8c060');
  R(4, 5, 1, 2, '#e8c060');
  R(19, 5, 1, 2, '#e8c060');
  // glyph-like strokes (abstract, readable as characters at 1x)
  R(7, 5, 2, 1, '#f4d880');
  R(7, 6, 1, 1, '#f4d880');
  R(9, 6, 1, 1, '#f4d880');
  R(11, 5, 1, 2, '#f4d880');
  R(12, 5, 1, 1, '#f4d880');
  R(14, 5, 2, 1, '#f4d880');
  R(15, 6, 2, 1, '#f4d880');
  R(17, 5, 1, 1, '#f4d880');

  // --- Glass steam cabinet ------------------------------------------------------------------
  R(2, 9, 20, 12, OUTLINE);
  R(3, 9, 18, 11, '#8a94a2'); // steel frame
  R(3, 9, 18, 1, '#b8c2ce');
  // glass interior: cool and dark at rest, warm and bright when lit
  const glassTop = mix('#26303e', '#d8b07c', lit * 0.8);
  const glassBot = mix('#1e2632', '#b48a5c', lit * 0.8);
  R(4, 10, 16, 5, glassTop);
  R(4, 15, 16, 4, glassBot);
  // three stacked trays with soft rice rolls
  const roll = mix('#b8b2a6', '#fbf4e4', lit);
  const rollSh = mix('#8a8478', '#e2d4b8', lit);
  const tray = mix('#6a7482', '#c6ccd4', lit * 0.7);
  for (const ty of [12, 15, 18]) {
    R(4, ty, 16, 1, tray);
    for (let i = 0; i < 3; i++) {
      const rx = 5 + i * 5 + (ty === 15 ? 1 : 0);
      R(rx, ty - 1, 3, 1, roll);
      R(rx + 2, ty - 1, 1, 1, rollSh);
    }
  }
  // glass shine + center mullion
  R(5, 10, 1, 3, `rgba(236, 244, 255, ${0.5 - lit * 0.25})`);
  R(6, 10, 1, 1, `rgba(236, 244, 255, ${0.5 - lit * 0.25})`);
  R(12, 10, 1, 9, '#5e6672');
  // tiny green NYC city permit slip taped in the lower-left corner of the glass
  R(4, 16, 4, 3, '#3f9a5a');
  R(5, 17, 2, 1, '#a6dcb0');
  R(4, 16, 1, 1, '#ece6d6');
  R(7, 16, 1, 1, '#ece6d6');

  // --- Steamer stack on the counter (right of the glass) ----------------------------------
  R(22, 14, 7, 7, OUTLINE);
  R(23, 15, 5, 2, '#c4ccd4'); // lid
  R(24, 14, 3, 1, OUTLINE);
  R(25, 13, 1, 1, OUTLINE); // knob
  R(23, 17, 5, 3, '#a2794a'); // bamboo steamer tiers
  R(23, 18, 5, 1, '#7a5634');
  R(23, 17, 2, 1, '#c89a62');
  R(23, 15, 2, 1, '#e8eef4');

  // --- Counter: warm wood top over a stainless body ---------------------------------------
  R(0, 20, 33, 3, OUTLINE);
  R(1, 21, 31, 1, '#b47e4a');
  R(1, 21, 8, 1, '#cf9a62');
  R(1, 22, 31, 1, '#7a4c2c');
  R(1, 23, 31, 7, OUTLINE);
  R(2, 23, 27, 6, '#9aa4b0');
  R(2, 23, 27, 1, '#c8d0da');
  R(2, 28, 27, 1, '#707a88');
  R(15, 24, 1, 4, '#707a88'); // panel seam
  R(13, 25, 1, 2, '#4a505c');
  R(17, 25, 1, 2, '#4a505c');
  // isometric side panel (depth on the right)
  R(29, 23, 3, 6, '#5a6270');
  R(29, 23, 1, 6, '#6c7480');
  // a small red-check towel hung over the counter lip
  R(5, 22, 4, 5, OUTLINE);
  R(6, 22, 2, 4, '#e6dcc4');
  R(6, 23, 1, 1, '#c8463c');
  R(7, 25, 1, 1, '#c8463c');
  // skirt + wheels
  R(2, 29, 29, 1, '#3a404c');
  R(4, 29, 5, 5, OUTLINE); // big wheel
  R(5, 30, 3, 3, '#2e323c');
  R(6, 31, 1, 1, '#9aa4b0');
  R(26, 30, 3, 4, OUTLINE); // caster leg
  R(27, 30, 1, 3, '#5a6270');

  // --- Hanging bare bulb + warm glow --------------------------------------------------------
  R(24, 3, 1, 2, '#2a2e38'); // cord
  R(23, 5, 3, 1, '#3a3f4a'); // socket
  const bulb = mix('#5e5a50', '#fff2c4', lit);
  const bulbCore = mix('#6e685a', '#ffffff', lit);
  R(23, 6, 3, 2, bulb);
  R(24, 6, 1, 1, bulbCore);
  R(24, 8, 1, 1, mix('#4e4a42', '#f8d890', lit));
  if (lit > 0.01) {
    drawWarmPixelGlow(ctx, L + 24, T + 7, 5 + 10 * lit, 0.5 * lit, 'amber');
    // Warm wash adhering strictly to the glass steam cabinet pane
    drawQuadWindowGlow(ctx, [L + 4, T + 10, L + 20, T + 10, L + 20, T + 19, L + 4, T + 19], {
      tint: 'amber',
      intensity: 0.5 * lit,
      spill: 2,
      pane: 0.4,
    });
  }

  // --- Steam curling up from the steamer and the glass cabinet's vent ----------------------
  if (lit > 0.02) {
    steamWisp(ctx, L + 24, T + 12, 10, 0.85 * lit, 0.0, time, reducedMotion);
    steamWisp(ctx, L + 27, T + 12, 8, 0.7 * lit, 2.1, time, reducedMotion);
    if (lit > 0.4) steamWisp(ctx, L + 16, T + 2, 5, 0.45 * (lit - 0.4) / 0.6, 4.0, time, reducedMotion);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Night-shift neighbor receiving a warm zongzi
// ---------------------------------------------------------------------------

// 7x6 golden heart with a 1px warm-dark ring so it reads on bright shop glass and dark brick.
const HEART_GOLD = ['.oo.oo.', 'oHhoHHo', 'oHHHHdo', '.oHHdo.', '..odo..', '...o...'];
const HEART_GOLD_PAL: Pal = { o: '#3a2418', H: '#f6cc62', h: '#fff2c0', d: '#c8963c' };

// 9x11 head, 3/4 turned left: rounded beanie (B/b crown, C/c ribbed cuff), face (s/S), nose
// bump on the left edge (n), back-of-head hair (h), soft cheeks (k), small mouth (m).
const WORKER_HEAD = [
  '..ooooo..',
  '.oBbbBBo.',
  'oBbBBBBBo',
  'oCcCcCcCo',
  'oCCCCCCCo',
  'ossssSSho',
  'oseSseSho',
  'nkssssSho',
  'osmssSSho',
  '.oSssSho.',
  '..ooooo..',
];
const WORKER_HEAD_SMILE = WORKER_HEAD.map((r, i) => (i === 8 ? 'ommssSSho' : r));

// 12x13 work jacket: fleece collar (F/f), lit front (H), body (J), shade (S), zipper (Z),
// small cream name patch (P), darker hem band.
const WORKER_JACKET = [
  '..oFFFffo...',
  '.oHHJZJJJSo.',
  'oHHJJZJJJSSo',
  'oHJJJZJPPJSo',
  'oHJJJZJJJJSo',
  'oHJJJZJJJJSo',
  'oHJJJZJJJJSo',
  'oHJJJZJJJSSo',
  'oHJJJZJJJSSo',
  'oHJJJZJJJSSo',
  'oSSSSZSSSSSo',
  'oSSSSZSSSSSo',
  '.oooooooooo.',
];

/**
 * A quiet, tired night-shift neighbor (~18x34, feet at (x, y)) in a dark work jacket and a warm
 * beanie. Before sharedProgress 0.35 they warm their hands in the cold; after, they hold the
 * warm zongzi he shared, give a small nod, and a tiny golden heart drifts up and fades.
 */
export function drawNightWorkerAndZongzi(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sharedProgress: number,
  time: number,
  reducedMotion: boolean,
): void {
  const sp = clamp01(sharedProgress);
  const shared = sp > 0.35;
  const L = Math.round(x) - 9;
  const T = Math.round(y) - 34;
  // Gentle one-time nod just after receiving it.
  const nod = shared && sp > 0.4 && sp < 0.62 ? 1 : 0;
  const R = (c: number, r: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(L + c, T + r, w, h);
  };

  ctx.save();
  drawPixelShadow(ctx, Math.round(x), Math.round(y) - 1, 8, 2, 0.36);

  const SKIN = '#d29c76';
  const JK = '#363e4e';
  const JK_HI = '#4b5568';
  const JK_SH = '#272d3a';
  const GLOVE = '#4a4e58';

  // --- Boots + trousers (front boot toe turned toward the street on the left) --------------
  R(2, 30, 6, 4, OUTLINE);
  R(9, 30, 5, 4, OUTLINE);
  R(3, 31, 4, 2, '#4a3426');
  R(10, 31, 3, 2, '#3e2c22');
  R(3, 31, 2, 1, '#6a4c36');
  R(4, 22, 10, 9, OUTLINE);
  R(5, 22, 3, 8, '#2e3442');
  R(9, 22, 4, 8, '#252a36');
  R(5, 22, 1, 7, '#3c4454');

  // --- Jacket (3/4: zipper left of center, light from the street side) --------------------
  blit(ctx, WORKER_JACKET, { o: OUTLINE, F: '#d6c8a6', f: '#b8a888', H: JK_HI, J: JK, S: JK_SH, Z: '#1e232c', P: '#c9bc9a' }, L + 3, T + 11);

  // --- Head: rounded beanie, face turned gently left toward the street --------------------
  blit(
    ctx,
    shared ? WORKER_HEAD_SMILE : WORKER_HEAD,
    {
      o: '#221c22',
      B: '#c06a3c',
      b: '#dc8a56',
      C: '#9a5232',
      c: '#b8653c',
      s: SKIN,
      S: '#b47c5a',
      n: '#be8664',
      e: '#2a2420',
      k: '#dc8c80',
      h: '#2e2624',
      m: '#9a5a46',
    },
    L + 4,
    T + nod,
  );

  if (!shared) {
    // --- Warming hands: cupped under the chin, rubbing slowly, breath warming them ---------
    const rub = reducedMotion ? 0 : Math.floor(time * 2.5) % 2;
    R(2, 13, 4, 5, OUTLINE); // front sleeve
    R(3, 14, 2, 3, JK_HI);
    R(7, 14, 8, 4, OUTLINE); // back forearm across the chest
    R(8, 15, 6, 2, JK);
    R(13, 15, 1, 2, JK_SH);
    R(3 + rub, 12, 6, 4, OUTLINE); // cupped hands
    R(4 + rub, 13, 4, 2, GLOVE);
    R(4 + rub, 12, 2, 1, SKIN);
    R(6 + rub, 12, 2, 1, '#be8664');
    if (!reducedMotion) {
      const b = (time * 1.1) % 3;
      if (b < 1.6) {
        ctx.fillStyle = STEAM(0.55 * (1 - b / 1.6));
        ctx.fillRect(L + 4 - Math.round(b), T + 10 - Math.round(b * 1.5), 1, 1);
        ctx.fillRect(L + 3 - Math.round(b), T + 9 - Math.round(b * 1.5), 1, 1);
      }
    } else {
      ctx.fillStyle = STEAM(0.35);
      ctx.fillRect(L + 3, T + 10, 1, 1);
    }
  } else {
    // --- Holding the warm zongzi in both hands in front of the chest -----------------------
    R(1, 13, 4, 6, OUTLINE); // front sleeve
    R(2, 14, 2, 4, JK_HI);
    R(9, 15, 6, 4, OUTLINE); // back forearm
    R(10, 16, 4, 2, JK);
    R(13, 16, 1, 2, JK_SH);
    drawZongziSmall(ctx, L + 3, T + 19, time, reducedMotion, 0.7);
    R(2, 17, 2, 2, GLOVE);
    R(9, 17, 2, 2, GLOVE);
    R(3, 17, 1, 1, SKIN);
    R(9, 17, 1, 1, SKIN);

    // tiny warm golden heart drifting up, then fading
    if (sp < 1) {
      const t = clamp01((sp - 0.35) / 0.65);
      const a = Math.sin(Math.PI * t) * 0.85;
      if (a > 0.03) {
        const rise = reducedMotion ? 0 : Math.round(t * 9);
        ctx.save();
        ctx.globalAlpha = a;
        blit(ctx, HEART_GOLD, HEART_GOLD_PAL, L + 10, T - 7 - rise);
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Apartment tributes (iso_apartment.png, 640x360 world coordinates)
// ---------------------------------------------------------------------------

/** Kitchen counter spot between the sink and the stove: cup base center. */
const CHOPSTICK_CUP = { x: 324, y: 165 };
/** Fridge door: child's drawing (top-left) and ticket stub (top-left), below the magnets. */
const FRIDGE_KID_ART = { x: 291, y: 188 };
const FRIDGE_TICKET = { x: 278, y: 200 };

// Child's crayon drawing: sky + sun, a little plane, three family figures holding hands, grass.
// p paper, b sky, y sun, g plane grey, r/u/o figures, s skin, n grass, e paper edge.
const KID_ART = [
  'ppppyye',
  'pggppye',
  'ppppppe',
  'pspsppe',
  'prpuspe',
  'rrruuoe',
  'prpupoe',
  'nnnnnne',
  'eeeeeee',
];
const KID_ART_PAL: Pal = {
  e: '#dfd2b8',
  p: '#ede3ce',
  y: '#d6a650',
  g: '#7e98b8',
  r: '#c66858',
  u: '#5e7fa4',
  o: '#d08a58',
  s: '#d8aa88',
  n: '#6f9668',
};

// Folded boarding-pass stub: paper, airline band, perforation, a tiny plane, a red stamp.
const TICKET = [
  'BBBBBBB:BB',
  'pkpggpp:gp',
  'pggpgpp:rp',
  'ppppppp:pp',
  'sssssss:ss',
];
const TICKET_PAL: Pal = {
  B: '#5e7fa4',
  p: '#ede3ce',
  k: '#46658c',
  g: '#b8ab94',
  ':': '#c2b49c',
  r: '#c66858',
  s: '#dfd2b8',
};

/**
 * (a) A small celadon cup holding a bundle of bamboo chopsticks on the counter between the sink
 * and the stove. (b) A folded ticket stub and a bright child's drawing pinned with tiny magnets
 * on the fridge door, below the existing magnets: in this imagined homecoming, the long-awaited
 * family reunion already happened.
 */
export function drawApartmentTributes(ctx: CanvasRenderingContext2D, time: number, reducedMotion: boolean): void {
  void time;
  void reducedMotion;
  ctx.save();

  // --- (a) chopsticks in a celadon cup ------------------------------------------------------
  {
    const cx = CHOPSTICK_CUP.x;
    const by = CHOPSTICK_CUP.y;
    // Chopsticks behind the cup rim: six slim bamboo sticks rising together, gently fanned,
    // each with a darker tip so they read as separate sticks. [x offset, top y, lean]
    const sticks: Array<[number, number, number, string]> = [
      [-2, -10, -1, '#c38a48'],
      [-1, -12, 0, '#e4b878'],
      [0, -11, 0, '#b07a3e'],
      [1, -13, 0, '#dcaa66'],
      [2, -10, 1, '#c38a48'],
      [0, -13, 1, '#ecc890'],
    ];
    for (const [dx, top, lean, col] of sticks) {
      const x = cx + dx;
      const y0 = by + top;
      const len = -4 - top;
      const half = Math.ceil(len / 2);
      ctx.fillStyle = col;
      ctx.fillRect(x + lean, y0, 1, half);
      ctx.fillRect(x, y0 + half, 1, len - half);
      ctx.fillStyle = '#6e4628';
      ctx.fillRect(x + lean, y0, 1, 1);
    }
    // soft contact shadow on the counter
    ctx.fillStyle = 'rgba(60, 44, 34, 0.32)';
    ctx.fillRect(cx - 3, by + 1, 7, 1);
    // small celadon cup: soft brown-grey outline, rounded foot, glaze shading and a cream rim
    ctx.fillStyle = '#4d3b2e';
    ctx.fillRect(cx - 3, by - 4, 7, 4);
    ctx.fillRect(cx - 2, by, 5, 1);
    ctx.fillStyle = '#a6c8b0';
    ctx.fillRect(cx - 2, by - 3, 5, 3);
    ctx.fillStyle = '#82a690';
    ctx.fillRect(cx + 1, by - 3, 2, 3);
    ctx.fillRect(cx - 2, by - 1, 5, 1);
    ctx.fillStyle = '#dcece0';
    ctx.fillRect(cx - 2, by - 3, 1, 1);
    ctx.fillStyle = '#e6dcc4';
    ctx.fillRect(cx - 2, by - 4, 5, 1); // cream rim
    ctx.fillStyle = '#c9b8a0';
    ctx.fillRect(cx + 2, by - 4, 1, 1);
  }

  // --- (b) fridge: child's drawing + boarding-pass stub, tiny colored magnets ---------------
  {
    const k = FRIDGE_KID_ART;
    ctx.fillStyle = 'rgba(90, 70, 50, 0.25)';
    ctx.fillRect(k.x + 1, k.y + 1, 6, 8); // paper shadow
    blit(ctx, KID_ART, KID_ART_PAL, k.x - 1, k.y);
    // magnet (sky blue) at the top
    ctx.fillStyle = '#4a6a8c';
    ctx.fillRect(k.x + 2, k.y - 1, 2, 2);
    ctx.fillStyle = '#9cbcd8';
    ctx.fillRect(k.x + 2, k.y - 1, 1, 1);

    const t = FRIDGE_TICKET;
    ctx.fillStyle = 'rgba(90, 70, 50, 0.25)';
    ctx.fillRect(t.x + 1, t.y + 1, 10, 4);
    blit(ctx, TICKET, TICKET_PAL, t.x, t.y);
    // two tiny magnets: red and sunny yellow
    ctx.fillStyle = '#9a4a3e';
    ctx.fillRect(t.x + 2, t.y - 1, 2, 2);
    ctx.fillStyle = '#d68a7a';
    ctx.fillRect(t.x + 2, t.y - 1, 1, 1);
    ctx.fillStyle = '#b08a3e';
    ctx.fillRect(t.x + 8, t.y - 1, 2, 2);
    ctx.fillStyle = '#e8c878';
    ctx.fillRect(t.x + 8, t.y - 1, 1, 1);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Neighbor windows warming up at dinner
// ---------------------------------------------------------------------------

/**
 * Glass of the dark outer windows in iso_apartment.png. Each window is a slanted parallelogram:
 * columns x0..x1, top edge from (x0, top0) to (x1, top1), bottom edge from (x0, bot0) to
 * (x1, bot1). `bar` is the transom's height fraction. Ordered by visual priority (nearest the
 * apartment and inside the landscape dinner frame first).
 */
interface WindowGlass {
  x0: number;
  x1: number;
  top0: number;
  top1: number;
  bot0: number;
  bot1: number;
  bar: number;
  /** Optional diagonal foreground occluder edge [ox0, oy0, ox1, oy1] (e.g. fire-escape rail): glass stays strictly above it. */
  occlude?: readonly [number, number, number, number];
  /** Whether the bottom edge rests on an exposed stone sill (false when clipped by AC/fire-escape/viewport). */
  hasSill?: boolean;
}

/**
 * Pixel-verified recessed dark glass quads measured directly on iso_apartment.png:
 * - Left-facing walls slope down-right (+0.5); right-facing walls slope up-right (-0.5).
 * - Zero bleed onto stone lintels, sills, brickwork, AC units, or fire-escape ironwork.
 */
export const NEIGHBOR_WINDOWS: readonly WindowGlass[] = [
  { x0: 156, x1: 171, top0: 177, top1: 185, bot0: 221, bot1: 229, bar: 0.5, hasSill: true }, // left bldg, upper (near apt door)
  { x0: 477, x1: 492, top0: 169, top1: 162, bot0: 212, bot1: 205, bar: 0.5, occlude: [476, 206, 488, 212] }, // right bldg, upper (above fire escape)
  { x0: 109, x1: 123, top0: 253, top1: 260, bot0: 283, bot1: 290, bar: 0.67 }, // left bldg, mid-left (strictly above AC)
  { x0: 528, x1: 544, top0: 144, top1: 136, bot0: 175, bot1: 167, bar: 0.66 }, // right bldg, upper-right (strictly above AC)
  { x0: 208, x1: 224, top0: 301, top1: 309, bot0: 346, bot1: 354, bar: 0.48, occlude: [208, 350, 224, 342] }, // floor below, left face (above fire escape)
  { x0: 156, x1: 171, top0: 275, top1: 283, bot0: 319, bot1: 327, bar: 0.5, occlude: [156, 322, 164, 326] }, // left bldg, lower (above fire escape)
  { x0: 477, x1: 492, top0: 271, top1: 264, bot0: 312, bot1: 305, bar: 0.48, occlude: [476, 306, 488, 312] }, // right bldg, lower (above fire escape)
  { x0: 344, x1: 360, top0: 334, top1: 326, bot0: 378, bot1: 370, bar: 0.48 }, // floor below, right face (bottom viewport clipped)
  { x0: 265, x1: 280, top0: 329, top1: 337, bot0: 373, bot1: 381, bar: 0.48 }, // floor below, left corner (bottom viewport clipped)
];

/**
 * Softly light up to min(available, max(2, floor(litCount / 2))) of the dark outer windows,
 * staggered as dinnerProgress rises 0 -> 1: warm amber lamplight, half-drawn cream curtains,
 * crisp mullions, and a geometry-adhering warm spill on the frame. Calm and steady, never blinking.
 */
export function drawNeighborWindows(
  ctx: CanvasRenderingContext2D,
  litCount: number,
  dinnerProgress: number,
  time: number,
  reducedMotion: boolean,
): void {
  const n = Math.min(NEIGHBOR_WINDOWS.length, Math.max(2, Math.floor(Math.max(0, litCount) / 2)));
  const dp = clamp01(dinnerProgress);
  if (dp <= 0) return;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const w = NEIGHBOR_WINDOWS[i];
    const start = n > 1 ? (i / (n - 1)) * 0.6 : 0;
    let a = smooth(start, start + 0.4, dp);
    if (a <= 0.01) continue;
    // A very slow, very small warmth "breath" (lamplight, not flicker).
    if (!reducedMotion) a *= 0.97 + 0.03 * Math.sin(time * 0.6 + i * 1.7);
    drawLitWindow(ctx, w, a);
  }
  ctx.restore();
}

function drawLitWindow(ctx: CanvasRenderingContext2D, w: WindowGlass, a: number): void {
  const span = Math.max(1, w.x1 - w.x0);
  const cxMid = Math.round((w.x0 + w.x1) / 2);
  const topAt = (x: number) => Math.round(w.top0 + ((w.top1 - w.top0) * (x - w.x0)) / span);
  const botFullAt = (x: number) => Math.round(w.bot0 + ((w.bot1 - w.bot0) * (x - w.x0)) / span);
  const botAt = (x: number) => {
    let b = Math.min(359, botFullAt(x));
    if (w.occlude) {
      const [ox0, oy0, ox1, oy1] = w.occlude;
      const occY = Math.round(oy0 + ((oy1 - oy0) * (x - ox0)) / Math.max(1, ox1 - ox0));
      if (occY < b) b = occY;
    }
    return b;
  };

  // Faint warm frame spill adhering strictly to the slanted window polygon (no circular blob)
  const bL = botAt(w.x0);
  const bR = botAt(w.x1);
  if (bL > w.top0 && bR > w.top1) {
    drawQuadWindowGlow(ctx, [w.x0, w.top0, w.x1, w.top1, w.x1, bR, w.x0, bL], {
      tint: 'amber',
      intensity: 0.45 * a,
      spill: 3,
      pane: 0,
      bands: 2,
    });
  }

  for (let x = w.x0; x <= w.x1; x++) {
    const t = topAt(x);
    const bFull = botFullAt(x);
    const b = botAt(x);
    const h = b - t;
    const hFull = bFull - t;
    if (h <= 0) continue;
    const edge = x - w.x0 < 3 || w.x1 - x < 3;
    // Warm interior: brighter low (a lamp inside), deeper amber near the head of the glass
    ctx.fillStyle = `rgba(214, 136, 64, ${(0.82 * a).toFixed(3)})`;
    ctx.fillRect(x, t, 1, h);
    const midStart = t + Math.round(hFull * 0.35);
    if (midStart < b) {
      ctx.fillStyle = `rgba(255, 204, 128, ${(0.7 * a).toFixed(3)})`;
      ctx.fillRect(x, midStart, 1, b - midStart);
    }
    if (!edge) {
      const hotStart = t + Math.round(hFull * 0.55);
      const hotEnd = Math.min(b, hotStart + Math.max(1, Math.round(hFull * 0.3)));
      if (hotEnd > hotStart) {
        ctx.fillStyle = `rgba(255, 232, 178, ${(0.45 * a).toFixed(3)})`;
        ctx.fillRect(x, hotStart, 1, hotEnd - hotStart);
      }
    } else {
      // Half-drawn cream curtains at both sides
      ctx.fillStyle = `rgba(244, 222, 184, ${(0.85 * a).toFixed(3)})`;
      ctx.fillRect(x, t + 1, 1, Math.max(0, h - 1));
      if ((x - w.x0) % 2 === 0) {
        ctx.fillStyle = `rgba(200, 160, 120, ${(0.6 * a).toFixed(3)})`;
        ctx.fillRect(x, t + 1, 1, Math.max(0, h - 1));
      }
    }
    // Crisp transom bar following the exact ±0.5 slant of the full window sash
    const barY = t + Math.round(hFull * w.bar);
    ctx.fillStyle = `rgba(42, 28, 24, ${(0.95 * a).toFixed(3)})`;
    if (barY >= t && barY < b) ctx.fillRect(x, barY, 1, 1);
    // Head of the glass reads as the recessed top frame
    ctx.fillRect(x, t, 1, 1);
  }
  // Center mullion
  const midTop = topAt(cxMid);
  const midBot = botAt(cxMid);
  if (midBot > midTop) {
    ctx.fillStyle = `rgba(42, 28, 24, ${(0.95 * a).toFixed(3)})`;
    ctx.fillRect(cxMid, midTop, 1, midBot - midTop);
  }
  // Warm light catching the exposed stone sill only (never painted over AC units or fire escapes)
  if (w.hasSill) {
    ctx.fillStyle = `rgba(255, 208, 140, ${(0.38 * a).toFixed(3)})`;
    for (let x = w.x0; x <= w.x1; x++) {
      const sy = botAt(x) + 1;
      if (sy <= 359) ctx.fillRect(x, sy, 1, 1);
    }
  }
}
