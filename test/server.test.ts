import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { WebSocket as Raw } from 'ws';
import { daily, startServer } from '../server/server.ts';
import { connect, type Client } from '../shared/client.ts';
import { DEFAULTS, type ClientMsg, type ServerMsg, type State } from '../shared/types.ts';

const dir = mkdtempSync(path(tmpdir(), 'bm-'));
mkdirSync(path(dir, 'web/assets'), { recursive: true });
writeFileSync(path(dir, 'secret.txt'), 'secret');
writeFileSync(path(dir, 'web/index.html'), '<title>ButtonMania</title>');
writeFileSync(path(dir, 'web/assets/a.js'), 'let a');
writeFileSync(path(dir, 'web/assets/big.js'), 'x'.repeat(50_000));
const server = await startServer({ port: 0, webDir: path(dir, 'web'), hostGoneMs: 400 });
const url = `ws://127.0.0.1:${server.port}/ws`;
const clients: Client[] = [];
after(async () => { clients.forEach(c => c.close()); await server.close(); });

/** A device that remembers everything it was sent and can wait for something. */
function device(first: Parameters<typeof connect>[0]['first'], to = url) {
  const log: ServerMsg[] = [], waiting = new Set<() => void>();
  let socket: WebSocket;
  class Tracked extends WebSocket { constructor(to: string) { super(to); socket = this; } }
  const client = connect({ url: to, first, Socket: Tracked, onMessage: m => { log.push(m); waiting.forEach(f => f()); } });
  clients.push(client);
  const until = <T extends ServerMsg = State>(want: (m: ServerMsg) => boolean, ms = 3000) => new Promise<T>((resolve, reject) => {
    const from = Math.max(0, log.length - 1);
    const look = () => { const hit = log.slice(from).find(want); if (hit) { waiting.delete(look); clearTimeout(timer); resolve(hit as T); } };
    const timer = setTimeout(() => { waiting.delete(look); reject(new Error(`waited ${ms} ms, last: ${JSON.stringify(log.at(-1))?.slice(0, 300)}`)); }, ms);
    waiting.add(look); look();
  });
  return { client, log, until, drop: () => socket.close(), phase: (p: string) => until(m => m.t === 'state' && m.phase === p) };
}
async function night(names = ['Ana', 'Leo']) {
  const host = device({ t: 'create', name: 'Friday', password: '', lang: 'en', look: { palette: 'Neon', unique: false }, settings: DEFAULTS });
  const { session: { slug } } = await host.phase('lobby');
  const players: ReturnType<typeof device>[] = [];
  for (const [color, name] of names.entries()) {
    const d = device({ t: 'hello', slug });
    await d.until(m => m.t === 'visitor');
    d.client.send({ t: 'join', name, color });
    await d.phase('lobby');
    players.push(d);
  }
  const begin = async () => {
    host.client.send({ t: 'start' }); await host.phase('ready');
    host.client.send({ t: 'open' }); await Promise.all([host, ...players].map(d => d.phase('open')));
  };
  return { slug, host, players, begin };
}

