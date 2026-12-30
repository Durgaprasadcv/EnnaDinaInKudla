import * as THREE from 'three';
import type { AABBCollider } from '../../core/types';
import type { TourLeg } from '../driveTour';
import { KUDLA_ROOFS, KUDLA_WALLS, pick } from '../kudlaPaint';
import { surfaceGrain } from '../surfaceGrain';
import { BAYS, STOREY, TREE_KINDS, houseMaterial, luck, treeGeometries } from './mapLook';

/** Baked by tools/bake-map.mjs into the gitignored public/map-local/. Metres from home, +X east, -Z north. */
/** One bit per cell, row by row from the map's north-west corner (-radiusM, -radiusM); base64. */
export interface SeaMask { cell: number; n: number; bits: string }

export interface MapManifest {
  version: 2;
  mapId?: string; // digest of the baked tiles and manifest; required for shared play
  yawDeg?: number; // how far the map is turned to fit the house; 0 has the gate facing south
  seaLevel?: number; // sea level in game heights (home is 0); ground below it is sea. Missing in older bakes
  seaMask?: SeaMask; // the sea in 50 m cells, for the minimap. Missing in older bakes
  tileSize: number;
  grid: number;
  radiusM: number;
  tiles: string[];
  overview: Array<{ w: number; p: number[] }>; // [x, z, ...], main roads only, for the minimap
  street: {
    lane: [x0: number, z0: number, x1: number, z1: number] | null; // private lane from the home gate to the road
    tour?: TourLeg[]; // local-only road legs: temple, tea shop, beach, home
    route: number[]; // x, y, z, ... every 6 m from the home gate to the friend; empty without one
    shops: number | null; // metres along the route with open roadside
    stops: number | null;
    friend: { house?: [x: number, y: number, z: number, yaw: number] | null; stand: [number, number, number]; car: [number, number, number]; yaw: number } | null;
    venue?: { stand: [number, number, number]; car: [number, number, number]; yaw: number } | null; // the friend with the Venue
    palms: Array<[x: number, y: number, z: number, height: number]>;
  };
}
interface MapTileData {
  id: string;
  i: number;
  j: number;
  heights: number[]; // grid x grid, row by row from the tile's north-west corner
  roads: Array<{ w: number; p: number[]; c?: 'lane' }>; // [x, z, ...]
  buildings: Array<{ h: number; y: number; p: number[] }>; // footprint [x, z, ...], base height y
  areas: Array<{ k: 'water' | 'sand'; y: number; p: number[] }>;
  trees?: number[]; // [x, z, kind, size, ...]
}
interface LoadedTile {
  data: MapTileData;
  group: THREE.Group;
  colliders: AABBCollider[];
  blockers: AABBCollider[];
  /** 2 m cells under a road, only for tiles that reach below sea level: those roads are bridges. */
  roadMask: Uint8Array | null;
}

