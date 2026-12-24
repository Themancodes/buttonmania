// Nothing from outside reaches the game without passing here.
import { PALETTES } from '../shared/colors.ts';
import type { ClientMsg, Look, Settings } from '../shared/types.ts';

type Check<T> = (v: unknown) => v is T;
const text = (max: number): Check<string> => (v): v is string => typeof v === 'string' && v.length <= max;
const whole = (min: number, max: number): Check<number> => (v): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const oneOf = <T extends string>(...all: T[]): Check<T> => (v): v is T => all.includes(v as T);
const bool: Check<boolean> = (v): v is boolean => typeof v === 'boolean';
const maybe = <T>(check: Check<T>): Check<T | undefined> => (v): v is T | undefined => v === undefined || check(v);
const list = (max: number): Check<string[]> => (v): v is string[] => Array.isArray(v) && v.length <= max && v.every(text(40));

type Shape<T> = { [K in keyof T]-?: Check<T[K]> };
/** Keeps only the known fields, or null when any of them is wrong. */
function read<T>(v: unknown, shape: Shape<T>): T | null {
  if (typeof v !== 'object' || v === null) return null;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(shape)) {
    const value = (v as Record<string, unknown>)[key];
    if (!(shape as Record<string, Check<unknown>>)[key](value)) return null;
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}

const SETTINGS: Shape<Settings> = {
  mode: oneOf('free', 'teams', 'custom'), hostPlays: bool, referee: oneOf('rotate', 'fixed'), wrong: oneOf('none', 'minus'),
  afterWrong: oneOf('reopen', 'end', 'ask'), end: oneOf('points', 'rounds', 'host'), endAt: whole(1, 999),
  buzzSeconds: whole(3, 120), answerSeconds: whole(3, 300),
};
const LOOK: Shape<Look> = { palette: oneOf(...Object.keys(PALETTES) as (keyof typeof PALETTES)[]), unique: bool };
const id = text(40), team = whole(0, 7), number = whole(0, 1e9), name = text(200), color = whole(0, 15), any = (v: unknown): v is any => true;

type Fields<K extends ClientMsg['t']> = Shape<Omit<Extract<ClientMsg, { t: K }>, 't'>>;
const SHAPES: { [K in ClientMsg['t']]: Fields<K> } = {
  settings: { settings: any }, shuffle: { teams: whole(2, 8) }, draft: { captains: list(8) }, pick: { player: id }, move: { player: id, team },
  teamName: { team, name: text(20) }, referee: { player: id }, start: {}, open: { picked: maybe(list(16)) }, buzz: { openId: number },
  judge: { openId: number, correct: bool }, decide: { reopen: bool }, skip: {}, undo: {}, end: {}, tiebreak: {}, again: {},
  create: { name: text(40), password: text(100), lang: oneOf('en', 'es'), look: any, settings: any },
  hello: { slug: text(80), token: maybe(id), password: maybe(text(100)) },
  join: { name, color }, profile: { name, color }, rename: { id, name }, remove: { id }, door: { open: bool }, leave: {}, close: {}, ping: {},
};

export function parse(raw: string): ClientMsg | null {
  let v: any;
  try { v = JSON.parse(raw); } catch { return null; }
  if (typeof v?.t !== 'string' || !Object.hasOwn(SHAPES, v.t)) return null;
  const fields: any = read(v, SHAPES[v.t as ClientMsg['t']] as any);
  if (!fields) return null;
  if ('settings' in SHAPES[v.t as ClientMsg['t']] && !(fields.settings = read(v.settings, SETTINGS))) return null;
  if (v.t === 'create' && !(fields.look = read(v.look, LOOK))) return null;
  return { t: v.t, ...fields };
}
