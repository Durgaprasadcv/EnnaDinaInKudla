import { hasBadWord } from './badWords';
import { ENGLISH, setTaughtPhrases } from './tuluSpeech';

/** Sentences the player taught the characters, as [Tulu, meaning]. Kept in this browser and sent with each chat message. */
export type Taught = Array<[tulu: string, meaning: string]>;

const KEY = 'kudla-taught';
export const MAX_TAUGHT = 40, MAX_TULU = 120, MAX_MEANING = 160; // server/chat/words.js has the same limits
const HOW = 'To teach me, type:  Barpundu [I am coming].  To remove one:  forget: Barpundu';

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();
/** Same sentence whatever the capitals and end marks. */
const same = (a: string, b: string): boolean => bare(a) === bare(b);
const bare = (text: string): string => tidy(text).toLowerCase().replace(/[\s.!?]+$/, '');

/** Anything damaged is skipped. */
export function parseTaught(raw: string | null, max = MAX_TAUGHT): Taught {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((t): t is [string, string] => Array.isArray(t) && t.length === 2 && t.every((s) => typeof s === 'string' && s.trim() !== '')
      && t[0].length <= MAX_TULU && t[1].length <= MAX_MEANING).slice(0, max);
  } catch { return []; }
}

export interface Lesson { reply: string; taught: Taught; tulu?: string; talk?: string }

/** "X [Y]" as [X, Y], wherever the brackets are; also the other way round, "where are you going [doora povondullar]". */
function explained(text: string): [string, string] | null {
  const meanings = [...text.matchAll(/\[([^\]]*)\]/g)].map((m) => tidy(m[1])).filter(Boolean).join(' ');
  const said = tidy(text.replace(/\[[^\]]*\]/g, ' '));
  if (!meanings || !said) return null;
  if (!ENGLISH.test(said)) return [said, meanings];
  return ENGLISH.test(meanings) ? null : [meanings, said];
}

/**
 * "X [Y]", "teach: X [Y]", "teach: X = Y", "forget: X", or "teach:" for the list. Returns the answer and the new list, or
 * null when the message is ordinary chat ("teach me Tulu", "forget it"). A sentence with its [meaning] is also something
 * said: `talk` is what to send on for an answer.
 */
export function teach(text: string, taught: Taught): Lesson | null {
  const [, word = '', colon = '', rest = ''] = tidy(text).match(/^(teach|forget)\b\s*(:?)\s*(.*)$/i) ?? [];
  if (/^forget$/i.test(word)) {
    const left = taught.filter(([tulu]) => !same(tulu, rest));
    if (left.length < taught.length) return { reply: `Okay, I have forgotten “${rest}”.`, taught: left };
    return colon ? { reply: rest ? `Nobody taught me “${rest}”.` : HOW, taught } : null;
  }
  const asked = word !== '' && (colon !== '' || rest.includes('='));
  if (asked && !rest) return { reply: taught.length ? `You taught me: ${taught.map(([t, m]) => `${t} [${m}]`).join('; ')}. ${HOW}` : HOW, taught };
  const body = asked ? rest : tidy(text);
  const cut = asked && !body.includes('[') ? body.indexOf('=') : -1;
  const pair = cut >= 0 ? [body.slice(0, cut).trim(), body.slice(cut + 1).trim()] as [string, string] : explained(body);
  if (!pair && !asked) return null;
  if (!pair || !pair[0] || !pair[1]) return { reply: `I need the Tulu and its meaning. ${HOW}`, taught };
  const [tulu, meaning] = pair;
  const talk = cut < 0 ? `${tulu} [${meaning}]` : undefined;
  if (hasBadWord(`${tulu} ${meaning}`)) return { reply: 'Ayyo, not that word! Teach me a clean one.', taught };
  if (tulu.length > MAX_TULU || meaning.length > MAX_MEANING) return { reply: 'That is too long for me to remember. Teach me a shorter one.', taught, talk };
  if (!asked && taught.some(([t, m]) => same(t, tulu) && same(m, meaning))) return null; // known already: just chat
  const others = taught.filter(([t]) => !same(t, tulu));
  if (others.length >= MAX_TAUGHT) return { reply: `My head is full with ${MAX_TAUGHT} sentences. Forget one first, like  forget: ${taught[0][0]}`, taught, talk };
  return { reply: `“${tulu}” means “${meaning}”. We will all remember it.`, taught: [...others, [tulu, meaning]], tulu, talk };
}

let shared: string[] = [];
/** Sentences everyone has, from the chat backend: only so that they are said in the Tulu voice. */
export function setShared(phrases: Taught, mine: Taught): void {
  shared = phrases.map(([tulu]) => tulu);
  known(mine);
}
const known = (mine: Taught): void => setTaughtPhrases([...shared, ...mine.map(([tulu]) => tulu)]);

export function loadTaught(): Taught {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage is off */ }
  const taught = parseTaught(raw);
  known(taught);
  return taught;
}

/** False when the browser would not keep it. */
export function saveTaught(taught: Taught): boolean {
  known(taught);
  try { localStorage.setItem(KEY, JSON.stringify(taught)); return true; } catch { return false; }
}
