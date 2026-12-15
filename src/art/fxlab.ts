/**
 * fx lab: renders every look-layer effect over every scene backdrop, before (current
 * engine helpers, as gameEngine.ts calls them) vs after (src/art/fx), plus a benchmark
 * and a determinism check. Dev-only page: `npx vite --port 4302`, open /src/art/fxlab.html.
 *
 * Params: scene=subway|street|last_block|building|apartment, t=<seconds>, rm=1 (reduced
 * motion), view=compare|after|before|bench, tr=dither|warm&tt=<0..1>, zones=1 (outline warm zones).
 */
import {
  applySceneGrade,
  createPixelSnow,
  createSnowField,
  drawBreath,
  drawGroundShadow,
  drawLampHalo,
  drawLightCone,
  drawLightPool,
  drawLightReflection,
  drawPixelBreath,
  drawPixelShadow,
  drawPixelSteam,
  drawSnowField,
  drawSpriteReflection,
  drawSteam,
  drawStreetlightCore,
  drawStreetlightPool,
  drawStreetManholeSteam,
  drawTransition,
  drawTwilightVeil,
  drawWarmPixelGlow,
  drawWindowGlow,
  fxSpriteBuildMs,
  drawPixelLamppost,
  mulberry32,
  SCENE_SHADOW_LEAN,
  SCENE_SNOW_EXCLUDE,
  SCENE_WARM_ZONES,
  type SceneGradeId,
  type SnowLight,
  updateAndDrawPixelSnow,
} from './pixelHelpers';

type Scene = 'subway' | 'street' | 'last_block' | 'building' | 'apartment';
const SCENES: Scene[] = ['subway', 'street', 'last_block', 'building', 'apartment'];
const BACKDROP: Record<Scene, string> = {
  subway: 'iso_subway_platform',
  street: 'iso_street',
  last_block: 'iso_last_block',
  building: 'iso_building_entrance',
  apartment: 'iso_apartment',
};
const IMG_NAMES = [...Object.values(BACKDROP), 'cook_coat_walk', 'char_cook_indoor', 'char_santa_beard', 'char_traveler', 'char_partner_seated', 'char_child_seated', 'prop_bowl'];
const imgs: Record<string, HTMLImageElement> = {};

function load(name: string): Promise<void> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      imgs[name] = im;
      res();
    };
    im.onerror = () => rej(new Error(`load ${name}`));
    im.src = `/assets/pixel/${name}.png`;
  });
}

const qs = new URLSearchParams(location.search);
const T = parseFloat(qs.get('t') ?? '1.5');
const RM = qs.get('rm') === '1';

// Engine constants mirrored from gameEngine.ts (read-only reference).
const CORNER_LAMP = { lampX: 488, lampY: 212, poolX: 470, poolY: 306 };
const STREET_LAMPS = [
  { x: 82, y: 199, h: 60 },
  { x: 198, y: 246, h: 60 },
];
const LB_LAMP = { x: 154, y: 218, headX: 137, headY: 117 };
const APT = { window: { x: 378, y: 105, w: 38, h: 75 }, pendant: { x: 362, y: 135 }, table: { x: 359, y: 209 }, stovePot: { x: 341, y: 143 }, bowl: { x: 346, y: 204 } };
const BLD = { stoopLamp: { x: 261, y: 123 }, vestLamp: { x: 458, y: 84 }, vestCenter: { x: 470, y: 220 } };

const snowField = createSnowField(7919);
const windowSnow = createSnowField(31, { density: 0.35, wind: -4 });

/** Jacky coat walk sheet: 64×64 cells, row 0 = SE. Foot ≈ bottom-centre minus 3 px. */
function drawJacky(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, row = 0): void {
  const im = imgs.cook_coat_walk;
  const frame = Math.floor(t * 8) % 8;
  ctx.drawImage(im, frame * 64, row * 64, 64, 64, Math.round(x - 32), Math.round(y - 61), 64, 64);
}
function drawFoot(ctx: CanvasRenderingContext2D, im: HTMLImageElement, x: number, y: number): void {
  ctx.drawImage(im, Math.round(x - im.width / 2), Math.round(y - im.height));
}

