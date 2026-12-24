import { useState } from 'preact/hooks';
import type { Settings, State } from '../../shared/types.ts';
import { t } from './i18n.ts';
import { note, send } from './net.ts';
import { Choice, colorOf, Dot, Field, nameOf, Stepper, teamName, Toggle } from './parts.tsx';
import { deleteTemplate, saveTemplate, templates } from './prefs.ts';

const MODES = ['free', 'teams', 'custom'] as const;

/** Everything about the rules. `mode` is hidden during a game, where it cannot change. */
export function Rules({ s, inGame }: { s: State; inGame?: boolean }) {
  const { settings } = s, [name, setName] = useState(''), [, redraw] = useState({});
  const change = (part: Partial<Settings>) => send({ t: 'settings', settings: { ...settings, ...part } });
  const saved = templates();
  return <>
    {!inGame && <>
      {saved.length > 0 && <div class="chips">{saved.map(o => <button class="chip" key={o.name} onClick={() => change(o.settings)}>{o.name}</button>)}</div>}
      <div class="cards" role="radiogroup" aria-label={t('mode')}>{MODES.map(m => <button key={m} role="radio" aria-checked={settings.mode === m} class="card" onClick={() => change({ mode: m })}><b class="d">{t(m)}</b><small>{t(`${m}Text`)}</small></button>)}</div>
    </>}
    <Toggle label={t('hostPlays')} sub={t('hostPlaysText')} on={settings.hostPlays} onChange={hostPlays => change({ hostPlays })} />
    <Choice label={t('gameEnds')} value={settings.end} options={[['points', t('endPoints')], ['rounds', t('endRounds')], ['host', t('endHost')]]} onChange={end => change({ end })} />
    {settings.end !== 'host' && <Stepper label={t(settings.end === 'points' ? 'points' : 'questions')} value={settings.endAt} min={1} max={999} onChange={endAt => change({ endAt })} />}
    <Choice label={t('wrongAnswer')} value={settings.wrong} options={[['none', t('noPenalty')], ['minus', t('minus')]]} onChange={wrong => change({ wrong })} />
    <details><summary>{t('advanced')}</summary>
      <Choice label={t('afterWrong')} value={settings.afterWrong} options={[['reopen', t('reopen')], ['end', t('endQuestion')], ['ask', t('ask')]]} onChange={afterWrong => change({ afterWrong })} />
      {settings.hostPlays && <Choice label={t('referee')} value={settings.referee} options={[['rotate', t('rotate')], ['fixed', t('fixed')]]} onChange={referee => change({ referee })} />}
      <Stepper label={t('buzzTime')} value={settings.buzzSeconds} min={5} max={120} step={5} onChange={buzzSeconds => change({ buzzSeconds })} />
      <Stepper label={t('answerTime')} value={settings.answerSeconds} min={5} max={300} step={5} onChange={answerSeconds => change({ answerSeconds })} />
      {!inGame && <>
        <form class="row" onSubmit={e => { e.preventDefault(); if (!name.trim()) return; saveTemplate({ name: name.trim(), settings }); setName(''); note(t('saved')); }}>
          <Field label={t('templateName')} value={name} maxLength={24} onInput={e => setName(e.currentTarget.value)} /><button class="alt auto">{t('save')}</button>
        </form>
        {saved.map(o => <div class="pl" key={o.name}><b>{o.name}</b><button class="link auto" onClick={() => { deleteTemplate(o.name); redraw({}); }}>{t('deleteTemplate')}</button></div>)}
      </>}
    </details>
  </>;
}

