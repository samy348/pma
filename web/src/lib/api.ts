// Client HTTP de l'API ARTIS PMA.
// En développement, Vite redirige /api vers le serveur (voir vite.config.ts).

export const DEMO = import.meta.env.MODE === 'single' || import.meta.env.VITE_DEMO === 'true';
const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';
const TOKEN_KEY = 'artis-token';

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: { champ: string; message: string }[]) { super(message); }
}

let token: string | null = (() => { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } })();
let onUnauthorized: (() => void) | null = null;

export const session = {
  get token() { return token; },
  set(t: string | null) {
    token = t;
    try { if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* stockage indisponible */ }
  },
  onUnauthorized(fn: () => void) { onUnauthorized = fn; },
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Serveur injoignable : vérifiez la connexion');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') onUnauthorized?.();
    const msg = data.details?.length ? `${data.error} : ${data.details.map((d: { champ: string; message: string }) => `${d.champ} ${d.message}`).join(', ')}` : data.error;
    throw new ApiError(res.status, msg ?? `Erreur ${res.status}`, data.details);
  }
  return data as T;
}

export const api = {
  get: <T,>(p: string) => request<T>('GET', p),
  post: <T,>(p: string, b: unknown = {}) => request<T>('POST', p, b),
  patch: <T,>(p: string, b: unknown) => request<T>('PATCH', p, b),
  put: <T,>(p: string, b: unknown) => request<T>('PUT', p, b),
  del: <T,>(p: string) => request<T>('DELETE', p),
};

// ───────── Types renvoyés par l'API ─────────
export type ApiRole = 'ADMIN' | 'MEDECIN' | 'EMBRYOLOGISTE' | 'COORDINATRICE' | 'ACCUEIL' | 'DIRECTION';
export type ApiStage = 'BILAN' | 'STIMULATION' | 'DECLENCHEMENT' | 'PONCTION' | 'CULTURE' | 'TRANSFERT' | 'ATTENTE_HCG' | 'GROSSESSE' | 'CLOS';
export type ApiProject = 'COUPLE' | 'COUPLE_FEMMES' | 'FEMME_SEULE' | 'PRESERVATION';

export interface Me { id: string; name: string; email: string; role: ApiRole; clinic: { id: string; name: string; currency: 'HTG' | 'USD'; timezone: string; locale: string } }
export interface ApiPatient { id: string; firstName: string; lastName: string; birthDate: string; sex: 'F' | 'M'; bloodGroup?: string | null; phone?: string | null; idDocType?: string | null; idDocNo?: string | null; age?: number }
export interface ApiCycle {
  id: string; dossierId: string; attempt: number; technique: string; protocol: string; stage: ApiStage; startedAt: string;
  triggerAt?: string | null; triggerDrug?: string | null; opuAt?: string | null; oocytes?: number | null; transferAt?: string | null; outcome?: string | null; closedAt?: string | null;
}
export interface ApiScan { id: string; day: number; performedAt: string; right: number[]; left: number[]; e2?: number | null; lh?: string | null; p4?: string | null; endometrium?: string | null; fshDose?: number | null }
export interface ApiAdvice { ready: boolean; risk: 'faible' | 'modéré' | 'élevé'; title: string; detail: string; drug: string | null; opuHour: number; buckets: { total: number; lt10: number; b10_13: number; b14_16: number; b17: number } }
export interface ApiCycleDetail extends ApiCycle {
  scans: ApiScan[]; hcg: { id: string; takenAt: string; value: string }[];
  embryos: { id: string; label: string; day: number; grade?: string | null; score?: string | null; fate: string }[];
  dossier: ApiDossier; advice: ApiAdvice | null; hcgVerdict: { tone: string; label: string; doublingH?: number };
}
export interface ApiDossier {
  id: string; number: string; projectType: ApiProject; status: 'ACTIF' | 'CLOS'; indication?: string | null;
  amh?: string | null; cfa?: number | null; bmi?: string | null;
  woman: ApiPatient; partner?: ApiPatient | null; referent?: { id: string; name: string } | null;
  currentCycle?: ApiCycle | null; cycles?: ApiCycle[]; alerts?: string[];
  consents?: { id?: string; type: string; status: string; dueAt?: string | null }[];
}
export type ConsultType = 'PREMIERE' | 'SUIVI' | 'ANNONCE' | 'PRE_ANESTHESIE' | 'PSYCHOLOGUE' | 'TELECONSULTATION' | 'AUTRE';
export interface ApiVitals { poidsKg?: number; tailleCm?: number; imc?: number; taSys?: number; taDia?: number; pouls?: number; tempC?: number }
export interface ApiConsultation {
  id: string; dossierId: string; patientId: string; type: ConsultType; at: string; motif: string; history?: string | null; vitals?: ApiVitals | null;
  exam?: string | null; conclusion?: string | null; plan?: string | null; nextVisitAt?: string | null; status: 'BROUILLON' | 'SIGNEE'; signedAt?: string | null; amendsId?: string | null;
  author: { id: string; name: string; role: ApiRole }; patient: { id: string; firstName: string; lastName: string };
}
