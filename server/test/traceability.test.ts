import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { api, getApp, login, PWD } from './helpers.js';

let emb: ReturnType<typeof api>, md: ReturnType<typeof api>, desk: ReturnType<typeof api>;
let tankId: string;
const MD_CREDS = { email: 'medecin@demo.ht', password: PWD };

/** Contrôle témoin authentifié par le médecin, l'embryologiste étant l'opérateur. */
const witness = async (codes: string[], creds: { email: string; password: string } | undefined = MD_CREDS) =>
  (await emb.post('/witness', { step: 'Test', expected: codes, scanned: codes, witnessCredentials: creds })).body as { id: string; ok: boolean; witnessVerified: boolean };

/** Dossier de test isolé (couple), avec une paillette déposée. */
async function newCoupleWithStraw(code: string) {
  const d = (await desk.post('/dossiers', { projectType: 'COUPLE', woman: { firstName: 'Test', lastName: `F-${code}`, birthDate: '1990-01-01' }, partner: { firstName: 'Test', lastName: `M-${code}`, birthDate: '1988-01-01', sex: 'M' } })).body;
  const slot = (await emb.get(`/tanks/${tankId}/free-slot`)).body;
  const w = await witness([code]);
  const s = await emb.post('/straws', { code, dossierId: d.id, type: 'EMBRYON', detail: 'Blasto J5', frozenAt: new Date(), tankId, ...slot, witnessEventId: w.id });
  expect(s.status).toBe(201);
  const full = await prisma.dossier.findUniqueOrThrow({ where: { id: d.id } });
  return { dossier: full, straw: s.body };
}

beforeAll(async () => {
  emb = api(await login('embryo@demo.ht'));
  md = api(await login('medecin@demo.ht'));
  desk = api(await login('accueil@demo.ht'));
  tankId = (await prisma.tank.findFirstOrThrow({ where: { code: 'C1' } })).id;
});
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

describe('Témoin authentifié', () => {
  it('refuse un mauvais mot de passe du témoin', async () => {
    const r = await emb.post('/witness', { step: 'Contrôle', expected: ['A'], scanned: ['A'], witnessCredentials: { email: 'medecin@demo.ht', password: 'faux' } });
    expect(r.status).toBe(400); // pas 401 : l'opérateur ne doit pas être déconnecté
    expect(r.body.error).toMatch(/témoin incorrects/);
  });
  it("refuse que l'opérateur soit son propre témoin", async () => {
    const r = await emb.post('/witness', { step: 'Contrôle', expected: ['A'], scanned: ['A'], witnessCredentials: { email: 'embryo@demo.ht', password: PWD } });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/autre personne/);
  });
  it('marque le contrôle comme vérifié', async () => {
    const w = await witness(['A']);
    expect(w.ok && w.witnessVerified).toBe(true);
  });
});

describe('Dépôt en cuve', () => {
  it('exige un témoin authentifié incluant le code de la paillette', async () => {
    const d = await prisma.dossier.findFirstOrThrow({ where: { woman: { lastName: 'Charles' } } });
    const body = { code: 'CRY-26-9001', dossierId: d.id, type: 'EMBRYON', frozenAt: new Date(), tankId, canister: 'A6', cane: '09', position: 6 };
    expect((await emb.post('/straws', body)).status).toBe(400);
    const unverified = (await emb.post('/witness', { step: 'Dépôt', expected: ['CRY-26-9001'], scanned: ['CRY-26-9001'] })).body;
    expect((await emb.post('/straws', { ...body, witnessEventId: unverified.id })).status).toBe(400);
    const otherCode = await witness(['CRY-26-0000']);
    expect((await emb.post('/straws', { ...body, witnessEventId: otherCode.id })).status).toBe(400);
    const ok = await witness(['CRY-26-9001']);
    expect((await emb.post('/straws', { ...body, witnessEventId: ok.id })).status).toBe(201);
    // première congélation : consentement de conservation créé automatiquement
    expect(await prisma.consent.count({ where: { dossierId: d.id, type: 'CONSERVATION' } })).toBe(1);
  });
  it('refuse un emplacement occupé et propose un emplacement libre', async () => {
    const d = await prisma.dossier.findFirstOrThrow({ where: { woman: { lastName: 'Charles' } } });
    const w = await witness(['CRY-26-9002']);
    const r = await emb.post('/straws', { code: 'CRY-26-9002', dossierId: d.id, type: 'EMBRYON', frozenAt: new Date(), tankId, canister: 'A6', cane: '09', position: 6, witnessEventId: w.id });
    expect(r.status).toBe(409);
    const slot = (await emb.get(`/tanks/${tankId}/free-slot`)).body;
    expect(await prisma.straw.count({ where: { tankId, canister: slot.canister, cane: slot.cane, position: slot.position, status: 'STOCKEE' } })).toBe(0);
  });
  it("la cryobanque est fermée à l'accueil, ouverte au médecin", async () => {
    expect((await desk.get('/tanks')).status).toBe(403);
    expect((await md.get('/tanks')).status).toBe(200);
  });
});

