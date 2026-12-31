// Données de démonstration — un seul jeu de données cohérent partagé par tous les écrans.
// Toutes les identités sont fictives.

export type Stage =
  | 'bilan' | 'stimulation' | 'declenchement' | 'ponction' | 'culture'
  | 'transfert' | 'attente_hcg' | 'grossesse' | 'cloture';

export const STAGES: { id: Stage; label: string; short: string }[] = [
  { id: 'bilan', label: 'Bilan / pré-cycle', short: 'Bilan' },
  { id: 'stimulation', label: 'Stimulation', short: 'Stim' },
  { id: 'declenchement', label: 'Déclenchement', short: 'Décl.' },
  { id: 'ponction', label: 'Ponction / IA', short: 'Ponct.' },
  { id: 'culture', label: 'Culture embryonnaire', short: 'Culture' },
  { id: 'transfert', label: 'Transfert', short: 'Transf.' },
  { id: 'attente_hcg', label: 'Attente β-hCG', short: 'β-hCG' },
  { id: 'grossesse', label: 'Grossesse / relais', short: 'Gross.' },
];

export type Technique = 'FIV' | 'ICSI' | 'TEC' | 'IIU' | 'FIV-DO' | 'Préservation';

export interface Person { first: string; last: string; age: number; birth: string; blood: string; nir?: string }

export interface Follicle { day: number; date: string; right: number[]; left: number[]; e2: number; lh: number; p4: number; endometre: number; dose: number }

export type Project = 'couple' | 'couple-femmes' | 'solo';
export interface Couple {
  id: string; // IPP (démo) ou identifiant API
  /** Numéro de dossier affiché (mode connecté) */
  number?: string;
  project?: Project;
  woman: Person; partner?: Person;
  technique: Technique; protocol: string; stage: Stage; attempt: number;
  doctor: string; amh: number; bmi: number; cfa: number; indication: string;
  nextAction: string; nextAt: string; alerts?: string[];
  monitoring?: Follicle[];
  hcg?: { day: string; date: string; value: number }[];
  consentOk: boolean; serologyOk: boolean; ald: { used: number; max: number; iiuUsed: number; iiuMax: number; validTo: string };
  photo?: string;
}

const ald = (used = 1, iiu = 0) => ({ used, max: 4, iiuUsed: iiu, iiuMax: 6, validTo: '14/01/2028' });

