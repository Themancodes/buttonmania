// What this device remembers.
import { useEffect, useState } from 'preact/hooks';
import type { Lang, Settings } from '../../shared/types.ts';

type Prefs = { sound: boolean; flash: boolean; lang?: Lang; name?: string };
export type Template = { name: string; settings: Settings };

const read = <T>(key: string, fallback: T): T => { try { return { ...fallback, ...JSON.parse(localStorage.getItem(`bm:${key}`) ?? 'null') }; } catch { return fallback; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(`bm:${key}`, JSON.stringify(value)); } catch { /* private mode: it just is not remembered */ } };

let current = read<Prefs>('prefs', { sound: true, flash: true });
const listeners = new Set<() => void>();
export const prefs = () => current;
export function setPrefs(change: Partial<Prefs>) { current = { ...current, ...change }; write('prefs', current); listeners.forEach(f => f()); }
/** Redraws the component when a preference changes. */
export function usePrefs() {
  const [, redraw] = useState({});
  useEffect(() => { const f = () => redraw({}); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return current;
}

export const templates = () => Object.values(read<Record<string, Template>>('templates', {}));
export const saveTemplate = (one: Template) => write('templates', { ...read('templates', {}), [one.name]: one });
export const deleteTemplate = (name: string) => { const { [name]: _, ...rest } = read<Record<string, Template>>('templates', {}); write('templates', rest); };

// the secret that lets this device return as the same player, for the last few sessions
export const tokenFor = (slug: string) => read<Record<string, string>>('tokens', {})[slug];
export function setToken(slug: string, token: string | null) {
  const { [slug]: _, ...rest } = read<Record<string, string>>('tokens', {});
  write('tokens', Object.fromEntries([...Object.entries(rest).slice(-9), ...token ? [[slug, token]] : []]));
}
