import type { PaletteName } from './colors.ts';

export type Settings = {
  mode: 'free' | 'teams' | 'custom';
  hostPlays: boolean;
  referee: 'rotate' | 'fixed';
  wrong: 'none' | 'minus';
  afterWrong: 'reopen' | 'end' | 'ask';
  end: 'points' | 'rounds' | 'host';
  endAt: number;
  buzzSeconds: number;
  answerSeconds: number;
};
export const DEFAULTS: Settings = {
  mode: 'free', hostPlays: false, referee: 'rotate', wrong: 'none', afterWrong: 'reopen',
  end: 'points', endAt: 10, buzzSeconds: 15, answerSeconds: 30,
};

export type Phase = 'lobby' | 'ready' | 'open' | 'answering' | 'decide' | 'result' | 'over';

/** What a person can do in the game. Everything but buzz, judge, pick and teamName is for the host. */
export type Action =
  | { t: 'settings'; settings: Settings }
  | { t: 'shuffle'; teams: number }
  | { t: 'draft'; captains: string[] }
  | { t: 'pick'; player: string }
  | { t: 'move'; player: string; team: number }
  | { t: 'teamName'; team: number; name: string }
  | { t: 'referee'; player: string }
  | { t: 'start' }
  | { t: 'open'; picked?: string[] }
  | { t: 'buzz'; openId: number }
  | { t: 'judge'; openId: number; correct: boolean }
  | { t: 'decide'; reopen: boolean }
  | { t: 'skip' } | { t: 'undo' } | { t: 'end' } | { t: 'tiebreak' } | { t: 'again' };

export type Look = { palette: PaletteName; unique: boolean };

export type Lang = 'en' | 'es';
/** Everything a device can send. */
export type ClientMsg =
  | Action
  | { t: 'create'; name: string; password: string; lang: Lang; look: Look; settings: Settings }
  | { t: 'hello'; slug: string; token?: string; password?: string }
  | { t: 'join'; name: string; color: number }
  | { t: 'profile'; name: string; color: number }
  | { t: 'rename'; id: string; name: string }
  | { t: 'remove'; id: string }
  | { t: 'door'; open: boolean }
  | { t: 'leave' } | { t: 'close' } | { t: 'ping' };

export type SessionInfo = { slug: string; url: string; words: string[]; name: string; lang: Lang; look: Look; doorOpen: boolean; locked: boolean };
export type PlayerView = {
  id: string; name: string; color: number | null; version: number;
  plays: boolean; online: boolean; team: number | null; side: string; score: number;
};
export type State = {
  t: 'state'; seq: number; session: SessionInfo;
  you: string; host: string; canBuzz: boolean;
  players: PlayerView[]; teams: { name: string; captain: string | null }[]; draft: number | null;
  settings: Settings; phase: Phase; question: number; openId: number; rounds: number;
  msLeft: number | null; msTotal: number | null; // time left, not a clock time: phone clocks disagree
  buzzer: string | null; timeUp: boolean; reopened: boolean; missed: string[]; eligible: string[] | null;
  referee: string | null; judge: string | null; winner: string | null; leaders: string[];
  tiebreak: boolean; canUndo: boolean; canNext: boolean;
};
/** Someone choosing a name and color, not in the game yet. */
export type Visitor = { t: 'visitor'; seq: number; token: string; session: SessionInfo; version: number; taken: { color: number; name: string }[]; full: boolean };

export type ErrorCode =
  | 'late' | 'locked' | 'not-now' | 'not-judge' | 'not-allowed' | 'bad-player' | 'need-players' | 'need-referee' | 'need-teams'
  | 'need-profile' | 'closed' | 'full' | 'bad-name' | 'name-taken' | 'color-taken' | 'bad-message' | 'busy';
/** Everything the server can send. */
export type ServerMsg =
  | State | Visitor
  | { t: 'welcome'; slug: string; token: string }
  | { t: 'password'; token: string; wrong: boolean; waitMs: number }
  | { t: 'error'; code: ErrorCode; for?: string }
  | { t: 'bye'; reason: 'removed' | 'left' | 'replaced' | 'ended' | 'not-found' | 'wait' | 'resting' }
  | { t: 'pong' };
