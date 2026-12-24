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
