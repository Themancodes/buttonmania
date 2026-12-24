// What this device remembers.
import type { Lang, Settings } from '../../shared/types.ts';
import { store } from './store.ts';

type Prefs = { sound: boolean; flash: boolean; lang?: Lang; name?: string };
export type Template = { name: string; settings: Settings };

const read = <T>(key: string, fallback: T): T => { try { return { ...fallback, ...JSON.parse(localStorage.getItem(`bm:${key}`) ?? 'null') }; } catch { return fallback; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(`bm:${key}`, JSON.stringify(value)); } catch { /* private mode: it just is not remembered */ } };

const current = store(read<Prefs>('prefs', { sound: true, flash: true }));
export const prefs = current.get, usePrefs = current.use;
export function setPrefs(change: Partial<Prefs>) { current.set(change); write('prefs', prefs()); }

export const templates = () => Object.values(read<Record<string, Template>>('templates', {}));
export const saveTemplate = (one: Template) => write('templates', { ...read('templates', {}), [one.name]: one });
export const deleteTemplate = (name: string) => { const { [name]: _, ...rest } = read<Record<string, Template>>('templates', {}); write('templates', rest); };

// the secret that lets this device return as the same player, for the last few sessions
export const tokenFor = (slug: string) => read<Record<string, string>>('tokens', {})[slug];
export function setToken(slug: string, token: string | null) {
  const { [slug]: _, ...rest } = read<Record<string, string>>('tokens', {});
  write('tokens', Object.fromEntries([...Object.entries(rest).slice(-9), ...token ? [[slug, token]] : []]));
}
