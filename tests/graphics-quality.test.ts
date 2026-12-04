import { expect, test } from 'vitest';
import { Scene, PerspectiveCamera, ACESFilmicToneMapping, NoToneMapping } from 'three';
import { graphicsLevelFor, graphicsSettingsFor, GRAPHICS_SETTINGS } from '../src/render/graphicsQuality';
import { PhysicalSky, patchSkyFragmentShader, DEFAULT_SKY_HORIZON, SKY_HORIZON_BLEND_TOP, mieDirectionalGForSunElevation, SUN_DISC_RADIUS_DEG, MIE_G_LOW_SUN, MIE_G_HIGH_SUN, SUN_FADE_LOW_Y, SUN_FADE_HIGH_Y } from '../src/render/PhysicalSky';
import { WorldLighting } from '../src/render/WorldLighting';
import { sampleSun } from '../src/world/sun';
import { sampleTimecycle } from '../src/world/timecycle';

test('graphics quality maps the port Visual Effects to tone mapping, exposure and sky', () => {
  expect(graphicsLevelFor('low')).toBe('low');
  expect(graphicsLevelFor('medium')).toBe('medium');
  expect(graphicsLevelFor('high')).toBe('high');
  expect(graphicsLevelFor('veryHigh')).toBe('high');
  // v2.9: Ultra (very strong flagship phones) and Extreme (super-strong phones) sit above High.
  expect(graphicsLevelFor('ultra')).toBe('ultra');
  expect(graphicsLevelFor('extreme')).toBe('extreme');
  expect(graphicsSettingsFor('low')).toEqual({ toneMapping: 'none', exposure: 1, physicalSky: false });
  expect(graphicsSettingsFor('medium')).toEqual({ toneMapping: 'aces', exposure: 1.1, physicalSky: false });
  expect(graphicsSettingsFor('high')).toEqual({ toneMapping: 'aces', exposure: 1.15, physicalSky: true });
  expect(graphicsSettingsFor('ultra')).toEqual({ toneMapping: 'aces', exposure: 1.2, physicalSky: true });
  expect(graphicsSettingsFor('extreme')).toEqual({ toneMapping: 'aces', exposure: 1.25, physicalSky: true });
  expect(GRAPHICS_SETTINGS.high.exposure).toBeGreaterThan(GRAPHICS_SETTINGS.medium.exposure);
  expect(GRAPHICS_SETTINGS.ultra.exposure).toBeGreaterThan(GRAPHICS_SETTINGS.high.exposure);
  expect(GRAPHICS_SETTINGS.extreme.exposure).toBeGreaterThan(GRAPHICS_SETTINGS.ultra.exposure);
  // The tone mapping constants the renderer will be set to exist and differ.
  expect(ACESFilmicToneMapping).not.toBe(NoToneMapping);
});

