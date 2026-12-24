// Pieces shared by several screens.
import type { ComponentChildren, CSSProperties, JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { color, PALETTES } from '../../shared/colors.ts';
import type { PlayerView, SessionInfo, State } from '../../shared/types.ts';
import { t } from './i18n.ts';

export const vars = (values: Record<string, string | number>) => values as CSSProperties;
export const colorOf = (p: PlayerView | undefined, session: SessionInfo) =>
  p?.color == null ? '#fff' : color(p.color, PALETTES[session.look.palette], session.look.unique ? p.version : undefined);
export const nameOf = (p: PlayerView | undefined) => p?.name || t('hostTag');
export const teamName = (s: State, team: number) => s.teams[team]?.name || t('team', { n: team + 1 });
/** Dot letters shrink so the longest word always fits. 68 is the free width inside the ring. */
const fit = (text: string, max = 14) => `${Math.min(max, 68 / (.64 * Math.max(...text.split(/\s+/).map(w => [...w].length))))}cqw`;

/** 60 lights that go dark clockwise. Updated directly, so the screen around it is never redrawn. */
export function Ring({ endsAt, total, full, cls = '', style, children }: { endsAt?: number | null; total?: number | null; full?: boolean; cls?: string; style?: CSSProperties; children?: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ring = ref.current!, dots = ring.querySelectorAll('i');
    let shown = -1;
    const paint = () => {
      const left = endsAt == null ? 0 : Math.max(0, endsAt - performance.now()), lit = full ? 60 : Math.ceil(left / (total || 1) * 60 - .05);
      ring.classList.toggle('last', !full && endsAt != null && left <= 5000);
      if (lit !== shown) { shown = lit; dots.forEach((d, i) => d.classList.toggle('on', i >= 60 - lit)); }
    };
    paint();
    if (endsAt == null || full) return;
    const timer = setInterval(paint, 100);
    return () => clearInterval(timer);
  }, [endsAt, total, full, cls]);
  return <div class={`ring ${cls}`} style={style} ref={ref}>{DOTS}{children}</div>;
}
const DOTS = Array.from({ length: 60 }, (_, i) => <i key={i} style={vars({ '--i': i })} />);

export function Seconds({ endsAt }: { endsAt: number | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const paint = () => {
      const left = endsAt == null ? 0 : Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)), text = endsAt == null ? '' : String(left);
      if (ref.current!.textContent !== text) ref.current!.textContent = text;
      ref.current!.classList.toggle('red', endsAt != null && left <= 5);
    };
    paint();
    const timer = setInterval(paint, 100);
    return () => clearInterval(timer);
  }, [endsAt]);
  return <span ref={ref} aria-hidden="true" />;
}

/** Lights orbiting the name of whoever is answering. */
export function Atom({ name, sub, color }: { name: string; sub: string; color: string }) {
  return <div class="atom" style={vars({ '--c': color })}>
    {[0, 60, 120].map((r, j) => <div class="orb" key={r} style={vars({ '--r': `${r}deg`, '--o': `${-9 - j * .73}s` })}>
      {[0, 1, 2, 3, 4, 5, 6].map(n => <b key={n} style={vars({ '--t': n })}><u /></b>)}
    </div>)}
    <Center text={name} sub={sub} />
  </div>;
}
export const Center = ({ text, sub }: { text: string; sub?: ComponentChildren }) =>
  <div class="mid"><span class="glow" style={{ fontSize: fit(text) }}>{text}</span>{sub != null && <small>{sub}</small>}</div>;

export function Field({ label, hint, ...input }: { label: string; hint?: string } & JSX.IntrinsicElements['input']) {
  return <label class="f"><input placeholder=" " autocomplete="off" {...input} /><span>{label}</span>{hint && <em>{hint}</em>}</label>;
}
// Both of these jump back until the new value really arrives, since the server can say no.
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <label class="f"><select value={value} onChange={e => { const v = e.currentTarget.value as T; e.currentTarget.value = value; onChange(v); }}>
    {options.map(([v, text]) => <option key={v} value={v} selected={v === value}>{text}</option>)}
  </select><span>{label}</span></label>;
}
export function Toggle({ label, sub, on, onChange }: { label: string; sub?: string; on: boolean; onChange: (on: boolean) => void }) {
  return <label class="tg"><span>{label}{sub && <small>{sub}</small>}</span><input type="checkbox" role="switch" checked={on} onChange={e => { e.currentTarget.checked = on; onChange(!on); }} /></label>;
}
export function Stepper({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  const go = (d: number) => onChange(Math.min(max, Math.max(min, value + d)));
  return <div class="st" role="group" aria-label={label}><span>{label}</span>
    <button type="button" aria-label={`${label} -${step}`} disabled={value <= min} onClick={() => go(-step)}>-</button>
    <b class="d" aria-live="polite">{value}</b>
    <button type="button" aria-label={`${label} +${step}`} disabled={value >= max} onClick={() => go(step)}>+</button></div>;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); }, []);
  return <dialog ref={ref} class="sheet" aria-label={title} onClose={onClose} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div class="body"><h2>{title}</h2>{children}<button class="alt" onClick={onClose}>{t('done')}</button></div>
  </dialog>;
}
export const Dot = ({ color }: { color: string }) => <i class="dot" style={vars({ '--c': color })} />;
