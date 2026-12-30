// Playing together: a room for two players with the same invite link. It passes messages from one to the other as they
// are, and keeps nothing. One Cloudflare Durable Object per room; it sleeps while nobody sends.
const MAX_PLAYERS = 2, MAX_LENGTH = 300, MAX_PER_SECOND = 40;
const SILENT = 90_000; // a player not heard for this long (a phone that lost its connection) gives up the place
/** The code in the invite link, made by the game (src/net/together.ts). Long enough that nobody guesses one. */
export const ROOM_CODE = /^[a-z2-9]{12}$/;

export class Room {
  constructor(ctx) {
    this.ctx = ctx;
    this.sent = new WeakMap(); // how much each player sent in the current second
    ctx.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair('ping', 'pong')); // answered without waking the room
  }

  async fetch(request) {
    const now = Date.now(), me = new URL(request.url).searchParams.get('me')?.slice(0, 20) || null;
    const { 0: client, 1: server } = new WebSocketPair();
    let here = this.open();
    const old = me && here.find((ws) => ws.deserializeAttachment()?.me === me);
    if (old) { // the same game again, after its connection broke off
      old.serializeAttachment(null);
      old.close(4002, 'replaced');
      here = here.filter((ws) => ws !== old);
    }
    if (here.length >= MAX_PLAYERS) {
      for (const ws of here.filter((w) => now - this.heard(w) > SILENT)) ws.close(4001, 'silent');
      here = here.filter((w) => now - this.heard(w) <= SILENT);
    }
    this.ctx.acceptWebSocket(server);
    if (here.length >= MAX_PLAYERS) {
      server.send('{"n":0}'); // no place: the reason in a close arrives late or not at all
      server.close(4003, 'full');
    } else {
      server.serializeAttachment({ at: now, me });
      for (const ws of [...here, server]) ws.send(`{"n":${here.length + 1}}`);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_LENGTH || message[0] !== '[') return ws.close(1008, 'not a game message');
    const second = Math.floor(Date.now() / 1000), sent = this.sent.get(ws);
    if (sent?.second === second) {
      if (++sent.n > MAX_PER_SECOND) return;
    } else this.sent.set(ws, { second, n: 1 });
    for (const other of this.open(ws)) other.send(message);
  }

  webSocketClose(ws) {
    try { ws.close(1000); } catch { /* closed already */ } // completes it, or their game waits and does not reconnect
    if (!ws.deserializeAttachment()) return; // was turned away, never played
    const others = this.open(ws);
    for (const other of others) other.send(`{"n":${others.length}}`);
  }

  webSocketError(ws) { this.webSocketClose(ws); }

  open(except) { return this.ctx.getWebSockets().filter((ws) => ws !== except && ws.readyState === 1); }
  heard(ws) { return Math.max(ws.deserializeAttachment()?.at ?? 0, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0); }
}
