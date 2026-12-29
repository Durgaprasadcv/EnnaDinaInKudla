/**
 * Everything people say in Tulu, and what you can say back. To add more, add a line here:
 *   - [Tulu in English letters, English meaning]
 *   - SCRIPT: the same Tulu in Kannada letters, so phones with a Kannada voice say it properly (optional)
 */
export type Line = readonly [tulu: string, english: string];

/** Something you can say, and what they answer. */
export interface Reply {
  you: Line;
  them: Line;
}

export const GREETINGS: readonly Line[] = [
  ['Namaskara! Encha ullar?', 'Hello! How are you?'],
  ['Enchina vishesha?', "What's new?"],
  ['Vanas aanda?', 'Have you eaten?'],
  ['Tulu barpunda?', 'Do you speak Tulu?'],
  ['Barsa barpundu!', 'Rain is coming!'],
  ['Yaan sowkhya.', 'I am well.'],
  ['Eer thikudu mast santosha aand.', 'It was a pleasure to meet you.'],
];

export const GOODBYE: Reply = { you: ['Bokka thikkuga!', 'See you later!'], them: ['Kuda bale!', 'Come again!'] };

/** A fitting first answer to what they just said. */
const ANSWERS: Record<string, Reply> = {
  'Encha ullar?': { you: ['Yaan sowkhya.', 'I am well.'], them: ['Yedde!', 'Good!'] },
  'Enchina vishesha?': { you: ['Dala ijji.', 'Nothing much.'], them: ['Yedde!', 'Good!'] },
  'Vanas aanda?': { you: ['Aand, solmelu!', 'Yes, thank you!'], them: ['Yedde!', 'Good!'] },
  'Tulu barpunda?': { you: ['Onthe barpundu.', 'I know a little.'], them: ['Mast santosha!', 'That makes me happy!'] },
  'Barsa barpundu!': { you: ['Solmelu!', 'Thanks for telling me!'], them: ['Yedde aavad!', 'May good things happen!'] },
};

/** Things you can ask anyone. */
const ASK: readonly Reply[] = [
  { you: ['Encha ullar?', 'How are you?'], them: ['Yaan sowkhya. Solmelu!', 'I am well. Thank you!'] },
  { you: ['Vanas aanda?', 'Have you eaten?'], them: ['Aand, solmelu!', 'Yes, thank you!'] },
  { you: ['Tulu barpunda?', 'Do you speak Tulu?'], them: ['Barpundu!', 'Yes, I do!'] },
  { you: ['Enchina vishesha?', "What's new?"], them: ['Barsa barpundu!', 'Rain is coming!'] },
];

/** What to offer after someone opens with `line`: an answer to it, then questions they have not just asked themselves. */
export function repliesTo(line: Line): Reply[] {
  const answer = Object.entries(ANSWERS).find(([said]) => line[0].endsWith(said))?.[1];
  const asked = ASK.filter(({ you }) => !line[0].endsWith(you[0]) && you[0] !== answer?.you[0]);
  return answer ? [answer, ...asked] : asked;
}

/** Ordering at a shop: "<item> korle" is "<item>, please". */
export const order = (item: string, english: string, answer: Line = ['Dettonle. Yedde undu!', "Here, take it. It's good!"]): Reply => ({ you: [`${item} korle.`, `${english}, please.`], them: answer });

/** Kannada letters for the phrases above, by word. Words that are missing are read from their English letters. */
const SCRIPT: Record<string, string> = {
  namaskara: 'ನಮಸ್ಕಾರ', encha: 'ಎಂಚ', ullar: 'ಉಳ್ಳರ್', enchina: 'ಎಂಚಿನ', vishesha: 'ವಿಶೇಷ', vanas: 'ವನಸ್', aanda: 'ಆಂಡಾ', aand: 'ಆಂಡ್',
  tulu: 'ತುಳು', barpunda: 'ಬರ್ಪುಂಡಾ', barpundu: 'ಬರ್ಪುಂಡು', barsa: 'ಬರ್ಸ', yaan: 'ಯಾನ್', sowkhya: 'ಸೌಖ್ಯ', bokka: 'ಬೊಕ್ಕ', thikkuga: 'ತಿಕ್ಕುಗ',
  eer: 'ಈರ್', thikudu: 'ತಿಕ್ಕುದು', mast: 'ಮಸ್ತ್', santosha: 'ಸಂತೋಷ', kuda: 'ಕುಡ', bale: 'ಬಲೆ', yedde: 'ಎಡ್ಡೆ', dala: 'ದಾಲ', ijji: 'ಇಜ್ಜಿ',
  solmelu: 'ಸೊಲ್ಮೆಲು', onthe: 'ಒಂತೆ', aavad: 'ಆವಡ್', korle: 'ಕೊರ್ಲೆ', dettonle: 'ದೆತ್ತೊನ್ಲೆ', undu: 'ಉಂಡು', bodu: 'ಬೋಡು', kullule: 'ಕುಳ್ಳುಲೆ',
  chaa: 'ಚಾ', niiru: 'ನೀರ್', goli: 'ಗೋಲಿ', soda: 'ಸೋಡಾ', chikki: 'ಚಿಕ್ಕಿ', buns: 'ಬನ್ಸ್', chips: 'ಚಿಪ್ಸ್', banana: 'ಬನಾನಾ', neer: 'ನೀರ್', dosa: 'ದೋಸೆ', baje: 'ಬಜೆ', fish: 'ಫಿಶ್', fry: 'ಫ್ರೈ',
  onji: 'ಒಂಜಿ', nimisha: 'ನಿಮಿಷ', unthule: 'ಉಂತುಲೆ', bus: 'ಬಸ್', barpe: 'ಬರ್ಪೆ', poyi: 'ಪೋಯಿ',
};

/** Tulu in Kannada letters, or null when a word is not known (such as an English answer). */
export function kannada(tulu: string): string | null {
  const words = tulu.match(/[a-z]+/gi) ?? [];
  if (!words.length || words.some((w) => !SCRIPT[w.toLowerCase()])) return null;
  return tulu.replace(/[a-z]+/gi, (w) => SCRIPT[w.toLowerCase()]);
}
