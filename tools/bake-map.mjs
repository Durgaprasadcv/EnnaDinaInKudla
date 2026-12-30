// Turn public/map-local/raw/ into game tiles in public/map-local/tiles/ plus manifest.json.
// `npm run map:bake`. Coordinates are metres from home (+X east, -Z north); heights are relative to home.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { CHUNK as TILE, DEM_ZOOM, OUT, RAW, clipToSquare, decodePng, joinRings, lat2tile, lon2tile, projector, readConfig, terrarium } from './map-common.mjs';

const PLOT = 44;        // metres around home kept level at height 0: the plot plus one height-grid cell
const BLEND = 45;       // then blend back to real terrain over this distance
const ROAD_CLEAR = 13;  // road points this close to home are dropped (the courtyard replaces them)
const GRID = 33;        // height samples per tile side (about 16 m apart)
const STEP = 3;         // roads are split into segments no longer than this, so they follow the hills
const DRIVE = 3.5;      // roads at least this wide can carry the route to the friend

const cfg = readConfig();
const radiusM = cfg.radiusKm * 1000;
const { toM, toLatLon } = projector(cfg);
const yaw = (cfg.yawDeg * Math.PI) / 180;
const [ox, oz] = cfg.offsetM;
const cos = Math.cos(yaw), sin = Math.sin(yaw);
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

// Plain metres -> game metres (rotate by yawDeg, then shift by offsetM) and back
const toGame = (lat, lon) => {
  const [x, z] = toM(lat, lon);
  return [x * cos - z * sin - ox, x * sin + z * cos - oz];
};
const fromGame = (gx, gz) => {
  const x = gx + ox, z = gz + oz;
  return toLatLon(x * cos + z * sin, -x * sin + z * cos);
};

// ---------- elevation ----------
const dem = new Map();
for (const f of readdirSync(RAW)) {
  const m = f.match(/^dem_(\d+)_(\d+)_(\d+)\.png$/);
  if (m && +m[1] === DEM_ZOOM) dem.set(`${m[2]}_${m[3]}`, decodePng(readFileSync(`${RAW}/${f}`)));
}
if (dem.size === 0) throw new Error(`No elevation tiles in ${RAW}. Run npm run map:fetch first.`);
const pixel = (px, py) => {
  const t = dem.get(`${Math.floor(px / 256)}_${Math.floor(py / 256)}`);
  if (!t) return null;
  const i = ((Math.floor(py) % 256) * t.width + (Math.floor(px) % 256)) * t.channels;
  return terrarium(t.px[i], t.px[i + 1], t.px[i + 2]);
};
const elevAt = (lat, lon) => {
  const fx = lon2tile(lon, DEM_ZOOM) * 256 - 0.5, fy = lat2tile(lat, DEM_ZOOM) * 256 - 0.5;
  const x = Math.floor(fx), y = Math.floor(fy), tx = fx - x, ty = fy - y;
  const s = [pixel(x, y), pixel(x + 1, y), pixel(x, y + 1), pixel(x + 1, y + 1)];
  if (s.some((v) => v === null)) return s.find((v) => v !== null) ?? 0;
  return (s[0] * (1 - tx) + s[1] * tx) * (1 - ty) + (s[2] * (1 - tx) + s[3] * tx) * ty;
};
// The source data is bumpy (it sees roofs and trees), so average a small neighbourhood
const smooth = (gx, gz) => {
  let sum = 0;
  for (const dx of [-14, 0, 14]) for (const dz of [-14, 0, 14]) sum += elevAt(...fromGame(gx + dx, gz + dz));
  return sum / 9;
};
const home = smooth(0, 0);
const terrain = (gx, gz) => {
  const d = Math.hypot(gx, gz);
  if (d < PLOT) return 0;
  const real = smooth(gx, gz) - home;
  if (d > PLOT + BLEND) return real;
  const t = (d - PLOT) / BLEND;
  return real * t * t * (3 - 2 * t);
};

// The game draws the ground as triangles between grid samples; use exactly that surface for everything placed on it
const samples = new Map();
const CELL = TILE / (GRID - 1);
const sample = (a, b) => {
  const key = `${a}_${b}`;
  if (!samples.has(key)) samples.set(key, r2(terrain(a * CELL, b * CELL)));
  return samples.get(key);
};
const heightAt = (x, z) => {
  const a = Math.floor(x / CELL), b = Math.floor(z / CELL), tx = x / CELL - a, tz = z / CELL - b;
  const right = sample(a + 1, b), below = sample(a, b + 1);
  if (tx + tz <= 1) return sample(a, b) * (1 - tx - tz) + right * tx + below * tz;
  return sample(a + 1, b + 1) * (tx + tz - 1) + below * (1 - tx) + right * (1 - tz);
};

