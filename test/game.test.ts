import test from 'node:test';
import assert from 'node:assert/strict';
import { act, addPlayer, canBuzz, canNext, deadline, judgeOf, leaders, newGame, removePlayer, scoreOf, sideOf, tick, type Game } from '../server/game.ts';
import { DEFAULTS, type Action, type Settings } from '../shared/types.ts';

const T = 1_000_000;
/** A game with a host and players a, b, c... already in Ready. */
function game(count = 3, settings: Partial<Settings> = {}, start = true) {
  const g = newGame('host', { ...DEFAULTS, ...settings });
  for (let i = 0; i < count; i++) addPlayer(g, 'abcdefghijklmnop'[i]);
  if (g.settings.mode === 'teams') ok(g, 'host', { t: 'shuffle', teams: 2 });
  if (start) ok(g, 'host', { t: 'start' });
  return g;
}
const ok = (g: Game, by: string, action: Action, now = T) => assert.equal(act(g, by, action, now), null, `${by} ${action.t}`);
const no = (g: Game, by: string, action: Action, code: string, now = T) => assert.equal(act(g, by, action, now), code);
const open = (g: Game, now = T) => ok(g, 'host', { t: 'open' }, now);
const buzz = (g: Game, by: string, now = T) => act(g, by, { t: 'buzz', openId: g.openId }, now);
const judge = (g: Game, correct: boolean, now = T) => ok(g, judgeOf(g)!, { t: 'judge', openId: g.openId, correct }, now);
/** One whole question won by a player, ending in Ready (or Over). */
const win = (g: Game, by: string) => { open(g); assert.equal(buzz(g, by), null); judge(g, true); tick(g, T + 3000); };

// --- buzzing
test('first buzz wins and the second is refused', () => {
  const g = game(); open(g);
  assert.equal(buzz(g, 'b'), null);
  assert.equal(buzz(g, 'a'), 'late');
  assert.deepEqual([g.phase, g.buzzer], ['answering', 'b']);
});
test('sending the winning buzz again changes nothing', () => {
  const g = game(); open(g); buzz(g, 'b');
  assert.equal(buzz(g, 'b'), null);
  assert.equal(g.buzzer, 'b');
});
test('a buzz before opening does nothing', () => {
  const g = game();
  assert.equal(buzz(g, 'a'), 'late');
  assert.equal(g.phase, 'ready');
});
test('a late buzz from before a reopen does not count', () => {
  const g = game(); open(g);
  const old = g.openId;
  buzz(g, 'a'); judge(g, false);
  no(g, 'b', { t: 'buzz', openId: old }, 'late');
  assert.equal(g.phase, 'open');
});
test('a host who does not play cannot buzz, and strangers cannot either', () => {
  const g = game(); open(g);
  assert.equal(buzz(g, 'host'), 'locked');
  assert.equal(buzz(g, 'nobody'), 'locked');
});

// --- time
test('nobody buzzes in 15 s: result, no points, then ready 3 s later', () => {
  const g = game(); open(g);
  assert.equal(deadline(g), T + 15_000);
  assert.equal(tick(g, T + 14_999), false);
  assert.equal(tick(g, T + 15_000), true);
  assert.deepEqual([g.phase, g.result, g.scores], ['result', null, {}]);
  assert.equal(deadline(g), T + 18_000);
  tick(g, T + 18_000);
  assert.equal(g.phase, 'ready');
  assert.equal(deadline(g), null);
});
test('a buzz after time ran out is late even when the timer has not fired yet', () => {
  const g = game(); open(g);
  assert.equal(buzz(g, 'a', T + 15_000), 'late');
  assert.equal(g.phase, 'result');
});
test('30 s to answer, and the judge can still decide after that', () => {
  const g = game(); open(g); buzz(g, 'a');
  tick(g, T + 29_999); assert.equal(g.timeUp, false);
  tick(g, T + 30_000); assert.equal(g.timeUp, true);
  assert.equal(g.phase, 'answering');
  judge(g, true, T + 31_000);
  assert.equal(scoreOf(g, 'a'), 1);
});
test('the next question opens during the result, but not in its first half second', () => {
  const g = game(); open(g); buzz(g, 'a'); judge(g, true);
  no(g, 'host', { t: 'open' }, 'not-now', T + 499);
  open(g, T + 500);
  assert.deepEqual([g.phase, g.question], ['open', 2]);
});

