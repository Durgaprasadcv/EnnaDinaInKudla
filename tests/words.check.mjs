// Run: node tests/words.check.mjs   The shared vocabulary and the bad-word filter, on a real SQLite; no account needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { hasBadWord } from '../src/core/badWords.ts';
import { WORDS } from '../src/core/tuluWords.ts';
import worker from '../server/chat/worker.js';
import { relevant } from '../server/chat/words.js';

// The filter: disguises are caught, look-alikes are not
for (const bad of ['shit', 'SHIT!', 'sh1t', 'shiiiit', 's.h.i.t', 's h i t', 'what the fuck', 'fucking', '$hit', 'b*itch', 'sule maga', 'shits']) assert.ok(hasBadWord(bad), bad);
for (const good of ['Scunthorpe', 'class', 'sixty', 'gandu [male]', 'I am a student', 'pass the glass', 'a b c', 'Yedde undu!', '35 C, 100 rupees']) assert.ok(!hasBadWord(good), good);
assert.ok(hasBadWord('you Donkey!', ['donkey']));
assert.ok(hasBadWord('a lazy  donkey', ['lazy donkey']));
for (const file of ['src/world/talk.ts', 'src/world/people.ts', 'src/core/tuluSpeech.ts', 'server/chat/worker.js']) {
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => assert.ok(!hasBadWord(line), `${file}:${i + 1}`));
}