export const couples: Couple[] = [
  {
    id: 'AMP-24-0318', woman: { first: 'Camille', last: 'Laurent', age: 34, birth: '12/03/1991', blood: 'A+', nir: '2 91 03 69 123 456' },
    partner: { first: 'Thomas', last: 'Laurent', age: 36, birth: '02/07/1989', blood: 'O+' },
    technique: 'ICSI', protocol: 'Antagoniste', stage: 'stimulation', attempt: 2, doctor: 'Dr Morel',
    amh: 2.4, bmi: 22.1, cfa: 14, indication: 'Infertilité masculine (OATS modérée)',
    nextAction: 'Déclenchement ce soir 22:00', nextAt: '22:00', alerts: ['Risque HSO modéré'],
    monitoring: [
      { day: 1, date: '06/10', right: [6, 5, 5, 4], left: [6, 5, 4], e2: 62, lh: 6.1, p4: 0.3, endometre: 5.2, dose: 225 },
      { day: 5, date: '10/10', right: [11, 10, 9, 8, 8, 7], left: [10, 9, 9, 8, 7], e2: 540, lh: 4.8, p4: 0.4, endometre: 7.1, dose: 225 },
      { day: 7, date: '12/10', right: [15, 14, 13, 12, 11, 10, 9], left: [14, 13, 13, 12, 10, 9], e2: 1180, lh: 2.9, p4: 0.5, endometre: 8.4, dose: 225 },
      { day: 8, date: '13/10', right: [17, 16, 15, 14, 13, 12, 10], left: [16, 15, 15, 14, 12, 10], e2: 1720, lh: 2.4, p4: 0.6, endometre: 9.1, dose: 200 },
      { day: 9, date: '14/10', right: [19, 18, 17, 16, 15, 14, 11], left: [18, 17, 16, 15, 14, 12], e2: 2140, lh: 2.1, p4: 0.8, endometre: 9.8, dose: 200 },
    ],
    consentOk: true, serologyOk: true, ald: ald(1),
  },
  {
    id: 'AMP-24-0291', woman: { first: 'Anaïs', last: 'Rousseau', age: 37, birth: '21/05/1988', blood: 'B+' },
    partner: { first: 'Karim', last: 'Benali', age: 39, birth: '11/09/1986', blood: 'A+' },
    technique: 'ICSI', protocol: 'Agoniste long', stage: 'ponction', attempt: 3, doctor: 'Dr Morel',
    amh: 1.1, bmi: 24.0, cfa: 8, indication: 'Insuffisance ovarienne débutante', nextAction: 'Fécondation ICSI 14:30', nextAt: '14:30',
    consentOk: true, serologyOk: true, ald: ald(3),
  },
  {
    id: 'AMP-23-1102', woman: { first: 'Léa', last: 'Garnier', age: 32, birth: '08/01/1993', blood: 'O-' },
    partner: { first: 'Hugo', last: 'Garnier', age: 33, birth: '19/04/1992', blood: 'O+' },
    technique: 'TEC', protocol: 'Cycle substitué', stage: 'transfert', attempt: 1, doctor: 'Dr Benali',
    amh: 3.2, bmi: 20.4, cfa: 18, indication: 'Freeze-all post-HSO', nextAction: 'Dévitrification J5 · 08:15', nextAt: '10:15',
    consentOk: true, serologyOk: true, ald: ald(1),
  },
  {
    id: 'AMP-24-1182', woman: { first: 'Élodie', last: 'Blanchard', age: 32, birth: '14/05/1992', blood: 'A+' },
    partner: { first: 'Thomas', last: 'Blanchard', age: 34, birth: '30/10/1990', blood: 'A+' },
    technique: 'TEC', protocol: 'Protocole RIF (intralipides + prednisolone)', stage: 'grossesse', attempt: 4, doctor: 'Dr Morel',
    amh: 1.82, bmi: 21.4, cfa: 11, indication: "Échecs d'implantation répétés (RIF)", nextAction: 'Écho datation 6 SA', nextAt: '09:00',
    hcg: [
      { day: 'J+10', date: '28/12', value: 245 },
      { day: 'J+12', date: '30/12', value: 580 },
      { day: 'J+16', date: '03/01', value: 2480 },
    ],
    consentOk: true, serologyOk: true, ald: ald(2),
  },
  {
    id: 'AMP-24-0942', woman: { first: 'Sophie', last: 'Dupuis', age: 34, birth: '04/02/1990', blood: 'O+', nir: '2 90 04 75 118 421' },
    partner: { first: 'Thomas', last: 'Leclerc', age: 36, birth: '15/06/1988', blood: 'A+' },
    technique: 'ICSI', protocol: 'Antagoniste court', stage: 'culture', attempt: 2, doctor: 'Dr Moreau',
    amh: 1.8, bmi: 23.2, cfa: 10, indication: 'Endométriose stade II', nextAction: 'Grading J5 · décision transfert', nextAt: '11:00',
    consentOk: false, serologyOk: true, ald: ald(2, 3), alerts: ['Consentement conjoint ICSI non signé'],
  },
  {
    id: 'AMP-24-8912', woman: { first: 'Lucie', last: 'Bernard', age: 31, birth: '17/08/1994', blood: 'B-' },
    partner: { first: 'Julien', last: 'Bernard', age: 33, birth: '02/02/1992', blood: 'O+' },
    technique: 'FIV', protocol: 'Antagoniste', stage: 'stimulation', attempt: 1, doctor: 'Dr Morel',
    amh: 6.8, bmi: 23.1, cfa: 32, indication: 'SOPK phénotype A', nextAction: 'Écho monitoring J9 · 11:00', nextAt: '11:00',
    alerts: ['Risque HSO élevé · E2 4 380 pg/mL · 24 follicules'],
    monitoring: [
      { day: 1, date: '06/10', right: [6, 6, 5, 5, 5, 4, 4, 4, 4, 3, 3, 3], left: [6, 5, 5, 5, 5, 4, 4, 4, 3, 3, 3, 3], e2: 80, lh: 8.2, p4: 0.4, endometre: 5.5, dose: 150 },
      { day: 5, date: '10/10', right: [11, 10, 10, 10, 9, 9, 8, 8, 8, 7, 7, 6], left: [10, 10, 10, 9, 9, 9, 8, 8, 7, 7, 6, 6], e2: 1240, lh: 5.1, p4: 0.5, endometre: 7.8, dose: 150 },
      { day: 7, date: '12/10', right: [15, 14, 14, 13, 13, 12, 12, 11, 11, 10, 9, 8], left: [14, 14, 13, 13, 12, 12, 11, 11, 10, 9, 9, 8], e2: 2850, lh: 3.0, p4: 0.7, endometre: 9.4, dose: 112 },
      { day: 9, date: '14/10', right: [18, 17, 17, 16, 16, 15, 15, 14, 14, 13, 12, 11], left: [18, 17, 16, 16, 15, 15, 14, 14, 13, 12, 12, 10], e2: 4380, lh: 1.8, p4: 1.1, endometre: 10.6, dose: 75 },
    ],
    consentOk: true, serologyOk: true, ald: ald(1),
  },
  {
    id: 'AMP-24-0812', project: 'couple-femmes', woman: { first: 'Clara', last: 'Nguyen', age: 33, birth: '19/02/1992', blood: 'B+' },
    partner: { first: 'Marie', last: 'Nguyen', age: 34, birth: '07/07/1991', blood: 'A+' },
    technique: 'IIU', protocol: 'IAD · cycle stimulé', stage: 'stimulation', attempt: 1, doctor: 'Dr Benali',
    amh: 2.1, bmi: 20.8, cfa: 12, indication: 'Projet parental couple de femmes (loi 2021)', nextAction: 'Écho J11 · 10:00', nextAt: '10:00',
    monitoring: [
      { day: 7, date: '12/10', right: [12, 9], left: [10], e2: 210, lh: 5.0, p4: 0.4, endometre: 7.2, dose: 75 },
      { day: 9, date: '14/10', right: [15, 10], left: [11], e2: 320, lh: 6.2, p4: 0.5, endometre: 8.0, dose: 75 },
    ],
    consentOk: true, serologyOk: true, ald: ald(0, 0),
  },
  {
    id: 'AMP-24-0790', project: 'solo', woman: { first: 'Léa', last: 'Martin', age: 38, birth: '11/04/1987', blood: 'O+' },
    technique: 'FIV', protocol: 'Agoniste long · don de sperme', stage: 'ponction', attempt: 2, doctor: 'Dr Morel',
    amh: 0.9, bmi: 21.0, cfa: 6, indication: 'Projet parental femme seule (loi 2021)', nextAction: 'Fécondation FIV 15:00', nextAt: '15:00',
    consentOk: true, serologyOk: true, ald: ald(1),
  },
  {
    id: 'AMP-24-0577', woman: { first: 'Julie', last: 'Dupont', age: 41, birth: '23/11/1984', blood: 'A-' },
    partner: { first: 'Marc', last: 'Dupont', age: 43, birth: '09/03/1982', blood: 'B+' },
    technique: 'FIV-DO', protocol: 'Don d\'ovocytes', stage: 'bilan', attempt: 1, doctor: 'Dr Benali',
    amh: 0.3, bmi: 25.8, cfa: 3, indication: 'Insuffisance ovarienne prématurée', nextAction: 'Appariement donneuse', nextAt: '—',
    consentOk: true, serologyOk: false, ald: ald(0), alerts: ['Sérologies conjoint expirées (> 12 mois)'],
  },
  {
    id: 'AMP-24-0610', woman: { first: 'Inès', last: 'Marchand', age: 29, birth: '05/06/1996', blood: 'O+' },
    technique: 'Préservation', protocol: 'Autoconservation ovocytaire', stage: 'bilan', attempt: 1, doctor: 'Dr Morel',
    amh: 1.1, bmi: 21.0, cfa: 9, indication: 'Préservation sociétale', nextAction: '1ʳᵉ consultation · 14:00', nextAt: '14:00',
    consentOk: true, serologyOk: true, ald: ald(0),
  },
  {
    id: 'AMP-24-0731', woman: { first: 'Nora', last: 'Haddad', age: 35, birth: '30/09/1990', blood: 'AB+' },
    partner: { first: 'Samir', last: 'Haddad', age: 37, birth: '14/01/1988', blood: 'O+' },
    technique: 'FIV', protocol: 'Antagoniste', stage: 'attente_hcg', attempt: 2, doctor: 'Dr Morel',
    amh: 2.0, bmi: 22.8, cfa: 12, indication: 'Infertilité tubaire', nextAction: 'Résultat β-hCG attendu 16:00', nextAt: '16:00',
    hcg: [{ day: 'J+11', date: '14/10', value: 132 }],
    consentOk: true, serologyOk: true, ald: ald(2),
  },
  {
    id: 'AMP-24-0455', woman: { first: 'Claire', last: 'Moreau', age: 38, birth: '27/02/1987', blood: 'A+' },
    partner: { first: 'Antoine', last: 'Moreau', age: 40, birth: '01/12/1985', blood: 'A+' },
    technique: 'IIU', protocol: 'Stimulation pauci-folliculaire', stage: 'declenchement', attempt: 3, doctor: 'Dr Benali',
    amh: 1.5, bmi: 24.5, cfa: 9, indication: 'Infertilité inexpliquée', nextAction: 'IIU J+1 · 09:30', nextAt: '09:30',
    consentOk: true, serologyOk: true, ald: ald(0, 3),
  },
];