// ---------------------------------------------------------------------------
// BEFORE: what the engine draws today (same helpers, same arguments as gameEngine.ts)
// ---------------------------------------------------------------------------
function before(ctx: CanvasRenderingContext2D, s: Scene, t: number): void {
  ctx.drawImage(imgs[BACKDROP[s]], 0, 0);
  const rng = mulberry32(17);
  const snow = createPixelSnow(70, rng);
  // advance the legacy snow deterministically to time t
  const stepSnow = (clip?: { x: number; y: number; w: number; h: number }) => {
    const steps = Math.round(t * 30);
    const off = document.createElement('canvas').getContext('2d')!;
    for (let i = 0; i < steps; i++) updateAndDrawPixelSnow(off, snow, 1 / 30, i / 30, RM, clip, rng);
    updateAndDrawPixelSnow(ctx, snow, 0, t, RM, clip, rng);
  };
  switch (s) {
    case 'subway':
      drawPixelShadow(ctx, 300, 279, 10, 3, 0.38);
      drawJacky(ctx, 300, 280, t);
      break;
    case 'street':
      for (const L of STREET_LAMPS) drawStreetlightPool(ctx, L.x - 6, L.y - L.h + 6, L.x - 12, L.y - 10, 1, 40, t, RM);
      drawStreetlightPool(ctx, CORNER_LAMP.lampX, CORNER_LAMP.lampY, CORNER_LAMP.poolX, CORNER_LAMP.poolY, 1, 60, t, RM);
      drawStreetManholeSteam(ctx, 156, 238, t, RM);
      for (const L of STREET_LAMPS) drawPixelLamppost(ctx, L.x, L.y, L.h, -1);
      drawPixelShadow(ctx, 420, 299, 10, 3, 0.38);
      drawJacky(ctx, 420, 300, t);
      drawPixelBreath(ctx, 425, 254, 1, t, RM);
      stepSnow();
      for (const L of STREET_LAMPS) drawStreetlightCore(ctx, L.x - 6, L.y - L.h + 6, 1, 18, t, RM);
      drawStreetlightCore(ctx, CORNER_LAMP.lampX, CORNER_LAMP.lampY, 1, 24, t, RM);
      break;
    case 'last_block':
      drawStreetlightPool(ctx, LB_LAMP.headX, LB_LAMP.headY, LB_LAMP.x - 4, LB_LAMP.y + 6, 1, 62, t, RM);
      drawWarmPixelGlow(ctx, 517, 206, 34, 0.24, 'amber');
      drawPixelShadow(ctx, 200, 259, 10, 3, 0.38);
      drawJacky(ctx, 200, 260, t);
      drawPixelBreath(ctx, 205, 214, 1, t, RM);
      stepSnow();
      drawStreetlightCore(ctx, LB_LAMP.headX, LB_LAMP.headY, 1, 22, t, RM);
      break;
    case 'building':
      drawWarmPixelGlow(ctx, BLD.vestLamp.x, BLD.vestLamp.y + 6, 96, 0.26, 'amber');
      drawWarmPixelGlow(ctx, BLD.vestCenter.x, BLD.vestCenter.y, 70, 0.16, 'amber');
      drawWarmPixelGlow(ctx, BLD.stoopLamp.x, BLD.stoopLamp.y, 44, 0.22, 'amber');
      drawPixelShadow(ctx, 250, 315, 10, 3, 0.38);
      drawJacky(ctx, 250, 316, t, 2);
      stepSnow();
      break;
    case 'apartment':
      stepSnow(APT.window);
      drawWarmPixelGlow(ctx, APT.pendant.x, APT.pendant.y, 92, 0.24, 'amber');
      drawWarmPixelGlow(ctx, APT.table.x, APT.table.y, 110, 0.24, 'amber');
      drawPixelSteam(ctx, APT.stovePot.x, APT.stovePot.y, t, RM, 0, 1.0);
      drawFoot(ctx, imgs.prop_bowl, APT.bowl.x, APT.bowl.y + 6);
      drawPixelSteam(ctx, APT.bowl.x, APT.bowl.y - 6, t, RM, 0, 0.42);
      drawPixelShadow(ctx, 240, 251, 12, 4, 0.28);
      drawFoot(ctx, imgs.char_cook_indoor, 240, 252);
      break;
  }
}

