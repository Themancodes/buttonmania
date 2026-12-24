// The rules of the game. No clocks, no network: every function gets the current time.
import { randomInt } from 'node:crypto';
import type { Action, ErrorCode, Phase, Settings } from '../shared/types.ts';

export type Player = { id: string; team: number | null; online: boolean; refereed: number };
export type Team = { name: string; captain: string | null };

export type Game = {
  host: string;
  settings: Settings;
  players: Player[]; // the host is always here, playing or not
  teams: Team[];
  draft: number | null; // the team whose captain picks now
  phase: Phase;
  question: number;
  openId: number; // new on every open and reopen, so a late buzz or verdict cannot count for the wrong moment
  endsAt: number | null;
  shownAt: number; // when the result appeared
  buzzer: string | null;
  timeUp: boolean;
  reopened: boolean;
  missed: string[]; // sides that cannot buzz again on this question
  eligible: string[] | null; // null: everyone
  referee: string | null;
  fixedReferee: string | null;
  result: { player: string } | null;
  scores: Record<string, number>; // by side
  rounds: number;
  tiebreak: string[] | null; // sides playing the extra question
  undo: Undo | null;
};
type Undo = Pick<Game, 'scores' | 'rounds' | 'missed' | 'buzzer' | 'referee' | 'eligible' | 'question' | 'reopened' | 'tiebreak'>;

export const RESULT_MS = 3000, GUARD_MS = 500;

export const newGame = (host: string, settings: Settings): Game => ({
  host, settings, players: [player(host)], teams: [], draft: null, phase: 'lobby', question: 0, openId: 0, endsAt: null, shownAt: 0,
  buzzer: null, timeUp: false, reopened: false, missed: [], eligible: null, referee: null, fixedReferee: null, result: null,
  scores: {}, rounds: 0, tiebreak: null, undo: null,
});
const player = (id: string): Player => ({ id, team: null, online: true, refereed: 0 });

// --- questions about the game
const find = (g: Game, id: string | null) => g.players.find(p => p.id === id);
const plays = (g: Game, id: string) => id !== g.host || g.settings.hostPlays;
const playing = (g: Game) => g.players.filter(p => plays(g, p.id));
/** Whoever scores together: a team, or one player. */
export const sideOf = (g: Game, id: string) => g.settings.mode === 'teams' ? `team${find(g, id)?.team}` : id;
export const scoreOf = (g: Game, id: string) => g.scores[sideOf(g, id)] ?? 0;
const sides = (g: Game) => [...new Set(playing(g).map(p => sideOf(g, p.id)))];
export function leaders(g: Game): string[] {
  const all = sides(g), top = Math.max(...all.map(s => g.scores[s] ?? 0));
  return all.filter(s => (g.scores[s] ?? 0) === top);
}
/** Allowed to buzz on this question, whether or not it is open right now. */
const inQuestion = (g: Game, id: string) =>
  !!find(g, id) && plays(g, id) && id !== g.referee && !g.missed.includes(sideOf(g, id)) && (!g.eligible || g.eligible.includes(id));
export const canBuzz = (g: Game, id: string) => g.phase === 'open' && inQuestion(g, id);
const onHostSide = (g: Game, id: string) => g.settings.hostPlays && sideOf(g, id) === sideOf(g, g.host);
/** Who decides about the current answer. Null when a new referee has to be picked first. */
export const judgeOf = (g: Game): string | null =>
  !g.buzzer ? null : onHostSide(g, g.buzzer) ? g.referee : g.host;
export const deadline = (g: Game) => g.endsAt;
const finished = (g: Game) => !!g.tiebreak
  || g.settings.end === 'points' && Object.values(g.scores).some(s => s >= g.settings.endAt)
  || g.settings.end === 'rounds' && g.rounds >= g.settings.endAt;

/** Whether the host may go straight to the next question while the result is showing. */
export const canNext = (g: Game) => g.phase === 'result' && !finished(g) && g.settings.mode !== 'custom';

// --- referee
const needsReferee = (g: Game) =>
  g.settings.hostPlays && (!g.eligible || g.eligible.some(id => onHostSide(g, id)));
