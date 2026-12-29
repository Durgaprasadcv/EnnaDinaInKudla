// Turns the raw download into compact game tiles in public/map-local/tiles (gitignored).
// Run: node tools/bake-map.mjs   (after tools/fetch-map.mjs)
// Output is metres from home: +X east, -Z north, heights relative to home. No latitude or longitude is written.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

export const TILE = 500;
export const GRID = 17;
const WIDTH = { motorway: 11, trunk: 10, primary: 9, secondary: 8, tertiary: 7, unclassified: 5, residential: 5, service: 3.5, living_street: 4, track: 3 };
const PATHS = new Set(['footway', 'path', 'steps', 'pedestrian', 'cycleway', 'corridor', 'bridleway', 'platform']);
const r1 = (v) => Math.round(v * 10) / 10;

/** 8-bit RGB or RGBA, non-interlaced PNG: all the elevation tiles use. */
export function decodePng(buf) {
  let pos = 8, width = 0, height = 0, channels = 3;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || (data[9] !== 2 && data[9] !== 6) || data[12] !== 0) throw new Error('unsupported PNG');
      channels = data[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    pos += len + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[y * stride + x - channels] : 0;
      const b = y ? out[(y - 1) * stride + x] : 0;
      const c = y && x >= channels ? out[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const add = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      out[y * stride + x] = raw[y * (stride + 1) + 1 + x] + add;
    }
  }
  return { width, height, channels, data: out };
}

