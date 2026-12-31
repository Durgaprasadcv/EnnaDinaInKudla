/**
 * Playing together with one friend: an invite link, a connection to the room (server/chat/room.js), and where the other
 * player is. Both games run on their own; only positions and a name are sent, and nothing until you press Play.
 */
import { hasBadWord } from '../core/badWords';
import type { VehicleId } from '../core/types';

/** What the other player is doing. The order is what is sent: only add at the end. */
export const PLACES = ['stand', 'walk', 'run', 'jump', 'sit', 'car', 'bike', 'friend', 'venue',
  'in_car', 'in_bike', 'in_friend', 'in_venue'] as const; // in_: riding along in the other player's vehicle
export type Place = (typeof PLACES)[number];

export interface Spot {
  place: Place;
  x: number; y: number; z: number;
  yaw: number; pitch: number; roll: number;
  speed: number; steer: number;
  signal: -1 | 0 | 1; // indicator: left, off, right
}

const r = (v: number, digits = 100): number => Math.round(v * digits) / digits;
export const pack = (at: number, s: Spot): string => JSON.stringify([
  Math.round(at), PLACES.indexOf(s.place), r(s.x), r(s.y), r(s.z), r(s.yaw, 1000), r(s.pitch, 1000), r(s.roll, 1000), r(s.speed), r(s.steer), s.signal,
]);

