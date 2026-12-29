// Download building outlines around map.local.json's centre into public/map-local/raw/bld_*.json.
// `npm run map:buildings`, on the owner's PC. Resumable; everything it writes is gitignored.
// Source: VIDA's combined Google, Microsoft and OpenStreetMap footprints (ODbL) on source.coop, one huge PMTiles file.
// Only the byte ranges of the needed map squares (about 2.4 km wide, on the world grid) are read.
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { RAW, lat2tile, lon2tile, projector, readConfig } from './map-common.mjs';

const URL = process.env.BUILDINGS_URL ?? 'https://data.source.coop/vida/google-microsoft-osm-open-buildings/pmtiles/by_country/country_iso=IND/IND.pmtiles';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bytes = 0;

async function range(offset, length) {
  for (let i = 0; i < 5; i++) {
    try {
      const res = await fetch(URL, { headers: { Range: `bytes=${offset}-${offset + length - 1}`, 'User-Agent': 'browser-game-map-tool/1.0' }, signal: AbortSignal.timeout(60_000) });
      if (res.status === 206) {
        const data = Buffer.from(await res.arrayBuffer());
        bytes += data.length;
        return data;
      }
      await res.body?.cancel(); // never read a full-file answer: it is tens of gigabytes
    } catch { /* retry */ }
    await sleep(2000 * (i + 1));
  }
  throw new Error('The buildings server is not answering. Run it again later.');
}

/** Protobuf-style reader: varints, and [field, wire type, value] records. */
function reader(buf) {
  let p = 0;
  const varint = () => {
    let v = 0, mul = 1, b;
    do { b = buf[p++]; v += (b & 127) * mul; mul *= 128; } while (b & 128);
    return v;
  };
  return {
    varint,
    more: () => p < buf.length,
    field: () => {
      const key = varint(), wire = key % 8, id = Math.floor(key / 8);
      if (wire === 0) return [id, varint()];
      const len = wire === 2 ? varint() : wire === 1 ? 8 : 4;
      p += len;
      return [id, buf.subarray(p - len, p)];
    },
  };
}

/** PMTiles directory: run-length entries of tile id, offset and length. */
function directory(buf) {
  const r = reader(gunzipSync(buf)), n = r.varint(), list = Array.from({ length: n }, () => ({}));
  let id = 0;
  for (const e of list) e.id = id += r.varint();
  for (const e of list) e.run = r.varint();
  for (const e of list) e.length = r.varint();
  list.forEach((e, i) => { const v = r.varint(); e.offset = v === 0 ? list[i - 1].offset + list[i - 1].length : v - 1; });
  return list;
}

/** Position of a tile along the Hilbert curve PMTiles sorts by. */
function tileId(z, x, y) {
  let id = (4 ** z - 1) / 3;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    id += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) { x = s - 1 - (x & (s - 1)); y = s - 1 - (y & (s - 1)); }
      [x, y] = [y, x];
    }
  }
  return id;
}

/** Outer rings of a vector tile's polygons, in 0..1 tile units. */
export function outlines(tile) {
  const rings = [];
  for (const r = reader(tile); r.more();) {
    const [id, layer] = r.field();
    if (id !== 3) continue;
    let extent = 4096;
    const shapes = [];
    for (const l = reader(layer); l.more();) {
      const [f, v] = l.field();
      if (f === 5) extent = v;
      if (f !== 2) continue;
      let type = 0, geometry = null;
      for (const q = reader(v); q.more();) {
        const [g, w] = q.field();
        if (g === 3) type = w;
        if (g === 4) geometry = w;
      }
      if (type === 3 && geometry) shapes.push(geometry);
    }
    for (const g of shapes) {
      const c = reader(g), sign = (v) => (v % 2 ? -(v + 1) / 2 : v / 2);
      let x = 0, y = 0, ring = [];
      while (c.more()) {
        const command = c.varint(), kind = command % 8, count = Math.floor(command / 8);
        if (kind === 7) {
          const area = ring.reduce((s, [a, b], i) => { const [u, w] = ring[(i + 1) % ring.length]; return s + a * w - u * b; }, 0);
          if (area > 0 && ring.length > 2) rings.push(ring.map(([a, b]) => [a / extent, b / extent])); // holes wind the other way
          ring = [];
          continue;
        }
        for (let i = 0; i < count; i++) {
          x += sign(c.varint());
          y += sign(c.varint());
          ring.push([x, y]);
        }
      }
    }
  }
  return rings;
}

async function main() {
  const cfg = readConfig();
  const { toLatLon } = projector(cfg);
  const R = cfg.radiusKm * 1000;
  mkdirSync(RAW, { recursive: true });
  const head = await range(0, 16_384);
  if (head.toString('latin1', 0, 7) !== 'PMTiles') throw new Error('Unexpected file format');
  const at = (o) => Number(head.readBigUInt64LE(o));
  const [rootAt, rootLength, leavesAt, dataAt] = [at(8), at(16), at(40), at(56)];
  const z = Math.min(14, head[101]);
  const root = directory(head.subarray(rootAt, rootAt + rootLength));
  const leaves = new Map();
  const find = async (id) => {
    for (let dir = root; ;) {
      const e = dir.findLast((d) => d.id <= id);
      if (!e) return null;
      if (e.run > 0) return id < e.id + e.run ? e : null;
      if (!leaves.has(e.offset)) leaves.set(e.offset, directory(await range(leavesAt + e.offset, e.length)));
      dir = leaves.get(e.offset);
    }
  };

  const [n, w] = toLatLon(-R, -R), [s, e] = toLatLon(R, R);
  let total = 0, squares = 0;
  for (let x = Math.floor(lon2tile(w, z)); x <= Math.floor(lon2tile(e, z)); x++) {
    for (let y = Math.floor(lat2tile(n, z)); y <= Math.floor(lat2tile(s, z)); y++) {
      const file = `${RAW}/bld_${z}_${x}_${y}.json`;
      squares++;
      if (existsSync(file)) continue;
      const entry = await find(tileId(z, x, y));
      const found = [];
      if (entry) {
        const data = await range(dataAt + entry.offset, entry.length);
        for (const ring of outlines(data[0] === 0x1f ? gunzipSync(data) : data)) {
          // Squares overlap a little: each building belongs to the one its middle is in
          const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
          if (cx < 0 || cx >= 1 || cy < 0 || cy >= 1) continue;
          found.push(ring.map(([a, b]) => {
            const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + b)) / 2 ** z))) * 180) / Math.PI;
            return [+lat.toFixed(7), +(((x + a) / 2 ** z) * 360 - 180).toFixed(7)];
          }));
        }
      }
      writeFileSync(`${file}.part`, JSON.stringify(found));
      renameSync(`${file}.part`, file);
      total += found.length;
      await sleep(150);
    }
  }
  console.log(`${squares} squares, ${total} new outlines, ${(bytes / 1e6).toFixed(1)} MB downloaded. Next: npm run map:bake`);
}

if (process.argv[1]?.endsWith('fetch-buildings.mjs')) await main();
