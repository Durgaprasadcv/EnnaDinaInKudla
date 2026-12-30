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

/** Clock hour each preset is reached; the sky blends between them as time passes. */
export const PRESET_HOUR: Record<TimeOfDayId, number> = { morning: 7, noon: 12, sunset: 18, night: 21 };
const DAWN = 5; // night stays dark until now, then brightens into morning
export const MINUTES_PER_DAY = 12; // real minutes for one in-game day

const ca = new THREE.Color();
const cb = new THREE.Color();
/**
 * Where the sun (or, at night, the moon) stands over the real map: up in the east, over the south, down in the west.
 * `yawDeg` is how far the map is turned.
 */
export function realSunOffset(hours: number, yawDeg: number): [number, number, number] {
  const day = hours >= 6 && hours < 18.5;
  const arc = Math.PI * (day ? (hours - 6) / 12.5 : ((hours - 18.5 + 24) % 24) / 11.5);
  const east = Math.cos(arc) * 45, up = 8 + Math.sin(arc) * 38, south = 18;
  const yaw = (yawDeg * Math.PI) / 180;
  return [east * Math.cos(yaw) - south * Math.sin(yaw), up, east * Math.sin(yaw) + south * Math.cos(yaw)];
}

let windows: THREE.MeshStandardMaterial[] | null = null;

/** Blend between the two presets around `hours` (0-24) and return the night glow (0..1). */
export function applyTimeAt(hours: number, l: Lights): number {
  const stops = TIME_ORDER.map((id) => ({ id, h: PRESET_HOUR[id] }));
  let i = stops.findIndex((s, k) => {
    const next = stops[(k + 1) % stops.length].h + (k === stops.length - 1 ? 24 : 0);
    const h = hours < stops[0].h ? hours + 24 : hours;
    return h >= s.h && h < next;
  });
  if (i < 0) i = stops.length - 1;
  const a = TIME_OF_DAY[stops[i].id];
  const b = TIME_OF_DAY[stops[(i + 1) % stops.length].id];
  const h0 = i === stops.length - 1 ? DAWN + 24 : stops[i].h;
  const h1 = stops[(i + 1) % stops.length].h + (i === stops.length - 1 ? 24 : 0);
  const h = hours < stops[0].h ? hours + 24 : hours;
  const t = THREE.MathUtils.smoothstep((h - h0) / (h1 - h0), 0, 1);
  const lerp = (x: number, y: number) => x + (y - x) * t;
  const col = (x: string, y: string) => ca.set(x).lerp(cb.set(y), t);

  (l.scene.background as THREE.Color).copy(col(a.sky, b.sky));
  if (l.scene.fog instanceof THREE.Fog) l.scene.fog.color.copy(col(a.fog, b.fog));
  l.sun.color.copy(col(a.sun, b.sun));
  l.sun.intensity = lerp(a.sunIntensity, b.sunIntensity);
  l.sun.position.set(lerp(a.sunPos[0], b.sunPos[0]), lerp(a.sunPos[1], b.sunPos[1]), lerp(a.sunPos[2], b.sunPos[2]));
  l.hemi.color.copy(col(a.hemiSky, b.hemiSky));
  l.hemi.groundColor.copy(col(a.hemiGround, b.hemiGround));
  l.hemi.intensity = lerp(a.hemiIntensity, b.hemiIntensity);
  l.renderer.toneMappingExposure = lerp(a.exposure, b.exposure);

  const glow = lerp(a.glow, b.glow);
  if (!windows) {
    windows = [];
    l.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if ((o as THREE.Mesh).isMesh && o.name === 'window' && m && 'emissive' in m) {
        m.emissive.copy(WINDOW_GLOW);
        windows!.push(m);
      }
    });
  }
  for (const m of windows) m.emissiveIntensity = glow * 0.9;
  return glow;
}

export function clockText(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.floor((hours - h) * 60);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
