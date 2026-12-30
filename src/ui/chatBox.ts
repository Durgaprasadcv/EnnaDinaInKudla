import type { Voice } from '../core/audio';
import { MAX_MEANING, corrected, loadTaught, parseTaught, saveTaught, setEdits, setShared, teach } from '../core/taught';
import { GOODBYE, type Line, type Reply } from '../world/talk';
import { ENGLISH, setSpelling } from '../core/tuluSpeech';
import './chatBox.css';

const CHOICES = 3; // shown at once, besides goodbye

const FALLBACK = ['“Gottuji” — I don\'t know that one. Ask me later!', '“Encha ullar?” — How are you? My mind is on tea just now.'];

const SHARE_PROBLEMS: Record<string, string> = {
  422: 'This one cannot be shared: no bad words, links or phone numbers.',
  429: 'That is a lot at once. Wait a minute, then tap again.',
  503: 'Sharing is not ready yet.',
};

const voiceOf = (name: string): Voice => (/ajja/i.test(name) ? 'old man' : /akka/i.test(name) ? 'woman' : 'man');

/**
 * A conversation: pick something to say and they answer, both in Tulu and out loud. With a backend (server/chat, set by
 * VITE_CHAT_URL) you can also type anything and it answers in character; without one there is no text field.
 */
export class ChatBox {
  private readonly enabled: boolean;
  private readonly url = (import.meta.env.VITE_CHAT_URL as string | undefined)?.trim() ?? '';
  private readonly panel = document.createElement('form');
  private readonly choicesEl: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly logEl: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly sendBtn: HTMLButtonElement;
  private who = '';
  private replies: Reply[] = [];
  private timer = 0;
  private readonly history = new Map<string, Array<{ me: string; them: string }>>();
  /** Everything said lately, buttons included, so a typed "why?" makes sense to the backend. */
  private said: Array<{ me: string; them: string }> = [];
  private taught = loadTaught();
  /** The answer being corrected: its turn in the chat, and its line on screen. */
  private fixing: { turn: { me: string; them: string }; line: HTMLElement } | null = null;
  /** Set by the game: you chose this reply, which may hand you something. */
  picked: (reply: Reply) => void = () => {};
  private misses = 0;

