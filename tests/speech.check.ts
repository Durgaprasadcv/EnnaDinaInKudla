// Run: npm run check:speech   How Tulu lines are split and spelled for the device voices.
import assert from 'node:assert/strict';
import { setSpelling, speechParts, toDevanagari, toKannada, transliterate } from '../src/core/tuluSpeech';

// Converted letters match the game's hand-written spellings
assert.equal(transliterate('ullar'), 'ಉಲ್ಲರ್');
assert.equal(transliterate('encha'), 'ಎಂಚ');
assert.equal(transliterate('maaraya'), 'ಮಾರಯ');
assert.equal(transliterate('yedde'), 'ಯೆಡ್ಡೆ'); // the double dd takes its usual retroflex sound
assert.equal(transliterate('malpundu'), 'ಮಲ್ಪುಂಡು');
// The game's own spelling wins where it has one
assert.equal(toKannada('Encha ullar?'), 'ಎಂಚ ಉಲ್ಲರ್?');
// The word list's spelling comes next, however the word is typed; whole words that differ stay apart
assert.equal(toKannada('kode Ooru uru oolpa'), 'ಕೋಡೆ ಊರು ಊರು ಒಲ್ಪ'.replace('ಒಲ್ಪ', transliterate('oolpa')));
assert.equal(toKannada('bale baale'), 'ಬಲೆ ಬಾಲೆ');
assert.deepEqual(speechParts('I do not have too many, go ask the pope.').map((p) => p.tulu), [false]); // English words on the list stay English
// Kannada lines up with Devanagari for a Hindi voice; short e becomes long e
assert.equal(toDevanagari('ಉಲ್ಲರ್'), 'उल्लर्');
assert.equal(toDevanagari('ಬಲೆ'), 'बले');

// A mixed reply: meanings dropped, Tulu and English separated
assert.deepEqual(speechParts('Yedde undu! [It is good!] My neighbour has retired. Dada avaste marre!'), [
  { tulu: true, text: 'Yedde undu!' },
  { tulu: false, text: 'My neighbour has retired.' },
  { tulu: true, text: 'Dada avaste marre!' },
]);
assert.deepEqual(speechParts('Ayyo enna wicket pondu! (Oh no!)'), [
  { tulu: true, text: 'Ayyo enna wicket pondu!' }, // a loanword stays in the Tulu voice
]);
assert.deepEqual(speechParts('The Hindu says it is dry.'), [{ tulu: false, text: 'The Hindu says it is dry.' }]);
// Words the list does not know stay Tulu when the sentence is, or when its meaning follows in brackets
assert.deepEqual(speechParts('Andu, neer dosa thinde! Yedde undu. [Yes, I ate neer dosa! It is good.]'), [{ tulu: true, text: 'Andu, neer dosa thinde! Yedde undu.' }]);
assert.deepEqual(speechParts('Aye panpe kelasa undu [He says there is work]. Come back later.').map((p) => p.tulu), [true, false]);
// ...but one Tulu word does not turn an English sentence into Tulu
assert.deepEqual(speechParts('My tea shop is just here, Maaraya! Fresh and hot.').map((p) => [p.tulu, p.text]), [
  [false, 'My tea shop is just here,'], [true, 'Maaraya!'], [false, 'Fresh and hot.'],
]);
// The owner's Kannada letters come first, also for the game's own words and new ones
setSpelling([['Encha', 'ಎಂಚಾ'], ['gammath', 'ಗಮ್ಮತ್'], ['bad'], null]);
assert.equal(toKannada('encha gammath'), 'ಎಂಚಾ ಗಮ್ಮತ್');
assert.deepEqual(speechParts('Gammath!').map((p) => p.tulu), [true]);
setSpelling(undefined);
assert.equal(toKannada('encha'), 'ಎಂಚ');
console.log('speech check ok');
