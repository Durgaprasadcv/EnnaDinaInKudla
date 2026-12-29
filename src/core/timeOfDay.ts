import * as THREE from 'three';

export type TimeOfDayId = 'morning' | 'noon' | 'sunset' | 'night';

interface Preset {
  label: string;
  sky: string;
  fog: string;
  sun: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  glow: number; // 0..1: how strongly lamps, bulbs and windows glow
}

export const TIME_OF_DAY: Record<TimeOfDayId, Preset> = {
  morning: { label: 'Morning', sky: '#bfe3f5', fog: '#dcecf3', sun: '#ffe2b8', sunIntensity: 1.6, sunPos: [-40, 22, 30], hemiSky: '#e4f2ff', hemiGround: '#6c7c4e', hemiIntensity: 0.85, exposure: 1.0, glow: 0 },
  noon: { label: 'Noon', sky: '#9ad1f5', fog: '#c2e3f8', sun: '#fff2d6', sunIntensity: 2.0, sunPos: [28, 42, 26], hemiSky: '#d9f0ff', hemiGround: '#6c7c4e', hemiIntensity: 0.95, exposure: 1.06, glow: 0 },
  sunset: { label: 'Sunset', sky: '#f2a46b', fog: '#e9b48d', sun: '#ff9a52', sunIntensity: 1.5, sunPos: [-60, 9, 10], hemiSky: '#ffc59a', hemiGround: '#5a4a3a', hemiIntensity: 0.6, exposure: 1.0, glow: 0.5 },
  night: { label: 'Night', sky: '#0e1a2e', fog: '#13213a', sun: '#9fb6ff', sunIntensity: 0.25, sunPos: [20, 40, -30], hemiSky: '#2a3d63', hemiGround: '#1c241c', hemiIntensity: 0.6, exposure: 1.15, glow: 1 },
};
export const TIME_ORDER: TimeOfDayId[] = ['morning', 'noon', 'sunset', 'night'];

export interface Lights {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  renderer: THREE.WebGLRenderer;
}

const WINDOW_GLOW = new THREE.Color('#ffcf7a');

/**
 * Applies a preset. Streetlight bulbs are unlit MeshBasicMaterial, so they already glow at night.
 * Building windows are meshes World names "window"; they get a warm emissive glow scaled by `glow`.
 */
export function applyTimeOfDay(id: TimeOfDayId, l: Lights): void {
  const p = TIME_OF_DAY[id];
  if (l.scene.background instanceof THREE.Color) l.scene.background.set(p.sky);
  else l.scene.background = new THREE.Color(p.sky);
  if (l.scene.fog instanceof THREE.Fog) l.scene.fog.color.set(p.fog);
  l.sun.color.set(p.sun);
  l.sun.intensity = p.sunIntensity;
  l.sun.position.set(...p.sunPos);
  l.hemi.color.set(p.hemiSky);
  l.hemi.groundColor.set(p.hemiGround);
  l.hemi.intensity = p.hemiIntensity;
  l.renderer.toneMappingExposure = p.exposure;

  l.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (!m || !('emissive' in m)) return;
    if (mesh.name !== 'window') return;
    m.emissive.copy(WINDOW_GLOW);
    m.emissiveIntensity = p.glow * 0.9;
  });
}
