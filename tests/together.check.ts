// Run: npm run check:together   Playing together: messages, smoothing, links, and the room that passes them on.
import assert from 'node:assert/strict';
import { alongIn, cleanName, cleanSay, codeIn, newCode, pack, roleIn, Smoother, Together, unpack, type Spot } from '../src/net/together';
import * as THREE from 'three';
import { SharedSky, hoursTo, hornVolume } from '../src/net/sharedSky';
import { InteractionSystem } from '../src/player/interaction';
import { Room, ROOM_CODE } from '../server/chat/room.js';

const spot = (x: number, over: Partial<Spot> = {}): Spot => ({ place: 'walk', x, y: 0, z: 5, yaw: 0, pitch: 0, roll: 0, speed: 0, steer: 0, signal: 0, ...over });

// What is sent arrives as it was; anything else is ignored
assert.deepEqual(unpack(JSON.parse(pack(1234.6, spot(1.234, { place: 'bike', signal: -1, yaw: 1 })))), { at: 1235, spot: spot(1.23, { place: 'bike', signal: -1, yaw: 1 }) });
for (const bad of [null, {}, [], [1, 2], [1, 99, 0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 1, 1e9, 0, 0, 0, 0, 0, 0, 0, 0], [1, 1, '0', 0, 0, 0, 0, 0, 0, 0, 0], [1, 1, null, 0, 0, 0, 0, 0, 0, 0, 0]]) assert.equal(unpack(bad), null, JSON.stringify(bad));

// Riding along in the other player's vehicle
assert.deepEqual(['in_car', 'in_venue', 'car', 'sit'].map((p) => alongIn(p as Spot['place'])), ['car', 'venue', null, null]);
assert.equal(unpack(JSON.parse(pack(1, spot(3, { place: 'in_bike' }))))!.spot.place, 'in_bike');
assert.ok(unpack(JSON.parse(pack(1, spot(3, { place: 'venue' }))))!.spot.place === 'venue'); // the numbers sent for the others stay the same
assert.equal(JSON.parse(pack(1, spot(3, { place: 'venue' })))[1], 8);

// Smooth between messages, 150 ms behind; their clock may be anything
const s = new Smoother();
for (let i = 0; i <= 10; i++) s.add(500_000 + i * 100, spot(i), 1000 + i * 100 + (i % 3) * 20);
assert.ok(Math.abs(s.show(1650)!.x - 5) < 0.11);
assert.ok(Math.abs(s.show(1700)!.x - 5.5) < 0.11);
assert.equal(s.show(99_000)!.x, 10); // nothing new: stays where it was
s.add(500_500, spot(-50), 2100); // late and out of order
assert.equal(s.show(99_000)!.x, 10);
s.add(502_000, spot(500), 3000); // moved far away at once: no gliding through houses
assert.equal(s.show(2650)!.x, 10);
assert.equal(s.show(9000)!.x, 500);
const turn = new Smoother(); // the short way round
turn.add(0, spot(0, { yaw: 3.1 }), 0);
turn.add(100, spot(0, { yaw: -3.1 }), 100);
assert.ok(Math.abs(Math.cos(turn.show(200)!.yaw) + 1) < 0.01);

// Links and names
const code = newCode();
assert.match(code, ROOM_CODE);
assert.notEqual(code, newCode());
assert.equal(codeIn(`#ride=${code}`), code);
assert.deepEqual(['', '-xev', '-venue'].map((w) => [codeIn(`#ride=${code}${w}`), roleIn(`#ride=${code}${w}`)]), [[code, 'home'], [code, 'friend'], [code, 'venue']]);
assert.equal(codeIn(`#ride=${code}-boss`), null);
for (const bad of ['', '#ride=', '#ride=short', `#ride=${code}x`, `#x=${code}`]) assert.equal(codeIn(bad), null);
assert.equal(cleanName('  <b>Ravi</b>  K. '), 'bRavib K.');
for (const bad of [undefined, 7, '', '<>', 'shit']) assert.equal(cleanName(bad), 'Player 2');
assert.equal(cleanName('x'.repeat(50)).length, 16);

// A map without an id cannot be matched with the other player's: no connection at all
const unknown = new Together('https://chat.test', null, 'home', () => '');
unknown.join(code);
assert.deepEqual([unknown.needsMapBake, unknown.status], [true, 'off']);

