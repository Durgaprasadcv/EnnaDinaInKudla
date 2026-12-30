// Run: npm run check:together   Playing together: messages, smoothing, links, and the room that passes them on.
import assert from 'node:assert/strict';
import { cleanName, codeIn, newCode, pack, roleIn, Smoother, Together, unpack, type Spot } from '../src/net/together';
import * as THREE from 'three';
import { InteractionSystem } from '../src/player/interaction';
import { Room, ROOM_CODE } from '../server/chat/room.js';

const spot = (x: number, over: Partial<Spot> = {}): Spot => ({ place: 'walk', x, y: 0, z: 5, yaw: 0, pitch: 0, roll: 0, speed: 0, steer: 0, signal: 0, ...over });

// What is sent arrives as it was; anything else is ignored
assert.deepEqual(unpack(JSON.parse(pack(1234.6, spot(1.234, { place: 'bike', signal: -1, yaw: 1 })))), { at: 1235, spot: spot(1.23, { place: 'bike', signal: -1, yaw: 1 }) });
for (const bad of [null, {}, [], [1, 2], [1, 99, 0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 1, 1e9, 0, 0, 0, 0, 0, 0, 0, 0], [1, 1, '0', 0, 0, 0, 0, 0, 0, 0, 0], [1, 1, null, 0, 0, 0, 0, 0, 0, 0, 0]]) assert.equal(unpack(bad), null, JSON.stringify(bad));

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
