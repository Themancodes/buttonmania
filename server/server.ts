import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { deadline, tick } from './game.ts';
import { parse } from './messages.ts';
import { Session } from './session.ts';
import { makeName, nameKey } from './words.ts';
import type { ClientMsg, ErrorCode, ServerMsg } from '../shared/types.ts';

const MINUTE = 60_000, MAX_SESSIONS = 2000, SILENCE_MS = 10_000, BEAT_MS = 3000;
type Bye = Extract<ServerMsg, { t: 'bye' }>['reason'];
type Room = { key: string; session: Session; sockets: Map<string, WebSocket>; timer?: NodeJS.Timeout; hostGone?: NodeJS.Timeout };
type Conn = { ws: WebSocket; address: string; room: Room | null; token: string; heard: number; budget: number; filled: number };

/** Allows so many per minute for each address. */
function limiter(max: number) {
  let counts = new Map<string, number>(), since = Date.now();
  const fresh = () => { if (Date.now() - since > MINUTE) { counts = new Map(); since = Date.now(); } };
  return {
    full: (key: string) => { fresh(); return (counts.get(key) ?? 0) >= max; },
    count: (key: string) => { fresh(); counts.set(key, (counts.get(key) ?? 0) + 1); },
  };
}

/** Counts the data sent each day (UTC), because hosts charge for it and may have no spending limit. A restart starts again. */
export function daily(max: number) {
  let day = 0, used = 0;
  const today = (now: number) => { const d = Math.floor(now / 86_400_000); if (d !== day) { day = d; used = 0; } };
  return {
    add(bytes: number, now = Date.now()) { today(now); if (used < max && used + bytes >= max) console.warn('daily data limit reached, no new visitors until tomorrow'); used += bytes; },
    full(now = Date.now()) { today(now); return used >= max; },
  };
}