function refereeOptions(g: Game): Player[] {
  const others = g.players.filter(p => !onHostSide(g, p.id));
  const outside = others.filter(p => !g.eligible?.includes(p.id));
  // in custom the picked players came to buzz, so none of them may be taken out
  return outside.length || g.settings.mode === 'custom' ? outside : others;
}
function chooseReferee(g: Game) {
  if (!needsReferee(g)) { g.referee = null; return; }
  const all = refereeOptions(g), online = all.filter(p => p.online);
  if (g.settings.referee === 'fixed') {
    g.fixedReferee ??= online[0]?.id ?? null;
    g.referee = online.some(p => p.id === g.fixedReferee) ? g.fixedReferee : null;
  } else if (!online.some(p => p.id === g.referee)) {
    g.referee = online.toSorted((a, b) => a.refereed - b.refereed)[0]?.id ?? null;
  }
}

// --- moving between moments
function toReady(g: Game) {
  Object.assign(g, { phase: 'ready', endsAt: null, buzzer: null, timeUp: false, reopened: false, missed: [], result: null, referee: null });
  g.eligible = g.tiebreak && playing(g).filter(p => g.tiebreak!.includes(sideOf(g, p.id))).map(p => p.id);
  if (g.settings.mode !== 'custom' || g.eligible) chooseReferee(g);
}
function toOpen(g: Game, now: number) {
  g.buzzer = null; g.timeUp = false;
  if (!playing(g).some(p => inQuestion(g, p.id))) return toResult(g, null, now);
  g.phase = 'open'; g.openId++; g.endsAt = now + g.settings.buzzSeconds * 1000;
}
function toResult(g: Game, winner: string | null, now: number) {
  g.phase = 'result'; g.result = winner ? { player: winner } : null;
  g.rounds++; g.shownAt = now; g.endsAt = now + RESULT_MS;
}
function toOver(g: Game) { g.phase = 'over'; g.endsAt = null; g.tiebreak = null; }

/** Applies whatever time has run out. True when something changed. */
export function tick(g: Game, now: number): boolean {
  if (g.endsAt == null || now < g.endsAt) return false;
  if (g.phase === 'open') toResult(g, null, now);
  else if (g.phase === 'answering') { g.timeUp = true; g.endsAt = null; }
  else if (finished(g)) toOver(g);
  else toReady(g);
  return true;
}

// --- people
export function addPlayer(g: Game, id: string) {
  const p = player(id);
  // starts level with the others, so a late player does not referee several questions in a row
  p.refereed = Math.min(...g.players.filter(o => o.id !== g.host).map(o => o.refereed), Infinity);
  if (p.refereed === Infinity) p.refereed = 0;
  g.players.push(p);
  if (g.settings.mode === 'teams' && g.teams.length && g.draft == null) joinSmallest(g, p);
}
export function removePlayer(g: Game, id: string, now: number) {
  const answering = g.buzzer === id && (g.phase === 'answering');
  g.players = g.players.filter(p => p.id !== id);
  for (const [t, team] of g.teams.entries()) if (team.captain === id) team.captain = g.players.find(p => p.team === t)?.id ?? null;
  if (g.referee === id) g.referee = null;
  if (g.fixedReferee === id) g.fixedReferee = null;
  if (g.draft != null) endDraft(g);
  if (g.phase === 'ready') toReady(g);
  if (answering) { g.reopened = true; toOpen(g, now); }
  else if (g.phase === 'open' && !playing(g).some(p => inQuestion(g, p.id))) toResult(g, null, now);
}

// --- teams
const size = (g: Game, team: number) => playing(g).filter(p => p.team === team).length;
function joinSmallest(g: Game, p: Player) {
  const sizes = g.teams.map((_, t) => size(g, t));
  p.team = sizes.indexOf(Math.min(...sizes));
  g.teams[p.team].captain ??= p.id;
}
function endDraft(g: Game) { if (!playing(g).some(p => p.team == null)) g.draft = null; }
function clearTeams(g: Game) { g.teams = []; g.draft = null; for (const p of g.players) p.team = null; }
const teamsReady = (g: Game) =>
  g.settings.mode !== 'teams' || g.teams.length > 1 && g.draft == null && playing(g).every(p => p.team != null) && g.teams.every((_, t) => size(g, t) > 0);

