// Run with `npm run check:touch`. Every prompt the game can show must turn into the right buttons.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { promptActions, touchWords } from '../src/ui/touchWords';

assert.deepEqual(promptActions('E / F — Exit Jimny  •  G — Pick up friend'), [{ code: 'KeyE', label: 'Exit Jimny' }, { code: 'KeyG', label: 'Pick up friend' }]);
assert.deepEqual(promptActions('E — Get hot chaa  •  Enter — Chat').map((a) => a.code), ['KeyE', 'Enter']);
assert.deepEqual(promptActions('W — Swing higher  •  E / Space — Get up').map((a) => a.code), ['KeyW', 'KeyE']);
assert.deepEqual(promptActions('Jimny keys needed — on your desk'), [{ code: null, label: 'Jimny keys needed — on your desk' }]);
assert.deepEqual(promptActions(null), []);
assert.equal(touchWords('Walk to the Jimny and press E'), 'Walk to the Jimny and tap the button');
assert.equal(touchWords('Driving Jimny — WASD to drive, C for camera, E/F to exit'), 'Driving Jimny');

// Look through the game's own text: no prompt may start with a key the buttons do not know, and no leftover "press E"
for (const file of ['src/main.ts', 'src/items/keysManager.ts', 'src/world/people.ts', 'src/world/kitchen.ts', 'src/world/chores.ts', 'src/world/houseLayout.ts']) {
  for (const [, text] of readFileSync(file, 'utf8').matchAll(/['`]([^'`\n]+)['`]/g)) {
    if (/^(?:[A-Z]|Enter|Space)(?: \/ (?:[A-Z]|Space))? — /.test(text)) assert.ok(promptActions(text)[0].code, `${file}: "${text}" has no button`);
    assert.doesNotMatch(touchWords(text)!, /[Pp]ress [EFG]\b|WASD/, `${file}: "${text}"`);
  }
}
console.log('touch check ok');
