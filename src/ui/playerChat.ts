import { MAX_SAY, type Together } from '../net/together';
import { keepAboveKeyboard } from './aboveKeyboard';
import './chatBox.css';

const SHOWN = 12; // seconds a message stays on screen while the box is closed
const LINES = 3, KEPT = 40;

const PROBLEMS = {
  'bad word': 'Not that word, please.',
  'too fast': 'That is a lot at once. Wait a moment.',
  'nobody': 'Not sent: your friend is not connected right now.',
};

/** Typing to the friend you are playing with. Nothing is kept: it is gone when the page closes. */
export class PlayerChat {
  private readonly panel = document.createElement('form');
  private readonly feed = document.createElement('div');
  private readonly nameEl: HTMLElement;
  private readonly log: HTMLElement;
  private readonly note: HTMLElement;
  private readonly input: HTMLInputElement;
  private passing: Array<{ el: HTMLElement; left: number }> = [];

  /** `heard` is called with each message of theirs, for the bubble over their head. */
  constructor(hudRoot: HTMLElement, private readonly together: Together, private readonly onOpenChange: (open: boolean) => void, heard: (text: string) => void) {
    this.panel.className = 'chat-box player-chat';
    this.panel.hidden = true;
    this.panel.innerHTML = `
      <div class="chat-head"><b></b><button type="button" aria-label="Close chat">×</button></div>
      <div class="chat-log" role="log" aria-live="polite"></div>
      <div class="chat-row">
        <input type="text" maxlength="${MAX_SAY}" autocomplete="off" enterkeyhint="send" aria-label="Message to your friend" placeholder="Type to your friend…" />
        <button type="submit">Send</button>
      </div>
      <div class="chat-note" role="status"></div>`;
    this.nameEl = this.panel.querySelector('.chat-head b')!;
    this.log = this.panel.querySelector('.chat-log')!;
    this.note = this.panel.querySelector('.chat-note')!;
    this.input = this.panel.querySelector('input')!;
    document.body.appendChild(this.panel);
    this.feed.className = 'player-feed';
    this.feed.setAttribute('aria-live', 'polite');
    hudRoot.querySelector('.hud-top-left')!.appendChild(this.feed);

    this.panel.querySelector('.chat-head button')!.addEventListener('click', () => this.close());
    this.panel.addEventListener('submit', (event) => {
      event.preventDefault();
      this.send();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!this.panel.contains(event.target as Node)) this.close();
    });
    keepAboveKeyboard(this.panel);
    // Typing must never drive, walk or reset the game
    for (const type of ['keydown', 'keyup'] as const) {
      this.panel.addEventListener(type, (event) => {
        event.stopPropagation();
        if (type === 'keydown' && event.code === 'Escape') this.close();
      });
    }
    together.onRoomChange = () => {
      this.close();
      this.input.value = '';
      this.note.textContent = '';
      this.log.replaceChildren();
      this.feed.replaceChildren();
      this.passing = [];
    };
    together.onSay = (text) => {
      this.add('them', text);
      heard(text);
    };
  }

  get isOpen(): boolean { return !this.panel.hidden; }

  open(): void {
    if (this.isOpen || this.together.status !== 'together') return;
    this.nameEl.textContent = this.together.name;
    this.note.textContent = '';
    this.panel.hidden = false;
    this.feed.hidden = true;
    this.log.scrollTop = this.log.scrollHeight;
    this.onOpenChange(true);
    this.input.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.panel.hidden = true;
    this.feed.hidden = false;
    this.input.blur();
    this.onOpenChange(false);
  }

  /** Call every frame: messages on screen fade away, but not while the game is paused or you are reading in the box. */
  update(dt: number, paused: boolean): void {
    if (paused || this.isOpen) return;
    for (const line of this.passing) if ((line.left -= dt) <= 0) line.el.remove();
    this.passing = this.passing.filter((line) => line.left > 0);
  }

  private send(): void {
    const text = this.input.value.trim();
    if (!text) return this.close(); // Enter on an empty line goes back to the game
    const sent = this.together.say(text);
    this.note.textContent = sent.ok ? '' : PROBLEMS[sent.why];
    if (!sent.ok) return;
    this.input.value = '';
    this.add('me', sent.text);
  }

  private add(who: 'me' | 'them', text: string): void {
    const bubble = document.createElement('p');
    bubble.className = who;
    bubble.textContent = text; // never HTML: it comes from someone else's computer
    this.log.appendChild(bubble);
    while (this.log.children.length > KEPT) this.log.firstChild!.remove();
    this.log.scrollTop = this.log.scrollHeight;

    const el = document.createElement('p'), name = document.createElement('b');
    name.textContent = who === 'me' ? 'You' : this.together.name;
    el.append(name, ` ${text}`);
    this.feed.appendChild(el);
    this.passing.push({ el, left: SHOWN });
    if (this.passing.length > LINES) this.passing.shift()!.el.remove();
  }
}
