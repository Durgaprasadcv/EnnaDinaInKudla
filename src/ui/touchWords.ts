/** Keys named at the start of a prompt such as "E / F — Exit Jimny", and what pressing them means. */
const PROMPT_KEYS: Record<string, string> = {
  E: 'KeyE', 'E / F': 'KeyE', 'E / Space': 'KeyE', G: 'KeyG', Enter: 'Enter', W: 'KeyW',
};

export interface PromptAction {
  code: string | null; // null: plain text, nothing to press
  label: string;
}

/** Split "E / F — Exit Jimny  •  G — Pick up friend" into tappable actions. */
export function promptActions(prompt: string | null): PromptAction[] {
  if (!prompt) return [];
  return prompt.split(/\s+•\s+/).map((part) => {
    const [, keys, label] = part.match(/^(.+?) — (.+)$/) ?? [];
    const code = keys ? PROMPT_KEYS[keys] : undefined;
    return code ? { code, label } : { code: null, label: part };
  });
}

/** Reword on-screen text that names keys. */
export function touchWords(text: string | null): string | null {
  return text && text
    .replace(/ — WASD.*$/, '')
    .replace(/ \([TM][^)]*\)/g, '')
    .replace(/Brake \(S or Space\) to a stop, then press E/, 'Brake to a stop first')
    .replace(/Hold W to swing higher, S to slow down/, 'Hold Swing higher to go up')
    .replace(/Press Enter to chat/, 'Tap Chat to talk')
    .replace(/press G/g, 'tap Pick up friend')
    .replace(/[Pp]ress E/g, (m) => (m[0] === 'P' ? 'Tap the button' : 'tap the button'))
    .replace(/ — E to get up/, '');
}
