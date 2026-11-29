// Aides au calcul clinique. Ces règles sont indicatives (démonstration) :
// elles ne remplacent ni les protocoles du centre ni la décision médicale.
import type { Follicle } from '../data/mock';

export const buckets = (f: Follicle) => {
  const all = [...f.right, ...f.left];
  return {
    total: all.length,
    lt10: all.filter((d) => d < 10).length,
    b10_13: all.filter((d) => d >= 10 && d < 14).length,
    b14_16: all.filter((d) => d >= 14 && d < 17).length,
    b17: all.filter((d) => d >= 17).length,
    ge14: all.filter((d) => d >= 14).length,
  };
};

export type Risk = 'faible' | 'modéré' | 'élevé';

/** Risque d'hyperstimulation (HSO) — seuils simplifiés E2 + nombre de follicules ≥ 11 mm. */
export function ohssRisk(f: Follicle): Risk {
  const n11 = [...f.right, ...f.left].filter((d) => d >= 11).length;
  if (f.e2 >= 3500 || n11 >= 19) return 'élevé';
  if (f.e2 >= 2000 || n11 >= 13) return 'modéré';
  return 'faible';
}

export interface TriggerAdvice { ready: boolean; title: string; detail: string; drug: string; opu: string; risk: Risk }

/** Aide à la décision de déclenchement : ≥ 3 follicules ≥ 17 mm. */
export function triggerAdvice(f: Follicle, triggerHour = 22): TriggerAdvice {
  const b = buckets(f);
  const risk = ohssRisk(f);
  const ready = b.b17 >= 3;
  const opuH = (triggerHour + 36) % 24;
  const opu = `J+2 à ${String(opuH).padStart(2, '0')}:00 (H+36)`;
  if (!ready) {
    return { ready, risk, opu, drug: '—', title: 'Poursuivre la stimulation',
      detail: `${b.b17} follicule(s) ≥ 17 mm. Contrôle échographique + E2 dans 48 h.` };
  }
  if (risk === 'élevé') {
    return { ready, risk, opu, drug: 'Agoniste GnRH (triptoréline 0,2 mg)',
      title: 'Déclenchement par agoniste + stratégie freeze-all',
      detail: `${b.b17} follicules ≥ 17 mm, E2 ${f.e2.toLocaleString('fr-FR')} pg/mL. Éviter l'hCG : risque HSO élevé.` };
  }
  return { ready, risk, opu, drug: risk === 'modéré' ? 'hCG-r 250 µg — ou agoniste à discuter' : 'hCG-r 250 µg (Ovitrelle)',
    title: `Déclenchement recommandé ce soir ${triggerHour}:00`,
    detail: `${b.b17} follicules ≥ 17 mm, ${b.b14_16} entre 14 et 16 mm. E2 ${f.e2.toLocaleString('fr-FR')} pg/mL.` };
}

/** Temps de doublement des β-hCG en heures. */
export function doublingTime(v1: number, v2: number, hours: number) {
  if (v2 <= v1) return Infinity;
  return (hours * Math.log(2)) / Math.log(v2 / v1);
}

export const pctRise = (v1: number, v2: number) => ((v2 - v1) / v1) * 100;

/** Interprétation simple : hausse ≥ 66 % en 48 h attendue pour une grossesse évolutive. */
export function hcgVerdict(points: { value: number }[]) {
  if (points.length === 0) return { tone: 'neutral' as const, label: 'En attente du 1er dosage' };
  const first = points[0].value;
  if (points.length === 1) {
    if (first < 5) return { tone: 'bad' as const, label: 'Négatif' };
    if (first < 50) return { tone: 'warn' as const, label: 'Positif faible — contrôle à 48 h' };
    return { tone: 'good' as const, label: 'Positif — contrôle à 48 h' };
  }
  const last = points[points.length - 1].value;
  const prev = points[points.length - 2].value;
  const rise = pctRise(prev, last);
  if (last >= 1000 && rise > 0) return { tone: 'good' as const, label: 'Évolutive · seuil écho atteint' };
  if (rise >= 66) return { tone: 'good' as const, label: 'Cinétique normale' };
  if (rise > 0) return { tone: 'warn' as const, label: 'Cinétique ralentie — surveiller (GEU ?)' };
  return { tone: 'bad' as const, label: 'Décroissance — arrêt évolutif probable' };
}

/** Âge gestationnel (SA) depuis la date de transfert et le stade de l'embryon. */
export function gestationalAge(transferDate: Date, embryoDay: number, today = new Date()) {
  const days = Math.floor((today.getTime() - transferDate.getTime()) / 86400000) + embryoDay + 14;
  return { weeks: Math.floor(days / 7), days: days % 7 };
}

export const fmt = (n: number, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
