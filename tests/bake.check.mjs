// Run: node tests/bake.check.mjs   Synthetic shapes only, never real map data.
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { clipToSquare as clip, decodePng, joinRings as rings } from '../tools/map-common.mjs';

const area = (p) => Math.abs(p.reduce((s, [x, z], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * z; }, 0)) / 2;
assert.equal(area(clip([[-5, -5], [5, -5], [5, 5], [-5, 5]], 0, 0, 10)), 25);
assert.deepEqual(clip([[20, 20], [30, 20], [30, 30]], 0, 0, 10), []);
assert.equal(rings([[[0, 0], [10, 0]], [[0, 0], [0, 10], [10, 10]], [[10, 10], [10, 0]]]).length, 1);

// A 2 x 2 PNG using the Sub and Up filters
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); return b; };
const ihdr = Buffer.from([0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0]);
const rows = Buffer.from([1, 10, 20, 30, 1, 1, 1, 2, 5, 5, 5, 5, 5, 5]);
const png = decodePng(Buffer.concat([Buffer.alloc(8), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
assert.deepEqual([...png.px], [10, 20, 30, 11, 21, 31, 15, 25, 35, 16, 26, 36]);
console.log('bake check ok');