// A replacement connection must confirm its map before receiving player positions.
const mapWorld = `map:${'a'.repeat(64)}`;
const exchanging = new Together('https://chat.test', mapWorld, 'home', () => 'Host');
const receive = (message: unknown): void => exchanging['hear'](JSON.stringify(message));
receive(['hi', 'Guest', mapWorld, 'friend']);
assert.equal(exchanging.status, 'together');
receive({ n: 2 });
assert.equal(exchanging.status, 'connecting');
receive(JSON.parse(pack(10, spot(1))));
assert.equal(exchanging.other(performance.now()), null);
receive(['hi', 'Guest', `map:${'b'.repeat(64)}`, 'friend']);
assert.equal(exchanging.status, 'elsewhere');

// A parking packet changes only a supported vehicle, inside a matched room.
const parking = new Together('https://chat.test', 'loop', 'home', () => '');
const handedOff: unknown[] = [];
parking.onPark = (id, pose) => handedOff.push([id, pose]);
const receiveParking = (data: unknown): void => parking['hear'](JSON.stringify(data));
const pose = [125, 2, -230, Math.PI / 2, 0, 0];
receiveParking(['park', 'car', ...pose]);
receiveParking(['hi', 'Guest', 'loop', 'friend']);
receiveParking(['park', 'car', ...pose]);
receiveParking(['park', 'bike', ...pose]);
receiveParking(['park', 'friend', ...pose]);
receiveParking(['park', 'bike', 30_000, ...pose.slice(1)]);
receiveParking(['park', 'car', ...pose.slice(1)]);
assert.deepEqual(handedOff, [['car', pose], ['bike', pose]]);

// What is out of sight, such as a car a friend is out with, has no prompt and cannot be used
let there = true, used = 0;
const things = new InteractionSystem();
things.register({ id: 'car', kind: 'car', position: { x: 0, y: 0, z: -1 }, radius: 3, available: () => there, getPrompt: () => 'E', interact: () => { used++; } });
const eye = new THREE.PerspectiveCamera(), feet = new THREE.Vector3();
eye.updateMatrixWorld();
assert.equal(things.update(feet, eye, true, [])?.id, 'car');
assert.equal(things.tryInteract(), true);
there = false;
assert.equal(things.tryInteract(), false);
assert.equal(things.update(feet, eye, true, []), null);
assert.equal(used, 1);

// One sky: the player at home leads, then whoever moves the time on, and a game that stood still catches up
const home = new SharedSky(0.4), away = new SharedSky(1.7);
const sky = (hours: number, pouring = false): { hours: number; pouring: boolean; left: number } => ({ hours, pouring, left: 60 });
assert.equal(home.hear(away.tell(0, sky(20), false)!), null);
assert.deepEqual(away.hear(home.tell(0, sky(9, true), false)!), { sky: sky(9, true), moved: false });
assert.equal(home.tell(1000, sky(9), false), null); // not every frame
assert.deepEqual(away.hear(home.tell(3000, sky(9.1), false)!)!.sky.hours, 9.1); // and it keeps following
assert.equal(home.hear(away.tell(3000, sky(9.5), false)!), null); // but the leader does not follow back
away.changed();
const moved = home.hear(away.tell(3100, sky(17), false)!)!;
assert.deepEqual([moved.moved, moved.sky.hours], [true, 17]);
assert.equal(away.hear(home.tell(6000, sky(17.1), false)!), null); // now the other one leads
home.changed();
assert.equal(away.hear(home.tell(6100, sky(6), false)!)!.moved, true);
home.stoodStill(7000); // paused: no word from it, and then their time
assert.equal(home.tell(8000, sky(6), false), null);
assert.equal(home.hear(away.tell(9100, sky(8), false)!)!.sky.hours, 8);
home.stoodStill(20_000); // both paused: somebody has to speak again
assert.ok(home.tell(25_000, sky(8), false));
for (const bad of [[], [0, 1, 24, 0, 5], [0, 0, 5, 0, -1], [0.5, 0, 5, 0, 5], [9, 0, null, 0, 5], ['9', 0, 5, 0, 5]]) assert.equal(home.hear(bad), null, JSON.stringify(bad));
assert.ok(Math.abs(hoursTo(23.5, 0.5) - 1) < 1e-9 && Math.abs(hoursTo(0.5, 23.5) + 1) < 1e-9);
assert.deepEqual([hornVolume(0), hornVolume(6), hornVolume(150), hornVolume(5000)], [1, 1, 0, 0]);
assert.ok(hornVolume(40) > hornVolume(90));

