/**
 * Crisp studio_64-matched customizable neighbor & NYC animal avatar renderer.
 *
 * Composes the diverse human sprite engine (`./humanSprites`: 4 ages/builds, 6 skin tones,
 * 10 hairstyles, 7 hair colors, facial hair, 3 winter outfits) and the 14 pixel animal
 * companions (`./animalSprites`), then mounts the shared wardrobe on the fitted rig of each
 * body: 10 headwear styles, 8 accessories, and 8 carry props. Also renders the floating
 * pixel emote badges, the Character Studio live preview, species portraits, and the crisp
 * 18x18 (2x) item tiles.
 */
import type { PixelAssets } from '../engine/assetLoader';
import type {
  AccessoryStyle,
  AvatarConfig,
  CarryItem,
  CoatColor,
  EmoteKey,
  HatStyle,
  IsoDir,
  ScarfColor,
  Species,
} from '../engine/types';
import {
  ANIMAL_RIGS,
  type AnimalEyeBox,
  type AnimalSpecies,
  drawAnimalSprite,
  getAnimalBounds,
  getAnimalEyes,
} from './animalSprites';
import { type DrawHumanOptions, drawHumanSprite, getHumanRig, HUMAN_DEFAULT_RIG } from './humanSprites';
import { drawPixelBreath, drawPixelShadow, drawWarmPixelGlow } from './pixelHelpers';

export const COAT_PALETTES: Record<CoatColor, { base: [number, number, number]; swatch: string }> = {
  // "Natural": each animal's own fur; on humans and coat-tinted gear, the classic navy-slate.
  natural: { base: [62, 80, 112], swatch: '#3e5070' },
  navy: { base: [58, 82, 120], swatch: '#3a5278' },
  pine: { base: [46, 98, 78], swatch: '#2e624e' },
  camel: { base: [168, 124, 78], swatch: '#a87c4e' },
  ochre: { base: [212, 138, 59], swatch: '#d48a3b' },
  burgundy: { base: [132, 49, 61], swatch: '#84313d' },
  plum: { base: [110, 68, 118], swatch: '#6e4476' },
  charcoal: { base: [78, 85, 98], swatch: '#4e5562' },
  snow: { base: [222, 218, 206], swatch: '#dedace' },
};

export const SCARF_PALETTES: Record<ScarfColor, { base: [number, number, number]; swatch: string }> = {
  none: { base: [0, 0, 0], swatch: 'transparent' },
  cream: { base: [232, 220, 192], swatch: '#e8dcc0' },
  gold: { base: [224, 174, 74], swatch: '#e0ae4a' },
  red: { base: [186, 62, 56], swatch: '#ba3e38' },
  sage: { base: [128, 168, 138], swatch: '#80a88a' },
  sky: { base: [122, 172, 214], swatch: '#7aacd6' },
};

const OUTLINE = '#161a24';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function rgbStr(rgb: [number, number, number], k = 1): string {
  return `rgb(${clampByte(rgb[0] * k)},${clampByte(rgb[1] * k)},${clampByte(rgb[2] * k)})`;
}

function coatRgb(coat: CoatColor): [number, number, number] {
  return (COAT_PALETTES[coat] ?? COAT_PALETTES.natural).base;
}

// ---------------------------------------------------------------------------
// Gear rig: anchor points in local right-facing space (origin = feet center)
// ---------------------------------------------------------------------------

interface GearRig {
  headX: number;
  headY: number;
  eyeX: number;
  eyeY: number;
  neckX: number;
  neckY: number;
  backX: number;
  backY: number;
  handX: number;
  handY: number;
  topY: number;
  mini: boolean;
  shadowRx: number;
  /** Human build scale (child 0.78 .. adult 1); animals are 1. */
  scale: number;
  human: boolean;
  /** True when the body faces away from the camera (NE/NW human rows). */
  back: boolean;
  /** Animals: measured eye boxes (back eye first), so face gear frames the eyes. */
  eyes?: readonly AnimalEyeBox[];
}

const BUILD_SCALE: Record<string, number> = { child: 0.78, youth: 0.94, adult: 1, elder: 0.94 };

function animalGearRig(species: AnimalSpecies, back = false): GearRig {
  const r = ANIMAL_RIGS[species] ?? ANIMAL_RIGS.cat;
  return { ...r, scale: 1, human: false, back, eyes: getAnimalEyes(species) };
}

/** Top row of the animal's eyes (headwear and ear cups must stay above it). */
function animalEyeTop(rig: GearRig): number {
  return rig.eyes?.length ? Math.min(...rig.eyes.map((e) => e.y0)) : rig.eyeY - 1;
}

/** Rows each hat covers below its anchor y; animals lift the hat so it never hides the eyes. */
const HAT_DROP: Partial<Record<HatStyle, number>> = {
  santa: 3,
  beanie: 4,
  beret: 3,
  ushanka: 3,
  turban: 4,
  kippah: 1,
  crown: 2,
};

/**
 * Ear-cup layout for headphones and earmuffs on chibi animal heads: the band arcs over the crown
 * (and the ears), the cups sit just above the eyes, and step outside them on flat-topped faces.
 */
function animalCupLayout(rig: GearRig): { bandY: number; cupTop: number; lx: number; rx: number } {
  const hw = 5;
  const top = rig.headY;
  const et = animalEyeTop(rig);
  const bottom = Math.max(Math.min(top + 7, et - 2), top + 3);
  const cupTop = bottom - 4;
  let lx = rig.headX - hw;
  let rx = rig.headX + hw;
  const eyes = rig.eyes ?? [];
  if (bottom >= et - 1 && eyes.length) {
    lx = Math.min(lx, eyes[0].x0 - 3);
    rx = Math.max(rx, eyes[eyes.length - 1].x1 + 3);
  }
  return { bandY: cupTop - 1, cupTop, lx, rx };
}

function drawAnimalCups(ctx: CanvasRenderingContext2D, rig: GearRig, kind: 'headphones' | 'earmuffs'): void {
  const { bandY, cupTop, lx, rx } = animalCupLayout(rig);
  const muffs = kind === 'earmuffs';
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(lx - 1, bandY - 1, rx - lx + 3, 3);
  ctx.fillRect(lx - 2, cupTop, 4, 5);
  ctx.fillRect(rx - 1, cupTop, 4, 5);
  ctx.fillStyle = muffs ? '#b9c2d6' : '#a3afc6';
  ctx.fillRect(lx, bandY, rx - lx + 1, 1);
  ctx.fillStyle = muffs ? '#f2e6cf' : '#e4aa4e';
  ctx.fillRect(lx - 1, cupTop + 1, 2, 3);
  ctx.fillRect(rx, cupTop + 1, 2, 3);
  ctx.fillStyle = muffs ? '#ffffff' : '#ffd88e';
  ctx.fillRect(lx - 1, cupTop + 1, 1, 1);
  ctx.fillRect(rx, cupTop + 1, 1, 1);
}

/** Round little frames drawn AROUND each measured eye, so the sparkly eyes stay fully visible. */
function drawAnimalSpecs(ctx: CanvasRenderingContext2D, eyes: readonly AnimalEyeBox[], dark: boolean): void {
  const rim = dark ? '#11141c' : '#ffd970';
  for (const e of eyes) {
    const x0 = e.x0 - 1;
    const x1 = e.x1 + 1;
    const y0 = e.y0 - 1;
    const y1 = e.y1 + 1;
    ctx.fillStyle = rim;
    if (dark) {
      // Shades: a solid dark lens over the eye with a cool glint.
      ctx.fillRect(x0, y0 + 1, x1 - x0 + 1, y1 - y0 - 1);
      ctx.fillRect(x0 + 1, y0, x1 - x0 - 1, 1);
      ctx.fillStyle = '#7ea6cc';
      ctx.fillRect(e.x0, e.y0, 1, 1);
      continue;
    }
    // Rounded rim: top/bottom rows and side columns, corners left open.
    ctx.fillRect(x0 + 1, y0, x1 - x0 - 1, 1);
    ctx.fillRect(x0 + 1, y1, x1 - x0 - 1, 1);
    ctx.fillRect(x0, y0 + 1, 1, y1 - y0 - 1);
    ctx.fillRect(x1, y0 + 1, 1, y1 - y0 - 1);
    ctx.fillStyle = '#fff4cc';
    ctx.fillRect(x1 - 1, y0, 1, 1);
  }
  ctx.fillStyle = rim;
  const first = eyes[0];
  if (eyes.length > 1) {
    const second = eyes[eyes.length - 1];
    const bx0 = first.x1 + 2;
    const bx1 = second.x0 - 2;
    if (bx1 >= bx0) ctx.fillRect(bx0, first.y0, bx1 - bx0 + 1, 1);
  }
  // Temple arm reaching back toward the ear.
  ctx.fillRect(first.x0 - 3, first.y0, 2, 1);
}

function isAnimal(species: Species): species is AnimalSpecies {
  return species !== 'human' && species in ANIMAL_RIGS;
}

export function speciesEmoteOffset(species: Species, umbrellaUp: boolean, avatar?: AvatarConfig): number {
  let base: number;
  if (isAnimal(species)) base = Math.abs(ANIMAL_RIGS[species].topY);
  else base = Math.round(Math.abs(HUMAN_DEFAULT_RIG.topY) * (BUILD_SCALE[avatar?.build ?? 'adult'] ?? 1));
  return umbrellaUp ? base + 14 : base + 4;
}

