import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Home } from './Home.tsx';
import { lang, t, type Key } from './i18n.ts';
import { Lobby } from './Lobby.tsx';
import { NameScreen } from './Name.tsx';
import { enter, goHome, password, send, useLive } from './net.ts';
import { Field, Ring } from './parts.tsx';
import { Play } from './Play.tsx';
import { slugOf } from '../../shared/slug.ts';
import { usePrefs } from './prefs.ts';

const slugHere = () => slugOf(location.pathname);
const BYE: Record<string, [Key, Key?]> = {
  removed: ['removed'], left: ['left'], replaced: ['replaced', 'replacedText'], ended: ['ended'], 'not-found': ['notFound', 'notFoundText'], wait: ['tooMany', 'tooManyText'], resting: ['resting', 'restingText'],
};

function App() {
  const live = useLive(), { view, bye, slug, online } = live;
  usePrefs();
  document.documentElement.lang = lang();
  if (bye) {
    const [title, text] = BYE[bye];
    return <Message title={t(title)} text={text && t(text)}>
      {bye === 'replaced' && <button onClick={() => enter(slug ?? slugHere())}>{t('useHere')}</button>}
      <button class={bye === 'replaced' ? 'alt' : ''} onClick={goHome}>{t('home')}</button>
    </Message>;
  }
  if (!view) return slug || online || slugHere() ? <main class="screen"><div class="grow"><Ring full cls="pulse"><div class="mid"><small role="status">{t('connecting')}</small></div></Ring></div><button class="link" onClick={goHome}>{t('home')}</button></main> : <Home />;
  if (view.t === 'password') return <Password wrong={view.wrong} until={live.waitUntil} />;
  if (view.t === 'visitor') {
    if (view.full) return <Message title={t('full')} text={t('fullText')}><button onClick={goHome}>{t('home')}</button></Message>;
    if (!view.session.doorOpen) return <Message title={t('closed')} text={t('closedText')}><button onClick={goHome}>{t('home')}</button></Message>;
    return <NameScreen session={view.session} version={view.version} taken={view.taken} button={t('ready')} onDone={(name, color) => send({ t: 'join', name, color })} />;
  }
  return view.phase === 'lobby' ? <Lobby s={view} /> : <Play s={view} />;
}
function Message({ title, text, children }: { title: string; text?: string; children: preact.ComponentChildren }) {
  return <main class="screen"><div class="grow"><h1 class="msg">{title}</h1>{text && <p class="dim">{text}</p>}</div>{children}</main>;
}
function Password({ wrong, until }: { wrong: boolean; until: number }) {
  const [text, setText] = useState(''), [left, setLeft] = useState(0);
  useEffect(() => { const f = () => setLeft(Math.max(0, Math.ceil((until - performance.now()) / 1000))); f(); const timer = setInterval(f, 500); return () => clearInterval(timer); }, [until]);
  return <form class="screen" onSubmit={e => { e.preventDefault(); if (text && !left) password(text); }}>
    <h1 class="small">{t('passwordTitle')}</h1>
    <Field label={t('password')} value={text} maxLength={24} autocapitalize="none" spellcheck={false} autofocus enterkeyhint="go" onInput={e => setText(e.currentTarget.value)} />
    <p class="dim" role="status">{left ? t('wait', { n: left }) : wrong ? t('passwordWrong') : ''}</p>
    <div class="grow" /><button disabled={!!left}>{t('send')}</button><button type="button" class="link" onClick={goHome}>{t('home')}</button>
  </form>;
}
function Note() { const { note } = useLive(); return <div class="note" aria-live="polite">{note && <p key={note.id}>{note.text}</p>}</div>; }

const visit = () => { if (slugHere()) enter(slugHere()); else goHome(); };
addEventListener('popstate', visit);
if (slugHere()) enter(slugHere());
render(<><App /><Note /></>, document.getElementById('app')!);