export async function startServer({ port, publicUrl, webDir, addressHeader, dailyBytes = Infinity, hostGoneMs = 10 * MINUTE }: {
  port: number; publicUrl?: string; webDir?: string; addressHeader?: string; dailyBytes?: number; hostGoneMs?: number;
}) {
  const rooms = new Map<string, Room>(), conns = new Set<Conn>();
  const misses = limiter(30), creations = limiter(30), data = daily(dailyBytes);
  const http = createServer((req, res) => { serve(req, res, data, webDir).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); }); });
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096 });

  const send = (ws: WebSocket, m: ServerMsg) => { if (ws.readyState !== ws.OPEN) return; const text = JSON.stringify(m); data.add(Buffer.byteLength(text)); ws.send(text); };
  const bye = (ws: WebSocket, reason: Bye) => { send(ws, { t: 'bye', reason }); ws.close(); };

  /** Shows everyone the current moment, and wakes up when the next timer is due. */
  function update(room: Room) {
    const now = Date.now();
    tick(room.session.game, now);
    room.session.seq++;
    for (const [token, ws] of room.sockets) { const m = room.session.snapshotFor(token, now); if (m) send(ws, m); }
    clearTimeout(room.timer);
    const at = deadline(room.session.game);
    if (at != null) room.timer = setTimeout(update, Math.max(0, at - now), room);
  }
  function attach(conn: Conn, room: Room, token: string) {
    const old = room.sockets.get(token);
    conn.room = room; conn.token = token;
    room.sockets.set(token, conn.ws);
    if (old && old !== conn.ws) bye(old, 'replaced');
    room.session.setOnline(token, true);
    if (token === room.session.hostToken) clearTimeout(room.hostGone);
    update(room);
  }
  function detach(conn: Conn) {
    conns.delete(conn);
    const { room, token, ws } = conn;
    if (!room || room.sockets.get(token) !== ws) return; // a newer connection took over
    room.sockets.delete(token);
    if (!rooms.has(room.key) || !room.session.isMember(token)) return;
    room.session.setOnline(token, false);
    if (token === room.session.hostToken) room.hostGone = setTimeout(end, hostGoneMs, room);
    update(room);
  }
  function end(room: Room) {
    rooms.delete(room.key);
    clearTimeout(room.timer); clearTimeout(room.hostGone);
    for (const ws of room.sockets.values()) bye(ws, 'ended');
  }

  async function handle(conn: Conn, m: ClientMsg): Promise<ErrorCode | null> {
    const { ws, room, token } = conn;
    if (m.t === 'ping') { send(ws, { t: 'pong' }); return null; }
    if (m.t === 'create') {
      if (room) return 'not-allowed';
      if (data.full()) { bye(ws, 'resting'); return null; }
      if (creations.full(conn.address) || rooms.size >= MAX_SESSIONS) return 'busy';
      creations.count(conn.address);
      const name = makeName(m.lang, key => rooms.has(key));
      if (!name) return 'busy';
      const key = nameKey(name.slug), session = new Session({ ...name, url: `${base}/${name.slug}` }, m);
      const created: Room = { key, session, sockets: new Map() };
      rooms.set(key, created); // before the wait below, so nobody else gets the name
      if (m.password) await session.setPassword(m.password);
      if (ws.readyState !== ws.OPEN || conn.room) { end(created); return null; }
      send(ws, { t: 'welcome', slug: name.slug, token: session.hostToken });
      attach(conn, created, session.hostToken);
      return null;
    }
    if (m.t === 'hello') {
      if (room) return 'not-allowed';
      const found = rooms.get(nameKey(m.slug)), member = !!m.token && !!found?.session.isMember(m.token);
      if (!member && data.full()) { bye(ws, 'resting'); return null; }
      if (!member && misses.full(conn.address)) { bye(ws, 'wait'); return null; }
      if (!found) { misses.count(conn.address); bye(ws, 'not-found'); return null; }
      const entry = await found.session.enter(m, conn.address, Date.now());
      if (ws.readyState !== ws.OPEN || conn.room) return null;
      if (!rooms.has(found.key)) bye(ws, 'ended');
      else if (entry.ok) attach(conn, found, entry.token);
      else send(ws, { t: 'password', token: entry.token, wrong: !!entry.wrong, waitMs: entry.waitMs ?? 0 });
      return null;
    }
    if (!room || !rooms.has(room.key)) return 'not-allowed';
    const { session } = room, isHost = token === session.hostToken, now = Date.now();
    let error: ErrorCode | null = null;
    switch (m.t) {
      case 'join': error = session.join(token, m.name, m.color); break;
      case 'profile': error = session.profile(token, m.name, m.color); break;
      case 'leave':
        if (isHost) return 'not-allowed';
        if (session.isMember(token)) session.remove(session.idOf(token)!, now);
        bye(ws, 'left'); break;
      case 'rename': case 'remove': case 'door': case 'close':
        if (!isHost) return 'not-allowed';
        if (m.t === 'close') { end(room); return null; }
        if (m.t === 'door') session.doorOpen = m.open;
        else if (m.t === 'rename') error = session.rename(m.id, m.name);
        else {
          const gone = session.remove(m.id, now);
          if (!gone) return 'bad-player';
          const socket = room.sockets.get(gone);
          room.sockets.delete(gone);
          if (socket) bye(socket, 'removed');
        }
        break;
      default: error = session.act(token, m, now);
    }
    if (!error) update(room);
    return error;
  }

  wss.on('connection', (ws, req) => {
    const forwarded = addressHeader && req.headers[addressHeader]?.toString();
    const conn: Conn = { ws, address: forwarded || req.socket.remoteAddress || '', room: null, token: '', heard: Date.now(), budget: 100, filled: Date.now() };
    conns.add(conn);
    ws.on('error', () => {}); // a close always follows
    ws.on('close', () => detach(conn));
    ws.on('pong', () => { conn.heard = Date.now(); });
    ws.on('message', (data, binary) => {
      const now = Date.now();
      conn.heard = now;
      conn.budget = Math.min(100, conn.budget + (now - conn.filled) * .04); conn.filled = now; // 40 a second
      if (--conn.budget < 0) { ws.terminate(); return; }
      const m = binary ? null : parse(data.toString());
      if (!m) { send(ws, { t: 'error', code: 'bad-message' }); return; }
      handle(conn, m).then(code => { if (code) send(ws, { t: 'error', code, for: m.t }); }, e => console.error('message failed:', m.t, e));
    });
  });
  const beat = setInterval(() => {
    for (const { ws, heard } of conns) if (Date.now() - heard > SILENCE_MS) ws.terminate(); else ws.ping();
  }, BEAT_MS);

  await new Promise<void>((done, fail) => { http.once('error', fail); http.listen(port, '0.0.0.0', done); });
  const actual = (http.address() as AddressInfo).port;
  const base = (publicUrl ?? `http://localhost:${actual}`).replace(/\/$/, '');
  return {
    port: actual,
    sessions: () => rooms.size,
    async close() {
      clearInterval(beat);
      for (const room of rooms.values()) end(room);
      for (const { ws } of conns) ws.terminate();
      wss.close();
      await new Promise(done => { http.close(done); http.closeAllConnections(); });
    },
  };
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
};
async function serve(req: IncomingMessage, res: ServerResponse, data: ReturnType<typeof daily>, webDir?: string) {
  const fail = (code: number) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(String(code)); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
  let path: string;
  try { path = decodeURIComponent(req.url!.split('?')[0]); } catch { return fail(400); }
  if (path === '/health') { res.end('ok'); return; }
  if (!webDir || path.includes('\0')) return fail(404);
  if (path.startsWith('/assets/') && data.full()) return fail(503); // players already in have these saved, and the first page is tiny
  const root = resolve(webDir), file = extname(path) ? resolve(join(root, path)) : join(root, 'index.html'); // session links open the app
  if (!file.startsWith(root + sep)) return fail(404);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return fail(404);
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': info.size, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  data.add(info.size);
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}
