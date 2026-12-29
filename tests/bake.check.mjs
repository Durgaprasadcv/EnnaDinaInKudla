// Run: node tests/bake.check.mjs   Synthetic data only, never real map data.
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { chunksInRadius, decodePng, encodePng, terrarium } from '../tools/map-common.mjs';

// A 2 x 2 PNG using the Sub and Up filters
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); return b; };
const ihdr = Buffer.from([0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0]);
const rows = Buffer.from([1, 10, 20, 30, 1, 1, 1, 2, 5, 5, 5, 5, 5, 5]);
const png = decodePng(Buffer.concat([Buffer.alloc(8), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
assert.deepEqual([...png.px], [10, 20, 30, 11, 21, 31, 15, 25, 35, 16, 26, 36]);

// Encoder and decoder agree, and Terrarium decodes sea level as 0 m
const rgb = Buffer.from([128, 0, 0, 128, 10, 128, 1, 2, 3, 4, 5, 6]);
assert.deepEqual([...decodePng(encodePng(2, 2, rgb)).px], [...rgb]);
assert.equal(terrarium(128, 0, 0), 0);
assert.equal(terrarium(128, 10, 128), 10.5);

// Download chunks cover the circle: a 1 km radius in 500 m chunks is the 4 x 4 block around home
assert.equal(chunksInRadius(1000, 500).length, 16);
assert.equal(chunksInRadius(10000, 2000).length, 96);
console.log('bake check ok');
