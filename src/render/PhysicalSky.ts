import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { sampleSun } from '../world/sun';
/** The weather the physical sky reads: the timecycle's haze and the cloud cover, plus the
 * timecycle's own horizon colour (linear, the same value the fog and the scene background use). */
export interface PhysicalSkyWeather { foggyness: number; cloudCoverage: number; horizon?: readonly [number, number, number]; }
/** The horizon haze when no timecycle has supplied one yet: the authored midday haze. */
export const DEFAULT_SKY_HORIZON: readonly [number, number, number] = [0.78, 0.82, 0.73];
/** The shader sun disc's angular radius. Stock Preetham draws a 0.53-degree disc (the real
 * sun's size) — about 15 screen pixels and, against the near-white glow around a low sun,
 * invisible. The game's own sun sprite is the soft glow; the disc is its sharp core, and at
 * 1.5 degrees it reads as a sun without ever rivalling the sprite's spread. */
export const SUN_DISC_RADIUS_DEG = 1.5;
const SUN_DISC_COS = Math.cos(SUN_DISC_RADIUS_DEG * Math.PI / 180);
/** The stock Preetham disc constant (cos of 0.53 deg) this patch replaces. */
const STOCK_SUN_DISC_COS = '0.999956676946448443553574619906976478926848692873900859324';
/** The Mie forward-lobe asymmetry: 0.8 is stock Preetham, strongly forward-peaked. Toward a
 * low sun that lobe saturates a wide cone to white (see below), so the sky flattens it while
 * the sun is low and returns to stock once the sun is high (noon is untouched). */
export const MIE_G_HIGH_SUN = 0.8, MIE_G_LOW_SUN = 0.5;
/** mieDirectionalG for a sun at height sunY (the normalized sun direction's y): stock 0.8
 * above ~37 deg elevation, flattening toward 0.5 at the horizon. */
export function mieDirectionalGForSunElevation(sunY: number): number {
  const t = Math.min(1, Math.max(0, (sunY - 0.15) / (0.6 - 0.15)));
  const s = t * t * (3 - 2 * t);
  return MIE_G_LOW_SUN + (MIE_G_HIGH_SUN - MIE_G_LOW_SUN) * s;
}
/** The sun-fade's constants (see patchSkyFragmentShader): how tightly the fade hugs the sun,
 * how much scattered light it removes, how far it fades toward the horizon haze, and the sun
 * heights between which it applies. */
export const SUN_FADE_POWER = 6, SUN_FADE_ATTENUATE = 0.92, SUN_FADE_MIX = 0.9;
export const SUN_FADE_LOW_Y = 0.3, SUN_FADE_HIGH_Y = 0.7;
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
 *
 * v2.8.2 — the hand-over above is elevation-only, and it does NOT reach the white cone
 * toward a low sun. Measured against the bundled shader (a Node reimplementation of the
 * Preetham fragment + three's ACES + sRGB, with the real 06:30-07:55 sun path and clear-
 * weather uniforms): facing the morning sun the sky is 255,255,255 from ~10 to ~30 deg up
 * and still ~250 at 45 deg, while 180 deg away it is blue (67,129,188) — the flat white
 * sheet the browser check saw. The cause is the Mie forward lobe (g=0.8) plus the low-sun
 * Lin boost: together they drive the in-scattered light to tens of linear units for tens
 * of degrees around the sun, so ACES clips it white. The elevation hand-over cannot touch
 * it — its weight at the sun's height is 0.04 at 06:30 and only 0.56-0.76 by 07:55. The
 * same numbers explain the missing disc: the disc is 255,255,255 and the sky 1 deg off it
 * is 241-255,255,255, so a 1.07-degree disc is white on white. This patch therefore adds
 * two more anchored changes, both in the same spirit (the game's own authored colours, no
 * painted sun): (1) the scattered light fades toward the horizon haze as the view turns
 * toward a low sun — the fade is applied to the scatter part only, before the disc is
 * added, so the disc keeps its full brightness against a warm glow; (2) the disc itself
 * grows from 0.53 to 1.5 degrees radius so it reads as a disc. After the fix the same
 * simulation reads, at 07:38, 5 deg off the sun 218,210,196 (warm, R>G>B) against a 255
 * disc, the 15-30 deg sunward band 213-220,208-213,195-204 instead of 249-255, and the
 * blue away from the sun and the zenith are unchanged; noon is byte-identical (the fade
 * and the g flattening both switch off once the sun is high).
 * Returns null when the bundled three.js Sky shader no longer carries the
 * anchor lines (a three upgrade), so the caller keeps the stock shader instead of shipping a
 * patch that silently did not apply. */