/** Does what a person asked. Returns null when done, or why not. */
export function act(g: Game, by: string, action: Action, now: number): ErrorCode | null {
  tick(g, now); // a timer may be due but not fired yet
  const isHost = by === g.host;
  if (!isHost && !['buzz', 'judge', 'pick', 'teamName'].includes(action.t)) return 'not-allowed';
  switch (action.t) {
    case 'buzz': {
      if (g.phase === 'answering' && g.buzzer === by && g.openId === action.openId) return null; // the same buzz, sent again
      if (g.phase !== 'open' || g.openId !== action.openId) return 'late';
      if (!canBuzz(g, by)) return 'locked';
      g.phase = 'answering'; g.buzzer = by; g.timeUp = false; g.endsAt = now + g.settings.answerSeconds * 1000;
      return null;
    }
    case 'judge': {
      if (g.phase !== 'answering' || g.openId !== action.openId) return 'late';
      if (judgeOf(g) !== by) return 'not-judge';
      const { scores, rounds, missed, buzzer, referee, eligible, question, reopened, tiebreak } = g;
      g.undo = structuredClone({ scores, rounds, missed, buzzer, referee, eligible, question, reopened, tiebreak });
      const who = buzzer!, side = sideOf(g, who);
      if (action.correct) { g.scores[side] = (g.scores[side] ?? 0) + 1; toResult(g, who, now); return null; }
      if (g.settings.wrong === 'minus') g.scores[side] = (g.scores[side] ?? 0) - 1;
      g.missed.push(side);
      const anyoneLeft = playing(g).some(p => inQuestion(g, p.id));
      if (!anyoneLeft || g.settings.afterWrong === 'end') toResult(g, null, now);
      else if (g.settings.afterWrong === 'ask') { g.phase = 'decide'; g.endsAt = null; }
      else { g.reopened = true; toOpen(g, now); }
      return null;
    }
    case 'decide':
      if (g.phase !== 'decide') return 'late';
      if (action.reopen) { g.reopened = true; toOpen(g, now); } else toResult(g, null, now);
      return null;
    case 'open': {
      const early = g.phase === 'result' && (finished(g) || now < g.shownAt + GUARD_MS);
      if (g.phase !== 'ready' && g.phase !== 'result' || early) return 'not-now';
      if (g.phase === 'result') toReady(g);
      if (g.settings.mode === 'custom' && !g.tiebreak) {
        const picked = [...new Set(action.picked)];
        if (picked.length < 2 || !picked.every(id => find(g, id) && plays(g, id))) return 'need-players';
        g.eligible = picked;
      }
      chooseReferee(g);
      if (needsReferee(g) && !g.referee) return 'need-referee';
      const able = new Set(playing(g).filter(p => inQuestion(g, p.id)).map(p => sideOf(g, p.id)));
      if (able.size < (g.settings.hostPlays ? 2 : 1)) return 'need-players';
      const referee = find(g, g.referee);
      if (referee) referee.refereed++;
      g.question++; g.undo = null;
      toOpen(g, now);
      return null;
    }
    case 'skip':
      if (!['open', 'answering', 'decide'].includes(g.phase)) return 'not-now';
      toReady(g);
      return null;
    case 'undo': {
      const u = g.undo;
      const sameQuestion = u && g.question === u.question && !['lobby', 'answering'].includes(g.phase);
      if (!sameQuestion) return 'not-now';
      if (!find(g, u.buzzer)) return 'bad-player';
      Object.assign(g, u, { phase: 'answering', openId: g.openId + 1, endsAt: null, timeUp: false, result: null, undo: null });
      if (!find(g, g.referee)) g.referee = null;
      return null;
    }
    case 'referee': {
      const p = find(g, action.player);
      if (!g.settings.hostPlays || !['ready', 'answering'].includes(g.phase)) return 'not-now';
      if (!p || onHostSide(g, p.id) || p.id === g.buzzer) return 'bad-player';
      if (g.phase === 'ready' && !refereeOptions(g).includes(p)) return 'bad-player';
      g.referee = p.id;
      if (g.settings.referee === 'fixed') g.fixedReferee = p.id;
      return null;
    }
    case 'settings': {
      const next = action.settings, old = g.settings;
      if (g.phase !== 'lobby' && (g.phase !== 'ready' || next.mode !== old.mode)) return 'not-now';
      g.settings = next; g.undo = null; // the old answer was judged under other rules
      if (next.mode !== 'teams') clearTeams(g);
      const host = find(g, g.host)!;
      if (!next.hostPlays) {
        for (const team of g.teams) if (team.captain === g.host) team.captain = g.players.find(p => p !== host && p.team === host.team)?.id ?? null;
        host.team = null;
      } else if (host.team == null && g.teams.length && g.draft == null) joinSmallest(g, host);
      if (g.phase === 'ready') toReady(g);
      return null;
    }
    case 'shuffle': {
      if (g.phase !== 'lobby' || g.settings.mode !== 'teams') return 'not-now';
      const people = playing(g);
      if (action.teams < 2 || action.teams > 8 || action.teams > people.length) return 'need-players';
      clearTeams(g);
      g.teams = Array.from({ length: action.teams }, () => ({ name: '', captain: null }));
      while (people.length) joinSmallest(g, people.splice(randomInt(people.length), 1)[0]);
      return null;
    }
    case 'draft': {
      if (g.phase !== 'lobby' || g.settings.mode !== 'teams') return 'not-now';
      const captains = [...new Set(action.captains)];
      if (captains.length < 2 || captains.length > 8) return 'need-players';
      if (!captains.every(id => find(g, id) && plays(g, id))) return 'bad-player';
      clearTeams(g);
      g.teams = captains.map(captain => ({ name: '', captain }));
      captains.forEach((id, t) => { find(g, id)!.team = t; });
      g.draft = 0; endDraft(g);
      return null;
    }
    case 'pick': {
      if (g.draft == null) return 'not-now';
      if (!isHost && g.teams[g.draft].captain !== by) return 'not-allowed';
      const p = find(g, action.player);
      if (!p || !plays(g, p.id) || p.team != null) return 'bad-player';
      p.team = g.draft; g.draft = (g.draft + 1) % g.teams.length; endDraft(g);
      return null;
    }
    case 'move': {
      const p = find(g, action.player);
      if (g.phase !== 'lobby' && g.phase !== 'ready' || !g.teams.length || g.draft != null) return 'not-now';
      if (!p || !plays(g, p.id) || !g.teams[action.team]) return 'bad-player';
      const from = p.team != null ? g.teams[p.team] : null;
      p.team = action.team; g.undo = null; // who judges whom may have changed
      if (from?.captain === p.id && from !== g.teams[action.team]) from.captain = g.players.find(o => o.team === g.teams.indexOf(from))?.id ?? null;
      g.teams[action.team].captain ??= p.id;
      if (g.phase === 'ready') toReady(g);
      return null;
    }
    case 'teamName': {
      const team = g.teams[action.team];
      if (!team) return 'bad-player';
      if (!isHost && team.captain !== by) return 'not-allowed';
      team.name = action.name;
      return null;
    }
    case 'start':
      if (g.phase !== 'lobby') return 'not-now';
      if (!teamsReady(g)) return 'need-teams';
      if (playing(g).length < (g.settings.hostPlays ? 3 : g.settings.mode === 'custom' ? 2 : 1)) return 'need-players';
      Object.assign(g, { scores: {}, rounds: 0, question: 0, tiebreak: null, undo: null });
      toReady(g);
      return null;
    case 'end':
      if (g.phase === 'lobby' || g.phase === 'over') return 'not-now';
      toOver(g);
      return null;
    case 'tiebreak':
      if (g.phase !== 'over' || leaders(g).length < 2) return 'not-now';
      g.tiebreak = leaders(g);
      toReady(g);
      return null;
    case 'again':
      if (g.phase !== 'over') return 'not-now';
      Object.assign(g, { phase: 'lobby', scores: {}, rounds: 0, question: 0, undo: null, buzzer: null, result: null, referee: null, missed: [], eligible: null });
      return null;
  }
}
