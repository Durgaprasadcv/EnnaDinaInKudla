// Download OpenStreetMap features and elevation around map.local.json's centre into public/map-local/raw/.
// Run on the owner's PC: `npm run map:fetch`. Resumable: files already on disk are skipped.
// Both folders are gitignored; nothing here is ever committed.
// Privacy: requests cover blocks on a fixed 0.025 degree world grid (about 2.7 km), never a grid centred on home.
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { DEM_ZOOM, RAW, lat2tile, lon2tile, projector, readConfig } from './map-common.mjs';

// Shared public servers, tried in turn. Small blocks answer quickly; big ones time out in the city.
const OVERPASS = [
  ...(process.env.OVERPASS_URL ? [process.env.OVERPASS_URL] : []), // a mirror of your own choice goes first
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const DEM_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const BLOCK = 0.025;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const save = (file, data) => { // never leaves a half-written file behind
  writeFileSync(`${file}.part`, data);
  renameSync(`${file}.part`, file);
};

/** Tries each address in turn, backing off; null when every attempt fails. */
async function get(urls, init, accept = () => true) {
  for (let i = 0; i < 6; i++) {
    try {
      const res = await fetch(urls[i % urls.length], { ...init, signal: AbortSignal.timeout(75_000) });
      if (res.ok) {
        const data = Buffer.from(await res.arrayBuffer());
        if (accept(data)) return data;
      }
    } catch { /* timed out or dropped: try the next server */ }
    await sleep(4000 * (i + 1));
  }
  return null;
}

const cfg = readConfig();
const { toLatLon } = projector(cfg);
const radiusM = cfg.radiusKm * 1000;
const [north, west] = toLatLon(-radiusM, -radiusM);
const [south, east] = toLatLon(radiusM, radiusM);
mkdirSync(RAW, { recursive: true });
if (existsSync(`${RAW}/FAKE`)) throw new Error(`${RAW} holds the made-up test map. Delete that folder first, then fetch.`);
let missing = 0;

// 1. OpenStreetMap, nearest blocks first so the home area is playable early
const blocks = [];
for (let a = Math.floor(south / BLOCK); a * BLOCK < north; a++) for (let b = Math.floor(west / BLOCK); b * BLOCK < east; b++) blocks.push([a, b]);
const away = ([a, b]) => Math.hypot((a + 0.5) * BLOCK - cfg.lat, (b + 0.5) * BLOCK - cfg.lon);
blocks.sort((p, q) => away(p) - away(q));
for (const [n, [a, b]] of blocks.entries()) {
  const file = `${RAW}/osm_${a}_${b}.json`;
  if (existsSync(file)) continue;
  const box = [a * BLOCK, b * BLOCK, (a + 1) * BLOCK, (b + 1) * BLOCK].map((v) => v.toFixed(4)).join(',');
  const query = `[out:json][timeout:60][bbox:${box}];(
    way["highway"]; way["building"]; way["natural"~"^(water|beach|sand|wood|scrub)$"]; way["waterway"="riverbank"];
    way["landuse"~"^(grass|forest|meadow|orchard|farmland|recreation_ground)$"]; way["leisure"="park"]; relation["natural"="water"];
  );out geom qt;`;
  const data = await get(OVERPASS, {
    method: 'POST',
    headers: { 'User-Agent': 'browser-game-map-tool/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: query }).toString(),
  }, (d) => { try { return !JSON.parse(d).remark; } catch { return false; } }); // a remark means it gave up part-way
  if (data) save(file, data);
  else missing++;
  console.log(`map ${n + 1}/${blocks.length}${data ? '' : ' FAILED'}`);
  await sleep(4000); // be polite to the shared public servers
}

// 2. Elevation tiles covering the whole circle
for (let x = Math.floor(lon2tile(west, DEM_ZOOM)); x <= Math.floor(lon2tile(east, DEM_ZOOM)); x++) {
  for (let y = Math.floor(lat2tile(north, DEM_ZOOM)); y <= Math.floor(lat2tile(south, DEM_ZOOM)); y++) {
    const file = `${RAW}/dem_${DEM_ZOOM}_${x}_${y}.png`;
    if (existsSync(file)) continue;
    const data = await get([DEM_URL(DEM_ZOOM, x, y)]);
    if (data) save(file, data);
    else missing++;
  }
}
console.log(missing ? `${missing} files are missing. Run it again to fill them in.` : 'Done. Next: npm run map:bake');
process.exitCode = missing ? 1 : 0;