export function patchSkyFragmentShader(source: string): string | null {
  const uniformAnchor = 'uniform float time;';
  const colorAnchor = 'gl_FragColor = vec4( texColor, 1.0 );';
  const discAnchor = `sunAngularDiameterCos = ${STOCK_SUN_DISC_COS}`;
  const scatterAnchor = 'vec3 texColor = ( Lin + L0 ) * 0.04 + sundiscColor + vec3( 0.0, 0.0003, 0.00075 );';
  if (!source.includes(uniformAnchor) || !source.includes(colorAnchor)
    || !source.includes(discAnchor) || !source.includes(scatterAnchor)) return null;
  const withUniform = source.replace(uniformAnchor, `${uniformAnchor}\n\t\tuniform vec3 horizonColor;`);
  const blend = [
    '\t\t\t// The low band hands over to the timecycle horizon haze (see patchSkyFragmentShader).',
    `\t\t\ttexColor = mix( horizonColor, texColor, pow( smoothstep( 0.0, ${SKY_HORIZON_BLEND_TOP}, direction.y ), 3.0 ) );`,
  ].join('\n');
  const withHorizon = withUniform.replace(colorAnchor, `${blend}\n\t\t\t${colorAnchor}`);
  const withDisc = withHorizon.replace(discAnchor, `sunAngularDiameterCos = ${SUN_DISC_COS.toPrecision(17)}`);
  const sunFade = [
    '\t\t\t// The sun-fade (v2.8.2): near a low sun the forward lobe saturates a wide cone to',
    '\t\t\t// white, so the scattered light is thinned and faded toward the horizon haze as the',
    '\t\t\t// view turns toward the sun. The disc is added after, so it keeps full brightness',
    '\t\t\t// against the warm glow; the fade switches off once the sun is high (noon is untouched).',
    '\t\t\tvec3 scatterColor = ( Lin + L0 ) * 0.04;',
    `\t\t\tfloat sunFade = pow( clamp( cosTheta, 0.0, 1.0 ), ${SUN_FADE_POWER}.0 ) * ( 1.0 - smoothstep( ${SUN_FADE_LOW_Y}, ${SUN_FADE_HIGH_Y}, vSunDirection.y ) );`,
    `\t\t\tscatterColor *= 1.0 - sunFade * ${SUN_FADE_ATTENUATE};`,
    `\t\t\tscatterColor = mix( scatterColor, horizonColor, sunFade * ${SUN_FADE_MIX} );`,
    '\t\t\tvec3 texColor = scatterColor + sundiscColor + vec3( 0.0, 0.0003, 0.00075 );',
  ].join('\n');
  return withDisc.replace(scatterAnchor, sunFade);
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
    // sky with no sun at all whenever the sprite was out of frame or unloaded. v2.8.2 grows
    // it to SUN_DISC_RADIUS_DEG: the stock 0.53-degree disc is white on the white glow
    // around a low sun and reads as nothing at all.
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
    // Stock g=0.8 is strongly forward-peaked: toward a low sun it saturates a wide cone to
    // white (v2.8.2). Flatten the lobe while the sun is low; noon keeps the stock value.
    u.mieDirectionalG.value = mieDirectionalGForSunElevation(sun.y);
    u.cloudCoverage.value = cloud;
    u.time.value = timeMs / 1000;
    const horizon = weather.horizon ?? DEFAULT_SKY_HORIZON;
    (u.horizonColor.value as THREE.Vector3).set(horizon[0], horizon[1], horizon[2]);
    this.sky.visible = true;
  }
  hide() { this.sky.visible = false; }
  dispose() { this.sky.removeFromParent(); this.sky.geometry.dispose(); this.sky.material.dispose(); }
}
