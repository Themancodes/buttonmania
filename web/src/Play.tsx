import { useEffect, useState } from 'preact/hooks';
import type { State } from '../../shared/types.ts';
import { lang, t } from './i18n.ts';
import { Code, People, Profile } from './Lobby.tsx';
import { buzz, forgetReferee, goHome, send, useLive } from './net.ts';
import { Atom, Center, colorOf, Dot, nameOf, Ring, Seconds, Sheet, teamName, Toggle, vars } from './parts.tsx';
import { setPrefs, usePrefs } from './prefs.ts';
import { Rules } from './Setup.tsx';

const byId = (s: State, id: string | null) => s.players.find(p => p.id === id);
const sideName = (s: State, p: State['players'][number]) => p.team != null ? teamName(s, p.team) : nameOf(p);
/** One line per team or player, best first. */
function standings(s: State) {
  const sides = new Map<string, { side: string; name: string; score: number; color: string }>();
  for (const p of s.players) if (p.plays && !sides.has(p.side))
    sides.set(p.side, { side: p.side, name: sideName(s, p), score: p.score, color: colorOf(p, s.session) });
  return [...sides.values()].sort((a, b) => b.score - a.score);
}

export function Play({ s }: { s: State }) {
  const { endsAt, needReferee, online } = useLive(), { flash } = usePrefs();
  const [menu, setMenu] = useState(false), [profile, setProfile] = useState(false), [picked, setPicked] = useState<string[]>([]), [sent, setSent] = useState(0);
  const me = byId(s, s.you)!, isHost = s.you === s.host, who = byId(s, s.buzzer), mine = s.phase === 'answering' && s.buzzer === s.you;
  const answering = s.phase === 'answering', iJudge = answering && s.judge === s.you, myColor = colorOf(me, s.session);
  if (profile) return <Profile s={s} onClose={() => setProfile(false)} />;
  if (s.phase === 'over') return <Over s={s} />;

  const lostReferee = isHost && answering && s.judge !== s.host && !byId(s, s.judge)?.online;
  const status = answering ? iJudge ? t(s.timeUp ? 'timeUpJudge' : 'youJudge') : s.timeUp ? t('timeUp') : ''
    : s.phase === 'result' ? '' : s.phase === 'decide' ? t(isHost ? 'reopenAsk' : 'hostDecides')
    : !byId(s, s.host)!.online ? t('hostGone')
    : s.phase === 'open' ? s.canBuzz || !me.plays ? '' : s.referee === s.you ? t('refereeText') : s.missed.includes(me.side) ? t('outThis') : t('notPicked')
    : s.referee === s.you ? t('refereeText') : isHost ? t('readAloud') : t('waitOpen');
  const custom = isHost && s.phase === 'ready' && s.settings.mode === 'custom' && !s.tiebreak;
  const players = s.players.filter(p => p.plays), chosen = picked.filter(id => players.some(p => p.id === id));

  const middle = answering && who
    ? mine ? <Ring endsAt={endsAt} total={s.msTotal} style={vars({ '--l': '#fff' })}><Center text={t(s.reopened ? 'yourTurn' : 'first')} sub={s.timeUp ? t('timeUp') : t('answerNow')} /></Ring>
      : <Atom name={nameOf(who)} sub={t('answering')} color={colorOf(who, s.session)} />
    : s.phase === 'result' ? <Ring full={!!s.winner} style={vars({ '--l': 'var(--c)' })}><Center text={s.winner ? '+1' : '0'} sub={s.winner ? t('pointFor', { name: sideName(s, byId(s, s.winner)!) }) : t('nobody')} /></Ring>
    : me.plays ? <Ring endsAt={s.phase === 'open' ? endsAt : null} total={s.msTotal}>
        <button class={`buzz ${sent === s.openId && s.canBuzz ? 'sent' : ''}`} disabled={!s.canBuzz} onPointerDown={() => { if (buzz()) setSent(s.openId); }} onKeyDown={e => { if ((e.key === ' ' || e.key === 'Enter') && buzz()) setSent(s.openId); }}>{t(s.canBuzz ? 'buzz' : 'waitButton')}</button></Ring>
    : <Ring endsAt={s.phase === 'open' ? endsAt : null} total={s.msTotal}><div class="mid count"><span class="d"><Seconds endsAt={s.phase === 'open' ? endsAt : null} /></span></div></Ring>;
  const tint = s.phase === 'result' ? colorOf(byId(s, s.winner), s.session) : answering && who ? colorOf(who, s.session) : myColor;

  return <main class={`screen play ${mine ? 'win' : ''} ${flash ? '' : 'calm'} ${custom || lostReferee ? 'picking' : ''}`} style={vars({ '--c': tint })}>
    <header><button class="link auto" onClick={() => setMenu(true)}>{t('menu')}</button><b>{s.tiebreak ? t('extra') : t('question', { n: s.question + (s.phase === 'ready' ? 1 : 0) })}</b></header>
    <div class="scores" role="list" aria-label={t('score')}>{standings(s).sort((a, b) => me.plays ? +(b.side === me.side) - +(a.side === me.side) : 0).map(o => <span role="listitem" key={o.side} class={o.side === me.side && me.plays ? 'mine' : ''}><Dot color={o.color} />{o.name} <b>{o.score}</b></span>)}</div>
    <div class="grow">{middle}
      <p class="under">{(s.phase === 'open' && me.plays || answering && !s.timeUp && endsAt != null) && <><b class="d"><Seconds endsAt={endsAt} /></b> {t(answering ? 'secondsAnswer' : 'secondsBuzz')}</>}</p>
      <p class="status" role="status">{status}</p>
      {s.referee && s.referee !== s.you && !answering && <p class="dim">{t('refereeIs', { name: nameOf(byId(s, s.referee)) })}</p>}
    </div>
    {custom && <><p class="dim">{t('pickPlayers')}</p><div class="chips">{players.map(p => { const on = chosen.includes(p.id); return <button class="chip" aria-pressed={on} key={p.id} onClick={() => setPicked(now => now.includes(p.id) ? now.filter(id => id !== p.id) : [...now, p.id])}><Dot color={colorOf(p, s.session)} />{nameOf(p)}</button>; })}</div></>}
    {iJudge && <div class="row"><button class="alt" onClick={() => send({ t: 'judge', openId: s.openId, correct: false })}>{t('wrong')}</button><button onClick={() => send({ t: 'judge', openId: s.openId, correct: true })}>{t('correct')}</button></div>}
    {isHost && s.phase === 'decide' && <div class="row"><button class="alt" onClick={() => send({ t: 'decide', reopen: false })}>{t('noReopen')}</button><button onClick={() => send({ t: 'decide', reopen: true })}>{t('yesReopen')}</button></div>}
    {isHost && (s.phase === 'ready' || s.canNext) && <button disabled={custom && chosen.length < 2} onClick={() => send(custom ? { t: 'open', picked: chosen } : { t: 'open' })}>{t(s.phase === 'ready' ? 'open' : 'openEarly')}</button>}
    {isHost && <div class="row tools">
      {['open', 'answering', 'decide'].includes(s.phase) && <button class="link" onClick={() => send({ t: 'skip' })}>{t('skip')}</button>}
      {s.canUndo && !answering && <button class="link" onClick={() => send({ t: 'undo' })}>{t('undo')}</button>}
    </div>}
    {lostReferee && <><p class="dim">{t('refereeGone')}</p><Referees s={s} /></>}
    {needReferee && <Sheet title={t('pickReferee')} onClose={forgetReferee}><Referees s={s} /></Sheet>}
    {menu && <Menu s={s} onClose={() => setMenu(false)} onProfile={() => { setMenu(false); setProfile(true); }} />}
    {!online && <div class="offline" role="status">{t('reconnecting')}</div>}
  </main>;
}