export const coupleName = (c: Couple) => c.partner ? `${c.woman.first} & ${c.partner.first} ${c.woman.last}` : `${c.woman.first} ${c.woman.last}`;
export const projectLabel = (c: Couple) => c.project === 'solo' ? 'Femme seule' : c.project === 'couple-femmes' ? 'Couple de femmes' : c.technique === 'Préservation' ? 'Préservation' : 'Couple';
export const partnerLabel = (c: Couple) => c.project === 'couple-femmes' ? 'Conjointe' : 'Conjoint';
export const findCouple = (id?: string) => couples.find((c) => c.id === id);

// ---------- Agenda du jour ----------
export type ActType = 'ponction' | 'transfert' | 'echo' | 'consultation' | 'staff' | 'iiu';
export interface AgendaItem { time: string; end: string; type: ActType; coupleId?: string; title: string; room: string; staff: string; status: 'done' | 'live' | 'todo'; note?: string }

export const agenda: AgendaItem[] = [
  { time: '08:00', end: '08:30', type: 'ponction', coupleId: 'AMP-24-0577', title: 'Ponction · M. Petit', room: 'Bloc 1', staff: 'Dr Morel · Anesth. Dr Leroy', status: 'done', note: '14 ovocytes recueillis' },
  { time: '08:45', end: '09:15', type: 'ponction', title: 'Ponction · S. Arnaud', room: 'Bloc 1', staff: 'Dr Morel · Anesth. Dr Leroy', status: 'done', note: '9 ovocytes recueillis' },
  { time: '09:30', end: '10:00', type: 'ponction', coupleId: 'AMP-24-0291', title: 'Ponction · ICSI', room: 'Bloc 1', staff: 'Dr Morel · Anesth. Dr Leroy', status: 'live', note: 'Témoin RFID validé' },
  { time: '09:30', end: '09:45', type: 'iiu', coupleId: 'AMP-24-0455', title: 'Insémination intra-utérine', room: 'Salle 3', staff: 'Dr Benali', status: 'todo' },
  { time: '10:15', end: '10:35', type: 'transfert', coupleId: 'AMP-23-1102', title: 'Transfert J5 · TEC', room: 'Salle 2', staff: 'Dr Benali · Embryo. M. Petit', status: 'todo', note: 'Décongélation 08:15 ✓ · Blasto 4AA' },
  { time: '11:00', end: '12:30', type: 'echo', coupleId: 'AMP-24-8912', title: 'Échos de monitoring (6)', room: 'Box écho 3', staff: 'Dr Morel', status: 'todo', note: '+ bilan E2/LH/P4' },
  { time: '13:30', end: '14:00', type: 'transfert', coupleId: 'AMP-24-0942', title: 'Transfert J5 frais', room: 'Salle 2', staff: 'Dr Moreau', status: 'todo' },
  { time: '14:00', end: '14:45', type: 'consultation', coupleId: 'AMP-24-0610', title: '1ʳᵉ consultation · autoconservation', room: 'Téléconsultation', staff: 'Dr Morel', status: 'todo', note: 'AMH 1,1 ng/mL' },
  { time: '16:30', end: '17:30', type: 'staff', title: 'Staff pluridisciplinaire (RCP)', room: "Salle de réunion", staff: '9 dossiers', status: 'todo' },
];

