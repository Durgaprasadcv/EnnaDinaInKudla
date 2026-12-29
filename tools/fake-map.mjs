// Synthetic map for development and tests: a hilly grid town at a made-up point in the open sea.
// Writes map.fake.json plus raw files in the same format fetch-map produces, then you bake them:
//   npm run map:fake   (writes to public/map-local, which is gitignored, and bakes it)
// It refuses to overwrite a real download unless MAP_OUT points elsewhere.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { CHUNK, DEM_ZOOM, OUT, RAW, chunksInRadius, encodePng, lat2tile, lon2tile, projector } from './map-common.mjs';

const cfgPath = process.env.MAP_CONFIG ?? 'map.fake.json';
const cfg = { lat: 10, lon: 65, radiusKm: 1, yawDeg: 0, offsetM: [0, 0], fake: true };
if (existsSync(RAW) && readdirSync(RAW).some((f) => f.startsWith('osm_')) && !existsSync(`${RAW}/FAKE`)) {
  throw new Error(`${RAW} holds a real download. Set MAP_OUT to another folder for fake data.`);
}
writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
mkdirSync(RAW, { recursive: true });
writeFileSync(`${RAW}/FAKE`, '');
const radiusM = cfg.radiusKm * 1000;
const { toLatLon } = projector(cfg);
const geom = (pts) => pts.map(([x, z]) => { const [lat, lon] = toLatLon(x, z); return { lat, lon }; });
// metres above sea level; the west edge slopes down under the sea, so the coast and its bridges get tested too
const hill = (x, z) => 40 + 18 * Math.sin(x / 140) * Math.cos(z / 170) + 0.02 * x - (x < -450 ? (-450 - x) * 0.35 : 0);

// Streets every 80 m, a lane leaving home to the south, houses between the streets
let id = 1;
const elements = [];
const way = (tags, pts) => elements.push({ type: 'way', id: id++, tags, geometry: geom(pts) });
for (let v = -radiusM; v <= radiusM; v += 80) {
  way({ highway: v % 240 === 0 ? 'secondary' : 'residential' }, [[v, -radiusM], [v, radiusM]]);
  way({ highway: v % 240 === 0 ? 'secondary' : 'residential' }, [[-radiusM, v], [radiusM, v]]);
}
way({ highway: 'service' }, [[0, 0], [0, 40]]);
for (let bx = -radiusM + 20; bx < radiusM; bx += 80) {
  for (let bz = -radiusM + 20; bz < radiusM; bz += 80) {
    for (const [dx, dz] of [[0, 0], [24, 0], [0, 24], [24, 24]]) {
      const x = bx + dx + 6, z = bz + dz + 6, w = 9 + ((x * 7 + z) % 5), d = 8 + ((x + z * 3) % 4), a = ((x + z) % 7) * 0.08;
      const corner = (u, v) => [x + u * Math.cos(a) - v * Math.sin(a), z + u * Math.sin(a) + v * Math.cos(a)];
      const ring = [corner(0, 0), corner(w, 0), corner(w, d), corner(0, d)];
      way({ building: 'house', ...((x + z) % 3 === 0 ? { 'building:levels': '2' } : {}) }, [...ring, ring[0]]);
    }
  }
}
way({ natural: 'beach' }, [[-600, -300], [-450, -300], [-450, 300], [-600, 300], [-600, -300]]);
way({ natural: 'water' }, [[300, 300], [420, 300], [420, 380], [300, 380], [300, 300]]);
const all = { elements };
for (const [i, j] of chunksInRadius(radiusM)) writeFileSync(`${RAW}/osm_${i}_${j}.json`, i === 0 && j === 0 ? JSON.stringify(all) : '{"elements":[]}');

// Elevation tiles in Terrarium encoding
const [nLat, wLon] = toLatLon(-radiusM, -radiusM);
const [sLat, eLon] = toLatLon(radiusM, radiusM);
const kx = 111320 * Math.cos((cfg.lat * Math.PI) / 180);
for (let tx = Math.floor(lon2tile(wLon, DEM_ZOOM)); tx <= Math.floor(lon2tile(eLon, DEM_ZOOM)); tx++) {
  for (let ty = Math.floor(lat2tile(nLat, DEM_ZOOM)); ty <= Math.floor(lat2tile(sLat, DEM_ZOOM)); ty++) {
    const rgb = Buffer.alloc(256 * 256 * 3);
    for (let py = 0; py < 256; py++) {
      for (let px = 0; px < 256; px++) {
        const lon = ((tx + (px + 0.5) / 256) / 2 ** DEM_ZOOM) * 360 - 180;
        const n = Math.PI - (2 * Math.PI * (ty + (py + 0.5) / 256)) / 2 ** DEM_ZOOM;
        const lat = (Math.atan(Math.sinh(n)) * 180) / Math.PI;
        const v = hill((lon - cfg.lon) * kx, -(lat - cfg.lat) * 111320) + 32768;
        const o = (py * 256 + px) * 3;
        rgb[o] = Math.floor(v / 256); rgb[o + 1] = Math.floor(v) % 256; rgb[o + 2] = Math.floor((v % 1) * 256);
      }
    }
    writeFileSync(`${RAW}/dem_${DEM_ZOOM}_${tx}_${ty}.png`, encodePng(256, 256, rgb));
  }
}
console.log(`Fake map written to ${RAW} with ${elements.length} ways. Baking...`);
process.env.MAP_CONFIG = cfgPath;
await import('./bake-map.mjs');
