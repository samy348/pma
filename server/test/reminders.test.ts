import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { outbox } from '../src/lib/sms.js';
import { dispatchReminders, planReminders, sendTime } from '../src/lib/reminders.js';
import { api, getApp, login } from './helpers.js';

// Horloge figée en janvier 2027 (Port-au-Prince = UTC−5) ; patiente et dossier isolés.
const Z = (iso: string) => new Date(iso);
const NOW = Z('2027-01-14T15:00:00Z'); // 10:00 heure locale
let clinicId = '', patientId = '', dossierId = '', staffId = '';
let desk: ReturnType<typeof api>, dir: ReturnType<typeof api>, emb: ReturnType<typeof api>;
const mine = (where: object = {}) => prisma.reminder.findMany({ where: { patientId, ...where }, orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'asc' }] });
const appt = (startsAt: Date, type: 'PONCTION' | 'CONSULTATION' | 'ECHO' = 'CONSULTATION') =>
  prisma.appointment.create({ data: { clinicId, dossierId, type, startsAt, endsAt: new Date(startsAt.getTime() + 1800e3), room: 'Cabinet 1', staffId } });

beforeAll(async () => {
  [desk, dir, emb] = await Promise.all(['accueil', 'direction', 'embryo'].map(async (u) => api(await login(`${u}@demo.ht`))));
  const clinic = await prisma.clinic.findFirstOrThrow({ where: { users: { some: { email: 'medecin@demo.ht' } } } });
  clinicId = clinic.id;
  staffId = (await prisma.user.findFirstOrThrow({ where: { email: 'medecin@demo.ht' } })).id;
  patientId = (await prisma.patient.create({ data: { clinicId, firstName: 'Rosemène', lastName: 'Rappel', birthDate: new Date('1990-05-05'), sex: 'F', phone: '3712 3456' } })).id;
  dossierId = (await prisma.dossier.create({ data: { clinicId, number: `AMP-R-${Date.now() % 100000}`, projectType: 'FEMME_SEULE', womanId: patientId, indication: 'Test rappels', amh: 2, cfa: 10, bmi: 22, referentId: staffId } })).id;
});
afterAll(async () => { await (await getApp()).close(); await prisma.$disconnect(); });

