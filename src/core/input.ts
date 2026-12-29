import type { InputState } from './types';

export class InputManager {
  private keysDown = new Set<string>();
  private queued = new Set<string>();
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private canvas: HTMLCanvasElement;
  private pointerLocked = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);
  }

  requestPointerLock(): void {
    if (document.pointerLockElement === this.canvas) return;
    try {
      const maybePromise = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          // Ignore pointer lock rejection when disallowed by browser policy.
        });
      }
    } catch {
      // Safe no-op if pointer lock is unavailable.
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  sample(): InputState {
    const forward =
      (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
      (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);

    const turn =
      (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0) -
      (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0);

    const ePressed = this.consume('KeyE');
    const fPressed = this.consume('KeyF');

    const dx = this.pointerLocked ? this.lookDeltaX : 0;
    const dy = this.pointerLocked ? this.lookDeltaY : 0;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;

    return {
      forward,
      turn,
      sprint: this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight'),
      handbrake: this.keysDown.has('Space'),
      interactPressed: ePressed,
      standPressed: this.consume('Space'),
      exitPressed: ePressed || fPressed,
      cameraTogglePressed: this.consume('KeyC'),
      resetPressed: this.consume('KeyR'),
      lookDeltaX: dx,
      lookDeltaY: dy,
      pointerLocked: this.pointerLocked,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);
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
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      event.preventDefault();
    }

    if (!event.repeat) {
      this.queued.add(code);
    }
    this.keysDown.add(code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
  };

  private handleBlur = (): void => {
    this.keysDown.clear();
    this.queued.clear();
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (!this.pointerLocked) {
      this.lookDeltaX = 0;
      this.lookDeltaY = 0;
    }
  };

  private handleMouseMove = (event: MouseEvent): void => {
    if (!this.pointerLocked) return;
    this.lookDeltaX += event.movementX;
    this.lookDeltaY += event.movementY;
  };
}