// ---------------------------------------------------------------------------
// Pixel maps for the cultural headwear (crisp, hand-placed; '.' = transparent)
// ---------------------------------------------------------------------------

type PixelPalette = Record<string, string>;

function blitPixelMap(ctx: CanvasRenderingContext2D, rows: readonly string[], pal: PixelPalette, ox: number, oy: number): void {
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

// o outline, d fold shadow, m cloth, h highlight, l front-peak light.
const TURBAN_FULL = [
  '.....oooooo.....',
  '...oohhhhhhoo...',
  '..ohhmmmmmmhmo..',
  '.ohmmddmmmmmmho.',
  '.ommdmmmddmmlmo.',
  'ohmddmmddmmlmmdo',
  'ommmmddmmmlmddmo',
  'odmmddmmmldmmmdo',
  'oddmmmmmlddmmddo',
  '.oooooooooooooo.',
] as const;

const TURBAN_MINI = [
  '...oooooo...',
  '..ohhhhhmo..',
  '.ohmmddmmho.',
  'ohmddmmmlmmo',
  'ommmmddlmddo',
  'oddmmmlmmddo',
  '.oooooooooo.',
] as const;

// o outline, n navy knit, k stitch, c cream border, g gold thread.
const KIPPAH_FULL = ['..ooooo..', '.onnknno.', 'onknnnkno', 'ocgcgcgco'] as const;
const KIPPAH_MINI = ['.ooooo.', 'onnknno', 'ocgcgco'] as const;
const KIPPAH_PAL: PixelPalette = { o: OUTLINE, n: '#2c3f76', k: '#4f6cb4', c: '#eadfc4', g: '#d4a94e' };

const BERET_ICON = [
  '........oo........',
  '.......omo........',
  '....oooooooooo....',
  '..oohhhmmmmmmmoo..',
  '.ohhmmmmmmmmmmmmo.',
  'ohmmmmmmmmmmmmmmdo',
  'odmmmmmmmmmmmmmddo',
  '.oddddddddddddddo.',
  '..oooooooooooooo..',
] as const;
const BERET_PAL: PixelPalette = { o: OUTLINE, m: '#9e3848', h: '#c44f60', d: '#6e2432' };

const USHANKA_ICON = [
  '....oooooooo....',
  '..oommmmmmmmoo..',
  '.ommhhhmmmmmmmo.',
  '.ommmmmmmmmmmmo.',
  'oFFFFFFFFFFFFFFo',
  'offffffffffffffo',
  'offo........offo',
  'oFfo........oFfo',
  'offo........offo',
  '.oo..........oo.',
] as const;
const USHANKA_PAL: PixelPalette = { o: OUTLINE, m: '#485264', h: '#64708a', f: '#c9bfae', F: '#e9e0cf' };

function turbanPalette(coat: CoatColor, scarf: ScarfColor): PixelPalette {
  const base: [number, number, number] =
    scarf !== 'none' ? SCARF_PALETTES[scarf].base : coat === 'natural' ? [46, 62, 124] : coatRgb(coat);
  return {
    o: OUTLINE,
    d: rgbStr(base, 0.66),
    m: rgbStr(base, 0.92),
    h: rgbStr(base, 1.18),
    l: rgbStr(base, 1.34),
  };
}

// ---------------------------------------------------------------------------
// 10 Headwear styles (drawn in right-facing local space at (rig.headX, rig.headY))
// ---------------------------------------------------------------------------

/** Half-width of a hat brim for this rig (humans shrink with build). */
function brimHalf(rig: GearRig, miniHw: number, humanHw: number): number {
  return rig.mini ? miniHw : Math.max(miniHw, Math.round(humanHw * rig.scale));
}

function drawHeadwear(
  ctx: CanvasRenderingContext2D,
  assets: PixelAssets,
  hat: HatStyle,
  rig: GearRig,
  coat: CoatColor,
  time: number,
  reducedMotion: boolean,
  scarf: ScarfColor = 'none',
): void {
  if (hat === 'none') return;
  const x = rig.headX;
  const drop = HAT_DROP[hat];
  // Animals: lift the hat just enough that its brim clears the eyes (and owl eye rims) by a row.
  const y = !rig.human && drop !== undefined ? Math.min(rig.headY, animalEyeTop(rig) - 2 - drop) : rig.headY;
  const mini = rig.mini;

  if (hat === 'santa') {
    if (!mini && rig.scale >= 0.99 && assets.santaHat) {
      ctx.drawImage(assets.santaHat, x - 9, y - 5, 18, 13);
      return;
    }
    const hw = brimHalf(rig, 5, 7);
    const w = hw * 2;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - hw - 1, y - 2, w + 2, 6);
    ctx.fillRect(x - hw + 1, y - 5, w - 3, 3);
    ctx.fillStyle = '#c43b34';
    ctx.fillRect(x - hw, y - 1, w, 3);
    ctx.fillRect(x - hw + 2, y - 4, w - 5, 3);
    ctx.fillStyle = '#f6efe0';
    ctx.fillRect(x - hw, y + 1, w, 2);
    ctx.fillRect(x - hw - 2, y - 3, 3, 3); // pom-pom
    return;
  }

  if (hat === 'beanie') {
    const pal = coatRgb(coat);
    const hw = brimHalf(rig, 5, 6);
    const w = hw * 2;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - hw - 1, y - 1, w + 2, 6);
    ctx.fillRect(x - hw + 1, y - 3, w - 2, 2);
    ctx.fillStyle = rgbStr(pal, 0.95);
    ctx.fillRect(x - hw, y, w, 3);
    ctx.fillRect(x - hw + 2, y - 2, w - 4, 2);
    ctx.fillStyle = rgbStr(pal, 1.24);
    ctx.fillRect(x - hw, y + 2, w, 2);
    // Pom-pom
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - 2, y - 5, 4, 3);
    ctx.fillStyle = '#efe5d0';
    ctx.fillRect(x - 1, y - 4, 2, 2);
    return;
  }

  if (hat === 'earmuffs') {
    if (!rig.human && rig.eyes?.length) {
      drawAnimalCups(ctx, rig, 'earmuffs');
      return;
    }
    const hw = brimHalf(rig, 5, 7);
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - hw, y + 1, hw * 2, 2);
    ctx.fillRect(x - hw - 1, y + 3, 3, 5);
    ctx.fillRect(x + hw - 2, y + 3, 3, 5);
    ctx.fillStyle = '#f2e6cf';
    ctx.fillRect(x - hw, y + 4, 2, 3);
    ctx.fillRect(x + hw - 1, y + 4, 2, 3);
    return;
  }

  if (hat === 'beret') {
    const hw = brimHalf(rig, 5, 7);
    const w = hw * 2;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - hw - 1, y - 1, w + 2, 5);
    ctx.fillRect(x - 1, y - 3, 2, 2);
    ctx.fillStyle = '#9e3848';
    ctx.fillRect(x - hw, y, w, 3);
    ctx.fillStyle = '#c44f60';
    ctx.fillRect(x - hw + 1, y, w - 3, 1);
    return;
  }

  if (hat === 'ushanka') {
    const hw = brimHalf(rig, 5, 6);
    const w = hw * 2 + 1;
    // Animals: ear flaps stop above the eyes in front view; full cozy flaps in back view.
    const flap = rig.human || rig.back ? 3 : Math.max(0, Math.min(3, animalEyeTop(rig) - 2 - (y + 3)));
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - hw - 1, y - 2, w + 2, 6);
    if (flap > 0) {
      ctx.fillRect(x - hw - 1, y + 3, 3, flap + 1);
      ctx.fillRect(x + hw - 1, y + 3, 3, flap + 1);
    }
    ctx.fillStyle = '#485264';
    ctx.fillRect(x - hw, y - 1, w, 2);
    ctx.fillStyle = '#c9bfae';
    ctx.fillRect(x - hw, y + 1, w, 2);
    if (flap > 0) {
      ctx.fillRect(x - hw, y + 3, 2, flap);
      ctx.fillRect(x + hw - 0, y + 3, 1, flap);
    }
    return;
  }

  if (hat === 'turban') {
    // Wrapped dastar: rounded crown, diagonal wrap folds rising to a front peak. Takes the
    // scarf color when one is worn (else the coat swatch; natural = deep indigo).
    const map = mini || rig.scale < 0.9 ? TURBAN_MINI : TURBAN_FULL;
    const w = map[0].length;
    blitPixelMap(ctx, map, turbanPalette(coat, scarf), x - Math.floor(w / 2) + 1, y + (mini ? 5 : 6) - map.length);
    return;
  }

  if (hat === 'kippah') {
    // Small knit cap on the crown, set slightly back: navy with a woven cream-and-gold border.
    const map = mini || rig.scale < 0.9 ? KIPPAH_MINI : KIPPAH_FULL;
    const w = map[0].length;
    blitPixelMap(ctx, map, KIPPAH_PAL, x - Math.floor(w / 2) - (mini ? 0 : 1), y + 2 - map.length);
    return;
  }

  if (hat === 'crown') {
    const hw = brimHalf(rig, 4, 5);
    const w = hw * 2;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - hw - 1, y - 3, w + 2, 6);
    ctx.fillStyle = '#e8b848';
    ctx.fillRect(x - hw, y, w, 2);
    ctx.fillRect(x - hw, y - 2, 2, 2);
    ctx.fillRect(x - 1, y - 3, 2, 3);
    ctx.fillRect(x + hw - 2, y - 2, 2, 2);
    ctx.fillStyle = '#fff0a8';
    ctx.fillRect(x - 1, y - 2, 1, 1);
    ctx.fillStyle = '#d14343';
    ctx.fillRect(x, y, 1, 1);
    return;
  }

  if (hat === 'halo') {
    // Animals: float the halo above tall ears / tufts instead of threading through them.
    const hy = rig.eyes?.length ? Math.min(y, rig.topY + 2) : y;
    const floatY = (reducedMotion ? 0 : Math.round(Math.sin(time * 3.4))) + hy - y;
    const hw = brimHalf(rig, 5, 7);
    drawWarmPixelGlow(ctx, x, y - 4 + floatY, mini ? 9 : 13, 0.25, 'amber');
    ctx.fillStyle = '#f8d878';
    ctx.fillRect(x - hw, y - 5 + floatY, hw * 2, 1);
    ctx.fillRect(x - hw + 1, y - 3 + floatY, hw * 2 - 2, 1);
    ctx.fillStyle = '#fff8dc';
    ctx.fillRect(x - hw + 1, y - 5 + floatY, hw * 2 - 2, 1);
  }
}