describe('Rappels : rendez-vous', () => {
  it('planifie la veille à 18 h, en kreyòl par défaut, sans doublon', async () => {
    const a = await appt(Z('2027-01-15T13:00:00Z'), 'PONCTION'); // demain 08:00
    await planReminders(clinicId, NOW);
    await planReminders(clinicId, NOW);
    const r = await mine({ sourceId: a.id });
    expect(r).toHaveLength(1);
    expect(r[0].scheduledAt.toISOString()).toBe('2027-01-14T23:00:00.000Z');
    expect(r[0].to).toBe('+50937123456');
    expect(r[0].body).toMatch(/ponksyon.*demen a 08:00.*san manje/);
    // déplacement : l'ancien est annulé, un nouveau est planifié
    await prisma.appointment.update({ where: { id: a.id }, data: { startsAt: Z('2027-01-15T15:00:00Z') } });
    await planReminders(clinicId, NOW);
    const after = await mine({ sourceId: a.id });
    expect(after.map((x) => x.status)).toEqual(['ANNULE', 'PLANIFIE']);
    expect(after[1].body).toMatch(/10:00/);
    // envoi à l'heure prévue
    const n = outbox.length;
    expect((await dispatchReminders(clinicId, Z('2027-01-14T22:59:00Z'))).sent).toBe(0);
    await dispatchReminders(clinicId, Z('2027-01-14T23:00:30Z'));
    expect(outbox.slice(n).some((m) => m.to === '+50937123456' && /10:00/.test(m.text))).toBe(true);
    expect((await prisma.reminder.findUniqueOrThrow({ where: { id: after[1].id } })).status).toBe('ENVOYE');
    // annulation du rendez-vous après envoi : l'historique reste
    await prisma.appointment.update({ where: { id: a.id }, data: { status: 'ANNULE' } });
    await planReminders(clinicId, NOW);
    expect((await prisma.reminder.findUniqueOrThrow({ where: { id: after[1].id } })).status).toBe('ENVOYE');
  });

  it('respecte les heures calmes et renonce si l’événement est trop proche', () => {
    const tz = 'America/Port-au-Prince';
    const late = Z('2027-01-15T03:00:00Z'); // 22:00 locale
    expect(sendTime({ kind: 'RDV', critical: false, scheduledAt: Z('2027-01-14T23:00:00Z'), eventAt: Z('2027-01-15T14:00:00Z') }, late, tz)?.toISOString()).toBe('2027-01-15T12:00:00.000Z'); // 07:00
    expect(sendTime({ kind: 'RDV', critical: false, scheduledAt: Z('2027-01-14T23:00:00Z'), eventAt: Z('2027-01-15T12:30:00Z') }, late, tz)).toBeNull();
    expect(sendTime({ kind: 'DECLENCHEMENT', critical: true, scheduledAt: Z('2027-01-15T03:30:00Z'), eventAt: Z('2027-01-15T04:30:00Z') }, late, tz)?.toISOString()).toBe('2027-01-15T03:30:00.000Z');
  });

  it('suit la préférence de canal et de langue, et signale les personnes injoignables', async () => {
    const a = await appt(Z('2027-01-15T16:00:00Z')); // demain 11:00
    expect((await desk.patch(`/patients/${patientId}/reminder-prefs`, { channel: 'WHATSAPP', lang: 'fr' })).status).toBe(200);
    await planReminders(clinicId, NOW);
    let [r] = await mine({ sourceId: a.id });
    expect(r.channel).toBe('WHATSAPP');
    expect(r.body).toMatch(/^Centre de Fertilité.*rappel de votre rendez-vous \(consultation\) demain à 11:00/);
    await desk.patch(`/patients/${patientId}/reminder-prefs`, { channel: 'AUCUN' });
    await planReminders(clinicId, NOW);
    [r] = await mine({ sourceId: a.id });
    expect([r.status, r.error]).toEqual(['IGNORE', 'Rappels refusés par la personne']);
    await desk.patch(`/patients/${patientId}/reminder-prefs`, { channel: 'SMS' });
    await prisma.patient.update({ where: { id: patientId }, data: { phone: '12' } });
    await planReminders(clinicId, NOW);
    [r] = await mine({ sourceId: a.id });
    expect(r.error).toMatch(/Numéro/);
    await prisma.patient.update({ where: { id: patientId }, data: { phone: '3712 3456' } });
    await planReminders(clinicId, NOW);
    [r] = await mine({ sourceId: a.id });
    expect(r.status).toBe('PLANIFIE');
    expect((await emb.patch(`/patients/${patientId}/reminder-prefs`, { channel: 'SMS' })).status).toBe(403);
  });

  it('mode discret : aucun détail médical ni nom de clinique', async () => {
    expect((await desk.patch('/reminders/settings', { discreet: true })).status).toBe(403);
    expect((await dir.patch('/reminders/settings', { discreet: true })).body.discreet).toBe(true);
    const a = await appt(Z('2027-01-15T17:00:00Z'), 'PONCTION');
    await planReminders(clinicId, NOW);
    const [r] = await mine({ sourceId: a.id });
    const phone = (await prisma.clinic.findUniqueOrThrow({ where: { id: clinicId } })).phone;
    expect(r.body).toBe(`Rappel : rendez-vous demain à 12:00.${phone ? ` Contact : ${phone}.` : ''}`);
    expect(r.body).not.toMatch(/ponction|Fertilité/i);
    await dir.patch('/reminders/settings', { discreet: false });
  });

  it('désactivation par la clinique : les rappels planifiés sont annulés, puis rétablis', async () => {
    await dir.patch('/reminders/settings', { enabled: false });
    await planReminders(clinicId, NOW);
    expect((await mine({ status: 'PLANIFIE' })).length).toBe(0);
    await dir.patch('/reminders/settings', { enabled: true });
    await planReminders(clinicId, NOW);
    expect((await mine({ status: 'PLANIFIE' })).length).toBeGreaterThan(0);
  });
});