test('physical sky follows the game sun path and thickens its haze with the weather', () => {
  const scene = new Scene(), sky = new PhysicalSky(scene);
  const camera = new PerspectiveCamera(70, 1, .08, 650);
  camera.position.set(100, 20, -50); scene.add(camera); scene.updateMatrixWorld(true);
  expect(sky.sky.visible).toBe(false);
  sky.update(camera, 720, { foggyness: 0, cloudCoverage: 0 });
  expect(sky.sky.visible).toBe(true);
  expect(sky.sky.position.toArray()).toEqual([100, 20, -50]);
  const noon = sampleSun(720).direction;
  const sun = sky.sky.material.uniforms.sunPosition.value;
  expect(sun.x).toBeCloseTo(noon.x); expect(sun.y).toBeCloseTo(noon.y); expect(sun.z).toBeCloseTo(noon.z);
  expect(sky.sky.material.uniforms.turbidity.value).toBeCloseTo(2);
  expect(sky.sky.material.uniforms.rayleigh.value).toBeCloseTo(1.3);
  expect(sky.sky.material.uniforms.cloudCoverage.value).toBe(0);
  // The shader disc is the sharp core of the one sun: it sits at the same sampleSun direction
  // the game's own sun sprite draws at, so the two coincide instead of doubling — the sprite
  // is the soft glow, the disc the core — and the disc still shows when the sprite's texture
  // has not loaded. v2.8 had it off, which left the sky with no sun at all whenever the
  // sprite was out of frame or unloaded.
  expect(sky.sky.material.uniforms.showSunDisc.value).toBe(1);
  // v2.8.2: the Mie forward lobe flattens while the sun is low (the white cone), and
  // returns to the stock value once the sun is high.
  expect(mieDirectionalGForSunElevation(sampleSun(390).direction.y)).toBeCloseTo(MIE_G_LOW_SUN, 1);
  expect(mieDirectionalGForSunElevation(sampleSun(720).direction.y)).toBeCloseTo(MIE_G_HIGH_SUN, 1);
  expect(sky.sky.material.uniforms.mieDirectionalG.value).toBeCloseTo(MIE_G_HIGH_SUN, 5); // noon, from the update above
  sky.update(camera, 390, { foggyness: 0, cloudCoverage: 0 });
  expect(sky.sky.material.uniforms.mieDirectionalG.value).toBeCloseTo(MIE_G_LOW_SUN, 1);
  sky.update(camera, 720, { foggyness: 0, cloudCoverage: 0 });
  expect(sky.sky.material.uniforms.mieDirectionalG.value).toBeCloseTo(MIE_G_HIGH_SUN, 5);
  // Low sun at dusk, and haze flattens the scattering.
  sky.update(camera, 1110, { foggyness: 0.5, cloudCoverage: 0.6 });
  expect(sky.sky.material.uniforms.sunPosition.value.y).toBeLessThan(0.2);
  expect(sky.sky.material.uniforms.sunPosition.value.y).toBeGreaterThan(0);
  expect(sky.sky.material.uniforms.turbidity.value).toBeGreaterThan(6);
  expect(sky.sky.material.uniforms.rayleigh.value).toBeLessThan(1);
  expect(sky.sky.material.uniforms.cloudCoverage.value).toBeCloseTo(0.6);
  // Out-of-range weather clamps instead of breaking the shader.
  sky.update(camera, 720, { foggyness: 5, cloudCoverage: -1 });
  expect(sky.sky.material.uniforms.turbidity.value).toBeCloseTo(10);
  expect(sky.sky.material.uniforms.cloudCoverage.value).toBe(0);
  sky.hide(); expect(sky.sky.visible).toBe(false);
  sky.dispose(); expect(scene.children).not.toContain(sky.sky);
});

test('world lighting swaps between the native sky bands and the physical sky by mode', () => {
  const scene = new Scene(), lighting = new WorldLighting(scene);
  const camera = new PerspectiveCamera(70, 1, .08, 650);
  camera.position.set(0, 10, 0); scene.add(camera); scene.updateMatrixWorld(true);
  const player = { x: 0, y: 0, z: 0 };
  const skies = () => {
    const native = scene.children.find((o: any) => o.name === 'Native sky bands');
    const physical = scene.children.find((o: any) => o.isSky);
    return { native: native as any, physical: physical as any };
  };
  expect(lighting.skyModeNow).toBe('native');
  // Without the imported timecycle there is no native sky source (the mesh stays hidden,
  // as in the real game before the timecycle loads); stub it so the swap is observable.
  lighting.nativeTimecycle = (() => ({
    top: [0.47, 0.66, 0.74], horizon: [0.78, 0.82, 0.73], ambient: [0.85, 0.88, 0.83],
    sunCore: [1, 0.93, 0.8], sunCorona: [1, 0.9, 0.7], sunSize: 1,
    skyColors: { top: [120, 170, 190], bottom: [200, 210, 180] },
  }) as any);
  lighting.update(720, player, camera);
  let s = skies();
  expect(s.native?.visible).toBe(true); expect(s.physical?.visible).toBe(false);
  lighting.setSkyMode('physical');
  expect(lighting.skyModeNow).toBe('physical');
  lighting.update(720, player, camera);
  s = skies();
  expect(s.native?.visible).toBe(false); expect(s.physical?.visible).toBe(true);
  lighting.setSkyMode('native');
  lighting.update(720, player, camera);
  s = skies();
  expect(s.native?.visible).toBe(true); expect(s.physical?.visible).toBe(false);
  lighting.dispose();
  expect(scene.children).not.toContain(s.native); expect(scene.children).not.toContain(s.physical);
});