// ---------------------------------------------------------------------------
// 8 Accessories (glasses, shades, blush, headphones, backpack, cane, camellia hairpin)
// ---------------------------------------------------------------------------

function drawBackpack(ctx: CanvasRenderingContext2D, rig: GearRig): void {
  // Front-facing humans: shift the pack back so its edge peeks out behind the body.
  // Back-facing animals: sit the mini pack squarely on the back/shoulders.
  let bx = rig.backX;
  let by = rig.backY;
  if (rig.human && !rig.back) {
    bx = rig.backX - 5;
  } else if (!rig.human && rig.back) {
    bx = Math.round((rig.backX + rig.neckX) * 0.5) - 1;
    by = Math.min(-11, Math.max(rig.backY + 2, rig.neckY - 2));
  }
  const w = rig.mini ? 5 : Math.max(5, Math.round(7 * rig.scale));
  const h = rig.mini ? 6 : Math.max(7, Math.round(11 * rig.scale));
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
  ctx.fillStyle = '#b6423a';
  ctx.fillRect(bx, by, w, h);
  ctx.fillStyle = '#d66054';
  ctx.fillRect(bx + 1, by + 1, w - 2, Math.max(2, Math.floor(h / 3)));
  ctx.fillStyle = '#e5be76';
  ctx.fillRect(bx + 1, by + Math.floor(h / 2), w - 2, 1);
}

/** Wooden walking cane from the rear hand down to the ground, with a curved crook. */
function drawCane(ctx: CanvasRenderingContext2D, rig: GearRig): void {
  const cx = rig.human ? rig.handX + 3 : rig.handX + 1;
  const topY = rig.human ? rig.handY - 1 : rig.handY - 2;
  const len = -topY;
  if (len <= 3) return;
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(cx - 1, topY, 3, len);
  ctx.fillRect(cx - 4, topY - 2, 5, 3);
  ctx.fillRect(cx - 4, topY, 2, 3);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(cx, topY, 1, len - 1);
  ctx.fillRect(cx - 3, topY - 1, 4, 1);
  ctx.fillRect(cx - 3, topY, 1, 2);
  ctx.fillStyle = '#b98352';
  ctx.fillRect(cx - 2, topY - 1, 2, 1);
  ctx.fillRect(cx, topY + 1, 1, Math.max(1, Math.floor(len / 3)));
  // Rubber tip
  ctx.fillStyle = '#2a2e38';
  ctx.fillRect(cx, -1, 1, 1);
}

/** Winter camellia hairpin: red petals, gold stamen, a single glossy leaf. */
function drawCamellia(ctx: CanvasRenderingContext2D, rig: GearRig): void {
  // Humans: pinned at the near temple in front view, and by the visible cheek/ear side in back view;
  // animals: tucked by the near ear on the crown.
  const fx = rig.human ? (rig.back ? rig.headX + 4 : rig.eyeX - 6) : rig.headX - 3;
  const fy = rig.human ? rig.eyeY - 4 : rig.headY;
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(fx - 2, fy - 1, 5, 3);
  ctx.fillRect(fx - 1, fy - 2, 3, 5);
  ctx.fillStyle = '#d6404f';
  ctx.fillRect(fx - 1, fy - 1, 3, 3);
  ctx.fillStyle = '#f07a84';
  ctx.fillRect(fx - 1, fy - 1, 1, 1);
  ctx.fillStyle = '#ffd36a';
  ctx.fillRect(fx, fy, 1, 1);
  ctx.fillStyle = '#3f8a52';
  ctx.fillRect(fx + 2, fy + 1, 2, 1);
  ctx.fillStyle = '#6cbf74';
  ctx.fillRect(fx + 2, fy + 1, 1, 1);
}

/**
 * Animals already wear soft built-in cheek blush, so the `blush` accessory turns it up: a warm
 * rosy glow over both cheeks, a tiny pink heart glint beside the face and a twinkling star.
 */
function drawAnimalBlushSparkle(
  ctx: CanvasRenderingContext2D,
  rig: GearRig,
  time: number,
  reducedMotion: boolean,
): void {
  const ex = rig.eyeX;
  const ey = rig.eyeY;
  const eyes = rig.eyes ?? [];
  const back = eyes[0] ?? { x0: ex - 3, x1: ex - 2, y0: ey - 1, y1: ey + 1 };
  const front = eyes[eyes.length - 1] ?? { x0: ex + 2, x1: ex + 3, y0: ey - 1, y1: ey + 1 };
  // Soft rosy halo (3x2) with a deeper 2x1 core under each eye, a shine on the near cheek.
  const cheeks: Array<[number, number]> = [[front.x1, front.y1 + 1]];
  if (eyes.length !== 1) cheeks.unshift([back.x0 - 1, back.y1 + 1]);
  for (const [cx, cy] of cheeks) {
    ctx.fillStyle = 'rgba(255, 128, 156, 0.34)';
    ctx.fillRect(cx - 1, cy, 4, 2);
    ctx.fillStyle = 'rgba(255, 104, 138, 0.8)';
    ctx.fillRect(cx, cy, 2, 1);
  }
  ctx.fillStyle = 'rgba(255, 238, 242, 0.9)';
  ctx.fillRect(front.x1 + 1, front.y1 + 1, 1, 1);

  // Tiny floating heart glint just in front of the face (5x5 with a 1px outline).
  const bob = reducedMotion ? 0 : Math.round(Math.sin(time * 2.4) * 0.6);
  blitPixelMap(ctx, ['.o.o.', 'oHoHo', 'oHHho', '.oHo.', '..o..'], HEART_PAL, front.x1 + 3, front.y0 - 6 + bob);

  // Twinkling 4-point star above the back eye.
  const tw = reducedMotion ? 0 : Math.floor(time * 3.2) % 3;
  const sx = back.x0 - 3;
  const sy = back.y0 - 4;
  ctx.fillStyle = '#fff6d8';
  ctx.fillRect(sx, sy, 1, 1);
  if (tw !== 2) {
    ctx.fillStyle = tw === 0 ? 'rgba(255, 236, 170, 0.95)' : 'rgba(255, 214, 230, 0.85)';
    ctx.fillRect(sx - 1, sy, 1, 1);
    ctx.fillRect(sx + 1, sy, 1, 1);
    ctx.fillRect(sx, sy - 1, 1, 1);
    ctx.fillRect(sx, sy + 1, 1, 1);
  }
}

const HEART_PAL: PixelPalette = { o: '#7a2440', H: '#ff7f9f', h: '#ffd1dc' };

