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

// ───────── État de la connexion au serveur ─────────
type ConnState = 'online' | 'offline';
let conn: ConnState = 'online';
const listeners = new Set<(s: ConnState) => void>();
const setConn = (s: ConnState) => { if (s !== conn) { conn = s; listeners.forEach((l) => l(s)); } };
export const connection = {
  get state() { return conn; },
  subscribe(fn: (s: ConnState) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  /** Vérifie si le serveur répond (toute réponse HTTP, même 401, prouve qu'il est joignable). */
  async ping() {
    try {
      const r = await fetch(BASE + '/auth/me', { headers: token ? { authorization: `Bearer ${token}` } : {} });
      setConn(gatewayDown(r) ? 'offline' : 'online');
    } catch { setConn('offline'); }
  },
};

/** Clé anti-doublon. crypto.getRandomValues fonctionne aussi sur un réseau local en http (contrairement à randomUUID). */
function newKey() {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRIES = [1000, 2000, 4000];
/** 502/503/504, ou toute erreur 5xx qui n'est pas une réponse JSON de l'API (l'API répond toujours en JSON). */
const gatewayDown = (r: Response) => [502, 503, 504].includes(r.status) || (r.status >= 500 && !(r.headers.get('content-type') ?? '').includes('application/json'));

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const mutating = method !== 'GET';
  // Même clé pour toutes les tentatives : si la 1re est arrivée au serveur mais que la réponse s'est perdue,
  // le serveur renvoie la réponse d'origine au lieu d'enregistrer deux fois (paiement, consultation…).
  const key = mutating ? newKey() : undefined;
  let res: Response | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(BASE + path, {
        method,
        headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(key ? { 'idempotency-key': key } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      // Le relais (nginx, serveur de fichiers…) répond mais l'API derrière lui est injoignable
      if (gatewayDown(res)) throw new Error('gateway');
      setConn('online');
      break;
    } catch {
      setConn('offline');
      if (attempt >= RETRIES.length) throw new ApiError(0, 'Serveur injoignable : vérifiez le réseau de la clinique. Votre saisie est conservée à l’écran, réessayez dans un instant.');
      await sleep(RETRIES[attempt]);
    }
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

export interface Me { id: string; name: string; email: string; role: ApiRole; locale?: string; clinic: { id: string; name: string; currency: 'HTG' | 'USD'; timezone: string; locale: string } }
export interface ApiPatient { id: string; firstName: string; lastName: string; birthDate: string; sex: 'F' | 'M'; bloodGroup?: string | null; phone?: string | null; idDocType?: string | null; idDocNo?: string | null; age?: number; reminderChannel?: ReminderChannel; lang?: 'fr' | 'ht' }
export type ReminderChannel = 'SMS' | 'WHATSAPP' | 'AUCUN';
export type ReminderKind = 'RDV' | 'INJECTION' | 'DECLENCHEMENT' | 'HCG';
export type ReminderStatus = 'PLANIFIE' | 'EN_COURS' | 'ENVOYE' | 'ECHEC' | 'ANNULE' | 'IGNORE';
export interface ApiReminder {
  id: string; kind: ReminderKind; patientId: string; dossierId: string | null; sourceId: string; eventAt: string; scheduledAt: string; channel: ReminderChannel; to: string | null; body: string;
  status: ReminderStatus; attempts: number; error: string | null; sentAt: string | null; sentVia: ReminderChannel | null;
  patient: { id: string; firstName: string; lastName: string; phone: string | null } | null; dossierNumber: string | null;
}
export interface ApiReminderSummary {
  settings: { enabled: boolean; eveHour: number; injectionHour: number; discreet: boolean };
  gateway: { provider: 'console' | 'twilio'; sms: boolean; whatsapp: boolean };
  counts: { planned: number; sentToday: number; failed: number; ignored: number };
  samples: Record<'fr' | 'ht', Record<ReminderKind, string>>;
}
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

// ───────── Agenda, facturation, tableau de bord ─────────
export type ActType = 'CONSULTATION' | 'ECHO' | 'PONCTION' | 'TRANSFERT' | 'IIU' | 'STAFF' | 'AUTRE';
export type ApptStatus = 'PREVU' | 'EN_COURS' | 'TERMINE' | 'ANNULE' | 'ABSENT';
export interface ApiAppointment {
  id: string; type: ActType; startsAt: string; endsAt: string; room: string; status: ApptStatus; note?: string | null;
  dossier?: { id: string; number: string; woman: { firstName: string; lastName: string }; partner?: { firstName: string } | null } | null;
  staff?: { id: string; name: string } | null;
}
export interface ApiUser { id: string; name: string; email: string; role: ApiRole; active: boolean }
export type Currency = 'HTG' | 'USD';
export type PayMethod = 'ESPECES' | 'MOBILE_MONEY' | 'CARTE' | 'VIREMENT' | 'CHEQUE' | 'ASSURANCE';
export interface ApiTariff { id: string; code: string; label: string; labelHt?: string | null; category: string; price: string; currency: Currency; active: boolean }
export interface ApiInvoice {
  id: string; number?: string | null; currency: Currency; status: 'BROUILLON' | 'EMISE' | 'PARTIELLE' | 'PAYEE' | 'ANNULEE';
  issuedAt?: string | null; createdAt: string; cancelReason?: string | null;
  lines: { id: string; code?: string | null; label: string; labelHt?: string | null; qty: number; unitPrice: string }[];
  payments: { id: string; amount: string; method: PayMethod; provider?: string | null; reference?: string | null; paidAt: string }[];
  dossier: { id: string; number: string; woman: { firstName: string; lastName: string }; partner?: { firstName: string; lastName: string } | null };
  total: number; paid: number; balance: number;
}
export interface ApiCashSummary {
  day: string; count: number; unpaidInvoices: number; totals: Record<string, Record<string, number>>;
  payments: { id: string; paidAt: string; amount: number; method: PayMethod; provider?: string | null; reference?: string | null; currency: Currency; invoice: string | null; patient: string }[];
}
export interface ApiDashboard {
  day: string; cyclesByStage: Partial<Record<ApiStage, number>>; activeCycles: number; today: Partial<Record<ActType, number>>;
  consentsDue: number; witnessDiscordancesToday: number; hcgWaiting: number;
  tankAlerts: { code: string; name: string; ln2Pct: number | null }[];
  stimulations: { cycleId: string; dossierId: string; patient: string; technique: string; day: number | null; e2: number | null; follicles17: number }[];
  revenueToday: Record<string, number> | null; unpaidInvoices: number | null;
  backup: { status: 'ok' | 'en_retard' | 'aucune' | 'non_configure'; ageHours?: number; at?: string; offsite?: string; message?: string } | null;
  vigilanceOverdue?: number;
}

// ───────── Traçabilité : témoin, cryobanque, consentements ─────────
export interface ApiWitness { id: string; ok: boolean; witnessVerified: boolean; step: string; at: string }
export type StrawType = 'EMBRYON' | 'OVOCYTE' | 'SPERME' | 'TISSU';
export type StrawStatus = 'STOCKEE' | 'DECONGELEE' | 'DETRUITE' | 'TRANSFEREE';
export interface ApiTank { id: string; code: string; name: string; model?: string | null; content?: string | null; capacity: number; status: 'ACTIVE' | 'QUARANTAINE' | 'SECOURS' | 'HORS_SERVICE'; used: number; last: { at: string; tempC: string; ln2Pct: number } | null; stale: boolean; alert: boolean }
export interface ApiStraw {
  id: string; code: string; type: StrawType; detail?: string | null; frozenAt: string; canister: string; cane: string; position: number; status: StrawStatus;
  tank: { id: string; code: string; name: string };
  dossier: { id: string; number: string; woman: { firstName: string; lastName: string }; partner?: { firstName: string } | null };
  conservation: string | null;
  pgt?: { tubeCode: string; indication: PgtIndication; status: PgtStatus; result: PgtResult | null; detail: string | null } | null;
  thaw?: { status: ThawStatus; survival: ThawSurvival | null; reexpansion: Reexpansion | null; assessedAt: string | null } | null;
}
export type ThawStatus = 'EN_COURS' | 'SURVIE' | 'ECHEC';
export type ThawSurvival = 'INTACT' | 'PARTIEL' | 'DEGENERE';
export type Reexpansion = 'COMPLETE' | 'PARTIELLE' | 'ABSENTE';
export type ThawStepKey = 'SORTIE' | 'TS' | 'DS' | 'WS1' | 'WS2';
export interface ApiThaw {
  id: string; cycleId: string; dossierId: string; strawId: string; status: ThawStatus; survival: ThawSurvival | null; damage: number | null; reexpansion: Reexpansion | null;
  note: string | null; startedAt: string; assessedAt: string | null; operator: string; assessedBy: string | null; steps: { key: ThawStepKey; at: string; by: string }[];
}
export interface ApiThawStraw {
  id: string; code: string; detail: string | null; frozenAt: string; status: StrawStatus; tank: { code: string; name: string }; place: string;
  pgt: { indication: PgtIndication; status: PgtStatus; result: PgtResult | null; detail: string | null } | null; thaw: ApiThaw | null;
}
export interface ApiThawCycle {
  id: string; attempt: number; stage: string; protocol: string; startedAt: string;
  dossier: { id: string; number: string; woman: { firstName: string; lastName: string; birthDate: string; bloodGroup: string | null }; partner: { firstName: string; lastName: string } | null };
  nextTransfer: { startsAt: string; room: string } | null; straws: ApiThawStraw[];
}
export interface ApiThawWorklist {
  steps: { key: ThawStepKey; label: string; seconds: number }[]; cycles: ApiThawCycle[];
  recent: (ApiThaw & { straw: { id: string; code: string; detail: string | null; dossier: { number: string; woman: { firstName: string; lastName: string } } } | null })[];
}
export type ConsentType = 'PRISE_EN_CHARGE' | 'ICSI' | 'CONSERVATION' | 'DEVENIR_EMBRYONS' | 'DON' | 'PGT';
export type ConsentDecision = 'MAINTIEN_PROJET' | 'DON_COUPLE' | 'DON_RECHERCHE' | 'ARRET_CONSERVATION';
export interface ApiConsent {
  id: string; type: ConsentType; status: 'A_RECUEILLIR' | 'ENVOYE' | 'SIGNE' | 'EXPIRE' | 'REFUSE'; effectiveStatus: string;
  decision?: ConsentDecision | null; dueAt?: string | null; notBefore?: string | null; sentAt?: string | null; channel?: string | null;
  signedAt?: string | null; signers: string[]; refusedReason?: string | null; confirmsId?: string | null; createdAt: string;
  dossier: { id: string; number: string; womanId: string; partnerId?: string | null; woman: { id: string; firstName: string; lastName: string }; partner?: { id: string; firstName: string; lastName: string } | null };
}
export interface ApiRegistryRow { dossierId: string; number: string; patient: string; straws: Partial<Record<StrawType, number>>; frozenSince: string | null; pendingConsentId: string | null; status: string; dueAt: string | null; decision: ConsentDecision | null; decisionLabel: string | null }

// ───────── Bloc, laboratoire, β-hCG ─────────
export interface ApiEmbryo { id?: string; label: string; day: number; grade?: string | null; score?: string | number | null; fragmentation?: number | null; fate: 'CULTURE' | 'TRANSFERT' | 'VITRIFIER' | 'BIOPSIE' | 'ARRET' }
export interface ApiCycleRow extends ApiCycle {
  mii?: number | null; fertilized?: number | null; embryosTransferred?: number | null;
  dossier: ApiDossier; embryos: ApiEmbryo[]; hcg: { takenAt: string; value: string }[]; scans: ApiScan[];
}
export interface ApiCycleFull extends Omit<ApiCycleDetail, 'embryos'> {
  embryos: ApiEmbryo[];
  mii?: number | null; fertilized?: number | null; embryosTransferred?: number | null;
  transferDetails?: { items: string[]; embryoDay: number; catheter?: string; difficulty?: string; justification?: string } | null;
  hcgDueAt?: string | null;
}
export interface ApiWitnessRow { id: string; step: string; detail?: string | null; expected: string[]; scanned: string[]; ok: boolean; witnessVerified: boolean; at: string; operator: { name: string }; witness?: { name: string } | null }

// ───────── Grossesse, andrologie, vigilance, statistiques ─────────
export interface ApiPregnancyEcho { id: string; performedAt: string; sacs: number; embryos: number; heartbeat: boolean; crlMm?: string | null; bpm?: number | null; location: string; notes?: string | null; gaDays: number | null; gaLabel: string | null; gaSource: string; gapDays: number | null }
export interface ApiPregnancy {
  cycle: { id: string; technique: string; stage: ApiStage; outcome?: string | null; transferAt?: string | null; embryosTransferred?: number | null; transferDetails?: { items?: string[]; embryoDay?: number } | null; closedAt?: string | null };
  dossier: ApiDossier & { referent?: { name: string } | null }; hcg: { takenAt: string; value: string }[]; echos: ApiPregnancyEcho[];
  edd: string | null; gaToday: number | null; gaTodayLabel: string | null; multiple: boolean; ectopic: boolean; viable: boolean; relayReady: boolean;
}
export interface ApiSpermAnalysis {
  id: string; dossierId: string; patientId: string; collectedAt: string; abstinenceDays?: number | null; volumeMl: string; concentration: string; progressivePct: number;
  totalMotilityPct?: number | null; normalFormsPct?: number | null; vitalityPct?: number | null; tmsMillions?: string | null; preparation?: string | null; conclusion: string;
  totalCount: number; flags: string[]; orientation: string | null; references: Record<string, number>;
  patient?: { firstName: string; lastName: string }; dossier?: { number: string };
}
export type AdverseType = 'HSO' | 'COMPLICATION_PONCTION' | 'INFECTION' | 'INCIDENT_CUVE' | 'ERREUR_ATTRIBUTION' | 'PERTE_ECHANTILLON' | 'AUTRE';
export interface ApiAdverseEvent {
  id: string; number: string; type: AdverseType; severity: 'GRAVE' | 'MODERE' | 'MINEUR'; occurredAt: string; description: string; immediateActions?: string | null;
  status: 'DECLARE' | 'EN_ANALYSE' | 'CLOS'; reportDueAt?: string | null; reportedAt?: string | null; reportReference?: string | null; rootCause?: string | null; correctiveActions?: string | null;
  closedAt?: string | null; createdAt: string; reportOverdue: boolean; dossier?: { id: string; number: string; woman: { firstName: string; lastName: string } } | null;
}
export interface ApiStats {
  cyclesStarted: number; opu: number; oocytesMean: number | null; fertilizationRate: number | null; blastulationRate: number | null; transfers: number; embryosPerTransfer: number | null;
  clinicalPregnancies: number; pregnancyRatePerTransfer: number | null; pregnancyRatePerOpu: number | null; multiplePregnancyRate: number | null; cancelled: number; cancellationRate: number | null;
  freezeAll: number; ohssEvents: number;
  byAge: { band: string; cycles: number; transfers: number; pregnancies: number; ratePerTransfer: number | null }[];
  byTechnique: { technique: string; cycles: number; transfers: number; pregnancies: number; ratePerTransfer: number | null }[];
}

export type StaffDecisionType = 'POURSUIVRE' | 'CHANGER_PROTOCOLE' | 'BILAN_COMPLEMENTAIRE' | 'TRANSFERT_DEUX_EMBRYONS' | 'PGT' | 'DON_OVOCYTES' | 'DON_SPERME' | 'ARRET_PRISE_EN_CHARGE' | 'AUTRE';
export type StaffCaseStatus = 'A_DISCUTER' | 'DECIDE' | 'REPORTE';
export interface ApiStaffMeetingRow { id: string; title: string; scheduledAt: string; status: 'PLANIFIEE' | 'CLOSE'; caseCount: number; decided: number; closedAt?: string | null }
export interface ApiCaseSummary {
  dossier: { id: string; number: string; projectType: ApiProject; indication?: string | null };
  woman: { name: string; age: number }; partner: { name: string; age: number } | null;
  amh: number | null; cfa: number | null; bmi: number | null;
  attempts: { attempt: number; technique: string; protocol?: string | null; oocytes: number | null; mii: number | null; fertilized: number | null; blastocysts: number; embryosTransferred: number | null; outcome: string }[];
  failedTransfers: number; frozen: { embryos: number; oocytes: number };
  sperm: { conclusion: string; tms: number | null } | null;
  adverseEvents: { number: string; type: string; severity: 'GRAVE' | 'MODERE' | 'MINEUR' }[];
}
export interface ApiStaffCase { id: string; dossierId: string; reason: string; status: StaffCaseStatus; decisionType: StaffDecisionType | null; decision: string | null; decidedAt: string | null; carriedFromId: string | null; decidedBy: { id: string; name: string; role: ApiRole } | null; summary: ApiCaseSummary }
export interface ApiStaffMeeting extends Omit<ApiStaffMeetingRow, 'caseCount' | 'decided'> { attendeeIds: string[]; attendees: { id: string; name: string; role: ApiRole }[]; quorum: { ok: boolean; count: number }; cases: ApiStaffCase[] }
export interface ApiStaffSuggestion { dossierId: string; number: string; patient: string; age: number; reasons: string[] }
export interface ApiStaffDecision { id: string; reason: string; status: StaffCaseStatus; decisionType: StaffDecisionType | null; decision: string | null; decidedAt: string | null; meeting: { id: string; scheduledAt: string; title: string; status: 'PLANIFIEE' | 'CLOSE' } }

export type PgtIndication = 'PGT_A' | 'PGT_M' | 'PGT_SR';
export type PgtStatus = 'BIOPSIE' | 'ENVOYE' | 'RESULTAT';
export type PgtResult = 'EUPLOIDE' | 'ANEUPLOIDE' | 'MOSAIQUE' | 'INDEMNE' | 'ATTEINT' | 'NON_CONCLUANT';
export interface ApiPgtBiopsy {
  id: string; cycleId: string; dossierId: string; tubeCode: string; indication: PgtIndication; cells: number; biopsiedAt: string; status: PgtStatus;
  result: PgtResult | null; resultDetail: string | null; resultAt: string | null; strawId: string | null;
  shipment: { id: string; number: string; lab: string; sentAt: string; tracking: string | null; carrier: string | null } | null;
  embryo: { id: string; label: string; day: number; grade: string | null } | null;
  straw: { id: string; code: string; status: StrawStatus } | null;
  dossier: { id: string; number: string; patient: string };
}
export interface ApiPgtWorkItem {
  cycleId: string; dossierId: string; number: string; attempt: number; technique: string; stage: string; patient: string; age: number; consent: 'SIGNE' | 'A_RECUEILLIR' | 'ABSENT';
  embryos: { id: string; label: string; day: number; grade: string | null; biopsy: (Omit<ApiPgtBiopsy, 'shipment' | 'embryo' | 'straw' | 'dossier'> & { strawCode: string | null }) | null }[];
}
export interface ApiPgtShipment { id: string; number: string; lab: string; carrier: string | null; tracking: string | null; sentAt: string; count: number; results: number }