test('a whole question: everyone sees the same winner and the point', async () => {
  const { host, players: [ana, leo], begin } = await night(); await begin();
  leo.client.buzz(); ana.client.buzz();
  const seen = await Promise.all([host, ana, leo].map(d => d.phase('answering')));
  assert.equal(new Set(seen.map(s => s.buzzer)).size, 1);
  host.client.send({ t: 'judge', openId: seen[0].openId, correct: true });
  const done = await Promise.all([host, ana, leo].map(d => d.phase('result')));
  for (const s of done) assert.deepEqual([s.winner, s.players.find(p => p.id === s.winner)!.score], [seen[0].buzzer, 1]);
});
test('a dropped player is back within 2 seconds with name, color and score', async () => {
  const { host, players: [ana, leo], begin } = await night(); await begin();
  ana.client.buzz(); const { openId } = await host.phase('answering');
  host.client.send({ t: 'judge', openId, correct: true }); await host.phase('result');
  const gone = leo.until(m => m.t === 'state' && m.players.some(p => p.name === 'Ana' && !p.online));
  ana.drop();
  const at = performance.now(); await gone;
  const back = await leo.until(m => m.t === 'state' && m.players.some(p => p.name === 'Ana' && p.online));
  assert.ok(performance.now() - at < 2000);
  const { color, score } = back.players.find(p => p.name === 'Ana')!;
  assert.deepEqual([color, score, back.players.length], [0, 1, 3]);
});
test('a buzz made while the connection is down is delivered when it returns', async () => {
  const { host, players: [ana], begin } = await night(); await begin();
  ana.drop(); ana.client.buzz();
  const s = await host.phase('answering');
  assert.equal(s.players.find(p => p.id === s.buzzer)!.name, 'Ana');
});
test('the same player in a second tab: the newest wins and they never show as gone', async () => {
  const { slug, host, players: [ana] } = await night();
  const token = ana.client.token!, before = host.log.length;
  const second = device({ t: 'hello', slug, token });
  await second.phase('lobby');
  assert.equal((await ana.until<Extract<ServerMsg, { t: 'bye' }>>(m => m.t === 'bye')).reason, 'replaced');
  await new Promise(r => setTimeout(r, 300));
  for (const m of host.log.slice(before)) if (m.t === 'state') assert.ok(m.players.every(p => p.online));
});
test('someone taking a color shows up for whoever is still choosing', async () => {
  const { slug, players: [ana] } = await night(['Ana']);
  const d = device({ t: 'hello', slug });
  await d.until(m => m.t === 'visitor');
  ana.client.send({ t: 'profile', name: 'Ana', color: 9 });
  await d.until(m => m.t === 'visitor' && m.taken[0].color === 9);
});
test('someone who leaves is not told they were removed', async () => {
  const { players: [ana] } = await night();
  ana.client.send({ t: 'leave' });
  await ana.until(m => m.t === 'bye' && m.reason === 'left');
});
test('a removed player is told and cannot come back as the same person', async () => {
  const { slug, host, players: [ana] } = await night(), token = ana.client.token!;
  const { players } = host.log.at(-1) as State;
  host.client.send({ t: 'remove', id: players.find(p => p.name === 'Ana')!.id });
  await ana.until(m => m.t === 'bye' && m.reason === 'removed');
  await device({ t: 'hello', slug, token }).until(m => m.t === 'visitor');
});
test('players cannot rename, remove or close', async () => {
  const { host, players: [ana] } = await night();
  for (const m of [{ t: 'remove', id: 'p1' }, { t: 'rename', id: 'p1', name: 'x' }, { t: 'door', open: false }, { t: 'close' }] as ClientMsg[]) {
    ana.client.send(m); await ana.until(e => e.t === 'error' && e.code === 'not-allowed' && e.for === m.t);
  }
  assert.equal((host.log.at(-1) as State).session.doorOpen, true);
});
test('garbage and oversized messages do not disturb the game', async () => {
  const { host, players: [ana], begin } = await night();
  const raw = new Raw(url); await new Promise(r => raw.on('open', r));
  raw.on('error', () => {});
  const closed = new Promise<number>(r => raw.on('close', r));
  for (const bad of ['{', 'null', '{"t":"buzz","openId":1}', '{"t":"state"}', Buffer.from([1, 2, 3])]) raw.send(bad);
  raw.send('x'.repeat(5000));
  assert.equal(await closed, 1009);
  await begin(); ana.client.buzz();
  await host.phase('answering');
});
test('a flood of messages closes only that connection', async () => {
  const raw = new Raw(url); await new Promise(r => raw.on('open', r));
  raw.on('error', () => {});
  const closed = new Promise(r => raw.on('close', r));
  for (let i = 0; i < 500; i++) raw.send('{"t":"ping"}');
  // macOS sometimes loses the notice that the other side hung up, the next message finds out. The app sends one every 2 seconds.
  const beat = setInterval(() => raw.send('{"t":"ping"}', () => {}), 50);
  await closed; clearInterval(beat);
  const d = device({ t: 'hello', slug: 'no-such' });
  assert.equal((await d.until<Extract<ServerMsg, { t: 'bye' }>>(m => m.t === 'bye')).reason, 'not-found');
});
test('the host gone for too long ends the session', async () => {
  const { host, players: [ana] } = await night();
  host.client.close();
  await ana.until(m => m.t === 'bye' && m.reason === 'ended');
});
test('the host coming back in time keeps it', async () => {
  const { host, players: [ana] } = await night();
  host.drop();
  await new Promise(r => setTimeout(r, 700));
  assert.equal(ana.log.some(m => m.t === 'bye'), false);
});
test('serves the app for session links, and nothing outside the web folder', async () => {
  const get = (p: string) => new Promise<[number, string]>(r => request({ port: server.port, path: p }, res => { let t = ''; res.on('data', d => t += d).on('end', () => r([res.statusCode!, t])); }).end());
  assert.match((await get('/cute-squirrel'))[1], /ButtonMania/);
  assert.deepEqual(await get('/assets/a.js'), [200, 'let a']);
  assert.equal((await get('/assets/none.js'))[0], 404);
  for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/assets/%2e%2e%2f%2e%2e%2fsecret.txt', '/%', '/%00'])
    assert.doesNotMatch((await get(p))[1], /^secret/, p);
});
test('two creates at once on one connection leave only one session', async () => {
  const before = server.sessions(), raw = new Raw(url); await new Promise(r => raw.on('open', r));
  const create = JSON.stringify({ t: 'create', name: 'x', password: 'pizza', lang: 'en', look: { palette: 'Neon', unique: false }, settings: DEFAULTS });
  raw.send(create); raw.send(create);
  await new Promise(r => setTimeout(r, 300));
  assert.equal(server.sessions(), before + 1);
  raw.terminate();
});
test('behind a proxy one person guessing names does not block the others', async () => {
  const hosted = await startServer({ port: 0, addressHeader: 'fly-client-ip' });
  const guess = (from: string) => new Promise<string>((done, fail) => {
    // the last forwarded address is the host's own and the same for everyone
    const raw = new Raw(`ws://127.0.0.1:${hosted.port}/ws`, { headers: { 'fly-client-ip': from, 'x-forwarded-for': `${from}, 66.241.1.1` } });
    raw.on('error', fail);
    raw.on('open', () => raw.send('{"t":"hello","slug":"no-such"}'));
    raw.on('message', m => { raw.terminate(); done(JSON.parse(String(m)).reason); });
  });
  try {
    for (let i = 0; i < 30; i++) assert.equal(await guess('10.0.0.1'), 'not-found');
    assert.equal(await guess('10.0.0.1'), 'wait');
    assert.equal(await guess('10.0.0.2'), 'not-found');
  } finally { await hosted.close(); }
});
test('the daily data limit starts again the next day', () => {
  const day = 86_400_000, d = daily(100);
  d.add(99, day); assert.equal(d.full(day), false);
  d.add(1, day + 5); assert.equal(d.full(day + 5), true);
  assert.equal(d.full(2 * day), false);
  d.add(1, 2 * day); assert.equal(d.full(2 * day), false);
});
test('over the daily data limit nobody new gets in, but a running game goes on', async () => {
  const small = await startServer({ port: 0, webDir: path(dir, 'web'), dailyBytes: 50_000 }), to = `ws://127.0.0.1:${small.port}/ws`;
  const get = async (p: string) => (await fetch(`http://127.0.0.1:${small.port}${p}`)).status;
  const create = { t: 'create', name: 'x', password: '', lang: 'en', look: { palette: 'Neon', unique: false }, settings: DEFAULTS } as const;
  const resting = (first: Parameters<typeof device>[0]) => device(first, to).until(m => m.t === 'bye' && m.reason === 'resting');
  try {
    const host = device(create, to), { session: { slug } } = await host.phase('lobby');
    const ana = device({ t: 'hello', slug }, to); await ana.until(m => m.t === 'visitor');
    ana.client.send({ t: 'join', name: 'Ana', color: 1 }); await ana.phase('lobby');
    assert.deepEqual([await get('/assets/big.js'), await get('/assets/big.js')], [200, 503]);
    assert.equal(await get('/'), 200, 'the small first page still opens, so a player who refreshes gets back in');
    await Promise.all([resting({ t: 'hello', slug }), resting(create)]);
    const back = host.until(m => m.t === 'state' && m.players.some(p => p.name === 'Ana' && !p.online));
    ana.drop(); await back;
    await host.until(m => m.t === 'state' && m.players.some(p => p.name === 'Ana' && p.online));
    host.client.send({ t: 'start' }); await host.phase('ready');
    host.client.send({ t: 'open' }); await ana.phase('open');
    ana.client.buzz(); await host.phase('answering');
  } finally { await small.close(); }
});
test('guessing names is slowed down', async () => { // last: it blocks this address
  let reason = '';
  for (let i = 0; i < 40 && reason !== 'wait'; i++)
    reason = (await device({ t: 'hello', slug: `no-such-${i}` }).until<Extract<ServerMsg, { t: 'bye' }>>(m => m.t === 'bye')).reason;
  assert.equal(reason, 'wait');
});