function drawAccessory(
  ctx: CanvasRenderingContext2D,
  acc: AccessoryStyle,
  rig: GearRig,
  time = 0,
  reducedMotion = true,
): void {
  if (acc === 'none') return;
  const ex = rig.eyeX;
  const ey = rig.eyeY;
  // Face gear only shows from the front.
  const faceVisible = !rig.back;

  if (acc === 'glasses') {
    if (!faceVisible) return;
    if (!rig.human && rig.eyes?.length) {
      drawAnimalSpecs(ctx, rig.eyes, false);
      return;
    }
    ctx.fillStyle = '#d8b46e';
    ctx.fillRect(ex - 4, ey - 1, 4, 3);
    ctx.fillRect(ex + 1, ey - 1, 4, 3);
    ctx.fillRect(ex, ey, 1, 1);
    ctx.fillStyle = 'rgba(205, 232, 255, 0.55)';
    ctx.fillRect(ex - 3, ey, 2, 1);
    ctx.fillRect(ex + 2, ey, 2, 1);
    return;
  }

  if (acc === 'shades') {
    if (!faceVisible) return;
    if (!rig.human && rig.eyes?.length) {
      drawAnimalSpecs(ctx, rig.eyes, true);
      return;
    }
    ctx.fillStyle = '#11141c';
    ctx.fillRect(ex - 4, ey - 1, 9, 3);
    ctx.fillStyle = '#7ea6cc';
    ctx.fillRect(ex - 3, ey, 1, 1);
    ctx.fillRect(ex + 2, ey, 1, 1);
    return;
  }

  if (acc === 'blush') {
    if (!faceVisible) return;
    if (!rig.human) {
      drawAnimalBlushSparkle(ctx, rig, time, reducedMotion);
      return;
    }
    ctx.fillStyle = 'rgba(238, 122, 128, 0.72)';
    ctx.fillRect(ex - 4, ey + 2, 2, 1);
    ctx.fillRect(ex + 3, ey + 2, 2, 1);
    return;
  }

  if (acc === 'headphones' && rig.human) {
    // Over-ear: a light band over the crown of the hair, straps down to cups at ear level.
    const hw = brimHalf(rig, 5, 7);
    const hx = rig.headX;
    const top = rig.headY + 1;
    const cupY = Math.max(top + 4, rig.eyeY - 2);
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(hx - hw - 1, top - 1, hw * 2 + 2, 3);
    ctx.fillRect(hx - hw - 2, top, 3, cupY - top);
    ctx.fillRect(hx + hw - 1, top, 3, cupY - top);
    ctx.fillRect(hx - hw - 3, cupY, 5, 7);
    ctx.fillRect(hx + hw - 2, cupY, 5, 7);
    ctx.fillStyle = '#a3afc6';
    ctx.fillRect(hx - hw, top, hw * 2, 1);
    ctx.fillRect(hx - hw - 1, top + 1, 1, cupY - top - 1);
    ctx.fillRect(hx + hw, top + 1, 1, cupY - top - 1);
    ctx.fillStyle = '#e4aa4e';
    ctx.fillRect(hx - hw - 2, cupY + 1, 3, 5);
    ctx.fillRect(hx + hw - 1, cupY + 1, 3, 5);
    ctx.fillStyle = '#ffd88e';
    ctx.fillRect(hx + hw - 1, cupY + 1, 1, 2);
    ctx.fillRect(hx - hw - 2, cupY + 1, 1, 2);
    return;
  }

  if (acc === 'headphones' && rig.eyes?.length) {
    drawAnimalCups(ctx, rig, 'headphones');
    return;
  }

  if (acc === 'headphones') {
    const hw = brimHalf(rig, 5, 7);
    const hy = rig.headY;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(rig.headX - hw, hy + 1, hw * 2, 2);
    ctx.fillRect(rig.headX - hw - 1, hy + 4, 3, 5);
    ctx.fillRect(rig.headX + hw - 2, hy + 4, 3, 5);
    ctx.fillStyle = '#e4aa4e';
    ctx.fillRect(rig.headX - hw, hy + 5, 2, 3);
    ctx.fillRect(rig.headX + hw - 1, hy + 5, 2, 3);
    return;
  }

  if (acc === 'backpack') {
    drawBackpack(ctx, rig);
    return;
  }

  if (acc === 'cane') {
    drawCane(ctx, rig);
    return;
  }

  if (acc === 'flower') {
    drawCamellia(ctx, rig);
  }
}

// ---------------------------------------------------------------------------
// 10 Carry Props (umbrella, coffee, lantern, pizza, mandarin, sparkler, boba, chrysanthemum, zongzi)
// ---------------------------------------------------------------------------

function drawUmbrellaCanopy(
  ctx: CanvasRenderingContext2D,
  rig: GearRig,
  coat: CoatColor,
  time: number,
  reducedMotion: boolean,
): void {
  const sway = reducedMotion ? 0 : Math.round(Math.sin(time * 2.2) * 0.6);
  const cx = (rig.mini ? 3 : 4) + sway;
  const topY = rig.mini ? rig.headY - 17 : rig.topY - 4;
  const shaftLen = rig.mini ? 17 : Math.max(20, rig.handY - topY - 7);
  const pal = coatRgb(coat);
  const c1 = rgbStr(pal, 1.05);
  const c2 = rgbStr(pal, 0.72);

  ctx.fillStyle = '#1a1e28';
  ctx.fillRect(cx, topY + 8, 1, shaftLen);
  ctx.fillStyle = '#c8a66e';
  ctx.fillRect(cx, topY + 7 + shaftLen, 2, 2);

  if (rig.mini) {
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(cx - 12, topY + 6, 25, 3);
    ctx.fillRect(cx - 10, topY + 3, 21, 4);
    ctx.fillRect(cx - 6, topY + 1, 13, 3);
    ctx.fillStyle = c2;
    ctx.fillRect(cx - 11, topY + 6, 23, 2);
    ctx.fillStyle = c1;
    ctx.fillRect(cx - 9, topY + 4, 19, 3);
    ctx.fillRect(cx - 5, topY + 2, 11, 2);
    ctx.fillStyle = 'rgba(236, 244, 255, 0.8)';
    ctx.fillRect(cx - 6, topY + 2, 5, 1);
    return;
  }

  ctx.fillStyle = OUTLINE;
  ctx.fillRect(cx - 17, topY + 9, 35, 3);
  ctx.fillRect(cx - 15, topY + 6, 31, 4);
  ctx.fillRect(cx - 11, topY + 3, 23, 4);
  ctx.fillRect(cx - 6, topY + 1, 13, 3);
  ctx.fillRect(cx - 1, topY - 1, 3, 2);
  ctx.fillStyle = c2;
  ctx.fillRect(cx - 16, topY + 9, 33, 2);
  ctx.fillRect(cx - 14, topY + 6, 29, 3);
  ctx.fillStyle = c1;
  ctx.fillRect(cx - 10, topY + 4, 21, 5);
  ctx.fillRect(cx - 5, topY + 2, 11, 3);
  ctx.fillStyle = 'rgba(232, 240, 252, 0.78)';
  ctx.fillRect(cx - 8, topY + 2, 7, 1);
  ctx.fillRect(cx + 2, topY + 3, 6, 1);
}

/** Taro-brown boba milk tea: domed lid, striped straw, tea gradient and black pearls. */
function drawBoba(ctx: CanvasRenderingContext2D, hx: number, hy: number): void {
  const x = hx - 2;
  const y = hy - 4;
  // Straw (angled up out of the dome)
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x + 3, y - 4, 3, 3);
  ctx.fillRect(x + 4, y - 6, 3, 3);
  ctx.fillStyle = '#e8565a';
  ctx.fillRect(x + 4, y - 3, 1, 2);
  ctx.fillRect(x + 5, y - 5, 1, 2);
  // Cup body + dome lid outline
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x - 1, y - 2, 8, 2);
  ctx.fillRect(x - 1, y, 8, 9);
  ctx.fillRect(x, y + 9, 6, 1);
  // Clear dome lid
  ctx.fillStyle = '#e8f2f8';
  ctx.fillRect(x, y - 1, 6, 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + 1, y - 1, 2, 1);
  // Lid seal band
  ctx.fillStyle = '#f4ead6';
  ctx.fillRect(x, y, 6, 1);
  // Milk tea
  ctx.fillStyle = '#d9b48a';
  ctx.fillRect(x, y + 1, 6, 4);
  ctx.fillStyle = '#e8c9a2';
  ctx.fillRect(x, y + 1, 2, 3);
  // Pearls settled at the bottom
  ctx.fillStyle = '#c49a70';
  ctx.fillRect(x, y + 5, 6, 3);
  ctx.fillStyle = '#2a1c18';
  ctx.fillRect(x, y + 6, 1, 1);
  ctx.fillRect(x + 2, y + 7, 1, 1);
  ctx.fillRect(x + 4, y + 6, 1, 1);
  ctx.fillRect(x + 1, y + 8, 1, 1);
  ctx.fillRect(x + 3, y + 8, 1, 1);
  ctx.fillRect(x + 5, y + 8, 1, 1);
  ctx.fillStyle = '#5a4034';
  ctx.fillRect(x + 2, y + 7, 1, 1);
}

// White chrysanthemum (白菊花) + warm bamboo-leaf zongzi (热粽子): quiet, tender props.
const CHRYS_W = '#f6f2e8';
const CHRYS_M = '#e2dcd0';
const CHRYS_S = '#c9c2b6';
const CHRYS_CORE = '#ebd07a';
const CHRYS_CORE_DK = '#c9a650';
const JADE_STEM = '#2f5a3e';
const JADE_LEAF = '#4f8a5a';
const JADE_LEAF_HI = '#74b07a';

/**
 * A layered white chrysanthemum bloom centered on (cx, cy) (half-pixel aware): radiating
 * ivory petals alternating two tones, shaded lower-right, a scalloped petal-tip silhouette
 * with a crisp 1px outline, and a pale-gold heart.
 */