// ---------- Laboratoire d'embryologie ----------
export type EmbryoFate = 'transfert' | 'vitrifier' | 'culture' | 'arret' | 'biopsie' | null;
export interface Embryo { id: string; grade: string; stage: string; score: number; fragmentation: number; kinetics: { t2: number; t5: number; tB?: number }; fate: EmbryoFate }

export const cohort = {
  coupleId: 'AMP-24-0942', day: 5, incubator: 'EmbryoScope+ #2', oocytes: 13, mii: 11, fertilized: 9, cleaved: 7, blasto: 5,
  embryos: [
    { id: 'E1', grade: '4AA', stage: 'Blastocyste expansé', score: 9.1, fragmentation: 0, kinetics: { t2: 26.1, t5: 49.8, tB: 104.2 }, fate: 'transfert' },
    { id: 'E2', grade: '4AB', stage: 'Blastocyste expansé', score: 8.4, fragmentation: 5, kinetics: { t2: 27.4, t5: 51.2, tB: 106.9 }, fate: 'vitrifier' },
    { id: 'E3', grade: '3BB', stage: 'Blastocyste', score: 7.2, fragmentation: 10, kinetics: { t2: 28.0, t5: 53.0, tB: 110.4 }, fate: 'vitrifier' },
    { id: 'E4', grade: '2BC', stage: 'Blastocyste précoce', score: 5.0, fragmentation: 15, kinetics: { t2: 29.2, t5: 55.9 }, fate: 'culture' },
    { id: 'E5', grade: 'Morula', stage: 'Morula', score: 3.6, fragmentation: 20, kinetics: { t2: 31.0, t5: 58.4 }, fate: 'culture' },
    { id: 'E6', grade: 'Arrêt', stage: 'Arrêt J3', score: 0.8, fragmentation: 40, kinetics: { t2: 33.5, t5: 70.1 }, fate: 'arret' },
    { id: 'E7', grade: 'Arrêt', stage: 'Arrêt J2', score: 0.4, fragmentation: 50, kinetics: { t2: 38.2, t5: 0 }, fate: 'arret' },
  ] as Embryo[],
};

