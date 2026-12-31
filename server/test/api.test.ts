import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/db.js';
import { api, getApp, login } from './helpers.js';
import { dayRange } from '../src/lib/time.js';

let md: ReturnType<typeof api>, emb: ReturnType<typeof api>, desk: ReturnType<typeof api>, dir: ReturnType<typeof api>, admin: ReturnType<typeof api>;
let dossierId: string, womanId: string, partnerId: string, cycleId: string;

beforeAll(async () => {
  md = api(await login('medecin@demo.ht'));
  emb = api(await login('embryo@demo.ht'));
  desk = api(await login('accueil@demo.ht'));
  dir = api(await login('direction@demo.ht'));
  admin = api(await login('admin@demo.ht'));
  const d = await prisma.dossier.findFirstOrThrow({ where: { woman: { lastName: 'Charles' } }, include: { cycles: true } });
  dossierId = d.id; womanId = d.womanId; partnerId = d.partnerId!; cycleId = d.cycles[0].id;
});
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

describe('Authentification & rôles', () => {
  it('refuse un mauvais mot de passe sans révéler si le compte existe', async () => {
    const a = await api().post('/auth/login', { email: 'medecin@demo.ht', password: 'faux-mot-de-passe' });
    const b = await api().post('/auth/login', { email: 'inconnu@demo.ht', password: 'faux-mot-de-passe' });
    expect(a.status).toBe(401);
    expect(a.body.error).toBe(b.body.error);
  });
  it('exige un jeton', async () => {
    expect((await api().get('/dossiers')).status).toBe(401);
  });
  it("interdit à l'accueil de saisir un monitoring", async () => {
    const r = await desk.post(`/cycles/${cycleId}/scans`, { day: 10, right: [20], left: [19] });
    expect(r.status).toBe(403);
  });
  it("accueil : voit l'étape du cycle en cours via le dossier, sans accès au détail clinique ni démarrage de cycle", async () => {
    const d5 = await prisma.dossier.findFirstOrThrow({ where: { woman: { lastName: 'Désir', firstName: 'Nathalie' } }, include: { cycles: true } });
    const open = d5.cycles.find((c) => !c.closedAt)!;
    const r = await desk.get(`/dossiers/${d5.id}`);
    expect(r.status).toBe(200);
    expect(r.body.cycles.find((c: { closedAt: string | null }) => !c.closedAt)).toMatchObject({ id: open.id, stage: 'DECLENCHEMENT' });
    expect((await desk.get(`/cycles/${open.id}`)).status).toBe(403);
    expect((await desk.post(`/dossiers/${d5.id}/cycles`, { technique: 'ICSI', protocol: 'Antagoniste' })).status).toBe(403);
  });
  it("seul l'administrateur crée des comptes", async () => {
    const body = { email: 'nouveau@demo.ht', name: 'Nouvel Utilisateur', role: 'ACCUEIL', password: 'Un-Mot-De-Passe-Long' };
    expect((await dir.post('/users', body)).status).toBe(403);
    expect((await admin.post('/users', body)).status).toBe(201);
  });
});

describe('Isolation entre cliniques', () => {
  it("un utilisateur d'une autre clinique ne voit pas les dossiers", async () => {
    const other = await prisma.clinic.create({ data: { name: 'Autre clinique' } });
    await prisma.user.create({ data: { clinicId: other.id, email: 'autre@clinique.ht', name: 'Autre', role: 'MEDECIN', passwordHash: await bcrypt.hash('Mot-De-Passe-Autre', 4) } });
    const o = api(await login('autre@clinique.ht', 'Mot-De-Passe-Autre'));
    expect((await o.get(`/dossiers/${dossierId}`)).status).toBe(404);
    expect((await o.get('/dossiers')).body).toHaveLength(0);
  });
});

describe('Dossiers', () => {
  it('crée un dossier couple avec numérotation séquentielle et consentement initial', async () => {
    const r = await desk.post('/dossiers', {
      projectType: 'COUPLE',
      woman: { firstName: 'Test', lastName: 'Patiente', birthDate: '1992-01-01', sex: 'F' },
      partner: { firstName: 'Test', lastName: 'Conjoint', birthDate: '1990-01-01', sex: 'M' },
    });
    expect(r.status).toBe(201);
    expect(r.body.number).toMatch(/^AMP-\d{2}-0012$/);
    expect(await prisma.consent.count({ where: { dossierId: r.body.id, type: 'PRISE_EN_CHARGE' } })).toBe(1);
  });
  it('refuse un conjoint pour un projet femme seule', async () => {
    const r = await desk.post('/dossiers', { projectType: 'FEMME_SEULE', woman: { firstName: 'A', lastName: 'B', birthDate: '1990-01-01' }, partner: { firstName: 'C', lastName: 'D', birthDate: '1990-01-01', sex: 'M' } });
    expect(r.status).toBe(400);
  });
  it('journalise la consultation du dossier', async () => {
    await md.get(`/dossiers/${dossierId}`);
    expect(await prisma.auditLog.count({ where: { entity: 'Dossier', entityId: dossierId, action: 'READ' } })).toBeGreaterThan(0);
  });
});

