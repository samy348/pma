// Données de démonstration — identités fictives. Ne jamais exécuter en production.
import { PrismaClient, type Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { dayRange, localYmd } from '../src/lib/time.js';

const TZ = 'America/Port-au-Prince';
/** Heure locale de la clinique (jour J + offset). */
const at = (offsetDays: number, h: number, m = 0) => new Date(dayRange(TZ, localYmd(new Date(Date.now() + offsetDays * 86_400_000), TZ)).start.getTime() + (h * 60 + m) * 60_000);

const prisma = new PrismaClient();
const DEMO_PASSWORD = 'Demo-Artis-2026';
const d = (offsetDays: number, h = 9, m = 0) => { const x = new Date(); x.setDate(x.getDate() + offsetDays); x.setHours(h, m, 0, 0); return x; };

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Seed interdit en production');

  // Remise à zéro (les tables en ajout seul sont vidées par TRUNCATE, qui ne déclenche pas les triggers ligne)
  await prisma.$executeRawUnsafe(`TRUNCATE "PatientOtp","PatientAccount","PgtBiopsy","PgtShipment","StaffCase","StaffMeeting","AdverseEvent","SpermAnalysis","PregnancyEcho","IdempotencyRecord","Payment","InvoiceLine","Invoice","Tariff","AuditLog","WitnessEvent","Appointment","Consent","Straw","TankReading","Tank","Embryo","HcgResult","Scan","Cycle","Consultation","Dossier","Patient","Counter","User","Clinic" RESTART IDENTITY CASCADE`);

  const clinic = await prisma.clinic.create({ data: { name: 'Centre de Fertilité Démo · Pétion-Ville', address: 'Pétion-Ville, Haïti', phone: '+509 0000 0000' } });
  const hash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const mk = (email: string, name: string, role: Role) => prisma.user.create({ data: { clinicId: clinic.id, email, name, role, passwordHash: hash } });
  const admin = await mk('admin@demo.ht', 'Administrateur', 'ADMIN');
  const md = await mk('medecin@demo.ht', 'Dr Nadège Pierre', 'MEDECIN');
  const emb = await mk('embryo@demo.ht', 'Jean-Robert Louis', 'EMBRYOLOGISTE');
  const nurse = await mk('coord@demo.ht', 'Marie-Claire Joseph', 'COORDINATRICE');
  await mk('accueil@demo.ht', 'Stéphanie Augustin', 'ACCUEIL');
  await mk('direction@demo.ht', 'Dr Frantz Étienne', 'DIRECTION');

  const p = (firstName: string, lastName: string, birth: string, sex: 'F' | 'M', extra = {}) =>
    prisma.patient.create({ data: { clinicId: clinic.id, firstName, lastName, birthDate: new Date(birth), sex, phone: '+509 3' + Math.floor(1000000 + Math.random() * 8999999), ...extra } });

  let n = 0;
  const dossier = async (data: { projectType: 'COUPLE' | 'COUPLE_FEMMES' | 'FEMME_SEULE' | 'PRESERVATION'; womanId: string; partnerId?: string; indication: string; amh: number; cfa: number; bmi: number }) => {
    n++;
    await prisma.counter.upsert({ where: { clinicId_key: { clinicId: clinic.id, key: `AMP-${String(new Date().getFullYear()).slice(2)}` } }, create: { clinicId: clinic.id, key: `AMP-${String(new Date().getFullYear()).slice(2)}`, value: n }, update: { value: n } });
    return prisma.dossier.create({ data: { ...data, clinicId: clinic.id, number: `AMP-${String(new Date().getFullYear()).slice(2)}-${String(n).padStart(4, '0')}`, referentId: md.id } });
  };

  // 1. Couple en stimulation (ICSI)
  const w1 = await p('Fabienne', 'Charles', '1991-03-12', 'F', { bloodGroup: 'O+', idDocType: 'CIN', idDocNo: '00-00-00-0000-00-00001', phone: '+509 3700 0001', reminderChannel: 'WHATSAPP' });
  // Accès au portail patient (connexion par code SMS ; en mode console, le code apparaît dans les journaux de l'API)
  await prisma.patientAccount.create({ data: { clinicId: clinic.id, patientId: w1.id, phone: '+50937000001', locale: 'ht', createdBy: 'seed' } });
  const m1 = await p('Wilson', 'Charles', '1988-07-02', 'M', { bloodGroup: 'A+' });
  const d1 = await dossier({ projectType: 'COUPLE', womanId: w1.id, partnerId: m1.id, indication: 'Infertilité masculine (OATS modérée)', amh: 2.4, cfa: 14, bmi: 23.1 });
  const c1 = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d1.id, attempt: 1, technique: 'ICSI', protocol: 'Antagoniste', stage: 'STIMULATION', startedAt: d(-9) } });
  for (const s of [
    { day: 5, right: [11, 10, 9, 8, 8, 7], left: [10, 9, 9, 8, 7], e2: 540, lh: 4.8, p4: 0.4, endometrium: 7.1, fshDose: 225, at: -4 },
    { day: 7, right: [15, 14, 13, 12, 11, 10, 9], left: [14, 13, 13, 12, 10, 9], e2: 1180, lh: 2.9, p4: 0.5, endometrium: 8.4, fshDose: 225, at: -2 },
    { day: 9, right: [19, 18, 17, 16, 15, 14, 11], left: [18, 17, 16, 15, 14, 12], e2: 2140, lh: 2.1, p4: 0.8, endometrium: 9.8, fshDose: 200, at: 0 },
  ]) {
    const { at, ...rest } = s;
    await prisma.scan.create({ data: { ...rest, cycleId: c1.id, authorId: md.id, performedAt: d(at, 8) } });
  }
  await prisma.consultation.create({ data: { clinicId: clinic.id, dossierId: d1.id, patientId: w1.id, authorId: md.id, type: 'PREMIERE', at: d(-60, 10), motif: 'Infertilité primaire depuis 3 ans', history: 'G0P0. Cycles réguliers 28 j. Pas d\'antécédent chirurgical.', vitals: { poidsKg: 64, tailleCm: 166, imc: 23.2, taSys: 118, taDia: 74 }, exam: 'Examen gynécologique normal. Échographie : CFA 14.', conclusion: 'Infertilité masculine (OATS) — indication ICSI.', plan: 'Bilan pré-FIV, sérologies, consentements. Protocole antagoniste.', status: 'SIGNEE', signedAt: d(-60, 11) } });
  await prisma.consultation.create({ data: { clinicId: clinic.id, dossierId: d1.id, patientId: m1.id, authorId: md.id, type: 'PREMIERE', at: d(-60, 10, 30), motif: 'Bilan masculin', exam: 'Spermogramme : 11,2 M/mL, mobilité 26 %, formes typiques 3 %.', conclusion: 'OATS modérée.', status: 'SIGNEE', signedAt: d(-60, 11) } });
  await prisma.consent.create({ data: { clinicId: clinic.id, dossierId: d1.id, type: 'ICSI', status: 'SIGNE', signers: ['Fabienne Charles', 'Wilson Charles'], signedAt: d(-30) } });

  // 2. Femme seule (don de sperme), culture J5
  const w2 = await p('Rose-Marie', 'Dorval', '1987-04-11', 'F', { bloodGroup: 'B+', reminderChannel: 'AUCUN' });
  const d2 = await dossier({ projectType: 'FEMME_SEULE', womanId: w2.id, indication: 'Projet parental femme seule · don de sperme', amh: 0.9, cfa: 6, bmi: 21 });
  const c2 = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d2.id, attempt: 1, technique: 'FIV', protocol: 'Agoniste long', stage: 'CULTURE', oocytes: 9, opuAt: d(-5, 9) } });
  for (const [label, grade, score, fate] of [['E1', '4AA', 9.1, 'TRANSFERT'], ['E2', '4AB', 8.4, 'VITRIFIER'], ['E3', '3BB', 7.2, 'VITRIFIER'], ['E4', 'Morula', 3.6, 'CULTURE'], ['E5', 'Arrêt', 0.6, 'ARRET']] as const) {
    await prisma.embryo.create({ data: { cycleId: c2.id, label, day: 5, grade, score, fate } });
  }

  // 3. TEC en attente de β-hCG
  const w3 = await p('Judith', 'Toussaint', '1990-09-30', 'F', { bloodGroup: 'A-' });
  const m3 = await p('Ricardo', 'Toussaint', '1986-01-14', 'M');
  const d3 = await dossier({ projectType: 'COUPLE', womanId: w3.id, partnerId: m3.id, indication: 'Infertilité tubaire', amh: 2.0, cfa: 12, bmi: 22.8 });
  const c3 = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d3.id, attempt: 2, technique: 'TEC', protocol: 'Cycle substitué', stage: 'ATTENTE_HCG', transferAt: d(-14) } });
  await prisma.hcgResult.createMany({ data: [{ cycleId: c3.id, value: 245, takenAt: d(-4, 8) }, { cycleId: c3.id, value: 580, takenAt: d(-2, 8) }] });

  // 4. Couple de femmes, bilan
  const w4 = await p('Ketsia', 'Jean-Baptiste', '1993-02-19', 'F');
  const w4b = await p('Daphnée', 'Jean-Baptiste', '1991-07-07', 'F');
  const d4 = await dossier({ projectType: 'COUPLE_FEMMES', womanId: w4.id, partnerId: w4b.id, indication: 'Projet parental couple de femmes · IAD', amh: 2.1, cfa: 12, bmi: 20.8 });
  await prisma.consent.create({ data: { clinicId: clinic.id, dossierId: d4.id, type: 'PRISE_EN_CHARGE' } });
  await prisma.consultation.create({ data: { clinicId: clinic.id, dossierId: d4.id, patientId: w4.id, authorId: nurse.id, type: 'SUIVI', motif: 'Entretien de coordination', conclusion: '', status: 'BROUILLON' } });

  // 5. Couple déclenché hier soir : ponction ce matin
  const w5 = await p('Nathalie', 'Désir', '1989-12-03', 'F', { bloodGroup: 'A+', lang: 'fr' });
  const m5 = await p('Pierre', 'Désir', '1987-05-21', 'M', { bloodGroup: 'O+' });
  const d5 = await dossier({ projectType: 'COUPLE', womanId: w5.id, partnerId: m5.id, indication: 'Infertilité inexpliquée', amh: 2.8, cfa: 15, bmi: 22.4 });
  await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d5.id, attempt: 1, technique: 'ICSI', protocol: 'Antagoniste', stage: 'DECLENCHEMENT', startedAt: d(-11), triggerAt: at(-1, 21, 30), triggerDrug: 'hCG-r 250 µg', opuAt: at(0, 9, 30) } });
  await prisma.consent.createMany({ data: [
    { clinicId: clinic.id, dossierId: d5.id, type: 'PRISE_EN_CHARGE', status: 'SIGNE', signers: ['Nathalie Désir', 'Pierre Désir'], signerIds: [w5.id, m5.id], signedAt: d(-40) },
    { clinicId: clinic.id, dossierId: d5.id, type: 'ICSI', status: 'SIGNE', signers: ['Nathalie Désir', 'Pierre Désir'], signerIds: [w5.id, m5.id], signedAt: d(-40) },
  ] });

  // 6. TEC à préparer : un blastocyste vitrifié à décongeler
  const w6 = await p('Marlène', 'Georges', '1992-08-15', 'F', { bloodGroup: 'B+' });
  const m6 = await p('Évens', 'Georges', '1990-03-09', 'M');
  const d6 = await dossier({ projectType: 'COUPLE', womanId: w6.id, partnerId: m6.id, indication: 'SOPK · freeze-all antérieur', amh: 5.1, cfa: 28, bmi: 24.0 });
  await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d6.id, attempt: 2, technique: 'TEC', protocol: 'Cycle substitué', stage: 'BILAN', startedAt: d(-18) } });

  // Historique : cycles terminés (alimente les statistiques)
  const embryosOf = (cycleId: string, grades: string[]) => prisma.embryo.createMany({ data: grades.map((g, i) => ({ cycleId, label: `E${i + 1}`, day: 5, grade: g, fate: (i === 0 ? 'TRANSFERT' : /^\d/.test(g) ? 'VITRIFIER' : 'ARRET') as 'TRANSFERT' | 'VITRIFIER' | 'ARRET' })) });
  const h3 = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d3.id, attempt: 1, technique: 'ICSI', protocol: 'Antagoniste', stage: 'CLOS', startedAt: d(-200), oocytes: 10, mii: 8, fertilized: 6, opuAt: d(-188), transferAt: d(-183), embryosTransferred: 1, transferDetails: { items: ['E1 4AB'], embryoDay: 5 }, outcome: 'NEGATIF', closedAt: d(-170) } });
  await embryosOf(h3.id, ['4AB', '3BB', '3BC', 'Arrêt']);
  const h6 = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d6.id, attempt: 1, technique: 'ICSI', protocol: 'Antagoniste', stage: 'CLOS', startedAt: d(-170), oocytes: 22, mii: 18, fertilized: 14, opuAt: d(-158), outcome: 'FREEZE_ALL', closedAt: d(-153) } });
  await embryosOf(h6.id, ['5AA', '4AA', '4AB', '4BB', '3BB', '3BC', 'Arrêt']);

  const w7 = await p('Mirlande', 'Pierre-Louis', '1990-06-21', 'F');
  const m7 = await p('Junior', 'Pierre-Louis', '1987-10-02', 'M');
  const d7 = await dossier({ projectType: 'COUPLE', womanId: w7.id, partnerId: m7.id, indication: 'Infertilité tubaire', amh: 2.2, cfa: 13, bmi: 23.5 });
  const h7 = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d7.id, attempt: 1, technique: 'ICSI', protocol: 'Antagoniste', stage: 'CLOS', startedAt: d(-330), oocytes: 11, mii: 9, fertilized: 7, opuAt: d(-318), transferAt: d(-313), embryosTransferred: 1, transferDetails: { items: ['E1 4AA'], embryoDay: 5 }, outcome: 'NAISSANCE', closedAt: d(-40) } });
  await embryosOf(h7.id, ['4AA', '4AB', '3BB']);
  await prisma.pregnancyEcho.create({ data: { cycleId: h7.id, performedAt: d(-292), sacs: 1, embryos: 1, heartbeat: true, crlMm: 9.6, bpm: 142, authorId: md.id } });

  // Grossesse gémellaire en cours : relais obstétrical à organiser
  const w8 = await p('Sabine', 'Alexis', '1991-01-30', 'F', { bloodGroup: 'O+' });
  const m8 = await p('Patrick', 'Alexis', '1988-04-11', 'M');
  const d8 = await dossier({ projectType: 'COUPLE', womanId: w8.id, partnerId: m8.id, indication: 'Insuffisance ovarienne débutante · 3ᵉ tentative', amh: 1.0, cfa: 7, bmi: 22.0 });
  const g8 = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d8.id, attempt: 3, technique: 'FIV', protocol: 'Agoniste court', stage: 'GROSSESSE', startedAt: d(-60), oocytes: 9, mii: 7, fertilized: 6, opuAt: d(-43), transferAt: at(-38, 9), embryosTransferred: 2, transferDetails: { items: ['E1 4AB', 'E2 3BB'], embryoDay: 5, justification: '3ᵉ tentative, réserve ovarienne basse · décision RCP' }, outcome: 'GROSSESSE_EVOLUTIVE' } });
  await embryosOf(g8.id, ['4AB', '3BB', '2BC']);
  await prisma.hcgResult.createMany({ data: [{ cycleId: g8.id, value: 310, takenAt: d(-27, 8) }, { cycleId: g8.id, value: 820, takenAt: d(-25, 8) }] });
  await prisma.pregnancyEcho.create({ data: { cycleId: g8.id, performedAt: d(-10, 10), sacs: 2, embryos: 2, heartbeat: true, crlMm: 7.2, bpm: 138, notes: 'Grossesse bichoriale biamniotique', authorId: md.id } });

  // Cryobanque
  const t1 = await prisma.tank.create({ data: { clinicId: clinic.id, code: 'C1', name: 'Cuve Alpha', model: 'MVE SC 47/11', content: 'Embryons', capacity: 480 } });
  const t2 = await prisma.tank.create({ data: { clinicId: clinic.id, code: 'C2', name: 'Cuve Bêta', model: 'MVE SC 34/18', content: 'Ovocytes & sperme', capacity: 480 } });
  await prisma.tank.create({ data: { clinicId: clinic.id, code: 'C9', name: 'Cuve de secours', capacity: 480, status: 'SECOURS' } });
  await prisma.tankReading.createMany({ data: [{ tankId: t1.id, tempC: -196, ln2Pct: 86 }, { tankId: t2.id, tempC: -195.2, ln2Pct: 24 }] });
  await prisma.straw.createMany({ data: [
    { clinicId: clinic.id, code: 'CRY-24-0001', dossierId: d3.id, type: 'EMBRYON', detail: 'Blasto J5 4AB', frozenAt: d(-200), tankId: t1.id, canister: 'A3', cane: '02', position: 1 },
    { clinicId: clinic.id, code: 'CRY-24-0002', dossierId: d3.id, type: 'EMBRYON', detail: 'Blasto J6 3BB', frozenAt: d(-200), tankId: t1.id, canister: 'A3', cane: '02', position: 2 },
  ] });
  await prisma.consent.create({ data: { clinicId: clinic.id, dossierId: d3.id, type: 'CONSERVATION', dueAt: d(10) } });
  await prisma.straw.create({ data: { clinicId: clinic.id, code: 'CRY-25-0310', dossierId: d6.id, type: 'EMBRYON', detail: 'Blasto J5 4AA', frozenAt: d(-150), tankId: t1.id, canister: 'A2', cane: '03', position: 1 } });
  await prisma.consent.create({ data: { clinicId: clinic.id, dossierId: d6.id, type: 'CONSERVATION', status: 'SIGNE', decision: 'MAINTIEN_PROJET', signers: ['Marlène Georges', 'Évens Georges'], signerIds: [w6.id, m6.id], signedAt: d(-150) } });
  // Rose-Marie Dorval : 2 blastocystes vitrifiés il y a un an, relance annuelle échue
  await prisma.straw.createMany({ data: [
    { clinicId: clinic.id, code: 'CRY-25-0101', dossierId: d2.id, type: 'EMBRYON', detail: 'Blasto J5 4AB', frozenAt: d(-370), tankId: t1.id, canister: 'A1', cane: '01', position: 1 },
    { clinicId: clinic.id, code: 'CRY-25-0102', dossierId: d2.id, type: 'EMBRYON', detail: 'Blasto J5 3BB', frozenAt: d(-370), tankId: t1.id, canister: 'A1', cane: '01', position: 2 },
  ] });
  await prisma.consent.create({ data: { clinicId: clinic.id, dossierId: d2.id, type: 'CONSERVATION', dueAt: d(-5) } });

  // Agenda du jour (heure de Port-au-Prince)
  await prisma.appointment.createMany({ data: [
    { clinicId: clinic.id, dossierId: d1.id, type: 'ECHO', startsAt: at(0, 8), endsAt: at(0, 8, 20), room: 'Box écho 1', staffId: md.id, status: 'TERMINE' },
    { clinicId: clinic.id, dossierId: d3.id, type: 'CONSULTATION', startsAt: at(0, 10), endsAt: at(0, 10, 30), room: 'Cabinet 2', staffId: md.id },
    { clinicId: clinic.id, dossierId: d2.id, type: 'TRANSFERT', startsAt: at(0, 11), endsAt: at(0, 11, 30), room: 'Salle de transfert', staffId: md.id },
    { clinicId: clinic.id, dossierId: d4.id, type: 'CONSULTATION', startsAt: at(0, 14), endsAt: at(0, 14, 45), room: 'Cabinet 1', staffId: nurse.id },
    { clinicId: clinic.id, type: 'STAFF', startsAt: at(0, 16), endsAt: at(0, 17), room: 'Salle de réunion', note: 'Staff pluridisciplinaire' },
    { clinicId: clinic.id, dossierId: d1.id, type: 'PONCTION', startsAt: at(2, 9), endsAt: at(2, 9, 45), room: 'Bloc 1', staffId: md.id },
    // Demain : rappels SMS / WhatsApp envoyés ce soir
    { clinicId: clinic.id, dossierId: d5.id, type: 'ECHO', startsAt: at(1, 8, 30), endsAt: at(1, 8, 50), room: 'Box écho 1', staffId: md.id },
    { clinicId: clinic.id, dossierId: d6.id, type: 'CONSULTATION', startsAt: at(1, 11), endsAt: at(1, 11, 30), room: 'Cabinet 1', staffId: md.id },
  ] });

  // Grille tarifaire — montants d'EXEMPLE, à remplacer par les tarifs réels de la clinique
  await prisma.tariff.createMany({ data: [
    { code: 'CS1', label: 'Première consultation', labelHt: 'Premye konsiltasyon', category: 'Consultations', price: 3500 },
    { code: 'CS2', label: 'Consultation de suivi', labelHt: 'Konsiltasyon swivi', category: 'Consultations', price: 2500 },
    { code: 'ECH', label: 'Échographie de monitoring', labelHt: 'Ekografi swivi', category: 'Imagerie', price: 2500 },
    { code: 'MON', label: 'Forfait monitoring de stimulation', labelHt: 'Fòfè swivi stimilasyon', category: 'Stimulation', price: 25000 },
    { code: 'PON', label: 'Ponction ovocytaire + anesthésie', labelHt: 'Ponksyon ovosit + anestezi', category: 'Bloc', price: 85000 },
    { code: 'ICSI', label: 'ICSI + culture embryonnaire', labelHt: 'ICSI + kilti anbriyon', category: 'Laboratoire', price: 120000 },
    { code: 'FIV', label: 'FIV classique + culture', labelHt: 'FIV klasik + kilti', category: 'Laboratoire', price: 95000 },
    { code: 'TRF', label: 'Transfert embryonnaire', labelHt: 'Transfè anbriyon', category: 'Bloc', price: 30000 },
    { code: 'TEC', label: 'Décongélation + transfert (TEC)', labelHt: 'Dekonjelasyon + transfè (TEC)', category: 'Laboratoire', price: 45000 },
    { code: 'IIU', label: 'Insémination intra-utérine', labelHt: 'Ensiminasyon nan matris', category: 'Bloc', price: 20000 },
    { code: 'CRY', label: 'Vitrification (par paillette)', labelHt: 'Vitrifikasyon (pa payèt)', category: 'Laboratoire', price: 15000 },
    { code: 'CNS', label: 'Conservation annuelle', labelHt: 'Konsèvasyon chak ane', category: 'Laboratoire', price: 12000 },
    { code: 'BHCG', label: 'Dosage β-hCG', labelHt: 'Tès β-hCG', category: 'Biologie', price: 1500 },
  ].map((t) => ({ ...t, clinicId: clinic.id, currency: 'HTG' as const })) });

  // Facture en gourdes, payée en partie par MonCash
  const inv = await prisma.invoice.create({ data: { clinicId: clinic.id, dossierId: d1.id, currency: 'HTG', status: 'PARTIELLE', number: `FAC-${String(new Date().getFullYear()).slice(2)}-00001`, issuedAt: d(-9), lines: { create: [{ code: 'MON', label: 'Forfait monitoring de stimulation', labelHt: 'Fòfè swivi stimilasyon', unitPrice: 25000 }, { code: 'PON', label: 'Ponction ovocytaire + anesthésie', labelHt: 'Ponksyon ovosit + anestezi', unitPrice: 85000 }, { code: 'ICSI', label: 'ICSI + culture embryonnaire', labelHt: 'ICSI + kilti anbriyon', unitPrice: 120000 }] } } });
  await prisma.payment.create({ data: { invoiceId: inv.id, amount: 100000, method: 'MOBILE_MONEY', provider: 'MonCash', reference: 'MC-DEMO-0001', paidAt: at(0, 9, 15) } });
  await prisma.counter.create({ data: { clinicId: clinic.id, key: `FAC-${String(new Date().getFullYear()).slice(2)}`, value: 1 } });

  await prisma.witnessEvent.create({ data: { clinicId: clinic.id, step: 'Recueil ovocytaire → boîte', expected: ['PAT-' + d2.number, 'BOITE-01'], scanned: ['PAT-' + d2.number, 'BOITE-01'], ok: true, operatorId: emb.id, witnessId: md.id } });

  // Patiente à 2 échecs de transfert : doit être suggérée au staff
  const w9 = await p('Guerline', 'Saint-Fleur', '1985-09-14', 'F');
  const m9 = await p('Ronald', 'Saint-Fleur', '1983-02-27', 'M');
  const d9 = await dossier({ projectType: 'COUPLE', womanId: w9.id, partnerId: m9.id, indication: 'Infertilité inexpliquée', amh: 0.8, cfa: 5, bmi: 26.1 });
  for (const [att, start] of [[1, -260], [2, -120]] as const) {
    const c = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d9.id, attempt: att, technique: 'ICSI', protocol: 'Antagoniste', stage: 'CLOS', startedAt: d(start), oocytes: 6, mii: 5, fertilized: 3, opuAt: d(start + 12), transferAt: d(start + 17), embryosTransferred: 1, transferDetails: { items: ['E1 3BB'], embryoDay: 5 }, outcome: 'NEGATIF', closedAt: d(start + 30) } });
    await embryosOf(c.id, ['3BB', '2BC', 'Arrêt']);
  }

  // Diagnostic préimplantatoire : prélèvements envoyés en attente de résultat (Beauvoir), cohorte J5 à biopsier (Michel)
  const w10 = await p('Nadine', 'Beauvoir', '1987-03-02', 'F');
  const m10 = await p('Frantz', 'Beauvoir', '1984-06-19', 'M');
  const d10 = await dossier({ projectType: 'COUPLE', womanId: w10.id, partnerId: m10.id, indication: 'Fausses couches à répétition · translocation équilibrée exclue', amh: 2.4, cfa: 14, bmi: 23.5 });
  const h10 = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d10.id, attempt: 1, technique: 'ICSI', protocol: 'Antagoniste', stage: 'CLOS', startedAt: d(-52), oocytes: 13, mii: 11, fertilized: 8, opuAt: d(-40), outcome: 'FREEZE_ALL', closedAt: d(-34) } });
  await prisma.embryo.createMany({ data: [['E1', '5AA'], ['E2', '4AB'], ['E3', '4BB']].map(([label, grade]) => ({ cycleId: h10.id, label, day: 5, grade, fate: 'BIOPSIE' as const })) });
  await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d10.id, attempt: 2, technique: 'TEC', protocol: 'Cycle substitué', stage: 'BILAN', startedAt: d(-3) } });
  await prisma.consent.createMany({ data: [
    { clinicId: clinic.id, dossierId: d10.id, type: 'ICSI', status: 'SIGNE', signers: ['Nadine Beauvoir', 'Frantz Beauvoir'], signerIds: [w10.id, m10.id], signedAt: d(-55) },
    { clinicId: clinic.id, dossierId: d10.id, type: 'PGT', status: 'SIGNE', signers: ['Nadine Beauvoir', 'Frantz Beauvoir'], signerIds: [w10.id, m10.id], signedAt: d(-55) },
    { clinicId: clinic.id, dossierId: d10.id, type: 'CONSERVATION', status: 'SIGNE', decision: 'MAINTIEN_PROJET', signers: ['Nadine Beauvoir', 'Frantz Beauvoir'], signerIds: [w10.id, m10.id], signedAt: d(-35) },
  ] });
  const yyPgt = String(new Date().getFullYear()).slice(2);
  const ship = await prisma.pgtShipment.create({ data: { clinicId: clinic.id, number: `ENV-${yyPgt}-001`, lab: 'Laboratoire de génétique partenaire (Miami)', carrier: 'DHL Express', tracking: '7741 0392 18', sentAt: d(-33), createdBy: emb.id } });
  await prisma.counter.create({ data: { clinicId: clinic.id, key: `ENV-${yyPgt}`, value: 1 } });
  for (const [i, e] of (await prisma.embryo.findMany({ where: { cycleId: h10.id }, orderBy: { label: 'asc' } })).entries()) {
    const code = `CRY-${yyPgt}-010${i + 1}`;
    const tube = `PGT-${d10.number.slice(4)}-1-${e.label}`;
    const straw = await prisma.straw.create({ data: { clinicId: clinic.id, code, dossierId: d10.id, type: 'EMBRYON', detail: `Blasto J5 ${e.grade} · biopsié (${tube})`, frozenAt: d(-35), tankId: t1.id, canister: 'A4', cane: '01', position: i + 1 } });
    const we = await prisma.witnessEvent.create({ data: { clinicId: clinic.id, step: 'Biopsie PGT → tube', expected: [tube], scanned: [tube], ok: true, witnessVerified: true, operatorId: emb.id, witnessId: md.id, at: d(-35) } });
    await prisma.pgtBiopsy.create({ data: { clinicId: clinic.id, cycleId: h10.id, embryoId: e.id, dossierId: d10.id, tubeCode: tube, indication: 'PGT_A', cells: [6, 5, 7][i], biopsiedAt: d(-35), operatorId: emb.id, witnessEventId: we.id, strawId: straw.id, shipmentId: ship.id, status: 'ENVOYE' } });
  }
  const w11 = await p('Roseline', 'Michel', '1986-11-08', 'F');
  const m11 = await p('Jacky', 'Michel', '1982-01-30', 'M');
  const d11 = await dossier({ projectType: 'COUPLE', womanId: w11.id, partnerId: m11.id, indication: 'Âge maternel · PGT-A', amh: 1.6, cfa: 10, bmi: 24.2 });
  const c11 = await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId: d11.id, attempt: 1, technique: 'ICSI', protocol: 'Antagoniste', stage: 'CULTURE', startedAt: d(-17), oocytes: 12, mii: 10, fertilized: 8, opuAt: d(-5, 9) } });
  await prisma.embryo.createMany({ data: ([['E1', '4AA', 'BIOPSIE'], ['E2', '4AB', 'BIOPSIE'], ['E3', '3BB', 'VITRIFIER'], ['E4', '2CC', 'BIOPSIE'], ['E5', 'Arrêt', 'ARRET']] as const).map(([label, grade, fate]) => ({ cycleId: c11.id, label, day: 5, grade, fate })) });
  await prisma.consent.createMany({ data: [
    { clinicId: clinic.id, dossierId: d11.id, type: 'ICSI', status: 'SIGNE', signers: ['Roseline Michel', 'Jacky Michel'], signerIds: [w11.id, m11.id], signedAt: d(-20) },
    { clinicId: clinic.id, dossierId: d11.id, type: 'PGT', status: 'SIGNE', signers: ['Roseline Michel', 'Jacky Michel'], signerIds: [w11.id, m11.id], signedAt: d(-20) },
  ] });

  // Staff RCP : réunion passée (décision pour la grossesse gémellaire), réunion du jour, réunion suivante
  const past = await prisma.staffMeeting.create({ data: { clinicId: clinic.id, scheduledAt: at(-46, 16), title: 'Staff pluridisciplinaire', status: 'CLOSE', closedAt: at(-46, 17), attendeeIds: [md.id, emb.id, nurse.id], createdBy: nurse.id } });
  await prisma.staffCase.create({ data: { meetingId: past.id, dossierId: d8.id, reason: '3ᵉ tentative, réserve ovarienne basse : nombre d’embryons à transférer', status: 'DECIDE', decisionType: 'TRANSFERT_DEUX_EMBRYONS', decision: 'Transfert de deux blastocystes accepté (3ᵉ tentative, AMH 1,0). Information du couple sur le risque de grossesse gémellaire.', decidedById: md.id, decidedAt: at(-46, 17), createdBy: nurse.id } });
  const today = await prisma.staffMeeting.create({ data: { clinicId: clinic.id, scheduledAt: at(0, 16), title: 'Staff pluridisciplinaire', createdBy: nurse.id } });
  await prisma.staffCase.createMany({ data: [
    { meetingId: today.id, dossierId: d3.id, reason: 'Échec du transfert frais ; TEC en cours : conduite à tenir en cas de nouvel échec', createdBy: nurse.id },
    { meetingId: today.id, dossierId: d1.id, reason: 'Complication hémorragique à la ponction : prévention pour la prochaine tentative', createdBy: md.id },
  ] });
  await prisma.staffMeeting.create({ data: { clinicId: clinic.id, scheduledAt: at(7, 16), title: 'Staff pluridisciplinaire', createdBy: nurse.id } });

  // Andrologie : spermogramme du conjoint (OATS), identité de l'échantillon contrôlée par témoin
  const wSperm = await prisma.witnessEvent.create({ data: { clinicId: clinic.id, step: 'Recueil de sperme → tube', expected: [d1.number], scanned: [d1.number], ok: true, operatorId: emb.id, witnessId: md.id, witnessVerified: true, at: d(-61, 8) } });
  await prisma.spermAnalysis.create({ data: { clinicId: clinic.id, dossierId: d1.id, patientId: m1.id, collectedAt: d(-61, 8), abstinenceDays: 3, volumeMl: 3.2, concentration: 11.2, progressivePct: 26, totalMotilityPct: 38, normalFormsPct: 3, vitalityPct: 62, tmsMillions: 1.8, preparation: 'Gradient de densité 45/90 %', conclusion: 'Oligo-asthéno-tératozoospermie (OAT)', witnessEventId: wSperm.id, authorId: emb.id } });

  // AMP-vigilance
  const yy = String(new Date().getFullYear()).slice(2);
  await prisma.adverseEvent.create({ data: { clinicId: clinic.id, number: `EI-${yy}-001`, type: 'HSO', severity: 'MODERE', occurredAt: d(-153), dossierId: d6.id, description: 'Hyperstimulation ovarienne modérée à J+5 de la ponction (ascite, douleurs abdominales), sans hospitalisation.', immediateActions: 'Freeze-all, cabergoline, surveillance clinique et biologique.', status: 'CLOS', rootCause: 'SOPK avec réponse excessive (22 ovocytes) ; déclenchement par hCG.', correctiveActions: 'Déclenchement par agoniste et freeze-all systématiques au-delà de 18 follicules ≥ 11 mm (règle du logiciel).', closedAt: d(-120), authorId: md.id } });
  await prisma.adverseEvent.create({ data: { clinicId: clinic.id, number: `EI-${yy}-002`, type: 'COMPLICATION_PONCTION', severity: 'GRAVE', occurredAt: d(-3, 11), dossierId: d1.id, description: 'Saignement vaginal abondant après ponction ovocytaire, nécessitant une surveillance de 6 heures et une suture.', immediateActions: 'Compression, suture, surveillance hémodynamique, NFS de contrôle normale.', reportDueAt: d(-1, 11), authorId: md.id, createdAt: d(-3, 12) } });
  await prisma.counter.create({ data: { clinicId: clinic.id, key: `EI-${yy}`, value: 2 } });

  console.log(`Démo prête · clinique ${clinic.name}\nComptes : admin@ / medecin@ / embryo@ / coord@ / accueil@ / direction@demo.ht · mot de passe : ${DEMO_PASSWORD}\nPortail patient (#/p) : 3700 0001 · code à 6 chiffres dans les journaux de l’API (SMS_PROVIDER=console)`);
  void admin;
}

main().finally(() => prisma.$disconnect());