// ---------- Cryobanque ----------
export interface Tank { id: string; name: string; model: string; content: string; temp: number; ln2: number; used: number; capacity: number; status: 'active' | 'quarantaine' | 'secours' | 'alerte' }
export const tanks: Tank[] = [
  { id: 'C1', name: 'Cuve Alpha', model: 'MVE SC 47/11', content: 'Embryons J5/J6', temp: -196.0, ln2: 86, used: 404, capacity: 480, status: 'active' },
  { id: 'C2', name: 'Cuve Bêta', model: 'MVE SC 47/11', content: 'Embryons J3 & blastos', temp: -195.9, ln2: 72, used: 346, capacity: 480, status: 'active' },
  { id: 'C3', name: 'Cuve Gamma', model: 'MVE SC 34/18', content: 'Ovocytes vitrifiés MII', temp: -195.0, ln2: 22, used: 292, capacity: 480, status: 'alerte' },
  { id: 'C4', name: 'Cuve Delta', model: 'MVE SC 47/11', content: 'Spermatozoïdes · don & autoconservation', temp: -196.1, ln2: 91, used: 428, capacity: 480, status: 'active' },
  { id: 'C5', name: 'Cuve Epsilon', model: 'MVE SC 20/12', content: 'Quarantaine sérologies +', temp: -195.8, ln2: 97, used: 120, capacity: 480, status: 'quarantaine' },
  { id: 'C6', name: 'Cuve Zêta', model: 'MVE SC 47/11', content: 'Cuve de secours', temp: -195.5, ln2: 100, used: 0, capacity: 480, status: 'secours' },
];

