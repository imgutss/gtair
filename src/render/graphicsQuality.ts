import type { FxQuality } from '../simulation/fx/fxQuality';
/** The renderer's picture quality, from the port's Visual Effects (fxQuality): what the heavy
 * natural-graphics pass turns on. ACES filmic tone mapping is cheap (a few ALU ops inside the
 * materials' fragment shaders, which already run) so medium gets it; the physical sky is a
 * full-screen scattering shader with procedural clouds, so only high pays for it; low keeps the
 * original unmapped picture, the fastest and the reference look. A phone that falls behind has
 * its effects lowered by autoQuality, which lowers this with it. */
export type GraphicsLevel = 'low' | 'medium' | 'high';
export interface GraphicsSettings { toneMapping: 'aces' | 'none'; exposure: number; physicalSky: boolean; }
export const GRAPHICS_SETTINGS: Readonly<Record<GraphicsLevel, GraphicsSettings>> = {
  low: { toneMapping: 'none', exposure: 1, physicalSky: false },
  medium: { toneMapping: 'aces', exposure: 1.1, physicalSky: false },
  high: { toneMapping: 'aces', exposure: 1.15, physicalSky: true },
};
export function graphicsLevelFor(quality: FxQuality): GraphicsLevel {
  return quality === 'low' ? 'low' : quality === 'medium' ? 'medium' : 'high';
}
export function graphicsSettingsFor(quality: FxQuality): GraphicsSettings {
  return GRAPHICS_SETTINGS[graphicsLevelFor(quality)];
}