/** Clip a polygon to an axis-aligned square (Sutherland-Hodgman). */
export function clip(poly, minX, minZ, size) {
  const sides = [[0, minX, 1], [0, minX + size, -1], [1, minZ, 1], [1, minZ + size, -1]];
  for (const [axis, at, sign] of sides) {
    const next = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const inP = (p[axis] - at) * sign >= 0, inQ = (q[axis] - at) * sign >= 0;
      if (inP) next.push(p);
      if (inP !== inQ) {
        const t = (at - p[axis]) / (q[axis] - p[axis]);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    poly = next;
    if (poly.length < 3) return [];
  }
  return poly;
}

/** Join way pieces that share endpoints into closed rings. */
export function rings(pieces) {
  const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;
  const left = pieces.filter((p) => p.length > 1).map((p) => [...p]);
  const done = [];
  while (left.length) {
    const ring = left.pop();
    for (let i = 0; i < left.length && !same(ring[0], ring.at(-1)); i++) {
      const p = left[i];
      if (same(ring.at(-1), p[0])) ring.push(...p.slice(1));
      else if (same(ring.at(-1), p.at(-1))) ring.push(...p.reverse().slice(1));
      else continue;
      left.splice(i, 1);
      i = -1;
    }
    if (ring.length > 3 && same(ring[0], ring.at(-1))) done.push(ring.slice(0, -1));
  }
  return done;
}

function main() {
  const { lat, lon, radiusKm } = JSON.parse(fs.readFileSync('map.local.json', 'utf8'));
  const RAW = 'public/map-local/raw', OUT = 'public/map-local/tiles';
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180), kz = 110_600, R = radiusKm * 1000;
  const xy = (p) => [(p.lon - lon) * kx, (lat - p.lat) * kz];
  const files = fs.readdirSync(RAW);

  const dems = new Map();
  const zoom = Number(files.find((f) => f.startsWith('dem_'))?.split('_')[1] ?? 13);
  const pixel = (px, py) => {
    const key = `${Math.floor(px / 256)}_${Math.floor(py / 256)}`;
    if (!dems.has(key)) {
      const file = path.join(RAW, `dem_${zoom}_${key}.png`);
      dems.set(key, fs.existsSync(file) ? decodePng(fs.readFileSync(file)) : null);
    }
    const png = dems.get(key);
    if (!png) return 0;
    const i = ((py & 255) * 256 + (px & 255)) * png.channels;
    return png.data[i] * 256 + png.data[i + 1] + png.data[i + 2] / 256 - 32768;
  };
  const elevation = (x, z) => {
    const la = ((lat - z / kz) * Math.PI) / 180, scale = 256 * 2 ** zoom;
    const px = ((lon + x / kx + 180) / 360) * scale - 0.5;
    const py = ((1 - Math.asinh(Math.tan(la)) / Math.PI) / 2) * scale - 0.5;
    const [x0, y0] = [Math.floor(px), Math.floor(py)], [fx, fy] = [px - x0, py - y0];
    return (pixel(x0, y0) * (1 - fx) + pixel(x0 + 1, y0) * fx) * (1 - fy) + (pixel(x0, y0 + 1) * (1 - fx) + pixel(x0 + 1, y0 + 1) * fx) * fy;
  };
  const home = elevation(0, 0);

  const tiles = new Map();
  const span = Math.ceil(R / TILE);
  for (let i = -span; i < span; i++) {
    for (let j = -span; j < span; j++) {
      if (Math.hypot((i + 0.5) * TILE, (j + 0.5) * TILE) > R) continue;
      const heights = [];
      for (let b = 0; b < GRID; b++) for (let a = 0; a < GRID; a++) heights.push(r1(elevation((i + a / (GRID - 1)) * TILE, (j + b / (GRID - 1)) * TILE) - home));
      tiles.set(`${i}_${j}`, { id: `${i}_${j}`, origin: [i * TILE, j * TILE], roads: [], buildings: [], heights, water: [], green: [] });
    }
  }
  const tileAt = (x, z) => tiles.get(`${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`);
  const round = (poly) => poly.map(([x, z]) => [r1(x), r1(z)]);
  const area = (poly, layer) => {
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    for (let i = Math.floor(Math.min(...xs) / TILE); i <= Math.floor(Math.max(...xs) / TILE); i++) {
      for (let j = Math.floor(Math.min(...zs) / TILE); j <= Math.floor(Math.max(...zs) / TILE); j++) {
        const tile = tiles.get(`${i}_${j}`);
        const part = tile && clip(poly, i * TILE, j * TILE, TILE);
        if (part?.length > 2) tile[layer].push(round(part));
      }
    }
  };

  const overview = [], seen = new Set();
  for (const file of files.filter((f) => f.startsWith('osm_') && f.endsWith('.json'))) {
    for (const e of JSON.parse(fs.readFileSync(path.join(RAW, file), 'utf8')).elements) {
      if (seen.has(e.type + e.id)) continue;
      seen.add(e.type + e.id);
      const tags = e.tags ?? {};
      if (e.type === 'relation') {
        const outer = (e.members ?? []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry.filter(Boolean).map(xy));
        for (const ring of rings(outer)) area(ring, 'water');
        continue;
      }
      const line = (e.geometry ?? []).filter(Boolean).map(xy);
      if (line.length < 2) continue;
      if (tags.highway) {
        if (PATHS.has(tags.highway) || tags.area === 'yes') continue;
        const width = WIDTH[tags.highway.replace('_link', '')] ?? 4;
        if (width >= 7) overview.push({ width, line: round(line) });
        // Split into short pieces so roads can follow the hills, and hand each run to its tile
        let run = null, owner = null;
        for (let k = 1; k < line.length; k++) {
          const [ax, az] = line[k - 1], [bx, bz] = line[k];
          const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 20));
          for (let s = 0; s < steps; s++) {
            const p = [ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps];
            const q = [ax + ((bx - ax) * (s + 1)) / steps, az + ((bz - az) * (s + 1)) / steps];
            const tile = tileAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
            if (tile !== owner) {
              run = [p];
              owner = tile;
              tile?.roads.push({ width, line: run });
            }
            run?.push(q);
          }
        }
      } else if (tags.building) {
        const poly = line.slice(0, -1);
        if (poly.length < 3) continue;
        const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
        const levels = Number.parseFloat(tags['building:levels']);
        const height = Number.parseFloat(tags.height) || (levels > 0 ? levels * 3.1 : 6);
        tileAt(cx, cz)?.buildings.push({ height: r1(Math.min(height, 150)), poly: round(poly) });
      } else if (tags.natural === 'water' || tags.waterway === 'riverbank') area(line.slice(0, -1), 'water');
      else if (tags.natural !== 'coastline' && line.length > 3) area(line.slice(0, -1), 'green');
    }
  }

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  let bytes = 0;
  const count = { roads: 0, buildings: 0, water: 0, green: 0 };
  for (const tile of tiles.values()) {
    tile.roads.forEach((road) => (road.line = round(road.line)));
    for (const k of Object.keys(count)) count[k] += tile[k].length;
    const text = JSON.stringify(tile);
    bytes += text.length;
    fs.writeFileSync(path.join(OUT, `${tile.id}.json`), text);
  }
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ tileSize: TILE, radius: R, seaLevel: r1(-home), tiles: [...tiles.keys()], overview }));
  console.log(`${tiles.size} tiles, ${(bytes / 1e6).toFixed(1)} MB`, count);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