describe('Consultations', () => {
  let id: string;
  it('crée un brouillon et calcule l’IMC', async () => {
    const r = await md.post(`/dossiers/${dossierId}/consultations`, { patientId: womanId, type: 'SUIVI', motif: 'Contrôle J9', vitals: { poidsKg: 64, tailleCm: 166 } });
    expect(r.status).toBe(201);
    expect(r.body.vitals.imc).toBe(23.2);
    id = r.body.id;
  });
  it('refuse une personne hors du dossier', async () => {
    const other = await prisma.patient.findFirstOrThrow({ where: { lastName: 'Dorval' } });
    expect((await md.post(`/dossiers/${dossierId}/consultations`, { patientId: other.id, type: 'SUIVI', motif: 'x'.repeat(5) })).status).toBe(400);
  });
  it('exige une conclusion pour signer', async () => {
    expect((await md.post(`/consultations/${id}/sign`)).status).toBe(400);
    expect((await md.patch(`/consultations/${id}`, { conclusion: 'Bonne réponse, déclenchement ce soir.' })).status).toBe(200);
  });
  it("seul l'auteur peut signer", async () => {
    expect((await emb.post(`/consultations/${id}/sign`)).status).toBe(403);
  });
  it('fige la consultation signée (API et base)', async () => {
    expect((await md.post(`/consultations/${id}/sign`)).status).toBe(200);
    expect((await md.patch(`/consultations/${id}`, { exam: 'modif' })).status).toBe(409);
    expect((await md.del(`/consultations/${id}`)).status).toBe(409);
    await expect(prisma.consultation.update({ where: { id }, data: { exam: 'contournement' } })).rejects.toThrow();
  });
  it('permet un avenant lié', async () => {
    const r = await md.post(`/consultations/${id}/amend`, { motif: 'Correction de la dose', plan: 'FSH 175 UI' });
    expect(r.status).toBe(201);
    expect(r.body.amendsId).toBe(id);
  });
  it("liste l'historique par dossier et par personne", async () => {
    expect((await md.get(`/dossiers/${dossierId}/consultations`)).body.length).toBeGreaterThanOrEqual(3);
    expect((await md.get(`/patients/${partnerId}/consultations`)).body.length).toBe(1);
  });
});

describe('Cycle : monitoring, déclenchement, β-hCG', () => {
  it("renvoie l'aide à la décision calculée par le serveur", async () => {
    const r = await md.get(`/cycles/${cycleId}`);
    expect(r.body.advice.ready).toBe(true);
    expect(r.body.advice.buckets.b17).toBe(5);
    expect(r.body.advice.risk).toBe('modéré');
  });
  it('refuse un saut d’étape', async () => {
    expect((await md.post(`/cycles/${cycleId}/stage`, { to: 'TRANSFERT' })).status).toBe(400);
  });
  it('programme la ponction à H+36 du déclenchement', async () => {
    const at = new Date('2026-12-01T22:00:00Z');
    const r = await md.post(`/cycles/${cycleId}/trigger`, { at, drug: 'hCG-r 250 µg' });
    expect(r.status).toBe(200);
    expect(new Date(r.body.opuAt).toISOString()).toBe('2026-12-03T10:00:00.000Z');
  });
  it('calcule le temps de doublement des β-hCG', async () => {
    const c = await prisma.cycle.findFirstOrThrow({ where: { technique: 'TEC' } });
    const r = await md.post(`/cycles/${c.id}/hcg`, { value: 2480, takenAt: new Date() });
    expect(r.status).toBe(201);
    expect(r.body.verdict.tone).toBe('favorable');
    expect(r.body.verdict.doublingH).toBeGreaterThan(0);
  });
});

