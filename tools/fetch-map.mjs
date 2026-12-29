// Download OpenStreetMap features and elevation around map.local.json's centre into public/map-local/raw/.
// Run on the owner's PC: `npm run map:fetch`. Resumable: chunks already on disk are skipped.
// Both folders are gitignored; nothing here is ever committed.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { CHUNK, DEM_ZOOM, RAW, chunksInRadius, lat2tile, lon2tile, projector, readConfig } from './map-common.mjs';

const OVERPASS = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter'; // or a mirror
const DEM_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, init, attempts = 6) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, init);
      if (res.ok) return res;
      if (![429, 502, 503, 504].includes(res.status) || i === attempts) throw new Error(`${res.status} ${res.statusText}`);
    } catch (err) {
      if (i === attempts) throw err;
    }
    await sleep(2000 * 2 ** i); // back off: 4 s, 8 s, 16 s ...
  }
}

const cfg = readConfig();
const radiusM = cfg.radiusKm * 1000;
const { toLatLon } = projector(cfg);
mkdirSync(RAW, { recursive: true });

// 1. OpenStreetMap, one Overpass query per download chunk
// Bigger download chunks mean fewer queries (a 10 km map: 2000 m -> about 80 instead of 1,260)
const size = cfg.fetchChunkM ?? CHUNK;
const chunks = chunksInRadius(radiusM, size);
let done = 0;
for (const [i, j] of chunks) {
  const file = `${RAW}/osm_${size}_${i}_${j}.json`;
  done++;
  if (existsSync(file)) continue;
  const [n, w] = toLatLon(i * size, j * size);
  const [s, e] = toLatLon((i + 1) * size, (j + 1) * size);
  const bb = `(${s},${w},${n},${e})`;
  const query = `[out:json][timeout:180];(
    way["highway"]${bb}; way["building"]${bb};
    way["natural"~"^(water|beach|sand|wood|scrub)$"]${bb}; way["waterway"="riverbank"]${bb};
    way["landuse"~"^(grass|forest|meadow|orchard|farmland|recreation_ground)$"]${bb}; way["leisure"="park"]${bb};
  ); out tags geom;`;
  const res = await get(OVERPASS, { method: 'POST', body: new URLSearchParams({ data: query }) });
  writeFileSync(file, await res.text());
  console.log(`osm ${done}/${chunks.length} chunk ${i},${j}`);
  await sleep(1500); // be polite to the shared public server
}

// 2. Elevation tiles covering the whole circle
const [nLat, wLon] = toLatLon(-radiusM, -radiusM);
const [sLat, eLon] = toLatLon(radiusM, radiusM);
const x0 = Math.floor(lon2tile(wLon, DEM_ZOOM)), x1 = Math.floor(lon2tile(eLon, DEM_ZOOM));
const y0 = Math.floor(lat2tile(nLat, DEM_ZOOM)), y1 = Math.floor(lat2tile(sLat, DEM_ZOOM));
for (let x = x0; x <= x1; x++) {
  for (let y = y0; y <= y1; y++) {
    const file = `${RAW}/dem_${DEM_ZOOM}_${x}_${y}.png`;
    if (existsSync(file)) continue;
    const res = await get(DEM_URL(DEM_ZOOM, x, y));
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    console.log(`elevation ${x},${y}`);
  }
}
console.log(`Done. ${chunks.length} OSM chunks and elevation in ${RAW}. Next: npm run map:bake`);
