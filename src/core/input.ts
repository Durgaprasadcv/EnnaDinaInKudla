import type { GameMode, InputState } from './types';

export interface InputCallbacks {
  onPointerLockLost?: () => void;
  onFocusLost?: () => void;
  onEscape?: () => void;
}

export class InputManager {
  private keysDown = new Set<string>();
  private queued = new Set<string>();
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private canvas: HTMLCanvasElement;
  private pointerLocked = false;
  /** While typing to someone, letting go of the mouse is not a pause. */
  typing = false;
  /** On touch devices there is no mouse to capture. */
  touch = false;
  private stick = { x: 0, y: 0, run: false };
  private callbacks: InputCallbacks;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);
    canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
  }

  /** Touch joystick: x right, y forward, each -1..1. */
  setStick(x: number, y: number, run: boolean): void {
    this.stick = { x, y, run };
  }

  /** Turn the view by a drag, in the same units as mouse movement. */
  addLook(dx: number, dy: number): void {
    this.lookDeltaX += dx;
    this.lookDeltaY += dy;
  }

  /** One key press from an on-screen button. */
  press(code: string): void {
    this.queued.add(code);
  }

  /** Hold or let go of a key from an on-screen button. */
  hold(code: string, down: boolean): void {
    if (down) this.keysDown.add(code);
    else this.keysDown.delete(code);
  }

  requestPointerLock(): void {
    if (this.touch || document.pointerLockElement === this.canvas) return;
    try {
      const maybePromise = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          // Refused or unsupported — resume still proceeds with click-and-drag fallback.
        });
      }
    } catch {
      // Safe no-op; click-and-drag fallback handles looking.
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  clearAll(): void {
    this.keysDown.clear();
    this.queued.clear();
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.isDragging = false;
    this.stick = { x: 0, y: 0, run: false };
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  /**
   * Snapshot and route inputs once per frame using the start-of-frame mode and pause state.
   * Edge-triggered actions ignore key repeat and cannot fire in two modes on the same frame.
   */
  sample(mode: GameMode, paused: boolean): InputState {
    const resetPressed = this.consume('KeyR');
    const mutePressed = this.consume('KeyM');

    if (paused) {
      this.lookDeltaX = 0;
      this.lookDeltaY = 0;
      this.queued.delete('KeyE');
      this.queued.delete('KeyF');
      this.queued.delete('Space');
      this.queued.delete('KeyC');
      this.queued.delete('KeyT');
      this.queued.delete('KeyH');
      this.queued.delete('KeyG');
      this.queued.delete('KeyZ');
      this.queued.delete('KeyX');
      return {
        forward: 0,
        turn: 0,
        sprint: false,
        handbrake: false,
        interactPressed: false,
        standPressed: false,
        exitPressed: false,
        cameraTogglePressed: false,
        resetPressed,
        timeCyclePressed: false,
        mutePressed,
        hornPressed: false,
        indicatorLeftPressed: false,
        indicatorRightPressed: false,
        passengerPressed: false,
        jumpPressed: false,
        lookDeltaX: 0,
        lookDeltaY: 0,
        pointerLocked: this.pointerLocked,
        paused: true,
      };
    }

    const mounted = mode === 'DRIVING_CAR' || mode === 'RIDING_BIKE';
    const unit = (v: number): number => Math.max(-1, Math.min(1, v));
    // The stick only steers while driving: gas and brake have their own buttons
    const forward = unit(
      (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
      (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0) + (mounted ? 0 : this.stick.y));

    const turn = unit(
      (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0) -
      (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) - this.stick.x);

    const ePressed = this.consume('KeyE');
    const fPressed = this.consume('KeyF');
    const spacePressed = this.consume('Space');
    const cPressed = this.consume('KeyC');
    const tPressed = this.consume('KeyT');
    const hPressed = this.consume('KeyH');
    const gPressed = this.consume('KeyG');
    const zPressed = this.consume('KeyZ');
    const xPressed = this.consume('KeyX');

    const seated = mode === 'SEATED_AT_DESK' || mode === 'RESTING';

    const dx = this.lookDeltaX;
    const dy = this.lookDeltaY;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;

    return {
      forward,
      turn,
      sprint: mode === 'WALKING' && (this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') || this.stick.run),
      handbrake: mounted && this.keysDown.has('Space'),
      interactPressed: mode === 'WALKING' && ePressed,
      jumpPressed: mode === 'WALKING' && spacePressed,
      standPressed: seated && (ePressed || spacePressed),
      exitPressed: mounted && (ePressed || fPressed),
      cameraTogglePressed: mounted && cPressed,
      resetPressed,
      timeCyclePressed: tPressed,
      mutePressed,
      hornPressed: mounted && hPressed,
      indicatorLeftPressed: mounted && zPressed,
      indicatorRightPressed: mounted && xPressed,
      passengerPressed: (mounted || seated) && gPressed,
      lookDeltaX: dx,
      lookDeltaY: dy,
      pointerLocked: this.pointerLocked,
      paused: false,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
  }

  private consume(code: string): boolean {
    if (this.queued.has(code)) {
      this.queued.delete(code);
      return true;
    }
    return false;
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    const code = event.code;
    if (code === 'Escape') {
      this.clearAll();
      this.callbacks.onEscape?.();
      return;
    }
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      event.preventDefault();
    }

    if (!event.repeat && (code === 'KeyE' || code === 'KeyF' || code === 'Space' || code === 'KeyC' || code === 'KeyR' || code === 'KeyT' || code === 'KeyM' || code === 'KeyH' || code === 'KeyG' || code === 'KeyZ' || code === 'KeyX')) {
      this.queued.add(code);
    }
    this.keysDown.add(code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
  };

  private handleBlur = (): void => {
    this.clearAll();
    this.callbacks.onFocusLost?.();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearAll();
      this.callbacks.onFocusLost?.();
    }
  };

  private handlePointerLockChange = (): void => {
    const wasLocked = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.canvas;
    // Only pause on loss of a pointer lock that was actually granted.
    if (wasLocked && !this.pointerLocked && !this.typing) {
      this.clearAll();
      this.callbacks.onPointerLockLost?.();
    }
  };

  private handleMouseDown = (event: MouseEvent): void => {
    if (event.button === 0 && !this.pointerLocked) {
      this.isDragging = true;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
    }
  };

  private handleMouseUp = (): void => {
    this.isDragging = false;
  };

  private handleMouseMove = (event: MouseEvent): void => {
    if (this.pointerLocked) {
      this.lookDeltaX += event.movementX;
      this.lookDeltaY += event.movementY;
    } else if (this.isDragging) {
      this.lookDeltaX += event.clientX - this.lastPointerX;
      this.lookDeltaY += event.clientY - this.lastPointerY;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
    }
  };
}