describe('Traçabilité', () => {
  it("le témoin doit être différent de l'opérateur", async () => {
    const me = await prisma.user.findUniqueOrThrow({ where: { email: 'embryo@demo.ht' } });
    expect((await emb.post('/witness', { step: 'Test', expected: ['A'], scanned: ['A'], witnessId: me.id })).status).toBe(400);
  });
  it('détecte une discordance', async () => {
    const r = await emb.post('/witness', { step: 'ICSI', expected: ['BOITE-1', 'PAILLETTE-1'], scanned: ['BOITE-1', 'PAILLETTE-2'] });
    expect(r.body.ok).toBe(false);
  });
  it('bloque la sortie de paillette sans témoin concordant et authentifié', async () => {
    const s = await prisma.straw.findFirstOrThrow({ where: { code: 'CRY-24-0001' } });
    const bad = await emb.post('/witness', { step: 'Sortie', expected: ['CRY-24-0002'], scanned: ['CRY-24-0002'] });
    expect((await emb.post(`/straws/${s.id}/release`, { status: 'DECONGELEE', witnessEventId: bad.body.id })).status).toBe(400);
    const unverified = await emb.post('/witness', { step: 'Sortie', expected: ['CRY-24-0001'], scanned: ['CRY-24-0001'] });
    expect((await emb.post(`/straws/${s.id}/release`, { status: 'DECONGELEE', witnessEventId: unverified.body.id })).status).toBe(400);
    const good = await emb.post('/witness', { step: 'Sortie', expected: ['CRY-24-0001', 'PAT-X'], scanned: ['CRY-24-0001', 'PAT-X'], witnessCredentials: { email: 'medecin@demo.ht', password: 'Demo-Artis-2026' } });
    expect(good.body.witnessVerified).toBe(true);
    expect((await emb.post(`/straws/${s.id}/release`, { status: 'DECONGELEE', witnessEventId: good.body.id })).status).toBe(200);
  });
  it("le journal d'audit est inaltérable", async () => {
    const row = await prisma.auditLog.findFirstOrThrow();
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { action: 'FALSIFIE' } })).rejects.toThrow();
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
  });
});

describe('Agenda & facturation', () => {
  it('refuse deux rendez-vous dans la même salle au même moment', async () => {
    const start = new Date(dayRange('America/Port-au-Prince').start.getTime() + (10 * 60 + 10) * 60_000);
    const r = await desk.post('/appointments', { type: 'CONSULTATION', startsAt: start, endsAt: new Date(start.getTime() + 15 * 60000), room: 'Cabinet 2' });
    expect(r.status).toBe(409);
  });
  it('facture en HTG, émet un numéro et encaisse via MonCash', async () => {
    const inv = await desk.post(`/dossiers/${dossierId}/invoices`, { lines: [{ label: 'Consultation', unitPrice: 3500 }, { label: 'Échographie', unitPrice: 2500, qty: 2 }] });
    expect(inv.body.currency).toBe('HTG');
    expect(inv.body.total).toBe(8500);
    const issued = await desk.post(`/invoices/${inv.body.id}/issue`);
    expect(issued.body.number).toMatch(/^FAC-\d{2}-00002$/);
    expect((await desk.post(`/invoices/${inv.body.id}/payments`, { amount: 1000, method: 'MOBILE_MONEY' })).status).toBe(400);
    expect((await desk.post(`/invoices/${inv.body.id}/payments`, { amount: 99999, method: 'ESPECES' })).status).toBe(400);
    const paid = await desk.post(`/invoices/${inv.body.id}/payments`, { amount: 8500, method: 'MOBILE_MONEY', provider: 'MonCash', reference: 'MC-123' });
    expect(paid.body.status).toBe('PAYEE');
    expect(paid.body.balance).toBe(0);
  });
  it("le médecin n'a pas accès à la facturation", async () => {
    expect((await md.get('/invoices')).status).toBe(403);
  });
  it('fournit le tableau de bord', async () => {
    const r = await dir.get('/dashboard');
    expect(r.status).toBe(200);
    expect(r.body.tankAlerts.map((t: { code: string }) => t.code)).toContain('C2');
  });
});

describe('Langue de l’interface', () => {
  it('est enregistrée sur le compte et refuse une langue inconnue', async () => {
    const desk2 = api(await login('accueil@demo.ht'));
    expect((await desk2.get('/auth/me')).body.locale).toBe('fr');
    expect((await desk2.patch('/auth/me', { locale: 'ht' })).body.locale).toBe('ht');
    expect((await desk2.get('/auth/me')).body.locale).toBe('ht');
    expect((await desk2.patch('/auth/me', { locale: 'en' })).status).toBe(400);
    await desk2.patch('/auth/me', { locale: 'fr' });
  });
});