const MASK_CELL = 2;
const DECK = 0.35; // bridge decks and drivable shore sit this far above the water
const KEEP = 2; // tiles further than this (in tiles) from the player are unloaded
const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: surfaceGrain(1, 1, 48) });
// Surf: a band of white foam and dark wet sand where the land meets the moving water line
groundMat.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, seaUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vShorePos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShorePos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vShorePos;\nuniform float uTime;\nuniform float uSeaY;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      float above = vShorePos.y - uSeaY;
      float wash = 0.25 + 0.2 * sin(uTime * 1.6 + vShorePos.x * 0.21 + vShorePos.z * 0.17); // the surf line runs in and out
      float foam = smoothstep(wash + 0.35, wash, above) * smoothstep(-0.3, 0.0, above);
      float wet = smoothstep(1.4, 0.2, above) * step(-0.3, above);
      diffuseColor.rgb *= 1.0 - wet * 0.35;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 0.97), foam * 0.85);`);
};
const shoulderMat = new THREE.MeshStandardMaterial({ color: '#8f7353', roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
const roadMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, map: surfaceGrain(1, 1, 36), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -12 }); // ribbon winding follows travel direction
const buildingMat = houseMaterial();
const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
const treeShapes = treeGeometries(); // shared by every tile, so never disposed
const WHITE = new THREE.Color('#ffffff');
const COLOR = new THREE.Color(); // scratch
const seaMat = new THREE.MeshStandardMaterial({ color: '#1f6f93', roughness: 0.2, metalness: 0.15 });

/** Shared by the sea and the ground shaders: time, and the water line as it rises and falls with the swell. */
const seaUniforms = { uTime: { value: 0 }, uSeaY: { value: -1e9 } };
const WAVES = `
  float waveHeight(vec2 p, float t) {
    return sin(p.x * 0.31 + t * 1.3) * sin(p.y * 0.23 - t * 0.9) * 0.6
         + sin((p.x + p.y) * 0.11 + t * 0.7) * 0.4
         + sin(p.x * 0.9 - p.y * 0.7 + t * 2.1) * 0.15;
  }`;

// Sea: rolling ripples bend the light and lighten the crests, so the surface moves and glints
seaMat.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, seaUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSeaPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeaPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vSeaPos;\nuniform float uTime;\n${WAVES}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float crest = waveHeight(vSeaPos.xz, uTime);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.62, 0.72), clamp(crest * 0.35 + 0.15, 0.0, 0.5));`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      float e = 0.6;
      float gx = waveHeight(vSeaPos.xz + vec2(e, 0.0), uTime) - waveHeight(vSeaPos.xz - vec2(e, 0.0), uTime);
      float gz = waveHeight(vSeaPos.xz + vec2(0.0, e), uTime) - waveHeight(vSeaPos.xz - vec2(0.0, e), uTime);
      normal = normalize(normal - (viewMatrix * vec4(gx, 0.0, gz, 0.0)).xyz * 0.35);`);
};
const areaMats = {
  water: new THREE.MeshStandardMaterial({ color: '#2b82a8', roughness: 0.25, metalness: 0.1 }),
  sand: new THREE.MeshStandardMaterial({ color: '#e3cf9a', roughness: 1 }),
};
const LUSH = new THREE.Color('#4f8a42');
const DRY = new THREE.Color('#86984f');
const SOIL = new THREE.Color('#a8694a');
const PAINT = new THREE.Color('#e9e2cf');
const ASPHALT = new THREE.Color('#51575b');
const PATH = new THREE.Color('#9c8f7a');
const CONCRETE = new THREE.Color('#b9b4aa');

/** The real neighbourhood, if the owner has baked one locally; otherwise null and the game keeps the road loop. */
export async function loadLocalMap(): Promise<MapWorld | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}map-local/manifest.json`);
    if (!res.ok) return null;
    const manifest = (await res.json()) as MapManifest; // the dev server answers index.html when missing: json() throws
    if (manifest.version !== 2) return null;
    const map = new MapWorld(manifest);
    await map.loadAround(0, 0);
    return map;
  } catch {
    return null;
  }
}

export class MapWorld {
  readonly group = new THREE.Group();
  private readonly known: Set<string>;
  private readonly loaded = new Map<string, LoadedTile>();
  private readonly pending = new Set<string>();
  private readonly retryAt = new Map<string, number>(); // tiles that failed wait before the next try
  /** Live arrays from the world snapshot; tiles add and remove their own colliders in place. */
  private solid: AABBCollider[] = [];
  private blockers: AABBCollider[] = [];

  constructor(readonly manifest: MapManifest) {
    this.group.name = 'real_map';
    this.known = new Set(manifest.tiles);
    if (manifest.seaLevel !== undefined) {
      // One sheet of sea at sea level over the whole map: the land rises above it, the coast and river mouths dip under
      const sea = new THREE.Mesh(new THREE.CircleGeometry(manifest.radiusM, 96).rotateX(-Math.PI / 2), seaMat);
      sea.position.y = manifest.seaLevel + 0.15;
      sea.name = 'sea';
      this.group.add(sea);
      this.sea = sea;
      seaUniforms.uSeaY.value = sea.position.y;
    }
  }

