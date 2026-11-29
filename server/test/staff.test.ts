import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { api, getApp, login } from './helpers.js';

let md: ReturnType<typeof api>, emb: ReturnType<typeof api>, coord: ReturnType<typeof api>, desk: ReturnType<typeof api>;
let todayId: string, nextId: string;
const user = (email: string) => prisma.user.findUniqueOrThrow({ where: { email } });

beforeAll(async () => {
  [md, emb, coord, desk] = await Promise.all(['medecin', 'embryo', 'coord', 'accueil'].map(async (u) => api(await login(`${u}@demo.ht`))));
  const planned = await prisma.staffMeeting.findMany({ where: { status: 'PLANIFIEE' }, orderBy: { scheduledAt: 'asc' } });
  [todayId, nextId] = [planned[0].id, planned[1].id];
});
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

describe('Staff RCP', () => {
  it('présente une fiche de synthèse calculée pour chaque dossier inscrit', async () => {
    const r = await coord.get(`/staff/meetings/${todayId}`);
    expect(r.status).toBe(200);
    const toussaint = r.body.cases.find((c: { reason: string }) => c.reason.startsWith('Échec du transfert frais'));
    expect(toussaint.summary.attempts).toHaveLength(2);
    expect(toussaint.summary.failedTransfers).toBe(1);
    expect(toussaint.summary.frozen.embryos).toBeGreaterThanOrEqual(1);
    const charles = r.body.cases.find((c: { reason: string }) => !c.reason.startsWith('Échec du transfert frais'));
    expect(charles.summary.sperm.conclusion).toMatch(/OAT/);
    expect(charles.summary.adverseEvents[0].severity).toBe('GRAVE');
    expect((await desk.get(`/staff/meetings/${todayId}`)).status).toBe(403);
  });

  it('suggère les dossiers à présenter (échecs répétés)', async () => {
    const s = (await md.get('/staff/suggestions')).body as { patient: string; reasons: string[] }[];
    const g = s.find((x) => x.patient === 'Guerline Saint-Fleur');
    expect(g?.reasons).toContain('2 transferts sans grossesse');
    expect(s.find((x) => x.patient === 'Fabienne Charles')).toBeUndefined(); // déjà inscrite aujourd'hui
  });

  it('refuse un dossier déjà inscrit', async () => {
    const d = await prisma.dossier.findFirstOrThrow({ where: { woman: { lastName: 'Toussaint' } } });
    expect((await coord.post(`/staff/meetings/${todayId}/cases`, { dossierId: d.id, reason: 'Doublon de test' })).status).toBe(409);
  });

  it('exige le quorum pluridisciplinaire et un médecin présent', async () => {
    const meeting = (await md.get(`/staff/meetings/${todayId}`)).body;
    const caseId = meeting.cases[0].id;
    const decision = { decisionType: 'BILAN_COMPLEMENTAIRE', decision: 'Bilan immunologique et hystéroscopie avant le prochain transfert.' };
    const [mdU, embU, coordU] = await Promise.all([user('medecin@demo.ht'), user('embryo@demo.ht'), user('coord@demo.ht')]);
    await coord.put(`/staff/meetings/${todayId}/attendees`, { userIds: [mdU.id, coordU.id] });
    expect((await md.post(`/staff/cases/${caseId}/decide`, decision)).body.error).toMatch(/Quorum/);
    const q = await coord.put(`/staff/meetings/${todayId}/attendees`, { userIds: [embU.id, coordU.id] });
    expect(q.body.quorum.ok).toBe(false);
    await coord.put(`/staff/meetings/${todayId}/attendees`, { userIds: [mdU.id, embU.id, coordU.id] });
    expect((await emb.post(`/staff/cases/${caseId}/decide`, decision)).status).toBe(403);          // décision : médecin uniquement
    const ok = await md.post(`/staff/cases/${caseId}/decide`, decision);
    expect(ok.body.status).toBe('DECIDE');
  });

  it('clôture : refusée tant qu’un dossier reste à discuter ; les reportés passent à la réunion suivante', async () => {
    const meeting = (await md.get(`/staff/meetings/${todayId}`)).body;
    expect((await md.post(`/staff/meetings/${todayId}/close`)).body.error).toMatch(/à discuter/);
    const remaining = meeting.cases.find((c: { status: string }) => c.status === 'A_DISCUTER');
    await coord.post(`/staff/cases/${remaining.id}/postpone`);
    const closed = await md.post(`/staff/meetings/${todayId}/close`);
    expect(closed.body.carriedTo.id).toBe(nextId);
    const next = (await md.get(`/staff/meetings/${nextId}`)).body;
    expect(next.cases.map((c: { dossierId: string; carriedFromId: string }) => [c.dossierId, c.carriedFromId])).toContainEqual([remaining.dossierId, remaining.id]);
  });

  it('fige les décisions d’une réunion close et les affiche dans le dossier', async () => {
    const meeting = (await md.get(`/staff/meetings/${todayId}`)).body;
    const decided = meeting.cases.find((c: { status: string }) => c.status === 'DECIDE');
    expect((await md.post(`/staff/cases/${decided.id}/decide`, { decisionType: 'POURSUIVRE', decision: 'Tentative de modification après clôture.' })).status).toBe(409);
    expect((await coord.post(`/staff/meetings/${todayId}/cases`, { dossierId: decided.dossierId, reason: 'Ajout après clôture' })).status).toBe(409);
    const history = (await md.get(`/dossiers/${decided.dossierId}/staff-decisions`)).body;
    expect(history[0].decisionType).toBe('BILAN_COMPLEMENTAIRE');
    expect(history[0].meeting.status).toBe('CLOSE');
  });

  it('crée une réunion (coordinatrice) mais pas l’accueil', async () => {
    expect((await coord.post('/staff/meetings', { scheduledAt: new Date(Date.now() + 14 * 864e5), title: 'Staff du mois' })).status).toBe(201);
    expect((await desk.post('/staff/meetings', { scheduledAt: new Date(), title: 'Interdit' })).status).toBe(403);
  });
});