function drawChrysanthemumBloom(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  const x0 = Math.floor(cx - rx - 1);
  const x1 = Math.ceil(cx + rx + 1);
  const y0 = Math.floor(cy - ry - 1);
  const y1 = Math.ceil(cy + ry + 1);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const inside = new Uint8Array(w * h);
  const at = (x: number, y: number) => (x < x0 || x > x1 || y < y0 || y > y1 ? 0 : inside[(y - y0) * w + (x - x0)]);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      const ang = Math.atan2(dy, dx);
      const lim = 1 + 0.16 * Math.cos(ang * 9);
      if (dx * dx + dy * dy <= lim * lim * 0.86) inside[(y - y0) * w + (x - x0)] = 1;
    }
  }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (at(x, y)) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        const r = Math.sqrt(dx * dx + dy * dy);
        const ang = Math.atan2(dy, dx);
        const petal = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 12) % 2 === 0;
        const shade = dx * 0.7 + dy > 0.55;
        let col = petal ? CHRYS_W : CHRYS_M;
        if (shade) col = petal ? CHRYS_M : CHRYS_S;
        if (r < 0.34) col = CHRYS_CORE;
        if (r < 0.34 && dx + dy > 0.15) col = CHRYS_CORE_DK;
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      } else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) {
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

/** Held white chrysanthemum: the hand grips the slim jade stem, the bloom rises above it. */
function drawChrysanthemum(ctx: CanvasRenderingContext2D, hx: number, hy: number): void {
  const sx = hx + 1;
  // stem with an outline so it reads against dark coats and fur
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(sx - 1, hy - 5, 3, 8);
  ctx.fillStyle = JADE_STEM;
  ctx.fillRect(sx, hy - 5, 1, 7);
  // two tiny leaves
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(sx - 3, hy - 4, 3, 3);
  ctx.fillRect(sx + 1, hy - 2, 3, 3);
  ctx.fillStyle = JADE_LEAF;
  ctx.fillRect(sx - 2, hy - 3, 2, 1);
  ctx.fillRect(sx + 1, hy - 1, 2, 1);
  ctx.fillStyle = JADE_LEAF_HI;
  ctx.fillRect(sx - 2, hy - 3, 1, 1);
  drawChrysanthemumBloom(ctx, sx + 0.5, hy - 8.5, 3.6, 3.1);
}

/**
 * A triangular bamboo-leaf parcel with its apex at (cx, top): `rows` rows widening 1px per side
 * per row, sunlit left half and deeper right half with diagonal leaf veins, tied with cream
 * kitchen twine (a band across and a strand down the middle), crisp outline.
 */
function drawZongziParcel(ctx: CanvasRenderingContext2D, cx: number, top: number, rows: number, bow: boolean): void {
  const band = Math.round(rows * 0.6);
  for (let r = 0; r < rows; r++) {
    const y = top + r;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(cx - r - 1, y, 1, 1);
    ctx.fillRect(cx + r + 1, y, 1, 1);
    if (r === 0) {
      ctx.fillRect(cx, y - 1, 1, 1);
    }
    for (let dx = -r; dx <= r; dx++) {
      let col: string;
      if (dx < 0) col = (r - dx) % 3 === 0 ? '#4b7a4f' : '#6fa069';
      else if (dx > 0) col = (r + dx) % 3 === 0 ? '#2c4a30' : '#355939';
      else col = '#4b7a4f';
      // Twine: a band across; the strand down the middle only on the big close-up parcel.
      if ((bow && dx === 0 && r >= 1) || r === band) col = r === band && dx > 0 ? '#cdbd96' : '#eadcb8';
      ctx.fillStyle = col;
      ctx.fillRect(cx + dx, y, 1, 1);
    }
  }
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(cx - rows, top + rows, rows * 2 + 1, 1);
  if (bow) {
    // tiny twine bow at the apex
    ctx.fillStyle = '#eadcb8';
    ctx.fillRect(cx - 2, top - 2, 2, 1);
    ctx.fillRect(cx + 1, top - 2, 2, 1);
    ctx.fillStyle = '#cdbd96';
    ctx.fillRect(cx - 2, top - 1, 1, 1);
    ctx.fillRect(cx + 2, top - 1, 1, 1);
  }
}

/** Held warm zongzi: parcel resting in the hand with 1-2 slow-rising warm steam pixels. */
function drawZongzi(ctx: CanvasRenderingContext2D, hx: number, hy: number, time: number, reducedMotion: boolean): void {
  const cx = hx + 1;
  const top = hy - 4;
  drawZongziParcel(ctx, cx, top, 5, false);
  // little twine knot at the apex
  ctx.fillStyle = '#eadcb8';
  ctx.fillRect(cx, top, 1, 1);
  if (!reducedMotion) {
    for (let k = 0; k < 2; k++) {
      const rise = (time * 3.2 + k * 2.5) % 5;
      const dx = Math.round(Math.sin(rise * 0.9 + k * 2) * 0.8);
      ctx.fillStyle = `rgba(255, 244, 220, ${(0.7 * (1 - rise / 5)).toFixed(3)})`;
      ctx.fillRect(cx + dx + (k ? 1 : -1), Math.round(top - 2 - rise), 1, 1);
    }
  }
}

function drawCarryProp(
  ctx: CanvasRenderingContext2D,
  assets: PixelAssets,
  carry: CarryItem,
  rig: GearRig,
  coat: CoatColor,
  umbrellaOpen: boolean,
  outdoors: boolean,
  time: number,
  reducedMotion: boolean,
): void {
  if (carry === 'none') return;
  const hx = rig.handX;
  const hy = rig.handY;

  if (carry === 'umbrella') {
    if (umbrellaOpen && outdoors) {
      drawUmbrellaCanopy(ctx, rig, coat, time, reducedMotion);
    }
    return;
  }

  if (carry === 'coffee') {
    if (assets.anthora) {
      ctx.drawImage(assets.anthora, hx - 2, hy - 3, 6, 8);
    } else {
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(hx - 2, hy - 3, 7, 9);
      ctx.fillStyle = '#255aa8';
      ctx.fillRect(hx - 1, hy - 2, 5, 7);
      ctx.fillStyle = '#f4f0e6';
      ctx.fillRect(hx, hy - 1, 3, 2);
    }
    // Tiny warm steam pixel
    if (!reducedMotion) {
      const sy = Math.floor((time * 4) % 4);
      ctx.fillStyle = 'rgba(248, 242, 232, 0.72)';
      ctx.fillRect(hx + (sy % 2), hy - 5 - sy, 1, 1);
    }
    return;
  }

  if (carry === 'lantern') {
    const sway = reducedMotion ? 0 : Math.round(Math.sin(time * 3.0));
    const lx = hx + 2 + sway;
    const ly = hy - 2;
    // Warm golden glow cast into the snowy night!
    drawWarmPixelGlow(ctx, lx + 2, ly + 4, rig.mini ? 18 : 24, 0.34, 'amber');
    // Stick & string
    ctx.fillStyle = '#5a3d28';
    ctx.fillRect(hx - 2, hy - 5, 7, 1);
    ctx.fillStyle = '#e5be6a';
    ctx.fillRect(lx + 1, ly - 2, 1, 3);
    // Red & gold paper lantern body
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(lx - 2, ly + 1, 7, 8);
    ctx.fillStyle = '#e85a38';
    ctx.fillRect(lx - 1, ly + 2, 5, 6);
    ctx.fillStyle = '#ffd67a';
    ctx.fillRect(lx, ly + 3, 3, 4);
    ctx.fillStyle = '#e5be6a';
    ctx.fillRect(lx, ly + 1, 3, 1);
    ctx.fillRect(lx, ly + 8, 3, 1);
    ctx.fillRect(lx + 1, ly + 9, 1, 2); // tassel
    return;
  }

  if (carry === 'pizza') {
    // Classic NYC foldable pepperoni slice!
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(hx - 2, hy - 3, 9, 3);
    ctx.fillRect(hx - 1, hy, 7, 2);
    ctx.fillRect(hx, hy + 2, 5, 2);
    ctx.fillRect(hx + 1, hy + 4, 3, 2);
    ctx.fillStyle = '#d49446';
    ctx.fillRect(hx - 1, hy - 2, 7, 2);
    ctx.fillStyle = '#f7cb56';
    ctx.fillRect(hx, hy, 5, 2);
    ctx.fillRect(hx + 1, hy + 2, 3, 2);
    ctx.fillRect(hx + 2, hy + 4, 1, 1);
    ctx.fillStyle = '#c2342c';
    ctx.fillRect(hx + 1, hy, 2, 1);
    ctx.fillRect(hx + 2, hy + 2, 1, 1);
    return;
  }

  if (carry === 'mandarin') {
    if (assets.mandarin) {
      ctx.drawImage(assets.mandarin, hx - 2, hy - 2, 7, 7);
    } else {
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(hx - 2, hy - 2, 7, 6);
      ctx.fillStyle = '#eb7d26';
      ctx.fillRect(hx - 1, hy - 1, 5, 4);
      ctx.fillStyle = '#f9b14e';
      ctx.fillRect(hx, hy - 1, 2, 1);
      ctx.fillStyle = '#529c4c';
      ctx.fillRect(hx + 1, hy - 3, 2, 2);
    }
    return;
  }

  if (carry === 'sparkler') {
    const sx = hx + 2;
    const sy = hy - 7;
    drawWarmPixelGlow(ctx, sx, sy, 16, 0.3, 'amber');
    ctx.fillStyle = '#7e8694';
    ctx.fillRect(hx, hy - 6, 1, 8);
    ctx.fillRect(hx + 1, hy - 7, 1, 2);
    const phase = reducedMotion ? 0 : Math.floor(time * 10) % 2;
    ctx.fillStyle = '#fff5cc';
    ctx.fillRect(sx, sy, 2, 2);
    ctx.fillStyle = '#f8c85c';
    if (phase === 0) {
      ctx.fillRect(sx - 2, sy, 1, 1);
      ctx.fillRect(sx + 3, sy, 1, 1);
      ctx.fillRect(sx, sy - 2, 1, 1);
      ctx.fillRect(sx, sy + 3, 1, 1);
    } else {
      ctx.fillRect(sx - 2, sy - 2, 1, 1);
      ctx.fillRect(sx + 2, sy - 2, 1, 1);
      ctx.fillRect(sx - 2, sy + 2, 1, 1);
      ctx.fillRect(sx + 2, sy + 2, 1, 1);
    }
    return;
  }

  if (carry === 'boba') {
    drawBoba(ctx, hx, hy);
    return;
  }

  if (carry === 'chrysanthemum') {
    drawChrysanthemum(ctx, hx, hy);
    return;
  }

  if (carry === 'zongzi') {
    drawZongzi(ctx, hx, hy, time, reducedMotion);
  }
}

// ---------------------------------------------------------------------------
// Visual Pixel-Art Floating Emote Icons (replaces text speech bubbles!)
// ---------------------------------------------------------------------------

export function drawPixelEmoteBadge(
  ctx: CanvasRenderingContext2D,
  emote: EmoteKey,
  cx: number,
  cy: number,
  time: number,
  reducedMotion: boolean,
): void {
  const bob = reducedMotion ? 0 : Math.round(Math.sin(time * 5.2) * 1.4);
  const x = Math.round(cx);
  const y = Math.round(cy + bob);

  // Small crisp lacquer-and-gold square pill (15x14 world px)
  ctx.save();
  ctx.fillStyle = 'rgba(13, 18, 30, 0.9)';
  ctx.fillRect(x - 7, y - 13, 15, 13);
  ctx.fillStyle = 'rgba(238, 199, 126, 0.72)';
  ctx.fillRect(x - 7, y - 13, 15, 1);
  ctx.fillRect(x - 7, y - 1, 15, 1);
  ctx.fillRect(x - 7, y - 13, 1, 13);
  ctx.fillRect(x + 7, y - 13, 1, 13);
  // Tiny pointer pixel below badge
  ctx.fillStyle = 'rgba(238, 199, 126, 0.72)';
  ctx.fillRect(x, y, 1, 1);

  if (emote === 'nod') {
    // Glowing warm pixel heart
    ctx.fillStyle = '#ee6d66';
    ctx.fillRect(x - 3, y - 10, 3, 3);
    ctx.fillRect(x + 1, y - 10, 3, 3);
    ctx.fillRect(x - 2, y - 8, 5, 2);
    ctx.fillRect(x - 1, y - 6, 3, 2);
    ctx.fillRect(x, y - 4, 1, 1);
    ctx.fillStyle = '#ffb8aa';
    ctx.fillRect(x - 2, y - 9, 1, 1);
  } else if (emote === 'wave') {
    // Warm sparkling wave / star
    ctx.fillStyle = '#f8d278';
    ctx.fillRect(x, y - 11, 1, 9);
    ctx.fillRect(x - 4, y - 7, 9, 1);
    ctx.fillStyle = '#fff5d4';
    ctx.fillRect(x - 1, y - 8, 3, 3);
    ctx.fillStyle = '#e8aa4c';
    ctx.fillRect(x - 3, y - 10, 1, 1);
    ctx.fillRect(x + 3, y - 10, 1, 1);
    ctx.fillRect(x - 3, y - 4, 1, 1);
    ctx.fillRect(x + 3, y - 4, 1, 1);
  } else if (emote === 'cold') {
    // Tiny steaming noodle bowl!
    ctx.fillStyle = '#f4ebd8';
    ctx.fillRect(x - 4, y - 6, 9, 2);
    ctx.fillRect(x - 3, y - 4, 7, 2);
    ctx.fillStyle = '#d9783a';
    ctx.fillRect(x - 3, y - 7, 7, 1);
    // Rising steam wisps
    ctx.fillStyle = '#f8dfaa';
    ctx.fillRect(x - 2, y - 10, 1, 2);
    ctx.fillRect(x, y - 11, 1, 3);
    ctx.fillRect(x + 2, y - 10, 1, 2);
  } else if (emote === 'safe') {
    // Cozy warm glowing lantern / home window light
    ctx.fillStyle = '#e85a38';
    ctx.fillRect(x - 2, y - 10, 5, 6);
    ctx.fillStyle = '#ffdf88';
    ctx.fillRect(x - 1, y - 9, 3, 4);
    ctx.fillStyle = '#e8c46e';
    ctx.fillRect(x - 1, y - 11, 3, 1);
    ctx.fillRect(x - 1, y - 4, 3, 1);
    ctx.fillRect(x, y - 3, 1, 1);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Main World Neighbor Draw Entry Point
// ---------------------------------------------------------------------------

export interface DrawNeighborOptions {
  x: number;
  y: number;
  dir: IsoDir;
  moving: boolean;
  animTime: number;
  avatar: AvatarConfig;
  isSelf?: boolean;
  isGhost?: boolean;
  umbrellaOpen?: boolean;
  emote?: EmoteKey | null;
  coldAir?: boolean;
  reducedMotion?: boolean;
  time: number;
  /** Studio portraits: no ground shadow, breath or emote. */
  portrait?: boolean;
}

export function drawNeighborAvatar(
  ctx: CanvasRenderingContext2D,
  assets: PixelAssets,
  opt: DrawNeighborOptions,
): void {
  const rx = Math.round(opt.x);
  const ry = Math.round(opt.y);
  const avatar = opt.avatar;
  const species: Species = avatar.species || 'human';
  const animal = isAnimal(species);
  const facingRight = opt.dir === 'SE' || opt.dir === 'NE';
  const backView = !opt.portrait && (opt.dir === 'NE' || opt.dir === 'NW');
  const step = opt.moving ? Math.floor(opt.animTime * 9) % 4 : 0;
  const reduced = Boolean(opt.reducedMotion);
  const alpha = opt.isGhost ? 0.88 : 1;

  // Resolve the fitted gear rig before drawing, so a backpack can sit behind the body.
  const rig: GearRig = animal ? animalGearRig(species, backView) : humanGearRig(assets, opt);

  ctx.save();
  ctx.globalAlpha = alpha;

  if (!opt.portrait) {
    // Ground shadow + subtle golden self ring
    drawPixelShadow(ctx, rx, ry - 1, rig.shadowRx, 4, opt.isGhost ? 0.28 : 0.38);
    if (opt.isSelf) {
      ctx.strokeStyle = 'rgba(246, 206, 130, 0.56)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(rx, ry - 1, rig.shadowRx + 1, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const breatheY =
    !opt.portrait && !opt.moving && !reduced && Math.sin(opt.time * 2.1 + rx * 0.1) > 0.68 ? -1 : 0;

  // Draw character & fitted gear in local space (flipped horizontally when facing left!)
  ctx.save();
  ctx.translate(rx, ry + breatheY);

  const backpackBehind = avatar.accessory === 'backpack' && !backView;
  const caneBehind = avatar.accessory === 'cane' && backView;
  const carryBehind = animal && backView && avatar.carry !== 'none' && avatar.carry !== 'umbrella';
  if (backpackBehind || caneBehind || carryBehind) {
    ctx.save();
    if (!facingRight) ctx.scale(-1, 1);
    if (backpackBehind || caneBehind) drawAccessory(ctx, avatar.accessory, rig);
    if (carryBehind) {
      drawCarryProp(
        ctx,
        assets,
        avatar.carry,
        rig,
        avatar.coat,
        Boolean(opt.umbrellaOpen),
        Boolean(opt.coldAir),
        opt.time,
        reduced,
      );
    }
    ctx.restore();
  }

  if (animal) {
    ctx.save();
    if (!facingRight) ctx.scale(-1, 1);
    drawAnimalSprite(ctx, species, avatar.coat, avatar.scarf, step, opt.moving, opt.time, reduced, backView);
    ctx.restore();
  } else {
    drawHumanBody(ctx, assets, opt);
    if (backpackBehind) {
      // Shoulder strap across the front so the pack reads from the camera side too.
      ctx.save();
      if (!facingRight) ctx.scale(-1, 1);
      const len = Math.max(4, Math.round(7 * rig.scale));
      const sy = rig.neckY + Math.round(5 * rig.scale);
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(rig.neckX - 5, sy, 3, len);
      ctx.fillStyle = '#d66054';
      ctx.fillRect(rig.neckX - 4, sy, 1, len - 1);
      ctx.restore();
    }
  }

  // Headwear, front accessories & carry props (mirrored cleanly with facing!)
  ctx.save();
  if (!facingRight) ctx.scale(-1, 1);
  // Animal blush sparkles are drawn after the hat so the heart and star are never covered (front view only).
  const lateBlush = animal && !backView && avatar.accessory === 'blush';
  if (avatar.accessory && avatar.accessory !== 'none' && !backpackBehind && !caneBehind && !lateBlush) {
    drawAccessory(ctx, avatar.accessory, rig, opt.time, reduced);
  }
  drawHeadwear(ctx, assets, avatar.hat, rig, avatar.coat, opt.time, reduced, avatar.scarf);
  if (lateBlush) drawAccessory(ctx, 'blush', rig, opt.time, reduced);
  if (!carryBehind) {
    drawCarryProp(
      ctx,
      assets,
      avatar.carry,
      rig,
      avatar.coat,
      Boolean(opt.umbrellaOpen),
      Boolean(opt.coldAir),
      opt.time,
      reduced,
    );
  }
  ctx.restore();

  ctx.restore();

  // Winter breath outdoors
  if (opt.coldAir && !opt.portrait && !backView) {
    drawPixelBreath(
      ctx,
      rx + (facingRight ? rig.eyeX + 4 : -(rig.eyeX + 4)),
      ry + rig.eyeY + 2 + breatheY,
      facingRight ? 1 : -1,
      opt.time + (rx % 7) * 0.3,
      reduced,
    );
  }

  // Floating pixel-art emote badge (no text!)
  if (opt.emote && !opt.portrait) {
    const up = Boolean(opt.coldAir && avatar.carry === 'umbrella' && opt.umbrellaOpen);
    const ey = ry - speciesEmoteOffset(species, up, avatar) + breatheY;
    drawPixelEmoteBadge(ctx, opt.emote, rx, ey, opt.time, reduced);
  }

  ctx.restore();
}

function humanDrawOptions(opt: DrawNeighborOptions): DrawHumanOptions {
  const dir: IsoDir = opt.portrait ? (opt.dir === 'NW' || opt.dir === 'SW' ? 'SW' : 'SE') : opt.dir;
  return {
    x: 0,
    y: 0,
    dir,
    moving: opt.moving,
    animTime: opt.animTime,
    avatar: opt.avatar,
    reducedMotion: Boolean(opt.reducedMotion),
    time: opt.time,
  };
}

/** Fitted human gear rig for this frame (tracks build scale, walk bob, elder nod, hair seat). */
function humanGearRig(assets: PixelAssets, opt: DrawNeighborOptions): GearRig {
  const r = getHumanRig(assets, humanDrawOptions(opt));
  return { ...r, human: true, back: !r.facingFront };
}

function drawHumanBody(ctx: CanvasRenderingContext2D, assets: PixelAssets, opt: DrawNeighborOptions): void {
  drawHumanSprite(ctx, assets, humanDrawOptions(opt));
}

// ---------------------------------------------------------------------------
// Live Registration Preview & Crisp Pixel Tile Icon Renderers
// ---------------------------------------------------------------------------

/** Draw a crisp zoomed live preview of the player's human or animal avatar. */
export function renderAvatarPreview(
  canvas: HTMLCanvasElement,
  assets: PixelAssets,
  avatar: AvatarConfig,
  time: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);

  const animal = isAnimal(avatar.species);
  const bw = animal ? 44 : 64;
  const bh = animal ? 50 : 84;
  const buf = document.createElement('canvas');
  buf.width = bw;
  buf.height = bh;
  const bctx = buf.getContext('2d');
  if (!bctx) return;
  bctx.imageSmoothingEnabled = false;

  const footY = animal ? 45 : 76;
  const grd = bctx.createRadialGradient(bw / 2, footY, 2, bw / 2, footY, animal ? 20 : 26);
  grd.addColorStop(0, 'rgba(243, 189, 105, 0.34)');
  grd.addColorStop(1, 'rgba(243, 189, 105, 0)');
  bctx.fillStyle = grd;
  bctx.fillRect(0, footY - 18, bw, 28);

  drawNeighborAvatar(bctx, assets, {
    // Animals sit 3px left of center: fluffy tails reach x-17, a swaying lantern reaches x+23.
    x: animal ? bw / 2 - 3 : bw / 2,
    y: footY,
    dir: 'SE',
    moving: true,
    animTime: time,
    avatar,
    umbrellaOpen: avatar.carry === 'umbrella',
    time,
    coldAir: true,
    reducedMotion: time === 0,
  });

  const scale = Math.max(1, Math.floor(Math.min(w / bw, h / bh)));
  const dw = bw * scale;
  const dh = bh * scale;
  ctx.drawImage(buf, Math.floor((w - dw) / 2), Math.floor((h - dh) / 2), dw, dh);
}

/** Opaque-pixel bounding box of a small canvas buffer, or null when empty. */
function alphaBounds(c: HTMLCanvasElement): { x: number; y: number; w: number; h: number } | null {
  const g = c.getContext('2d');
  if (!g) return null;
  const { data } = g.getImageData(0, 0, c.width, c.height);
  let minX = c.width;
  let minY = c.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (data[(y * c.width + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Render a crisp pixel portrait for species tiles and the dinner companion strip. The figure
 * is framed by its own silhouette at the largest integer scale that fits; when a tall figure
 * (a human in a small chip) cannot fit whole at 1x, it is cropped to head and shoulders.
 */
export function renderSpeciesPortrait(
  canvas: HTMLCanvasElement,
  assets: PixelAssets,
  species: Species,
  coat: CoatColor = 'natural',
  avatarOverride?: AvatarConfig,
  maxScale = Infinity,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const av: AvatarConfig = avatarOverride ?? {
    species,
    skin: 'warm',
    hair: 'short',
    hairColor: 'ink',
    facialHair: 'none',
    build: 'adult',
    outfit: 'coat',
    coat: species === 'human' && coat === 'natural' ? 'pine' : coat,
    scarf: species === 'human' ? 'gold' : 'red',
    hat: 'none',
    accessory: 'none',
    carry: 'none',
  };

  const B = 80;
  const footY = 72;
  const buf = document.createElement('canvas');
  buf.width = B;
  buf.height = B;
  const bctx = buf.getContext('2d', { willReadFrequently: true });
  if (!bctx) return;
  bctx.imageSmoothingEnabled = false;

  drawNeighborAvatar(bctx, assets, {
    x: B / 2,
    y: footY,
    dir: 'SE',
    moving: false,
    animTime: 0,
    avatar: av,
    umbrellaOpen: false,
    coldAir: false,
    time: 0,
    reducedMotion: true,
    portrait: true,
  });

  let box = alphaBounds(buf);
  if (!box && isAnimal(av.species)) {
    const b = getAnimalBounds(av.species, av.scarf);
    box = { x: B / 2 + b.minX, y: footY + b.minY, w: b.maxX - b.minX + 1, h: b.maxY - b.minY + 1 };
  }
  if (!box) return;

  const cw = canvas.width;
  const ch = canvas.height;
  // maxScale keeps a grid of portraits at one consistent pixel size.
  const scale = Math.max(1, Math.min(maxScale, Math.floor(Math.min(cw / box.w, ch / box.h))));
  // Crop to what fits at this scale (head-first for tall figures, centered horizontally).
  const sw = Math.min(box.w, Math.floor(cw / scale));
  const sh = Math.min(box.h, Math.floor(ch / scale));
  const sx = box.x + Math.floor((box.w - sw) / 2);
  const sy = box.y;
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(buf, sx, sy, sw, sh, Math.floor((cw - dw) / 2), Math.floor((ch - dh) / 2), dw, dh);
}

/** Render a crisp 2x pixel icon for any Hat, Accessory, or Carry option button! */
export function renderItemIcon(
  canvas: HTMLCanvasElement,
  assets: PixelAssets,
  kind: 'hat' | 'accessory' | 'carry',
  value: string,
  coat: CoatColor,
  scarf: ScarfColor = 'none',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const B = 18;
  const buf = document.createElement('canvas');
  buf.width = B;
  buf.height = B;
  const bctx = buf.getContext('2d');
  if (!bctx) return;
  bctx.imageSmoothingEnabled = false;

  const tileRig = (over: Partial<GearRig>): GearRig => ({
    headX: 9,
    headY: 9,
    eyeX: 9,
    eyeY: 9,
    neckX: 9,
    neckY: 13,
    backX: 6,
    backY: 8,
    handX: 9,
    handY: 9,
    topY: 2,
    mini: true,
    shadowRx: 6,
    scale: 1,
    human: false,
    back: false,
    ...over,
  });

  if (value === 'none') {
    bctx.fillStyle = 'rgba(244, 235, 216, 0.45)';
    bctx.fillRect(6, 3, 6, 1);
    bctx.fillRect(6, 14, 6, 1);
    bctx.fillRect(3, 6, 1, 6);
    bctx.fillRect(14, 6, 1, 6);
    bctx.fillRect(4, 4, 2, 2);
    bctx.fillRect(12, 4, 2, 2);
    bctx.fillRect(4, 12, 2, 2);
    bctx.fillRect(12, 12, 2, 2);
    for (let i = 0; i < 8; i++) bctx.fillRect(5 + i, 12 - i, 1, 1);
  } else if (kind === 'hat') {
    if (value === 'earmuffs') {
      // Crisp bright winter headband arc + fluffy cream ear pads
      bctx.fillStyle = '#9aa8c4';
      bctx.fillRect(5, 4, 8, 1);
      bctx.fillRect(4, 5, 1, 4);
      bctx.fillRect(13, 5, 1, 4);
      bctx.fillStyle = '#f4e8d2';
      bctx.fillRect(3, 8, 3, 5);
      bctx.fillRect(12, 8, 3, 5);
      bctx.fillStyle = '#ffffff';
      bctx.fillRect(4, 9, 1, 2);
      bctx.fillRect(13, 9, 1, 2);
    } else if (value === 'beret') {
      blitPixelMap(bctx, BERET_ICON, BERET_PAL, 0, 5);
    } else if (value === 'ushanka') {
      blitPixelMap(bctx, USHANKA_ICON, USHANKA_PAL, 1, 4);
    } else if (value === 'turban') {
      blitPixelMap(bctx, TURBAN_FULL, turbanPalette(coat, scarf), 1, 4);
    } else if (value === 'kippah') {
      // Close-up of the knit cap: dome, woven border, tiny stitch pattern.
      bctx.fillStyle = OUTLINE;
      bctx.fillRect(4, 7, 10, 5);
      bctx.fillRect(5, 6, 8, 1);
      bctx.fillRect(6, 5, 6, 1);
      bctx.fillStyle = '#2c3f76';
      bctx.fillRect(5, 7, 8, 3);
      bctx.fillRect(6, 6, 6, 1);
      bctx.fillStyle = '#4a64a8';
      bctx.fillRect(7, 6, 3, 1);
      bctx.fillRect(6, 8, 1, 1);
      bctx.fillRect(9, 8, 1, 1);
      bctx.fillRect(11, 8, 1, 1);
      bctx.fillStyle = '#eadfc4';
      bctx.fillRect(5, 10, 8, 1);
      bctx.fillStyle = '#c9a85a';
      bctx.fillRect(6, 10, 1, 1);
      bctx.fillRect(9, 10, 1, 1);
      bctx.fillRect(12, 10, 1, 1);
    } else {
      drawHeadwear(
        bctx,
        assets,
        value as HatStyle,
        tileRig({ headY: value === 'halo' ? 12 : 9 }),
        coat,
        0,
        true,
      );
    }
  } else if (kind === 'accessory') {
    if (value === 'glasses') {
      bctx.fillStyle = '#e5be6e';
      bctx.fillRect(2, 6, 6, 5);
      bctx.fillRect(10, 6, 6, 5);
      bctx.fillRect(8, 8, 2, 1);
      bctx.fillStyle = '#8cc2eb';
      bctx.fillRect(3, 7, 4, 3);
      bctx.fillRect(11, 7, 4, 3);
      bctx.fillStyle = '#e6f5ff';
      bctx.fillRect(3, 7, 1, 1);
      bctx.fillRect(11, 7, 1, 1);
    } else if (value === 'shades') {
      bctx.fillStyle = '#8b99b4';
      bctx.fillRect(2, 6, 14, 1);
      bctx.fillRect(2, 7, 6, 5);
      bctx.fillRect(10, 7, 6, 5);
      bctx.fillStyle = '#181e2c';
      bctx.fillRect(3, 7, 4, 4);
      bctx.fillRect(11, 7, 4, 4);
      bctx.fillStyle = '#8ec8f8';
      bctx.fillRect(3, 8, 2, 1);
      bctx.fillRect(11, 8, 2, 1);
    } else if (value === 'blush') {
      bctx.fillStyle = '#ecc29c';
      bctx.fillRect(4, 5, 10, 8);
      bctx.fillStyle = '#1a1e28';
      bctx.fillRect(6, 7, 1, 2);
      bctx.fillRect(11, 7, 1, 2);
      bctx.fillStyle = '#ee747c';
      bctx.fillRect(4, 10, 3, 2);
      bctx.fillRect(11, 10, 3, 2);
      bctx.fillStyle = '#ffe2e6';
      bctx.fillRect(11, 10, 1, 1);
      // Heart glint + twinkle star: the blush now sparkles on animals too.
      blitPixelMap(bctx, ['.o.o.', 'oHoHo', 'oHHho', '.oHo.', '..o..'], HEART_PAL, 13, 1);
      bctx.fillStyle = '#fff6d8';
      bctx.fillRect(2, 2, 1, 3);
      bctx.fillRect(1, 3, 3, 1);
    } else if (value === 'headphones') {
      bctx.fillStyle = '#a5b2cc';
      bctx.fillRect(5, 3, 8, 2);
      bctx.fillRect(4, 5, 2, 4);
      bctx.fillRect(12, 5, 2, 4);
      bctx.fillStyle = '#e6ac4c';
      bctx.fillRect(3, 8, 3, 6);
      bctx.fillRect(12, 8, 3, 6);
      bctx.fillStyle = '#ffdf9a';
      bctx.fillRect(4, 9, 1, 3);
      bctx.fillRect(13, 9, 1, 3);
    } else if (value === 'backpack') {
      bctx.fillStyle = OUTLINE;
      bctx.fillRect(4, 3, 10, 12);
      bctx.fillStyle = '#b9433b';
      bctx.fillRect(5, 4, 8, 10);
      bctx.fillStyle = '#d96356';
      bctx.fillRect(6, 5, 6, 4);
      bctx.fillStyle = '#e8c474';
      bctx.fillRect(6, 9, 6, 1);
      bctx.fillRect(8, 10, 2, 2);
    } else if (value === 'cane') {
      // Crook-handled wooden walking stick, drawn diagonally across the tile.
      bctx.fillStyle = OUTLINE;
      bctx.fillRect(5, 2, 6, 3);
      bctx.fillRect(5, 4, 3, 3);
      bctx.fillRect(9, 4, 3, 13);
      bctx.fillStyle = '#8a5a34';
      bctx.fillRect(6, 3, 4, 1);
      bctx.fillRect(6, 4, 1, 2);
      bctx.fillRect(10, 4, 1, 12);
      bctx.fillStyle = '#c48e5a';
      bctx.fillRect(7, 3, 2, 1);
      bctx.fillRect(10, 5, 1, 4);
      bctx.fillStyle = '#2a2e38';
      bctx.fillRect(10, 15, 1, 1);
    } else if (value === 'flower') {
      // Winter camellia: five layered red petals, gold stamen, two leaves.
      bctx.fillStyle = OUTLINE;
      bctx.fillRect(4, 3, 9, 10);
      bctx.fillRect(3, 5, 11, 6);
      bctx.fillRect(11, 11, 5, 4);
      bctx.fillStyle = '#c8303f';
      bctx.fillRect(5, 4, 7, 8);
      bctx.fillRect(4, 6, 9, 4);
      bctx.fillStyle = '#e8566a';
      bctx.fillRect(5, 4, 3, 3);
      bctx.fillRect(9, 4, 3, 2);
      bctx.fillRect(4, 7, 2, 2);
      bctx.fillStyle = '#f69aa4';
      bctx.fillRect(6, 5, 1, 1);
      bctx.fillRect(10, 4, 1, 1);
      bctx.fillStyle = '#a81f30';
      bctx.fillRect(7, 9, 4, 2);
      bctx.fillStyle = '#ffd36a';
      bctx.fillRect(8, 7, 2, 2);
      bctx.fillStyle = '#fff2b0';
      bctx.fillRect(8, 7, 1, 1);
      bctx.fillStyle = '#3f8a52';
      bctx.fillRect(12, 12, 3, 2);
      bctx.fillStyle = '#6cbf74';
      bctx.fillRect(12, 12, 2, 1);
    }
  } else if (kind === 'carry') {
    if (value === 'umbrella') {
      const pal = coatRgb(coat);
      bctx.fillStyle = '#c8a66e';
      bctx.fillRect(8, 8, 2, 7);
      bctx.fillRect(9, 14, 3, 1);
      bctx.fillStyle = rgbStr(pal, 1.12);
      bctx.fillRect(2, 7, 14, 3);
      bctx.fillRect(4, 5, 10, 2);
      bctx.fillRect(6, 3, 6, 2);
      bctx.fillStyle = 'rgba(240, 246, 255, 0.85)';
      bctx.fillRect(5, 5, 4, 1);
    } else if (value === 'chrysanthemum') {
      // Close-up: big layered bloom, slim jade stem, two leaves.
      bctx.fillStyle = OUTLINE;
      bctx.fillRect(8, 9, 3, 9);
      bctx.fillStyle = JADE_STEM;
      bctx.fillRect(9, 9, 1, 8);
      bctx.fillStyle = OUTLINE;
      bctx.fillRect(4, 11, 5, 3);
      bctx.fillRect(10, 13, 5, 3);
      bctx.fillStyle = JADE_LEAF;
      bctx.fillRect(5, 12, 3, 1);
      bctx.fillRect(11, 14, 3, 1);
      bctx.fillStyle = JADE_LEAF_HI;
      bctx.fillRect(5, 12, 1, 1);
      bctx.fillRect(11, 14, 1, 1);
      drawChrysanthemumBloom(bctx, 9.5, 6, 6, 4.6);
    } else if (value === 'zongzi') {
      // Close-up: tied bamboo-leaf parcel with a twine bow and warm steam.
      drawZongziParcel(bctx, 9, 7, 8, true);
      bctx.fillStyle = 'rgba(255, 244, 220, 0.7)';
      bctx.fillRect(13, 3, 1, 1);
      bctx.fillRect(14, 1, 1, 1);
      bctx.fillStyle = 'rgba(255, 244, 220, 0.45)';
      bctx.fillRect(5, 2, 1, 1);
    } else {
      const hand: Record<string, [number, number]> = {
        lantern: [6, 5],
        sparkler: [7, 12],
        pizza: [6, 8],
        coffee: [8, 7],
        mandarin: [7, 8],
        boba: [8, 9],
      };
      const [hx, hy] = hand[value] ?? [8, 8];
      drawCarryProp(bctx, assets, value as CarryItem, tileRig({ handX: hx, handY: hy }), coat, true, true, 0, true);
    }
  }

  const scale = Math.max(1, Math.floor(Math.min(canvas.width / B, canvas.height / B)));
  const dw = B * scale;
  const dh = B * scale;
  ctx.drawImage(buf, Math.floor((canvas.width - dw) / 2), Math.floor((canvas.height - dh) / 2), dw, dh);
}
