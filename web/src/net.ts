// The one connection of this page, and the last thing the server said.
import { useEffect, useState } from 'preact/hooks';
import { connect, type Client } from '../../shared/client.ts';
import type { ClientMsg, ErrorCode, ServerMsg, State, Visitor } from '../../shared/types.ts';
import { react } from './feel.ts';
import { t, type Key } from './i18n.ts';
import { setToken, tokenFor } from './prefs.ts';

type Bye = Extract<ServerMsg, { t: 'bye' }>['reason'];
type Live = {
  slug: string | null; online: boolean; bye: Bye | null;
  view: State | Visitor | Extract<ServerMsg, { t: 'password' }> | null;
  endsAt: number | null; // on this device's own clock
  waitUntil: number; // password tries
  note: { text: string; id: number } | null;
  needReferee: boolean;
};
const EMPTY: Live = { slug: null, online: false, bye: null, view: null, endsAt: null, waitUntil: 0, note: null, needReferee: false };
let live = EMPTY, client: Client | null = null, noteTimer = 0;
const listeners = new Set<() => void>();
const set = (change: Partial<Live>) => { live = { ...live, ...change }; listeners.forEach(f => f()); };

export function useLive() {
  const [, redraw] = useState({});
  useEffect(() => { const f = () => redraw({}); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return live;
}
export function note(text: string) {
  clearTimeout(noteTimer);
  set({ note: { text, id: Date.now() } });
  noteTimer = window.setTimeout(() => set({ note: null }), 2600);
}

const MESSAGES: Partial<Record<ErrorCode, Key>> = {
  'need-players': 'e_needPlayers', 'need-teams': 'e_needTeams', 'name-taken': 'e_nameTaken', 'color-taken': 'e_colorTaken',
  'bad-name': 'e_badName', full: 'e_full', closed: 'closed', busy: 'e_busy', 'need-profile': 'e_needProfile', 'need-referee': 'pickReferee',
};
function receive(m: ServerMsg) {
  if (m.t === 'welcome') { setToken(m.slug, m.token); history.replaceState(null, '', `/${m.slug}`); set({ slug: m.slug }); }
  else if (m.t === 'state' || m.t === 'visitor') {
    const { slug } = m.session;
    if (live.slug !== slug) { set({ slug }); history.replaceState(null, '', `/${slug}`); } // typed without the dash
    if (m.t === 'visitor') setToken(slug, m.token);
    const before = live.view?.t === 'state' ? live.view : null;
    set({ view: m, endsAt: m.t === 'state' && m.msLeft != null ? performance.now() + m.msLeft : null, ...m.t === 'state' && m.phase !== 'ready' ? { needReferee: false } : {} });
    if (m.t === 'state') {
      react(before, m);
      if (before && m.you === m.host) for (const p of m.players) if (!before.players.some(o => o.id === p.id)) note(t('joined', { name: p.name }));
    }
  } else if (m.t === 'password') { setToken(live.slug!, m.token); set({ view: m, waitUntil: performance.now() + m.waitMs }); }
  else if (m.t === 'bye') { if (live.slug && m.reason !== 'replaced' && m.reason !== 'wait') setToken(live.slug, null); set({ bye: m.reason }); }
  else if (m.t === 'error') {
    if (m.for === 'buzz' || m.for === 'judge') return; // someone was faster, the screen already shows it
    if (m.code === 'need-referee') set({ needReferee: true });
    note(t(MESSAGES[m.code] ?? 'e_other'));
  }
}

const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
function start(slug: string | null, first: Extract<ClientMsg, { t: 'create' | 'hello' }>) {
  client?.close();
  live = { ...EMPTY, slug };
  client = connect({ url, first, onMessage: receive, onStatus: online => set({ online }) });
  set({});
}
export const create = (m: Extract<ClientMsg, { t: 'create' }>) => start(null, m);
export const enter = (slug: string) => start(slug, { t: 'hello', slug, token: tokenFor(slug) });
export function goHome() { client?.close(); client = null; history.replaceState(null, '', '/'); set(EMPTY); }
export function send(m: ClientMsg) { if (!client?.send(m)) note(t('reconnecting')); }
export const forgetReferee = () => set({ needReferee: false });
export const buzz = () => client?.buzz() ?? false;
export const password = (text: string) => client?.password(text);

const wake = () => { if (document.visibilityState === 'visible') client?.wake(); };
document.addEventListener('visibilitychange', wake);
addEventListener('online', wake); addEventListener('pageshow', wake);