  attach(solid: AABBCollider[], blockers: AABBCollider[]): void {
    this.solid = solid;
    this.blockers = blockers;
    for (const t of this.loaded.values()) {
      solid.push(...t.colliders);
      blockers.push(...t.blockers);
    }
  }

  private sea: THREE.Mesh | null = null;

  /** Waves: a slow swell lifts the whole sea a little, so the water line laps up and down the beach. */
  animateSea(time: number): void {
    if (!this.sea) return;
    this.sea.position.y = this.manifest.seaLevel! + 0.15 + Math.sin(time * 0.55) * 0.12;
    seaUniforms.uTime.value = time;
    seaUniforms.uSeaY.value = this.sea.position.y;
  }

  /** Roughly how far the nearest sea is (8 m to 160 m), or Infinity; for the sound of the waves. */
  distanceToSea(x: number, z: number): number {
    const sea = this.manifest.seaLevel, s = this.manifest.tileSize;
    if (sea === undefined) return Infinity;
    for (const r of [8, 20, 40, 70, 110, 160]) {
      for (let k = 0; k < 12; k++) {
        const px = x + Math.cos((k / 12) * Math.PI * 2) * r, pz = z + Math.sin((k / 12) * Math.PI * 2) * r;
        const tile = this.loaded.get(`${Math.floor(px / s)}_${Math.floor(pz / s)}`);
        if (tile && this.surface(tile.data, px, pz) < sea) return r;
      }
    }
    return Infinity;
  }

  /** Real ground height, relative to home; null outside the map (the soft edge wall) or on a tile still loading. */
  heightAt = (x: number, z: number): number | null => {
    const { tileSize: s, radiusM } = this.manifest;
    if (Math.hypot(x, z) > radiusM) return null;
    const i = Math.floor(x / s), j = Math.floor(z / s);
    const tile = this.loaded.get(`${i}_${j}`);
    if (!tile) return null;
    const h = this.surface(tile.data, x, z);
    const sea = this.manifest.seaLevel;
    if (sea === undefined || h > sea + DECK) return h;
    // Below the water: a road there is a bridge you can drive on; anywhere else is sea, an edge like the map's
    if (!tile.roadMask) return null;
    const n = s / MASK_CELL, a = Math.floor((x - i * s) / MASK_CELL), b = Math.floor((z - j * s) / MASK_CELL);
    return tile.roadMask[Math.min(n - 1, b) * n + Math.min(n - 1, a)] ? sea + DECK : null;
  };

  /** Road height: the ground, or a bridge deck just above the water where the ground is under the sea. */
  private deck(d: MapTileData, x: number, z: number): number {
    const h = this.surface(d, x, z), sea = this.manifest.seaLevel;
    return sea === undefined ? h : Math.max(h, sea + DECK);
  }

  /** Mark the 2 m cells a tile's roads cover, if any of its ground lies below sea level. */
  private roadMaskFor(d: MapTileData): Uint8Array | null {
    const sea = this.manifest.seaLevel, s = this.manifest.tileSize;
    if (sea === undefined || !d.heights.some((h) => h < sea + DECK)) return null;
    const n = s / MASK_CELL, mask = new Uint8Array(n * n);
    for (const r of d.roads) {
      const reach = Math.ceil((r.w / 2 + 0.6) / MASK_CELL);
      for (let k = 1; k < r.p.length / 2; k++) {
        const ax = r.p[k * 2 - 2], az = r.p[k * 2 - 1], bx = r.p[k * 2], bz = r.p[k * 2 + 1];
        const steps = Math.ceil(Math.hypot(bx - ax, bz - az));
        for (let t = 0; t <= steps; t++) {
          const ca = Math.floor((ax + ((bx - ax) * t) / steps - d.i * s) / MASK_CELL);
          const cb = Math.floor((az + ((bz - az) * t) / steps - d.j * s) / MASK_CELL);
          for (let u = -reach; u <= reach; u++) for (let v = -reach; v <= reach; v++) {
            const A = ca + u, B = cb + v;
            if (A >= 0 && B >= 0 && A < n && B < n) mask[B * n + A] = 1;
          }
        }
      }
    }
    return mask;
  }