// --- wrong answers
test('wrong reopens for everyone else with fresh time', () => {
  const g = game(); open(g); buzz(g, 'a'); judge(g, false, T + 5000);
  assert.deepEqual([g.phase, g.reopened, deadline(g)], ['open', true, T + 20_000]);
  assert.equal(canBuzz(g, 'a'), false);
  assert.equal(buzz(g, 'b', T + 5001), null);
});
test('a second tap on Wrong does not judge the next person', () => {
  const g = game(); open(g); buzz(g, 'a');
  const old = g.openId;
  judge(g, false); buzz(g, 'b');
  no(g, 'host', { t: 'judge', openId: old, correct: false }, 'late');
  assert.equal(g.buzzer, 'b');
});
test('when everyone has missed the question ends at once', () => {
  const g = game(2); open(g); buzz(g, 'a'); judge(g, false); buzz(g, 'b'); judge(g, false);
  assert.equal(g.phase, 'result');
});
test('wrong can end the question, or let the host choose', () => {
  const end = game(3, { afterWrong: 'end' }); open(end); buzz(end, 'a'); judge(end, false);
  assert.equal(end.phase, 'result');
  for (const reopen of [true, false]) {
    const g = game(3, { afterWrong: 'ask' }); open(g); buzz(g, 'a'); judge(g, false);
    assert.equal(g.phase, 'decide');
    ok(g, 'host', { t: 'decide', reopen });
    assert.equal(g.phase, reopen ? 'open' : 'result');
  }
});
test('a wrong answer costs a point only when that is set, and can go below zero', () => {
  const free = game(); open(free); buzz(free, 'a'); judge(free, false);
  assert.equal(scoreOf(free, 'a'), 0);
  const g = game(3, { wrong: 'minus' }); open(g); buzz(g, 'a'); judge(g, false);
  assert.equal(scoreOf(g, 'a'), -1);
});

// --- host plays, referee
test('the referee judges the host, the host judges everyone else', () => {
  const g = game(2, { hostPlays: true });
  assert.equal(g.referee, 'a');
  open(g);
  assert.equal(buzz(g, 'a'), 'locked');
  buzz(g, 'host');
  assert.equal(judgeOf(g), 'a');
  no(g, 'host', { t: 'judge', openId: g.openId, correct: true }, 'not-judge');
  judge(g, false); buzz(g, 'b');
  assert.equal(judgeOf(g), 'host');
});
test('the referee rotates evenly, or stays when fixed', () => {
  const g = game(3, { hostPlays: true, end: 'host' }), seen = [];
  for (let i = 0; i < 6; i++) { seen.push(g.referee); win(g, 'host'); }
  assert.deepEqual(seen, ['a', 'b', 'c', 'a', 'b', 'c']);
  const f = game(3, { hostPlays: true, referee: 'fixed', end: 'host' });
  ok(f, 'host', { t: 'referee', player: 'b' });
  for (let i = 0; i < 3; i++) { assert.equal(f.referee, 'b'); win(f, 'host'); }
});
test('an offline player is not made referee', () => {
  const g = game(3, { hostPlays: true });
  g.players.find(p => p.id === 'a')!.online = false;
  open(g);
  assert.equal(g.referee, 'b');
});
test('a playing host needs a referee and an opponent', () => {
  const g = game(1, { hostPlays: true }, false);
  no(g, 'host', { t: 'start' }, 'need-players');
});
test('the referee leaves mid-answer: the host picks another, never themselves', () => {
  const g = game(3, { hostPlays: true }); open(g); buzz(g, 'host');
  removePlayer(g, 'a', T);
  assert.equal(judgeOf(g), null);
  no(g, 'host', { t: 'referee', player: 'host' }, 'bad-player');
  ok(g, 'host', { t: 'referee', player: 'c' });
  assert.equal(judgeOf(g), 'c');
});
test('in teams the referee comes from another team and judges the whole host team', () => {
  const g = game(5, { mode: 'teams', hostPlays: true });
  assert.notEqual(sideOf(g, g.referee!), sideOf(g, 'host'));
  const mate = g.players.find(p => p.id !== 'host' && sideOf(g, p.id) === sideOf(g, 'host'))!.id;
  open(g); assert.equal(buzz(g, mate), null);
  assert.equal(judgeOf(g), g.referee);
});