// ---------- OpenStreetMap ----------
const ways = new Map();
const lakes = new Map();
for (const f of readdirSync(RAW)) {
  if (!/^osm_(\d+_)?-?\d+_-?\d+\.json$/.test(f)) continue;
  for (const el of JSON.parse(readFileSync(`${RAW}/${f}`, 'utf8')).elements ?? []) {
    if (el.type === 'way' && el.geometry?.length > 1) ways.set(el.id, el);
    if (el.type === 'relation' && el.tags?.natural === 'water') lakes.set(el.id, el);
  }
}

const ROAD_WIDTH = {
  motorway: 10, trunk: 10, primary: 9, secondary: 8, tertiary: 7, unclassified: 5.5, residential: 5.5,
  living_street: 5, service: 4, track: 3.5, pedestrian: 3, footway: 2, path: 2, cycleway: 2, steps: 2,
};
const tiles = new Map();
const tileAt = (key) => {
  if (!tiles.has(key)) tiles.set(key, { roads: [], buildings: [], areas: [] });
  return tiles.get(key);
};
const tileOf = (x, z) => tileAt(`${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`);
const inside = (x, z) => Math.hypot(x, z) <= radiusM;
const closed = (g) => g.length > 3 && g[0].lat === g.at(-1).lat && g[0].lon === g.at(-1).lon;
const overview = [];

