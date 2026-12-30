// Run with `npm run check:save`. A good save comes back whole; a damaged one never breaks the game.
import assert from 'node:assert/strict';
import { parseSave, saveSpot, type Save } from '../src/core/save';

const good: Save = {
  hours: 17.5, keys: ['car', 'bike'], tourAt: 2, muted: true, friendIn: 'car',
  vehicles: { car: [120, 3, -400, 1.2, 0.05, 0], bike: [3.2, 0, 8.8, -1.57, 0, 0], friend: [8, 0, -53, 3.14, 0, 0] }, at: 'car', milk: 1, bag: true, watered: [3.5, 0, 24],
};
const read = (change: object = {}): Save | null => parseSave(JSON.stringify({ v: 1, ...good, ...change }));
assert.deepEqual(read(), good);
assert.deepEqual(saveSpot(good), good.vehicles.car);
assert.equal(saveSpot(read({ at: 'desk' })!), null);
assert.deepEqual(saveSpot(read({ at: [50, 1, 60, 0] })!), [50, 1, 60, 0]);
assert.deepEqual(read({ keys: ['bike', 'bike', 'plane'], at: 'desk' })!.keys, ['bike']);

// Saves from before the milk and plants still open
const old = read({ milk: undefined, bag: undefined, watered: undefined })!;
assert.deepEqual([old.milk, old.bag, old.watered, old.at], [3, false, [0, 0, 0], 'car']);

for (const text of [null, '', '{', 'null', '[]', '"x"']) assert.equal(parseSave(text), null);
for (const bad of [
  { v: 2 }, { hours: 24 }, { hours: null }, { keys: 'car' }, { tourAt: -1 }, { tourAt: 1.5 }, { at: 'moon' }, { at: [1, 2, null, 0] },
  { at: 'friend' }, // no key for it
  { at: 'car', keys: ['venue'] }, // a friend's Jimny: main.ts saves the place beside it instead
  { at: 'venue', keys: ['venue'] }, // saved before there was one
  { vehicles: { ...good.vehicles, venue: [1] } },
  { vehicles: { ...good.vehicles, car: [1, 2] } }, { vehicles: { ...good.vehicles, car: [1e9, 0, 0, 0, 0, 0] } }, { vehicles: null },
]) assert.equal(read(bad), null, JSON.stringify(bad));
console.log('save check ok');
