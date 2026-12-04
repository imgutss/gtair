import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { sampleSun } from '../world/sun';
/** The weather the physical sky reads: the timecycle's haze and the cloud cover. */
export interface PhysicalSkyWeather { foggyness: number; cloudCoverage: number; }
/** three's Preetham physical sky (Rayleigh + Mie scattering, procedural clouds), driven by the
 * game's own sun and weather instead of a colour filter: the sun's path comes from
 * sampleSun(minutes), the haze from the timecycle's foggyness, the cloud cover from the weather.
 * It only supplies the scattered light and haze — the game's own sun (TexturedSun + coronas)
 * still draws the disc, so there is never a second sun. The box only has to contain the view:
 * it follows the camera, its faces sit well inside the far clip, and it draws first (like the
 * native sky bands) so the world paints over it. Its shader includes the tonemapping and
 * colorspace chunks, so it goes through the same ACES filmic pipeline as the lit world. */
export class PhysicalSky {
  readonly sky: Sky;
  private position = new THREE.Vector3();
  constructor(scene: THREE.Scene) {
    this.sky = new Sky();
    this.sky.scale.setScalar(120);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.sky.material.depthTest = false;
    this.sky.material.depthWrite = false;
    this.sky.material.uniforms.showSunDisc.value = 0;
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
    this.sky.visible = true;
  }
  hide() { this.sky.visible = false; }
  dispose() { this.sky.removeFromParent(); this.sky.geometry.dispose(); this.sky.material.dispose(); }
}