// ---------------------------------------------------------------------------
// AFTER: the new look layer, in the order the engine should call it
// ---------------------------------------------------------------------------
function after(ctx: CanvasRenderingContext2D, s: Scene, t: number): void {
  ctx.drawImage(imgs[BACKDROP[s]], 0, 0);
  switch (s) {
    case 'subway': {
      // wet tiles: tubes reflected on the platform floor
      drawGroundShadow(ctx, 300, 279, 10, 3, { lean: SCENE_SHADOW_LEAN.subway });
      drawSpriteReflection(ctx, imgs.cook_coat_walk, 300, 278, { sx: (Math.floor(t * 8) % 8) * 64, sy: 0, sw: 64, sh: 61, alpha: 0.16 });
      drawJacky(ctx, 300, 280, t);
      applySceneGrade(ctx, 'subway');
      drawLightReflection(ctx, 300, 236, 26, { tint: 'cold', intensity: 0.5, halfWidth: 4, time: t, reducedMotion: RM });
      drawLightReflection(ctx, 420, 250, 22, { tint: 'cold', intensity: 0.4, halfWidth: 3, time: t, reducedMotion: RM });
      break;
    }
    case 'street': {
      const lamps = STREET_LAMPS.map((L) => ({ hx: L.x - 6, hy: L.y - L.h + 6, px: L.x - 12, py: L.y - 10 }));
      const lights: SnowLight[] = [{ x: CORNER_LAMP.lampX, y: CORNER_LAMP.lampY + 40, r: 60 }, ...lamps.map((l) => ({ x: l.hx, y: l.hy + 26, r: 34 }))];
      const lean = SCENE_SHADOW_LEAN.street;
      drawSnowField(ctx, snowField, t, { layer: 'back', reducedMotion: RM, lights });
      drawGroundShadow(ctx, 420, 299, 10, 3, { lean });
      drawJacky(ctx, 420, 300, t);
      for (const L of STREET_LAMPS) drawPixelLamppost(ctx, L.x, L.y, L.h, -1);
      applySceneGrade(ctx, 'street');
      drawLightCone(ctx, CORNER_LAMP.lampX, CORNER_LAMP.lampY, CORNER_LAMP.poolX, CORNER_LAMP.poolY, 30, { intensity: 1 });
      drawLightPool(ctx, CORNER_LAMP.poolX, CORNER_LAMP.poolY, 60, 25, { tint: 'sodium', intensity: 0.875 });
      drawLightReflection(ctx, CORNER_LAMP.poolX + 4, CORNER_LAMP.poolY - 10, 34, { tint: 'sodium', time: t, reducedMotion: RM });
      for (const l of lamps) {
        drawLightPool(ctx, l.px, l.py, 46, 19, { tint: 'sodium', intensity: 0.75, bands: 5, ditherWidth: 0.75 });
        drawLightReflection(ctx, l.px + 2, l.py - 4, 22, { tint: 'sodium', intensity: 0.8, halfWidth: 2, time: t, reducedMotion: RM });
      }
      drawWindowGlow(ctx, { x: 248, y: 168, w: 56, h: 52 }, { spill: 12, intensity: 0.55 });
      drawWindowGlow(ctx, { x: 352, y: 176, w: 60, h: 50 }, { spill: 12, intensity: 0.55 });
      drawWindowGlow(ctx, { x: 64, y: 100, w: 120, h: 60 }, { spill: 10, intensity: 0.4 });
      drawSteam(ctx, 156, 240, t, { reducedMotion: RM, width: 16, height: 30, density: 4, tint: 'cool', alpha: 0.4, seed: 3, drift: -8 });
      drawBreath(ctx, 425, 254, 1, t, { reducedMotion: RM, rate: 1.35 });
      drawSnowField(ctx, snowField, t, { layer: 'front', reducedMotion: RM, lights });
      drawLampHalo(ctx, CORNER_LAMP.lampX, CORNER_LAMP.lampY, 11);
      for (const l of lamps) drawLampHalo(ctx, l.hx, l.hy, 9);
      break;
    }
    case 'last_block': {
      const lights: SnowLight[] = [{ x: LB_LAMP.headX, y: LB_LAMP.headY + 50, r: 70 }];
      drawSnowField(ctx, snowField, t, { layer: 'back', reducedMotion: RM, lights });
      drawGroundShadow(ctx, 200, 259, 10, 3, { lean: SCENE_SHADOW_LEAN.last_block });
      drawGroundShadow(ctx, 300, 299, 10, 3, { lean: SCENE_SHADOW_LEAN.last_block });
      drawFoot(ctx, imgs.char_santa_beard, 300, 300);
      drawJacky(ctx, 200, 260, t);
      applySceneGrade(ctx, 'last_block');
      drawLightCone(ctx, LB_LAMP.headX, LB_LAMP.headY, LB_LAMP.x - 4, LB_LAMP.y + 6, 34, { intensity: 0.8 });
      drawLightPool(ctx, LB_LAMP.x - 2, LB_LAMP.y + 10, 72, 30, { tint: 'sodium', intensity: 1 });
      drawLightReflection(ctx, LB_LAMP.x - 30, 282, 40, { tint: 'sodium', intensity: 0.7, time: t, reducedMotion: RM }); // on the wet road, not the sidewalk
      drawLightPool(ctx, 517, 228, 30, 12, { tint: 'amber', intensity: 0.6 });
      drawBreath(ctx, 205, 214, 1, t, { reducedMotion: RM, rate: 0.9 });
      drawBreath(ctx, 306, 254, -1, t, { reducedMotion: RM, phase: 1.3 });
      drawSnowField(ctx, snowField, t, { layer: 'front', reducedMotion: RM, lights });
      drawLampHalo(ctx, LB_LAMP.headX, LB_LAMP.headY, 11);
      drawLampHalo(ctx, 517, 206, 12, { tint: 'amber', intensity: 0.75 });
      break;
    }
    case 'building': {
      drawSnowField(ctx, snowField, t, { layer: 'back', reducedMotion: RM, exclude: SCENE_SNOW_EXCLUDE.building });
      drawGroundShadow(ctx, 250, 315, 10, 3, { lean: SCENE_SHADOW_LEAN.building });
      drawJacky(ctx, 250, 316, t, 2);
      applySceneGrade(ctx, 'building');
      drawLightPool(ctx, BLD.vestCenter.x - 4, BLD.vestCenter.y - 6, 74, 34, { tint: 'amber', intensity: 0.5 });
      drawLightPool(ctx, 300, 232, 46, 18, { tint: 'sodium', intensity: 0.6 });
      drawWindowGlow(ctx, { x: 302, y: 112, w: 40, h: 108 }, { spill: 8, intensity: 0.45 });
      drawBreath(ctx, 253, 272, -1, t, { reducedMotion: RM, rate: 1.1 });
      drawSnowField(ctx, snowField, t, { layer: 'front', reducedMotion: RM, lights: [{ x: BLD.stoopLamp.x, y: BLD.stoopLamp.y + 30, r: 50 }], exclude: SCENE_SNOW_EXCLUDE.building });
      drawLampHalo(ctx, BLD.stoopLamp.x, BLD.stoopLamp.y, 16, { tint: 'amber' });
      drawLampHalo(ctx, BLD.vestLamp.x, BLD.vestLamp.y, 12, { tint: 'amber', intensity: 0.75 });
      break;
    }
    case 'apartment': {
      drawSnowField(ctx, snowField, t, { layer: 'back', reducedMotion: RM, exclude: SCENE_SNOW_EXCLUDE.apartment });
      drawSnowField(ctx, windowSnow, t, { layer: 'all', reducedMotion: RM, clip: APT.window });
      drawFoot(ctx, imgs.prop_bowl, APT.bowl.x, APT.bowl.y + 6);
      drawGroundShadow(ctx, 240, 251, 9, 3, { alpha: 0.34, lean: SCENE_SHADOW_LEAN.apartment });
      drawFoot(ctx, imgs.char_cook_indoor, 240, 252);
      applySceneGrade(ctx, 'apartment');
      drawLightPool(ctx, APT.table.x, APT.table.y + 4, 66, 30, { tint: 'amber', intensity: 0.55 });
      drawLampHalo(ctx, APT.pendant.x, APT.pendant.y, 14, { tint: 'amber', intensity: 0.8 });
      drawSteam(ctx, APT.stovePot.x, APT.stovePot.y, t, { reducedMotion: RM, width: 7, height: 22, density: 3, seed: 5 });
      drawSteam(ctx, APT.bowl.x, APT.bowl.y - 4, t, { reducedMotion: RM, width: 4, height: 14, density: 2, seed: 9, alpha: 0.55 });
      drawSnowField(ctx, snowField, t, { layer: 'front', reducedMotion: RM, exclude: SCENE_SNOW_EXCLUDE.apartment });
      break;
    }
  }
}