// --- The v2.8.1 horizon regression: a reimplementation of the bundled three.js Sky fragment
// (Preetham) plus three's ACES + sRGB output, so the test can show what the shader actually
// paints for a view direction — the browser check's white sky is a number, not an opinion.
// Uniforms are the clear-weather ones (turbidity 2, rayleigh 1.3, mie 0.005, g 0.8, exposure 1.15).
const TOTAL_RAYLEIGH = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE_CONST = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
const STOCK_SUN_DISC_COS = 0.999956676946448443553574619906976478926848692873900859324;
/** The v2.8.2 fix, as shader options: the flattened Mie asymmetry g, the enlarged disc,
 * and the sun-fade. Defaults are the stock shader, so the existing horizon test is unaffected. */
function skyFragmentSRGB(dir: { x: number; y: number; z: number }, sun: { x: number; y: number; z: number }, horizon: readonly [number, number, number] | null, opts: { g?: number; discCos?: number; sunFade?: boolean } = {}): [number, number, number] {
  const g = opts.g ?? 0.8, discCos = opts.discCos ?? STOCK_SUN_DISC_COS;
  const PI = Math.PI;
  const vSunE = 1000 * Math.max(0, 1 - Math.pow(Math.E, -((1.6110731556870734 - Math.acos(Math.min(1, Math.max(-1, sun.y)))) / 1.5)));
  const vBetaR = TOTAL_RAYLEIGH.map(v => v * 1.3);
  const mieC = (0.2 * 2) * 10e-18;
  const vBetaM = MIE_CONST.map(k => 0.434 * mieC * k * 0.005);
  const zenithAngle = Math.acos(Math.max(0, dir.y));
  const inverse = 1.0 / (Math.cos(zenithAngle) + 0.15 * Math.pow(93.885 - (zenithAngle * 180 / PI), -1.253));
  const sR = 8.4e3 * inverse, sM = 1.25e3 * inverse;
  const Fex = [0, 1, 2].map(i => Math.exp(-(vBetaR[i] * sR + vBetaM[i] * sM)));
  const cosTheta = dir.x * sun.x + dir.y * sun.y + dir.z * sun.z;
  const rPhase = (3.0 / (16.0 * PI)) * (1.0 + Math.pow(cosTheta * 0.5 + 0.5, 2.0));
  const g2 = g * g, mPhase = (1 / (4 * PI)) * ((1 - g2) / Math.pow(1 - 2 * g * cosTheta + g2, 1.5));
  const ratio = [0, 1, 2].map(i => (vBetaR[i] * rPhase + vBetaM[i] * mPhase) / (vBetaR[i] + vBetaM[i]));
  let Lin = [0, 1, 2].map(i => Math.pow(Math.max(0, vSunE * ratio[i] * (1 - Fex[i])), 1.5));
  const mixF = Math.min(1, Math.max(0, Math.pow(1.0 - sun.y, 5.0)));
  Lin = Lin.map((v, i) => v * ((1 - mixF) + Math.pow(Math.max(0, vSunE * ratio[i] * Fex[i]), 0.5) * mixF));
  const L0 = Fex.map(v => 0.1 * v);
  const sundisc = Math.min(1, Math.max(0, (cosTheta - discCos) * 50000)) * 1;
  const sundiscColor = [0, 1, 2].map(i => 760 * sundisc * Math.min(vSunE * Fex[i], 80));
  // The v2.8.2 sun-fade: thin the scatter and fade it toward the horizon haze near a low
  // sun, before the disc is added — the disc keeps its full brightness.
  let scatter = [0, 1, 2].map(i => (Lin[i] + L0[i]) * 0.04);
  if (opts.sunFade && horizon) {
    const t = Math.min(1, Math.max(0, (sun.y - SUN_FADE_LOW_Y) / (SUN_FADE_HIGH_Y - SUN_FADE_LOW_Y)));
    const sunFade = Math.pow(Math.min(1, Math.max(0, cosTheta)), 6) * (1 - (t * t * (3 - 2 * t)));
    scatter = scatter.map(v => v * (1 - sunFade * 0.92));
    scatter = scatter.map((v, i) => v + (horizon[i] - v) * sunFade * 0.9);
  }
  let tex = [0, 1, 2].map(i => scatter[i] + sundiscColor[i] + [0, 0.0003, 0.00075][i]);
  if (horizon) {
    // The patch's hand-over: a cubic falloff of the smoothstep to SKY_HORIZON_BLEND_TOP.
    const t = Math.min(1, Math.max(0, dir.y / SKY_HORIZON_BLEND_TOP));
    const f = Math.pow(t * t * (3 - 2 * t), 3);
    tex = tex.map((v, i) => horizon[i] * (1 - f) + v * f);
  }
  return tex.map(v => {
    const c = v * 1.15;
    const aces = Math.min(1, Math.max(0, (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14)));
    const s = aces <= 0.0031308 ? 12.92 * aces : 1.055 * Math.pow(aces, 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, s)) * 255);
  }) as [number, number, number];
}
/** A view direction at `elevDeg` above the horizon, `azRelDeg` around from the sun's azimuth. */
function viewTowardSun(elevDeg: number, sun: { x: number; y: number; z: number }, azRelDeg = 0) {
  const sunAz = Math.atan2(sun.z, sun.x), el = elevDeg * Math.PI / 180, az = sunAz + azRelDeg * Math.PI / 180;
  return { x: Math.cos(el) * Math.cos(az), y: Math.sin(el), z: Math.cos(el) * Math.sin(az) };
}

