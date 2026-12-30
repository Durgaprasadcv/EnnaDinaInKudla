// The shared vocabulary: players suggest, the owner approves on /review, and every character uses what was approved.
import { hasBadWord } from '../../src/core/badWords.ts';
import { WORDS } from '../../src/core/tuluWords.ts';

const MAX_WAITING = 200, MAX_APPROVED = 500, MIN_KEY = 12;
const PER_MESSAGE = 25; // approved sentences sent to the AI with one message
const FRESH = 60_000;

export const clean = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** [tulu, meaning] tidied to the limits in src/core/taught.ts, or null. */
export const pairOf = (tulu, meaning) => {
  const pair = [clean(tulu, 120), clean(meaning, 160)].map((s) => s.replace(/"/g, "'").replace(/\|/g, '/'));
  return pair[0] && pair[1] ? pair : null;
};
const bare = (text) => text.toLowerCase().replace(/[\s.!?]+$/, '');
/** What makes a sentence the same: its Tulu and its meaning, as one word can mean several things. Kept in the `bare` column. */
const keyOf = ([tulu, meaning]) => `${bare(tulu)}|${bare(meaning)}`;
const SAME_TULU = "substr(bare, 1, instr(bare, '|') - 1) = ?";

const EMPTY = { phrases: [], basics: [], added: [], edits: [], words: WORDS, spelling: [], blocked: [] };
const SPELLED = new Map(WORDS.map(([tulu, kannada]) => [tulu, kannada]));
const MAX_WORDS = 1000;
let cache = { ...EMPTY, at: -Infinity };

/**
 * Approved sentences and the owner's blocked words; empty while the list is not set up or not reachable. `basics` is the
 * game's own Tulu as it stands now, `added` the rest, and `edits` the corrected basics as [original, tulu, meaning]. `words` is the
 * word list, and `spelling` the Kannada letters in it that differ from the game's own.
 */
export async function sharedWords(env, now) {
  if (!env.DB) return EMPTY;
  if (now - cache.at < FRESH) return cache;
  try {
    const [phrases, blocked, saved] = await Promise.all([
      env.DB.prepare('SELECT tulu, meaning, builtin FROM phrases WHERE approved = 1 ORDER BY id DESC').all(),
      env.DB.prepare('SELECT word FROM blocked').all(),
      env.DB.prepare('SELECT tulu, kannada, meaning FROM words ORDER BY id').all(),
    ]);
    const all = phrases.results, pairs = (list) => list.map((p) => [p.tulu, p.meaning]);
    cache = {
      phrases: pairs(all), basics: pairs(all.filter((p) => p.builtin)), added: pairs(all.filter((p) => !p.builtin)),
      edits: all.filter((p) => p.builtin && p.builtin !== `${p.tulu}|${p.meaning}`).map((p) => [p.builtin.split('|')[0], p.tulu, p.meaning]),
      words: saved.results.length ? saved.results.map((w) => [w.tulu, w.kannada, w.meaning]) : WORDS,
      spelling: saved.results.filter((w) => w.kannada && SPELLED.get(w.tulu) !== w.kannada).map((w) => [w.tulu, w.kannada]),
      blocked: blocked.results.map((b) => b.word), at: now,
    };
  } catch (error) {
    console.log(`shared words: ${error.message}`);
    cache = { ...cache, at: now }; // keep the last good list, and do not ask again for a minute
  }
  return cache;
}

const tokens = (text) => new Set((text.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu) ?? []));
/** The sentences that share words with the chat, best first, then the newest. */
export const relevant = (phrases, said) => scored(phrases, said).slice(0, PER_MESSAGE).map((p) => p.pair);
/** Only the ones that share a word with the chat. */
export const matching = (phrases, said) => scored(phrases, said).filter((p) => p.score > 0).slice(0, PER_MESSAGE).map((p) => p.pair);
function scored(phrases, said) {
  const heard = tokens(said);
  return phrases.map((pair) => ({ pair, score: [...tokens(pair.join(' '))].filter((t) => heard.has(t)).length })).sort((a, b) => b.score - a.score);
}

/**
 * POST /share { tulu, meaning }: waits for the owner. No name or address is kept with it, so until it is approved any player
 * can remove it with { tulu, forget: true }, or only one of its meanings by adding `meaning`. Approved ones stay.
 */
export async function share(body, request, env, now, answer) {
  if (!env.DB) return answer(503, { error: 'not set up' });
  if (env.SHARE_LIMIT) {
    const { success } = await env.SHARE_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
    if (!success) return answer(429, { error: 'slow down' });
  }
  if (body?.forget === true) {
    const [tulu, meaning] = pairOf(body.tulu, body.meaning || '-') ?? [''];
    const where = body.meaning ? 'bare = ?' : SAME_TULU, key = body.meaning ? keyOf([tulu, meaning]) : bare(tulu);
    const { meta } = await env.DB.prepare(`DELETE FROM phrases WHERE approved = 0 AND ${where}`).bind(key).run();
    return answer(200, { removed: meta.changes > 0, approved: !!(await env.DB.prepare(`SELECT id FROM phrases WHERE ${where}`).bind(key).first()) });
  }
  const pair = pairOf(body?.tulu, body?.meaning);
  if (!pair) return answer(400, { error: 'needs a sentence and its meaning' });
  const text = pair.join(' ');
  if (hasBadWord(text, (await sharedWords(env, now)).blocked)) return answer(422, { error: 'bad word' });
  if (/https?:|www\.|@|(?:\d[\s-]*){6,}/i.test(text)) return answer(422, { error: 'no links or numbers' });
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM phrases WHERE approved = 0').first();
  const { meta } = await env.DB.prepare('INSERT OR IGNORE INTO phrases (tulu, meaning, bare, at) VALUES (?, ?, ?, ?)').bind(...pair, keyOf(pair), now).run();
  if (meta.changes && n >= MAX_WAITING) await env.DB.prepare('DELETE FROM phrases WHERE id = (SELECT MIN(id) FROM phrases WHERE approved = 0)').run(); // the oldest makes room
  const others = (await env.DB.prepare(`SELECT meaning FROM phrases WHERE approved = 1 AND ${SAME_TULU}`).bind(bare(pair[0])).all()).results.map((p) => p.meaning);
  return answer(200, { known: meta.changes === 0, others });
}

const digest = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
/** Compares every byte, so the time taken says nothing about the password. */
async function isOwner(request, env) {
  const given = (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  let sent;
  try { sent = decodeURIComponent(given); } catch { return false; }
  const [a, b] = await Promise.all([digest(sent), digest(env.OWNER_KEY)]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

/** POST /review { do, ... } with the owner's password. Always answers with the lists as they are now. */
export async function review(body, request, env, now, answer) {
  if (!env.DB || (env.OWNER_KEY ?? '').length < MIN_KEY) return answer(503, { error: `not set up: needs the database and an OWNER_KEY of ${MIN_KEY} or more characters` });
  if (env.REVIEW_LIMIT) {
    const { success } = await env.REVIEW_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
    if (!success) return answer(429, { error: 'too many tries, wait a minute' });
  }
  if (!(await isOwner(request, env))) return answer(401, { error: 'wrong password' });

  const run = (sql, ...values) => env.DB.prepare(sql).bind(...values).run();
  const id = Number(body?.id);
  if (body?.do === 'save') { // approve or correct a sentence, or add one of your own
    const pair = pairOf(body.tulu, body.meaning);
    if (!pair) return answer(400, { error: 'needs a sentence and its meaning' });
    if (hasBadWord(pair.join(' '), (await sharedWords(env, now)).blocked)) return answer(422, { error: 'that has a blocked word' });
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM phrases WHERE approved = 1 AND id <> ?').bind(id || 0).first();
    if (n >= MAX_APPROVED) return answer(507, { error: `the shared list is full (${MAX_APPROVED})` });
    const twin = await env.DB.prepare('SELECT id FROM phrases WHERE bare = ? AND id <> ?').bind(keyOf(pair), id || 0).first();
    if (twin && id) return answer(409, { error: 'that Tulu with that meaning is already on the list. Give it another meaning, or leave it' });
    if (id || twin) await run('UPDATE phrases SET tulu = ?, meaning = ?, bare = ?, approved = 1 WHERE id = ?', ...pair, keyOf(pair), id || twin.id);
    else await run('INSERT INTO phrases (tulu, meaning, bare, approved, at) VALUES (?, ?, ?, 1, ?)', ...pair, keyOf(pair), now);
  } else if (body?.do === 'delete') {
    await run('DELETE FROM phrases WHERE id = ?', id || 0);
  } else if (body?.do === 'word') { // correct a word, or add one
    const [tulu, meaning] = pairOf(body.tulu, body.meaning) ?? [''], kannada = clean(body.kannada, 60);
    if (!/^[a-z']{1,40}$/i.test(tulu)) return answer(400, { error: 'needs one Tulu word in English letters, and its meaning' });
    if (kannada && !/^[\u0C80-\u0CFF\u200c\u200d]+$/.test(kannada)) return answer(400, { error: 'the Kannada box takes Kannada letters only, or leave it empty' });
    if (hasBadWord(`${tulu} ${meaning}`, (await sharedWords(env, now)).blocked)) return answer(422, { error: 'that has a blocked word' });
    const { n, twin } = await env.DB.prepare('SELECT COUNT(*) AS n, MAX(tulu = ? AND id <> ?) AS twin FROM words').bind(tulu.toLowerCase(), id || 0).first();
    if (twin) return answer(409, { error: `${tulu} is on the word list already: put both meanings in one` });
    if (!id && n >= MAX_WORDS) return answer(507, { error: `the word list is full (${MAX_WORDS})` });
    if (id) await run('UPDATE words SET tulu = ?, kannada = ?, meaning = ? WHERE id = ?', tulu.toLowerCase(), kannada, meaning, id);
    else await run('INSERT INTO words (tulu, kannada, meaning) VALUES (?, ?, ?)', tulu.toLowerCase(), kannada, meaning);
  } else if (body?.do === 'deleteWord') {
    await run('DELETE FROM words WHERE id = ?', id || 0);
  } else if (body?.do === 'block' || body?.do === 'unblock') {
    const word = clean(body.word, 40).toLowerCase();
    if (!word) return answer(400, { error: 'type a word' });
    await run(body.do === 'block' ? 'INSERT OR IGNORE INTO blocked (word) VALUES (?)' : 'DELETE FROM blocked WHERE word = ?', word);
  } else if (body?.do !== 'list') return answer(400, { error: 'unknown action' });

  if (!(await env.DB.prepare('SELECT id FROM words LIMIT 1').first())) {
    await run("INSERT INTO words (tulu, kannada, meaning) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]') FROM json_each(?)", JSON.stringify(WORDS));
  }
  cache = { ...cache, at: -Infinity }; // other Cloudflare machines follow within a minute
  const all = (await env.DB.prepare('SELECT id, tulu, meaning, approved, builtin FROM phrases ORDER BY builtin IS NOT NULL, id DESC').all()).results;
  const { blocked } = await sharedWords(env, now);
  const words = (await env.DB.prepare('SELECT id, tulu, kannada, meaning FROM words ORDER BY tulu').all()).results;
  return answer(200, { waiting: all.filter((p) => !p.approved), approved: all.filter((p) => p.approved), words, blocked });
}

/** GET /review: the owner's page. It holds nothing until the password is accepted. */
export function reviewPage() {
  const nonce = crypto.randomUUID();
  return new Response(PAGE.replaceAll('NONCE', nonce), { headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
  } });
}

const PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Shared Tulu</title>
<style nonce="NONCE">
  body { margin: 0 auto; padding: 20px 16px 60px; max-width: 760px; background: #101a20; color: #f3efe6; font: 16px/1.45 system-ui, sans-serif; }
  summary { min-height: 44px; display: flex; align-items: center; margin-top: 20px; font-size: 18px; font-weight: 700; cursor: pointer; color: #ffd27d; }
  #words li input, #addWord input { flex-basis: 120px; }
  h1 { color: #ffd27d; font-size: 24px; margin: 0 0 4px; } h2 { font-size: 18px; margin: 28px 0 8px; }
  p { color: #c3d0d4; margin: 4px 0 12px; } [hidden] { display: none !important; }
  form, li { display: flex; flex-wrap: wrap; gap: 8px; } ul { list-style: none; margin: 0; padding: 0; }
  li p { flex-basis: 100%; margin: 0; color: #ffd27d; font-size: 14px; }
  li { padding: 10px 0; border-top: 1px solid #2c3f48; }
  #find, #findWord { width: 100%; margin-bottom: 10px; }
  input { flex: 1 1 200px; min-width: 0; min-height: 44px; box-sizing: border-box; padding: 0 12px; border: 1px solid #47606a; border-radius: 10px; background: #0f191e; color: inherit; font: inherit; }
  button { min-height: 44px; padding: 0 16px; border: 1px solid #47606a; border-radius: 10px; background: #1d3c45; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  button.go { background: #f1cb83; border-color: #f1cb83; color: #1c292b; }
  :focus-visible { outline: 2px solid #ffd27d; outline-offset: 2px; }
  #status { position: sticky; top: 0; margin: 0; padding: 6px 0; min-height: 24px; background: #101a20; color: #ffd27d; }
  #blocked { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; } #blocked li { padding: 0; border: 0; }
</style></head><body>
<h1>Shared Tulu</h1>
<p id="status" role="status"></p>
<form id="login"><input id="key" type="password" autocomplete="current-password" aria-label="Password" placeholder="Password" required><button class="go">Open</button></form>
<main id="lists" hidden>
  <h2>Share a sentence with everyone</h2>
  <form id="add"><input id="tulu" maxlength="120" placeholder="Tulu" aria-label="Tulu" required><input id="meaning" maxlength="160" placeholder="Meaning" aria-label="Meaning" required><button class="go">Share</button></form>
  <h2 id="count"></h2><p>New ones are at the top: correct the text if needed, then approve it. Approved ones can be deleted at any time. Just leave the ones you do not want: players never see them. The game's own Tulu is at the end.</p><input id="find" type="search" aria-label="Find a sentence" placeholder="Find a sentence"><ul id="sentences"></ul>
  <details><summary id="wordCount"></summary>
    <p>The AI looks these up in Tulu chats, and the Kannada letters are how the voice says the word. No Kannada letters: the voice works it out from the English ones.</p>
    <form id="addWord"><input id="wTulu" maxlength="40" placeholder="Tulu word" aria-label="Tulu word" autocapitalize="none" required><input id="wKannada" maxlength="60" placeholder="ಕನ್ನಡ" aria-label="In Kannada letters"><input id="wMeaning" maxlength="160" placeholder="Meaning" aria-label="Meaning of the word" required><button class="go">Add</button></form>
    <p></p><input id="findWord" type="search" aria-label="Find a word" placeholder="Find a word"><ul id="words"></ul>
  </details>
  <h2>Blocked words</h2><p>Common bad words are always blocked. Add others here, such as local ones. Tap a word to unblock it.</p>
  <form id="block"><input id="word" maxlength="40" aria-label="Word to block" placeholder="Word to block" required><button>Block</button></form><ul id="blocked"></ul>
  <h2>Done?</h2><p>You stay signed in on this tab until you close it.</p><button id="out" type="button">Sign out</button>
</main>
<script nonce="NONCE">
  const $ = (id) => document.getElementById(id);
  let key = sessionStorage.getItem('key') ?? ''; // this tab only: a refresh stays signed in, closing the tab signs out
  async function send(body, done) {
    $('status').textContent = 'Working…';
    let data;
    try {
      const res = await fetch('/review', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + encodeURIComponent(key) }, body: JSON.stringify(body) });
      data = await res.json();
      if (res.status === 401) sessionStorage.removeItem('key');
      if (!res.ok) throw new Error(data.error);
    } catch (error) { $('status').textContent = 'Not done: ' + error.message; return false; }
    sessionStorage.setItem('key', key);
    $('login').hidden = true; $('lists').hidden = false;
    $('count').textContent = 'Sentences: ' + data.waiting.length + ' waiting, ' + data.approved.length + ' approved';
    const all = [...data.waiting, ...data.approved], bare = (p) => p.tulu.toLowerCase().replace(/[ .!?]+$/, '');
    for (const p of all) p.others = all.filter((o) => o !== p && bare(o) === bare(p)).map((o) => '"' + o.meaning + '"' + (o.approved ? '' : ' (waiting)'));
    $('sentences').replaceChildren(...data.waiting.map((p) => row(p, 'Approve')), ...data.approved.map((p) => row(p, 'Save')));
    $('blocked').replaceChildren(...data.blocked.map((word) => { const li = document.createElement('li'); li.append(button(word + ' ×', () => send({ do: 'unblock', word }, 'Unblocked.'))); return li; }));
    $('wordCount').textContent = 'Words (' + data.words.length + ')';
    $('words').replaceChildren(...data.words.map(wordRow));
    for (const [box, list] of FINDS) {
      find(box, list);
      if (![...$(list).children].some((li) => !li.hidden)) { $(box).value = ''; find(box, list); } // a corrected one may no longer match
    }
    $('status').textContent = done;
    return true;
  }
  const button = (text, click) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = click; return b; };
  const field = (value, label, max) => { const i = document.createElement('input'); i.value = value; i.maxLength = max; i.setAttribute('aria-label', label); return i; };
  function row(p, ok) {
    const li = document.createElement('li'), tulu = field(p.tulu, 'Tulu', 120), meaning = field(p.meaning, 'Meaning', 160);
    const save = button(ok, () => send({ do: 'save', id: p.id, tulu: tulu.value, meaning: meaning.value }, ok === 'Save' ? 'Saved.' : 'Approved. Everyone gets it within a minute.'));
    if (ok !== 'Save') save.className = 'go';
    li.append(tulu, meaning, save);
    const note = document.createElement('p');
    if (p.others.length) note.textContent = 'Same Tulu, also: ' + p.others.join(', ') + '. They can all stay, or rephrase one.';
    if (ok === 'Save') li.append(button('Delete', () => { if (confirm('Remove "' + p.tulu + '" for everyone?' + (p.builtin ? ' The AI stops using it, but if a button or a person in the game says it, the original stays there.' : ''))) send({ do: 'delete', id: p.id }, 'Deleted.'); }));
    if (p.others.length) li.append(note);
    return li;
  }
  function wordRow(w) {
    const li = document.createElement('li'), tulu = field(w.tulu, 'Tulu word', 40), kannada = field(w.kannada, 'In Kannada letters', 60), meaning = field(w.meaning, 'Meaning', 160);
    li.append(tulu, kannada, meaning, button('Save', () => send({ do: 'word', id: w.id, tulu: tulu.value, kannada: kannada.value, meaning: meaning.value }, 'Saved.')),
      button('Delete', () => { if (confirm('Remove "' + w.tulu + '" from the words?')) send({ do: 'deleteWord', id: w.id }, 'Deleted.'); }));
    return li;
  }
  const find = (box, list) => { const text = $(box).value.trim().toLowerCase(); for (const li of $(list).children) li.hidden = ![...li.querySelectorAll('input')].some((i) => i.value.toLowerCase().includes(text)); };
  const FINDS = [['find', 'sentences'], ['findWord', 'words']];
  for (const [box, list] of FINDS) $(box).oninput = () => find(box, list);
  $('out').onclick = () => { sessionStorage.removeItem('key'); location.reload(); };
  if (key) send({ do: 'list' }, '');
  $('login').onsubmit = (e) => { e.preventDefault(); key = $('key').value; send({ do: 'list' }, ''); };
  $('add').onsubmit = async (e) => { e.preventDefault(); if (await send({ do: 'save', tulu: $('tulu').value, meaning: $('meaning').value }, 'Shared. Everyone gets it within a minute.')) e.target.reset(); };
  $('addWord').onsubmit = async (e) => { e.preventDefault(); if (await send({ do: 'word', tulu: $('wTulu').value, kannada: $('wKannada').value, meaning: $('wMeaning').value }, 'Added.')) e.target.reset(); };
  $('block').onsubmit = async (e) => { e.preventDefault(); if (await send({ do: 'block', word: $('word').value }, 'Blocked.')) e.target.reset(); };
</script></body></html>`;
