import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { eddFromTransfer, gaDaysFromCrl, spermConclusion, techniqueFromTms } from '../src/domain/clinical.js';
import { api, getApp, login, PWD } from './helpers.js';

let md: ReturnType<typeof api>, emb: ReturnType<typeof api>, desk: ReturnType<typeof api>, dir: ReturnType<typeof api>;
const witness = async (codes: string[]) => (await emb.post('/witness', { step: 'Contrôle', expected: codes, scanned: codes, witnessCredentials: { email: 'medecin@demo.ht', password: PWD } })).body.id as string;

beforeAll(async () => {
  [md, emb, desk, dir] = await Promise.all(['medecin', 'embryo', 'accueil', 'direction'].map(async (u) => api(await login(`${u}@demo.ht`))));
});
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

describe('Calculs cliniques', () => {
  it('terme d’après la LCC (Robinson) et date prévue après FIV', () => {
    expect(gaDaysFromCrl(7.2)).toBe(46);          // ≈ 6 SA + 4 j
    expect(gaDaysFromCrl(45)).toBe(79);           // ≈ 11 SA + 2 j
    expect(gaDaysFromCrl(2)).toBeNull();          // hors domaine de validité
    const edd = eddFromTransfer(new Date('2026-03-01T12:00:00Z'), 5);
    expect(edd.toISOString().slice(0, 10)).toBe('2026-11-17'); // transfert + 261 j
  });
  it('conclusion du spermogramme selon les seuils OMS 2021', () => {
    expect(spermConclusion({ volumeMl: 3, concentration: 40, progressivePct: 45, normalFormsPct: 6 }).conclusion).toBe('Normozoospermie');
    expect(spermConclusion({ volumeMl: 3.2, concentration: 11.2, progressivePct: 26, normalFormsPct: 3 }).conclusion).toBe('Oligo-asthéno-tératozoospermie (OAT)');
    expect(spermConclusion({ volumeMl: 1.3, concentration: 40, progressivePct: 20 }).conclusion).toBe('Asthénozoospermie · hypospermie');
    // 1 mL × 30 M/mL = 30 M au total < 39 M : oligozoospermie par la numération totale
    expect(spermConclusion({ volumeMl: 1, concentration: 30, progressivePct: 20 }).conclusion).toBe('Oligozoospermie + asthénozoospermie · hypospermie');
    expect(spermConclusion({ volumeMl: 2, concentration: 0, progressivePct: 0 }).conclusion).toMatch(/^Azoospermie/);
    expect(spermConclusion({ volumeMl: 3, concentration: 4, progressivePct: 40, normalFormsPct: 5 }).conclusion).toBe('Oligozoospermie sévère');
    expect([techniqueFromTms(8), techniqueFromTms(2), techniqueFromTms(0.4)]).toEqual(['IIU ou FIV possibles', 'FIV possible ; IIU de moindre efficacité', 'ICSI recommandée']);
  });
});

describe('Grossesse', () => {
  const twinCycle = () => prisma.cycle.findFirstOrThrow({ where: { stage: 'GROSSESSE', dossier: { woman: { lastName: 'Alexis' } } } });
  it('calcule terme, date prévue, grossesse multiple et relais', async () => {
    const c = await twinCycle();
    const r = await md.get(`/cycles/${c.id}/pregnancy`);
    expect(r.status).toBe(200);
    expect(r.body.multiple).toBe(true);
    expect(r.body.viable).toBe(true);
    expect(r.body.relayReady).toBe(true);
    expect(r.body.gaTodayLabel).toBe('8 SA + 1 j');               // transfert J5 il y a 38 jours
    expect(r.body.echos[0].gaSource).toBe('LCC');
    expect(new Date(r.body.edd).getTime() - new Date(c.transferAt!).getTime()).toBe(261 * 86_400_000);
  });
  it('refuse une écho incohérente et une écho sur un cycle sans grossesse', async () => {
    const c = await twinCycle();
    expect((await md.post(`/cycles/${c.id}/pregnancy-echos`, { sacs: 1, embryos: 0, heartbeat: true })).status).toBe(400);
    const stim = await prisma.cycle.findFirstOrThrow({ where: { closedAt: null, stage: { notIn: ['GROSSESSE', 'ATTENTE_HCG'] } } });
    expect((await md.post(`/cycles/${stim.id}/pregnancy-echos`, { sacs: 1, embryos: 1, heartbeat: true })).status).toBe(400);
  });
  it('la première écho positive fait passer le cycle en suivi de grossesse', async () => {
    const c = await prisma.cycle.findFirstOrThrow({ where: { stage: 'ATTENTE_HCG', technique: 'TEC', dossier: { woman: { lastName: 'Toussaint' } } } });
    const r = await md.post(`/cycles/${c.id}/pregnancy-echos`, { sacs: 1, embryos: 1, heartbeat: true, crlMm: 4.1, bpm: 120 });
    expect(r.status).toBe(201);
    expect(r.body.cycle.stage).toBe('GROSSESSE');
    expect(r.body.echos.at(-1).gaLabel).toBe('5 SA + 5 j');   // Robinson : 8,052 × √(4,1 × 1,037) + 23,73 ≈ 40 j
  });
  it('n’est pas accessible à l’accueil', async () => {
    const c = await twinCycle();
    expect((await desk.get(`/cycles/${c.id}/pregnancy`)).status).toBe(403);
  });
});

