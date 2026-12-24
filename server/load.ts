// 16 simulated phones per session, all tapping every question, against a real server process.
//   npm run load            speed: from the first tap to the last of 17 screens showing the winner
//   npm run load -- --bad   up to 150 ms delay each way and random drops: everyone must still agree
// This measures the server on one computer. Wi-Fi adds its own time on real phones.
import { spawn } from 'node:child_process';
import { connect } from '../shared/client.ts';
import { DEFAULTS, type ServerMsg, type State } from '../shared/types.ts';

const bad = process.argv.includes('--bad'), SESSIONS = 4, PLAYERS = 16, QUESTIONS = 25, PORT = 3987;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** A connection with a slow, uneven network that still keeps messages in order. */
class Slow extends (WebSocket as any) {
  #out = lane(); #in = lane();
  #handler: ((e: MessageEvent) => void) | null = null;
  send(data: string) { this.#out(() => { if (this.readyState === 1) super.send(data); }); }
  set onmessage(fn: any) {
    this.#handler = fn;
    super.onmessage = fn && ((e: MessageEvent) => this.#in(() => this.#handler?.(e)));
  }
  get onmessage() { return this.#handler as any; }
}
/** Runs jobs up to 150 ms late, always first in, first out: equal timers alone do not promise that. */
function lane() {
  const jobs: (() => void)[] = [];
  let last = 0;
  return (job: () => void) => {
    jobs.push(job); last = Math.max(last, performance.now() + Math.random() * 150);
    setTimeout(() => jobs.shift()!(), last - performance.now());
  };
}

const winners = new Map<string, Set<string>>(), latencies: number[] = [];
let drops = 0;

function phone(first: Parameters<typeof connect>[0]['first'], session: number) {
  let socket: WebSocket | undefined, state: State | null = null, last: ServerMsg | null = null;
  const waiting = new Set<() => void>(), Base: any = bad ? Slow : WebSocket;
  const client = connect({
    url: `ws://127.0.0.1:${PORT}/ws`, first, Socket: class extends Base { constructor(url: string) { super(url); socket = this as any; } } as any,
    onMessage(m) {
      last = m;
      if (m.t === 'bye') throw new Error(`unexpected goodbye: ${m.reason}`);
      if (m.t === 'state') {
        state = m;
        if (m.phase === 'answering') { const key = `${session}:${m.openId}`; winners.set(key, (winners.get(key) ?? new Set()).add(m.buzzer!)); }
      }
      waiting.forEach(f => f());
    },
  });
  const until = (want: () => boolean, what: string) => new Promise<number>((done, fail) => {
    const look = () => { if (want()) { clearTimeout(timer); waiting.delete(look); done(performance.now()); } };
    const timer = setTimeout(() => fail(new Error(`stuck waiting for ${what}: ${JSON.stringify(state ?? last)?.slice(0, 400)}`)), 15_000);
    waiting.add(look); look();
  });
  return { client, until, get state() { return state!; }, get last() { return last; }, drop() { drops++; socket?.close(); } };
}

async function play(n: number) {
  const host = phone({ t: 'create', name: 'Load', password: '', lang: 'en', look: { palette: 'Neon', unique: true }, settings: { ...DEFAULTS, end: 'host', buzzSeconds: 30 } }, n);
  await host.until(() => !!host.state, 'lobby');
  const { slug } = host.state.session;
  const players = await Promise.all(Array.from({ length: PLAYERS }, async (_, i) => {
    const p = phone({ t: 'hello', slug }, n);
    await p.until(() => p.last?.t === 'visitor', 'visitor');
    // a join can be lost with its connection, as on a real phone, where the person would tap again
    const again = setInterval(() => p.client.send({ t: 'join', name: `Player ${i}`, color: i }), 1000);
    p.client.send({ t: 'join', name: `Player ${i}`, color: i });
    await p.until(() => !!p.state, 'joined'); clearInterval(again);
    return p;
  }));
  const all = [host, ...players];
  const ask = async (m: Parameters<typeof host.client.send>[0], done: () => boolean) => { // the host taps until it works
    const again = setInterval(() => host.client.send(m), 700); host.client.send(m);
    await host.until(done, m.t); clearInterval(again);
  };
  await ask({ t: 'start' }, () => host.state.phase === 'ready');
  for (let q = 1; q <= QUESTIONS; q++) {
    await ask({ t: 'open' }, () => host.state.question === q);
    const { openId } = host.state;
    await Promise.all(all.map(p => p.until(() => p.state.openId === openId, 'open')));
    let first = Infinity;
    const seen = Promise.all(all.map(p => p.until(() => p.state.openId === openId && p.state.phase === 'answering', 'the winner')));
    await Promise.all(players.map(async p => {
      await wait(Math.random() * 20);
      first = Math.min(first, performance.now());
      p.client.buzz();
      if (bad && Math.random() < .1) p.drop();
    }));
    latencies.push(Math.max(...await seen) - first);
    const { buzzer } = host.state;
    await ask({ t: 'judge', openId, correct: true }, () => host.state.phase === 'result');
    await Promise.all(all.map(p => p.until(() => p.state.question === q && p.state.phase === 'result' && p.state.winner === buzzer, 'the result')));
    const scores = all.map(p => JSON.stringify(p.state.players.map(o => [o.id, o.score])));
    if (new Set(scores).size !== 1) throw new Error(`screens disagree on the score in question ${q}`);
    await wait(510);
  }
  all.forEach(p => p.client.close());
}

const server = spawn(process.execPath, ['server/main.ts'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
try {
  await new Promise((up, fail) => { server.stdout.once('data', up); server.once('exit', () => fail(new Error('the server did not start'))); });
  const results = await Promise.allSettled(Array.from({ length: SESSIONS }, (_, n) => play(n)));
  const failed = results.filter(r => r.status === 'rejected');
  const sorted = latencies.toSorted((a, b) => a - b), at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]?.toFixed(1);
  const double = [...winners.values()].filter(s => s.size > 1).length;
  console.log(`${bad ? 'bad network' : 'clean'}: ${SESSIONS} sessions at once, ${PLAYERS} players each, ${latencies.length} questions, ${drops} dropped connections`);
  console.log(`first tap to last screen: half under ${at(.5)} ms, 95 of 100 under ${at(.95)} ms, slowest ${at(1)} ms`);
  console.log(`questions with two winners: ${double}`);
  for (const f of failed) console.error('FAILED', (f as PromiseRejectedResult).reason.message);
  if (failed.length || double || latencies.length !== SESSIONS * QUESTIONS || !bad && +at(.95)! >= 100) process.exitCode = 1;
} finally { server.kill(); }
process.exit();
