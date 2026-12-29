import * as THREE from 'three';
import type { AABBCollider } from '../../core/types';
import { KUDLA_ROOFS, KUDLA_WALLS, pick } from '../kudlaPaint';
import { surfaceGrain } from '../surfaceGrain';

/** Baked by tools/bake-map.mjs into the gitignored public/map-local/. Metres from home, +X east, -Z north. */
export interface MapManifest {
  version: 2;
  yawDeg?: number; // how far the map is turned to fit the house; 0 has the gate facing south
  tileSize: number;
  grid: number;
  radiusM: number;
  tiles: string[];
  overview: Array<{ w: number; p: number[] }>; // [x, z, ...], main roads only, for the minimap
  street: {
    lane: [x0: number, z0: number, x1: number, z1: number] | null; // private lane from the home gate to the road
    route: number[]; // x, y, z, ... every 6 m from the home gate to the friend; empty without one
    shops: number | null; // metres along the route with open roadside
    stops: number | null;
    friend: { house?: [x: number, y: number, z: number, yaw: number] | null; stand: [number, number, number]; car: [number, number, number]; yaw: number } | null;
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
}
interface LoadedTile {
  data: MapTileData;
  group: THREE.Group;
  colliders: AABBCollider[];
  blockers: AABBCollider[];
}

const KEEP = 2; // tiles further than this (in tiles) from the player are unloaded
const groundMat = new THREE.MeshStandardMaterial({ color: '#73935b', roughness: 0.95, map: surfaceGrain(1, 1, 48) });
const roadMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, map: surfaceGrain(1, 1, 36), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -12 }); // ribbon winding follows travel direction
const buildingMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
const areaMats = {
  water: new THREE.MeshStandardMaterial({ color: '#2b82a8', roughness: 0.25, metalness: 0.1 }),
  sand: new THREE.MeshStandardMaterial({ color: '#e3cf9a', roughness: 1 }),
};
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
  }

  attach(solid: AABBCollider[], blockers: AABBCollider[]): void {
    this.solid = solid;
    this.blockers = blockers;
    for (const t of this.loaded.values()) {
      solid.push(...t.colliders);
      blockers.push(...t.blockers);
    }
  }

  /** Real ground height, relative to home; null outside the map (the soft edge wall) or on a tile still loading. */
  heightAt = (x: number, z: number): number | null => {
    const { tileSize: s, radiusM } = this.manifest;
    if (Math.hypot(x, z) > radiusM) return null;
    const i = Math.floor(x / s), j = Math.floor(z / s);
    const tile = this.loaded.get(`${i}_${j}`);
    return tile ? this.surface(tile.data, x, z) : null;
  };

  /** Height of a tile's ground, on the same triangles it is drawn with. Points just outside use its edge. */
  private surface(d: MapTileData, x: number, z: number): number {
    const { tileSize: s, grid: g } = this.manifest;
    const fx = Math.max(0, Math.min(g - 1, ((x - d.i * s) / s) * (g - 1))), fz = Math.max(0, Math.min(g - 1, ((z - d.j * s) / s) * (g - 1)));
    const a = Math.min(g - 2, Math.floor(fx)), b = Math.min(g - 2, Math.floor(fz));
    const tx = fx - a, tz = fz - b, h = d.heights;
    const right = h[b * g + a + 1], below = h[(b + 1) * g + a];
    if (tx + tz <= 1) return h[b * g + a] * (1 - tx - tz) + right * tx + below * tz;
    return h[(b + 1) * g + a + 1] * (tx + tz - 1) + below * (1 - tx) + right * (1 - tz);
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
    t.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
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
    const groundMesh = new THREE.Mesh(ground, groundMat);
    groundMesh.receiveShadow = true;
    group.add(groundMesh);

    // Roads: ribbons three points wide, laid onto the ground triangles
    const pos: number[] = [], col: number[] = [], idx: number[] = [], uv: number[] = [];
    for (const r of d.roads) {
      const n = r.p.length / 2, c = r.c === 'lane' ? CONCRETE : r.w <= 2.5 ? PATH : ASPHALT, start = pos.length / 3;
      for (let k = 0; k < n; k++) {
        // At the ends look one point further, as the last piece can be too short to show the direction
        const a = Math.max(0, k === n - 1 ? k - 2 : k - 1), b = Math.min(n - 1, k === 0 ? 2 : k + 1);
        const dx = r.p[b * 2] - r.p[a * 2], dz = r.p[b * 2 + 1] - r.p[a * 2 + 1], len = Math.hypot(dx, dz) || 1;
        const past = k === 0 ? -0.5 : k === n - 1 ? 0.5 : 0; // overlap the next stretch, which may be in another tile
        for (const across of [-0.5, 0, 0.5]) {
          const x = r.p[k * 2] + (dx * past + dz * r.w * across) / len, z = r.p[k * 2 + 1] + (dz * past - dx * r.w * across) / len;
          pos.push(x, this.surface(d, x, z) + 0.1, z);
          const wornEdge = across === 0 ? 0.96 : 1.08;
          col.push(c.r * wornEdge, c.g * wornEdge, c.b * wornEdge);
          uv.push(x / 4, z / 4);
        }
        if (k === 0) continue;
        const v = start + k * 3;
        for (const q of [0, 1]) idx.push(v + q - 3, v + q - 2, v + q, v + q - 2, v + q + 1, v + q);
      }
    }
    if (idx.length) {
      const roads = new THREE.BufferGeometry();
      roads.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      roads.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      roads.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      roads.setIndex(idx);
      roads.computeVertexNormals();
      const mesh = new THREE.Mesh(roads, roadMat);
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // Buildings: walls in Kudla paint with a flat roof, all in one mesh. A tile can hold hundreds, so build it directly.
    const at: number[] = [], nrm: number[] = [], paint: number[] = [];
    const wall = new THREE.Color(), roof = new THREE.Color(), sill = new THREE.Color();
    const darkGlass = new THREE.Color('#456166');
    const paintedTrim = new THREE.Color('#c7bca4');
    const corner = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color): void => {
      at.push(x, y, z);
      nrm.push(nx, ny, nz);
      paint.push(c.r, c.g, c.b);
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
      const seed = d.i * 7919 + d.j * 104729 + n;
      wall.set(pick(KUDLA_WALLS, seed));
      if (area < 160) roof.set(pick(KUDLA_ROOFS, seed));
      else roof.copy(CONCRETE);
      const top = b.y + b.h, foot = b.y - 0.5;
      sill.copy(wall).multiplyScalar(0.68);
      const detailed = area > 28 && area < 430 && b.h >= 2.55;
      ring.forEach((p, k) => {
        const q = ring[(k + 1) % ring.length];
        const len = p.distanceTo(q);
        if (len < 0.001) return;
        const dx = (q.x - p.x) / len, dz = (q.y - p.y) / len;
        const nx = dz, nz = -dx;
        const panel = (start: number, end: number, lower: number, upper: number, offset: number, color: THREE.Color): void => {
          for (const [u, y] of [[start, lower], [start, upper], [end, upper], [start, lower], [end, upper], [end, lower]]) {
            corner(p.x + dx * u + nx * offset, y, p.y + dz * u + nz * offset, nx, 0, nz, color);
          }
        };
        panel(0, len, foot, top, 0, wall);
        if (!detailed || len < 2.35) return;
        panel(0, len, top - 0.14, top, 0.012, sill);
        const openings = Math.min(3, Math.max(1, Math.floor(len / 3.1)));
        const levels = b.h >= 5.5 ? 2 : 1;
        for (let floor = 0; floor < levels; floor++) {
          for (let column = 0; column < openings; column++) {
            const middle = len * (column + 0.5) / openings;
            const grade = this.surface(d, p.x + dx * middle, p.y + dz * middle);
            const lower = Math.max(b.y, grade) + 0.88 + floor * 2.55;
            const upper = Math.min(lower + 0.95, top - 0.40);
            if (upper - lower < 0.52) continue;
            panel(middle - 0.55, middle + 0.55, lower - 0.10, upper + 0.07, 0.018, paintedTrim);
            panel(middle - 0.47, middle + 0.47, lower, upper, 0.023, darkGlass);
          }
        }
      });
      for (const face of THREE.ShapeUtils.triangulateShape(ring, [])) for (const k of [face[2], face[1], face[0]]) corner(ring[k].x, top, ring[k].y, 0, 1, 0, roof);

      const box: AABBCollider = { id: `map_${d.id}_${n}`, minX, maxX, minZ, maxZ, minY: foot, maxY: top, poly: b.p };
      colliders.push(box);
      // ponytail: the camera ray only knows boxes, so only box-like buildings block it; polygon camera rays if clipping shows
      if (area / ((maxX - minX) * (maxZ - minZ)) > 0.7) blockers.push(box);
    });
    if (at.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
      const mesh = new THREE.Mesh(geometry, buildingMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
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

    return { data: d, group, colliders, blockers };
  }
}
