/**
 * Words nobody may teach, share or say in chat. Used by the game and by the chat backend (server/chat). The owner adds more,
 * such as local ones, on the review page. Only words that are always rude: "gandu" is Hindi abuse but plain Kannada for "male".
 */
const ANYWHERE = ['fuck', 'bitch', 'nigger', 'nigga', 'faggot', 'asshole', 'bullshit', 'dickhead', 'chutiya', 'madarchod', 'behenchod', 'bhenchod', 'bhosdi', 'bolimaga', 'sulemaga', 'soolemaga'];
const WHOLE = ['shit', 'shitty', 'cunt', 'bastard', 'whore', 'slut', 'pussy', 'wanker', 'twat', 'porn', 'porno', 'sex', 'penis', 'vagina', 'boobs', 'rape',
  'rapist', 'retard', 'randi', 'lund', 'lauda', 'gaand', 'harami', 'haramkhor', 'chutiye', 'sule', 'soole', 'bevarsi', 'bewarsi', 'ಸೂಳೆ', 'ಬೇವರ್ಸಿ', 'ಬೋಳಿಮಗ'];

const LOOKALIKE: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

/** The words in a text, lower case, with f.u.c.k and f u c k joined and sh1t read as letters. */
function wordsIn(text: string): string[] {
  const plain = text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u200b-\u200d\ufeff*]/g, '')
    .replace(/[013457@$!](?=[a-z])|(?<=[a-z])[013457@$]/g, (c) => LOOKALIKE[c]);
  const words = plain.match(/[\p{L}\p{M}]+/gu) ?? [];
  const spelled = plain.match(/(?<![\p{L}\p{M}])(?:\p{L}[^\p{L}\p{M}]+){2,}\p{L}(?![\p{L}\p{M}])/gu) ?? [];
  return [...words, ...spelled.map((s) => s.replace(/[^\p{L}]/gu, ''))];
}

/** Stretched letters, "shiiit", as both one and two. */
const forms = (word: string): string[] => [word, word.replace(/(.)\1{2,}/gu, '$1'), word.replace(/(.)\1{2,}/gu, '$1$1')];
const tidy = (word: string): string => word.toLowerCase().normalize('NFKD').trim();

/** Does it have a bad word? `extra` are the owner's own additions: whole words, or phrases. */
export function hasBadWord(text: string, extra: string[] = []): boolean {
  const words = wordsIn(text);
  const joined = ` ${words.join(' ')} `;
  const whole = new Set([...WHOLE, ...extra].map(tidy).filter(Boolean));
  if ([...whole].some((bad) => bad.includes(' ') && joined.includes(` ${bad} `))) return true;
  return words.some((word) => forms(word).some((w) =>
    whole.has(w) || whole.has(w.replace(/(?:s|es|ed|ing)$/, '')) || ANYWHERE.some((bad) => w.includes(bad))))
    || /\b(?:boli|sule|soole)\s+maga/.test(joined);
}