// --- people leaving
test('the answering player leaves: the question reopens without a penalty', () => {
  const g = game(3, { wrong: 'minus' }); open(g); buzz(g, 'a');
  removePlayer(g, 'a', T);
  assert.deepEqual([g.phase, g.buzzer], ['open', null]);
  assert.equal(buzz(g, 'b'), null);
});
test('the last person who could buzz leaves: the question ends', () => {
  const g = game(2); open(g); buzz(g, 'a'); judge(g, false);
  removePlayer(g, 'b', T);
  assert.equal(g.phase, 'result');
});

// --- teams
test('a random split differs by at most one', () => {
  const g = game(7, { mode: 'teams' });
  const sizes = [0, 1].map(t => g.players.filter(p => p.team === t).length).sort();
  assert.deepEqual(sizes, [3, 4]);
  assert.ok(g.teams.every((t, i) => g.players.some(p => p.id === t.captain && p.team === i)));
});
test('captains pick in turns until everyone has a team', () => {
  const g = game(5, { mode: 'free' }, false);
  ok(g, 'host', { t: 'settings', settings: { ...DEFAULTS, mode: 'teams' } });
  ok(g, 'host', { t: 'draft', captains: ['a', 'b'] });
  no(g, 'host', { t: 'start' }, 'need-teams');
  no(g, 'b', { t: 'pick', player: 'c' }, 'not-allowed');
  ok(g, 'a', { t: 'pick', player: 'c' });
  no(g, 'b', { t: 'pick', player: 'c' }, 'bad-player');
  ok(g, 'b', { t: 'pick', player: 'd' });
  ok(g, 'host', { t: 'pick', player: 'e' });
  assert.deepEqual(g.players.filter(p => p.id !== 'host').map(p => p.team), [0, 1, 0, 1, 0]);
  assert.equal(g.draft, null);
  ok(g, 'host', { t: 'start' });
});
test('a team shares its points and its lockout, and a late player joins the smallest team', () => {
  const g = game(3, { mode: 'teams', wrong: 'minus' });
  const big = [0, 1].find(t => g.players.filter(p => p.team === t).length === 2)!;
  const [x, y] = g.players.filter(p => p.team === big).map(p => p.id);
  open(g); buzz(g, x); judge(g, false);
  assert.equal(canBuzz(g, y), false);
  assert.equal(scoreOf(g, y), -1);
  addPlayer(g, 'late');
  assert.equal(g.players.at(-1)!.team, 1 - big);
});
test('only the host or its captain names a team', () => {
  const g = game(4, { mode: 'teams' });
  const captain = g.teams[0].captain!, other = g.teams[1].captain!;
  ok(g, captain, { t: 'teamName', team: 0, name: 'Foxes' });
  no(g, other, { t: 'teamName', team: 0, name: 'Nope' }, 'not-allowed');
  assert.equal(g.teams[0].name, 'Foxes');
});

// --- custom
test('custom: only the picked players can buzz, two at least', () => {
  const g = game(3, { mode: 'custom' });
  no(g, 'host', { t: 'open' }, 'need-players');
  no(g, 'host', { t: 'open', picked: ['a', 'a'] }, 'need-players');
  no(g, 'host', { t: 'open', picked: ['a', 'zz'] }, 'need-players');
  ok(g, 'host', { t: 'open', picked: ['a', 'c'] });
  assert.equal(buzz(g, 'b'), 'locked');
  assert.equal(buzz(g, 'c'), null);
});
test('custom with a playing host: someone who was not picked is the referee', () => {
  const g = game(3, { mode: 'custom', hostPlays: true });
  ok(g, 'host', { t: 'open', picked: ['host', 'a'] });
  assert.equal(g.referee, 'b');
  const all = game(2, { mode: 'custom', hostPlays: true });
  no(all, 'host', { t: 'open', picked: ['host', 'a', 'b'] }, 'need-referee');
});

