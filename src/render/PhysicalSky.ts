import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { sampleSun } from '../world/sun';
/** The weather the physical sky reads: the timecycle's haze and the cloud cover, plus the
 * timecycle's own horizon colour (linear, the same value the fog and the scene background use). */
export interface PhysicalSkyWeather { foggyness: number; cloudCoverage: number; horizon?: readonly [number, number, number]; }
/** The horizon haze when no timecycle has supplied one yet: the authored midday haze. */
export const DEFAULT_SKY_HORIZON: readonly [number, number, number] = [0.78, 0.82, 0.73];
/** Where the scattering sky hands over to the horizon haze: the blend completes at this
 * elevation, about 27 degrees up. The cubic power keeps the lowest ~10 degrees almost pure
 * haze — the sky's linear HDR values toward the sun are 10-100x the horizon colour there, so
 * a plain smoothstep still leaves a white sheet (a 15% sky weight at 5 deg toward the low sun
 * still renders 254,253,248). */
export const SKY_HORIZON_BLEND_TOP = 0.45;
/** three's Preetham sky saturates to the sun's white for the whole low band: at a grazing view
 * the optical path is ~36x the zenith's, so (1 - Fex) is ~1 and the sun's intensity (EE=1000)
 * drives the in-scattered light to white — at every azimuth and every hour, not just toward a
 * low sun. From the ground the player mostly sees that band, so the sky reads as a flat white
 * sheet (verified numerically against the bundled shader: at 06:30 the 2-20 deg band is
 * 255,255,255 toward the sun and ~210-230,220,220 away from it, while the zenith is blue).
 * Uniform tuning cannot fix it — rayleigh 3.0 with mie 0.001 still leaves the 5 deg band at
 * ~253,253,251 — because the white is baked into the model's grazing-angle math. The fix is a
 * haze hand-over in the shader: below ~27 deg the sky fades to the timecycle's own horizon
 * colour (the same haze the fog and the native sky bands use), with a cubic falloff so the
 * lowest band stays haze even toward the sun, so the horizon is a haze the world dissolves
 * into and the scattering sky keeps the blue above it. This is not a colour filter: the haze
 * colour is the game's authored time-of-day horizon, and the scattering above it is untouched.
 * Returns null when the bundled three.js Sky shader no longer carries the
 * anchor lines (a three upgrade), so the caller keeps the stock shader instead of shipping a
 * patch that silently did not apply. */
export function patchSkyFragmentShader(source: string): string | null {
  const uniformAnchor = 'uniform float time;';
  const colorAnchor = 'gl_FragColor = vec4( texColor, 1.0 );';
  if (!source.includes(uniformAnchor) || !source.includes(colorAnchor)) return null;
  const withUniform = source.replace(uniformAnchor, `${uniformAnchor}\n\t\tuniform vec3 horizonColor;`);
  const blend = [
    '\t\t\t// The low band hands over to the timecycle horizon haze (see patchSkyFragmentShader).',
    `\t\t\ttexColor = mix( horizonColor, texColor, pow( smoothstep( 0.0, ${SKY_HORIZON_BLEND_TOP}, direction.y ), 3.0 ) );`,
  ].join('\n');
  return withUniform.replace(colorAnchor, `${blend}\n\t\t\t${colorAnchor}`);
}
/** three's Preetham physical sky (Rayleigh + Mie scattering, procedural clouds), driven by the
 * game's own sun and weather instead of a colour filter: the sun's path comes from
 * sampleSun(minutes), the haze from the timecycle's foggyness, the cloud cover from the weather,
 * and the horizon haze from the timecycle's horizon colour. It only supplies the scattered
 * light and haze — the game's own sun (TexturedSun + coronas) still draws the glow, and the
 * shader's own disc is the sharp core of that same sun (see below), so there is never a
 * second sun. The box only has to contain the view: it follows the camera, its faces sit well
 * inside the far clip, and it draws first (like the native sky bands) so the world paints over
 * it. Its shader includes the tonemapping and colorspace chunks, so it goes through the same
 * ACES filmic pipeline as the lit world. */
export class PhysicalSky {
  readonly sky: Sky;
  /** Whether the horizon-haze patch applied to the bundled three.js Sky shader (false only if
   * a three upgrade changed the shader's anchor lines; the stock sky still renders then). */
  readonly horizonPatched: boolean;
  private position = new THREE.Vector3();
  constructor(scene: THREE.Scene) {
    this.sky = new Sky();
    this.sky.scale.setScalar(120);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.sky.material.depthTest = false;
    this.sky.material.depthWrite = false;
    const patched = patchSkyFragmentShader(this.sky.material.fragmentShader);
    this.horizonPatched = patched !== null;
    if (patched !== null) this.sky.material.fragmentShader = patched;
    this.sky.material.uniforms.horizonColor = { value: new THREE.Vector3(...DEFAULT_SKY_HORIZON) };
    // The disc is the sharp core of the one sun: it sits at the same sampleSun direction the
    // game's own sun sprite (TexturedSun, from SunCoronas) draws at, so the two coincide
    // instead of doubling — the sprite is the soft glow, the disc the core — and the disc
    // still shows when the sprite's texture has not loaded. v2.8 had it off, which left the
    // sky with no sun at all whenever the sprite was out of frame or unloaded.
    this.sky.material.uniforms.showSunDisc.value = 1;
    this.sky.visible = false;
    scene.add(this.sky);
  }
  update(camera: THREE.PerspectiveCamera, minutes: number, weather: PhysicalSkyWeather, timeMs = 0) {
    camera.getWorldPosition(this.position);
    this.sky.position.copy(this.position);
    const sun = sampleSun(minutes).direction;
    const u = this.sky.material.uniforms;
    (u.sunPosition.value as THREE.Vector3).set(sun.x, sun.y, sun.z);
    // Clear air scatters blue strongly; haze and cloud flatten it toward white and thicken the
    // forward-scattered glow around the sun.
    const fog = Math.min(1, Math.max(0, weather.foggyness));
    const cloud = Math.min(1, Math.max(0, weather.cloudCoverage));
    u.turbidity.value = 2 + fog * 8 + cloud * 4;
    u.rayleigh.value = Math.max(0.3, 1.3 - fog * 0.9 - cloud * 0.5);
    u.mieCoefficient.value = 0.005 + fog * 0.02;
    u.mieDirectionalG.value = 0.8;
    u.cloudCoverage.value = cloud;
    u.time.value = timeMs / 1000;
    const horizon = weather.horizon ?? DEFAULT_SKY_HORIZON;
    (u.horizonColor.value as THREE.Vector3).set(horizon[0], horizon[1], horizon[2]);
    this.sky.visible = true;
  }
  hide() { this.sky.visible = false; }
  dispose() { this.sky.removeFromParent(); this.sky.geometry.dispose(); this.sky.material.dispose(); }
}
