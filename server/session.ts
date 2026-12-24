// One game night: who is in it, how they prove it, and what each device gets to see.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { act, addPlayer, canBuzz, canNext, judgeOf, leaders, newGame, removePlayer, scoreOf, sideOf, type Game } from './game.ts';
import type { Action, ClientMsg, ErrorCode, SessionInfo, State, Visitor } from '../shared/types.ts';

// the async one: the sync version would hold up everyone's buzzes while it works
const hash = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const secret = () => randomBytes(18).toString('base64url');
export const MAX_PLAYERS = 16;
const DEVICE_TRIES = 5, ADDRESS_TRIES = 30, WAIT_MS = 60_000, MAX_VISITORS = 500;

type Person = { id: string; token: string; name: string; color: number | null; version: number };
type Tries = { count: number; until: number };
type Guest = { version: number; passed: boolean; tries: Tries };
export type Entry = { token: string; ok: boolean; wrong?: boolean; waitMs?: number };

export class Session {
  readonly hostToken = secret();
  readonly game: Game;
  doorOpen = true;
  seq = 0;
  readonly #name: { slug: string; url: string; words: string[] };
  readonly #setup: Omit<Extract<ClientMsg, { t: 'create' }>, 'password'>;
  readonly #locked: boolean;
  #password: { salt: Buffer; hash: Buffer } | null = null;
  #people = new Map<string, Person>(); // by token
  #guests = new Map<string, Guest>(); // by token: devices choosing a name
  #addresses = new Map<string, Tries>();
  #lastId = 0;