  constructor(root: HTMLElement, private readonly onOpenChange: (open: boolean) => void, private readonly speak: (text: string, who: Voice) => void) {
    this.enabled = this.url !== '';
    this.panel.className = 'chat-box';
    this.panel.hidden = true;
    this.panel.tabIndex = -1;
    this.panel.innerHTML = `
      <div class="chat-head"><b></b><button type="button" aria-label="Close chat">×</button></div>
      <div class="chat-log" role="log" aria-live="polite"></div>
      <div class="chat-choices"></div>
      <div class="chat-row">
        <input type="text" maxlength="300" autocomplete="off" enterkeyhint="send" aria-label="Your message" placeholder="Or type, in English or Tulu…" />
        <button type="submit">Send</button>
      </div>
      <div class="chat-note">AI answers can be wrong. Messages go to Cloudflare, so don't type private details.<br>To teach a sentence, add its meaning: <b>Barpundu [I am coming]</b></div>`;
    this.nameEl = this.panel.querySelector('b')!;
    this.logEl = this.panel.querySelector('.chat-log')!;
    this.choicesEl = this.panel.querySelector('.chat-choices')!;
    if (this.enabled) void this.loadShared();
    else for (const el of this.panel.querySelectorAll<HTMLElement>('.chat-row, .chat-note')) el.hidden = true;
    this.input = this.panel.querySelector('input')!;
    this.sendBtn = this.panel.querySelector('[type=submit]')!;
    root.appendChild(this.panel);

    this.panel.querySelector('.chat-head button')!.addEventListener('click', () => this.close());
    this.panel.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.send();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!this.panel.contains(event.target as Node)) this.close();
    });
    // The phone keyboard covers the bottom of the page without resizing it: stay above it
    const view = window.visualViewport;
    const lift = (): void => {
      const covered = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0;
      this.panel.style.bottom = covered > 0 ? `${covered + 8}px` : '';
    };
    view?.addEventListener('resize', lift);
    view?.addEventListener('scroll', lift);
    // Typing must never drive, walk or reset the game
    for (const type of ['keydown', 'keyup'] as const) {
      this.panel.addEventListener(type, (event) => {
        event.stopPropagation();
        if (type !== 'keydown') return;
        if (event.code === 'Escape') this.close();
        const digit = event.target === this.input ? 0 : Number(event.key);
        if (digit && !event.repeat) (this.choicesEl.children[digit - 1] as HTMLElement | undefined)?.click();
      });
    }
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  open(who: string, opening: Line, replies: Reply[]): void {
    if (this.isOpen) return;
    opening = corrected(opening);
    this.who = who;
    this.replies = replies;
    this.fixing = null;
    this.nameEl.textContent = who;
    this.logEl.replaceChildren();
    for (const turn of this.history.get(who) ?? []) {
      this.say('You', turn.me);
      this.say(who, turn.them);
    }
    this.said = [...(this.history.get(who) ?? []).slice(-2), { me: '', them: `${opening[0]} [${opening[1]}]` }];
    this.panel.hidden = false;
    this.onOpenChange(true);
    this.line(who, opening);
    this.offer();
  }

  close(): void {
    if (!this.isOpen) return;
    this.panel.hidden = true;
    window.clearTimeout(this.timer);
    this.input.blur();
    this.onOpenChange(false);
  }

  /** Say a Tulu line: its meaning underneath, and out loud. */
  private line(name: string, [tulu, english]: Line): void {
    const el = this.say(name, tulu);
    const meaning = document.createElement('small');
    meaning.textContent = english;
    el.appendChild(meaning);
    this.logEl.scrollTop = this.logEl.scrollHeight;
    this.speak(tulu, name === 'You' ? 'man' : voiceOf(name));
  }

  /** Buttons for the next few things to say; 1 to 4 on a keyboard. */
  private offer(): void {
    const shown = [...this.replies.slice(0, CHOICES), GOODBYE];
    this.choicesEl.replaceChildren(...shown.map((reply) => {
      const button = document.createElement('button');
      button.type = 'button';
      const meaning = document.createElement('small');
      const [tulu, english] = corrected(reply.you);
      meaning.textContent = english;
      button.append(tulu, meaning);
      button.addEventListener('click', () => this.pick(reply));
      return button;
    }));
    (this.choicesEl.firstElementChild as HTMLElement).focus({ preventScroll: true });
  }

  private pick(reply: Reply): void {
    this.replies = this.replies.filter((r) => r !== reply);
    const you = corrected(reply.you), them = corrected(reply.them);
    this.line('You', you);
    this.said.push({ me: `${you[0]} [${you[1]}]`, them: `${them[0]} [${them[1]}]` });
    this.choicesEl.replaceChildren();
    this.panel.focus({ preventScroll: true }); // keeps the keys here, not walking the player away
    this.timer = window.setTimeout(() => {
      this.line(this.who, them);
      this.picked(reply);
      if (reply === GOODBYE) this.timer = window.setTimeout(() => this.close(), 1600);
      else this.offer();
    }, 1100);
  }

  private say(name: string, text: string): HTMLElement {
    const line = document.createElement('p');
    line.className = name === 'You' ? 'me' : 'them';
    line.textContent = text; // never HTML: replies come from outside the game
    this.logEl.appendChild(line);
    this.logEl.scrollTop = this.logEl.scrollHeight;
    return line;
  }

  /** A button under a Tulu answer: correct it, and everyone remembers the right way. */
  private offerFix(line: HTMLElement, turn: { me: string; them: string }): void {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-fix';
    button.textContent = 'Fix';
    button.setAttribute('aria-label', 'Correct this answer');
    button.addEventListener('click', () => {
      this.fixing = { turn, line };
      this.input.value = `teach: ${turn.them}${turn.them.includes('[') ? '' : ' []'}`.slice(0, this.input.maxLength);
      this.input.focus();
    });
    line.appendChild(button);
  }

  /** Under a sentence just taught: offer it to every player. It waits for the owner's approval. */
  private offerShare(line: HTMLElement): void {
    const [tulu, meaning] = this.taught.at(-1)!;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-fix';
    button.textContent = 'Share with everyone';
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Sending…';
      try {
        const res = await fetch(new URL('/share', this.url), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tulu, meaning }),
          signal: AbortSignal.timeout(15_000),
        });
        const { known, others } = (await res.json()) as { known?: boolean; others?: string[] };
        if (!res.ok) throw new Error(String(res.status));
        button.textContent = known ? 'This one is on the list already.'
          : `Sent${others?.length ? ` as another meaning, besides “${others.join('”, “')}”` : ''}. Everyone gets it once it is approved.`;
      } catch (error) {
        const why = error instanceof Error ? error.message : '';
        button.textContent = SHARE_PROBLEMS[why] ?? 'Not sent. Tap to try again.';
        button.disabled = why in SHARE_PROBLEMS && why !== '429';
      }
    });
    line.appendChild(button);
  }

  /** The same Tulu was taught with another meaning: it may have both. */
  private offerBoth(line: HTMLElement, was: string): void {
    const [tulu, meaning] = this.taught.at(-1)!;
    const both = `${was} / ${meaning}`;
    if (both.length > MAX_MEANING) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-fix';
    button.textContent = 'Keep both meanings';
    button.addEventListener('click', () => {
      saveTaught(this.taught = this.taught.map((pair) => (pair[0] === tulu ? [tulu, both] : pair)));
      button.disabled = true;
      button.textContent = `It can mean “${both}”.`;
    });
    line.appendChild(button);
  }

  /** Take a sentence off the waiting list as well. One that is approved stays: only the owner removes it. */
  private async forgetShared(line: HTMLElement, forgot: { tulu: string; meaning: string }): Promise<void> {
    const note = line.appendChild(document.createElement('small'));
    try {
      const res = await fetch(new URL('/share', this.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...forgot, forget: true }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { removed, approved } = (await res.json()) as { removed?: boolean; approved?: boolean };
      note.textContent = [removed && 'It is off the waiting list too.', approved && 'The approved one stays for everyone.'].filter(Boolean).join(' ');
    } catch {
      note.textContent = 'Could not check the shared list. Try again in a minute.';
    }
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  /** The approved sentences, so the voice says them as Tulu, and the owner's corrections to the game's own lines. The backend gives them to the AI itself. */
  private async loadShared(): Promise<void> {
    try {
      const res = await fetch(new URL('/words', this.url), { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return;
      const { phrases, edits, spelling } = (await res.json()) as { phrases?: unknown; edits?: unknown; spelling?: unknown };
      setEdits(edits);
      setSpelling(spelling);
      setShared(parseTaught(JSON.stringify(phrases ?? []), 500), this.taught);
    } catch { /* chat works without them */ }
  }

  private async send(): Promise<void> {
    let text = this.input.value.trim();
    if (!text || this.sendBtn.disabled) return;
    const { who, said } = this;
    let learned = '';
    const lesson = teach(text, this.taught);
    if (lesson) {
      const kept = lesson.taught === this.taught || saveTaught(this.taught = lesson.taught);
      const reply = kept ? lesson.reply : `${lesson.reply} (Only until you close the game: this browser is not saving.)`;
      if (this.fixing && lesson.tulu && lesson.talk) {
        // The conversation goes on as if they had said it right
        this.fixing.turn.them = lesson.talk;
        this.fixing.line.textContent = lesson.talk;
      }
      if (this.fixing || !lesson.talk) {
        this.fixing = lesson.tulu ? null : this.fixing;
        if (!this.fixing) this.input.value = ''; // a correction that did not work stays there to finish
        this.say('You', text);
        const said = this.say(who, reply);
        if (lesson.forgot && this.enabled) void this.forgetShared(said, lesson.forgot);
        if (lesson.tulu) this.offerShare(said);
        if (lesson.was) this.offerBoth(said, lesson.was);
        if (lesson.tulu) this.speak(lesson.tulu, voiceOf(who));
        return;
      }
      learned = reply; // and they answer it as well
      text = lesson.talk;
    }
    const turns = this.history.get(who) ?? [];
    this.fixing = null;
    this.input.value = '';
    this.sendBtn.disabled = true;
    const mine = this.say('You', text);
    if (learned) mine.appendChild(document.createElement('small')).textContent = learned;
    if (lesson?.tulu) this.offerShare(mine);
    if (lesson?.was) this.offerBoth(mine, lesson.was);
    const line = this.say(who, '…');
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ who, text, history: said.slice(-6), taught: this.taught }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { reply, blocked } = (await res.json()) as { reply: string; blocked?: boolean };
      line.textContent = reply;
      if (blocked) { // a word the owner blocked: not remembered, not part of the chat
        if (lesson?.tulu) saveTaught(this.taught = this.taught.filter(([tulu]) => tulu !== lesson.tulu));
        mine.remove();
        this.sendBtn.disabled = false;
        return;
      }
      const turn = { me: text, them: reply };
      said.push(turn);
      if (!ENGLISH.test(reply.replace(/\[[^\]]*\]/g, ''))) this.offerFix(line, turn);
      if (this.isOpen && this.who === who) this.speak(reply, voiceOf(who));
      this.history.set(who, [...turns, turn].slice(-6));
    } catch {
      line.textContent = FALLBACK[this.misses++ % FALLBACK.length];
    }
    this.logEl.scrollTop = this.logEl.scrollHeight;
    this.sendBtn.disabled = false;
  }
}
