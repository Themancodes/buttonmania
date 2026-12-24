import { useMemo, useState } from 'preact/hooks';
import { encode } from 'uqr';
import type { PlayerView, State } from '../../shared/types.ts';
import { t } from './i18n.ts';
import { goHome, note, send } from './net.ts';
import { NameScreen } from './Name.tsx';
import { colorOf, Dot, Field, nameOf, Sheet, teamName, Toggle, vars } from './parts.tsx';
import { Setup, Teams } from './Setup.tsx';

const LIGHTS = [['#19d3ff', 118, 7.5, 0], ['#ff4fd8', 112, 9, -6], ['#9b6bff', 84, 6.2, -3.4], ['#19d3ff', 70, 8.2, -11], ['#ff4fd8', 66, 5.6, -8]] as const;

export function Code({ s }: { s: State }) {
  const { url, words } = s.session;
  const { path, size } = useMemo(() => {
    const { data, size } = encode(url, { ecc: 'M', border: 0 });
    let path = '';
    data.forEach((row, y) => row.forEach((on, x) => { if (on) path += `M${x} ${y}h1v1h-1z`; }));
    return { path, size };
  }, [url]);
  const colors = s.players.filter(p => p.color != null).map(p => colorOf(p, s.session));
  const share = async () => {
    // both need HTTPS, so on the local network the link is there to copy by hand
    if (navigator.share) { navigator.share({ title: 'ButtonMania', url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); note(t('copied')); } catch { note(t('copyThis')); }
  };
  return <>
    <div class="qrw">
      <div aria-hidden="true">{LIGHTS.map(([c, w, time, o], i) => <div class="lit" key={i} style={vars({ '--c': colors.length ? colors[i % colors.length] : c, '--w': `${w * 1.25}px`, '--s': `${time}s`, '--o': `${o - 20}s` })}><b><u /></b></div>)}</div>
      <svg class="qr" viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label={url} shape-rendering="crispEdges"><path d={path} /></svg>
    </div>
    <div class="d glow words">{words[0]}<br />{words[1]}</div>
    <p class="url">{url.replace(/^https?:\/\//, '')}</p>
    <button class="alt" onClick={share}>{t('share')}</button>
  </>;
}

/** Everyone in the session. The host can tap a name to rename or remove. */
export function People({ s }: { s: State }) {
  const [editing, setEditing] = useState<string | null>(null), isHost = s.you === s.host;
  const people = s.players.filter(p => p.plays), one = people.find(p => p.id === editing);
  return <div class="people">
    {!people.length && <p class="dim">{t('noPlayers')}</p>}
    {people.map(p => {
      const line = <><Dot color={colorOf(p, s.session)} /><b>{nameOf(p)}</b><small>{[p.id === s.you && t('you'), p.team != null && teamName(s, p.team), !p.online && t('offline')].filter(Boolean).join(' · ')}</small></>;
      return isHost && p.id !== s.you ? <button class="pl" key={p.id} onClick={() => setEditing(p.id)}>{line}<span>{t('edit')}</span></button> : <div class="pl" key={p.id}>{line}</div>;
    })}
    {one && <Edit p={one} onClose={() => setEditing(null)} />}
  </div>;
}
function Edit({ p, onClose }: { p: PlayerView; onClose: () => void }) {
  const [name, setName] = useState(p.name);
  return <Sheet title={p.name} onClose={() => { if (name.trim() && name.trim() !== p.name) send({ t: 'rename', id: p.id, name }); onClose(); }}>
    <Field label={t('rename')} value={name} maxLength={20} onInput={e => setName(e.currentTarget.value)} />
    <button class="alt danger" onClick={() => { if (confirm(t('removeSure', { name: p.name }))) { send({ t: 'remove', id: p.id }); onClose(); } }}>{t('remove')}</button>
  </Sheet>;
}

/** Changing your own name and color, also how a playing host gets theirs. */
export function Profile({ s, onClose }: { s: State; onClose: () => void }) {
  const me = s.players.find(p => p.id === s.you)!;
  const taken = s.session.look.unique ? [] : s.players.filter(p => p.id !== s.you && p.plays && p.color != null).map(p => ({ color: p.color!, name: p.name }));
  return <NameScreen session={s.session} version={me.version} taken={taken} name={me.name || undefined} color={me.color} button={t('saveProfile')}
    onDone={(name, color) => { send({ t: 'profile', name, color }); onClose(); }} onBack={onClose} />;
}

export function Lobby({ s }: { s: State }) {
  const [page, setPage] = useState<'lobby' | 'setup' | 'profile'>('lobby');
  const me = s.players.find(p => p.id === s.you)!, isHost = s.you === s.host;
  if (page === 'profile') return <Profile s={s} onClose={() => setPage(isHost ? 'setup' : 'lobby')} />;
  if (isHost && page === 'setup') return <Setup s={s} onBack={() => setPage('lobby')} onProfile={() => setPage('profile')} />;
  if (isHost) return <main class="screen">
    <h1 class="small">{s.session.name}</h1>
    <Code s={s} />
    <People s={s} />
    <Toggle label={t('doorOpen')} on={s.session.doorOpen} onChange={open => send({ t: 'door', open })} />
    <div class="grow" />
    <button class="stick" onClick={() => setPage('setup')}>{t('chooseMode')}</button>
    <button class="link" onClick={() => { if (confirm(t('closeSure'))) { send({ t: 'close' }); goHome(); } }}>{t('closeSession')}</button>
  </main>;
  return <main class="screen" style={vars({ '--c': colorOf(me, s.session) })}>
    <h1 class="small">{s.session.name}</h1>
    <div class="d glow me">{me.name}</div>
    <p class="dim" role="status">{s.players.find(p => p.id === s.host)?.online ? t('waitHost') : t('hostGone')}</p>
    {s.teams.length > 0 && <Teams s={s} />}
    <People s={s} />
    <div class="grow" />
    <button class="alt" onClick={() => setPage('profile')}>{t('changeProfile')}</button>
    <button class="link" onClick={() => { if (confirm(t('leaveSure'))) send({ t: 'leave' }); }}>{t('leave')}</button>
  </main>;
}
