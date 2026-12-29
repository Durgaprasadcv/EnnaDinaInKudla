// Shared by fetch-map, bake-map and fake-map. Node only, no dependencies.
import { readFileSync } from 'node:fs';
import { deflateSync, inflateSync, crc32 } from 'node:zlib';

export const OUT = process.env.MAP_OUT ?? 'public/map-local';
export const RAW = `${OUT}/raw`;
export const CHUNK = 500;       // metres per raw download chunk and per game tile
export const DEM_ZOOM = 13;     // Terrarium zoom: about 18 m per pixel at Mangaluru's latitude
const M_PER_DEG = 111320;

/** map.local.json: { lat, lon, radiusKm, yawDeg?, offsetM?: [x, z], friend?: { lat, lon } }. Never committed. */
export function readConfig(path = process.env.MAP_CONFIG ?? 'map.local.json') {
  let cfg;
  try {
    cfg = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error(`Missing ${path}. Create it with {"lat": ..., "lon": ..., "radiusKm": 1} (see MAP_PLAN.md).`);
  }
  if (typeof cfg.lat !== 'number' || typeof cfg.lon !== 'number') throw new Error(`${path} needs numeric lat and lon`);
  return { radiusKm: 1, yawDeg: 0, offsetM: [0, 0], ...cfg };
}

/** Plain metres around the centre point: +x east, -z north (the game's convention), before yaw and offset. */
export function projector(cfg) {
  const kx = M_PER_DEG * Math.cos((cfg.lat * Math.PI) / 180);
  return {
    toM: (lat, lon) => [(lon - cfg.lon) * kx, -(lat - cfg.lat) * M_PER_DEG],
    toLatLon: (x, z) => [cfg.lat - z / M_PER_DEG, cfg.lon + x / kx],
  };
}

/** Raw chunks (unrotated metre grid, `size` metres square) that touch the radius circle. */
export function chunksInRadius(radiusM, size = CHUNK) {
  const n = Math.ceil(radiusM / size);
  const out = [];
  for (let i = -n; i < n; i++) {
    for (let j = -n; j < n; j++) {
      const cx = Math.max(i * size, Math.min(0, (i + 1) * size));
      const cz = Math.max(j * size, Math.min(0, (j + 1) * size));
      if (Math.hypot(cx, cz) <= radiusM) out.push([i, j]);
    }
  }
  return out;
}

// Slippy-map tile maths for the elevation tiles
export const lon2tile = (lon, z) => ((lon + 180) / 360) * 2 ** z;
export const lat2tile = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
};

/** Terrarium encoding: metres = R * 256 + G + B / 256 - 32768. */
export const terrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;

/** Minimal PNG decoder: 8-bit RGB or RGBA, not interlaced (what the Terrarium tiles use). */
export function decodePng(buf) {
  let pos = 8;
  let width = 0, height = 0, channels = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0) throw new Error('only 8-bit, non-interlaced PNG');
      channels = { 2: 3, 6: 4 }[data[9]];
      if (!channels) throw new Error(`unsupported PNG colour type ${data[9]}`);
    } else if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? px[y * stride + x - channels] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? px[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      px[y * stride + x] = (src[x] + pred) & 255;
    }
  }
  return { width, height, channels, px };
}

/** Minimal PNG encoder (RGB, filter 0), used only by fake-map for test elevation tiles. */
export function encodePng(width, height, rgb) {
  const rows = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) rgb.copy(rows, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Clip a polygon to an axis-aligned square (Sutherland-Hodgman). */
export function clipToSquare(poly, minX, minZ, size) {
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
export function joinRings(pieces) {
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