export interface Straw { code: string; coupleId: string; type: 'Embryon' | 'Ovocyte' | 'Sperme'; detail: string; date: string; tank: string; canister: string; cane: string; position: number }
export const straws: Straw[] = [
  { code: 'CRY-24-4841', coupleId: 'AMP-23-1102', type: 'Embryon', detail: 'Blasto J5 4AA', date: '12/06/2024', tank: 'C1', canister: 'A3', cane: '02', position: 1 },
  { code: 'CRY-24-4842', coupleId: 'AMP-23-1102', type: 'Embryon', detail: 'Blasto J5 4AB', date: '12/06/2024', tank: 'C1', canister: 'A3', cane: '02', position: 2 },
  { code: 'CRY-24-3310', coupleId: 'AMP-24-1182', type: 'Embryon', detail: 'Blasto J6 3BB', date: '02/09/2024', tank: 'C1', canister: 'A1', cane: '04', position: 3 },
  { code: 'CRY-24-5120', coupleId: 'AMP-24-0610', type: 'Ovocyte', detail: '6 MII (2 paillettes)', date: '—', tank: 'C3', canister: 'G2', cane: '01', position: 1 },
  { code: 'CRY-22-0912', coupleId: 'AMP-24-0731', type: 'Sperme', detail: 'Autoconservation pré-chimio', date: '18/03/2022', tank: 'C4', canister: 'D5', cane: '03', position: 4 },
];

// ---------- Consentements / devenir des embryons ----------
export interface ConsentReminder { coupleId: string; embryos: number; frozenSince: string; due: string; status: 'échu' | 'à relancer' | 'envoyé' | 'signé'; choice?: string }
export const consentReminders: ConsentReminder[] = [
  { coupleId: 'AMP-23-1102', embryos: 2, frozenSince: '12/06/2024', due: '12/06/2025', status: 'échu' },
  { coupleId: 'AMP-24-1182', embryos: 1, frozenSince: '02/09/2024', due: '02/09/2025', status: 'à relancer' },
  { coupleId: 'AMP-24-0731', embryos: 3, frozenSince: '20/10/2023', due: '20/10/2025', status: 'envoyé' },
  { coupleId: 'AMP-24-0291', embryos: 2, frozenSince: '11/01/2024', due: '11/01/2026', status: 'signé', choice: 'Maintien du projet parental' },
];

