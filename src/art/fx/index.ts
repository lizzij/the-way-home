/** Look layer for The Way Home: grade, light, atmosphere, shadows and transitions. */
export { bayer, BAYER4, ditherPattern, type FxTint, fxHash, fxSpriteBuildMs, type Rgb, TINTS } from './dither';
export { applySceneGrade, gradeDarkest, SCENE_SNOW_EXCLUDE, SCENE_WARM_ZONES, type SceneGradeId, type SceneGradeOptions } from './grade';
export {
  drawLampHalo,
  drawLightCone,
  drawLightPool,
  drawLightReflection,
  drawSpriteReflection,
  drawWindowGlow,
  type LightOptions,
  type ReflectionOptions,
  type SpriteReflectionOptions,
  type WindowGlowOptions,
} from './light';
export {
  type BreathOptions,
  createSnowField,
  drawBreath,
  drawSnowField,
  drawSteam,
  type DrawSnowOptions,
  pointInPoly,
  type SnowField,
  type SnowFieldOptions,
  type SnowLight,
  type SteamOptions,
} from './atmosphere';
export {
  drawGroundShadow,
  drawTransition,
  type GroundShadowOptions,
  SCENE_SHADOW_LEAN,
  type TransitionKind,
  type TransitionOptions,
} from './shadowTransition';
