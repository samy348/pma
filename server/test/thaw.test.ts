import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { api, getApp, login, PWD } from './helpers.js';

// Dossier isolé : patiente avec un cycle TEC en bilan et trois blastocystes vitrifiés.
let emb: ReturnType<typeof api>, md: ReturnType<typeof api>, coord: ReturnType<typeof api>;
let cycleId = '', dossierId = '', number = '';
const straws: Record<string, string> = {};
const witness = async (codes: string[]) => (await emb.post('/witness', { step: 'Décongélation TEC', expected: codes, scanned: codes, witnessCredentials: { email: 'medecin@demo.ht', password: PWD } })).body.id as string;
const steps = async (thawId: string) => { for (const key of ['TS', 'DS', 'WS1', 'WS2']) expect((await emb.post(`/thaws/${thawId}/steps`, { key })).status).toBe(200); };

beforeAll(async () => {
  [emb, md, coord] = await Promise.all(['embryo', 'medecin', 'coord'].map(async (u) => api(await login(`${u}@demo.ht`))));
  const clinic = await prisma.clinic.findFirstOrThrow({ where: { users: { some: { email: 'medecin@demo.ht' } } } });
  const referent = await prisma.user.findFirstOrThrow({ where: { email: 'medecin@demo.ht' } });
  const woman = await prisma.patient.create({ data: { clinicId: clinic.id, firstName: 'Ketsia', lastName: 'Réchauffée', birthDate: new Date('1991-02-03'), sex: 'F', phone: '+509 3999 0001' } });
  number = `AMP-T-${Date.now() % 100000}`;
  const d = await prisma.dossier.create({ data: { clinicId: clinic.id, number, projectType: 'FEMME_SEULE', womanId: woman.id, indication: 'Test TEC', amh: 2, cfa: 10, bmi: 22, referentId: referent.id } });
  dossierId = d.id;
  cycleId = (await prisma.cycle.create({ data: { clinicId: clinic.id, dossierId, attempt: 2, technique: 'TEC', protocol: 'Cycle substitué', stage: 'BILAN' } })).id;
  const tank = await prisma.tank.findFirstOrThrow({ where: { clinicId: clinic.id, code: 'C1' } });
  for (const [i, code] of ['TST-TH-01', 'TST-TH-02', 'TST-TH-03'].entries()) {
    straws[code] = (await prisma.straw.create({ data: { clinicId: clinic.id, code, dossierId, type: 'EMBRYON', detail: 'Blasto J5 4AA', frozenAt: new Date(Date.now() - 90 * 86_400_000), tankId: tank.id, canister: 'A6', cane: '10', position: i + 1 } })).id;
  }
});
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

