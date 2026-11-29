// Règles d'aide à la décision clinique (côté serveur = source de vérité).
// Indicatives : elles ne remplacent ni le protocole du centre ni la décision médicale.

export interface ScanInput { right: number[]; left: number[]; e2?: number | null }
export type Risk = 'faible' | 'modéré' | 'élevé';

export function buckets(s: ScanInput) {
  const all = [...s.right, ...s.left];
  return {
    total: all.length,
    lt10: all.filter((d) => d < 10).length,
    b10_13: all.filter((d) => d >= 10 && d < 14).length,
    b14_16: all.filter((d) => d >= 14 && d < 17).length,
    b17: all.filter((d) => d >= 17).length,
  };
}

/** Risque d'hyperstimulation (HSO) — seuils simplifiés sur E2 et follicules ≥ 11 mm. */
export function ohssRisk(s: ScanInput): Risk {
  const n11 = [...s.right, ...s.left].filter((d) => d >= 11).length;
  const e2 = s.e2 ?? 0;
  if (e2 >= 3500 || n11 >= 19) return 'élevé';
  if (e2 >= 2000 || n11 >= 13) return 'modéré';
  return 'faible';
}

export interface TriggerAdvice { ready: boolean; risk: Risk; title: string; detail: string; drug: string | null; opuHour: number }

/** Déclenchement si ≥ 3 follicules ≥ 17 mm ; agoniste + freeze-all si risque HSO élevé. Ponction à H+36. */
export function triggerAdvice(s: ScanInput, triggerHour = 22): TriggerAdvice {
  const b = buckets(s);
  const risk = ohssRisk(s);
  const opuHour = (triggerHour + 36) % 24;
  if (b.b17 < 3) {
    return { ready: false, risk, opuHour, drug: null, title: 'Poursuivre la stimulation', detail: `${b.b17} follicule(s) ≥ 17 mm. Contrôle à 48 h.` };
  }
  if (risk === 'élevé') {
    return { ready: true, risk, opuHour, drug: 'Agoniste GnRH (triptoréline 0,2 mg)', title: 'Déclenchement par agoniste + freeze-all', detail: `${b.b17} follicules ≥ 17 mm, E2 ${s.e2} pg/mL : éviter l'hCG.` };
  }
  return { ready: true, risk, opuHour, drug: risk === 'modéré' ? 'hCG-r 250 µg — agoniste à discuter' : 'hCG-r 250 µg', title: `Déclenchement recommandé à ${triggerHour}h`, detail: `${b.b17} follicules ≥ 17 mm, ${b.b14_16} entre 14 et 16 mm.` };
}

/** Temps de doublement des β-hCG (heures). Infinity si pas d'augmentation. */
export function doublingTime(v1: number, v2: number, hours: number) {
  if (v2 <= v1 || v1 <= 0 || hours <= 0) return Infinity;
  return (hours * Math.log(2)) / Math.log(v2 / v1);
}

export type HcgTone = 'neutre' | 'favorable' | 'surveiller' | 'défavorable';
export function hcgVerdict(points: { value: number; takenAt: Date }[]): { tone: HcgTone; label: string; doublingH?: number } {
  if (!points.length) return { tone: 'neutre', label: 'En attente du premier dosage' };
  const sorted = [...points].sort((a, b) => a.takenAt.getTime() - b.takenAt.getTime());
  const last = sorted[sorted.length - 1];
  if (sorted.length === 1) {
    if (last.value < 5) return { tone: 'défavorable', label: 'Négatif' };
    if (last.value < 50) return { tone: 'surveiller', label: 'Positif faible — contrôle à 48 h' };
    return { tone: 'favorable', label: 'Positif — contrôle à 48 h' };
  }
  const prev = sorted[sorted.length - 2];
  const hours = (last.takenAt.getTime() - prev.takenAt.getTime()) / 3_600_000;
  const dt = doublingTime(prev.value, last.value, hours);
  const rise48 = (Math.pow(last.value / prev.value, 48 / Math.max(hours, 1)) - 1) * 100;
  const doublingH = Number.isFinite(dt) ? Math.round(dt * 10) / 10 : undefined;
  if (last.value <= prev.value) return { tone: 'défavorable', label: 'Décroissance — arrêt évolutif probable', doublingH };
  if (last.value >= 1000) return { tone: 'favorable', label: 'Évolutive · seuil échographique atteint', doublingH };
  if (rise48 >= 66) return { tone: 'favorable', label: 'Cinétique normale', doublingH };
  return { tone: 'surveiller', label: 'Cinétique ralentie — surveiller (GEU ?)', doublingH };
}

/** Âge en années révolues. */
export function ageAt(birth: Date, at = new Date()) {
  let a = at.getFullYear() - birth.getFullYear();
  const m = at.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && at.getDate() < birth.getDate())) a--;
  return a;
}

/** Ordre autorisé des étapes : on ne peut avancer que d'une étape à la fois (ou clore). */
export const STAGE_ORDER = ['BILAN', 'STIMULATION', 'DECLENCHEMENT', 'PONCTION', 'CULTURE', 'TRANSFERT', 'ATTENTE_HCG', 'GROSSESSE', 'CLOS'] as const;
export type StageName = (typeof STAGE_ORDER)[number];
export function canTransition(from: StageName, to: StageName, technique: string) {
  if (to === 'CLOS') return true;
  const skip = technique === 'TEC' ? ['STIMULATION', 'DECLENCHEMENT', 'PONCTION', 'CULTURE'] : technique === 'IIU' ? ['PONCTION', 'CULTURE', 'TRANSFERT'] : [];
  const path = STAGE_ORDER.filter((s) => !skip.includes(s));
  return path.indexOf(to) === path.indexOf(from) + 1;
}