function Referees({ s }: { s: State }) {
  const host = byId(s, s.host)!;
  return <div class="chips">{s.players.filter(p => p.side !== host.side && p.online).map(p => <button class="chip" aria-pressed={s.referee === p.id} key={p.id} onClick={() => send({ t: 'referee', player: p.id })}><Dot color={colorOf(p, s.session)} />{nameOf(p)}</button>)}</div>;
}

function Menu({ s, onClose, onProfile }: { s: State; onClose: () => void; onProfile: () => void }) {
  const isHost = s.you === s.host, me = byId(s, s.you)!, { sound, flash } = usePrefs();
  return <Sheet title={t('menu')} onClose={onClose}>
    {isHost && <>
      <details><summary>{t('showCode')}</summary><div class="stack"><Code s={s} /></div></details>
      <details><summary>{t('players')}</summary><People s={s} /><Toggle label={t('doorOpen')} on={s.session.doorOpen} onChange={open => send({ t: 'door', open })} /></details>
      {s.phase === 'ready' && <details><summary>{t('editSettings')}</summary><Rules s={s} inGame /></details>}
      {s.phase === 'ready' && s.settings.hostPlays && s.settings.mode !== 'custom' && <details><summary>{t('referee')}</summary><Referees s={s} /></details>}
    </>}
    {me.plays && <button class="alt" onClick={onProfile}>{t('changeProfile')}</button>}
    <Toggle label={t('sound')} on={sound} onChange={sound => setPrefs({ sound })} />
    <Toggle label={t('flash')} on={flash} onChange={flash => setPrefs({ flash })} />
    <button class="alt" onClick={() => setPrefs({ lang: lang() === 'en' ? 'es' : 'en' })}>{lang() === 'en' ? 'Español' : 'English'}</button>
    {isHost ? <button class="alt danger" onClick={() => { if (confirm(t('endSure'))) { send({ t: 'end' }); onClose(); } }}>{t('end')}</button>
      : <button class="alt danger" onClick={() => { if (confirm(t('leaveSure'))) send({ t: 'leave' }); }}>{t('leave')}</button>}
  </Sheet>;
}

function Over({ s }: { s: State }) {
  const all = standings(s), best = all.filter(o => s.leaders.includes(o.side)), tie = best.length > 1, isHost = s.you === s.host;
  useEffect(() => { scrollTo(0, 0); }, []);
  return <main class="screen" style={vars({ '--c': tie ? '#fff' : best[0]?.color ?? '#fff', '--l': 'var(--c)' })}>
    <h1 class="small">{s.session.name}</h1>
    <Ring full><Center text={tie ? t('tie') : best[0]?.name ?? ''} sub={tie ? best.map(o => o.name).join(', ') : t('wins')} /></Ring>
    <ol class="final">{all.map(o => <li key={o.side}><Dot color={o.color} /><b>{o.name}</b><span class="d">{o.score}</span></li>)}</ol>
    <div class="grow" />
    {isHost ? <>
      {tie && <button onClick={() => send({ t: 'tiebreak' })}>{t('extraQuestion')}</button>}
      <button class={tie ? 'alt' : ''} onClick={() => send({ t: 'again' })}>{t('playAgain')}</button>
      {s.canUndo && <button class="link" onClick={() => send({ t: 'undo' })}>{t('undo')}</button>}
      <button class="link" onClick={() => { if (confirm(t('closeSure'))) { send({ t: 'close' }); goHome(); } }}>{t('closeSession')}</button>
    </> : <button class="link" onClick={() => { if (confirm(t('leaveSure'))) send({ t: 'leave' }); }}>{t('leave')}</button>}
  </main>;
}