  /** Height of a tile's ground, on the same triangles it is drawn with. Just outside, the slope at its edge goes on. */
  private surface(d: MapTileData, x: number, z: number): number {
    const { tileSize: s, grid: g } = this.manifest;
    const fx = ((x - d.i * s) / s) * (g - 1), fz = ((z - d.j * s) / s) * (g - 1);
    const a = Math.max(0, Math.min(g - 2, Math.floor(fx))), b = Math.max(0, Math.min(g - 2, Math.floor(fz)));
    const tx = fx - a, tz = fz - b, h = d.heights;
    const right = h[b * g + a + 1], below = h[(b + 1) * g + a];
    if (tx + tz <= 1) return h[b * g + a] * (1 - tx - tz) + right * tx + below * tz;
    return h[(b + 1) * g + a + 1] * (tx + tz - 1) + below * (1 - tx) + right * (1 - tz);
  }

  /** Rain on the roads, 0 to 1: darker and shinier. */
  setWet(wet: number): void {
    roadMat.roughness = 0.92 - wet * 0.62;
    roadMat.color.setScalar(1 - wet * 0.38);
    groundMat.color.setScalar(1 - wet * 0.18);
  }

  /** Evening light in the windows, 0 to 1. */
  setGlow(glow: number): void {
    buildingMat.emissiveIntensity = glow * 0.85;
  }

  /** Distance from home to the edge of the map, for the turn-back message. */
  distanceToEdge(x: number, z: number): number {
    return this.manifest.radiusM - Math.hypot(x, z);
  }

  /** Load the 3 x 3 tiles around a point and wait for them (used before the game starts). */
  async loadAround(x: number, z: number): Promise<void> {
    await Promise.all(this.wanted(x, z).map((id) => this.load(id)));
  }

  /** Call every frame with the player's or vehicle's position. Loads nearby tiles, unloads far ones. */
  update(x: number, z: number): void {
    for (const id of this.wanted(x, z)) if (!this.loaded.has(id)) void this.load(id);
    const s = this.manifest.tileSize;
    const ci = Math.floor(x / s), cj = Math.floor(z / s);
    for (const [id, t] of this.loaded) {
      if (Math.max(Math.abs(t.data.i - ci), Math.abs(t.data.j - cj)) > KEEP) this.unload(id, t);
    }
  }

