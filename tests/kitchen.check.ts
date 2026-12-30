// Run with `npm run check:kitchen`. Plays chai and Maggi from the fridge to the dish rack, and the ways it can go wrong.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildKitchen } from '../src/world/kitchen';

const k = buildKitchen(new THREE.Group(), 0);
let time = 0;
const wait = (seconds: number): void => { for (const end = time + seconds; time < end;) k.update((time += 0.05)); };
const at = (id: string) => k.interactables.find((i) => i.id === id)!;
const press = (id: string, prompt: string): void => {
  assert.equal(at(id).getPrompt(), prompt);
  at(id).interact();
  wait(0.1);
};
const finish = (what: string): void => {
  for (let i = 0; i < 3; i++) { assert.equal(k.meal(), what); k.have(); k.have(); wait(1); } // a double tap is one bite
  assert.equal(k.meal(), null);
};
const wash = (ware: string): void => {
  press('tap', `E — Put the ${ware} in the basin`);
  press('tap', 'E — Wash up');
  assert.equal(at('tap').getPrompt(), 'Washing up…');
  wait(3.2);
  press('tap', 'E — Keep it on the rack');
  assert.equal(at('tap').getPrompt(), 'E — Turn on tap');
};

press('fridge', 'E — Open fridge');
press('fridge', 'E — Take milk');
press('maggi', 'Your hands are full');
press('stove', 'E — Make chai');
press('stove', 'Chai is cooking…');
wait(5.2);
press('stove', 'E — Pour the chai');
finish('Drink chai');

// The dirty glass must be washed before the next chai
press('tap', 'E — Put the glass in the basin');
wait(9);
press('fridge', 'E — Open fridge');
press('fridge', 'E — Take milk');
press('stove', 'Wash the glass in the basin first');
press('fridge', 'E — Put the milk back');
press('tap', 'E — Wash up');
wait(3.2);
press('tap', 'E — Keep it on the rack');

press('maggi', 'E — Take a Maggi packet');
press('stove', 'E — Cook Maggi');
wait(5.2);
press('stove', 'E — Serve the Maggi');
assert.ok(k.carrying());
finish('Eat Maggi');
wash('plate');

// Driving off with a dish leaves it at home, in the basin
press('maggi', 'E — Take a Maggi packet');
press('stove', 'E — Cook Maggi');
wait(5.2);
press('stove', 'E — Serve the Maggi');
assert.ok(k.putDown());
assert.ok(!k.putDown() && !k.carrying());
assert.equal(at('tap').getPrompt(), 'E — Wash up');
k.reset();
assert.equal(at('tap').getPrompt(), 'E — Turn on tap');

// Three helpings of milk, then a trip to the shop
let said = '';
k.notify = (message) => { said = message; };
k.buy('milk');
assert.match(said, /already full/);
for (let i = 3; i > 0; i--) {
  wait(9);
  press('fridge', 'E — Open fridge');
  press('fridge', 'E — Take milk');
  assert.ok(k.pourMilk() && !k.pourMilk());
  assert.equal(k.stock().milk, i - 1);
}
assert.match(said, /last of the milk/);
wait(9);
press('fridge', 'E — Open fridge');
assert.match(at('fridge').getPrompt(), /^No milk left/);
k.buy('milk');
assert.deepEqual(k.stock(), { milk: 0, bag: true });
press('fridge', 'E — Put the milk in the fridge');
assert.deepEqual(k.stock(), { milk: 3, bag: false });

// Chai from the shop: the glass goes back there, so nothing to wash at home
k.buy('chai');
finish('Drink chai');
assert.ok(!k.carrying());
assert.equal(at('tap').getPrompt(), 'E — Turn on tap');
k.buy('chai');
assert.ok(k.putDown());
assert.equal(at('tap').getPrompt(), 'E — Turn on tap');
k.buy('chai');
k.shareChai();
assert.ok(!k.carrying());
console.log('kitchen check ok');
