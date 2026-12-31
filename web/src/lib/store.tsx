import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  couples as seedCouples, cohort as seedCohort, consentReminders as seedConsents, witnessLog as seedLog,
  type Couple, type Embryo, type EmbryoFate, type WitnessEvent, type ConsentReminder,
} from '../data/mock';

export type Role = 'md' | 'emb' | 'nurse' | 'desk' | 'dir';
export const ROLES: { id: Role; label: string; name: string; title: string }[] = [
  { id: 'md', label: 'Médecin', name: 'Dr Hélène Morel', title: 'Gynécologue · Responsable AMP' },
  { id: 'emb', label: 'Embryologiste', name: 'Mathieu Petit', title: 'Biologiste · Embryologie' },
  { id: 'nurse', label: 'Coordinatrice', name: 'Inès Roux', title: 'Sage-femme coordinatrice' },
  { id: 'desk', label: 'Accueil', name: 'Sarah Lopez', title: 'Secrétariat médical' },
  { id: 'dir', label: 'Direction', name: 'Pr Alain Faure', title: 'Directeur du centre' },
];

type Toast = { id: number; text: string; tone: 'good' | 'bad' | 'info' };
export interface WitnessRequest { step: string; detail: string; expected: string[]; onConfirm?: () => void }

interface Ctx {
  dark: boolean; setDark: (v: boolean) => void;
  role: Role; setRole: (r: Role) => void; user: (typeof ROLES)[number];
  /** Identité réelle (mode connecté à l'API) : remplace le profil de démonstration. */
  setIdentity: (u: { name: string; title: string; role: Role } | null) => void;
  toast: (text: string, tone?: Toast['tone']) => void; toasts: Toast[];
  witness: WitnessRequest | null; requestWitness: (r: WitnessRequest) => void; closeWitness: () => void;
  log: WitnessEvent[]; addLog: (e: WitnessEvent) => void;
  couples: Couple[]; getCouple: (id?: string) => Couple | undefined;
  updateCouple: (id: string, patch: Partial<Couple> | ((c: Couple) => Partial<Couple>)) => void; addCouple: (c: Couple) => void;
  embryos: Embryo[]; setFate: (id: string, fate: EmbryoFate) => void; cohort: typeof seedCohort;
  consents: ConsentReminder[]; setConsent: (coupleId: string, patch: Partial<ConsentReminder>) => void;
  resetDemo: () => void;
}

const AppCtx = createContext<Ctx | null>(null);
const KEY = 'artis-pma-state-v1';

const read = <T,>(k: string, fallback: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible : l'app fonctionne en mémoire */ } };

interface Persisted { dark: boolean; role: Role; couples: Couple[]; embryos: Embryo[]; consents: ConsentReminder[] }

export function AppProvider({ children }: { children: ReactNode }) {
  const init = read<Partial<Persisted>>(KEY, {});
  const systemDark = (() => {
    const t = document.documentElement.dataset.theme;
    if (t) return t === 'dark';
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; }
  })();
  const [dark, setDark] = useState(init.dark ?? systemDark);
  const [role, setRole] = useState<Role>(init.role ?? 'md');
  const [couples, setCouples] = useState<Couple[]>(init.couples ?? seedCouples);
  const [embryos, setEmbryos] = useState<Embryo[]>(init.embryos ?? seedCohort.embryos);
  const [consents, setConsents] = useState<ConsentReminder[]>(init.consents ?? seedConsents);
  const [identity, setIdentity] = useState<{ name: string; title: string; role: Role } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [witness, setWitness] = useState<WitnessRequest | null>(null);
  const [log, setLog] = useState<WitnessEvent[]>(seedLog);

  useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  useEffect(() => { write(KEY, { dark, role, couples, embryos, consents }); }, [dark, role, couples, embryos, consents]);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'good') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  const value = useMemo<Ctx>(() => ({
    dark, setDark, role: identity?.role ?? role, setRole,
    user: identity ? { id: identity.role, label: ROLES.find((r) => r.id === identity.role)!.label, name: identity.name, title: identity.title } : ROLES.find((r) => r.id === role)!,
    setIdentity,
    toast, toasts,
    witness, requestWitness: setWitness, closeWitness: () => setWitness(null),
    log, addLog: (e) => setLog((l) => [e, ...l]),
    couples, getCouple: (id) => couples.find((c) => c.id === id),
    updateCouple: (id, patch) => setCouples((cs) => cs.map((c) => (c.id === id ? { ...c, ...(typeof patch === 'function' ? patch(c) : patch) } : c))),
    addCouple: (c) => setCouples((cs) => [c, ...cs]),
    embryos, setFate: (id, fate) => setEmbryos((es) => es.map((e) => (e.id === id ? { ...e, fate } : e))), cohort: seedCohort,
    consents, setConsent: (coupleId, patch) => setConsents((cs) => cs.map((c) => (c.coupleId === coupleId ? { ...c, ...patch } : c))),
    resetDemo: () => { setCouples(seedCouples); setEmbryos(seedCohort.embryos); setConsents(seedConsents); setLog(seedLog); },
  }), [dark, role, identity, toasts, witness, log, couples, embryos, consents, toast]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp hors AppProvider');
  return c;
};
