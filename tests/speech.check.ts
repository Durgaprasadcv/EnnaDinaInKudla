// Run: npm run check:speech   How Tulu lines are split and spelled for the device voices.
import assert from 'node:assert/strict';
import { speechParts, toDevanagari, toKannada, transliterate } from '../src/core/tuluSpeech';

// Converted letters match the game's hand-written spellings
assert.equal(transliterate('ullar'), 'ಉಳ್ಳರ್');
assert.equal(transliterate('encha'), 'ಎಂಚ');
assert.equal(transliterate('maaraya'), 'ಮಾರಯ');
assert.equal(transliterate('yedde'), 'ಯೆಡ್ಡೆ'); // the double dd takes its usual retroflex sound
// The game's own spelling wins where it has one
assert.equal(toKannada('Encha ullar?'), 'ಎಂಚ ಉಳ್ಳರ್?');
// Kannada lines up with Devanagari for a Hindi voice; short e becomes long e
assert.equal(toDevanagari('ಉಳ್ಳರ್'), 'उळ्ळर्');
assert.equal(toDevanagari('ಬಲೆ'), 'बले');

// A mixed reply: meanings dropped, Tulu and English separated
assert.deepEqual(speechParts('Yedde undu! [It is good!] My neighbour has retired. Dada avaste marre!'), [
  { tulu: true, text: 'Yedde undu!' },
  { tulu: false, text: 'My neighbour has retired.' },
  { tulu: true, text: 'Dada avaste marre!' },
]);
assert.deepEqual(speechParts('Ayyo enna wicket pondu! (Oh no!)'), [
  { tulu: true, text: 'Ayyo enna' }, { tulu: false, text: 'wicket' }, { tulu: true, text: 'pondu!' },
]);
assert.deepEqual(speechParts('The Hindu says it is dry.'), [{ tulu: false, text: 'The Hindu says it is dry.' }]);
console.log('speech check ok');