// ---------- Témoin électronique ----------
export interface WitnessEvent { time: string; step: string; detail: string; operator: string; ok: boolean }
export const witnessLog: WitnessEvent[] = [
  { time: '09:47', step: 'Discordance détectée · ICSI', detail: 'Boîte Rousseau ≠ paillette sperme Benali · poste ICSI 2', operator: 'C. Girard', ok: false },
  { time: '09:41', step: 'Recueil ovocytaire → boîte', detail: 'Rousseau A. · hotte H-1', operator: 'C. Girard', ok: true },
  { time: '08:15', step: 'Décongélation → transfert', detail: 'Garnier L. · Cuve C1 / canister A3', operator: 'M. Petit', ok: true },
  { time: '08:02', step: 'Préparation sperme → tube', detail: 'Leclerc T. · centrifugeuse 1', operator: 'A. Nguyen', ok: true },
  { time: '07:55', step: 'Ouverture incubateur', detail: 'EmbryoScope+ #2 · slide 4', operator: 'M. Petit', ok: true },
];

// ---------- Qualité / ABM ----------
export const qualityMonths = ['Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.'];
export const quality = {
  fecondation: [74, 77, 75, 78, 76, 76],
  blastulation: [52, 55, 54, 56, 58, 57],
  grossesse: [39, 41, 40, 43, 42, 42],
};
export const pregnancyByAge = [
  { band: '< 30', centre: 52.4, national: 44.1 },
  { band: '30–34', centre: 47.3, national: 39.0 },
  { band: '35–37', centre: 41.2, national: 33.5 },
  { band: '38–40', centre: 29.8, national: 23.6 },
  { band: '41–42', centre: 13.2, national: 10.4 },
  { band: '> 42', centre: 6.1, national: 4.2 },
];

// ---------- Vigilance ----------
export interface Vigilance { id: string; date: string; type: string; severity: 'grave' | 'modéré' | 'mineur'; coupleId?: string; summary: string; status: 'brouillon' | 'transmis ARS' | 'en instruction' | 'clos'; deadlineH?: number }
export const vigilances: Vigilance[] = [
  { id: 'AMPA-2024-007', date: '17/10/2024', type: 'HSO sévère avec hospitalisation', severity: 'grave', coupleId: 'AMP-24-8912', summary: 'J+3 post-ponction · ascite, épanchement pleural débutant, Ht 44 %', status: 'en instruction' },
  { id: 'AMPA-2024-006', date: '02/09/2024', type: 'Incident cuve LN2', severity: 'modéré', summary: 'Chute de niveau Cuve Gamma · remplissage d\'urgence, aucun échantillon perdu', status: 'clos' },
  { id: 'AMPA-2024-005', date: '14/06/2024', type: 'Discordance témoin électronique', severity: 'mineur', summary: 'Erreur d\'étiquetage détectée avant manipulation · REX réalisé', status: 'clos' },
];

// ---------- Facturation ----------
export const billingLines = [
  { date: '06/10 → 14/10', ccam: 'YYYY030', label: 'Monitorage de l\'ovulation (forfait écho + hormonologie)', base: 92.4, status: 'Validé' },
  { date: '15/10', ccam: 'JJFA001', label: 'Ponction ovocytaire transvaginale échoguidée', base: 110.63, status: 'À valider' },
  { date: '15/10', ccam: 'ZZQX005', label: 'Anesthésie générale ambulatoire', base: 95.13, status: 'À valider' },
  { date: '15/10', ccam: 'JSEC001', label: 'Fécondation in vitro avec micro-injection (ICSI)', base: 432.0, status: 'Brouillon' },
  { date: '20/10', ccam: 'JSED001', label: 'Transfert embryonnaire intra-utérin', base: 69.12, status: 'Brouillon' },
];

// ---------- Messagerie / portail ----------
export const messages = [
  { coupleId: 'AMP-23-1102', when: '9:12', text: 'Dois-je arrêter la progestérone avant le transfert ?' },
  { coupleId: 'AMP-24-0318', when: '8:47', text: "Photo de l'injection jointe — rougeur au point d'injection" },
  { coupleId: 'AMP-24-0942', when: 'Hier', text: 'Spermogramme déposé dans les documents' },
];