// --- the end
test('first to N ends the game after the result', () => {
  const g = game(2, { endAt: 2 });
  win(g, 'a'); assert.equal(g.phase, 'ready');
  open(g); buzz(g, 'a'); judge(g, true);
  no(g, 'host', { t: 'open' }, 'not-now', T + 1000);
  tick(g, T + 3000);
  assert.equal(g.phase, 'over');
  assert.deepEqual(leaders(g), ['a']);
});
test('after N questions a tie can have an extra question for the tied players only', () => {
  const g = game(3, { end: 'rounds', endAt: 2 });
  win(g, 'a'); win(g, 'b');
  assert.equal(g.phase, 'over');
  assert.deepEqual(leaders(g), ['a', 'b']);
  ok(g, 'host', { t: 'tiebreak' }); open(g);
  assert.equal(buzz(g, 'c'), 'locked');
  buzz(g, 'b'); judge(g, true); tick(g, T + 3000);
  assert.equal(g.phase, 'over');
  assert.deepEqual(leaders(g), ['b']);
  no(g, 'host', { t: 'tiebreak' }, 'not-now');
});
test('a skipped question is not counted', () => {
  const g = game(2, { end: 'rounds', endAt: 1 }); open(g);
  ok(g, 'host', { t: 'skip' });
  assert.deepEqual([g.phase, g.rounds], ['ready', 0]);
});
test('the host ends the game, and playing again clears the points', () => {
  const g = game(2); win(g, 'a');
  ok(g, 'host', { t: 'end' }); assert.equal(g.phase, 'over');
  ok(g, 'host', { t: 'again' });
  assert.deepEqual([g.phase, scoreOf(g, 'a'), g.question], ['lobby', 0, 0]);
});

// --- opening the next question early
test('the next question is offered after a point, but not after the last one or when players must be picked first', () => {
  const point = (settings: Partial<Settings>, picked?: string[]) => { const g = game(3, settings); ok(g, 'host', { t: 'open', picked }); buzz(g, 'a'); judge(g, true); return g; };
  assert.equal(canNext(point({ endAt: 2 })), true);
  assert.equal(canNext(point({ endAt: 1 })), false);
  assert.equal(canNext(point({ mode: 'custom', endAt: 2 }, ['a', 'b'])), false);
});

// --- undo
test('undoing the winning point after the game ended returns to judging that answer', () => {
  const g = game(2, { endAt: 1 }); win(g, 'a');
  assert.equal(g.phase, 'over');
  ok(g, 'host', { t: 'undo' });
  assert.deepEqual([g.phase, g.buzzer, scoreOf(g, 'a'), deadline(g)], ['answering', 'a', 0, null]);
  judge(g, false);
  assert.equal(g.phase, 'open');
});
test('undoing a wrong verdict gives the point back and the same person is judged again', () => {
  const g = game(3, { wrong: 'minus' }); open(g); buzz(g, 'a'); judge(g, false);
  ok(g, 'host', { t: 'undo' });
  assert.deepEqual([g.phase, g.buzzer, scoreOf(g, 'a')], ['answering', 'a', 0]);
  no(g, 'host', { t: 'undo' }, 'not-now');
});
test('undo is refused once the next question is open', () => {
  const g = game(); win(g, 'a'); open(g);
  no(g, 'host', { t: 'undo' }, 'not-now');
});

// --- permissions
test('players cannot use the host controls', () => {
  const g = game();
  for (const action of [{ t: 'open' }, { t: 'skip' }, { t: 'undo' }, { t: 'end' }, { t: 'referee', player: 'a' }] as Action[])
    no(g, 'a', action, 'not-allowed');
});
test('the mode is fixed during a game, other settings can change between questions', () => {
  const g = game();
  no(g, 'host', { t: 'settings', settings: { ...DEFAULTS, mode: 'teams' } }, 'not-now');
  ok(g, 'host', { t: 'settings', settings: { ...DEFAULTS, buzzSeconds: 5 } });
  open(g); assert.equal(deadline(g), T + 5000);
});
test('undo is not offered after the rules or the teams changed', () => {
  const g = game(3, { hostPlays: true }); win(g, 'host');
  ok(g, 'host', { t: 'settings', settings: { ...DEFAULTS, hostPlays: false } });
  no(g, 'host', { t: 'undo' }, 'not-now');
});
