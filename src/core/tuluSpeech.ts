import { scriptWord } from '../world/talk';
import { WORDS } from './tuluWords';

/**
 * Getting Tulu said out loud. No device has a Tulu voice, so Tulu written in English letters is turned into
 * Indian script for a Kannada voice (best) or a Hindi voice (on every iPhone), and English stays with an
 * Indian English voice. A mixed reply is split into Tulu and English parts; [bracketed meanings] are not read.
 */

// Tulu words the characters use (the game's lines, the chat's word list and catchphrases). English loanwords stay English.
const TULU = new Set(`namaskara encha ullar enchina vishesha vanas aanda aand tulu barpunda barpundu barsa yaan sowkhya bokka
thikkuga eer thikudu mast santosha kuda bale yedde dala ijji solmelu onthe aavad korle dettonle undu bodu kullule chaa niiru
neer baje onji nimisha unthule barpe poyi andu daane maaraya marre mulu yereg aavuye kiri ee mule ragale enk dose borchi ayyo
enna pondu kakke da barish ulle mbe dada avaste panda nambayer podyodchi yanulle parka telipandinaklu teliper saala la gaala
petha boda namma ooru batthudu namakke dumki padondu bodchi pandala perchi kattunda karchi korodu bejjar malpochi ave yenkula
enchanne neruperu ponnu preethi illa deva oriyardori asal kaali gante bottunda nikulu inchi enan nachike gettavarande tirgavuna
doora povondullar yan povondulle barpara
aata kertina eeyena baipad padunda pergudela tinpe banji dinjinda ale yanane tudu teltine`.split(/\s+/));
// ...and the word list, except what is also an English word
const recognise = (tulu: string): void => { if (!/^(?:too|ain|el|tare|pope|pole|elle|sari|ee|eth|dosti|patt)$/.test(tulu)) TULU.add(tulu); };
for (const [tulu] of WORDS) recognise(tulu);

export interface Part { tulu: boolean; text: string }