test('physical sky patches the bundled Sky shader with a horizon haze and wires its colour', async () => {
  const { Sky } = await import('three/addons/objects/Sky.js');
  const stock = (Sky as any).SkyShader.fragmentShader as string;
  const patched = patchSkyFragmentShader(stock);
  expect(patched).not.toBeNull();
  expect(patched).toContain('uniform vec3 horizonColor;');
  expect(patched).toContain(`smoothstep( 0.0, ${SKY_HORIZON_BLEND_TOP}, direction.y )`);
  expect(patched).toContain('gl_FragColor = vec4( texColor, 1.0 );');
  // v2.8.2: the sun-fade (scatter thinned toward the horizon haze near a low sun, disc added
  // after) and the enlarged disc.
  expect(patched).toContain('vec3 scatterColor = ( Lin + L0 ) * 0.04;');
  expect(patched).toContain(`smoothstep( ${SUN_FADE_LOW_Y}, ${SUN_FADE_HIGH_Y}, vSunDirection.y )`);
  expect(patched).toContain('scatterColor = mix( scatterColor, horizonColor, sunFade * 0.9 );');
  expect(patched).toContain(`sunAngularDiameterCos = ${Math.cos(SUN_DISC_RADIUS_DEG * Math.PI / 180).toPrecision(17)}`);
  expect(patched).not.toContain('0.999956676946448443553574619906976478926848692873900859324');
  // A shader that no longer carries the anchors stays stock instead of a broken patch —
  // including a shader missing only one of the new anchors.
  expect(patchSkyFragmentShader('void main(){}')).toBeNull();
  expect(patchSkyFragmentShader(stock.replace('vec3 texColor = ( Lin + L0 ) * 0.04 + sundiscColor + vec3( 0.0, 0.0003, 0.00075 );', 'vec3 texColor = vec3( 0.0 );'))).toBeNull();
  expect(patchSkyFragmentShader(stock.replace('0.999956676946448443553574619906976478926848692873900859324', '0.5'))).toBeNull();
  const scene = new Scene(), sky = new PhysicalSky(scene);
  expect(sky.horizonPatched).toBe(true);
  const camera = new PerspectiveCamera(70, 1, .08, 650);
  camera.position.set(0, 10, 0); scene.add(camera); scene.updateMatrixWorld(true);
  const horizon = sampleTimecycle(390).horizon; // 06:30, the browser check's morning
  sky.update(camera, 390, { foggyness: 0, cloudCoverage: 0, horizon });
  const u = sky.sky.material.uniforms as any;
  expect(u.horizonColor.value.x).toBeCloseTo(horizon[0]);
  expect(u.horizonColor.value.y).toBeCloseTo(horizon[1]);
  expect(u.horizonColor.value.z).toBeCloseTo(horizon[2]);
  // No horizon supplied yet (before the timecycle loads): a sane default, not black.
  sky.update(camera, 720, { foggyness: 0, cloudCoverage: 0 });
  expect(u.horizonColor.value.x).toBeCloseTo(DEFAULT_SKY_HORIZON[0]);
  expect(u.horizonColor.value.y).toBeCloseTo(DEFAULT_SKY_HORIZON[1]);
  expect(u.horizonColor.value.z).toBeCloseTo(DEFAULT_SKY_HORIZON[2]);
  sky.dispose();
});