// Cloudflare D1's calls, on SQLite in memory
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync('server/chat/schema.sql', 'utf8'));
const DB = { prepare: (text) => {
  const at = (values) => ({
    bind: (...v) => at(v),
    all: async () => ({ results: sql.prepare(text).all(...values) }),
    first: async () => sql.prepare(text).get(...values) ?? null,
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  return at([]);
} };
globalThis.fetch = async () => new Response('', { status: 404 }); // no live facts
let aiSays = 'Yedde undu!';
const seen = [];
const env = { DB, OWNER_KEY: 'a long test key ಕ', ALLOWED_ORIGINS: 'http://game.test', AI: { run: async (_, input) => { seen.push(input); return { response: aiSays }; } } };
const call = async (path, body, { origin = 'http://game.test', key, ...extra } = {}) => {
  const res = await worker.fetch(new Request(`https://chat.test${path}`, body
    ? { method: 'POST', headers: { Origin: origin, ...(key ? { Authorization: `Bearer ${encodeURIComponent(key)}` } : {}) }, body: JSON.stringify(body) }
    : { headers: { Origin: origin } }), { ...env, ...extra });
  return { status: res.status, ...(await res.json()) };
};
const own = (body, options) => call('/review', body, { origin: 'https://chat.test', key: env.OWNER_KEY, ...options });

// Suggesting
assert.deepEqual(await call('/share', { tulu: 'Zumbe  kelta!', meaning: 'the ferry is late' }), { status: 200, known: false, others: [] });
assert.equal((await call('/share', { tulu: 'zumbe kelta', meaning: 'The ferry is late!' })).known, true);
// The same Tulu may mean something else; until it is approved, any player can remove one meaning or all
const forget = (tulu, meaning) => call('/share', { tulu, meaning, forget: true });
assert.equal((await call('/share', { tulu: 'zumbe kelta', meaning: 'something else' })).known, false);
assert.deepEqual(await forget('ZUMBE kelta.', 'Something else'), { status: 200, removed: true, approved: false });
assert.deepEqual((await own({ do: 'list' })).waiting.map((p) => p.meaning), ['the ferry is late']);
assert.deepEqual(await forget('zumbe kelta'), { status: 200, removed: true, approved: false });
assert.deepEqual(await forget('zumbe kelta'), { status: 200, removed: false, approved: false });
await call('/share', { tulu: 'Zumbe  kelta!', meaning: 'the ferry is late' });
for (const [tulu, meaning] of [['shit', 'x'], ['call me', '98765 43210'], ['see', 'https://x.test']]) assert.equal((await call('/share', { tulu, meaning })).status, 422, tulu);
assert.equal((await call('/share', { tulu: 'x' })).status, 400);
assert.equal((await call('/share', { tulu: 'a', meaning: 'b' }, { origin: 'https://evil.test' })).status, 403);
assert.equal((await call('/share', { tulu: 'a', meaning: 'b' }, { SHARE_LIMIT: { limit: async () => ({ success: false }) } })).status, 429);
assert.equal((await call('/share', { tulu: 'a', meaning: 'b' }, { DB: undefined })).status, 503);

// Nothing reaches players before it is approved
assert.deepEqual((await call('/words')).phrases, []);
await call('/', { text: 'zumbe kelta' });
assert.doesNotMatch(seen.at(-1).messages[0].content, /ferry/);

// Only the owner gets in
assert.equal((await own({ do: 'list' }, { key: 'wrong password here' })).status, 401);
assert.equal((await own({ do: 'list' }, { key: undefined })).status, 401);
assert.equal((await own({ do: 'list' }, { origin: 'http://game.test' })).status, 403);
assert.equal((await own({ do: 'list' }, { OWNER_KEY: 'short', key: 'short' })).status, 503);
assert.equal((await own({ do: 'list' }, { OWNER_KEY: undefined, key: 'undefined' })).status, 503);
const page = await worker.fetch(new Request('https://chat.test/review'), env);
const html = await page.text();
assert.match(page.headers.get('Content-Security-Policy'), /default-src 'none'/);
assert.doesNotMatch(html, /Zumbe|NONCE/);
new Function(html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1]); // the page's script at least parses

// Approving, with a correction
const [item] = (await own({ do: 'list' })).waiting;
let lists = await own({ do: 'save', id: item.id, tulu: 'Zumbe kelta', meaning: 'the ferry is very late' });
assert.deepEqual([lists.waiting.length, lists.approved.length], [0, 1]);
assert.deepEqual((await call('/words')).phrases, [['Zumbe kelta', 'the ferry is very late']]);
assert.deepEqual(await forget('zumbe kelta'), { status: 200, removed: false, approved: true }); // approved: players cannot touch it
assert.deepEqual(await call('/share', { tulu: 'zumbe kelta', meaning: 'other' }), { status: 200, known: false, others: ['the ferry is very late'] });
assert.deepEqual(await forget('zumbe kelta'), { status: 200, removed: true, approved: true });
assert.deepEqual((await call('/words')).phrases, [['Zumbe kelta', 'the ferry is very late']]);
await call('/', { text: 'zumbe kelta' });
assert.match(seen.at(-1).messages[0].content, /local people[^\n]*\n- Zumbe kelta = the ferry is very late/);
assert.equal((await own({ do: 'save', tulu: 'bus batthundu', meaning: 'the bus came' })).approved.length, 2); // added directly
assert.equal((await own({ do: 'save', id: item.id, tulu: 'Bus batthundu', meaning: 'The bus came.' })).status, 409);

// Blocked words, added by the owner, apply to sharing, chat and the AI's answer
await own({ do: 'block', word: 'Donkey' });
assert.equal((await call('/share', { tulu: 'donkey', meaning: 'x' })).status, 422);
const before = seen.length;
assert.equal((await call('/', { text: 'you donkey' })).blocked, true);
assert.equal(seen.length, before); // the AI never sees it
aiSays = 'You donkey!';
assert.equal((await call('/', { text: 'hello' })).status, 503);
aiSays = 'Yedde undu!';
assert.deepEqual((await own({ do: 'unblock', word: 'donkey' })).blocked, []);
assert.equal((await call('/', { text: 'hello', taught: [['shit', 'x'], ['popundu', 'going']] })).status, 200);
assert.match(seen.at(-1).messages[0].content, /- popundu = going/);
assert.doesNotMatch(seen.at(-1).messages[0].content, /"shit"/);
assert.equal((await own({ do: 'delete', id: item.id })).approved.length, 1);

// A full waiting list, and a long shared list: only the sentences that fit go to the AI
for (let i = 0; i < 200; i++) sql.prepare('INSERT INTO phrases (tulu, meaning, bare, at) VALUES (?, ?, ?, 0)').run(`w${i}`, 'x', `w${i}`);
assert.equal((await call('/share', { tulu: 'one more', meaning: 'x' })).status, 200); // the oldest waiting one makes room
assert.equal((await call('/share', { tulu: 'one more', meaning: 'x' })).known, true);
assert.deepEqual({ ...sql.prepare('SELECT COUNT(*) AS n, SUM(bare = ?) AS oldest FROM phrases WHERE approved = 0').get('w0') }, { n: 200, oldest: 0 });
const many = Array.from({ length: 300 }, (_, i) => [`padha${i}`, 'filler']);
const picked = relevant([...many, ['meen undu', 'there is fish']], 'Is there any fish?');
assert.deepEqual([picked.length, picked[0]], [25, ['meen undu', 'there is fish']]);

// The game's own Tulu: on the list, always given to the AI, and a correction reaches the AI and the game
await call('/', { text: 'hi' });
assert.match(seen.at(-1).messages[0].content, /Everyday Tulu: Namaskara/); // before it is on the list
const seed = fs.readFileSync('server/chat/seed.sql', 'utf8');
sql.exec(seed);
const size = () => sql.prepare('SELECT COUNT(*) AS n FROM phrases WHERE builtin IS NOT NULL').get().n;
const count = size();
assert.equal(count, seed.match(/^ {2}\('/gm).length); // none twice
sql.exec(seed);
assert.equal(size(), count);
lists = await own({ do: 'list' });
for (const p of lists.approved) assert.ok(!hasBadWord(`${p.tulu} ${p.meaning}`), p.tulu);
assert.ok(!lists.approved[0].builtin);
assert.deepEqual((await call('/words')).edits, []);
const kuda = lists.approved.find((p) => p.tulu === 'Kuda bale!');
await own({ do: 'save', id: kuda.id, tulu: 'Kudora bale!', meaning: 'Come once more!' });
assert.deepEqual((await call('/words')).edits, [['Kuda bale!', 'Kudora bale!', 'Come once more!']]);
await call('/', { text: 'yaan' });
const told = seen.at(-1).messages[0].content;
assert.match(told, /- Kudora bale! = Come once more!/);
assert.doesNotMatch(told, /Everyday Tulu: Namaskara|Kuda bale/);

// The grammar and the words that fit go along when Tulu is spoken or asked about, not with plain English
const sent = async (text) => { await call('/', { text }); return seen.at(-1).messages[0].content; };
assert.match(await sent('yaan kode poye'), /How Tulu works[\s\S]*- kode = yesterday/);
assert.doesNotMatch(await sent('yaan kode poye'), /- pili/);
assert.match(await sent('How do I say yesterday in Tulu?'), /- kode = yesterday/);
assert.doesNotMatch(await sent('Where is the beach?'), /How Tulu works/);

// The word list: filled for the owner, whose corrections reach the AI and the voice
lists = await own({ do: 'list' });
assert.equal(lists.words.length, WORDS.length);
assert.deepEqual((await call('/words')).spelling, []);
const kode = lists.words.find((w) => w.tulu === 'kode');
await own({ do: 'word', id: kode.id, tulu: 'Kode', kannada: 'ಕೋಡೆ್', meaning: 'the day before today' });
assert.equal((await own({ do: 'word', tulu: 'gammath', kannada: '', meaning: 'fun, great' })).words.length, WORDS.length + 1);
assert.deepEqual((await call('/words')).spelling, [['kode', 'ಕೋಡೆ್']]);
assert.match(await sent('yaan kode poye, gammath aand'), /- kode = the day before today[\s\S]*- gammath = fun, great|- gammath = fun, great[\s\S]*- kode = the day before today/);
assert.equal((await own({ do: 'word', tulu: 'KODE', kannada: '', meaning: 'x' })).status, 409);
assert.equal((await own({ do: 'word', tulu: 'x', kannada: 'latin', meaning: 'x' })).status, 400);
assert.equal((await own({ do: 'word', tulu: 'two words', kannada: '', meaning: 'x' })).status, 400);
assert.equal((await call('/review', { do: 'word', tulu: 'x', meaning: 'x' }, { origin: 'https://chat.test', key: 'wrong password here' })).status, 401);
assert.equal((await own({ do: 'deleteWord', id: kode.id })).words.length, WORDS.length); // and it stays deleted
assert.doesNotMatch(await sent('yaan kode poye'), /- kode =/);
// Plain English gets a short prompt: the free allowance lasts longer
assert.ok((await sent('What should I eat here?')).split('\n- ').length < 40);

// A database that is down leaves the chat working
const log = console.log; console.log = () => {};
const clock = Date.now; Date.now = () => clock() + 300_000; // the kept list is stale
let asked = 0;
const down = { prepare: () => { asked++; throw new Error('down'); } };
assert.equal((await call('/', { text: 'hi' }, { DB: down })).status, 200);
assert.equal(asked, 1);
Date.now = clock;
console.log = log;
console.log('words check ok');
