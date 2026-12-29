// Turn public/map-local/raw/ into game tiles in public/map-local/tiles/ plus manifest.json.
// `npm run map:bake`. Coordinates are metres from home (+X east, -Z north); heights are relative to home.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { CHUNK as TILE, DEM_ZOOM, OUT, RAW, decodePng, lat2tile, lon2tile, projector, readConfig, terrarium } from './map-common.mjs';

const PLOT = 18;        // metres around home kept level at height 0 for the house blockout
const BLEND = 30;       // then blend back to real terrain over this distance
const CLEAR = 22;       // OSM buildings this close to home are dropped (the blockout replaces them)
const ROAD_CLEAR = 13;  // road points this close to home are dropped (the courtyard replaces them)
const GRID = 17;        // height samples per tile side (about 31 m apart)
const STEP = 8;         // roads are split into segments no longer than this, so they follow the hills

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
const home = elevAt(cfg.lat, cfg.lon);
const heightAt = (gx, gz) => {
  const d = Math.hypot(gx, gz);
  if (d < PLOT) return 0;
  const real = elevAt(...fromGame(gx, gz)) - home;
  if (d > PLOT + BLEND) return real;
  const t = (d - PLOT) / BLEND;
  return real * t * t * (3 - 2 * t);
};

// ---------- OpenStreetMap ----------
const ways = new Map();
for (const f of readdirSync(RAW)) {
  if (!/^osm_(\d+_)?-?\d+_-?\d+\.json$/.test(f)) continue;
  for (const el of JSON.parse(readFileSync(`${RAW}/${f}`, 'utf8')).elements ?? []) {
    if (el.type === 'way' && el.geometry?.length > 1) ways.set(el.id, el);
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
const overview = [];
const closed = (g) => g.length > 3 && g[0].lat === g.at(-1).lat && g[0].lon === g.at(-1).lon;

for (const w of ways.values()) {
  const t = w.tags ?? {};
  const pts = w.geometry.map((g) => toGame(g.lat, g.lon));

  if (t.highway && ROAD_WIDTH[t.highway] && t.area !== 'yes') {
    const width = ROAD_WIDTH[t.highway];
    if (width >= 5) overview.push({ w: width, p: pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1).flatMap(([x, z]) => [r1(x), r1(z)]) });
    // Densify, drop the home clearing, then cut into runs that each stay in one tile
    let run = null, runKey = null;
    const flush = () => { if (run && run.length >= 6) tileOf(run[0], run[2]).roads.push({ w: width, p: run }); run = null; };
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
        if (Math.hypot(x, z) < ROAD_CLEAR || !inside(x, z)) { flush(); continue; }
        const key = `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`;
        const point = [r1(x), r2(heightAt(x, z) + 0.05), r1(z)];
        if (run && key !== runKey) { run.push(...point); flush(); run = [...point]; runKey = key; continue; }
        if (!run) { run = []; runKey = key; }
        run.push(...point);
      }
    }
    flush();
    continue;
  }

  if (!closed(w.geometry)) continue;
  const ring = pts.slice(0, -1);
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  if (!inside(cx, cz)) continue;
  const flat = ring.flatMap(([x, z]) => [r1(x), r1(z)]);

  if (t.building) {
    if (Math.hypot(cx, cz) < CLEAR) continue;
    const levels = parseFloat(t['building:levels']);
    const tagged = parseFloat(t.height);
    const h = tagged > 0 ? tagged : levels > 0 ? levels * 3.2 + 0.6 : 6;
    const base = Math.min(...ring.map(([x, z]) => heightAt(x, z)));
    tileOf(cx, cz).buildings.push({ h: r1(h), y: r2(base), p: flat });
    continue;
  }
  const kind = t.natural === 'water' || t.waterway === 'riverbank' ? 'water'
    : t.natural === 'beach' || t.natural === 'sand' ? 'sand' : 'green';
  const y = ring.reduce((s, [x, z]) => s + heightAt(x, z), 0) / ring.length;
  tileOf(cx, cz).areas.push({ k: kind, y: r2(y), p: flat });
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
    for (let b = 0; b < GRID; b++) {
      for (let a = 0; a < GRID; a++) heights.push(r2(heightAt(i * TILE + (a * TILE) / (GRID - 1), j * TILE + (b * TILE) / (GRID - 1))));
    }
    const t = tiles.get(id) ?? { roads: [], buildings: [], areas: [] };
    writeFileSync(`${OUT}/tiles/${id}.json`, JSON.stringify({ id, i, j, heights, ...t }));
    ids.push(id);
  }
}
writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ version: 1, tileSize: TILE, grid: GRID, radiusM, tiles: ids, overview }));
const count = (k) => [...tiles.values()].reduce((s, t) => s + t[k].length, 0);
console.log(`Baked ${ids.length} tiles: ${count('roads')} road runs, ${count('buildings')} buildings, ${count('areas')} areas. Run npm run dev.`);
