import test from 'node:test';
import assert from 'node:assert/strict';
import { act, addPlayer, canBuzz, judgeOf, newGame, removePlayer, tick } from '../server/game.ts';
import { DEFAULTS, type Action, type Settings } from '../shared/types.ts';

// Random people doing random things in any order. The same seed always plays the same game.
function chaos(seed: number) {
  const rnd = (n: number) => { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return ((seed ^ seed >>> 13) >>> 0) % n; };
  const one = <T>(a: readonly T[]) => a[rnd(a.length)];
  const settings = (): Settings => ({ ...DEFAULTS, mode: one(['free', 'teams', 'custom'] as const), hostPlays: !!rnd(2), referee: one(['rotate', 'fixed'] as const),
    wrong: one(['none', 'minus'] as const), afterWrong: one(['reopen', 'end', 'ask'] as const), end: one(['points', 'rounds', 'host'] as const), endAt: 1 + rnd(4) });
  const g = newGame('host', settings());
  let now = 0, n = 0, wins = 0;
  while (n < 5) addPlayer(g, `p${n++}`);
  for (let i = 0; i < 1500; i++) {
    now += rnd(4000);
    const anyone = () => one(g.players).id, by = rnd(3) ? 'host' : anyone(), openId = g.openId - (rnd(6) ? 0 : 1), before = g.phase, was = g.openId;
    const action = one<() => Action>([
      () => ({ t: 'settings', settings: { ...settings(), mode: rnd(2) ? g.settings.mode : one(['free', 'teams', 'custom'] as const) } }),
      () => ({ t: 'shuffle', teams: 2 + rnd(3) }), () => ({ t: 'draft', captains: [anyone(), anyone()] }), () => ({ t: 'pick', player: anyone() }),
      () => ({ t: 'move', player: anyone(), team: rnd(3) }), () => ({ t: 'referee', player: anyone() }), () => ({ t: 'start' }), () => ({ t: 'start' }),
      () => ({ t: 'open', picked: [anyone(), anyone()] }), () => ({ t: 'open', picked: [anyone(), anyone(), anyone()] }), () => ({ t: 'buzz', openId }), () => ({ t: 'buzz', openId }), () => ({ t: 'buzz', openId }),
      () => ({ t: 'judge', openId, correct: !!rnd(2) }), () => ({ t: 'judge', openId, correct: !!rnd(2) }), () => ({ t: 'decide', reopen: !!rnd(2) }),
      () => ({ t: 'skip' }), () => ({ t: 'undo' }), () => ({ t: 'tiebreak' }), () => ({ t: 'again' }), ...rnd(20) ? [] : [() => ({ t: 'end' }) as Action],
    ])();
    const who = action.t === 'buzz' ? anyone() : action.t === 'judge' ? judgeOf(g) ?? by : by;
    const allowed = canBuzz(g, who);
    const error = act(g, who, action, now);
    if (action.t === 'buzz' && !error && before === 'open') { assert.ok(allowed && openId === was); assert.equal(g.buzzer, who); wins++; }
    if (!rnd(40)) { if (rnd(2) && g.players.length > 2) { const p = one(g.players.slice(1)); removePlayer(g, p.id, now); } else if (g.players.length < 16) addPlayer(g, `p${n++}`); }
    if (!rnd(15)) one(g.players).online = !!rnd(3);
    if (!rnd(5)) tick(g, now);

    const ids = g.players.map(p => p.id), told = `step ${i} ${action.t} ${g.phase}`;
    if (g.phase === 'answering') { assert.ok(ids.includes(g.buzzer!), told); assert.notEqual(g.buzzer, g.referee, told); assert.notEqual(judgeOf(g), g.buzzer, told); }
    if (g.phase === 'open') { assert.ok(g.endsAt != null, told); assert.ok(ids.some(id => canBuzz(g, id)), told); }
    if (g.phase === 'result') assert.ok(g.endsAt != null, told);
    if (['ready', 'lobby', 'over', 'decide'].includes(g.phase)) assert.equal(g.endsAt, null, told);
    if (g.referee) assert.ok(ids.includes(g.referee), told);
    for (const [t, team] of g.teams.entries()) if (team.captain) assert.equal(g.players.find(p => p.id === team.captain)?.team, t, told);
  }
  return wins;
}
test('300 chaotic games never break the rules', () => {
  let wins = 0;
  for (let seed = 1; seed <= 300; seed++) try { wins += chaos(seed); } catch (e) { (e as Error).message = `seed ${seed}: ${(e as Error).message}`; throw e; }
  assert.ok(wins > 5000, `only ${wins} buzzes won, so this tested little`);
});
