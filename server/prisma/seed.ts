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
  await prisma.$executeRawUnsafe(`TRUNCATE "IdempotencyRecord","Payment","InvoiceLine","Invoice","Tariff","AuditLog","WitnessEvent","Appointment","Consent","Straw","TankReading","Tank","Embryo","HcgResult","Scan","Cycle","Consultation","Dossier","Patient","Counter","User","Clinic" RESTART IDENTITY CASCADE`);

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
  const w1 = await p('Fabienne', 'Charles', '1991-03-12', 'F', { bloodGroup: 'O+', idDocType: 'CIN', idDocNo: '00-00-00-0000-00-00001' });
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
  const w2 = await p('Rose-Marie', 'Dorval', '1987-04-11', 'F', { bloodGroup: 'B+' });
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
  const w5 = await p('Nathalie', 'Désir', '1989-12-03', 'F', { bloodGroup: 'A+' });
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

  console.log(`Démo prête · clinique ${clinic.name}\nComptes : admin@ / medecin@ / embryo@ / coord@ / accueil@ / direction@demo.ht · mot de passe : ${DEMO_PASSWORD}`);
  void admin;
}

main().finally(() => prisma.$disconnect());