  private wanted(x: number, z: number): string[] {
    const s = this.manifest.tileSize;
    const ci = Math.floor(x / s), cj = Math.floor(z / s);
    const ids: string[] = [];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const id = `${ci + di}_${cj + dj}`;
      if (this.known.has(id)) ids.push(id);
    }
    return ids;
  }

  private async load(id: string): Promise<void> {
    if (this.loaded.has(id) || this.pending.has(id) || performance.now() < (this.retryAt.get(id) ?? 0)) return;
    this.pending.add(id);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}map-local/tiles/${id}.json`);
      const tile = this.build((await res.json()) as MapTileData);
      this.loaded.set(id, tile);
      this.group.add(tile.group);
      this.solid.push(...tile.colliders);
      this.blockers.push(...tile.blockers);
    } catch (err) {
      this.retryAt.set(id, performance.now() + 5000);
      console.warn(`map tile ${id} failed to load`, err);
    } finally {
      this.pending.delete(id);
    }
  }

  private unload(id: string, t: LoadedTile): void {
    this.loaded.delete(id);
    this.group.remove(t.group);
    t.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose(); // its shape is shared
      else (o as THREE.Mesh).geometry?.dispose();
    });
    const gone = new Set<AABBCollider>([...t.colliders, ...t.blockers]);
    for (const list of [this.solid, this.blockers]) {
      for (let k = list.length - 1; k >= 0; k--) if (gone.has(list[k])) list.splice(k, 1);
    }
  }

  private build(d: MapTileData): LoadedTile {
    const group = new THREE.Group();
    group.name = `map_tile_${d.id}`;
    const colliders: AABBCollider[] = [];
    const blockers: AABBCollider[] = [];
    const { tileSize: s, grid: g } = this.manifest;

    // Ground: one height grid per tile; neighbouring tiles share edge samples, so there are no seams
    const ground = new THREE.PlaneGeometry(s, s, g - 1, g - 1);
    ground.rotateX(-Math.PI / 2);
    const gp = ground.attributes.position;
    const groundUV = ground.attributes.uv;
    for (let k = 0; k < gp.count; k++) {
      gp.setY(k, d.heights[k]);
      groundUV.setXY(k, (gp.getX(k) + d.i * s + s / 2) / 7, (gp.getZ(k) + d.j * s + s / 2) / 7);
    }
    ground.translate(d.i * s + s / 2, 0, d.j * s + s / 2);
    ground.computeVertexNormals();
    // Grass that varies from lush to dry, with patches of red laterite soil
    const tints: number[] = [], tint = new THREE.Color();
    for (let k = 0; k < gp.count; k++) {
      const x = Math.round(gp.getX(k)), z = Math.round(gp.getZ(k)); // equal along shared edges
      const dry = 0.5 + 0.5 * Math.sin(x * 0.013 + Math.sin(z * 0.017) * 2) * Math.cos(z * 0.011);
      tint.copy(LUSH).lerp(DRY, dry * 0.75 + luck(x, z) * 0.25);
      if (luck(z, x) > 0.88) tint.lerp(SOIL, 0.55);
      tints.push(tint.r, tint.g, tint.b);
    }
    ground.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
    const groundMesh = new THREE.Mesh(ground, groundMat);
    groundMesh.receiveShadow = true;
    group.add(groundMesh);

    // Roads: ribbons three points wide, laid onto the ground triangles
    const pos: number[] = [], col: number[] = [], idx: number[] = [], roadUV: number[] = [];
    const edgePos: number[] = [], edgeIdx: number[] = [];
    for (const r of d.roads) {
      const n = r.p.length / 2, c = r.c === 'lane' ? CONCRETE : r.w <= 2.5 ? PATH : ASPHALT, start = pos.length / 3;
      for (let k = 0; k < n; k++) {
        // At the ends look one point further, as the last piece can be too short to show the direction
        const a = Math.max(0, k === n - 1 ? k - 2 : k - 1), b = Math.min(n - 1, k === 0 ? 2 : k + 1);
        const dx = r.p[b * 2] - r.p[a * 2], dz = r.p[b * 2 + 1] - r.p[a * 2 + 1], len = Math.hypot(dx, dz) || 1;
        // Bare earth along both edges, just under the tar
        if (r.w > 2.5) for (const across of [-0.5, 0.5]) {
          const wide = across * (r.w + 1.7), x = r.p[k * 2] + (dz / len) * wide, z = r.p[k * 2 + 1] - (dx / len) * wide;
          edgePos.push(x, this.surface(d, x, z) + 0.05, z);
          if (across > 0 && k > 0) {
            const v = edgePos.length / 3 - 4;
            edgeIdx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
          }
        }
        const past = k === 0 ? -0.5 : k === n - 1 ? 0.5 : 0; // overlap the next stretch, which may be in another tile
        for (const across of [-0.5, 0, 0.5]) {
          const x = r.p[k * 2] + (dx * past + dz * r.w * across) / len, z = r.p[k * 2 + 1] + (dz * past - dx * r.w * across) / len;
          pos.push(x, this.deck(d, x, z) + 0.1, z);
          const worn = across === 0 ? 0.96 : 1.08;
          col.push(c.r * worn, c.g * worn, c.b * worn);
          roadUV.push(x / 4, z / 4);
        }
        if (k === 0) continue;
        const v = start + k * 3;
        for (const q of [0, 1]) idx.push(v + q - 3, v + q - 2, v + q, v + q - 2, v + q + 1, v + q);
      }
    }
    if (edgeIdx.length) {
      const edges = new THREE.BufferGeometry();
      edges.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
      edges.setIndex(edgeIdx);
      edges.computeVertexNormals();
      const mesh = new THREE.Mesh(edges, shoulderMat);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    // Broken white line down the middle of the main roads
    for (const r of d.roads) {
      if (r.w < 7) continue;
      for (let k = 0; k + 3 < r.p.length; k += 6) {
        const [x, z, x2, z2] = r.p.slice(k, k + 4), len = Math.hypot(x2 - x, z2 - z) || 1, ox = ((z2 - z) / len) * 0.08, oz = (-(x2 - x) / len) * 0.08, v = pos.length / 3;
        for (const [px, pz] of [[x + ox, z + oz], [x - ox, z - oz], [x2 + ox, z2 + oz], [x2 - ox, z2 - oz]]) {
          pos.push(px, this.surface(d, px, pz) + 0.125, pz);
          col.push(PAINT.r, PAINT.g, PAINT.b);
          roadUV.push(px / 4, pz / 4);
        }
        idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    if (idx.length) {
      const roads = new THREE.BufferGeometry();
      roads.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      roads.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      roads.setAttribute('uv', new THREE.Float32BufferAttribute(roadUV, 2));
      roads.setIndex(idx);
      roads.computeVertexNormals();
      const mesh = new THREE.Mesh(roads, roadMat);
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // Buildings: painted walls with windows from one shared texture, tiled hip roofs on small houses, slabs with
    // a water tank on the rest. All in one mesh, built by hand because a tile can hold hundreds.
    const at: number[] = [], nrm: number[] = [], paint: number[] = [], uv: number[] = [];
    const wall = new THREE.Color(), roof = new THREE.Color();
    const corner = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, u = 0, v = 0): void => {
      at.push(x, y, z);
      nrm.push(nx, ny, nz);
      paint.push(c.r, c.g, c.b);
      uv.push(u, v); // 0, 0 is plain wall
    };
    const a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), c3 = new THREE.Vector3(), n3 = new THREE.Vector3();
    const face = (p: readonly number[], q: readonly number[], r: readonly number[], c: THREE.Color): void => {
      a3.fromArray(p);
      n3.crossVectors(b3.fromArray(q).sub(a3), c3.fromArray(r).sub(a3)).normalize();
      for (const v of [p, q, r]) corner(v[0], v[1], v[2], n3.x, n3.y, n3.z, c);
    };
    const quad = (p: readonly number[], q: readonly number[], r: readonly number[], s2: readonly number[], c: THREE.Color): void => {
      face(p, q, r, c);
      face(p, r, s2, c);
    };
    d.buildings.forEach((b, n) => {
      const ring: THREE.Vector2[] = [];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let k = 0; k < b.p.length; k += 2) {
        ring.push(new THREE.Vector2(b.p[k], b.p[k + 1]));
        minX = Math.min(minX, b.p[k]); maxX = Math.max(maxX, b.p[k]);
        minZ = Math.min(minZ, b.p[k + 1]); maxZ = Math.max(maxZ, b.p[k + 1]);
      }
      const signed = THREE.ShapeUtils.area(ring), area = Math.abs(signed);
      if (signed < 0) ring.reverse(); // one winding, so every wall faces outward
      const seed = d.i * 7919 + d.j * 104729 + n, filled = area / ((maxX - minX) * (maxZ - minZ));
      wall.set(pick(KUDLA_WALLS, seed)).lerp(WHITE, 0.12 + luck(seed) * 0.25); // sun-bleached, each a little different
      const top = b.y + b.h, foot = b.y - 0.5;
      const cx = ring.reduce((s3, p) => s3 + p.x, 0) / ring.length, cz = ring.reduce((s3, p) => s3 + p.y, 0) / ring.length;

      let longest = 0, front = 0, doorAt = 0.5;
      ring.forEach((p, k) => { const len = p.distanceTo(ring[(k + 1) % ring.length]); if (len > longest) [longest, front] = [len, k]; });
      ring.forEach((p, k) => {
        const q = ring[(k + 1) % ring.length], len = p.distanceTo(q) || 1;
        const nx = (q.y - p.y) / len, nz = -(q.x - p.x) / len;
        // Whole windows only, lined up under the roof; short walls and sheds stay plain
        const bays = len < 2 || area < 22 ? 0 : Math.max(k === front ? 2 : 1, Math.round(len / 3.4));
        if (k === front && bays) doorAt = Math.floor(bays / 2) / bays; // between two windows
        const u0 = Math.floor(luck(seed, k) * BAYS) / BAYS, u1 = u0 + bays / BAYS;
        // Whole storeys carry windows; what is left below them, down into the slope, stays plain
        const ground = Math.max(this.surface(d, p.x, p.y), this.surface(d, q.x, q.y), this.surface(d, (p.x + q.x) / 2, (p.y + q.y) / 2));
        const storeys = Math.max(1, Math.floor((top - ground + 0.5) / STOREY)), low = Math.max(foot, top - storeys * STOREY), v0 = 1 - (top - low) / (STOREY * 2);
        for (const [v, y, u, t] of [[p, low, u0, v0], [p, top, u0, 1], [q, top, u1, 1], [p, low, u0, v0], [q, top, u1, 1], [q, low, u1, v0]] as const) {
          corner(v.x, y, v.y, nx, 0, nz, wall, bays ? u : 0, bays ? t : 0);
        }
        if (low > foot) quad([p.x, foot, p.y], [p.x, low, p.y], [q.x, low, q.y], [q.x, foot, q.y], wall);
      });

      // Eaves reach past the walls
      const eave = ring.map((p) => {
        const r = Math.hypot(p.x - cx, p.y - cz) || 1, out = 1 + 0.45 / r;
        return [cx + (p.x - cx) * out, cz + (p.y - cz) * out] as const;
      });
      const tiled = area < 190 && ring.length <= 6 && filled > 0.7;
      roof.copy(tiled ? COLOR.set(pick(KUDLA_ROOFS, seed)) : CONCRETE);
      const edge = tiled ? top - 0.05 : top + 0.22;
      eave.forEach(([x, z], k) => {
        const [x2, z2] = eave[(k + 1) % eave.length];
        quad([x, top - 0.15, z], [x, edge, z], [x2, edge, z2], [x2, top - 0.15, z2], roof);
        const p = ring[k], q = ring[(k + 1) % ring.length];
        quad([x, top - 0.15, z], [x2, top - 0.15, z2], [q.x, top - 0.15, q.y], [p.x, top - 0.15, p.y], WHITE); // underside
        if (tiled) face([x, edge, z], [cx, top + Math.min(2.4, Math.sqrt(area) * 0.2), cz], [x2, edge, z2], roof);
      });
      if (!tiled) {
        for (const f of THREE.ShapeUtils.triangulateShape(ring, [])) for (const k of [f[2], f[1], f[0]]) corner(eave[k][0], edge, eave[k][1], 0, 1, 0, roof);
        if (area > 60 && luck(seed, 5) < 0.6 && filled > 0.55) { // rooftop water tank
          const w = 0.6, h = edge + 1.3, dark = COLOR.set(luck(seed, 6) < 0.7 ? '#2b2f33' : '#d9d6cc');
          const base = [[cx - w, cz - w], [cx + w, cz - w], [cx + w, cz + w], [cx - w, cz + w]];
          base.forEach(([x, z], k) => { const [x2, z2] = base[(k + 1) % 4]; quad([x, edge, z], [x, h, z], [x2, h, z2], [x2, edge, z2], dark); });
          quad([cx - w, h, cz - w], [cx - w, h, cz + w], [cx + w, h, cz + w], [cx + w, h, cz - w], dark);
        }
      }

      // Front door near the middle of the longest wall, standing on the ground there
      if (area >= 22) {
        const p = ring[front], q = ring[(front + 1) % ring.length], len = longest || 1;
        const nx = (q.y - p.y) / len, nz = -(q.x - p.x) / len, tx = (q.x - p.x) / len, tz = (q.y - p.y) / len;
        const mx = p.x + (q.x - p.x) * doorAt, mz = p.y + (q.y - p.y) * doorAt, y = Math.max(b.y, this.surface(d, mx + nx * 0.6, mz + nz * 0.6));
        const board = (half: number, low: number, high: number, off: number, c: THREE.Color): void => {
          const [x, z] = [mx + nx * off, mz + nz * off];
          quad([x - tx * half, low, z - tz * half], [x - tx * half, high, z - tz * half], [x + tx * half, high, z + tz * half], [x + tx * half, low, z + tz * half], c);
        };
        if (top - y > 2.4) {
          board(0.75, y - 0.3, y + 2.3, 0.05, COLOR.set('#d8cfbd'));
          board(0.55, y, y + 2.1, 0.09, COLOR.set(luck(seed, 8) < 0.5 ? '#6b4329' : '#4a5a50'));
        }
      }

      const box: AABBCollider = { id: `map_${d.id}_${n}`, minX, maxX, minZ, maxZ, minY: foot, maxY: top, poly: b.p };
      colliders.push(box);
      blockers.push(box); // the cameras test the true outline (rayIntoFootprint), so every building keeps the lens out
    });
    if (at.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const mesh = new THREE.Mesh(geometry, buildingMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // Trees, drawn many at a time
    const trees = d.trees ?? [];
    for (let kind = 0; kind < TREE_KINDS; kind++) {
      const list: number[] = [];
      for (let k = 0; k < trees.length; k += 4) if (trees[k + 2] === kind) list.push(k);
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(treeShapes[kind], treeMat, list.length);
      const place = new THREE.Object3D();
      list.forEach((k, n) => {
        const [x, z, size] = [trees[k], trees[k + 1], trees[k + 3]], y = this.surface(d, x, z);
        place.position.set(x, y, z);
        place.rotation.y = luck(x, z) * Math.PI * 2;
        place.scale.set(size, size * (0.9 + luck(z, x) * 0.25), size);
        place.updateMatrix();
        mesh.setMatrixAt(n, place.matrix);
        mesh.setColorAt(n, COLOR.setScalar(0.85 + luck(x + z) * 0.3));
        colliders.push({ id: `tree_${d.id}_${k}`, minX: x - 0.25, maxX: x + 0.25, minZ: z - 0.25, maxZ: z + 0.25, minY: y - 1, maxY: y + 3 });
      });
      mesh.castShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }

    // Water, beach sand and green areas: flat shapes just above the ground
    for (const a of d.areas) {
      const shape = new THREE.Shape();
      for (let k = 0; k < a.p.length; k += 2) (k ? shape.lineTo : shape.moveTo).call(shape, a.p[k], -a.p[k + 1]);
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, a.y + 0.03, 0);
      const mesh = new THREE.Mesh(geo, areaMats[a.k]);
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    return { data: d, group, colliders, blockers, roadMask: this.roadMaskFor(d) };
  }
}