/** The teams as they are. Captains pick here in turns, the host can move people. */
export function Teams({ s }: { s: State }) {
  const isHost = s.you === s.host, people = s.players.filter(p => p.plays), picker = s.draft != null ? s.players.find(p => p.id === s.teams[s.draft!].captain) : null;
  const mine = s.draft != null && (picker?.id === s.you || isHost), waiting = people.filter(p => p.team == null);
  return <section class="teams">
    {s.draft != null && <>
      <p role="status"><b>{picker?.id === s.you ? t('youPick') : t('picks', { name: picker ? nameOf(picker) : teamName(s, s.draft) })}</b></p>
      <div class="chips">{waiting.map(p => <button class="chip" key={p.id} disabled={!mine} onClick={() => send({ t: 'pick', player: p.id })}><Dot color={colorOf(p, s.session)} />{nameOf(p)}</button>)}</div>
    </>}
    <div class="cards">{s.teams.map((team, i) => {
      const canName = isHost || team.captain === s.you;
      return <div class={`card ${s.draft === i ? 'now' : ''}`} key={i}>
        {canName ? <input class="d tname" aria-label={t('teamName')} value={team.name} placeholder={t('team', { n: i + 1 })} maxLength={20} onChange={e => send({ t: 'teamName', team: i, name: e.currentTarget.value.trim() })} /> : <b class="d">{teamName(s, i)}</b>}
        <div class="chips">{people.filter(p => p.team === i).map(p => <button class="chip" key={p.id} disabled={!isHost || s.draft != null} onClick={() => send({ t: 'move', player: p.id, team: (i + 1) % s.teams.length })}><Dot color={colorOf(p, s.session)} />{nameOf(p)}{team.captain === p.id && <small> {t('captain')}</small>}</button>)}</div>
      </div>;
    })}</div>
    {isHost && s.draft == null && <p class="dim">{t('moveHint')}</p>}
  </section>;
}

function MakeTeams({ s }: { s: State }) {
  const people = s.players.filter(p => p.plays), [count, setCount] = useState(2), [captains, setCaptains] = useState<string[] | null>(null);
  const chosen = captains?.filter(id => people.some(p => p.id === id));
  return <section>
    <h2>{t('howTeams')}</h2>
    {chosen ? <>
      <p class="dim">{t('chooseCaptains')}</p>
      <div class="chips">{people.map(p => { const on = chosen.includes(p.id); return <button class="chip" aria-pressed={on} key={p.id} onClick={() => setCaptains(now => now!.includes(p.id) ? now!.filter(id => id !== p.id) : [...now!.filter(id => people.some(o => o.id === id)), p.id].slice(0, 8))}><Dot color={colorOf(p, s.session)} />{nameOf(p)}</button>; })}</div>
      <div class="row"><button class="alt" onClick={() => setCaptains(null)}>{t('cancel')}</button><button disabled={chosen.length < 2} onClick={() => { send({ t: 'draft', captains: chosen }); setCaptains(null); }}>{t('startPicking')}</button></div>
    </> : <>
      <Stepper label={t('numTeams')} value={count} min={2} max={8} onChange={setCount} />
      <div class="row"><button class="alt" onClick={() => send({ t: 'shuffle', teams: count })}>{t('shuffle')}</button><button class="alt" onClick={() => setCaptains([])}>{t('captainsPick')}</button></div>
    </>}
    {s.teams.length > 0 && !chosen && <Teams s={s} />}
  </section>;
}

export function Setup({ s, onBack, onProfile }: { s: State; onBack: () => void; onProfile: () => void }) {
  const me = s.players.find(p => p.id === s.you)!, needsMe = s.settings.hostPlays && me.color == null;
  return <main class="screen">
    <h1 class="small">{t('mode')}</h1>
    <Rules s={s} />
    {s.settings.hostPlays && <button class="pl" onClick={onProfile}><Dot color={colorOf(me, s.session)} /><b>{me.name || t('yourProfile')}</b><span>{t('edit')}</span></button>}
    {s.settings.mode === 'teams' && <MakeTeams s={s} />}
    <div class="grow" />
    <button class="stick" onClick={() => needsMe ? onProfile() : send({ t: 'start' })}>{needsMe ? t('yourProfile') : t('start')}</button>
    <button class="link" onClick={onBack}>{t('back')}</button>
  </main>;
}