/** Coarse lookup of points by place, so nearby ones are found without scanning the whole map. */
const index = (cell) => {
  const map = new Map();
  return {
    add: (x, z, value) => {
      const key = `${Math.floor(x / cell)}_${Math.floor(z / cell)}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push([x, z, value]);
    },
    near: function* (x, z, reach) {
      for (let i = Math.floor((x - reach) / cell); i <= Math.floor((x + reach) / cell); i++) {
        for (let j = Math.floor((z - reach) / cell); j <= Math.floor((z + reach) / cell); j++) yield* map.get(`${i}_${j}`) ?? [];
      }
    },
  };
};
const roadPoints = index(20); // value: width
const houses = index(20);     // value: house
const osmHouses = [];

/** Densify a road, drop the home clearing, then cut it into runs that each stay in one tile. */
const addRoad = (width, pts, kind) => {
  let run = null, runKey = null;
  // Filed under the tile its points were counted in. Going by the points themselves is wrong when they lie on a border:
  // the whole run could end up next door, at the height of another hill
  const flush = () => { if (run && run.length >= 4) tileAt(runKey).roads.push({ w: width, p: run, ...(kind && { c: kind }) }); run = null; };
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      if (Math.hypot(x, z) < ROAD_CLEAR || !inside(x, z)) { flush(); continue; }
      const key = `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`;
      const point = [r1(x), r1(z)];
      roadPoints.add(x, z, width);
      if (run && key !== runKey) {
        // Cut exactly on the border between tiles, so both halves meet without a gap
        const [px, pz] = run.slice(-2);
        const cut = (from, to) => {
          const [a, b] = [Math.floor(from / TILE), Math.floor(to / TILE)];
          return a === b ? 1 : (Math.max(a, b) * TILE - from) / (to - from);
        };
        const t = Math.max(0, Math.min(cut(px, x), cut(pz, z)));
        const border = [r2(px + (x - px) * t), r2(pz + (z - pz) * t)];
        run.push(...border);
        flush();
        run = [...border, ...point];
        runKey = key;
        continue;
      }
      if (!run) { run = []; runKey = key; }
      run.push(...point);
    }
  }
  flush();
};
/** Cut an area into the tiles it covers. Water lies flat at its lowest shore. */
const addArea = (kind, ring) => {
  const y = r2(Math.min(...ring.map(([x, z]) => heightAt(x, z))));
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  for (let i = Math.floor(Math.min(...xs) / TILE); i <= Math.floor(Math.max(...xs) / TILE); i++) {
    for (let j = Math.floor(Math.min(...zs) / TILE); j <= Math.floor(Math.max(...zs) / TILE); j++) {
      const part = clipToSquare(ring, i * TILE, j * TILE, TILE);
      if (part.length > 2) tileOf((i + 0.5) * TILE, (j + 0.5) * TILE).areas.push({ k: kind, y, p: part.flatMap(([x, z]) => [r1(x), r1(z)]) });
    }
  }
};

// Drivable road network, for the route between home and the friend
const graph = new Map();
const link = (p, q) => {
  const [a, b] = [p, q].map(([x, z]) => `${r1(x)},${r1(z)}`);
  const len = Math.hypot(p[0] - q[0], p[1] - q[1]);
  for (const [from, at, to] of [[a, p, b], [b, q, a]]) {
    if (!graph.has(from)) graph.set(from, { at, next: [] });
    graph.get(from).next.push([to, len]);
  }
};
const NEAR_HOME = 4000;
const roadLines = [];
const tourRoads = [];
const beachRings = [];

for (const w of ways.values()) {
  const t = w.tags ?? {};
  const pts = w.geometry.map((g) => toGame(g.lat, g.lon));
  if (t.highway) {
    const width = ROAD_WIDTH[t.highway.replace('_link', '')];
    if (!width || t.area === 'yes') continue;
    if (width >= 5) overview.push({ w: width, p: pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1).flatMap(([x, z]) => [Math.round(x), Math.round(z)]) });
    if (width >= DRIVE && pts.some(([x, z]) => Math.hypot(x, z) < radiusM)) {
      if (Math.hypot(...pts[0]) < NEAR_HOME) roadLines.push(pts);
      if (width >= 4) tourRoads.push(pts);
      for (let i = 1; i < pts.length; i++) {
        if (Math.hypot(...pts[i]) <= radiusM && Math.hypot(...pts[i - 1]) <= radiusM) link(pts[i - 1], pts[i]);
      }
    }
    addRoad(width, pts);
    continue;
  }
  if (!closed(w.geometry)) continue;
  const ring = pts.slice(0, -1);
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  if (t.building) {
    const levels = parseFloat(t['building:levels']);
    const tagged = parseFloat(t.height);
    osmHouses.push({ ring, cx, cz, h: tagged > 0 ? tagged : levels > 0 ? levels * 3.2 + 0.6 : 0 });
  } else if (t.natural === 'water' || t.waterway === 'riverbank') addArea('water', ring);
  else if (t.natural === 'beach' || t.natural === 'sand') {
    addArea('sand', ring);
    if (t.natural === 'beach') beachRings.push(ring);
  }
  // Woods and grass need no shape of their own: the ground is already green
}
for (const el of lakes.values()) {
  const outer = (el.members ?? []).filter((m) => m.role === 'outer' && m.geometry);
  for (const ring of joinRings(outer.map((m) => m.geometry.filter(Boolean).map((g) => toGame(g.lat, g.lon))))) addArea('water', ring);
}

// ---------- home lane, route to the friend, street spots ----------
/** Closest point on any drivable road, with the segment it lies on. */
const nearestRoad = ([x, z], lines = roadLines, maxDistance = Infinity) => {
  let best = null;
  for (const line of lines) for (let k = 1; k < line.length; k++) {
    const [ax, az] = line[k - 1], ex = line[k][0] - ax, ez = line[k][1] - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const at = [ax + ex * u, az + ez * u], d = Math.hypot(x - at[0], z - at[1]);
    if (d <= maxDistance && (!best || d < best.d)) best = { d, at, a: line[k - 1], b: line[k] };
  }
  return best;
};
/** Join a spot to the road network with its own lane. */
const joinRoad = (spot, near = nearestRoad(spot)) => {
  if (!near) return null;
  link(near.at, near.a);
  link(near.at, near.b);
  link(spot, near.at);
  return near;
};
const shortest = (from, to) => {
  const [start, goal] = [from, to].map(([x, z]) => `${r1(x)},${r1(z)}`);
  const dist = new Map([[start, 0]]), back = new Map(), open = [[0, start]], done = new Set();
  while (open.length) {
    let k = 0;
    for (let n = 1; n < open.length; n++) if (open[n][0] < open[k][0]) k = n;
    const [d, at] = open.splice(k, 1)[0];
    if (at === goal) break;
    if (done.has(at)) continue;
    done.add(at);
    for (const [to2, len] of graph.get(at)?.next ?? []) {
      if (d + len < (dist.get(to2) ?? Infinity)) {
        dist.set(to2, d + len);
        back.set(to2, at);
        open.push([d + len, to2]);
      }
    }
  }
  if (!dist.has(goal)) return null;
  const path = [];
  for (let at = goal; at; at = back.get(at)) path.unshift(graph.get(at).at);
  return path;
};

const GATE = [-4.8, 13.2]; // courtyard exit in the house layout
/** The first road straight ahead of the gate, if there is one within 150 m. */
const straightAhead = ([x, z]) => {
  let best = null;
  for (const line of roadLines) for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    if (a[0] > x === b[0] > x) continue;
    const at = [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])], d = at[1] - z;
    if (d > 5 && d < 150 && (!best || d < best.d)) best = { d, at, a, b };
  }
  return best;
};
const homeLane = joinRoad(GATE, straightAhead(GATE) ?? undefined);
if (homeLane) addRoad(3.6, [GATE, homeLane.at], 'lane');

// ---------- buildings: OpenStreetMap plus the satellite outlines from fetch-buildings ----------
const areaOf = (ring) => Math.abs(ring.reduce((sum, [x, z], k) => { const [u, v] = ring[(k + 1) % ring.length]; return sum + x * v - u * z; }, 0)) / 2;
const holds = (ring, x, z) => {
  let inRing = false;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const [ax, az] = ring[a], [bx, bz] = ring[b];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inRing = !inRing;
  }
  return inRing;
};
// The friend's house has its own model. friend.view in map.local.json is a spot on the road and the compass heading toward it.
let friendHouse = null;
if (cfg.friend?.view) {
  const [x, z] = toGame(cfg.friend.view.lat, cfg.friend.view.lon), a = (cfg.friend.view.heading * Math.PI) / 180 + yaw;
  const dir = [Math.sin(a), -Math.cos(a)];
  friendHouse = { x: x + dir[0] * 11.5, z: z + dir[1] * 11.5, yaw: Math.atan2(-dir[0], -dir[1]), dir };
}
/** From the friend's house model (local x to its right, z out of its front) to game metres. */
const byHouse = (lx, lz) => {
  const c = Math.cos(friendHouse.yaw), sn = Math.sin(friendHouse.yaw);
  return [friendHouse.x + lx * c + lz * sn, friendHouse.z - lx * sn + lz * c];
};
const inFriendPlot = (x, z) => {
  if (!friendHouse || Math.hypot(x - friendHouse.x, z - friendHouse.z) > 12) return false;
  const c = Math.cos(friendHouse.yaw), sn = Math.sin(friendHouse.yaw), dx = x - friendHouse.x, dz = z - friendHouse.z;
  const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
  return lx > -4.6 && lx < 5 && lz > -5 && lz < 8;
};
const candidates = [...osmHouses];
const mapped = index(40);
for (const house of osmHouses) mapped.add(house.cx, house.cz, house);
for (const f of readdirSync(RAW)) {
  if (!/^bld_.*\.json$/.test(f)) continue;
  for (const points of JSON.parse(readFileSync(`${RAW}/${f}`, 'utf8'))) {
    const ring = points.map(([lat, lon]) => toGame(lat, lon));
    const cx = ring.reduce((sum, p) => sum + p[0], 0) / ring.length, cz = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
    if (!inside(cx, cz)) continue;
    let twice = false;
    for (const [x, z, house] of mapped.near(cx, cz, 40)) if (holds(house.ring, cx, cz) || holds(ring, x, z)) { twice = true; break; }
    if (!twice) candidates.push({ ring, cx, cz, h: 0 });
  }
}
/** Outline points no more than 2.5 m apart, so long walls are checked against roads too. */
const outline = (ring) => ring.flatMap(([x, z], k) => {
  const [u, v] = ring[(k + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / 2.5));
  return Array.from({ length: n }, (_, q) => [x + ((u - x) * q) / n, z + ((v - z) * q) / n]);
});
const onRoad = (ring, cx, cz) => {
  const reach = Math.max(...ring.map(([x, z]) => Math.hypot(x - cx, z - cz))) + 6;
  let close = false;
  for (const [px, pz] of roadPoints.near(cx, cz, reach)) if (Math.hypot(px - cx, pz - cz) < reach) { close = true; break; }
  if (!close) return false;
  for (const [x, z] of outline(ring)) for (const [px, pz, width] of roadPoints.near(x, z, 7)) if (Math.hypot(px - x, pz - z) < width / 2 + 0.6) return true;
  return false;
};
let dropped = 0;
for (const house of candidates) {
  const { cx, cz } = house;
  let { ring } = house;
  const size = areaOf(ring);
  if (!inside(cx, cz) || size < 12) continue;
  if (ring.some(([x, z]) => x > -16 && x < 17 && z > -17 && z < 15)) continue; // the home plot has its own model
  if (inFriendPlot(cx, cz) || outline(ring).some(([x, z]) => inFriendPlot(x, z))) continue; // so does the friend's
  // Outlines and roads come from different sources and can overlap: pull such a house back, or leave it out
  for (let k = 0; k < 4 && onRoad(ring, cx, cz); k++) ring = ring.map(([x, z]) => [cx + (x - cx) * 0.86, cz + (z - cz) * 0.86]);
  if (onRoad(ring, cx, cz)) { dropped++; continue; }
  // Satellites give no heights: guess storeys from the size, the same way every time
  const luck = Math.abs(Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453) % 1;
  const storeys = size < 45 ? 1 : size < 160 ? (luck < 0.55 ? 1 : 2) : size < 600 ? (luck < 0.6 ? 2 : 3) : luck < 0.6 ? 3 : 4;
  const kept = { ring, cx, cz, h: house.h || storeys * 3.1 + 0.6 };
  for (const [x, z] of outline(ring)) houses.add(x, z, kept);
  const heights = ring.map(([x, z]) => heightAt(x, z)), base = Math.min(...heights);
  tileOf(cx, cz).buildings.push({ h: r1(Math.min(150, kept.h + Math.max(...heights) - base)), y: r2(base), p: ring.flatMap(([x, z]) => [r1(x), r1(z)]) });
}

// ---------- gaps in the road data ----------
// Many mapped roads stop short. Where a stub points at another road close by, with nothing built in between, join them.
let joined = 0;
{
  const tips = roadLines.flatMap((line) => [[line[0], line[1]], [line.at(-1), line.at(-2)]]);
  const uses = new Map();
  for (const line of roadLines) for (const [x, z] of line) uses.set(`${r1(x)},${r1(z)}`, (uses.get(`${r1(x)},${r1(z)}`) ?? 0) + 1);
  const nodes = index(80);
  for (const line of roadLines) for (const p of line) nodes.add(p[0], p[1], line);
  const links = new Set();
  for (const [tip, before] of tips) {
    if (uses.get(`${r1(tip[0])},${r1(tip[1])}`) > 1) continue;
    const l = Math.hypot(tip[0] - before[0], tip[1] - before[1]) || 1, dir = [(tip[0] - before[0]) / l, (tip[1] - before[1]) / l];
    let best = null;
    for (const [x, z, line] of nodes.near(tip[0], tip[1], 150)) {
      const d = Math.hypot(x - tip[0], z - tip[1]);
      if (d < 3 || d > 150 || line.includes(tip)) continue;
      const facing = ((x - tip[0]) * dir[0] + (z - tip[1]) * dir[1]) / d;
      if (facing < 0.7) continue;
      const cost = d * (2 - facing);
      if (best && cost >= best.cost) continue;
      let free = true;
      for (let k = 2; k < d - 1 && free; k += 2) {
        const px = tip[0] + ((x - tip[0]) * k) / d, pz = tip[1] + ((z - tip[1]) * k) / d;
        for (const [hx, hz] of houses.near(px, pz, 3)) if (Math.hypot(hx - px, hz - pz) < 3) { free = false; break; }
      }
      if (free) best = { cost, to: [x, z] };
    }
    if (!best) continue;
    const key = [tip, best.to].map(([x, z]) => `${r1(x)},${r1(z)}`).sort().join('|');
    if (links.has(key)) continue;
    links.add(key);
    addRoad(4, [tip, best.to]);
    joined++;
  }
}

const friendAt = friendHouse ? byHouse(0, 11.5) : cfg.friend ? toGame(cfg.friend.lat, cfg.friend.lon) : null;
/** Where a friend waits beside the road, on the side of their house at 'at', with the car parked along the kerb. */
const beside = (at, near, front) => {
  const n = Math.hypot(at[0] - near.at[0], at[1] - near.at[1]) || 1;
  const out = [(at[0] - near.at[0]) / n, (at[1] - near.at[1]) / n];
  const len = Math.hypot(near.b[0] - near.a[0], near.b[1] - near.a[1]) || 1;
  const along = [(near.b[0] - near.a[0]) / len, (near.b[1] - near.a[1]) / len];
  const spot = (o, a) => { const x = near.at[0] + out[0] * o + along[0] * a, z = near.at[1] + out[1] * o + along[1] * a; return [r1(x), r2(heightAt(x, z)), r1(z)]; };
  // Real houses may stand right at the kerb: look along the road for room
  const free = (o, room, from) => {
    for (let q = 0; q <= 40; q += 1) for (const a of [from + q, from - q]) for (const side of [o, -o]) {
      const [x, , z] = spot(side, a);
      let ok = true;
      for (const [hx, hz] of houses.near(x, z, room)) if (Math.hypot(hx - x, hz - z) < room) ok = false;
      if (ok) return [side, a];
    }
    return [o, from];
  };
  const stand = front ? null : free(4.6, 1.2, 0), car = free(3.9, 2.4, 8);
  return { stand: front ? [r1(front[0]), r2(heightAt(...front)), r1(front[1])] : spot(...stand), car: spot(...car), yaw: r2(Math.atan2(-along[0], -along[1])) };
};
let friend = null, route = null;
if (homeLane && friendAt) {
  const near = nearestRoad(friendAt);
  link(near.at, near.a);
  link(near.at, near.b);
  route = shortest(GATE, near.at);
  friend = { house: friendHouse && [r2(friendHouse.x), r2(heightAt(friendHouse.x, friendHouse.z)), r2(friendHouse.z), Number(friendHouse.yaw.toFixed(3))], ...beside(friendAt, near, friendHouse && byHouse(0.6, 8.5)), clear: near.at };
}
// The friend with the Venue ("venue" in map.local.json) lives in one of the mapped houses, anywhere on the map
const venueAt = cfg.venue ? toGame(cfg.venue.lat, cfg.venue.lon) : null;
const venueRoad = venueAt && inside(...venueAt) ? nearestRoad(venueAt, tourRoads, 200) : null;
const venue = venueRoad && beside(venueAt, venueRoad);

// Resample the route evenly and find open, fairly level roadside for the shops and the stops, close to home
const even = [];
if (route) {
  for (let k = 1; k < route.length; k++) {
    const [ax, az] = route[k - 1], [bx, bz] = route[k], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 6));
    for (let q = k === 1 ? 0 : 1; q <= n; q++) even.push([ax + ((bx - ax) * q) / n, az + ((bz - az) * q) / n]);
  }
}
const openAt = (x, z, room) => {
  for (const [hx, hz] of houses.near(x, z, room)) if (Math.hypot(hx - x, hz - z) < room) return false;
  return true;
};
const roadside = (from, side, room) => { // room for a row about 45 m long, set back from the road on its right (+) or left (-)
  let best = null;
  for (let k = from; k + 9 < even.length && k < from + 110; k++) {
    let rough = 0;
    for (let q = 0; q <= 8; q += 2) {
      const [x, z] = even[k + q], [nx, nz] = even[k + q + 1], l = Math.hypot(nx - x, nz - z) || 1;
      const sx = x - ((nz - z) / l) * side, sz = z + ((nx - x) / l) * side;
      if (Math.hypot(x, z) > 430 || !openAt(sx, sz, room) || nearestRoad([sx, sz]).d < Math.abs(side) - 2.5) { rough = Infinity; break; }
      rough += Math.abs(heightAt(sx, sz) - heightAt(x, z));
    }
    if (rough < (best?.rough ?? Infinity)) best = { k, rough };
  }
  return best?.k ?? null;
};
// Prefer wide open roadside; accept tighter spots in built-up streets
const firstSpot = (from, side) => [8, 6.5, 5].map((room) => roadside(from, side, room)).find((k) => k !== null) ?? null;
const shops = firstSpot(9, 10);
const stops = firstSpot((shops ?? 9) + 12, -10);

/** Road position by driving distance, matching the tea shop and temple placement in mapStreet.ts. */
const atDistance = (points, distance) => {
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > 0 && distance <= len) {
      const t = distance / len;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    distance -= len;
  }
  return points.at(-1);
};

const snapTourStop = (point) => {
  if (!point) return null;
  const near = nearestRoad(point);
  if (!near) return null;
  link(near.a, near.at);
  link(near.b, near.at);
  return near.at;
};
const bakeTour = () => {
  if (!homeLane || !route?.length) return undefined;
  const templeStop = snapTourStop(atDistance(even, (stops === null ? 120 : stops * 6) + 3));
  const teaStop = snapTourStop(atDistance(even, (shops === null ? 60 : shops * 6) + 41.5));
  if (!templeStop || !teaStop) return undefined;
  const first = shortest(GATE, templeStop), second = shortest(templeStop, teaStop);
  if (!first || !second) return undefined;
  // Look for a connected road near mapped sand, without bringing the vehicle onto the beach.
  const configured = cfg.tourBeach && toGame(cfg.tourBeach.lat, cfg.tourBeach.lon);
  const candidates = configured ? [configured] : beachRings.flatMap((ring) =>
    ring.filter((_, i) => i % Math.max(1, Math.floor(ring.length / 8)) === 0)
  ).sort((a, b) => Math.hypot(...a) - Math.hypot(...b)).slice(0, 80);
  const tried = new Set();
  for (const p of candidates) {
    const near = nearestRoad(p, tourRoads, 380);
    if (!near || tried.has(near.a) || Math.hypot(...near.at) > radiusM) continue;
    tried.add(near.a);
    link(near.a, near.at);
    link(near.b, near.at);
    const third = shortest(teaStop, near.at);
    const back = third?.length > 1 && shortest(near.at, GATE);
    if (back) {
      const names = ['Temple', 'Tea shop', 'Beach', 'Home'];
      return [first, second, third, back].map((points, index) => ({
        name: names[index], points: points.flatMap(([x, z]) => [r1(x), r2(heightAt(x, z)), r1(z)]),
      }));
    }
  }
  return undefined;
};
const tour = bakeTour();

// Coconut palms scattered along the route, clear of roads and buildings
const palms = [];
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let k = 0; k < even.length && palms.length < 140; k++) {
  const side = (random() < 0.5 ? -1 : 1) * (9 + random() * 22), [x, z] = [even[k][0] + side * random(), even[k][1] + side];
  if (Math.hypot(x, z) > 24 && nearestRoad([x, z]).d > 5 && openAt(x, z, 4)) palms.push([r1(x), r2(heightAt(x, z)), r1(z), r1(7 + random() * 3)]);
}


// ---------- trees ----------
// Gardens, roadsides and open land, clear of roads, buildings, water and the modelled places
const TREES = 170;       // tries per tile
const TREES_NEAR = 900;  // tries within 2.5 km of home, where most of the driving happens
// A road in the wrong tile hangs in the air or sinks into the ground, at the height of another hill
for (const [id, t] of tiles) {
  const [i, j] = id.split('_').map(Number), off = (v, k) => Math.max(k * TILE - v, v - (k + 1) * TILE);
  for (const { p } of t.roads) for (let k = 0; k < p.length; k += 2) {
    if (off(p[k], i) > STEP || off(p[k + 1], j) > STEP) throw new Error(`A road is stored in the wrong tile (${id}). Nothing was changed.`);
  }
}
const roadsIn = new Map(); // road points by tile: most trees stand where people can see them
for (const [id, t] of tiles) roadsIn.set(id, t.roads.filter((road) => road.w > 2.5).flatMap((road) => Array.from({ length: road.p.length / 2 }, (_, k) => [road.p[k * 2], road.p[k * 2 + 1]])));
const pick01 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const busySpots = [shops, stops].filter((k) => k !== null).flatMap((k) => even.slice(k, k + 12));
const waterRings = new Map();
const waterIn = (id) => {
  if (!waterRings.has(id)) waterRings.set(id, (tiles.get(id)?.areas ?? []).map(({ p }) => Array.from({ length: p.length / 2 }, (_, k) => [p[k * 2], p[k * 2 + 1]])));
  return waterRings.get(id);
};
const treeFits = (x, z) => {
  if (!inside(x, z) || (Math.abs(x) < 19 && z > -20 && z < 16) || (Math.abs(x + 4.8) < 5.5 && z > 0 && z < 66)) return false;
  if (friendHouse && Math.hypot(x - friendHouse.x, z - friendHouse.z) < 15) return false;
  if (busySpots.some(([a, b]) => Math.hypot(a - x, b - z) < 17)) return false;
  for (const [px, pz, width] of roadPoints.near(x, z, 11)) if (Math.hypot(px - x, pz - z) < width / 2 + 3.9) return false; // the crown too, not only the trunk
  const around = new Set();
  for (const [hx, hz, house] of houses.near(x, z, 16)) {
    if (Math.hypot(hx - x, hz - z) < 3.2) return false;
    around.add(house);
  }
  for (const house of around) if (holds(house.ring, x, z)) return false;
  return !waterIn(`${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`).some((ring) => holds(ring, x, z));
};
let planted = 0;
const treesFor = (i, j) => {
  const list = [];
  const tries = Math.hypot((i + 0.5) * TILE, (j + 0.5) * TILE) < 2500 ? TREES_NEAR : TREES;
  for (let k = 0; k < tries; k++) {
    let x = (i + pick01(i * 53 + k, j * 91 + 1)) * TILE, z = (j + pick01(i * 53 + k, j * 91 + 2)) * TILE;
    const along = roadsIn.get(`${i}_${j}`) ?? [];
    if (k % 3 && along.length) { // beside a road, set back 4 to 26 m
      const [px, pz] = along[Math.floor(pick01(k, i * 17 + j) * along.length)], turn = pick01(j * 29 + k, i) * Math.PI * 2, back = 5.5 + pick01(k * 7, i + j * 3) ** 1.5 * 22;
      x = px + Math.cos(turn) * back;
      z = pz + Math.sin(turn) * back;
    } else if (k % 2 && list.length) { // or in a grove with the previous one
      x = list.at(-4) + (pick01(x, z) - 0.5) * 22;
      z = list.at(-3) + (pick01(z, x) - 0.5) * 22;
    }
    if (Math.floor(x / TILE) !== i || Math.floor(z / TILE) !== j || !treeFits(x, z)) continue;
    const what = pick01(x, z + 7);
    list.push(r1(x), r1(z), what < 0.45 ? 0 : what < 0.65 ? 1 : 2, r2(0.8 + pick01(z, x + 3) * 0.6));
    planted++;
  }
  return list;
};

// ---------- write ----------
// Written beside the old tiles and swapped in at the end, so a running game never finds half a map
const NEXT = `${OUT}/tiles.next`;
rmSync(NEXT, { recursive: true, force: true });
mkdirSync(NEXT, { recursive: true });
const n = Math.ceil(radiusM / TILE);
const ids = [];
const mapHash = createHash('sha256');
for (let i = -n; i < n; i++) {
  for (let j = -n; j < n; j++) {
    const nx = Math.max(i * TILE, Math.min(0, (i + 1) * TILE)), nz = Math.max(j * TILE, Math.min(0, (j + 1) * TILE));
    if (Math.hypot(nx, nz) > radiusM) continue;
    const id = `${i}_${j}`;
    const heights = [];
    for (let b = 0; b < GRID; b++) for (let a = 0; a < GRID; a++) heights.push(sample(i * (GRID - 1) + a, j * (GRID - 1) + b));
    const json = JSON.stringify({ id, i, j, heights, ...(tiles.get(id) ?? { roads: [], buildings: [], areas: [] }), trees: treesFor(i, j) });
    mapHash.update(json).update('\n');
    writeFileSync(`${NEXT}/${id}.json`, json);
    ids.push(id);
  }
}
const street = {
  tour,
  lane: homeLane && [...GATE, r1(homeLane.at[0]), r1(homeLane.at[1])],
  route: even.flatMap(([x, z]) => [r1(x), r2(heightAt(x, z)), r1(z)]),
  shops: shops === null ? null : shops * 6,
  stops: stops === null ? null : stops * 6,
  friend: friend && { house: friend.house, stand: friend.stand, car: friend.car, yaw: friend.yaw },
  venue,
  palms,
};
rmSync(`${OUT}/tiles`, { recursive: true, force: true });
renameSync(NEXT, `${OUT}/tiles`);
// Sea level in game heights: the elevation data includes the sea floor, so the game fills everything below it with sea
const seaLevel = Math.round(-home * 100) / 100;
// A coarse picture of the sea for the minimap: one bit per 50 m cell across the whole map, row by row from the north-west
const SEA_CELL = 50, seaN = Math.ceil((2 * radiusM) / SEA_CELL), seaBits = new Uint8Array(Math.ceil((seaN * seaN) / 8));
for (let b = 0; b < seaN; b++) {
  for (let a = 0; a < seaN; a++) {
    const gx = -radiusM + (a + 0.5) * SEA_CELL, gz = -radiusM + (b + 0.5) * SEA_CELL;
    if (Math.hypot(gx, gz) <= radiusM && terrain(gx, gz) < seaLevel) seaBits[(b * seaN + a) >> 3] |= 1 << ((b * seaN + a) & 7);
  }
}
const seaMask = { cell: SEA_CELL, n: seaN, bits: Buffer.from(seaBits).toString('base64') };
const manifest = { version: 2, yawDeg: cfg.yawDeg, tileSize: TILE, grid: GRID, radiusM, seaLevel, seaMask, tiles: ids, overview, street };
const mapId = mapHash.update(JSON.stringify(manifest)).digest('hex');
writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ ...manifest, mapId }));
const count = (k) => [...tiles.values()].reduce((s, t) => s + t[k].length, 0);
console.log(`Baked ${ids.length} tiles: ${count('roads')} road runs, ${count('buildings')} buildings, ${count('areas')} areas.`);
console.log(`Planted ${planted} trees.`);
console.log(`Left out ${dropped} outlines that sit on roads. Joined ${joined} road gaps.`);
console.log(route ? `Route to the friend: ${even.length * 6} m. Shops: ${shops !== null}. Stops: ${stops !== null}. Palms: ${palms.length}.` : 'No route to a friend (add "friend" to map.local.json).');
console.log(venue ? 'Placed the friend with the Venue.' : 'No friend with the Venue (add "venue" to map.local.json).');

console.log(tour ? `Baked the Kudla drive: ${tour.map((leg) => leg.name).join(', ')}.` : 'No connected beach drive in this bake. The existing friend route is still available.');