function outlineZones(ctx: CanvasRenderingContext2D, s: Scene): void {
  ctx.save();
  ctx.strokeStyle = '#ff00ff';
  for (const z of SCENE_WARM_ZONES[s as SceneGradeId]) {
    ctx.beginPath();
    ctx.moveTo(z[0] + 0.5, z[1] + 0.5);
    for (let i = 2; i < z.length; i += 2) ctx.lineTo(z[i] + 0.5, z[i + 1] + 0.5);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function makeBuf(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 360;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

const DETAIL: Record<Scene, [number, number]> = {
  subway: [180, 150],
  street: [300, 150],
  last_block: [60, 110],
  building: [180, 90],
  apartment: [210, 70],
};

function renderScene(g: CanvasRenderingContext2D, s: Scene, which: 'before' | 'after', t: number): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#0f1420';
  g.fillRect(0, 0, 640, 360);
  if (which === 'before') before(g, s, t);
  else after(g, s, t);
  const tr = qs.get('tr');
  if (tr && which === 'after') drawTransition(g, tr === 'warm' ? 'warm' : 'dither', parseFloat(qs.get('tt') ?? '0.5'), { scene: s as SceneGradeId });
  if (tr && which === 'before') {
    g.fillStyle = `rgba(10, 13, 22, ${parseFloat(qs.get('tt') ?? '0.5')})`;
    g.fillRect(0, 0, 640, 360);
  }
  if (qs.get('zones') === '1' && which === 'after') outlineZones(g, s);
}

function label(o: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  o.fillStyle = '#e8e2d4';
  o.font = '600 15px system-ui, sans-serif';
  o.textBaseline = 'middle';
  o.fillText(text, x, y);
}

function compare(s: Scene): void {
  const out = document.getElementById('out') as HTMLCanvasElement;
  const o = out.getContext('2d')!;
  o.imageSmoothingEnabled = false;
  o.fillStyle = '#0b0f19';
  o.fillRect(0, 0, 1280, 800);
  const [bc, bg] = makeBuf();
  const [ac, ag] = makeBuf();
  renderScene(bg, s, 'before', T);
  renderScene(ag, s, 'after', T);
  const rmTag = RM ? ' · reduced motion' : '';
  const trTag = qs.get('tr') ? ` · transition ${qs.get('tr')} @ ${qs.get('tt') ?? '0.5'}` : '';
  label(o, `${s} · BEFORE (baseline helpers) · t=${T}s${rmTag}${trTag}`, 10, 20);
  label(o, `AFTER (src/art/fx)`, 650, 20);
  o.drawImage(bc, 0, 40);
  o.drawImage(ac, 640, 40);
  const [dx, dy] = DETAIL[s];
  label(o, `detail ×2 (${dx},${dy} 320×180)`, 10, 420);
  o.drawImage(bc, dx, dy, 320, 180, 0, 440, 640, 360);
  o.drawImage(ac, dx, dy, 320, 180, 640, 440, 640, 360);
}

function single(s: Scene, which: 'before' | 'after'): void {
  const out = document.getElementById('out') as HTMLCanvasElement;
  const o = out.getContext('2d')!;
  o.imageSmoothingEnabled = false;
  o.fillStyle = '#0b0f19';
  o.fillRect(0, 0, 1280, 800);
  const [c, g] = makeBuf();
  renderScene(g, s, which, T);
  o.drawImage(c, 0, 40, 1280, 720);
  label(o, `${s} · ${which.toUpperCase()} ×2 · t=${T}s${RM ? ' · reduced motion' : ''}`, 10, 20);
}

/** FNV-1a over the buffer pixels (test page only — the effects themselves never read back). */
function bufHash(g: CanvasRenderingContext2D): string {
  const d = g.getImageData(0, 0, 640, 360).data;
  let h = 0x811c9dc5;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
  return (h >>> 0).toString(16);
}

function bench(): Record<string, unknown> {
  const [, g] = makeBuf();
  g.drawImage(imgs.iso_street, 0, 0);
  const N = 400;
  const timeIt = (name: string, fn: (i: number) => void) => {
    for (let i = 0; i < 20; i++) fn(i); // warm caches
    const t0 = performance.now();
    for (let i = 0; i < N; i++) fn(i);
    g.getImageData(0, 0, 1, 1); // flush the GPU queue before stopping the clock
    return [name, ((performance.now() - t0) / N) * 1000] as [string, number];
  };
  const rows: [string, number][] = [
    timeIt('applySceneGrade(street)', () => applySceneGrade(g, 'street')),
    timeIt('applySceneGrade(apartment, zones)', () => applySceneGrade(g, 'apartment')),
    timeIt('drawLightPool 58×24', () => drawLightPool(g, 470, 306, 58, 24)),
    timeIt('drawLampHalo r22', () => drawLampHalo(g, 488, 212, 22)),
    timeIt('drawWindowGlow 56×52', () => drawWindowGlow(g, { x: 248, y: 168, w: 56, h: 52 })),
    timeIt('drawLightCone', () => drawLightCone(g, 488, 212, 470, 306, 34)),
    timeIt('drawLightReflection 40', (i) => drawLightReflection(g, 268, 236, 40, { time: i / 30 })),
    timeIt('drawSpriteReflection 64×61', (i) => drawSpriteReflection(g, imgs.cook_coat_walk, 300, 278, { sx: (i % 8) * 64, sw: 64, sh: 61 })),
    timeIt('drawSnowField back', (i) => drawSnowField(g, snowField, i / 30, { layer: 'back', reducedMotion: false })),
    timeIt('drawSnowField front', (i) => drawSnowField(g, snowField, i / 30, { layer: 'front', reducedMotion: false })),
    timeIt('drawBreath (mid-exhale)', () => drawBreath(g, 425, 254, 1, 0.6, { reducedMotion: false })),
    timeIt('drawSteam bowl (2 wisps)', (i) => drawSteam(g, 346, 200, i / 30, { reducedMotion: false, width: 4, height: 14, density: 2 })),
    timeIt('drawSteam manhole (5 wisps)', (i) => drawSteam(g, 156, 238, i / 30, { reducedMotion: false, width: 14, height: 40, density: 5 })),
    timeIt('drawGroundShadow', () => drawGroundShadow(g, 420, 299, 10, 3, { light: { x: 470, y: 306 } })),
    timeIt('drawTransition dither @0.5', () => drawTransition(g, 'dither', 0.5)),
    timeIt('OLD drawStreetlightPool', (i) => drawStreetlightPool(g, 488, 212, 470, 306, 1, 60, i / 30, false)),
    timeIt('OLD drawWarmPixelGlow r110', () => drawWarmPixelGlow(g, 359, 209, 110, 0.24, 'amber')),
    timeIt('OLD drawTwilightVeil', () => drawTwilightVeil(g, 640, 360, 0.18)),
  ];
  // Per-frame fx cost over 300 frames per scene: (full after frame) - (backdrop + sprites only), paired.
  const frames: Record<string, { meanMs: number; p95Ms: number; maxMs: number }> = {};
  const [, fg] = makeBuf();
  for (const s of SCENES) {
    const d: number[] = [];
    for (let i = 0; i < 300; i++) {
      const t = i / 30;
      fg.getImageData(0, 0, 1, 1);
      const t0 = performance.now();
      bare(fg, s, t);
      fg.getImageData(0, 0, 1, 1);
      const t1 = performance.now();
      after(fg, s, t);
      fg.getImageData(0, 0, 1, 1);
      const t2 = performance.now();
      d.push(t2 - t1 - (t1 - t0));
    }
    d.sort((x, y) => x - y);
    const mean = d.reduce((x, y) => x + y, 0) / d.length;
    frames[s] = { meanMs: Math.round(mean * 1000) / 1000, p95Ms: Math.round(d[Math.floor(d.length * 0.95)] * 1000) / 1000, maxMs: Math.round(d[d.length - 1] * 1000) / 1000 };
  }
  // Determinism: same t twice → same pixels.
  const det: Record<string, boolean> = {};
  for (const s of SCENES) {
    const [, g1] = makeBuf();
    const [, g2] = makeBuf();
    after(g1, s, 2.3);
    after(g2, s, 2.3);
    det[s] = bufHash(g1) === bufHash(g2);
  }
  return { usPerCall: Object.fromEntries(rows.map(([k, v]) => [k, Math.round(v * 10) / 10])), fxMsPerFrame: frames, deterministic: det, spriteBuildMsTotal: Math.round(fxSpriteBuildMs() * 10) / 10 };
}

/** Backdrop + sprites only (the part of after() that is not fx), for paired timing. */
function bare(g: CanvasRenderingContext2D, s: Scene, t: number): void {
  g.drawImage(imgs[BACKDROP[s]], 0, 0);
  if (s === 'apartment') drawFoot(g, imgs.char_cook_indoor, 240, 252);
  else drawJacky(g, 300, 280, t);
}

/** Transition strip: every frame at 30 fps of the out (on `from`) or in (on `to`) half. */
function strip(): void {
  const from = (qs.get('from') ?? 'street') as Scene;
  const to = (qs.get('to') ?? 'last_block') as Scene;
  const kind = (qs.get('kind') ?? 'dither') as 'dither' | 'warm' | 'old';
  const phase = qs.get('phase') ?? 'out';
  const out = document.getElementById('out') as HTMLCanvasElement;
  const o = out.getContext('2d')!;
  o.imageSmoothingEnabled = false;
  o.fillStyle = '#0b0f19';
  o.fillRect(0, 0, 1280, 800);
  const lum: number[] = [];
  const N = 15; // 0.45 s at 30 fps = 13.5 frames → 15 frames covers 0..0.467 s
  for (let k = 0; k < 16; k++) {
    const [c, g] = makeBuf();
    const tt = k / 30;
    const f = Math.min(1, Math.max(0, tt / 0.45));
    const fade = phase === 'out' ? f : 1 - f;
    const sc = phase === 'out' ? from : to;
    after(g, sc, 2 + (phase === 'out' ? tt : 0.45 + tt));
    if (kind === 'old') {
      g.fillStyle = `rgba(10, 13, 22, ${fade})`;
      g.fillRect(0, 0, 640, 360);
    } else drawTransition(g, kind, fade, { scene: sc as SceneGradeId });
    const d = g.getImageData(0, 0, 640, 360).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    lum.push(sum / (640 * 360) / 255);
    if (k <= N) {
      // Thumbnails are box-filtered: a nearest 2× downscale would alias the 4×4 Bayer grid
      // (even pixels only hold thresholds 0–3) and show false solid frames.
      o.imageSmoothingEnabled = true;
      o.imageSmoothingQuality = 'high';
      const col = k % 4;
      const row = Math.floor(k / 4);
      o.drawImage(c, 0, 0, 640, 360, col * 320, 80 + row * 180, 320, 180);
      label(o, `${k}`, col * 320 + 6, 80 + row * 180 + 12);
      o.imageSmoothingEnabled = false;
    }
  }
  label(o, `${kind} ${phase} · ${phase === 'out' ? from : to} · 30 fps frames 0–15 · mean luma ${lum.map((v) => v.toFixed(3)).join(' ')}`.slice(0, 160), 10, 20);
  (window as unknown as { __strip: unknown }).__strip = { lum, minLuma: Math.min(...lum) };
}

async function main(): Promise<void> {
  await Promise.all(IMG_NAMES.map(load));
  const view = qs.get('view') ?? 'compare';
  const scene = (qs.get('scene') ?? 'street') as Scene;
  if (view === 'bench') {
    const r = bench();
    (window as unknown as { __bench: unknown }).__bench = r;
    document.getElementById('bench')!.textContent = JSON.stringify(r, null, 2);
  } else if (view === 'strip') {
    strip();
  } else if (view === 'after' || view === 'before') {
    single(scene, view);
  } else {
    compare(scene);
  }
  (window as unknown as { __ready: boolean }).__ready = true;
}

main().catch((e) => {
  document.body.textContent = String(e);
});
