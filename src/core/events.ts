import type { CameraView, GameMode, HudSnapshot, KeyId } from './types';

type Listener<T> = (payload: T) => void;

export class EventBus<Events extends Record<string, unknown>> {
  private listeners = new Map<keyof Events, Set<Listener<unknown>>>();

  on<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<unknown>);
    return () => set?.delete(listener as Listener<unknown>);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      listener(payload);
    }
  }
}

export interface GameEvents {
  [key: string]: unknown;
  modeChanged: { from: GameMode; to: GameMode };
  pauseChanged: { paused: boolean };
  keyChanged: { keys: readonly KeyId[] };
  notice: { message: string; duration?: number };
  hudUpdated: HudSnapshot;
}

export class GameStore {
  readonly events = new EventBus<GameEvents>();

  mode: GameMode = 'SEATED_AT_DESK';
  private pauseState = true;

  get paused(): boolean {
    return this.pauseState;
  }
  heldKeys: readonly KeyId[] = []; // in pickup order
  cameraView: CameraView = 'chase';
  prompt: string | null = null;
  notice: string | null = null;
  speedKmh = 0;

  private noticeTimer = 0;

  setMode(next: GameMode): void {
    if (this.mode === next) return;
    const prev = this.mode;
    this.mode = next;
    this.events.emit('modeChanged', { from: prev, to: next });
  }

  setPaused(next: boolean): void {
    if (this.paused === next) return;
    this.pauseState = next;
    this.events.emit('pauseChanged', { paused: next });
  }

  hasKey(key: KeyId): boolean {
    return this.heldKeys.includes(key);
  }

  setHeldKeys(keys: readonly KeyId[]): void {
    this.heldKeys = keys;
    this.events.emit('keyChanged', { keys });
  }

  showNotice(message: string, duration = 2.6): void {
    this.notice = message;
    this.noticeTimer = duration;
    this.events.emit('notice', { message, duration });
  }

  toggleCameraView(): CameraView {
    this.cameraView = this.cameraView === 'chase' ? 'first_person' : 'chase';
    return this.cameraView;
  }

  tick(dt: number): void {
    if (this.noticeTimer > 0) {
      this.noticeTimer = Math.max(0, this.noticeTimer - dt);
      if (this.noticeTimer === 0) {
        this.notice = null;
      }
    }
  }
}
