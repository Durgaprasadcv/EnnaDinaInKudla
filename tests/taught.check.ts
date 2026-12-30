// Run: npm run check:taught   Teaching the characters sentences from the chat box.
import assert from 'node:assert/strict';
import { MAX_TAUGHT, corrected, parseTaught, setEdits, teach, type Taught } from '../src/core/taught';
import { setTaughtPhrases, speechParts } from '../src/core/tuluSpeech';

// Ordinary chat is left alone
for (const text of ['teach me Tulu', 'forget it', 'encha ullar?', 'teacher = my job', 'I forgot: sorry']) assert.equal(teach(text, []), null, text);

const one = teach('Teach:  Yaan   popundu = I am going', [])!;
assert.deepEqual(one.taught, [['Yaan popundu', 'I am going']]);
assert.equal(one.tulu, 'Yaan popundu');
assert.deepEqual(teach('teach Yaan popundu = I am going', [])!.taught, one.taught); // the colon is optional
assert.deepEqual(teach('teach: yaan popundu! = I will go', one.taught)!.taught, [['yaan popundu!', 'I will go']]); // corrected, not doubled
assert.match(teach('teach:', one.taught)!.reply, /Yaan popundu \[I am going\]/);
for (const text of ['teach: popundu', 'teach: = going', 'teach: popundu =', `teach: ${'x'.repeat(121)} = long`]) assert.deepEqual(teach(text, one.taught)!.taught, one.taught, text);
const forgot = { tulu: 'yaan popundu', meaning: '' };
assert.deepEqual(teach('forget yaan popundu', one.taught), { reply: 'Okay, I have forgotten “yaan popundu”.', taught: [], forgot });
const others = teach('forget: something [else]', one.taught)!; // perhaps another player's
assert.deepEqual([others.taught, others.forgot], [one.taught, { tulu: 'something', meaning: 'else' }]);
assert.equal(teach('forget:', one.taught)!.forgot, undefined);
assert.equal(teach('Yaan popundu [I will go]', one.taught)!.was, 'I am going'); // another meaning, or a correction
assert.equal(teach('teach: Yaan popundu = I am going!', one.taught)!.was, undefined);

// A sentence with its [meaning] is learned and still answered, whichever side the English is on
const going: Taught = [['doora povondullar', 'where are you going']];
for (const text of ['doora povondullar [where are you going]', 'where are you going [doora povondullar]']) {
  const lesson = teach(text, [])!;
  assert.deepEqual([lesson.taught.map(([t, m]) => [t.replace('?', ''), m]), lesson.talk], [going, 'doora povondullar [where are you going]'], text);
}
assert.equal(teach('Doora povondullar? [where are you going?]', going), null); // known already
assert.equal(teach('I am fine [it is a joke]', []), null);

const beach = teach('teach : yan beach g povondulle, barpara ? [ i am going to beach , would u like to join? ]', [])!;
assert.deepEqual(beach.taught, [['yan beach g povondulle, barpara ?', 'i am going to beach , would u like to join?']]);
assert.ok(beach.talk);
// A corrected answer may hold several meanings; an empty one is not learned
assert.deepEqual(teach('teach: Andu! [Yes!] Barpe. [I will come.]', [])!.taught, [['Andu! Barpe.', 'Yes! I will come.']]);
assert.deepEqual(teach('teach: Andu []', [])!.taught, []);

const full: Taught = Array.from({ length: MAX_TAUGHT }, (_, i) => [`word${i}`, 'x']);
assert.deepEqual(teach('teach: another = one', full)!.taught, [...full.slice(1), ['another', 'one']]); // the oldest makes room
assert.deepEqual(teach('teach: word3 = new', full)!.taught.at(-1), ['word3', 'new']); // correcting still works when full

assert.deepEqual(parseTaught('{broken'), []);
assert.deepEqual(parseTaught('{"a":1}'), []);
assert.deepEqual(parseTaught('[["a","b"],["a"],[1,2],["","x"],null]'), [['a', 'b']]);

// A taught sentence is said in the Tulu voice even when every word is new
assert.deepEqual(speechParts('Zumbe kelta!').map((p) => p.tulu), [false]);
setTaughtPhrases(['zumbe kelta']);
assert.deepEqual(speechParts('Zumbe kelta! The bus is late.').map((p) => p.tulu), [true, false]);
// The owner's corrections replace the game's own line, whatever its end mark; damaged ones are skipped
setEdits([['Kuda bale!', 'Kudora bale!', 'Come once more!'], ['Yaan', 'x'], null]);
assert.deepEqual(corrected(['Kuda bale.', 'Come again.']), ['Kudora bale!', 'Come once more!']);
assert.deepEqual(corrected(['Yaan', 'I']), ['Yaan', 'I']);
setEdits(undefined);
assert.deepEqual(corrected(['Kuda bale.', 'Come again.']), ['Kuda bale.', 'Come again.']);
console.log('taught check ok');
