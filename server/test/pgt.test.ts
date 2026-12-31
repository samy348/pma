import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { api, getApp, login, PWD } from './helpers.js';

let emb: ReturnType<typeof api>, md: ReturnType<typeof api>, coord: ReturnType<typeof api>;
const witness = async (codes: string[]) => (await emb.post('/witness', { step: 'Biopsie PGT', expected: codes, scanned: codes, witnessCredentials: { email: 'medecin@demo.ht', password: PWD } })).body.id as string;
const cycleOf = (lastName: string, technique: 'ICSI' | 'TEC') => prisma.cycle.findFirstOrThrow({ where: { technique, dossier: { woman: { lastName } } }, include: { dossier: true } });
const biopsiesOf = async (lastName: string) => {
  const d = await prisma.dossier.findFirstOrThrow({ where: { woman: { lastName } } });
  return prisma.pgtBiopsy.findMany({ where: { dossierId: d.id }, orderBy: { tubeCode: "asc" } });
};

beforeAll(async () => { [emb, md, coord] = await Promise.all(['embryo', 'medecin', 'coord'].map(async (u) => api(await login(`${u}@demo.ht`)))); });
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

describe('PGT : biopsie', () => {
  it('liste la cohorte à biopsier avec le consentement', async () => {
    const w = (await emb.get('/pgt/worklist')).body as { patient: string; consent: string; embryos: { label: string }[] }[];
    const michel = w.find((x) => x.patient === 'Roseline Michel')!;
    expect(michel.consent).toBe('SIGNE');
    expect(michel.embryos.map((e) => e.label)).toEqual(['E1', 'E2', 'E4']);
    expect((await coord.get('/pgt/worklist')).status).toBe(403);
  });

  it('refuse un embryon non désigné, un blastocyste peu expansé, ou sans témoin', async () => {
    const c = await cycleOf('Michel', 'ICSI');
    expect((await emb.post(`/cycles/${c.id}/pgt/biopsies`, { embryoLabel: 'E3', indication: 'PGT_A', cells: 6 })).body.error).toMatch(/pas désigné/);
    expect((await emb.post(`/cycles/${c.id}/pgt/biopsies`, { embryoLabel: 'E4', indication: 'PGT_A', cells: 6 })).body.error).toMatch(/expansion 3/);
    expect((await emb.post(`/cycles/${c.id}/pgt/biopsies`, { embryoLabel: 'E1', indication: 'PGT_A', cells: 6 })).body.error).toMatch(/témoin/);
    expect((await coord.post(`/cycles/${c.id}/pgt/biopsies`, { embryoLabel: 'E1', indication: 'PGT_A', cells: 6 })).status).toBe(403);
  });

  it('exige le consentement PGT signé', async () => {
    const c = await cycleOf('Michel', 'ICSI');
    await prisma.consent.updateMany({ where: { dossierId: c.dossierId, type: 'PGT' }, data: { status: 'A_RECUEILLIR' } });
    expect((await emb.post(`/cycles/${c.id}/pgt/biopsies`, { embryoLabel: 'E1', indication: 'PGT_A', cells: 6 })).body.error).toMatch(/Consentement/);
    await prisma.consent.updateMany({ where: { dossierId: c.dossierId, type: 'PGT' }, data: { status: 'SIGNE' } });
  });

  it('biopsie sous double contrôle du tube, une seule fois par embryon', async () => {
    const c = await cycleOf('Michel', 'ICSI');
    const tube = `PGT-${c.dossier.number.slice(4)}-1-E1`;
    expect((await emb.post(`/cycles/${c.id}/pgt/biopsies`, { embryoLabel: 'E1', indication: 'PGT_A', cells: 6, witnessEventId: await witness(['AUTRE-TUBE']) })).status).toBe(400);
    const r = await emb.post(`/cycles/${c.id}/pgt/biopsies`, { embryoLabel: 'E1', indication: 'PGT_A', cells: 2, witnessEventId: await witness([tube]) });
    expect(r.status).toBe(201);
    expect(r.body.tubeCode).toBe(tube);
    expect(r.body.warning).toMatch(/non concluant/);
    expect((await emb.post(`/cycles/${c.id}/pgt/biopsies`, { embryoLabel: 'E1', indication: 'PGT_A', cells: 6, witnessEventId: await witness([tube]) })).status).toBe(409);
  });

  it('envoi : refusé tant que l’embryon n’est pas vitrifié, puis numéroté', async () => {
    const [bx] = await biopsiesOf('Michel');
    expect((await emb.post('/pgt/shipments', { lab: 'Laboratoire partenaire', biopsyIds: [bx.id] })).body.error).toMatch(/non vitrifié/);
    const c = await cycleOf('Michel', 'ICSI');
    const tank = await prisma.tank.findFirstOrThrow({ where: { code: 'C1' } });
    const code = 'CRY-26-0901';
    const straw = await emb.post('/straws', { code, dossierId: c.dossierId, type: 'EMBRYON', detail: 'Blasto J5 4AA biopsié', frozenAt: new Date(), tankId: tank.id, canister: 'A6', cane: '01', position: 1, witnessEventId: await witness([code]) });
    expect(straw.status).toBe(201);
    const foreign = await prisma.straw.findFirstOrThrow({ where: { code: 'CRY-24-0001' } });
    expect((await emb.post(`/pgt/biopsies/${bx.id}/straw`, { strawId: foreign.id })).status).toBe(400);
    expect((await emb.post(`/pgt/biopsies/${bx.id}/straw`, { strawId: straw.body.id })).status).toBe(200);
    const s = await emb.post('/pgt/shipments', { lab: 'Laboratoire partenaire', carrier: 'DHL Express', tracking: '123', biopsyIds: [bx.id] });
    expect(s.status).toBe(201);
    expect(s.body.number).toMatch(/^ENV-\d{2}-002$/);
    expect((await emb.post('/pgt/shipments', { lab: 'Laboratoire partenaire', biopsyIds: [bx.id] })).status).toBe(409);
  });
});