/** Null for anything that is not a position in this world: it comes from someone else's computer. */
export function unpack(data: unknown): { at: number; spot: Spot } | null {
  if (!Array.isArray(data) || data.length < 11 || !data.slice(0, 11).every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const [at, place, x, y, z, yaw, pitch, roll, speed, steer, signal] = data as number[];
  if (!PLACES[place] || Math.abs(x) > 20_000 || Math.abs(z) > 20_000 || Math.abs(y) > 5_000 || Math.abs(speed) > 100) return null;
  return { at, spot: { place: PLACES[place], x, y, z, yaw: yaw % (Math.PI * 2), pitch, roll, speed, steer: Math.max(-1, Math.min(1, steer)), signal: Math.sign(signal) as Spot['signal'] } };
}

const angle = (a: number, b: number, t: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const BEHIND = 150; // ms: shown this far in the past, so there is a next position to move towards
const JUMP = 15; // metres between two messages: they were put somewhere else, do not glide there

/** Evens out the messages, which arrive ten times a second and not quite regularly. */
export class Smoother {
  private list: Array<{ at: number; spot: Spot }> = [];
  /** Their clock compared with ours, by the quickest message lately. */
  private offset = Infinity;

  add(at: number, spot: Spot, now: number): void {
    if (this.list.length && at <= this.list[this.list.length - 1].at) return;
    this.offset = Math.min(this.offset + 1, now - at); // creeps up, in case a clock drifts
    this.list.push({ at, spot });
    if (this.list.length > 40) this.list.shift();
  }

  /** Where to draw them now. */
  show(now: number): Spot | null {
    const { list } = this, t = now - this.offset - BEHIND;
    while (list.length > 2 && list[1].at <= t) list.shift();
    if (!list.length) return null;
    const [a, b] = list;
    if (!b || t <= a.at) return a.spot;
    if (t >= b.at) return b.spot;
    const [p, q] = [a.spot, b.spot], k = (t - a.at) / (b.at - a.at);
    if (Math.hypot(q.x - p.x, q.z - p.z) > JUMP || (p.place !== q.place && (isVehicle(p.place) || isVehicle(q.place)))) return p;
    const mix = (u: number, v: number): number => u + (v - u) * k;
    return {
      place: q.place, signal: q.signal, x: mix(p.x, q.x), y: mix(p.y, q.y), z: mix(p.z, q.z),
      yaw: angle(p.yaw, q.yaw, k), pitch: mix(p.pitch, q.pitch), roll: mix(p.roll, q.roll), speed: mix(p.speed, q.speed), steer: mix(p.steer, q.steer),
    };
  }

  clear(): void { this.list = []; this.offset = Infinity; }
}
export const isVehicle = (place: Place): place is VehicleId => place === 'car' || place === 'bike' || place === 'friend' || place === 'venue';

/** Whose vehicle they ride along in: yours, of this kind. */
export const alongIn = (place: Place): VehicleId | null => (place.startsWith('in_') ? (place.slice(3) as VehicleId) : null);

const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32 that are easy to tell apart, so every random byte is fair
export const newCode = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => LETTERS[b % 32]).join('');
/** Whose game this is: yours at home, or a friend's, who starts at their own house with that car. */
export type Role = 'home' | 'friend' | 'venue';
const LINK = /^#ride=([a-z2-9]{12})(?:-(xev|venue))?$/;
/** The code in an invite link: after the #, which browsers do not send to the website. */
export const codeIn = (hash: string): string | null => hash.match(LINK)?.[1] ?? null;
/** Who the link is for. */
export const roleIn = (hash: string): Role => ({ xev: 'friend', venue: 'venue' } as const)[hash.match(LINK)?.[2] ?? ''] ?? 'home';

const MAX_NAME = 16;
/** A name fit to show above someone's head. */
export const cleanName = (name: unknown): string => {
  const tidy = typeof name === 'string' ? name.replace(/[^\p{L}\p{M}\p{N} .'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '';
  return tidy && !hasBadWord(tidy) ? tidy : 'Player 2';
};

export const MAX_SAY = 120; // the room passes on at most 300 characters
/** One line of plain text, or '' when there is nothing fit to show. */
export const cleanSay = (text: unknown): string =>
  (typeof text === 'string' ? text.replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, MAX_SAY).trim() : '');
const BURST = 6, WITHIN = 5000; // messages, ms
/** Lets a few messages through at a time. */
const fewAtATime = (): ((now: number) => boolean) => {
  let times: number[] = [];
  return (now) => {
    times = times.filter((t) => now - t < WITHIN);
    return times.length < BURST && times.push(now) > 0;
  };
};

export type Status = 'off' | 'connecting' | 'waiting' | 'together' | 'full' | 'elsewhere';

const MOVING = 100, STILL = 2000, PING = 10_000, DEAD = 25_000; // ms

export type SharedVehicle = 'car' | 'bike';
export const isSharedVehicle = (id: unknown): id is SharedVehicle => id === 'car' || id === 'bike';

export class Together {
  status: Status = 'off';
  name = 'Player 2';
  /** Which friend the other player is. */
  role: Role = 'home';
  /** Changes of status, for the menu and the messages on screen. */
  onStatus: (status: Status, before: Status) => void = () => {};
  /** They typed something. */
  onSay: (text: string) => void = () => {};
  onRoomChange: () => void = () => {};
  onPark: (id: SharedVehicle, pose: number[]) => void = () => {};
  private readonly parking = new Map<SharedVehicle, number[]>();
  /** Their time and weather, or their horn. The values are not checked yet. */
  onTell: (kind: 'sky' | 'horn' | 'tour', values: readonly unknown[]) => void = () => {};
  private readonly mayHonk = fewAtATime();
  private readonly maySay = fewAtATime();
  private readonly mayHear = fewAtATime();
  private readonly smoother = new Smoother();
  private socket: WebSocket | null = null;
  private code = '';
  private tries = 0;
  private timer = 0;
  private ping = 0;
  private sentAt = -Infinity;
  private last = '';
  private heardAt = 0;
  private aliveAt = 0;
  /** Tells the room that a new connection is this same game, so it replaces the broken one. */
  private readonly me = newCode();

  /** `world` tells the real map from the practice loop: the same place is somewhere else on the other. */
  constructor(private readonly server: string, private readonly world: string | null, readonly myRole: Role, private readonly myName: () => string) {}

  get available(): boolean { return this.server !== ''; }
  get needsMapBake(): boolean { return this.world === null; }
  get on(): boolean { return this.status !== 'off' && this.status !== 'full'; }

  join(code: string): void {
    if (!this.available || this.needsMapBake || (this.on && code === this.code)) return;
    this.leave();
    if (this.code !== code) {
      this.code = code;
      this.parking.clear();
      this.onRoomChange();
    }
    this.tries = 0;
    this.connect();
  }

  leave(): void {
    window.clearTimeout(this.timer);
    window.clearInterval(this.ping);
    const { socket } = this;
    this.socket = null; // first, so that its close is not taken for a lost connection
    socket?.close(1000);
    this.smoother.clear();
    this.set('off');
  }

  /** Call every frame with where you are. */
  send(spot: Spot, now: number): void {
    if (isSharedVehicle(spot.place)) this.parking.delete(spot.place);
    if (this.status !== 'together' || this.socket?.readyState !== WebSocket.OPEN) return;
    const said = pack(0, spot), changed = said !== this.last;
    if (now - this.sentAt < (changed ? MOVING : STILL)) return;
    this.sentAt = now;
    this.last = said;
    this.socket.send(pack(now, spot));
  }

  park(id: SharedVehicle, pose: number[]): void {
    if (!this.on) return;
    this.parking.set(id, pose);
    this.sendParking(id, pose);
  }

  private sendParking(id: SharedVehicle, pose: number[]): void {
    if (this.status === 'together' && this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(['park', id, ...pose]));
    }
  }

  tell(kind: 'sky' | 'horn' | 'tour', values: ReadonlyArray<number | string>): void {
    if (this.status === 'together' && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify([kind, ...values]));
  }

  /** Type something to them. */
  say(message: string): { ok: true; text: string } | { ok: false; why: 'bad word' | 'too fast' | 'nobody' } {
    const text = cleanSay(message);
    if (!text || this.status !== 'together' || this.socket?.readyState !== WebSocket.OPEN) return { ok: false, why: 'nobody' };
    if (hasBadWord(text)) return { ok: false, why: 'bad word' };
    if (!this.maySay(performance.now())) return { ok: false, why: 'too fast' };
    this.socket.send(JSON.stringify(['say', text]));
    return { ok: true, text };
  }

  /** The other player, or null while there is nobody to show. `away`: their game is in the background or lost its connection. */
  other(now: number): { spot: Spot; away: boolean } | null {
    const spot = this.status === 'together' ? this.smoother.show(now) : null;
    return spot && { spot, away: now - this.heardAt > 6000 };
  }

  private set(status: Status): void {
    if (status === this.status) return;
    const before = this.status;
    this.status = status;
    this.onStatus(status, before);
  }

  private hello(): void { this.socket?.send(JSON.stringify(['hi', this.myName(), this.world, this.myRole])); }

  private connect(): void {
    this.set('connecting');
    const socket = new WebSocket(new URL(`/room/${this.code}?me=${this.me}`, this.server.replace(/^http/, 'ws')));
    this.socket = socket;
    window.clearInterval(this.ping);
    this.aliveAt = Date.now();
    const lost = (): void => {
      if (socket !== this.socket) return;
      this.socket = null;
      window.clearInterval(this.ping);
      this.smoother.clear();
      this.set('connecting');
      this.timer = window.setTimeout(() => this.connect(), Math.min(15_000, 1000 * 2 ** this.tries++));
    };
    this.ping = window.setInterval(() => {
      if (Date.now() - this.aliveAt > DEAD) { // a phone that changed networks: nobody tells it that the connection is gone
        socket.close();
        lost();
      } else if (socket.readyState === WebSocket.OPEN) socket.send('ping');
    }, PING);
    socket.onmessage = ({ data }) => {
      if (socket !== this.socket) return;
      this.aliveAt = Date.now();
      if (typeof data === 'string' && data !== 'pong') this.hear(data);
    };
    socket.onclose = lost;
  }

  private hear(text: string): void {
    let data: unknown;
    try { data = JSON.parse(text); } catch { return; }
    if (Array.isArray(data) && data[0] === 'hi') {
      this.name = cleanName(data[1]);
      this.role = data[3] === 'friend' || data[3] === 'venue' ? data[3] : 'home';
      this.set(data[2] === this.world ? 'together' : 'elsewhere');
      for (const [id, pose] of this.parking) this.sendParking(id, pose);
    } else if (Array.isArray(data) && data[0] === 'park') {
      const [, id, ...pose] = data;
      if (this.status !== 'together' || !isSharedVehicle(id) || pose.length !== 6 ||
          !pose.every((v) => typeof v === 'number' && Number.isFinite(v)) ||
          Math.abs(pose[0]) > 20_000 || Math.abs(pose[1]) > 5_000 || Math.abs(pose[2]) > 20_000) return;
      this.parking.delete(id);
      this.onPark(id, pose);
    } else if (Array.isArray(data) && (data[0] === 'sky' || data[0] === 'horn' || data[0] === 'tour')) {
      if (this.status === 'together' && (data[0] !== 'horn' || this.mayHonk(performance.now()))) this.onTell(data[0], data.slice(1));
    } else if (Array.isArray(data) && data[0] === 'say') {
      const text = this.status === 'together' ? cleanSay(data[1]) : '';
      if (text && !hasBadWord(text) && this.mayHear(performance.now())) this.onSay(text); // their game checks too, but it may not be this one
    } else if (Array.isArray(data)) {
      const heard = this.status === 'together' ? unpack(data) : null;
      if (!heard) return;
      if (isSharedVehicle(heard.spot.place)) this.parking.delete(heard.spot.place);
      this.heardAt = performance.now();
      this.smoother.add(heard.at, heard.spot, this.heardAt);
    } else if (typeof data === 'object' && data !== null && 'n' in data) {
      if (data.n === 0) { // two are playing already
        this.leave();
        return this.set('full');
      }
      // Someone came or went. Say hello to whoever is there, and start afresh with them
      this.tries = 0;
      this.smoother.clear();
      this.sentAt = -Infinity;
      if (data.n === 2) {
        this.set('connecting');
        this.hello();
      }
      else this.set('waiting');
    }
  }
}
