import type { FxQuality } from '../simulation/fx/fxQuality';
/** The renderer's picture quality, from the port's Visual Effects (fxQuality): what the heavy
 * natural-graphics pass turns on. ACES filmic tone mapping is cheap (a few ALU ops inside the
 * materials' fragment shaders, which already run) so medium gets it; the physical sky is a
 * full-screen scattering shader with procedural clouds, so only high pays for it; low keeps the
 * original unmapped picture, the fastest and the reference look. A phone that falls behind has
 * its effects lowered by autoQuality, which lowers this with it.
 * GTAIR v2.9: ultra (very strong flagship phones) and extreme (super-strong phones, the heaviest
 * setting) build on high — ACES with a richer exposure and the physical sky. The engine's other
 * subsystems (particles, grass, clouds, shadows, LOD) already max out at high, so the two new
 * levels differ from high in the renderer's exposure, not in a new subsystem: there is no heavier
 * pass the engine can turn on without the real-time shadow maps / bloom / per-pixel PBR that v2.8
 * deliberately left out for phone performance. Pixel ratio stays owned by the separate Resolution
 * setting (which already goes up to 2x on High), so the graphics levels never fight it. */
export type GraphicsLevel = 'low' | 'medium' | 'high' | 'ultra' | 'extreme';
export interface GraphicsSettings { toneMapping: 'aces' | 'none'; exposure: number; physicalSky: boolean; }
export const GRAPHICS_SETTINGS: Readonly<Record<GraphicsLevel, GraphicsSettings>> = {
  low: { toneMapping: 'none', exposure: 1, physicalSky: false },
  medium: { toneMapping: 'aces', exposure: 1.1, physicalSky: false },
  high: { toneMapping: 'aces', exposure: 1.15, physicalSky: true },
  ultra: { toneMapping: 'aces', exposure: 1.2, physicalSky: true },
  extreme: { toneMapping: 'aces', exposure: 1.25, physicalSky: true },
};
export function graphicsLevelFor(quality: FxQuality): GraphicsLevel {
  if (quality === 'low') return 'low';
  if (quality === 'medium') return 'medium';
  if (quality === 'ultra') return 'ultra';
  if (quality === 'extreme') return 'extreme';
  return 'high';
}
export function graphicsSettingsFor(quality: FxQuality): GraphicsSettings {
  return GRAPHICS_SETTINGS[graphicsLevelFor(quality)];
}
