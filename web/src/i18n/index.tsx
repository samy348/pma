import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fr, type Key } from './fr';
import { ht } from './ht';

export type Lang = 'fr' | 'ht';
const dicts: Record<Lang, Record<Key, string>> = { fr, ht };
const STORE = 'artis-lang';

/** Traduction avec variables : t('agenda.count', { n: 3 }) → « 3 rendez-vous ». */
export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>) {
  let s = dicts[lang][key] ?? fr[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

// Les navigateurs ne fournissent pas les noms de jours et de mois en kreyòl : ils sont définis ici.
const HT_DAYS = ['dimanch', 'lendi', 'madi', 'mèkredi', 'jedi', 'vandredi', 'samdi'];
const HT_MONTHS = ['janvye', 'fevriye', 'mas', 'avril', 'me', 'jen', 'jiyè', 'out', 'septanm', 'oktòb', 'novanm', 'desanm'];

/** « lundi 30 novembre 2026 » / « lendi 30 novanm 2026 » pour une date AAAA-MM-JJ. */
export function formatLongDate(ymd: string, lang: Lang) {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  if (lang === 'ht') return `${HT_DAYS[date.getUTCDay()]} ${d} ${HT_MONTHS[m - 1]} ${y}`;
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

interface I18nCtx { lang: Lang; setLang: (l: Lang) => void; t: (key: Key, vars?: Record<string, string | number>) => string }
const Ctx = createContext<I18nCtx | null>(null);

const initial = (): Lang => { try { return localStorage.getItem(STORE) === 'ht' ? 'ht' : 'fr'; } catch { return 'fr'; } };

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initial);
  useEffect(() => { document.documentElement.lang = lang === 'ht' ? 'ht' : 'fr'; }, [lang]);
  const setLang = useCallback((l: Lang) => { setLangState(l); try { localStorage.setItem(STORE, l); } catch { /* stockage indisponible */ } }, []);
  const t = useCallback((key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useT = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useT hors I18nProvider');
  return c;
};
export type { Key };
