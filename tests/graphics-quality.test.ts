import { expect, test } from 'vitest';
import { Scene, PerspectiveCamera, ACESFilmicToneMapping, NoToneMapping } from 'three';
import { graphicsLevelFor, graphicsSettingsFor, GRAPHICS_SETTINGS } from '../src/render/graphicsQuality';
import { PhysicalSky } from '../src/render/PhysicalSky';
import { WorldLighting } from '../src/render/WorldLighting';
import { sampleSun } from '../src/world/sun';

test('graphics quality maps the port Visual Effects to tone mapping, exposure and sky', () => {
  expect(graphicsLevelFor('low')).toBe('low');
  expect(graphicsLevelFor('medium')).toBe('medium');
  expect(graphicsLevelFor('high')).toBe('high');
  expect(graphicsLevelFor('veryHigh')).toBe('high');
  expect(graphicsSettingsFor('low')).toEqual({ toneMapping: 'none', exposure: 1, physicalSky: false });
  expect(graphicsSettingsFor('medium')).toEqual({ toneMapping: 'aces', exposure: 1.1, physicalSky: false });
  expect(graphicsSettingsFor('high')).toEqual({ toneMapping: 'aces', exposure: 1.15, physicalSky: true });
  expect(GRAPHICS_SETTINGS.high.exposure).toBeGreaterThan(GRAPHICS_SETTINGS.medium.exposure);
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
  // The game's own sun sprite draws the disc; the physical sky must not draw a second one.
  expect(sky.sky.material.uniforms.showSunDisc.value).toBe(0);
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
