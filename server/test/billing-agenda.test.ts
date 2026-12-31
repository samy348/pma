import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { dayRange } from '../src/lib/time.js';
import { api, getApp, login } from './helpers.js';

const TZ = 'America/Port-au-Prince';
let md: ReturnType<typeof api>, desk: ReturnType<typeof api>, dir: ReturnType<typeof api>;
let dossierId: string;

beforeAll(async () => {
  md = api(await login('medecin@demo.ht'));
  desk = api(await login('accueil@demo.ht'));
  dir = api(await login('direction@demo.ht'));
  dossierId = (await prisma.dossier.findFirstOrThrow({ where: { woman: { lastName: 'Toussaint' } } })).id;
});
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

describe('Fuseau horaire de la clinique', () => {
  it('calcule la journée haïtienne en heure d’hiver (UTC−5) et d’été (UTC−4)', () => {
    expect(dayRange(TZ, '2026-11-29').start.toISOString()).toBe('2026-11-29T05:00:00.000Z');
    expect(dayRange(TZ, '2026-07-01').start.toISOString()).toBe('2026-07-01T04:00:00.000Z');
    expect(dayRange(TZ, '2026-07-01').end.toISOString()).toBe('2026-07-02T04:00:00.000Z');
  });
  it("renvoie l'agenda du jour local", async () => {
    const r = await desk.get('/appointments');
    expect(r.status).toBe(200);
    expect(r.body.length).toBe(5);
  });
});

describe('Agenda', () => {
  it('déplace un rendez-vous et refuse un créneau occupé', async () => {
    const list = (await desk.get('/appointments')).body as { id: string; room: string; type: string }[];
    const consult = list.find((a) => a.type === 'CONSULTATION' && a.room === 'Cabinet 1')!;
    const base = dayRange(TZ).start.getTime();
    const free = await desk.patch(`/appointments/${consult.id}`, { startsAt: new Date(base + 15 * 3600e3), endsAt: new Date(base + 15.5 * 3600e3) });
    expect(free.status).toBe(200);
    const busy = await desk.patch(`/appointments/${consult.id}`, { room: 'Cabinet 2', startsAt: new Date(base + 10 * 3600e3), endsAt: new Date(base + 10.5 * 3600e3) });
    expect(busy.status).toBe(409);
  });
});

describe('Grille tarifaire', () => {
  it('est lisible par l’accueil et modifiable par la direction seulement', async () => {
    expect((await desk.get('/tariffs')).body.length).toBe(13);
    const body = { code: 'SPG', label: 'Spermogramme', category: 'Biologie', price: 4000, currency: 'HTG' };
    expect((await desk.post('/tariffs', body)).status).toBe(403);
    expect((await dir.post('/tariffs', body)).status).toBe(201);
    expect((await dir.post('/tariffs', body)).status).toBe(409);
  });
});

