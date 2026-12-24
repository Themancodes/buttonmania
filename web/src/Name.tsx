import { useEffect, useRef, useState } from 'preact/hooks';
import { PALETTES } from '../../shared/colors.ts';
import type { SessionInfo } from '../../shared/types.ts';
import { mountDial } from './dial.ts';
import { t, type Key } from './i18n.ts';
import { prefs, setPrefs } from './prefs.ts';
import { vars } from './parts.tsx';

export function NameScreen({ session, version, taken, name: initial, color, button, onDone, onBack }: {
  session: SessionInfo; version: number; taken: { color: number; name: string }[]; name?: string; color?: number | null; button: string;
  onDone: (name: string, color: number) => void; onBack?: () => void;
}) {
  const [name, setName] = useState(initial ?? prefs().name ?? '');
  const screen = useRef<HTMLFormElement>(null), dial = useRef<HTMLDivElement>(null), label = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const control = useRef<ReturnType<typeof mountDial> | null>(null);
  const mine = session.look.unique ? version : undefined;
  useEffect(() => {
    // everyone starts somewhere else, so fewer people want the same color
    const free = Array.from({ length: 16 }, (_, i) => i).filter(i => !taken.some(o => o.color === i));
    control.current = mountDial(dial.current!, screen.current!, label.current!, {
      palette: PALETTES[session.look.palette], version: mine, start: color ?? free[Math.floor(Math.random() * free.length)] ?? 0,
      name: c => t(c as Key), lost: (by, c) => t('gotColor', { name: by, color: c }),
    });
    return () => control.current!.stop();
  }, []);
  useEffect(() => { control.current!.version(mine); }, [mine]);
  useEffect(() => { control.current!.taken(taken); }, [JSON.stringify(taken)]);
  const size = [...name].length > 10 ? `${Math.max(17, 360 / [...name].length)}px` : undefined;
  return <form class="screen who" ref={screen} onSubmit={e => {
    e.preventDefault();
    if (!name.trim()) return input.current!.focus();
    setPrefs({ name: name.trim() }); onDone(name, control.current!.color());
  }}>
    <h1 class="small">{t('yourName')}</h1>
    <label class="nm"><input ref={input} aria-label={t('nameLabel')} placeholder={t('typeHere')} value={name} maxLength={20} autocomplete="off" autocapitalize="words" spellcheck={false} enterkeyhint="done" style={{ fontSize: size }} onInput={e => setName(e.currentTarget.value)} /></label>
    <div class="pb"><div class="art">{Array.from({ length: 60 }, (_, i) => <i key={i} style={vars({ '--i': i })} />)}<div class="disc" /></div><div class="tint" /><div class="pt">{t('buzz')}</div></div>
    <div class="pick" ref={label} />
    <div class="dial" ref={dial} role="slider" tabIndex={0} aria-label={t('colorLabel')} aria-valuemin={1} aria-valuemax={16}><canvas /><span /></div>
    <button class="go">{button}</button>
    {onBack && <button type="button" class="link" onClick={onBack}>{t('back')}</button>}
  </form>;
}
