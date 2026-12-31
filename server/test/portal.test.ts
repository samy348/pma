import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { outbox } from '../src/lib/sms.js';
import { api, getApp, login } from './helpers.js';

let desk: ReturnType<typeof api>, emb: ReturnType<typeof api>, anon: ReturnType<typeof api>;
const lastCode = (to: string) => outbox.filter((m) => m.to === to).at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
const PHONE = '+50937000001';
let ipSeq = 0;

async function patientLogin(phone = '3700 0001') {
  await prisma.patientOtp.deleteMany({}); // la limite de 3 codes par quart d'heure est testée à part
  const ip = `10.0.0.${++ipSeq}`;
  await (await getApp()).inject({ method: 'POST', url: '/api/v1/portal/otp', payload: { phone }, remoteAddress: ip });
  // adresse distincte : la limite de 10 connexions par minute et par adresse est sollicitée par les autres tests
  const r = await (await getApp()).inject({ method: 'POST', url: '/api/v1/portal/login', payload: { phone, code: lastCode(PHONE) }, remoteAddress: ip });
  return r.json().token as string;
}

beforeAll(async () => {
  [desk, emb] = await Promise.all(['accueil', 'embryo'].map(async (u) => api(await login(`${u}@demo.ht`))));
  anon = api();
  await prisma.patientOtp.deleteMany({});
});
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

describe('Portail patient : connexion par code SMS', () => {
  it('ne révèle pas si un numéro est connu', async () => {
    const before = outbox.length;
    const r = await anon.post('/portal/otp', { phone: '3999 9999' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ sent: true });
    expect(outbox.length).toBe(before);
    expect((await anon.post('/portal/otp', { phone: '12' })).status).toBe(400);
  });

  it('connexion avec le code reçu (numéro saisi sans indicatif), code à usage unique', async () => {
    await anon.post('/portal/otp', { phone: '3700-0001' });
    const code = lastCode(PHONE)!;
    expect(code).toMatch(/^\d{6}$/);
    const ok = await anon.post('/portal/login', { phone: '+509 3700 0001', code });
    expect(ok.status).toBe(200);
    expect(ok.body.locale).toBe('ht');
    expect((await anon.post('/portal/login', { phone: '+509 3700 0001', code })).status).toBe(400);
  });

  it('bloque le code après 5 essais', async () => {
    await anon.post('/portal/otp', { phone: PHONE });
    const code = lastCode(PHONE)!;
    const bad = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) expect((await anon.post('/portal/login', { phone: PHONE, code: bad })).body.error).toMatch(/incorrect/);
    expect((await anon.post('/portal/login', { phone: PHONE, code: bad })).body.error).toMatch(/Trop d’essais/);
    expect((await anon.post('/portal/login', { phone: PHONE, code })).status).toBe(400);
  });

  it('limite à 3 codes par quart d’heure', async () => {
    await anon.post('/portal/otp', { phone: PHONE }); // 3ᵉ code de la fenêtre
    const n = outbox.length;
    await anon.post('/portal/otp', { phone: PHONE });
    expect(outbox.length).toBe(n); // 4ᵉ demande : rien n'est envoyé
    await prisma.patientOtp.deleteMany({});
  });
});

describe('Portail patient : contenu et cloisonnement', () => {
  it('synthèse : rendez-vous, parcours, factures, sans données de laboratoire', async () => {
    const p = api(await patientLogin());
    const r = await p.get('/portal/overview');
    expect(r.status).toBe(200);
    expect(r.body.patient.firstName).toBe('Fabienne');
    expect(['STIMULATION', 'DECLENCHEMENT', 'PONCTION']).toContain(r.body.journey.stage);
    expect(r.body.appointments.some((a: { type: string }) => a.type === 'PONCTION')).toBe(true);
    expect(r.body.invoices.find((i: { number: string }) => /-00001$/.test(i.number))).toMatchObject({ currency: 'HTG', paid: 100000, balance: 130000 });
    expect(JSON.stringify(r.body)).not.toMatch(/"(embryos?|grade|hcg|hcgResults|tmsMillions|spermAnalyses?|indication|amh)"/);
    const logged = await prisma.auditLog.count({ where: { action: 'PORTAL_VIEW' } });
    expect(logged).toBeGreaterThan(0);
  });

  it('la patiente choisit le canal de ses rappels ; la langue du portail est celle des messages', async () => {
    const p = api(await patientLogin());
    const r = await p.patch('/portal/me', { locale: 'fr', reminderChannel: 'WHATSAPP' });
    expect(r.body).toEqual({ locale: 'fr', reminderChannel: 'WHATSAPP' });
    expect((await p.get('/portal/overview')).body.patient.reminderChannel).toBe('WHATSAPP');
    const fab = await prisma.patient.findFirstOrThrow({ where: { firstName: 'Fabienne', lastName: 'Charles' } });
    expect([fab.reminderChannel, fab.lang]).toEqual(['WHATSAPP', 'fr']);
    expect((await p.patch('/portal/me', { reminderChannel: 'FAX' })).status).toBe(400);
    await p.patch('/portal/me', { locale: 'ht', reminderChannel: 'SMS' });
  });

  it('un jeton patient n’ouvre aucune route du personnel', async () => {
    const token = await patientLogin();
    expect(token).toBeTruthy();
    const p = api(token);
    expect((await p.get('/auth/me')).status).toBe(401);
    expect((await p.get('/dossiers')).status).toBe(401);
    expect((await p.post('/auth/password', { current: 'x', next: 'yyyyyyyyyyyy' })).status).toBe(401);
    expect((await desk.get('/portal/overview')).status).toBe(401); // et réciproquement
  });

  it('accueil : ouvre, modifie et ferme un accès ; la fermeture coupe la session en cours', async () => {
    const w = await prisma.patient.findFirstOrThrow({ where: { firstName: 'Fabienne', lastName: 'Charles' } });
    const partner = await prisma.patient.findFirstOrThrow({ where: { firstName: 'Wilson', lastName: 'Charles' } });
    expect((await desk.post(`/patients/${partner.id}/portal`, { phone: PHONE })).status).toBe(409);
    expect((await desk.post(`/patients/${partner.id}/portal`, { phone: '123' })).status).toBe(400);
    expect((await emb.post(`/patients/${partner.id}/portal`, { phone: '3700 0002' })).status).toBe(403);
    const open = await desk.post(`/patients/${partner.id}/portal`, { phone: '3700 0002' });
    expect(open.status).toBe(201);
    expect(open.body.account.phone).toBe('+50937000002');
    expect(outbox.at(-1)?.text).toMatch(/portail patient/);

    const p = api(await patientLogin());
    expect((await p.get('/portal/overview')).status).toBe(200);
    await desk.post(`/patients/${w.id}/portal/disable`);
    expect((await p.get('/portal/overview')).status).toBe(401);
    const n = outbox.length;
    await anon.post('/portal/otp', { phone: PHONE });
    expect(outbox.length).toBe(n);
    expect((await desk.get(`/patients/${w.id}/portal`)).body.account.active).toBe(false);
    await desk.post(`/patients/${w.id}/portal`, { phone: PHONE });
  });
});
