import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../server/session.ts';
import { parse } from '../server/messages.ts';
import { DEFAULTS, type State, type Visitor } from '../shared/types.ts';

const T = 1_000_000;
async function session(over: { password?: string; unique?: boolean; hostPlays?: boolean } = {}) {
  const s = new Session({ slug: 'cute-squirrel', url: 'http://x/cute-squirrel', words: ['cute', 'squirrel'] }, {
    t: 'create', name: 'Friday trivia', password: over.password ?? '', lang: 'en',
    look: { palette: 'Neon', unique: !!over.unique }, settings: { ...DEFAULTS, hostPlays: !!over.hostPlays },
  });
  if (over.password) await s.setPassword(over.password);
  return s;
}
const enter = async (s: Session, password?: string, token?: string, ip = '1.1.1.1', now = T) => s.enter({ token, password }, ip, now);
async function join(s: Session, name: string, color = 0) {
  const { token } = await enter(s);
  return { token, error: s.join(token, name, color) };
}
const state = (s: Session, token: string) => s.snapshotFor(token, T) as State;

test('shared colors: the second person to take one is told, and visitors see it as taken', async () => {
  const s = await session();
  const visitor = (await enter(s)).token;
  assert.equal((await join(s, 'Ana', 7)).error, null);
  assert.equal((await join(s, 'Leo', 7)).error, 'color-taken');
  assert.deepEqual((s.snapshotFor(visitor, T) as Visitor).taken, [{ color: 7, name: 'Ana' }]);
});
test('unique colors: everyone can have the same one, in their own version', async () => {
  const s = await session({ unique: true });
  const tokens = [];
  for (let i = 0; i < 16; i++) { const p = await join(s, `P${i}`, 7); assert.equal(p.error, null); tokens.push(p.token); }
  assert.equal(new Set(state(s, tokens[0]).players.filter(p => p.plays).map(p => p.version)).size, 16);
});
test('a visitor keeps the shades they were shown when they join', async () => {
  const s = await session({ unique: true });
  const a = (await enter(s)).token, b = (await enter(s)).token;
  const shown = (s.snapshotFor(b, T) as Visitor).version;
  assert.notEqual(shown, (s.snapshotFor(a, T) as Visitor).version);
  s.join(b, 'Leo', 1);
  assert.equal(state(s, b).players.at(-1)!.version, shown);
});
test('names are trimmed, 1 to 20 characters and unique ignoring capitals', async () => {
  const s = await session();
  const ana = await join(s, '  Ana  Ruiz ', 0);
  assert.equal(state(s, ana.token).players.at(-1)!.name, 'Ana Ruiz');
  assert.equal((await join(s, 'ana ruiz', 1)).error, 'name-taken');
  assert.equal((await join(s, '   ', 1)).error, 'bad-name');
  assert.equal((await join(s, 'x'.repeat(21), 1)).error, 'bad-name');
  assert.equal((await join(s, '🦊'.repeat(20), 1)).error, null);
});
test('16 players at most, and the host counts when playing', async () => {
  const s = await session({ unique: true });
  for (let i = 0; i < 16; i++) assert.equal((await join(s, `P${i}`)).error, null);
  assert.equal((await join(s, 'Late')).error, 'full');
  assert.equal(s.act(s.hostToken, { t: 'settings', settings: { ...DEFAULTS, hostPlays: true } }, T), 'full');
});
test('joining twice with the same token is the same person', async () => {
  const s = await session(), ana = await join(s, 'Ana');
  assert.equal(s.join(ana.token, 'Ana', 0), null);
  assert.equal(state(s, ana.token).players.length, 2);
});
test('a closed door stops new people, not returning ones', async () => {
  const s = await session(), ana = await join(s, 'Ana');
  s.doorOpen = false;
  assert.equal((await join(s, 'Leo', 1)).error, 'closed');
  assert.deepEqual(await enter(s, undefined, ana.token), { token: ana.token, ok: true });
});
test('a host who plays needs a name and color before starting', async () => {
  const s = await session({ hostPlays: true });
  await join(s, 'Ana', 0); await join(s, 'Leo', 1);
  assert.equal(s.act(s.hostToken, { t: 'start' }, T), 'need-profile');
  assert.equal(s.profile(s.hostToken, 'Marco', 0), 'color-taken');
  assert.equal(s.profile(s.hostToken, 'Marco', 2), null);
  assert.equal(s.act(s.hostToken, { t: 'start' }, T), null);
});
test('the host renames and removes players', async () => {
  const s = await session(), ana = await join(s, 'Ana', 0), leo = await join(s, 'Leo', 1);
  const id = state(s, ana.token).you;
  assert.equal(s.rename(id, 'leo'), 'name-taken');
  assert.equal(s.rename(id, 'Anita'), null);
  assert.equal(s.remove(id, T), ana.token);
  assert.equal(s.remove(state(s, leo.token).host, T), null);
  assert.deepEqual(state(s, leo.token).players.map(p => p.name), ['', 'Leo']);
});