describe('Consentements : signataires et décisions', () => {
  it('exige la signature de chaque membre du dossier, et seulement eux', async () => {
    const { dossier } = await newCoupleWithStraw('CRY-T-0001');
    const c = await prisma.consent.findFirstOrThrow({ where: { dossierId: dossier.id, type: 'CONSERVATION' } });
    expect((await desk.post(`/consents/${c.id}/sign`, { signerIds: [dossier.womanId], decision: 'MAINTIEN_PROJET' })).status).toBe(400);
    const stranger = await prisma.patient.findFirstOrThrow({ where: { lastName: 'Dorval' } });
    expect((await desk.post(`/consents/${c.id}/sign`, { signerIds: [dossier.womanId, dossier.partnerId, stranger.id], decision: 'MAINTIEN_PROJET' })).status).toBe(400);
    expect((await desk.post(`/consents/${c.id}/sign`, { signerIds: [dossier.womanId, dossier.partnerId] })).status).toBe(400); // décision manquante
    const ok = await desk.post(`/consents/${c.id}/sign`, { signerIds: [dossier.womanId, dossier.partnerId], decision: 'MAINTIEN_PROJET' });
    expect(ok.status).toBe(200);
    expect(ok.body.signers).toEqual(['Test F-CRY-T-0001', 'Test M-CRY-T-0001']);
    // maintien : relance annuelle planifiée
    const next = await prisma.consent.findFirstOrThrow({ where: { dossierId: dossier.id, type: 'CONSERVATION', status: 'A_RECUEILLIR' } });
    expect(Math.round((next.dueAt!.getTime() - Date.now()) / 86_400_000)).toBe(365);
  });

  it("arrêt de conservation : délai de réflexion, puis destruction possible seulement après confirmation", async () => {
    const { dossier, straw } = await newCoupleWithStraw('CRY-T-0002');
    const signers = { signerIds: [dossier.womanId, dossier.partnerId] };
    const c = await prisma.consent.findFirstOrThrow({ where: { dossierId: dossier.id, type: 'CONSERVATION' } });

    // avant toute décision : destruction impossible
    expect((await emb.post(`/straws/${straw.id}/release`, { status: 'DETRUITE', witnessEventId: (await witness([straw.code])).id })).status).toBe(400);

    await desk.post(`/consents/${c.id}/sign`, { ...signers, decision: 'ARRET_CONSERVATION' });
    const conf = await prisma.consent.findFirstOrThrow({ where: { confirmsId: c.id } });
    expect(Math.round((conf.notBefore!.getTime() - Date.now()) / 86_400_000)).toBe(90);

    // pendant le délai : confirmation, destruction et décongélation refusées
    const early = await desk.post(`/consents/${conf.id}/sign`, signers);
    expect(early.status).toBe(400);
    expect(early.body.error).toMatch(/Délai de réflexion/);
    expect((await emb.post(`/straws/${straw.id}/release`, { status: 'DETRUITE', witnessEventId: (await witness([straw.code])).id })).status).toBe(400);
    const thaw = await emb.post(`/straws/${straw.id}/release`, { status: 'DECONGELEE', witnessEventId: (await witness([straw.code])).id });
    expect(thaw.status).toBe(400);
    expect(thaw.body.error).toMatch(/Arrêt de la conservation/);

    // délai écoulé (simulé) : confirmation signée, destruction possible avec témoin
    await prisma.consent.update({ where: { id: conf.id }, data: { notBefore: new Date(Date.now() - 1000) } });
    const confirmed = await desk.post(`/consents/${conf.id}/sign`, signers);
    expect(confirmed.body.decision).toBe('ARRET_CONSERVATION');
    const destroyed = await emb.post(`/straws/${straw.id}/release`, { status: 'DETRUITE', witnessEventId: (await witness([straw.code])).id, reason: 'Décision confirmée du couple' });
    expect(destroyed.status).toBe(200);

    const history = (await emb.get(`/straws/${straw.id}/history`)).body as { action: string }[];
    expect(history.map((h) => h.action)).toEqual(['DEPOSIT', 'RELEASE']);
  });
});

describe('Suivi des relances', () => {
  it('signale les relances échues et alimente le registre de conservation', async () => {
    const todo = (await desk.get('/consents')).body as { effectiveStatus: string; dossier: { number: string } }[];
    expect(todo.some((c) => c.effectiveStatus === 'ECHU')).toBe(true);
    const reg = (await desk.get('/conservation/registry')).body as { patient: string; status: string; straws: Record<string, number> }[];
    const dorval = reg.find((r) => r.patient.startsWith('Rose-Marie Dorval'))!;
    expect(dorval.status).toBe('ECHU');
    expect(dorval.straws.EMBRYON).toBe(2);
  });
  it('enregistre l’envoi d’une relance puis un refus motivé', async () => {
    const c = (await desk.get('/consents')).body.find((x: { effectiveStatus: string }) => x.effectiveStatus === 'ECHU');
    const sent = await desk.post(`/consents/${c.id}/send`, { channel: 'WHATSAPP' });
    expect(sent.body.status).toBe('ENVOYE');
    expect(sent.body.effectiveStatus).toBe('ECHU'); // toujours échu tant que non signé
    expect((await desk.post(`/consents/${c.id}/refuse`, { reason: 'non' })).status).toBe(400);
    expect((await desk.post(`/consents/${c.id}/refuse`, { reason: 'Le couple souhaite un entretien préalable' })).body.status).toBe('REFUSE');
  });
});
