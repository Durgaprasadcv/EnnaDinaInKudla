// Downloads OpenStreetMap data and elevation around the point in map.local.json (gitignored).
// Run: node tools/fetch-map.mjs   Safe to stop and rerun: finished files are kept.
// Requests cover large blocks on a fixed 0.025 degree grid (about 2.7 km), so the servers never see the centre point.
import fs from 'node:fs';
import path from 'node:path';

const { lat, lon, radiusKm } = JSON.parse(fs.readFileSync('map.local.json', 'utf8'));
const OUT = 'public/map-local/raw';
fs.mkdirSync(OUT, { recursive: true });

const STEP = 0.025;
const dLat = radiusKm / 110.6;
const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
const cells = (min, max) => {
  const list = [];
  for (let i = Math.floor(min / STEP); i * STEP < max; i++) list.push(i);
  return list;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const save = (file, data) => {
  fs.writeFileSync(`${file}.part`, data);
  fs.renameSync(`${file}.part`, file);
};

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
let failed = 0;

async function get(url, options, tries = 6) {
  for (let i = 0; i < tries; i++) {
    try {
      const target = Array.isArray(url) ? url[i % url.length] : url;
      const res = await fetch(target, { ...options, signal: AbortSignal.timeout(75_000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      console.log(`  ${res.status}, retrying`);
    } catch (error) {
      console.log(`  ${error.name}, retrying`);
    }
    await sleep(4_000 * (i + 1));
  }
  failed++;
  return null;
}

// Nearest blocks first, so the home area is playable before the rest arrives
const blocks = cells(lat - dLat, lat + dLat).flatMap((a) => cells(lon - dLon, lon + dLon).map((b) => [a, b]));
const from = ([a, b]) => Math.hypot((a + 0.5) * STEP - lat, (b + 0.5) * STEP - lon);
blocks.sort((p, q) => from(p) - from(q));
console.log(`${blocks.length} blocks`);
for (const [a, b] of blocks) {
  const file = path.join(OUT, `osm_${a}_${b}.json`);
  if (fs.existsSync(file)) continue;
  const box = [a * STEP, b * STEP, (a + 1) * STEP, (b + 1) * STEP].map((v) => v.toFixed(4)).join(',');
  const query = `[out:json][timeout:60][bbox:${box}];(way[highway];way[building];way[natural~"^(water|wood|beach|coastline|scrub)$"];way[waterway=riverbank];way[landuse~"^(forest|grass|meadow|farmland|orchard)$"];way[leisure=park];relation[natural=water];);out geom qt;`;
  const data = await get(SERVERS, {
    method: 'POST',
    headers: { 'User-Agent': 'browser-game-map-tool/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: query }),
  });
  if (!data) continue;
  const parsed = JSON.parse(data);
  if (parsed.remark) { // the server ran out of time part-way
    console.log(`osm ${a} ${b}: incomplete, left for the next run`);
    failed++;
    continue;
  }
  save(file, data);
  console.log(`osm ${a} ${b}: ${parsed.elements.length} items`);
  await sleep(4_000);
}

// Terrarium elevation, zoom 13: about 19 m per pixel here
const Z = 13;
const tileX = (l) => Math.floor(((l + 180) / 360) * 2 ** Z);
const tileY = (l) => Math.floor(((1 - Math.asinh(Math.tan((l * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z);
for (let x = tileX(lon - dLon); x <= tileX(lon + dLon); x++) {
  for (let y = tileY(lat + dLat); y <= tileY(lat - dLat); y++) {
    const file = path.join(OUT, `dem_${Z}_${x}_${y}.png`);
    if (fs.existsSync(file)) continue;
    const data = await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`);
    if (data) save(file, data);
    await sleep(300);
  }
}
console.log(failed ? `Finished with ${failed} missing. Run again to fill them in.` : 'Finished.');
process.exitCode = failed ? 1 : 0;
