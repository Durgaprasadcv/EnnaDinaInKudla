// Turn public/map-local/raw/ into game tiles in public/map-local/tiles/ plus manifest.json.
// `npm run map:bake`. Coordinates are metres from home (+X east, -Z north); heights are relative to home.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { CHUNK as TILE, DEM_ZOOM, OUT, RAW, clipToSquare, decodePng, joinRings, lat2tile, lon2tile, projector, readConfig, terrarium } from './map-common.mjs';

const PLOT = 44;        // metres around home kept level at height 0: the plot plus one height-grid cell
const BLEND = 45;       // then blend back to real terrain over this distance
const CLEAR = 22;       // OSM buildings this close to home are dropped (the blockout replaces them)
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
const tileOf = (x, z) => {
  const key = `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`;
  if (!tiles.has(key)) tiles.set(key, { roads: [], buildings: [], areas: [] });
  return tiles.get(key);
};
const inside = (x, z) => Math.hypot(x, z) <= radiusM;
const closed = (g) => g.length > 3 && g[0].lat === g.at(-1).lat && g[0].lon === g.at(-1).lon;
const overview = [];

/** Densify a road, drop the home clearing, then cut it into runs that each stay in one tile. */
const addRoad = (width, pts) => {
  let run = null, runKey = null;
  const flush = () => { if (run && run.length >= 4) tileOf((run[0] + run[2]) / 2, (run[1] + run[3]) / 2).roads.push({ w: width, p: run }); run = null; };
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      if (Math.hypot(x, z) < ROAD_CLEAR || !inside(x, z)) { flush(); continue; }
      const key = `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`;
      const point = [r1(x), r1(z)];
      if (run && key !== runKey) { run.push(...point); flush(); run = [...point]; runKey = key; continue; }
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

for (const w of ways.values()) {
  const t = w.tags ?? {};
  const pts = w.geometry.map((g) => toGame(g.lat, g.lon));
  if (t.highway) {
    const width = ROAD_WIDTH[t.highway.replace('_link', '')];
    if (!width || t.area === 'yes') continue;
    if (width >= 5) overview.push({ w: width, p: pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1).flatMap(([x, z]) => [Math.round(x), Math.round(z)]) });
    if (width >= DRIVE && Math.hypot(...pts[0]) < NEAR_HOME) {
      roadLines.push(pts);
      for (let i = 1; i < pts.length; i++) link(pts[i - 1], pts[i]);
    }
    addRoad(width, pts);
    continue;
  }
  if (!closed(w.geometry)) continue;
  const ring = pts.slice(0, -1);
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  if (t.building) {
    if (!inside(cx, cz) || Math.hypot(cx, cz) < CLEAR) continue;
    const levels = parseFloat(t['building:levels']);
    const tagged = parseFloat(t.height);
    const h = tagged > 0 ? tagged : levels > 0 ? levels * 3.2 + 0.6 : 6;
    const heights = ring.map(([x, z]) => heightAt(x, z));
    // From the lowest corner, but always a full storey above the highest one
    const base = Math.min(...heights);
    tileOf(cx, cz).buildings.push({ h: r1(Math.min(150, h + Math.max(...heights) - base)), y: r2(base), p: ring.flatMap(([x, z]) => [r1(x), r1(z)]) });
  } else if (t.natural === 'water' || t.waterway === 'riverbank') addArea('water', ring);
  else if (t.natural === 'beach' || t.natural === 'sand') addArea('sand', ring);
  // Woods and grass need no shape of their own: the ground is already green
}
for (const el of lakes.values()) {
  const outer = (el.members ?? []).filter((m) => m.role === 'outer' && m.geometry);
  for (const ring of joinRings(outer.map((m) => m.geometry.filter(Boolean).map((g) => toGame(g.lat, g.lon))))) addArea('water', ring);
}