// --- password
test('five wrong passwords block that device for a minute, not the friends on the same Wi-Fi', async () => {
  const s = await session({ password: 'pizza' });
  const first = await enter(s);
  assert.deepEqual([first.ok, first.wrong], [false, false]);
  for (let i = 0; i < 4; i++) assert.deepEqual(await enter(s, 'nope', first.token), { token: first.token, ok: false, wrong: true, waitMs: 0 });
  assert.equal((await enter(s, 'nope', first.token)).waitMs, 60_000);
  assert.equal((await enter(s, 'pizza', first.token)).ok, false);
  assert.equal((await enter(s, 'pizza')).ok, true);
  assert.equal((await enter(s, 'pizza', first.token, '1.1.1.1', T + 60_000)).ok, true);
});
test('nobody gets in while the password is still being prepared', async () => {
  const s = new Session({ slug: 'a-b', url: '', words: [] }, { t: 'create', name: 'x', password: 'pizza', lang: 'en', look: { palette: 'Neon', unique: false }, settings: DEFAULTS });
  assert.equal((await enter(s)).ok, false);
  assert.equal((await enter(s, 'pizza')).ok, false);
});
test('an address that keeps guessing with new devices is blocked too', async () => {
  const s = await session({ password: 'pizza' });
  for (let i = 0; i < 30; i++) await enter(s, 'nope');
  assert.equal((await enter(s, 'pizza')).ok, false);
  assert.equal((await enter(s, 'pizza', undefined, '2.2.2.2')).ok, true);
});
test('you cannot join without the password, and you type it only once', async () => {
  const s = await session({ password: 'pizza' });
  const out = await enter(s);
  assert.equal(s.join(out.token, 'Ana', 0), 'not-allowed');
  const { token } = await enter(s, 'pizza');
  assert.equal((await enter(s, undefined, token)).ok, true);
});
test('no message carries anyone else\'s token or the password', async () => {
  const s = await session({ password: 'pizza' });
  const people = [];
  for (const [i, name] of ['Ana', 'Leo'].entries()) { const { token } = await enter(s, 'pizza'); s.join(token, name, i); people.push(token); }
  const visitor = (await enter(s, 'pizza')).token, all = [s.hostToken, ...people, visitor];
  for (const token of all) {
    const text = JSON.stringify(s.snapshotFor(token, T));
    for (const other of all) if (other !== token) assert.ok(!text.includes(other));
    assert.doesNotMatch(text, /pizza|hash|salt/);
  }
});
test('a state shows the time left, not a clock time', async () => {
  const s = await session(), ana = await join(s, 'Ana');
  s.act(s.hostToken, { t: 'start' }, T); s.act(s.hostToken, { t: 'open' }, T);
  const view = s.snapshotFor(ana.token, T + 4000) as State;
  assert.deepEqual([view.msLeft, view.msTotal, view.canBuzz], [11_000, 15_000, true]);
});

// --- messages from outside
test('anything malformed is refused', () => {
  const bad = ['', '{', '[]', 'null', '7', '{"t":"nope"}', '{"t":"buzz"}', '{"t":"buzz","openId":"1"}', '{"t":"join","name":"A","color":16}',
    '{"t":"join","name":"A","color":1.5}', '{"t":"join","name":7,"color":1}', '{"t":"judge","openId":1}', '{"t":"open","picked":"a"}', '{"t":"__proto__"}', '{"t":"constructor"}',
    JSON.stringify({ t: 'settings', settings: { ...DEFAULTS, buzzSeconds: 0 } }), JSON.stringify({ t: 'settings', settings: { ...DEFAULTS, endAt: 1e9 } }), JSON.stringify({ t: 'settings', settings: { ...DEFAULTS, mode: 'x' } })];
  for (const text of bad) assert.equal(parse(text), null, text);
});
test('good messages pass and unknown extras are dropped', () => {
  assert.deepEqual(parse('{"t":"buzz","openId":3,"extra":1}'), { t: 'buzz', openId: 3 });
  assert.deepEqual(parse('{"t":"open"}'), { t: 'open' });
  assert.deepEqual(parse(JSON.stringify({ t: 'settings', settings: { ...DEFAULTS, evil: 1 } })), { t: 'settings', settings: DEFAULTS });
});
