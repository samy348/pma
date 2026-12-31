import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { api, getApp, login, PWD } from './helpers.js';

let md: ReturnType<typeof api>, emb: ReturnType<typeof api>;
const witnessBy = (who: ReturnType<typeof api>, creds: { email: string }) => async (codes: string[]) =>
  (await who.post('/witness', { step: 'Contrôle', expected: codes, scanned: codes, witnessCredentials: { ...creds, password: PWD } })).body.id as string;
let embWitness: (codes: string[]) => Promise<string>; // opérateur embryologiste, témoin médecin
let mdWitness: (codes: string[]) => Promise<string>;  // opérateur médecin, témoin embryologiste
const CHECK = { identite: true, jeune: true, consentements: true, declenchement: true, anesthesie: true };

beforeAll(async () => {
  md = api(await login('medecin@demo.ht'));
  emb = api(await login('embryo@demo.ht'));
  embWitness = witnessBy(emb, { email: 'medecin@demo.ht' });
  mdWitness = witnessBy(md, { email: 'embryo@demo.ht' });
});
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

const cycleOf = (lastName: string) => prisma.cycle.findFirstOrThrow({ where: { dossier: { woman: { lastName } }, closedAt: null }, include: { dossier: true } });

describe('Ponction', () => {
  it('liste les cycles prêts pour la ponction', async () => {
    const r = await md.get('/cycles?stage=DECLENCHEMENT');
    expect(r.body.map((c: { dossier: { woman: { lastName: string } } }) => c.dossier.woman.lastName)).toContain('Désir');
    // le bandeau patient affiche l'âge du conjoint : sa date de naissance doit être renvoyée
    expect(r.body.find((c: { dossier: { woman: { lastName: string } } }) => c.dossier.woman.lastName === 'Désir').dossier.partner.birthDate).toBeTruthy();
  });
  it('refuse une check-list incomplète, puis sans témoin', async () => {
    const c = await cycleOf('Désir');
    const incomplete = await emb.post(`/cycles/${c.id}/opu`, { oocytes: 12, checklist: { ...CHECK, jeune: false } });
    expect(incomplete.status).toBe(400);
    expect(incomplete.body.error).toMatch(/jeune/);
    expect((await emb.post(`/cycles/${c.id}/opu`, { oocytes: 12, checklist: CHECK })).status).toBe(400);
  });
  it('refuse si le consentement de prise en charge n’est pas signé', async () => {
    const d = (await md.post('/dossiers', { projectType: 'FEMME_SEULE', woman: { firstName: 'Sans', lastName: 'Consentement', birthDate: '1991-01-01' } })).body;
    const c = (await md.post(`/dossiers/${d.id}/cycles`, { technique: 'FIV', protocol: 'Antagoniste' })).body;
    await md.post(`/cycles/${c.id}/scans`, { day: 10, right: [19, 18, 18], left: [17] });
    await md.post(`/cycles/${c.id}/trigger`, { at: new Date(), drug: 'hCG-r 250 µg' });
    const r = await emb.post(`/cycles/${c.id}/opu`, { oocytes: 8, checklist: CHECK, witnessEventId: await embWitness([d.number]) });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/prise en charge/);
  });
  it('enregistre la ponction avec check-list et témoin', async () => {
    const c = await cycleOf('Désir');
    const r = await emb.post(`/cycles/${c.id}/opu`, { oocytes: 12, checklist: CHECK, witnessEventId: await embWitness([c.dossier.number]) });
    expect(r.status).toBe(200);
    expect(r.body.stage).toBe('CULTURE');
    expect(r.body.oocytes).toBe(12);
  });
});

describe('Laboratoire', () => {
  it('contrôle la cohérence ovocytes ≥ MII ≥ 2PN', async () => {
    const c = await cycleOf('Désir');
    expect((await emb.post(`/cycles/${c.id}/lab`, { mii: 14, fertilized: 8 })).status).toBe(400);
    expect((await emb.post(`/cycles/${c.id}/lab`, { mii: 10, fertilized: 11 })).status).toBe(400);
    expect((await emb.post(`/cycles/${c.id}/lab`, { mii: 10, fertilized: 8 })).body.fertilized).toBe(8);
  });
  it('enregistre les embryons et leur devenir', async () => {
    const c = await cycleOf('Désir');
    for (const [label, grade, fate] of [['E1', '4AA', 'TRANSFERT'], ['E2', '4AB', 'TRANSFERT'], ['E3', '3BB', 'VITRIFIER']]) {
      expect((await emb.put(`/cycles/${c.id}/embryos/${label}`, { day: 5, grade, fate })).status).toBe(200);
    }
    expect((await emb.put(`/cycles/${c.id}/embryos/X1`, { day: 5 })).status).toBe(400);
  });
});

