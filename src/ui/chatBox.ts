import './chatBox.css';

const FALLBACK = ['“Gottuji” — I don\'t know that one. Ask me later!', '“Encha ullar?” — How are you? My mind is on tea just now.'];

/**
 * Type to whoever you are talking to; the backend (server/chat) answers in character.
 * Without VITE_CHAT_URL there is no backend, and the game keeps to its built-in lines.
 */
export class ChatBox {
  readonly enabled: boolean;
  private readonly url = (import.meta.env.VITE_CHAT_URL as string | undefined)?.trim() ?? '';
  private readonly panel = document.createElement('form');
  private readonly nameEl: HTMLElement;
  private readonly logEl: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly sendBtn: HTMLButtonElement;
  private who = '';
  private readonly history = new Map<string, Array<{ me: string; them: string }>>();
  private misses = 0;

  constructor(root: HTMLElement, private readonly onOpenChange: (open: boolean) => void) {
    this.enabled = this.url !== '';
    this.panel.className = 'chat-box';
    this.panel.hidden = true;
    this.panel.innerHTML = `
      <div class="chat-head"><b></b><button type="button" aria-label="Close chat">×</button></div>
      <div class="chat-log" role="log" aria-live="polite"></div>
      <div class="chat-row">
        <input type="text" maxlength="300" autocomplete="off" enterkeyhint="send" aria-label="Your message" placeholder="Say something, in English or Tulu…" />
        <button type="submit">Send</button>
      </div>
      <div class="chat-note">AI answers can be wrong. Messages go to Cloudflare, so don't type private details.</div>`;
    this.nameEl = this.panel.querySelector('b')!;
    this.logEl = this.panel.querySelector('.chat-log')!;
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
        if (type === 'keydown' && event.code === 'Escape') this.close();
      });
    }
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  open(who: string): void {
    if (!this.enabled || this.isOpen) return;
    this.who = who;
    this.nameEl.textContent = who;
    this.logEl.replaceChildren();
    for (const turn of this.history.get(who) ?? []) {
      this.say('You', turn.me);
      this.say(who, turn.them);
    }
    this.panel.hidden = false;
    this.onOpenChange(true);
    this.input.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    this.panel.hidden = true;
    this.input.blur();
    this.onOpenChange(false);
  }

  private say(name: string, text: string): HTMLElement {
    const line = document.createElement('p');
    line.className = name === 'You' ? 'me' : 'them';
    line.textContent = text; // never HTML: replies come from outside the game
    this.logEl.appendChild(line);
    this.logEl.scrollTop = this.logEl.scrollHeight;
    return line;
  }

  private async send(): Promise<void> {
    const text = this.input.value.trim();
    if (!text || this.sendBtn.disabled) return;
    const { who } = this;
    const turns = this.history.get(who) ?? [];
    this.input.value = '';
    this.sendBtn.disabled = true;
    this.say('You', text);
    const line = this.say(who, '…');
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ who, text, history: turns.slice(-3) }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { reply } = (await res.json()) as { reply: string };
      line.textContent = reply;
      this.history.set(who, [...turns, { me: text, them: reply }].slice(-6));
    } catch {
      line.textContent = FALLBACK[this.misses++ % FALLBACK.length];
    }
    this.logEl.scrollTop = this.logEl.scrollHeight;
    this.sendBtn.disabled = false;
  }
}