  constructor(name: { slug: string; url: string; words: string[] }, { password, ...setup }: Extract<ClientMsg, { t: 'create' }>) {
    this.#name = name; this.#setup = setup; this.#locked = !!password; // the password itself is only kept as a hash
    this.game = newGame(this.#add(this.hostToken, '', null, 0).id, setup.settings);
  }
  async setPassword(password: string) {
    const salt = randomBytes(16);
    this.#password = { salt, hash: await hash(password, salt, 32) };
  }

  // --- coming in
  /** Recognizes a returning device, or lets a new one in after checking the password. */
  async enter({ token, password }: { token?: string; password?: string }, address: string, now: number): Promise<Entry> {
    if (token && this.#people.has(token)) return { token, ok: true };
    if (!token || !this.#guests.has(token)) {
      token = secret();
      if (this.#guests.size >= MAX_VISITORS) this.#guests.delete(this.#guests.keys().next().value!);
      this.#guests.set(token, { version: this.#freeVersion(true), passed: !this.#locked, tries: { count: 0, until: 0 } });
    }
    const guest = this.#guests.get(token)!;
    if (guest.passed) return { token, ok: true };

    const tries = this.#addresses.get(address) ?? { count: 0, until: now + WAIT_MS };
    if (now >= tries.until) Object.assign(tries, { count: 0, until: now + WAIT_MS });
    this.#addresses.set(address, tries);
    const waitMs = () => Math.max(guest.tries.until - now, tries.count >= ADDRESS_TRIES ? tries.until - now : 0, 0);
    if (waitMs() || !password || !this.#password) return { token, ok: false, wrong: false, waitMs: waitMs() };
    // counted before the slow check, so many guesses sent at once cannot slip through
    tries.count++; guest.tries.count++;
    const { salt, hash: right } = this.#password;
    if (timingSafeEqual(await hash(password, salt, 32), right)) {
      tries.count--; guest.passed = true;
      return { token, ok: true };
    }
    if (guest.tries.count >= DEVICE_TRIES) guest.tries = { count: 0, until: now + WAIT_MS };
    return { token, ok: false, wrong: true, waitMs: waitMs() };
  }
  join(token: string, name: string, color: number): ErrorCode | null {
    if (this.#people.has(token)) return null; // the same join, sent again
    const guest = this.#guests.get(token);
    if (!guest?.passed) return 'not-allowed';
    if (!this.doorOpen) return 'closed';
    if (this.#playing().length >= MAX_PLAYERS) return 'full';
    const checked = this.#check(name, color);
    if ('error' in checked) return checked.error;
    this.#guests.delete(token);
    const version = this.#playing().some(p => p.version === guest.version) ? this.#freeVersion() : guest.version;
    addPlayer(this.game, this.#add(token, checked.name, color, version).id);
    return null;
  }

  // --- people
  #add(token: string, name: string, color: number | null, version: number) {
    const person = { id: `p${++this.#lastId}`, token, name, color, version };
    this.#people.set(token, person);
    return person;
  }
  #playing() { return [...this.#people.values()].filter(p => p.id !== this.game.host || this.game.settings.hostPlays); }
  #byId(id: string) { return [...this.#people.values()].find(p => p.id === id); }
  #freeVersion(forGuest = false, except?: Person) {
    const used = new Set(this.#playing().filter(p => p !== except).map(p => p.version));
    const free = Array.from({ length: 16 }, (_, i) => i).filter(v => !used.has(v));
    const shown = forGuest ? new Set([...this.#guests.values()].map(g => g.version)) : null;
    return free.find(v => !shown?.has(v)) ?? free[0] ?? 0;
  }
  #check(raw: string, color: number | null, self?: Person): { name: string } | { error: ErrorCode } {
    const name = raw.replace(/[\s\p{C}]+/gu, ' ').trim(), length = [...name].length;
    if (length < 1 || length > 20) return { error: 'bad-name' };
    const others = [...this.#people.values()].filter(p => p !== self);
    if (others.some(p => p.name.toLowerCase() === name.toLowerCase())) return { error: 'name-taken' };
    if (color != null && !this.#setup.look.unique && this.#playing().some(p => p !== self && p.color === color)) return { error: 'color-taken' };
    return { name };
  }
  profile(token: string, name: string, color: number): ErrorCode | null {
    const person = this.#people.get(token);
    if (!person) return 'not-allowed';
    const checked = this.#check(name, color, person);
    if ('error' in checked) return checked.error;
    Object.assign(person, { name: checked.name, color });
    return null;
  }
  rename(id: string, name: string): ErrorCode | null {
    const person = this.#byId(id);
    if (!person) return 'bad-player';
    const checked = this.#check(name, null, person);
    if ('error' in checked) return checked.error;
    person.name = checked.name;
    return null;
  }
  /** Returns the removed person's token, so their connection can be closed. */
  remove(id: string, now: number): string | null {
    const person = this.#byId(id);
    if (!person || id === this.game.host) return null;
    this.#people.delete(person.token);
    removePlayer(this.game, id, now);
    return person.token;
  }
  isMember(token: string) { return this.#people.has(token); }
  idOf(token: string) { return this.#people.get(token)?.id ?? null; }
  setOnline(token: string, online: boolean) {
    const player = this.game.players.find(p => p.id === this.idOf(token));
    if (player) player.online = online;
  }

  // --- playing
  act(token: string, action: Action, now: number): ErrorCode | null {
    const person = this.#people.get(token);
    if (!person) return 'not-allowed';
    const { game } = this, host = this.#people.get(this.hostToken)!;
    if (action.t === 'settings' && person === host && action.settings.hostPlays && !game.settings.hostPlays) {
      if (this.#people.size > MAX_PLAYERS) return 'full'; // the host is one of them already
      if (!this.#setup.look.unique && this.#playing().some(p => p.color === host.color)) host.color = null;
      if (game.phase !== 'lobby' && host.color == null) return 'need-profile';
      const error = act(game, person.id, action, now);
      if (!error) host.version = this.#freeVersion(false, host);
      return error;
    }
    if (action.t === 'start' && person === host && game.settings.hostPlays && host.color == null) return 'need-profile';
    return act(game, person.id, action, now);
  }

  // --- what each device sees
  #info(): SessionInfo {
    const { name, lang, look } = this.#setup;
    return { ...this.#name, name, lang, look, doorOpen: this.doorOpen, locked: this.#locked };
  }
  snapshotFor(token: string, now: number): State | Visitor | null {
    const { game: g, seq } = this, session = this.#info(), you = this.#people.get(token);
    if (!you) {
      const guest = this.#guests.get(token);
      if (!guest?.passed) return null;
      const taken = session.look.unique ? [] : this.#playing().filter(p => p.color != null).map(p => ({ color: p.color!, name: p.name }));
      return { t: 'visitor', seq, token, session, version: guest.version, taken, full: this.#playing().length >= MAX_PLAYERS };
    }
    const seconds = g.phase === 'open' ? g.settings.buzzSeconds : g.phase === 'answering' ? g.settings.answerSeconds : null;
    return {
      t: 'state', seq, session, you: you.id, host: g.host, canBuzz: canBuzz(g, you.id),
      players: [...this.#people.values()].map(({ id, name, color, version }) => {
        const p = g.players.find(o => o.id === id)!;
        return { id, name, color, version, plays: id !== g.host || g.settings.hostPlays, online: p.online, team: p.team, side: sideOf(g, id), score: scoreOf(g, id) };
      }),
      teams: g.teams, draft: g.draft, settings: g.settings, phase: g.phase, question: g.question, openId: g.openId, rounds: g.rounds,
      msLeft: g.endsAt == null ? null : Math.max(0, g.endsAt - now), msTotal: seconds && seconds * 1000,
      buzzer: g.buzzer, timeUp: g.timeUp, reopened: g.reopened, missed: g.missed, eligible: g.eligible,
      referee: g.referee, judge: judgeOf(g), winner: g.result?.player ?? null, leaders: leaders(g),
      tiebreak: !!g.tiebreak, canUndo: !!g.undo, canNext: canNext(g),
    };
  }
}