describe('Transfert frais', () => {
  it('exige des embryons marqués « transfert » et une justification au-delà d’un', async () => {
    const c = await cycleOf('Désir');
    expect((await md.post(`/cycles/${c.id}/transfer`, { embryoLabels: ['E3'], witnessEventId: await mdWitness([c.dossier.number]) })).body.error).toMatch(/non destiné/);
    const two = await md.post(`/cycles/${c.id}/transfer`, { embryoLabels: ['E1', 'E2'], witnessEventId: await mdWitness([c.dossier.number]) });
    expect(two.body.error).toMatch(/justification/);
  });
  it('transfère un embryon et programme la β-hCG à J+11', async () => {
    const c = await cycleOf('Désir');
    await emb.put(`/cycles/${c.id}/embryos/E2`, { day: 5, fate: 'VITRIFIER' });
    expect((await md.post(`/cycles/${c.id}/transfer`, { embryoLabels: ['E1'], catheter: 'Wallace' })).status).toBe(400); // sans témoin
    const r = await md.post(`/cycles/${c.id}/transfer`, { embryoLabels: ['E1'], catheter: 'Wallace', witnessEventId: await mdWitness([c.dossier.number]) });
    expect(r.status).toBe(200);
    expect(r.body.stage).toBe('ATTENTE_HCG');
    expect(r.body.embryosTransferred).toBe(1);
    expect(Math.round((new Date(r.body.hcgDueAt).getTime() - Date.now()) / 86_400_000)).toBe(11);
  });
});

describe('Transfert d’embryon congelé (TEC)', () => {
  it('exige une paillette du dossier, décongelée', async () => {
    const c = await cycleOf('Georges');
    const straw = await prisma.straw.findFirstOrThrow({ where: { code: 'CRY-25-0310' } });
    const notThawed = await md.post(`/cycles/${c.id}/transfer`, { strawIds: [straw.id], witnessEventId: await mdWitness([c.dossier.number]) });
    expect(notThawed.body.error).toMatch(/non décongelée/);
    const other = await prisma.straw.findFirstOrThrow({ where: { code: 'CRY-24-0002' } });
    expect((await md.post(`/cycles/${c.id}/transfer`, { strawIds: [other.id], witnessEventId: await mdWitness([c.dossier.number]) })).body.error).toMatch(/étrangère/);
    // décongélation tracée, puis transfert
    expect((await emb.post(`/straws/${straw.id}/release`, { status: 'DECONGELEE', witnessEventId: await embWitness([straw.code]) })).status).toBe(200);
    const r = await md.post(`/cycles/${c.id}/transfer`, { strawIds: [straw.id], witnessEventId: await mdWitness([c.dossier.number]) });
    expect(r.status).toBe(200);
    expect(r.body.transferDetails.items).toEqual(['CRY-25-0310']);
  });
});

describe('β-hCG et issue', () => {
  it('suit la cinétique et clôt sur une grossesse évolutive', async () => {
    const c = await cycleOf('Toussaint');
    const last = await prisma.hcgResult.findFirstOrThrow({ where: { cycleId: c.id }, orderBy: { takenAt: 'desc' } });
    const r = await md.post(`/cycles/${c.id}/hcg`, { value: Number(last.value) * 2, takenAt: new Date(last.takenAt.getTime() + 48 * 3600e3) });
    expect(r.body.verdict.tone).toBe('favorable');
    const closed = await md.post(`/cycles/${c.id}/close`, { outcome: 'GROSSESSE_EVOLUTIVE' });
    expect(closed.body.stage).toBe('GROSSESSE');
    expect((await md.get('/cycles?stage=ATTENTE_HCG,GROSSESSE')).body.some((x: { id: string }) => x.id === c.id)).toBe(true);
  });
});