const isTulu = (word: string): boolean => TULU.has(word.toLowerCase().replace(/'.*$/, ''));
/** Little words that only an English sentence has. */
export const ENGLISH = /\b(?:the|is|are|was|it|its|you|your|to|and|my|for|in|of|on|at|not|this|that|we|have|has|with|just|but|so|here|there|no|yes|will|can|don't|it's|i'm|i)\b/i;

let taught: string[] = [];
/** Sentences the player taught, so the Tulu voice says them even when no word is on the list above. */
export const setTaughtPhrases = (phrases: string[]): void => { taught = phrases.map(plain).filter(Boolean); };
const plain = (text: string): string => (text.toLowerCase().match(/[a-z']+/g) ?? []).join(' ');

/** A sentence is Tulu when at least half its words are, or when it is followed by its [meaning] and has no English in it. */
const tuluSentence = (sentence: string, explained: boolean): boolean => {
  const words = sentence.match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
  if (!ENGLISH.test(sentence) && taught.some((t) => ` ${plain(sentence)} `.includes(` ${t} `))) return true;
  const known = words.filter(isTulu).length;
  return known > 0 && (known * 2 >= words.length && !ENGLISH.test(sentence) || (explained && !ENGLISH.test(sentence)));
};

/**
 * Split a line into Tulu and English parts, dropping [meanings] and (meanings). A Tulu sentence stays whole, so words
 * missing from the list, names and loanwords are said by the same voice instead of dropping into English half way.
 */
export function speechParts(line: string): Part[] {
  const whole = new Set<number>(); // where each Tulu sentence's letters are, in the text below
  let text = '';
  for (const [, said, meaning] of line.matchAll(/([^[(]*)(\[[^\]]*\]?|\([^)]*\)?|$)/g)) {
    for (const [sentence] of said.replace(/\s+/g, ' ').matchAll(/[^.!?]+[.!?]*/g)) {
      if (tuluSentence(sentence, meaning !== '')) for (let i = 0; i < sentence.length; i++) whole.add(text.length + i);
      text += sentence;
    }
    text += ' ';
  }
  const parts: Part[] = [];
  for (const { 0: token, index } of text.matchAll(/[A-Za-z][A-Za-z'-]*|[^A-Za-z]+/g)) {
    const word = /[A-Za-z]/.test(token);
    const tulu = word ? whole.has(index) || isTulu(token) : parts.at(-1)?.tulu ?? false;
    if (parts.length && parts.at(-1)!.tulu === tulu) parts.at(-1)!.text += token;
    else parts.push({ tulu, text: token });
  }
  return parts.map((p) => ({ ...p, text: p.text.replace(/\s+/g, ' ').trim() })).filter((p) => /[A-Za-z]/.test(p.text));
}

// English-letter Tulu to Kannada letters: longest spelling first. Casual spelling hides dental/retroflex, so the
// common doubles take their usual sound (yedde, ullar) and single letters stay dental.
const VOWELS: Array<[string, string, string]> = [ // spelling, letter at the start, sign after a consonant
  ['aa', 'ಆ', 'ಾ'], ['ai', 'ಐ', 'ೈ'], ['au', 'ಔ', 'ೌ'], ['ee', 'ಈ', 'ೀ'], ['ii', 'ಈ', 'ೀ'], ['oo', 'ಊ', 'ೂ'], ['uu', 'ಊ', 'ೂ'],
  ['a', 'ಅ', ''], ['i', 'ಇ', 'ಿ'], ['u', 'ಉ', 'ು'], ['e', 'ಎ', 'ೆ'], ['o', 'ಒ', 'ೊ'],
];
const CONSONANTS: Array<[string, string]> = [
  ['chh', 'ಛ'], ['ch', 'ಚ'], ['kh', 'ಖ'], ['gh', 'ಘ'], ['jh', 'ಝ'], ['dh', 'ಧ'], ['bh', 'ಭ'], ['ph', 'ಫ'], ['sh', 'ಶ'],
  ['dd', 'ಡ್ಡ'], ['tt', 'ತ್ತ'], ['ll', 'ಲ್ಲ'], ['th', 'ತ'],
  ['k', 'ಕ'], ['g', 'ಗ'], ['c', 'ಕ'], ['j', 'ಜ'], ['t', 'ತ'], ['d', 'ದ'], ['n', 'ನ'], ['p', 'ಪ'], ['f', 'ಫ'], ['b', 'ಬ'],
  ['m', 'ಮ'], ['y', 'ಯ'], ['r', 'ರ'], ['l', 'ಲ'], ['v', 'ವ'], ['w', 'ವ'], ['s', 'ಸ'], ['h', 'ಹ'], ['z', 'ಜ'], ['q', 'ಕ'], ['x', 'ಕ್ಸ'],
];
const VIRAMA = '್';

/** One English-letter Tulu word in Kannada letters. */
export function transliterate(word: string): string {
  const w = word.toLowerCase();
  let out = '', pending = '', i = 0;
  while (i < w.length) {
    const v = VOWELS.find(([s]) => w.startsWith(s, i));
    if (v) {
      out += pending ? pending + v[2] : v[1];
      pending = '';
      i += v[0].length;
      continue;
    }
    const c = CONSONANTS.find(([s]) => w.startsWith(s, i));
    if (!c) { i++; continue; }
    const next = w.slice(i + c[0].length);
    // n or m before another consonant is written as the nasal dot (encha -> ಎಂಚ)
    if ((c[0] === 'n' || c[0] === 'm') && !pending && out && next && !VOWELS.some(([s]) => next.startsWith(s))) {
      out += 'ಂ';
    } else {
      if (pending) out += pending + VIRAMA;
      pending = c[1];
    }
    i += c[0].length;
  }
  return (pending ? out + pending + VIRAMA : out).replace(/ುಂದು$/, 'ುಂಡು'); // verbs end in a hard d: tikkundu, malpundu
}

/** Everyday spelling differs from person to person (yedde, edde; oolpa, olpa): the same key for all of them. */
const loose = (word: string): string => word.toLowerCase().replace(/([td])h/g, '$1').replace(/^y(?=e)/, '').replace(/aa+/g, 'a').replace(/ee+|ii+/g, 'i').replace(/oo+|uu+/g, 'u');
const SPELLED = new Map([...WORDS.map(([tulu, kannada]) => [loose(tulu), kannada] as const), ...WORDS.map(([tulu, kannada]) => [tulu, kannada] as const)]);

let owners = new Map<string, string>();
/** The owner's Kannada letters for a word, from the chat backend, as [tulu, kannada]. They come before the game's own. */
export function setSpelling(list: unknown): void {
  const good = Array.isArray(list) ? list.filter((s): s is [string, string] => Array.isArray(s) && s.length === 2 && s.every((t) => typeof t === 'string' && t !== '')) : [];
  owners = new Map(good.map(([tulu, kannada]) => [tulu.toLowerCase(), kannada]));
  for (const tulu of owners.keys()) if (!ENGLISH.test(tulu)) recognise(tulu);
}

/** A Tulu phrase in Kannada letters: the owner's spelling, then the game's own spelling, then the word list's, converted letters otherwise. */
export const toKannada = (tulu: string): string => tulu.replace(/[A-Za-z]+/g, (w) => owners.get(w.toLowerCase()) ?? scriptWord(w) ?? SPELLED.get(w.toLowerCase()) ?? SPELLED.get(loose(w)) ?? transliterate(w));

/** Kannada letters to Devanagari, for a Hindi voice: the two scripts line up letter for letter. */
export const toDevanagari = (kannada: string): string =>
  [...kannada].map((ch) => {
    const code = ch.codePointAt(0)!;
    if (code < 0x0c80 || code > 0x0cff) return ch;
    const d = code - 0x380;
    // Hindi has no short e and o: use the long ones
    return String.fromCodePoint({ 0x090e: 0x090f, 0x0912: 0x0913, 0x0946: 0x0947, 0x094a: 0x094b }[d] ?? d);
  }).join('');