// ---------- home lane, route to the friend, street spots ----------
/** Closest point on any drivable road, with the segment it lies on. */
const nearestRoad = ([x, z]) => {
  let best = null;
  for (const line of roadLines) for (let k = 1; k < line.length; k++) {
    const [ax, az] = line[k - 1], ex = line[k][0] - ax, ez = line[k][1] - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const at = [ax + ex * u, az + ez * u], d = Math.hypot(x - at[0], z - at[1]);
    if (!best || d < best.d) best = { d, at, a: line[k - 1], b: line[k] };
  }
  return best;
};
/** Join a spot to the road network with its own lane. */
const joinRoad = (spot) => {
  const near = nearestRoad(spot);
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
    for (const [to2, len] of graph.get(at).next) {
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
const homeLane = joinRoad(GATE);
if (homeLane) addRoad(3.6, [GATE, homeLane.at]);
const friendAt = cfg.friend ? toGame(cfg.friend.lat, cfg.friend.lon) : null;
let friend = null, route = null;
if (homeLane && friendAt) {
  const near = nearestRoad(friendAt);
  link(near.at, near.a);
  link(near.at, near.b);
  route = shortest(GATE, near.at);
  // The friend waits beside the road, on the house's side, with the car parked along the kerb
  const n = Math.hypot(friendAt[0] - near.at[0], friendAt[1] - near.at[1]) || 1;
  const out = [(friendAt[0] - near.at[0]) / n, (friendAt[1] - near.at[1]) / n];
  const len = Math.hypot(near.b[0] - near.a[0], near.b[1] - near.a[1]) || 1;
  const along = [(near.b[0] - near.a[0]) / len, (near.b[1] - near.a[1]) / len];
  const spot = (o, a) => { const x = near.at[0] + out[0] * o + along[0] * a, z = near.at[1] + out[1] * o + along[1] * a; return [r1(x), r2(heightAt(x, z)), r1(z)]; };
  friend = { stand: spot(5, 0), car: spot(4.6, 7), yaw: r2(Math.atan2(-along[0], -along[1])), clear: near.at };
}

// Resample the route evenly and find open, fairly level roadside for the shops and the stops, close to home
const even = [];
if (route) {
  for (let k = 1; k < route.length; k++) {
    const [ax, az] = route[k - 1], [bx, bz] = route[k], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 6));
    for (let q = k === 1 ? 0 : 1; q <= n; q++) even.push([ax + ((bx - ax) * q) / n, az + ((bz - az) * q) / n]);
  }
}
const footprints = [...tiles.values()].flatMap((t) => t.buildings.map((b) => b.p));
const openAt = (x, z, room) => {
  for (const p of footprints) for (let k = 0; k < p.length; k += 2) if (Math.hypot(p[k] - x, p[k + 1] - z) < room) return false;
  return true;
};
const roadside = (from, side) => { // room for a row about 45 m long, set back from the road on its right (+) or left (-)
  let best = null;
  for (let k = from; k + 9 < even.length && k < from + 60; k++) {
    let rough = 0;
    for (let q = 0; q <= 8; q += 2) {
      const [x, z] = even[k + q], [nx, nz] = even[k + q + 1], l = Math.hypot(nx - x, nz - z) || 1;
      const sx = x - ((nz - z) / l) * side, sz = z + ((nx - x) / l) * side;
      if (Math.hypot(x, z) > 430 || !openAt(sx, sz, 8) || nearestRoad([sx, sz]).d < Math.abs(side) - 2.5) { rough = Infinity; break; }
      rough += Math.abs(heightAt(sx, sz) - heightAt(x, z));
    }
    if (rough < (best?.rough ?? Infinity)) best = { k, rough };
  }
  return best?.k ?? null;
};
const shops = roadside(9, 10);
const stops = roadside((shops ?? 9) + 12, -10);

// Coconut palms scattered along the route, clear of roads and buildings
const palms = [];
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let k = 0; k < even.length && palms.length < 140; k++) {
  const side = (random() < 0.5 ? -1 : 1) * (9 + random() * 22), [x, z] = [even[k][0] + side * random(), even[k][1] + side];
  if (Math.hypot(x, z) > 24 && nearestRoad([x, z]).d > 5 && openAt(x, z, 4)) palms.push([r1(x), r2(heightAt(x, z)), r1(z), r1(7 + random() * 3)]);
}


// ---------- write ----------
rmSync(`${OUT}/tiles`, { recursive: true, force: true });
mkdirSync(`${OUT}/tiles`, { recursive: true });
const n = Math.ceil(radiusM / TILE);
const ids = [];
for (let i = -n; i < n; i++) {
  for (let j = -n; j < n; j++) {
    const nx = Math.max(i * TILE, Math.min(0, (i + 1) * TILE)), nz = Math.max(j * TILE, Math.min(0, (j + 1) * TILE));
    if (Math.hypot(nx, nz) > radiusM) continue;
    const id = `${i}_${j}`;
    const heights = [];
    for (let b = 0; b < GRID; b++) for (let a = 0; a < GRID; a++) heights.push(sample(i * (GRID - 1) + a, j * (GRID - 1) + b));
    writeFileSync(`${OUT}/tiles/${id}.json`, JSON.stringify({ id, i, j, heights, ...(tiles.get(id) ?? { roads: [], buildings: [], areas: [] }) }));
    ids.push(id);
  }
}
const street = {
  route: even.flatMap(([x, z]) => [r1(x), r2(heightAt(x, z)), r1(z)]),
  shops: shops === null ? null : shops * 6,
  stops: stops === null ? null : stops * 6,
  friend: friend && { stand: friend.stand, car: friend.car, yaw: friend.yaw },
  palms,
};
writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ version: 2, yawDeg: cfg.yawDeg, tileSize: TILE, grid: GRID, radiusM, tiles: ids, overview, street }));
const count = (k) => [...tiles.values()].reduce((s, t) => s + t[k].length, 0);
console.log(`Baked ${ids.length} tiles: ${count('roads')} road runs, ${count('buildings')} buildings, ${count('areas')} areas.`);
console.log(route ? `Route to the friend: ${even.length * 6} m. Shops: ${shops !== null}. Stops: ${stops !== null}. Palms: ${palms.length}.` : 'No route to a friend (add "friend" to map.local.json).');
