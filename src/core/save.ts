import type { KeyId, VehicleId } from './types';

/** Progress kept in this browser only; it is never sent anywhere. */
export interface Save {
  hours: number;
  keys: KeyId[];
  tourAt: number;
  muted: boolean;
  /** The vehicle the friend is riding in. */
  friendIn: VehicleId | null;
  /** x, y, z, yaw, pitch, roll of each vehicle. */
  vehicles: Record<Exclude<VehicleId, 'venue'>, number[]> & { venue?: number[] };
  /** At the desk, in a vehicle, or on foot at x, y, z, yaw. */
  at: 'desk' | VehicleId | number[];
  /** Milk left in the fridge, and whether more is in the bag. */
  milk: number;
  bag: boolean;
  /** Hours until each plant is thirsty. */
  watered: number[];
}

const IDS = ['car', 'bike', 'friend', 'venue'] as const;
const isId = (v: unknown): v is VehicleId => IDS.includes(v as VehicleId);
const numbers = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Math.abs(x) < 20_000);

/** Read a save, or null when it is missing, damaged or from another version: the game then simply starts fresh. */
export function parseSave(text: string | null): Save | null {
  try {
    const s = JSON.parse(text ?? 'null');
    if (s?.v !== 1 || !IDS.every((id) => numbers(s.vehicles?.[id], 6) || (id === 'venue' && s.vehicles?.venue === undefined))) return null;
    if (typeof s.hours !== 'number' || !(s.hours >= 0 && s.hours < 24) || !Array.isArray(s.keys)) return null;
    if (!Number.isInteger(s.tourAt) || s.tourAt < 0) return null;
    const keys = IDS.filter((id) => s.keys.includes(id));
    // Nobody drives without the key
    const at = s.at === 'desk' || numbers(s.at, 4) || (isId(s.at) && keys.includes(s.at) && s.vehicles[s.at]) ? s.at : null;
    if (!at) return null;
    return { hours: s.hours, keys, tourAt: s.tourAt, muted: s.muted === true, friendIn: isId(s.friendIn) ? s.friendIn : null, vehicles: s.vehicles, at,
      // Newer than the first saves, which come without them
      milk: Number.isInteger(s.milk) && s.milk >= 0 ? s.milk : 3, bag: s.bag === true, watered: numbers(s.watered, 3) ? s.watered : [0, 0, 0],
    };
  } catch {
    return null;
  }
}

/** The point to load the map around. */
export const saveSpot = (s: Save): number[] | null => (s.at === 'desk' ? null : typeof s.at === 'string' ? s.vehicles[s.at]! : s.at);

// Private browsing or full storage can refuse: play on without saving
export function readSave(slot: string): Save | null {
  try { return parseSave(localStorage.getItem(slot)); } catch { return null; }
}
export function writeSave(slot: string, save: Save): void {
  try { localStorage.setItem(slot, JSON.stringify({ v: 1, ...save })); } catch { /* not saved */ }
}
export function clearSave(slot: string): void {
  try { localStorage.removeItem(slot); } catch { /* nothing saved */ }
}