describe('PGT : résultats et décongélation', () => {
  it('le résultat doit correspondre à l’indication ; mosaïque à préciser', async () => {
    const [e1, e2, e3] = await biopsiesOf('Beauvoir');
    expect((await emb.post(`/pgt/biopsies/${e1.id}/result`, { result: 'INDEMNE' })).body.error).toMatch(/incompatible/);
    expect((await emb.post(`/pgt/biopsies/${e3.id}/result`, { result: 'MOSAIQUE' })).body.error).toMatch(/chromosome/);
    expect((await emb.post(`/pgt/biopsies/${e1.id}/result`, { result: 'EUPLOIDE', detail: '46,N' })).status).toBe(200);
    expect((await emb.post(`/pgt/biopsies/${e2.id}/result`, { result: 'ANEUPLOIDE', detail: 'Trisomie 16' })).status).toBe(200);
    expect((await emb.post(`/pgt/biopsies/${e2.id}/result`, { result: 'EUPLOIDE' })).status).toBe(409);
  });

  it('décongélation : refusée en attente de résultat ou si aneuploïde ; mosaïque sur accord', async () => {
    const [e1, e2, e3] = await biopsiesOf('Beauvoir');
    const straw = (id: string | null) => prisma.straw.findUniqueOrThrow({ where: { id: id! } });
    const [s1, s2, s3] = await Promise.all([straw(e1.strawId), straw(e2.strawId), straw(e3.strawId)]);
    const thaw = async (s: { id: string; code: string }, extra = {}) => md.post(`/straws/${s.id}/release`, { status: 'DECONGELEE', witnessEventId: await witness([s.code]), ...extra });
    expect((await thaw(s3)).body.error).toMatch(/en attente/);
    expect((await thaw(s2)).body.error).toMatch(/aneuploïde.*non transférable/);
    await emb.post(`/pgt/biopsies/${e3.id}/result`, { result: 'MOSAIQUE', detail: 'Mosaïque chromosome 7, 30 %' });
    expect((await thaw(s3)).body.error).toMatch(/accord explicite/);
    expect((await thaw(s1)).status).toBe(200);
  });

  it('transfert TEC d’un embryon euploïde ; dossier : historique des biopsies', async () => {
    const c = await cycleOf('Beauvoir', 'TEC');
    const [e1] = await biopsiesOf('Beauvoir');
    const r = await md.post(`/cycles/${c.id}/transfer`, { strawIds: [e1.strawId], witnessEventId: await witness([c.dossier.number]) });
    expect(r.status).toBe(200);
    const h = (await md.get(`/dossiers/${c.dossierId}/pgt`)).body as { result: string; straw: { code: string } }[];
    expect(h.map((x) => x.result)).toEqual(['EUPLOIDE', 'ANEUPLOIDE', 'MOSAIQUE']);
  });
});
