/**
 * Crisp 640x360 true-pixel rendering helpers matching Cayden's
 * 2.5D isometric pixel-art diorama style:
 * - Zero anti-aliasing / nearest-neighbor crisp pixel rendering
 * - Elliptical pixel-dithered contact shadows under foot_y pivots
 * - Pixel-grid drifting winter snow, warm breath puffs, curling noodle steam,
 *   glowing lantern halos, and the player's warm pixel-mote light cue
 */

// v1.0 look layer (grade, light, snow depth, breath, steam, wet reflections, shadows,
// transitions). See src/art/fx/*.ts and the lab at src/art/fxlab.html.
export * from './fx/index';

export interface PixelSnowFlake {
  x: number;
  y: number;
  size: 1 | 2;
  vx: number;
  vy: number;
  phase: number;
  alpha: number;
}

export type Rng = () => number;

/** Small deterministic PRNG (mulberry32) so capture mode renders identical frames every run. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createPixelSnow(count = 68, rng: Rng = Math.random): PixelSnowFlake[] {
  const flakes: PixelSnowFlake[] = [];
  for (let i = 0; i < count; i++) {
    flakes.push({
      x: rng() * 640,
      y: rng() * 360,
      size: rng() > 0.7 ? 2 : 1,
      vx: -6 - rng() * 10,
      vy: 11 + rng() * 15,
      phase: rng() * Math.PI * 2,
      alpha: 0.45 + rng() * 0.45,
    });
  }
  return flakes;
}

export function updateAndDrawPixelSnow(
  ctx: CanvasRenderingContext2D,
  flakes: PixelSnowFlake[],
  dt: number,
  time: number,
  reducedMotion: boolean,
  clipRect?: { x: number; y: number; w: number; h: number },
  rng: Rng = Math.random,
): void {
  ctx.save();
  if (clipRect) {
    ctx.beginPath();
    ctx.rect(clipRect.x, clipRect.y, clipRect.w, clipRect.h);
    ctx.clip();
  }
  for (const f of flakes) {
    if (!reducedMotion) {
      f.x += (f.vx + Math.sin(time * 0.9 + f.phase) * 5) * dt;
      f.y += f.vy * dt;
      if (f.y > 364) {
        f.y = -4;
        f.x = rng() * 640;
      }
      if (f.x < -4) f.x = 644;
    }
    ctx.fillStyle = `rgba(246, 240, 228, ${f.alpha})`;
    ctx.fillRect(Math.round(f.x), Math.round(f.y), f.size, f.size);
  }
  ctx.restore();
}

/**
 * Crisp grounded elliptical contact shadow directly beneath each studio_64 character's foot_y.
 */
export function drawPixelShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx = 11,
  ry = 4,
  alpha = 0.38,
): void {
  const cx = Math.round(x);
  const cy = Math.round(y);
  ctx.save();
  ctx.fillStyle = `rgba(14, 16, 28, ${alpha})`;
  for (let dy = -ry; dy <= ry; dy++) {
    const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + 0.4))));
    if (span > 0) {
      ctx.fillRect(cx - span, cy + dy, span * 2, 1);
    }
  }
  ctx.restore();
}

/**
 * Pixel-art curling warm steam rising from a hot noodle bowl or soup pot.
 */
export function drawPixelSteam(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  reducedMotion = false,
  blowDx = 0, // horizontal drift when cook blows gently on noodles
  scale = 1,
): void {
  const bx = Math.round(x);
  const by = Math.round(y);
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const phase = reducedMotion ? i * 0.33 : (time * 0.55 + i * 0.33) % 1;
    const h = Math.round(phase * 18 * scale);
    const ox = (i - 1) * Math.round(4 * scale);
    const sway = Math.round(Math.sin(phase * Math.PI * 2 + i * 1.5) * 2.5);
    const blow = Math.round(blowDx * phase * 14);
    const alpha = Math.sin(phase * Math.PI) * 0.72;
    ctx.fillStyle = `rgba(255, 248, 234, ${alpha})`;
    ctx.fillRect(bx + ox + sway + blow, by - h, 2, 2);
    if (h > 3) {
      ctx.fillStyle = `rgba(255, 248, 234, ${alpha * 0.55})`;
      ctx.fillRect(bx + ox - sway + Math.round(blow * 0.6), by - h + 3, 1, 2);
    }
  }
  ctx.restore();
}

/**
 * Visible winter breath puff in cold New York outdoor air (crisp pixel cluster).
 */
