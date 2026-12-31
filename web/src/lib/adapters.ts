// Convertit les objets de l'API vers le modèle d'affichage existant (Couple), pour réutiliser les composants.
import type { Couple, Follicle, Project, Stage, Technique } from '../data/mock';
import type { ApiDossier, ApiScan, ApiStage, ApiProject } from './api';

export const stageFromApi: Record<ApiStage, Stage> = {
  BILAN: 'bilan', STIMULATION: 'stimulation', DECLENCHEMENT: 'declenchement', PONCTION: 'ponction', CULTURE: 'culture',
  TRANSFERT: 'transfert', ATTENTE_HCG: 'attente_hcg', GROSSESSE: 'grossesse', CLOS: 'cloture',
};
const projectFromApi: Record<ApiProject, Project | undefined> = { COUPLE: 'couple', COUPLE_FEMMES: 'couple-femmes', FEMME_SEULE: 'solo', PRESERVATION: undefined };
const techFromApi = (t?: string): Technique => (t === 'FIV_DO' ? 'FIV-DO' : t === 'PRESERVATION' ? 'Préservation' : ((t as Technique) ?? 'FIV'));

const ageOf = (iso?: string) => {
  if (!iso) return 0;
  const b = new Date(iso), n = new Date();
  if (Number.isNaN(b.getTime())) return 0;
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
};
const frDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '—');
const dm = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });

export function scanToFollicle(s: ApiScan): Follicle {
  return { day: s.day, date: dm(s.performedAt), right: s.right, left: s.left, e2: s.e2 ?? 0, lh: Number(s.lh ?? 0), p4: Number(s.p4 ?? 0), endometre: Number(s.endometrium ?? 0), dose: s.fshDose ?? 0 };
}

export function toCouple(d: ApiDossier, scans?: ApiScan[]): Couple {
  const cycle = d.currentCycle ?? d.cycles?.find((c) => !c.closedAt) ?? d.cycles?.[0] ?? null;
  const pending = (d.consents ?? []).filter((c) => c.status === 'A_RECUEILLIR' || c.status === 'EXPIRE');
  return {
    id: d.id, number: d.number, project: projectFromApi[d.projectType],
    woman: { first: d.woman.firstName, last: d.woman.lastName, age: d.woman.age ?? ageOf(d.woman.birthDate), birth: frDate(d.woman.birthDate), blood: d.woman.bloodGroup ?? '—' },
    partner: d.partner ? { first: d.partner.firstName, last: d.partner.lastName, age: d.partner.age ?? ageOf(d.partner.birthDate), birth: frDate(d.partner.birthDate), blood: d.partner.bloodGroup ?? '—' } : undefined,
    technique: d.projectType === 'PRESERVATION' && !cycle ? 'Préservation' : techFromApi(cycle?.technique),
    protocol: cycle?.protocol ?? 'À définir', stage: cycle ? stageFromApi[cycle.stage] : 'bilan', attempt: cycle?.attempt ?? 0,
    doctor: d.referent?.name ?? '—', amh: Number(d.amh ?? 0), bmi: Number(d.bmi ?? 0), cfa: d.cfa ?? 0, indication: d.indication ?? 'Bilan en cours',
    nextAction: cycle ? `Cycle ${cycle.technique} #${cycle.attempt}` : 'Aucun cycle en cours', nextAt: '—',
    alerts: d.alerts, monitoring: scans?.map(scanToFollicle),
    consentOk: pending.length === 0, serologyOk: true,
    ald: { used: 0, max: 0, iiuUsed: 0, iiuMax: 0, validTo: '—' },
  };
}