// Typing to each other: plain short lines, no bad words from either side, and not too many at once
assert.equal(cleanSay('  Encha\n ullar?\u200b\u202e '), 'Encha ullar?');
assert.equal(cleanSay('ಎಂಚ ಉಲ್ಲರ್?'), 'ಎಂಚ ಉಲ್ಲರ್?');
assert.equal(cleanSay('x'.repeat(500)).length, 120);
for (const bad of [null, 7, '', ' \n ', ['x']]) assert.equal(cleanSay(bad), '');
assert.ok(JSON.stringify(['say', cleanSay('"'.repeat(500))]).length <= 300); // the room takes no more
class Wire {
  static OPEN = 1; static last: Wire;
  readyState = 1; out: string[] = []; onmessage: (e: { data: string }) => void = () => {}; onclose = () => {};
  constructor() { Wire.last = this; }
  send(m: string): void { this.out.push(m); }
  close(): void { this.readyState = 3; }
}
Object.assign(globalThis, { window: globalThis, WebSocket: Wire });
const me = new Together('https://chat.test', 'loop', 'home', () => 'Asha'), heard: string[] = [];
me.onSay = (text) => heard.push(text);
me.join(code);
const wire = Wire.last, hear = (m: unknown): void => wire.onmessage({ data: JSON.stringify(m) });
assert.deepEqual(me.say('hello'), { ok: false, why: 'nobody' });
hear(['say', 'too early']);
hear({ n: 2 });
hear(['hi', 'Ravi', 'loop', 'venue']);
assert.deepEqual([me.status, me.name, me.role], ['together', 'Ravi', 'venue']);
assert.deepEqual(me.say(' Bale \n chaa parka '), { ok: true, text: 'Bale chaa parka' });
assert.equal(wire.out.at(-1), '["say","Bale chaa parka"]');
assert.deepEqual(me.say('sh1t'), { ok: false, why: 'bad word' });
for (const said of ['Encha ullar?', 'shit', 9, '']) hear(['say', said]);
assert.deepEqual(heard, ['Encha ullar?']);
for (let i = 0; i < 20; i++) hear(['say', `${i}`]);
assert.equal(heard.length, 6); // a flood is cut off
let sent = 1;
while (me.say('hi').ok) sent++;
assert.equal(sent, 6);
me.leave();

// The room, with stand-ins for Cloudflare's sockets
class Socket {
  readyState = 1; got: string[] = []; closed = 0; note: unknown = null;
  send(m: string): void { this.got.push(m); }
  close(c: number): void { this.closed = c; this.readyState = 2; }
  serializeAttachment(n: unknown): void { this.note = n; }
  deserializeAttachment(): unknown { return this.note; }
}
const sockets: Socket[] = [];
let made: Socket;
Object.assign(globalThis, {
  WebSocketPair: function () { made = new Socket(); return { 0: {}, 1: made }; },
  Response: class { constructor(public body: unknown, public init: unknown) {} },
});
const room = new Room({ acceptWebSocket: (w: Socket) => sockets.push(w), getWebSockets: () => sockets, getWebSocketAutoResponseTimestamp: () => null });
const enter = async (me = ''): Promise<Socket> => { await room.fetch(new Request(`https://chat.test/room/x?me=${me}`)); return made; };
const a = await enter();
assert.deepEqual(a.got, ['{"n":1}']);
const b = await enter();
assert.deepEqual([a.got.at(-1), b.got], ['{"n":2}', ['{"n":2}']]);
const third = await enter();
assert.deepEqual([third.got, third.closed], [['{"n":0}'], 4003]); // only two
room.webSocketClose(third);
assert.equal(a.got.length, 2); // and the two do not notice
room.webSocketMessage(a, '[1]');
assert.equal(b.got.at(-1), '[1]');
assert.ok(!a.got.includes('[1]')); // not back to the sender
for (let i = 0; i < 500; i++) room.webSocketMessage(a, '[2]');
assert.ok(b.got.length < 100); // a flood is cut off
room.webSocketMessage(b, `[${'1'.repeat(400)}]`);
assert.equal(b.closed, 1008);
room.webSocketClose(b);
assert.equal(a.got.at(-1), '{"n":1}');
a.note = { at: Date.now() - 100_000 }; // a phone that went silent makes room once the place is needed
const c = await enter();
assert.equal(a.closed, 0);
const d = await enter();
assert.deepEqual([a.closed, c.closed, d.closed], [4001, 0, 0]);
const again = await enter('dee'); // full: c and d play
assert.equal(again.closed, 4003);
room.webSocketClose(d);
const e = await enter('dee');
const e2 = await enter('dee'); // its connection broke off without a word
assert.deepEqual([e.closed, e2.closed, e2.got], [4002, 0, ['{"n":2}']]);
const before = c.got.length;
room.webSocketClose(e);
assert.equal(c.got.length, before); // the old one going is no news
console.log('together check ok');