export function drawPixelBreath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dirX: number,
  time: number,
  reducedMotion: boolean,
): void {
  if (reducedMotion) return;
  const cycle = time % 4.2;
  if (cycle > 1.5) return;
  const p = cycle / 1.5;
  const alpha = Math.sin(p * Math.PI) * 0.52;
  const px = Math.round(x + dirX * (4 + p * 12));
  const py = Math.round(y - p * 6);
  ctx.save();
  ctx.fillStyle = `rgba(244, 242, 236, ${alpha})`;
  ctx.fillRect(px, py, 3, 2);
  ctx.fillRect(px + (dirX >= 0 ? 2 : -2), py - 1, 2, 2);
  ctx.restore();
}

/**
 * Warm radial light pool for lamps, windows, reflections, and interaction cues.
 */
export function drawWarmPixelGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha = 0.25,
  tint: 'amber' | 'cream' | 'red' = 'amber',
): void {
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 1, x, y, radius);
  if (tint === 'amber') {
    g.addColorStop(0, `rgba(255, 224, 148, ${alpha})`);
    g.addColorStop(0.55, `rgba(244, 178, 84, ${alpha * 0.42})`);
    g.addColorStop(1, 'rgba(244, 178, 84, 0)');
  } else if (tint === 'red') {
    g.addColorStop(0, `rgba(232, 96, 82, ${alpha})`);
    g.addColorStop(1, 'rgba(232, 96, 82, 0)');
  } else {
    g.addColorStop(0, `rgba(252, 246, 232, ${alpha})`);
    g.addColorStop(1, 'rgba(252, 246, 232, 0)');
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Soft isometric pixel interaction highlight ring + gentle idle pulse cue.
 */
export function drawPixelInteractionCue(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  time: number,
  options: {
    pulse?: boolean;
    selected?: boolean;
    isDestination?: boolean;
    reducedMotion?: boolean;
  } = {},
): void {
  const { pulse = false, selected = false, isDestination = false, reducedMotion = false } = options;
  const wave = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(time * (pulse ? 4.0 : 2.2));
  const boost = pulse ? 1.05 : selected ? 1.2 : 0.6;

  ctx.save();
  const glowR = Math.max(rx, ry) * (1.5 + (pulse && !reducedMotion ? wave * 0.25 : 0));
  drawWarmPixelGlow(ctx, cx, cy, glowR, 0.28 * boost + wave * 0.14 * boost, 'amber');

  ctx.strokeStyle = selected
    ? 'rgba(255, 230, 158, 0.96)'
    : `rgba(252, 214, 132, ${(isDestination ? 0.52 : 0.42) + wave * (pulse ? 0.42 : 0.22)})`;
  ctx.lineWidth = selected ? 2 : pulse ? 1.6 : 1.1;
  if (isDestination) {
    ctx.setLineDash([4, 3]);
  }
  ctx.beginPath();
  ctx.ellipse(
    Math.round(cx),
    Math.round(cy),
    rx + (pulse && !reducedMotion ? wave * 2.5 : 0),
    ry + (pulse && !reducedMotion ? wave * 1.6 : 0),
    0,
    0,
    Math.PI * 2,
  );
  ctx.stroke();
  ctx.restore();
}

/**
 * The player's warm light cue on the 640x360 pixel stage (not a physical character).
 */
export function drawWarmLightCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  active: boolean,
  holding: boolean,
  reducedMotion: boolean,
): void {
  if (!active) return;
  const breathe = reducedMotion ? 0 : Math.sin(time * 3.2) * 1.5;
  const px = Math.round(x);
  const py = Math.round(y);
  ctx.save();
  drawWarmPixelGlow(ctx, px, py, (holding ? 26 : 19) + breathe, holding ? 0.45 : 0.34, 'amber');

  // Crisp 3x3 warm pixel mote core + cross sparkle
  ctx.fillStyle = 'rgba(255, 248, 224, 0.95)';
  ctx.fillRect(px - 1, py - 1, 3, 3);
  ctx.fillStyle = 'rgba(255, 222, 148, 0.72)';
  ctx.fillRect(px - 3, py, 1, 1);
  ctx.fillRect(px + 3, py, 1, 1);
  ctx.fillRect(px, py - 3, 1, 1);
  ctx.fillRect(px, py + 3, 1, 1);
  ctx.restore();
}

/**
 * Crisp pixel-art live storefront bilingual signs & small HUD/LED displays
 * (never baked into generated art — always live crisp text).
 */
