/**
 * Grounded contact shadows and the scene-transition dissolve.
 */
import { ditherPattern, type Rgb, rgba } from './dither';
import { gradeDarkest, type SceneGradeId } from './grade';

export interface GroundShadowOptions {
  /** Core opacity. Default 0.42. */
  alpha?: number;
  /** A nearby light: the shadow leans and stretches away from it. */
  light?: { x: number; y: number };
  /**
   * Fixed horizontal lean (-1..1) shared by every character in a scene, so all shadows
   * agree on one light direction. Overrides `light`. See SCENE_SHADOW_LEAN.
   */
  lean?: number;
  rgb?: Rgb;
}

/**
 * Two-tone contact shadow: a solid core under the feet and a 50% Bayer rim, drawn as
 * integer row spans (no overlapping alpha, no anti-aliased edge). With `light`, the
 * shadow is pushed and stretched away from the lamp.
 */
export function drawGroundShadow(ctx: CanvasRenderingContext2D, x: number, footY: number, rx: number, ry: number, opts: GroundShadowOptions = {}): void {
  const a = opts.alpha ?? 0.42;
  const col = rgba(opts.rgb ?? [12, 14, 26], a);
  let cx = Math.round(x);
  const cy = Math.round(footY);
  let RX = Math.max(2, rx);
  const RY = Math.max(1, ry);
  if (opts.lean !== undefined) {
    const lean = Math.max(-1, Math.min(1, opts.lean));
    cx += Math.round(lean * RX * 0.45);
    RX *= 1 + Math.abs(lean) * 0.45;
  } else if (opts.light) {
    const dx = x - opts.light.x;
    const dy = footY - opts.light.y;
    const d = Math.hypot(dx, dy) || 1;
    const near = Math.max(0, 1 - d / 160); // only lamps within ~160 px matter
    const lean = (dx / d) * near;
    cx += Math.round(lean * RX * 0.45);
    RX *= 1 + Math.abs(lean) * 0.45;
  }
  const rim = ditherPattern(ctx, col, 8);
  ctx.save();
  for (let dy = -Math.ceil(RY); dy <= Math.ceil(RY); dy++) {
    const outer = Math.round(RX * Math.sqrt(Math.max(0, 1 - (dy * dy) / (RY * RY + 0.35))));
    if (outer <= 0) continue;
    const core = Math.max(0, outer - 2 - Math.round(RX * 0.18));
    const y = cy + dy;
    if (core > 0) {
      ctx.fillStyle = col;
      ctx.fillRect(cx - core, y, core * 2, 1);
    }
    ctx.fillStyle = rim;
    ctx.fillRect(cx - outer, y, outer - core, 1);
    ctx.fillRect(cx + core, y, outer - core, 1);
  }
  ctx.restore();
}

/**
 * One light direction per scene (director P1.6): positive leans the shadow right.
 * subway: tubes upper-right; street: corner lamp to the right; last_block: lamp to the
 * left; building: stoop lamp upper-left; apartment: pendant over the table to the right.
 */
export const SCENE_SHADOW_LEAN: Record<SceneGradeId, number> = {
  title: -0.4,
  subway: -0.35,
  street: -0.5,
  last_block: 0.5,
  building: 0.4,
  apartment: -0.3,
};

export type TransitionKind = 'dither' | 'warm';

/** Warm amber-dark used for building → apartment. */
const WARM_DARK: Rgb = [38, 24, 16];

export interface TransitionOptions {
  /** Scene to take the darkest colour from (director: dissolve through the scene's own dark, never pure black). */
  scene?: SceneGradeId;
  /** Explicit colour (overrides scene). */
  rgb?: Rgb;
  w?: number;
  h?: number;
}

/**
 * Full-frame ordered dissolve. t01 = 0 clear, 1 covered; quantised to 16 Bayer steps so
 * it reads as a pixel-art dissolve and is identical at any frame rate. 'warm' passes
 * through an amber dark on the way. Reduced motion: still a dissolve (no movement).
 * Draw last, with an identity transform.
 */
export function drawTransition(ctx: CanvasRenderingContext2D, kind: TransitionKind, t01: number, opts: TransitionOptions = {}): void {
  const level = Math.round(Math.max(0, Math.min(1, t01)) * 16);
  if (level <= 0) return;
  const w = opts.w ?? 640;
  const h = opts.h ?? 360;
  let rgb: Rgb = opts.rgb ?? gradeDarkest(opts.scene ?? 'street');
  if (kind === 'warm' && !opts.rgb) rgb = WARM_DARK;
  const css = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (kind === 'warm' && level < 16) {
    // A faint warm wash under the dissolve so the way in feels lit, not blacked out.
    ctx.fillStyle = `rgba(255, 196, 120, ${(0.1 * level) / 16})`;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = ditherPattern(ctx, css, level);
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
