import { codeIn, newCode, roleIn, type Status, type Together } from '../net/together';

const NAME = 'kudla-name', WHO = 'kudla-invite';

/** "Play together" in the menu: your name, the invite link, and who is there. */
export class TogetherMenu {
  private readonly text: HTMLElement;
  private readonly nameEl: HTMLInputElement;
  private readonly go: HTMLButtonElement;
  private readonly link: HTMLInputElement;
  private readonly who: HTMLSelectElement;
  private createdRoom: string | null = null;

  constructor(root: HTMLElement, private readonly together: Together, private readonly notify: (message: string) => void) {
    const box = root.querySelector<HTMLDetailsElement>('#together')!;
    this.text = box.querySelector('#together-text')!;
    this.nameEl = box.querySelector('#together-name')!;
    this.go = box.querySelector('#together-go')!;
    this.link = box.querySelector('#together-link')!;
    this.who = box.querySelector('#together-who')!;
    box.hidden = !together.available;
    box.open = codeIn(location.hash) !== null;
    try {
      this.nameEl.value = localStorage.getItem(NAME) ?? '';
      if (localStorage.getItem(WHO) === 'venue') this.who.value = 'venue';
    } catch { /* storage is off */ }
    this.who.addEventListener('change', () => {
      try { localStorage.setItem(WHO, this.who.value); } catch { /* storage is off */ }
      this.draw();
    });
    this.nameEl.addEventListener('change', () => { try { localStorage.setItem(NAME, this.nameEl.value.trim()); } catch { /* storage is off */ } });
    // Typing a name must not reset or mute the game
    for (const type of ['keydown', 'keyup'] as const) box.addEventListener(type, (event) => event.stopPropagation());
    this.go.addEventListener('click', () => void this.press());
    this.link.addEventListener('focus', () => this.link.select());
    window.addEventListener('hashchange', () => { // a link opened in a page that already runs the game
      if (roleIn(location.hash) !== together.myRole) return location.reload(); // starts at another house
      if (codeIn(location.hash)) box.open = true;
      if (together.on) this.play();
      this.draw();
    });
    together.onStatus = (status, before) => {
      this.draw();
      if (status === 'together') this.notify(`${together.name} is here! Press Enter to chat`);
      else if (before === 'together' && status !== 'off') this.notify(status === 'waiting' ? `${together.name} has left` : 'Connection lost. Trying again…');
      else if (status === 'full' || status === 'elsewhere') this.notify(this.text.textContent!);
    };
    this.draw();
  }

  get name(): string { return this.nameEl.value; }

  /** Play was pressed: join, when the page was opened with an invite link. */
  play(): void {
    const code = codeIn(location.hash);
    if (code) this.together.join(code);
  }

  /** The link for your friend: it says who they are. The one in your own address bar does not. */
  private invite(): string {
    const code = codeIn(location.hash);
    if (!code) return '';
    const role = this.together.myRole === 'home' ? `-${this.who.value}` : '';
    return `${location.href.split('#')[0]}#ride=${code}${role}`;
  }

  private async press(): Promise<void> {
    const { together } = this;
    if (together.needsMapBake) return;
    if (together.status !== 'off' && together.status !== 'full') {
      together.leave();
      if (together.myRole === 'home') history.replaceState(null, '', location.pathname + location.search); // a friend keeps the way back in
      return this.draw();
    }
    this.createdRoom = newCode();
    const role = together.myRole === 'friend' ? '-xev' : together.myRole === 'venue' ? '-venue' : '';
    history.replaceState(null, '', `#ride=${this.createdRoom}${role}`);
    this.play();
    // A phone offers its share sheet; elsewhere the link is copied, where the browser allows it
    try {
      if (matchMedia('(pointer: coarse)').matches && navigator.share) await navigator.share({ title: 'Enna Dina In Kudla', url: this.invite() });
      else {
        await navigator.clipboard.writeText(this.invite());
        this.go.focus();
        this.notify('Invite link copied');
      }
    } catch {
      if (!this.link.hidden) {
        this.link.focus();
        this.link.select();
        this.notify('Select and copy the invite link to share it');
      }
    }
  }

  private draw(): void {
    const { status, name, on, myRole } = this.together, guest = myRole !== 'home';
    if (this.together.needsMapBake) {
      this.text.textContent = 'Rebake this local map to play together. Both players need the same bake.';
      this.go.hidden = this.link.hidden = this.who.parentElement!.hidden = true;
      return;
    }
    const invited = !on && codeIn(location.hash) !== null;
    const words: Record<Status, string> = {
      off: invited ? 'A friend invited you. Type your name if you like, then start the game to join.' : 'Invite a friend and see each other in Kudla.',
      connecting: 'Connecting…',
      waiting: guest ? 'Waiting for your friend to open their game.' : 'Send this link to your friend. Waiting for them to join.',
      together: `${name} is playing with you.`,
      full: 'Two people already play with this link. Ask for a new one, or invite someone yourself.',
      elsewhere: 'Your friend has a different map. Open the game with the same link.',
    };
    this.text.textContent = words[status];
    this.go.textContent = on ? 'Stop' : 'Invite a friend';
    this.go.hidden = invited && status === 'off';
    this.link.hidden = !on || (guest && this.createdRoom !== codeIn(location.hash));
    this.link.value = this.invite();
    this.who.parentElement!.hidden = guest || status === 'together' || invited;
  }
}
