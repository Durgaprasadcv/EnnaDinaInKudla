// The invite-only "full" build: after `vite build`, copy the baked real map into dist/map-local/.
// Run with `npm run build:full`. Publish dist/ ONLY to a site behind a login (see DEPLOYMENT_PLAN.md):
// the map is centred on the owner's home. Only the game tiles go; the raw downloads (latitude and longitude) stay home.
import { cpSync, existsSync, readdirSync, statSync } from 'node:fs';

const FROM = 'public/map-local', TO = 'dist/map-local';
if (!existsSync(`${FROM}/manifest.json`)) throw new Error(`No baked map in ${FROM}. Run npm run map:fetch and npm run map:bake first.`);
if (existsSync(`${FROM}/raw/FAKE`)) throw new Error(`${FROM} holds the made-up test map, not your real one. Fetch and bake the real map first.`);

cpSync(`${FROM}/manifest.json`, `${TO}/manifest.json`);
cpSync(`${FROM}/tiles`, `${TO}/tiles`, { recursive: true });

const files = readdirSync(`${TO}/tiles`).map((f) => statSync(`${TO}/tiles/${f}`).size);
const biggest = Math.max(...files), total = files.reduce((a, b) => a + b, 0) + statSync(`${TO}/manifest.json`).size;
console.log(`Copied the map: ${files.length + 1} files, ${(total / 1e6).toFixed(1)} MB (biggest ${(biggest / 1e6).toFixed(1)} MB).`);
// Cloudflare Pages takes at most 20,000 files and 25 MiB per file
if (files.length + 10 > 20000 || biggest > 25 * 1024 * 1024) console.warn('Warning: over Cloudflare Pages limits (20,000 files, 25 MiB per file).');
console.log('Publish dist/ only to the invite-only site, never to the public one.');