test('the morning horizon band is a haze, not a white sheet', () => {
  const sun = sampleSun(390).direction; // 06:30, sun ~10 deg up
  const horizon = sampleTimecycle(390).horizon;
  // The stock model at a ground-level view toward the low sun is pure white — the bug.
  const stock = skyFragmentSRGB(viewTowardSun(5, sun), sun, null);
  expect(stock[0]).toBeGreaterThanOrEqual(250);
  expect(stock[1]).toBeGreaterThanOrEqual(250);
  expect(stock[2]).toBeGreaterThanOrEqual(250);
  // With the horizon hand-over the same view is the authored sunrise haze, not white.
  const hazed = skyFragmentSRGB(viewTowardSun(5, sun), sun, horizon);
  expect(Math.max(...hazed)).toBeLessThan(245);
  expect(hazed[0] - hazed[2]).toBeGreaterThan(15); // warm sunrise haze, not neutral white
  // And the sky above the haze stays blue.
  const up = skyFragmentSRGB({ x: 0, y: 1, z: 0 }, sun, horizon);
  expect(up[2] - up[0]).toBeGreaterThan(60);
  const mid = skyFragmentSRGB(viewTowardSun(45, sun), sun, horizon);
  expect(mid[2]).toBeGreaterThan(mid[0]);
});

// v2.8.2 — the sunward white cone: the v2.8.1 elevation hand-over does not reach it, because
// above ~10 deg the Mie forward lobe + low-sun boost still saturate a wide cone around the sun
// to white, and the stock 1.07-degree disc is white on that white. The fix flattens the lobe
// while the sun is low, fades the scatter toward the horizon haze near the sun, and grows the
// disc — measured here with the same reimplementation, at the browser check's morning hours.
test('facing the morning sun is a warm glow with a visible disc, not a white sheet', () => {
  const fixedDiscCos = Math.cos(SUN_DISC_RADIUS_DEG * Math.PI / 180);
  for (const minutes of [390, 458, 475]) { // 06:30, 07:38, 07:55 — the check's times
    const sun = sampleSun(minutes).direction;
    const horizon = sampleTimecycle(minutes).horizon;
    const g = mieDirectionalGForSunElevation(sun.y);
    const fixed = { g, discCos: fixedDiscCos, sunFade: true };
    // The stock model toward the sun at 15-20 deg up is white — the bug, as a control.
    for (const el of [15, 20]) {
      const stock = skyFragmentSRGB(viewTowardSun(el, sun), sun, horizon);
      expect(Math.min(...stock)).toBeGreaterThanOrEqual(240);
    }
    // With the fix the same views are a warm glow: bright but not white, red over blue.
    for (const el of [15, 30]) {
      const glow = skyFragmentSRGB(viewTowardSun(el, sun), sun, horizon, fixed);
      expect(Math.max(...glow)).toBeLessThan(240);
      expect(glow[0]).toBeGreaterThan(glow[2]);
    }
    // The disc is full white and the sky 5 deg off it is the warm glow — a real contrast,
    // where the stock disc sat on a 253-255 sky and read as nothing.
    const disc = skyFragmentSRGB(sun, sun, horizon, fixed);
    expect(disc[0]).toBe(255); expect(disc[1]).toBe(255); expect(disc[2]).toBe(255);
    const nearSun = skyFragmentSRGB(viewTowardSun(Math.asin(sun.y) * 180 / Math.PI, sun, 5), sun, horizon, fixed);
    expect(Math.max(...nearSun)).toBeLessThan(240);
    expect(disc[0] - nearSun[0]).toBeGreaterThanOrEqual(20);
    expect(nearSun[0]).toBeGreaterThan(nearSun[2]);
    // And the sky away from the sun stays blue.
    const away = skyFragmentSRGB(viewTowardSun(30, sun, 180), sun, horizon, fixed);
    expect(away[2] - away[0]).toBeGreaterThan(60);
  }
  // Noon is byte-identical: the fade and the g flattening both switch off once the sun is high.
  const noon = sampleSun(720).direction, noonHorizon = sampleTimecycle(720).horizon;
  const noonFixed = { g: mieDirectionalGForSunElevation(noon.y), discCos: fixedDiscCos, sunFade: true };
  for (const dir of [viewTowardSun(15, noon), viewTowardSun(30, noon), viewTowardSun(30, noon, 180), { x: 0, y: 1, z: 0 }]) {
    expect(skyFragmentSRGB(dir, noon, noonHorizon, noonFixed)).toEqual(skyFragmentSRGB(dir, noon, noonHorizon));
  }
});
