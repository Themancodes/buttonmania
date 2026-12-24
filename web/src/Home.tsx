import { useState } from 'preact/hooks';
import { color, PALETTES, type PaletteName } from '../../shared/colors.ts';
import { slugOf } from '../../shared/slug.ts';
import { DEFAULTS } from '../../shared/types.ts';
import { lang, t } from './i18n.ts';
import { create, enter } from './net.ts';
import { Choice, Field, Toggle, vars } from './parts.tsx';
import { setPrefs, templates } from './prefs.ts';

export function Home() {
  const [page, setPage] = useState<'home' | 'join' | 'new'>('home');
  if (page === 'join') return <Join back={() => setPage('home')} />;
  if (page === 'new') return <NewSession back={() => setPage('home')} />;
  return <main class="screen">
    <button class="link corner" onClick={() => setPrefs({ lang: lang() === 'en' ? 'es' : 'en' })}>{lang() === 'en' ? 'Español' : 'English'}</button>
    <div class="grow"><h1 class="logo">Button<br />Mania<span class="red">.</span></h1><p class="dim">{t('tagline')}</p></div>
    <button onClick={() => setPage('new')}>{t('host')}</button>
    <button class="alt" onClick={() => setPage('join')}>{t('join')}</button>
  </main>;
}

function Join({ back }: { back: () => void }) {
  const [words, setWords] = useState('');
  return <form class="screen" onSubmit={e => {
    e.preventDefault();
    const slug = slugOf(words);
    if (!slug) return;
    history.pushState(null, '', `/${slug}`); enter(slug);
  }}>
    <h1 class="small">{t('joinTitle')}</h1>
    <p class="dim">{t('joinHint')}</p>
    <Field label={t('twoWords')} value={words} maxLength={60} autocapitalize="none" spellcheck={false} enterkeyhint="go" autofocus onInput={e => setWords(e.currentTarget.value)} />
    <div class="grow" />
    <button>{t('send')}</button>
    <button type="button" class="link" onClick={back}>{t('back')}</button>
  </form>;
}

function NewSession({ back }: { back: () => void }) {
  const saved = templates();
  const [name, setName] = useState(t('defaultSession')), [password, setPassword] = useState(''), [palette, setPalette] = useState<PaletteName>('Neon');
  const [unique, setUnique] = useState(false), [template, setTemplate] = useState(''), [busy, setBusy] = useState(false);
  const shades = Array.from({ length: unique ? 256 : 16 }, (_, i) => color(i % 16, PALETTES[palette], unique ? i >> 4 : undefined));
  return <form class="screen" onSubmit={e => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setTimeout(setBusy, 3000, false);
    create({ t: 'create', name: name.trim() || t('defaultSession'), password, lang: lang(), look: { palette, unique }, settings: saved.find(o => o.name === template)?.settings ?? DEFAULTS });
  }}>
    <h1 class="small">{t('newSession')}</h1>
    <Field label={t('sessionName')} value={name} maxLength={24} onInput={e => setName(e.currentTarget.value)} />
    <Field label={t('password')} hint={t('optional')} value={password} maxLength={24} autocapitalize="none" spellcheck={false} onInput={e => setPassword(e.currentTarget.value)} />
    <Choice label={t('colors')} value={palette} options={(Object.keys(PALETTES) as PaletteName[]).map(p => [p, t(p)])} onChange={setPalette} />
    <div class={unique ? 'sw all' : 'sw'} aria-hidden="true">{shades.map((c, i) => <i key={i} style={vars({ '--c': c })} />)}</div>
    <Toggle label={t('unique')} on={unique} onChange={setUnique} />
    {saved.length > 0 && <Choice label={t('template')} value={template} options={[['', t('standard')], ...saved.map(o => [o.name, o.name] as [string, string])]} onChange={setTemplate} />}
    <div class="grow" />
    <button disabled={busy}>{t('create')}</button>
    <button type="button" class="link" onClick={back}>{t('back')}</button>
  </form>;
}