export function drawIsoSignPlate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  text: string,
  bg: string,
  border: string,
  fg: string,
  skewY = 0,
  fontSize = 7,
): void {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));
  if (skewY !== 0) {
    ctx.transform(1, skewY, 0, 1, 0, 0);
  }
  ctx.fillStyle = bg;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);

  ctx.fillStyle = fg;
  ctx.font = `600 ${fontSize}px "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}

/**
 * Subtle cool deep-twilight atmospheric veil over outdoor NYC night scenes
 * so blooming golden streetlights visibly carve a warm safe corridor for him.
 */
export function drawTwilightVeil(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  alpha = 0.22,
): void {
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgba(10, 18, 42, ${alpha * 1.12})`);
  g.addColorStop(0.55, `rgba(14, 24, 52, ${alpha})`);
  g.addColorStop(1, `rgba(12, 20, 44, ${alpha * 0.88})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/**
 * Expanding warm golden amber streetlight ground pool + light cone.
 * Drawn beneath characters/occluders so light bathes the wet pavement & snow.
 */
export function drawStreetlightPool(
  ctx: CanvasRenderingContext2D,
  lampX: number,
  lampY: number,
  poolX: number,
  poolY: number,
  lit: number,
  poolRadius: number,
  time: number,
  reducedMotion: boolean,
): void {
  if (lit <= 0.01) return;
  const shimmer = reducedMotion ? 1 : 0.96 + 0.04 * Math.sin(time * 2.6 + lampX * 0.05);
  const strength = lit * shimmer;
  const r = 18 + (poolRadius - 18) * lit;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Soft downward golden light cone from lantern toward sidewalk pool
  const coneGrad = ctx.createLinearGradient(lampX, lampY, poolX, poolY + r * 0.2);
  coneGrad.addColorStop(0, `rgba(255, 224, 148, ${0.22 * strength})`);
  coneGrad.addColorStop(0.65, `rgba(248, 186, 86, ${0.11 * strength})`);
  coneGrad.addColorStop(1, 'rgba(248, 186, 86, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(lampX - 4, lampY + 2);
  ctx.lineTo(lampX + 4, lampY + 2);
  ctx.lineTo(poolX + r * 0.85, poolY + r * 0.25);
  ctx.lineTo(poolX - r * 0.85, poolY + r * 0.25);
  ctx.closePath();
  ctx.fill();

  // Isometric elliptical golden amber ground light pool
  ctx.translate(Math.round(poolX), Math.round(poolY));
  ctx.scale(1, 0.56);
  const poolGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
  poolGrad.addColorStop(0, `rgba(255, 224, 146, ${0.36 * strength})`);
  poolGrad.addColorStop(0.45, `rgba(248, 184, 82, ${0.2 * strength})`);
  poolGrad.addColorStop(1, 'rgba(244, 174, 72, 0)');
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Crisp glowing pixel lantern core & warm halo (dim cool before activation,
 * blooming warm golden amber with pixel cross sparkle as the cook approaches).
 */
export function drawStreetlightCore(
  ctx: CanvasRenderingContext2D,
  lampX: number,
  lampY: number,
  lit: number,
  haloRadius: number,
  time: number,
  reducedMotion: boolean,
): void {
  const lx = Math.round(lampX);
  const ly = Math.round(lampY);
  ctx.save();
  if (lit <= 0.04) {
    // Dim cool dormant glass lantern before blooming awake
    ctx.fillStyle = 'rgba(130, 152, 190, 0.36)';
    ctx.fillRect(lx - 1, ly - 1, 3, 3);
    ctx.restore();
    return;
  }

  const pulse = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(time * 3.1 + lampX * 0.07);
  const haloR = 8 + (haloRadius - 8) * lit;

  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, haloR);
  g.addColorStop(0, `rgba(255, 242, 196, ${0.62 * lit * pulse})`);
  g.addColorStop(0.45, `rgba(255, 202, 108, ${0.28 * lit * pulse})`);
  g.addColorStop(1, 'rgba(244, 176, 80, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(lx, ly, haloR, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = 'source-over';
  // Warm amber outer pixel rim + cream-white glowing pixel core
  ctx.fillStyle = `rgba(255, 208, 106, ${0.85 * lit})`;
  ctx.fillRect(lx - 2, ly - 2, 5, 5);
  ctx.fillStyle = `rgba(255, 250, 226, ${0.98 * lit})`;
  ctx.fillRect(lx - 1, ly - 1, 3, 3);

  // Subtle pixel cross glint when brightly lit
  if (lit > 0.55) {
    const glintA = (lit - 0.55) * 1.4 * pulse;
    ctx.fillStyle = `rgba(255, 242, 198, ${Math.min(0.85, glintA)})`;
    ctx.fillRect(lx - 4, ly, 2, 1);
    ctx.fillRect(lx + 3, ly, 2, 1);
    ctx.fillRect(lx, ly - 4, 1, 2);
    ctx.fillRect(lx, ly + 3, 1, 2);
  }
  ctx.restore();
}

/**
 * Iconic NYC animated street / manhole steam rising gently from a wet asphalt drain.
 */
export function drawStreetManholeSteam(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  reducedMotion: boolean,
): void {
  const bx = Math.round(x);
  const by = Math.round(y);
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const phase = reducedMotion ? (i / 6) : (time * 0.28 + i / 6) % 1;
    const rise = phase * 34;
    const driftX = Math.sin(phase * Math.PI * 2.2 + i * 1.4) * 5 - phase * 6;
    const alpha = Math.sin(phase * Math.PI) * 0.34;
    const px = Math.round(bx + driftX + ((i % 3) - 1) * 3);
    const py = Math.round(by - rise);
    const w = phase > 0.45 ? 5 : 3;
    const h = phase > 0.45 ? 3 : 2;
    ctx.fillStyle = `rgba(226, 234, 246, ${alpha})`;
    ctx.fillRect(px, py, w, h);
    if (phase > 0.25) {
      ctx.fillStyle = `rgba(244, 236, 220, ${alpha * 0.55})`;
      ctx.fillRect(px + 2, py - 2, Math.max(2, w - 1), 2);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// v0.8 "The Way Home" helpers: focus outlines, input rings, snow lanes,
// persistent footprints, procedural lampposts, benches & pedestrian signals.
// ---------------------------------------------------------------------------

/** Cheap deterministic 2D hash (0..1) for stable pixel texture dithering. */
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function plotEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  dash = 0,
  phase = 0,
): void {
  const steps = Math.max(16, Math.round((rx + ry) * 2.2));
  let last = '';
  for (let i = 0; i < steps; i++) {
    if (dash > 0 && Math.floor((i + phase) / dash) % 2 === 1) continue;
    const a = (i / steps) * Math.PI * 2;
    const px = Math.round(cx + Math.cos(a) * rx);
    const py = Math.round(cy + Math.sin(a) * ry);
    const key = `${px},${py}`;
    if (key === last) continue;
    last = key;
    ctx.fillRect(px, py, 1, 1);
  }
}

/**
 * Crisp in-world pixel focus outline for the nearby actionable object:
 * an isometric dotted ellipse on the floor plus a small bobbing chevron above it.
 */
export function drawPixelFocusOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  topY: number,
  time: number,
  reducedMotion: boolean,
  active = false,
): void {
  const cx = Math.round(x);
  const cy = Math.round(y);
  const wave = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(time * 4.2);
  ctx.save();
  drawWarmPixelGlow(ctx, cx, cy, Math.max(rx, ry) * 1.6, 0.16 + wave * 0.1, 'amber');
  ctx.fillStyle = 'rgba(26, 18, 10, 0.55)';
  plotEllipse(ctx, cx, cy + 1, rx, ry);
  ctx.fillStyle = active ? 'rgba(255, 246, 214, 1)' : `rgba(255, 220, 140, ${0.75 + wave * 0.25})`;
  plotEllipse(ctx, cx, cy, rx, ry, active ? 0 : 3, reducedMotion ? 0 : Math.floor(time * 6));
  // Bobbing pixel chevron marker above the object
  const by = Math.round(topY - 6 - (reducedMotion ? 0 : Math.round(wave * 2)));
  ctx.fillStyle = 'rgba(30, 20, 12, 0.85)';
  ctx.fillRect(cx - 4, by - 1, 9, 1);
  ctx.fillRect(cx - 3, by + 2, 7, 1);
  ctx.fillRect(cx - 2, by + 3, 5, 1);
  ctx.fillStyle = active ? '#fff6d8' : '#ffd88a';
  ctx.fillRect(cx - 3, by, 7, 1);
  ctx.fillRect(cx - 2, by + 1, 5, 1);
  ctx.fillRect(cx - 1, by + 2, 3, 1);
  ctx.fillRect(cx, by + 3, 1, 1);
  ctx.restore();
}

/** Brief expanding pixel ring where the player tapped (genuine movement input cue). */
export function drawPixelInputRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t01: number,
): void {
  if (t01 <= 0 || t01 >= 1) return;
  const e = 1 - Math.pow(1 - t01, 2);
  const rx = 5 + e * 12;
  const ry = rx * 0.5;
  const a = t01 < 0.7 ? 1 : 1 - (t01 - 0.7) / 0.3;
  ctx.save();
  ctx.fillStyle = `rgba(20, 16, 12, ${0.45 * a})`;
  plotEllipse(ctx, x, y + 1, rx, ry);
  ctx.fillStyle = `rgba(255, 238, 190, ${0.95 * a})`;
  plotEllipse(ctx, x, y, rx, ry);
  plotEllipse(ctx, x, y, rx + 1, ry + 0.5);
  if (t01 < 0.6) {
    ctx.fillStyle = `rgba(255, 226, 160, ${0.7 * a})`;
    plotEllipse(ctx, x, y, rx * 0.55, ry * 0.55);
  }
  if (t01 < 0.45) {
    ctx.fillStyle = `rgba(255, 250, 230, ${a})`;
    ctx.fillRect(Math.round(x) - 1, Math.round(y), 3, 1);
    ctx.fillRect(Math.round(x), Math.round(y) - 1, 1, 3);
  }
  ctx.restore();
}

/** Fills a polygon with soft packed-snow pixel texture (stable per-pixel dithering). */
export function drawSnowCover(
  ctx: CanvasRenderingContext2D,
  pts: number[],
  alpha = 0.9,
): void {
  if (pts.length < 6) return;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    minX = Math.min(minX, pts[i]);
    maxX = Math.max(maxX, pts[i]);
    minY = Math.min(minY, pts[i + 1]);
    maxY = Math.max(maxY, pts[i + 1]);
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = `rgba(214, 224, 238, ${alpha})`;
  ctx.fillRect(Math.floor(minX), Math.floor(minY), Math.ceil(maxX - minX) + 1, Math.ceil(maxY - minY) + 1);
  for (let y = Math.floor(minY); y <= maxY; y++) {
    for (let x = Math.floor(minX); x <= maxX; x++) {
      const h = hash2(x, y);
      if (h < 0.04) {
        ctx.fillStyle = `rgba(188, 200, 222, ${alpha * 0.8})`;
        ctx.fillRect(x, y, 1, 1);
      } else if (h > 0.93) {
        ctx.fillStyle = `rgba(248, 250, 255, ${alpha})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.restore();
  // Soft blue-gray rim along the polygon edge so the drift reads as a raised layer
  ctx.save();
  ctx.strokeStyle = `rgba(150, 168, 200, ${alpha * 0.55})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pts[0] + 0.5, pts[1] + 0.5);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] + 0.5, pts[i + 1] + 0.5);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

/** One crisp boot print pressed into fresh snow (persistent, slowly softening). */
export function drawSnowFootprint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dirX: number,
  softness: number,
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const a = 0.95 - softness * 0.4;
  const lead = dirX >= 0 ? 1 : -1;
  // pressed boot print: dark compacted core + soft blue shadow rim
  ctx.fillStyle = `rgba(92, 108, 146, ${a})`;
  ctx.fillRect(px, py, 3, 2);
  ctx.fillStyle = `rgba(70, 84, 120, ${a})`;
  ctx.fillRect(px + (lead > 0 ? 1 : 0), py, 2, 1);
  ctx.fillStyle = `rgba(150, 166, 200, ${a * 0.8})`;
  ctx.fillRect(px + (lead > 0 ? 3 : -1), py + 1, 1, 1);
  ctx.fillStyle = `rgba(250, 252, 255, ${a * 0.7})`;
  ctx.fillRect(px, py + 2, 3, 1);
}

/** Procedural NYC cast-iron streetlamp post (already lit). Base at (x, baseY). */
export function drawPixelLamppost(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  armDir: 1 | -1 = 1,
): { lampX: number; lampY: number } {
  const px = Math.round(x);
  const by = Math.round(baseY);
  const top = by - height;
  ctx.save();
  if (armDir < 0) {
    // Mirror the arm/lantern toward the sidewalk side
    ctx.translate(px * 2 + 1, 0);
    ctx.scale(-1, 1);
  }
  drawPixelShadow(ctx, px, by, 5, 2, 0.4);
  ctx.fillStyle = '#121820';
  ctx.fillRect(px - 2, by - 5, 5, 5);
  ctx.fillRect(px - 1, top + 4, 3, height - 8);
  ctx.fillStyle = '#2a3442';
  ctx.fillRect(px, top + 4, 1, height - 9);
  ctx.fillRect(px - 1, by - 4, 1, 3);
  // Curved arm + lantern housing
  ctx.fillStyle = '#121820';
  ctx.fillRect(px - 1, top + 1, 3, 4);
  ctx.fillRect(px + 1, top, 5, 2);
  ctx.fillRect(px + 5, top + 1, 2, 3);
  ctx.fillRect(px + 3, top + 3, 6, 2);
  ctx.fillStyle = '#ffe9b0';
  ctx.fillRect(px + 4, top + 5, 4, 3);
  ctx.fillStyle = '#fff8e2';
  ctx.fillRect(px + 5, top + 5, 2, 2);
  ctx.restore();
  return { lampX: px + 6 * armDir, lampY: top + 6 };
}

/** Procedural slatted wooden subway bench in 2:1 isometric (long axis along +x/+y/2). */
export function drawPixelBench(ctx: CanvasRenderingContext2D, x: number, y: number, len = 34): void {
  const bx = Math.round(x);
  const by = Math.round(y);
  ctx.save();
  // contact shadow
  ctx.fillStyle = 'rgba(14, 16, 28, 0.35)';
  for (let i = 0; i < len; i++) ctx.fillRect(bx + i, by + Math.round(i * 0.5) + 2, 1, 3);
  // legs
  ctx.fillStyle = '#1b1e26';
  for (const lx of [2, len - 4]) {
    const ly = by + Math.round(lx * 0.5);
    ctx.fillRect(bx + lx, ly - 7, 2, 8);
  }
  // seat slats
  for (let i = 0; i < len; i++) {
    const sy = by + Math.round(i * 0.5) - 8;
    ctx.fillStyle = '#5a3a24';
    ctx.fillRect(bx + i, sy, 1, 4);
    ctx.fillStyle = '#8a5c36';
    ctx.fillRect(bx + i, sy, 1, 1);
    ctx.fillStyle = '#734a2c';
    ctx.fillRect(bx + i, sy + 2, 1, 1);
  }
  // backrest
  for (let i = 0; i < len; i++) {
    const sy = by + Math.round(i * 0.5) - 17;
    ctx.fillStyle = '#5a3a24';
    ctx.fillRect(bx + i - 2, sy, 1, 6);
    ctx.fillStyle = '#8a5c36';
    ctx.fillRect(bx + i - 2, sy + 1, 1, 1);
    ctx.fillRect(bx + i - 2, sy + 4, 1, 1);
  }
  ctx.fillStyle = '#1b1e26';
  ctx.fillRect(bx, by - 18, 1, 10);
  ctx.fillRect(bx + len - 3, by + Math.round((len - 1) * 0.5) - 18, 1, 10);
  ctx.restore();
}

const WALK_ICON = [
  '..##..',
  '..##..',
  '.####.',
  '#.##.#',
  '..##..',
  '.#..#.',
  '#....#',
];
const HAND_ICON = [
  '.#.#.#',
  '.#.#.#',
  '######',
  '######',
  '.#####',
  '..####',
  '..###.',
];

/**
 * NYC pedestrian signal head: lit white walking person (WALK) or lit orange raised
 * hand (WAIT). Shape always differs, so the state never relies on colour alone.
 */
export function drawPedSignal(ctx: CanvasRenderingContext2D, x: number, y: number, walk: boolean): void {
  const px = Math.round(x);
  const py = Math.round(y);
  ctx.save();
  ctx.fillStyle = '#0e1116';
  ctx.fillRect(px - 1, py - 1, 12, 13);
  ctx.fillStyle = '#272c34';
  ctx.fillRect(px, py, 10, 11);
  ctx.fillStyle = '#050608';
  ctx.fillRect(px + 1, py + 1, 8, 9);
  const icon = walk ? WALK_ICON : HAND_ICON;
  const col = walk ? '#f4f6f8' : '#ff9a3c';
  drawWarmPixelGlow(ctx, px + 5, py + 5, 9, walk ? 0.3 : 0.32, walk ? 'cream' : 'amber');
  ctx.fillStyle = col;
  for (let r = 0; r < icon.length; r++) {
    for (let c = 0; c < icon[r].length; c++) {
      if (icon[r][c] === '#') ctx.fillRect(px + 2 + c, py + 2 + r, 1, 1);
    }
  }
  ctx.restore();
}