describe('Factures : modification, annulation', () => {
  it('modifie les lignes d’un brouillon, plus après émission', async () => {
    const inv = (await desk.post(`/dossiers/${dossierId}/invoices`, { lines: [{ label: 'Consultation', unitPrice: 2500 }] })).body;
    const edited = await desk.put(`/invoices/${inv.id}/lines`, { lines: [{ code: 'CS2', label: 'Consultation de suivi', unitPrice: 2500 }, { code: 'BHCG', label: 'Dosage β-hCG', unitPrice: 1500, qty: 2 }] });
    expect(edited.body.total).toBe(5500);
    await desk.post(`/invoices/${inv.id}/issue`);
    expect((await desk.put(`/invoices/${inv.id}/lines`, { lines: [{ label: 'Autre acte', unitPrice: 1 }] })).status).toBe(409);
  });
  it('annulation : brouillon par l’accueil, facture émise par la direction, jamais avec paiement', async () => {
    const draft = (await desk.post(`/dossiers/${dossierId}/invoices`, { lines: [{ label: 'Erreur de saisie', unitPrice: 100 }] })).body;
    expect((await desk.post(`/invoices/${draft.id}/cancel`, { reason: 'Doublon de saisie' })).body.status).toBe('ANNULEE');

    const issued = (await desk.post(`/dossiers/${dossierId}/invoices`, { lines: [{ label: 'Acte', unitPrice: 1000 }] })).body;
    await desk.post(`/invoices/${issued.id}/issue`);
    expect((await desk.post(`/invoices/${issued.id}/cancel`, { reason: 'Acte non réalisé' })).status).toBe(400);
    const cancelled = await dir.post(`/invoices/${issued.id}/cancel`, { reason: 'Acte non réalisé' });
    expect(cancelled.body.status).toBe('ANNULEE');
    expect(cancelled.body.number).toMatch(/^FAC-/); // le numéro est conservé

    const paid = (await desk.post(`/dossiers/${dossierId}/invoices`, { lines: [{ label: 'Acte', unitPrice: 1000 }] })).body;
    await desk.post(`/invoices/${paid.id}/issue`);
    await desk.post(`/invoices/${paid.id}/payments`, { amount: 500, method: 'ESPECES' });
    expect((await dir.post(`/invoices/${paid.id}/cancel`, { reason: 'Test annulation' })).status).toBe(409);
  });
  it('conserve le libellé kreyòl des actes sur la facture (reçus en kreyòl)', async () => {
    const t = (await desk.get('/tariffs')).body.find((x: { code: string }) => x.code === 'BHCG');
    expect(t.labelHt).toBe('Tès β-hCG');
    const inv = (await desk.post(`/dossiers/${dossierId}/invoices`, { lines: [{ code: t.code, label: t.label, labelHt: t.labelHt, unitPrice: Number(t.price) }] })).body;
    expect(inv.lines[0].labelHt).toBe('Tès β-hCG');
    expect((await dir.patch(`/tariffs/${t.id}`, { labelHt: 'Egzamen β-hCG' })).body.labelHt).toBe('Egzamen β-hCG');
  });
  it('filtre les factures impayées', async () => {
    const r = await desk.get('/invoices?status=IMPAYEES');
    expect(r.body.every((i: { status: string }) => ['EMISE', 'PARTIELLE'].includes(i.status))).toBe(true);
    expect(r.body[0].dossier.woman.lastName).toBeTruthy();
  });
});

describe('Caisse du jour & tableau de bord', () => {
  it('totalise les encaissements par mode et devise', async () => {
    const r = await desk.get('/payments/summary');
    expect(r.status).toBe(200);
    const t = r.body.totals.HTG;
    expect(t.MOBILE_MONEY).toBeGreaterThanOrEqual(100000); // paiement MonCash de la démo
    expect(t.ESPECES).toBeGreaterThanOrEqual(500);
    const sum = Object.entries(t).filter(([k]) => k !== 'TOTAL').reduce((a, [, v]) => a + (v as number), 0);
    expect(t.TOTAL).toBe(sum);
    expect(r.body.payments.length).toBe(r.body.count);
  });
  it('affiche les montants à l’accueil mais pas au médecin', async () => {
    const total = (await desk.get('/payments/summary')).body.totals.HTG.TOTAL;
    expect((await desk.get('/dashboard')).body.revenueToday.HTG).toBe(total);
    const m = (await md.get('/dashboard')).body;
    expect(m.revenueToday).toBeNull();
    // Cycle propre à ce test : 4 follicules ≥ 17 mm
    const d = (await desk.post('/dossiers', { projectType: 'FEMME_SEULE', woman: { firstName: 'Tableau', lastName: 'Debord', birthDate: '1990-01-01' } })).body;
    const c = (await md.post(`/dossiers/${d.id}/cycles`, { technique: 'FIV', protocol: 'Antagoniste' })).body;
    await md.post(`/cycles/${c.id}/scans`, { day: 8, right: [18, 17, 12], left: [19, 17, 10], e2: 1500 });
    const s = ((await md.get('/dashboard')).body.stimulations as { cycleId: string; patient: string; follicles17: number }[]).find((x) => x.cycleId === c.id);
    expect(s?.patient).toBe('Tableau Debord');
    expect(s?.follicles17).toBe(4);
  });
});
