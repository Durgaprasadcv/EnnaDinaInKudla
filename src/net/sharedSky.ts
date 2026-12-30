/**
 * One time of day and one weather for both players. Each game runs its own clock and tells the other every few seconds;
 * this decides whose counts. The player at home leads, until someone moves the time on: then they do.
 */
export interface Sky {
  hours: number;
  pouring: boolean;
  /** Seconds until the rain starts or stops. */
  left: number;
}

const EVERY = 3000, HURRY = 400; // ms between messages; time flies while someone sleeps
const PATIENCE = 4000; // ms to wait for their clock after a break, before trusting our own again

export class SharedSky {
  /** Whose clock we go by: the latest to change the time, and between equals the lower rank. */
  private lead: { turn: number; rank: number };
  private sentAt = -Infinity;
  /** Our clock stood still, such as during a pause, so theirs is right whoever leads. */
  private behindSince: number | null = null;

  constructor(private readonly rank: number) {
    this.lead = { turn: 0, rank };
  }

  /** Nobody to share with: start afresh with whoever comes next. */
  reset(): void {
    this.lead = { turn: 0, rank: this.rank };
    this.sentAt = -Infinity;
    this.behindSince = null;
  }

  /** You moved the time on. */
  changed(): void {
    this.lead = { turn: this.lead.turn + 1, rank: this.rank };
    this.sentAt = -Infinity;
    this.behindSince = null;
  }

  stoodStill(now: number): void { this.behindSince = now; }

  /** What to tell them now, or null. */
  tell(now: number, sky: Sky, hurry: boolean): number[] | null {
    if (this.behindSince !== null && now - this.behindSince < PATIENCE) return null;
    this.behindSince = null;
    if (now - this.sentAt < (hurry ? HURRY : EVERY)) return null;
    this.sentAt = now;
    return [this.lead.turn, this.lead.rank, Math.round(sky.hours * 1000) / 1000 % 24, sky.pouring ? 1 : 0, Math.round(sky.left)];
  }

  /** Their sky when it counts, or null to keep ours. `moved`: they have just moved the time on. */
  hear(data: readonly unknown[]): { sky: Sky; moved: boolean } | null {
    if (data.length < 5 || !data.slice(0, 5).every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
    const [turn, rank, hours, pouring, left] = data as number[];
    if (!Number.isInteger(turn) || turn < 0 || turn > 1e6 || hours < 0 || hours >= 24 || left < 0 || left > 1000) return null;
    const ours = this.lead, moved = turn > ours.turn;
    const theirs = moved || (turn === ours.turn && (rank < ours.rank || (rank === ours.rank && rank !== this.rank)));
    if (!theirs && this.behindSince === null) return null;
    this.lead = { turn, rank };
    this.behindSince = null;
    return { sky: { hours, pouring: pouring === 1, left }, moved };
  }
}

/** Hours to go from one time of day to another, the short way round the clock. */
export const hoursTo = (from: number, to: number): number => ((to - from + 36) % 24) - 12;

/** How loud a horn is from here: full beside it, gone at 150 m. */
export const hornVolume = (metres: number): number => Math.max(0, 1 - Math.max(0, metres - 6) / 144) ** 2;