describe('Décongélation TEC', () => {
  it('liste le cycle TEC et ses embryons vitrifiés', async () => {
    const r = await emb.get('/thaw/worklist');
    expect(r.status).toBe(200);
    const c = r.body.cycles.find((x: { id: string }) => x.id === cycleId);
    expect(c.straws.map((s: { code: string }) => s.code)).toEqual(['TST-TH-01', 'TST-TH-02', 'TST-TH-03']);
    expect(r.body.steps.map((s: { key: string }) => s.key)).toEqual(['SORTIE', 'TS', 'DS', 'WS1', 'WS2']);
    expect((await coord.get('/thaw/worklist')).status).toBe(403);
  });

  it('refuse sans témoin, une paillette étrangère, et une décision de devenir incompatible', async () => {
    expect((await emb.post(`/cycles/${cycleId}/thaws`, { strawId: straws['TST-TH-01'] })).body.error).toMatch(/témoin/i);
    const other = await prisma.straw.findFirstOrThrow({ where: { type: 'EMBRYON', status: 'STOCKEE', dossierId: { not: dossierId } } });
    expect((await emb.post(`/cycles/${cycleId}/thaws`, { strawId: other.id, witnessEventId: await witness([other.code]) })).body.error).toMatch(/étrangère/);
    const consent = await prisma.consent.create({ data: { clinicId: (await prisma.clinic.findFirstOrThrow({ where: { users: { some: { email: 'medecin@demo.ht' } } } })).id, dossierId, type: 'DEVENIR_EMBRYONS', status: 'SIGNE', decision: 'DON_RECHERCHE', signedAt: new Date() } });
    expect((await emb.post(`/cycles/${cycleId}/thaws`, { strawId: straws['TST-TH-01'], witnessEventId: await witness(['TST-TH-01']) })).body.error).toMatch(/Don à la recherche/);
    await prisma.consent.delete({ where: { id: consent.id } });
    expect((await coord.post(`/cycles/${cycleId}/thaws`, { strawId: straws['TST-TH-01'] })).status).toBe(403);
  });

  it('sort la paillette sous double contrôle et suit le protocole dans l’ordre', async () => {
    const r = await emb.post(`/cycles/${cycleId}/thaws`, { strawId: straws['TST-TH-01'], witnessEventId: await witness(['TST-TH-01']) });
    expect(r.status).toBe(201);
    expect((await prisma.straw.findUniqueOrThrow({ where: { id: straws['TST-TH-01'] } })).status).toBe('DECONGELEE');
    expect((await prisma.cycle.findUniqueOrThrow({ where: { id: cycleId } })).stage).toBe('TRANSFERT');
    // deuxième sortie de la même paillette impossible
    expect((await emb.post(`/cycles/${cycleId}/thaws`, { strawId: straws['TST-TH-01'], witnessEventId: await witness(['TST-TH-01']) })).status).toBe(409);
    expect((await emb.post(`/thaws/${r.body.id}/steps`, { key: 'DS' })).body.error).toMatch(/Étape attendue : Solution de réchauffement/);
    expect((await emb.post(`/thaws/${r.body.id}/assessment`, { survival: 'INTACT' })).body.error).toMatch(/Terminer les étapes/);
    await steps(r.body.id);
    // transfert refusé tant que la survie n'est pas évaluée
    const mdW = async () => (await md.post('/witness', { step: 'Transfert', expected: [number], scanned: [number], witnessCredentials: { email: 'embryo@demo.ht', password: PWD } })).body.id;
    expect((await md.post(`/cycles/${cycleId}/transfer`, { strawIds: [straws['TST-TH-01']], witnessEventId: await mdW() })).body.error).toMatch(/évaluation de survie non saisie/);
    expect((await emb.post(`/thaws/${r.body.id}/assessment`, { survival: 'PARTIEL', witnessEventId: await witness(['TST-TH-01']) })).body.error).toMatch(/cellules lysées/);
    expect((await emb.post(`/thaws/${r.body.id}/assessment`, { survival: 'DEGENERE' })).body.error).toMatch(/témoin/i);
    const a = await emb.post(`/thaws/${r.body.id}/assessment`, { survival: 'DEGENERE', note: 'Lyse complète', witnessEventId: await witness(['TST-TH-01']) });
    expect(a.body.status).toBe('ECHEC');
    expect((await emb.post(`/thaws/${r.body.id}/assessment`, { survival: 'INTACT', witnessEventId: await witness(['TST-TH-01']) })).status).toBe(409);
    expect((await md.post(`/cycles/${cycleId}/transfer`, { strawIds: [straws['TST-TH-01']], witnessEventId: await mdW() })).body.error).toMatch(/non survivant/);
  });

  it('après une survie favorable, le transfert est possible', async () => {
    const r = await emb.post(`/cycles/${cycleId}/thaws`, { strawId: straws['TST-TH-02'], witnessEventId: await witness(['TST-TH-02']) });
    await steps(r.body.id);
    const a = await emb.post(`/thaws/${r.body.id}/assessment`, { survival: 'INTACT', reexpansion: 'COMPLETE', witnessEventId: await witness(['TST-TH-02']) });
    expect(a.body.status).toBe('SURVIE');
    const w = (await emb.get('/thaw/worklist')).body.cycles.find((x: { id: string }) => x.id === cycleId);
    expect(w.straws.map((s: { code: string; thaw: { status: string } | null }) => [s.code, s.thaw?.status ?? null])).toEqual([['TST-TH-01', 'ECHEC'], ['TST-TH-02', 'SURVIE'], ['TST-TH-03', null]]);
    expect(w.straws[1].thaw.steps).toHaveLength(5);
    const hist = (await emb.get(`/straws/${straws['TST-TH-02']}/history`)).body.map((h: { action: string }) => h.action);
    expect(hist).toEqual(['RELEASE', 'THAW_ASSESS']);
    const mdW = (await md.post('/witness', { step: 'Transfert', expected: [number], scanned: [number], witnessCredentials: { email: 'embryo@demo.ht', password: PWD } })).body.id;
    const t = await md.post(`/cycles/${cycleId}/transfer`, { strawIds: [straws['TST-TH-02']], witnessEventId: mdW });
    expect(t.status).toBe(200);
    expect(t.body.transferDetails.items).toEqual(['TST-TH-02']);
    // le cycle quitte la liste de travail ; plus de décongélation possible
    expect((await emb.get('/thaw/worklist')).body.cycles.some((x: { id: string }) => x.id === cycleId)).toBe(false);
    expect((await emb.post(`/cycles/${cycleId}/thaws`, { strawId: straws['TST-TH-03'], witnessEventId: await witness(['TST-TH-03']) })).body.error).toMatch(/hors étape/);
  });

  it('refuse un cycle non TEC', async () => {
    const c = await prisma.cycle.findFirstOrThrow({ where: { technique: { not: 'TEC' }, closedAt: null } });
    expect((await emb.post(`/cycles/${c.id}/thaws`, { strawId: straws['TST-TH-03'] })).body.error).toMatch(/réservée aux cycles TEC/);
  });
});