describe('Rappels : traitement', () => {
  it('injections de stimulation avec la dose du dernier monitoring', async () => {
    const c = await prisma.cycle.create({ data: { clinicId, dossierId, attempt: 1, technique: 'ICSI', protocol: 'Antagoniste', stage: 'STIMULATION' } });
    await prisma.scan.create({ data: { cycleId: c.id, day: 6, right: [12], left: [11], fshDose: 225, authorId: staffId } });
    await planReminders(clinicId, NOW);
    let r = await mine({ sourceId: c.id, status: 'PLANIFIE' });
    expect(r.map((x) => x.scheduledAt.toISOString())).toEqual(['2027-01-15T00:00:00.000Z', '2027-01-16T00:00:00.000Z']); // 19:00 locale
    expect(r[0].body).toMatch(/225 UI.*20:00/);
    await prisma.scan.create({ data: { cycleId: c.id, day: 8, right: [15], left: [14], fshDose: 150, authorId: staffId } });
    await planReminders(clinicId, NOW);
    r = await mine({ sourceId: c.id, status: 'PLANIFIE' });
    expect(r.every((x) => /150 UI/.test(x.body))).toBe(true);
    // déclenchement : la stimulation s'arrête, rappel 1 h avant l'injection, même la nuit
    await prisma.cycle.update({ where: { id: c.id }, data: { stage: 'DECLENCHEMENT', triggerAt: Z('2027-01-15T03:30:00Z'), triggerDrug: 'Ovitrelle', opuAt: Z('2027-01-16T15:30:00Z') } });
    await planReminders(clinicId, NOW);
    r = await mine({ sourceId: c.id, status: 'PLANIFIE' });
    expect(r).toHaveLength(1);
    expect(r[0].kind).toBe('DECLENCHEMENT');
    expect(r[0].scheduledAt.toISOString()).toBe('2027-01-15T02:30:00.000Z'); // 21:30 locale
    expect(r[0].body).toMatch(/Ovitrelle.*22:30.*Ponction samedi 16 janvier à 10:30/);
  });

  it('prise de sang β-hCG le matin du jour prévu', async () => {
    const c = await prisma.cycle.create({ data: { clinicId, dossierId, attempt: 2, technique: 'TEC', protocol: 'Cycle substitué', stage: 'ATTENTE_HCG', transferAt: Z('2027-01-04T15:00:00Z'), transferDetails: { embryoDay: 5 } } });
    await planReminders(clinicId, NOW);
    const [r] = await mine({ sourceId: c.id });
    expect(r.kind).toBe('HCG');
    expect(r.scheduledAt.toISOString()).toBe('2027-01-15T12:00:00.000Z'); // 07:00 locale
    expect(r.body).toMatch(/prise de sang β-hCG est prévue aujourd'hui/);
  });

  it('trois tentatives en cas d’échec de la passerelle, puis renvoi manuel', async () => {
    const a = await appt(Z('2027-01-15T18:00:00Z'));
    await planReminders(clinicId, NOW);
    const [r] = await mine({ sourceId: a.id });
    const boom = async () => { throw new Error('Passerelle indisponible'); };
    let t = new Date(r.scheduledAt.getTime() + 1000);
    for (let i = 0; i < 3; i++) { await dispatchReminders(clinicId, t, boom); t = new Date(t.getTime() + 11 * 60_000); }
    const failed = await prisma.reminder.findUniqueOrThrow({ where: { id: r.id } });
    expect([failed.status, failed.attempts, failed.error]).toEqual(['ECHEC', 3, 'Passerelle indisponible']);
    const retried = await desk.post(`/reminders/${r.id}/retry`);
    expect(retried.body.status).toBe('ENVOYE');
    expect((await desk.post(`/reminders/${r.id}/cancel`)).status).toBe(409);
  });
});

describe('Rappels : écran de suivi', () => {
  it('liste, résume et annule', async () => {
    const list = await desk.get(`/reminders?status=PLANIFIE,IGNORE&patientId=${patientId}&days=30`);
    expect(list.status).toBe(200);
    expect(list.body[0].patient.lastName).toBe('Rappel');
    const s = await desk.get('/reminders/summary');
    expect(s.body.gateway.provider).toBe('console');
    expect(s.body.samples.ht.RDV).toMatch(/ponksyon/);
    const id = list.body[0].id;
    expect((await desk.post(`/reminders/${id}/cancel`)).body.status).toBe('ANNULE');
    await planReminders(clinicId, NOW); // une annulation par le personnel n'est jamais levée
    expect((await prisma.reminder.findUniqueOrThrow({ where: { id } })).status).toBe('ANNULE');
    expect((await emb.get('/reminders')).status).toBe(403);
    expect((await desk.post('/reminders/run')).status).toBe(200);
  });
});