describe('Andrologie', () => {
  it('exige un témoin, le conjoint du dossier, et calcule conclusion et orientation', async () => {
    const d = await prisma.dossier.findFirstOrThrow({ where: { woman: { lastName: 'Désir' } }, include: { partner: true } });
    const body = { patientId: d.partnerId!, collectedAt: new Date(), abstinenceDays: 3, volumeMl: 2.8, concentration: 45, progressivePct: 48, totalMotilityPct: 60, normalFormsPct: 6, vitalityPct: 80, tmsMillions: 9.5 };
    expect((await emb.post(`/dossiers/${d.id}/sperm-analyses`, body)).status).toBe(400);                                   // sans témoin
    expect((await emb.post(`/dossiers/${d.id}/sperm-analyses`, { ...body, patientId: d.womanId, witnessEventId: await witness([d.number]) })).body.error).toMatch(/conjoint/);
    expect((await emb.post(`/dossiers/${d.id}/sperm-analyses`, { ...body, totalMotilityPct: 30, witnessEventId: await witness([d.number]) })).status).toBe(400); // totale < progressive
    const r = await emb.post(`/dossiers/${d.id}/sperm-analyses`, { ...body, witnessEventId: await witness([d.number]) });
    expect(r.status).toBe(201);
    expect(r.body.conclusion).toBe('Normozoospermie');
    expect(r.body.totalCount).toBe(126);
    expect(r.body.orientation).toBe('IIU ou FIV possibles');
    expect((await md.get(`/sperm-analyses?dossierId=${d.id}`)).body).toHaveLength(1);
    expect((await desk.get('/sperm-analyses')).status).toBe(403);
  });
});

describe('AMP-vigilance', () => {
  it('numérote, fixe l’échéance de 48 h pour un événement grave, et signale le retard', async () => {
    const r = await md.post('/adverse-events', { type: 'INCIDENT_CUVE', severity: 'GRAVE', occurredAt: new Date(), description: 'Alarme de niveau d’azote non transmise pendant la nuit.' });
    expect(r.status).toBe(201);
    expect(r.body.number).toMatch(/^EI-\d{2}-003$/);
    expect(Math.round((new Date(r.body.reportDueAt).getTime() - Date.now()) / 3_600_000)).toBe(48);
    const overdue = (await md.get('/adverse-events?status=OUVERTS')).body.find((e: { number: string }) => e.number.endsWith('-002'));
    expect(overdue.reportOverdue).toBe(true);
    expect((await dir.get('/dashboard')).body.vigilanceOverdue).toBe(1);
  });
  it('clôture impossible sans analyse ni déclaration (événement grave)', async () => {
    const e = (await md.get('/adverse-events?status=OUVERTS')).body.find((x: { number: string }) => x.number.endsWith('-002'));
    expect((await md.post(`/adverse-events/${e.id}/close`)).body.error).toMatch(/cause/);
    await md.patch(`/adverse-events/${e.id}`, { rootCause: 'Ponction d’un vaisseau pariétal', correctiveActions: 'Doppler couleur systématique avant ponction' });
    expect((await md.post(`/adverse-events/${e.id}/close`)).body.error).toMatch(/déclarer/);
    expect((await emb.post(`/adverse-events/${e.id}/report`, { reference: 'MSPP-2026-14' })).status).toBe(403);   // réservé médecin / direction
    expect((await md.post(`/adverse-events/${e.id}/report`, { reference: 'MSPP-2026-14' })).body.reportOverdue).toBe(false);
    expect((await md.post(`/adverse-events/${e.id}/close`)).body.status).toBe('CLOS');
    expect((await md.patch(`/adverse-events/${e.id}`, { rootCause: 'x' })).status).toBe(409);
  });
  it('refuse une survenue dans le futur', async () => {
    expect((await md.post('/adverse-events', { type: 'AUTRE', severity: 'MINEUR', occurredAt: new Date(Date.now() + 86_400_000), description: 'Événement daté du lendemain.' })).status).toBe(400);
  });
});

describe('Statistiques', () => {
  it('calcule les indicateurs à partir des cycles réels', async () => {
    const r = await dir.get('/stats');
    expect(r.status).toBe(200);
    const s = r.body;
    expect(s.cyclesStarted).toBeGreaterThanOrEqual(9);
    expect(s.freezeAll).toBeGreaterThanOrEqual(1);
    expect(s.clinicalPregnancies).toBeGreaterThanOrEqual(2);         // naissance + jumeaux
    expect(s.multiplePregnancyRate).toBeGreaterThan(0);
    expect(s.fertilizationRate).toBeGreaterThan(50);
    expect(s.byAge.map((a: { band: string }) => a.band)).toEqual(['<35', '35-37', '38-40', '>40']);
    expect((await desk.get('/stats')).status).toBe(403);
  });
  it('exporte un CSV lisible par un tableur', async () => {
    const app = await getApp();
    const token = await login('direction@demo.ht');
    const r = await app.inject({ method: 'GET', url: '/api/v1/stats.csv', headers: { authorization: `Bearer ${token}` } });
    expect(r.headers['content-type']).toContain('text/csv');
    const lines = r.body.split('\r\n');
    expect(lines[2]).toMatch(/^Cycles débutés;\d+$/);
    expect(lines.find((l: string) => l.startsWith('Ovocytes par ponction'))).toMatch(/;\d+,\d$/);   // virgule décimale
  });
});
