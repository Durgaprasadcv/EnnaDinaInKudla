import './touchControls.css';
import type { InputManager } from '../core/input';
import type { GameMode } from '../core/types';
import { promptActions } from './touchWords';

const LOOK_SPEED = 2.6; // a thumb travels far less than a mouse
const STICK_REACH = 46; // pixels from the middle to full tilt

/** On-screen joystick, look area and buttons for phones and tablets. Appears on touch devices, or at the first touch. */
export class TouchControls {
  active = false;
  /** Type to the friend you are playing with. */
  onChat: () => void = () => {};
  private readonly root = document.createElement('div');
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly actions: HTMLElement;
  private shown = '';
  private stickId: number | null = null;
  private look: { id: number; x: number; y: number } | null = null;

  constructor(private readonly input: InputManager, private readonly canvas: HTMLCanvasElement, onPause: () => void) {
    this.root.className = 'touch-controls';
    this.root.innerHTML = `
      <div class="touch-stick" aria-label="Move or steer"><div class="touch-knob"></div></div>
      <div class="touch-actions"></div>
      <div class="touch-walk"><button type="button" data-press="Space">Jump</button></div>
      <div class="touch-drive">
        <div class="touch-small">
          <button type="button" data-press="KeyC">Camera</button>
          <button type="button" data-press="KeyH">Horn</button>
          <button type="button" data-hold="Space">Hand&shy;brake</button>
        </div>
        <button type="button" class="touch-pedal brake" data-hold="KeyS">Brake</button>
        <button type="button" class="touch-pedal gas" data-hold="KeyW">Gas</button>
      </div>
      <div class="touch-top">
        <button type="button" class="touch-chat" aria-label="Type to your friend">Chat</button>
        <button type="button" data-press="KeyT" aria-label="Change time of day">Time</button>
        <button type="button" data-pause aria-label="Pause">Pause</button>
      </div>`;
    this.stick = this.root.querySelector('.touch-stick')!;
    this.knob = this.root.querySelector('.touch-knob')!;
    this.actions = this.root.querySelector('.touch-actions')!;
    document.body.appendChild(this.root);

    for (const button of this.root.querySelectorAll<HTMLElement>('[data-press], [data-hold]')) this.wire(button, button.dataset.press ?? button.dataset.hold!, 'hold' in button.dataset);
    this.root.querySelector('[data-pause]')!.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      onPause();
    });
    // On lifting the finger: only then may a phone open its keyboard
    this.root.querySelector('.touch-chat')!.addEventListener('pointerup', () => this.onChat());
    this.wireStick();
    this.wireLook();
    // Stops the browser's own pinch and double-tap zoom, and the mouse events it makes up from touches
    this.root.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
    canvas.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
    document.addEventListener('gesturestart', (event) => event.preventDefault());

    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) this.enable();
    else window.addEventListener('touchstart', () => this.enable(), { once: true, passive: true });
  }

  private enable(): void {
    if (this.active) return;
    this.active = true;
    this.input.touch = true;
    document.body.classList.add('touch');
    // Speed, next step and messages go under the status card, beside the map, so the road ahead stays clear
    for (const id of ['hud-speed-card', 'hud-objective', 'hud-notice']) document.querySelector('.hud-top-left')?.append(document.getElementById(id)!);
    const card = document.querySelector('.pause-card');
    const help = document.createElement('div');
    help.className = 'touch-help';
    help.innerHTML = `
      <p><b>Left thumb</b> moves and steers. Push the stick all the way to run.</p>
      <p><b>Drag anywhere else</b> to look around.</p>
      <p><b>Gold-edged buttons</b> appear when there is something to do: stand up, take a key, get in, talk.</p>
      <div class="touch-help-row"><button type="button" data-code="KeyM" data-sound>Sound: </button><button type="button" data-code="KeyR">Start over</button></div>`;
    for (const button of help.querySelectorAll<HTMLElement>('[data-code]')) button.addEventListener('click', () => this.input.press(button.dataset.code!));
    card?.querySelector('.pause-cta')?.after(help);
  }

  /** Press on touch-down for quick response; a held button stays down until its own finger lifts. */
  private wire(button: HTMLElement, code: string, hold: boolean): void {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      button.classList.add('down');
      if (hold) {
        button.setPointerCapture(event.pointerId);
        this.input.hold(code, true);
      } else if (code !== 'Enter') this.input.press(code);
    });
    const release = (event: PointerEvent): void => {
      if (!button.classList.contains('down')) return;
      button.classList.remove('down');
      if (hold) this.input.hold(code, false);
      // Opening the keyboard is only allowed as the finger lifts
      else if (code === 'Enter' && event.type === 'pointerup') window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) button.addEventListener(type, release);
  }

  private wireStick(): void {
    const move = (event: PointerEvent): void => {
      const box = this.stick.getBoundingClientRect();
      let x = (event.clientX - box.left - box.width / 2) / STICK_REACH, y = (event.clientY - box.top - box.height / 2) / STICK_REACH;
      const length = Math.hypot(x, y);
      if (length > 1) [x, y] = [x / length, y / length];
      this.knob.style.transform = `translate(${x * STICK_REACH}px, ${y * STICK_REACH}px)`;
      const quiet = length < 0.2;
      this.input.setStick(quiet ? 0 : x, quiet ? 0 : -y, length > 1.25);
    };
    this.stick.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (this.stickId !== null) return;
      this.stickId = event.pointerId;
      this.stick.setPointerCapture(event.pointerId);
      move(event);
    });
    this.stick.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.stickId) move(event);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.stick.addEventListener(type, (event) => {
        if (event.pointerId === this.stickId) this.releaseStick();
      });
    }
  }

  private releaseStick(): void {
    this.stickId = null;
    this.knob.style.transform = '';
    this.input.setStick(0, 0, false);
  }

  private wireLook(): void {
    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch' || this.look) return;
      this.look = { id: event.pointerId, x: event.clientX, y: event.clientY };
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.look?.id) return;
      this.input.addLook((event.clientX - this.look.x) * LOOK_SPEED, (event.clientY - this.look.y) * LOOK_SPEED);
      this.look.x = event.clientX;
      this.look.y = event.clientY;
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.canvas.addEventListener(type, (event) => {
        if (event.pointerId === this.look?.id) this.look = null;
      });
    }
  }

  update(mode: GameMode, paused: boolean, prompt: string | null, chatting: boolean, friendHere: boolean): void {
    if (!this.active) return;
    const driving = mode === 'DRIVING_CAR' || mode === 'RIDING_BIKE';
    const hidden = paused || chatting;
    if (hidden && this.stickId !== null) this.releaseStick();
    this.root.classList.toggle('hidden', hidden);
    this.root.classList.toggle('together', friendHere);
    this.root.dataset.mode = driving ? 'drive' : mode === 'WALKING' ? 'walk' : 'sit';
    const wanted = hidden ? '' : prompt ?? '';
    if (wanted === this.shown) return;
    this.shown = wanted;
    // Let go of a held prompt button that is about to disappear, but never of the gas pedal
    if (this.actions.querySelector('[data-held].down')) this.input.hold('KeyW', false);
    this.actions.replaceChildren(...promptActions(wanted || null).filter((a) => a.code || !driving).map(({ code, label }) => {
      const el = document.createElement(code ? 'button' : 'span');
      el.textContent = label;
      if (code) {
        (el as HTMLButtonElement).type = 'button';
        if (code === 'KeyW') el.dataset.held = '';
        this.wire(el, code, code === 'KeyW');
      }
      return el;
    }));
  }
}
