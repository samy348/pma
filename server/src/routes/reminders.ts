import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, notFound, parse } from '../lib/errors.js';
import { smsConfigured, whatsappConfigured } from '../lib/sms.js';
import { dispatchReminders, planReminders, sampleTexts } from '../lib/reminders.js';
import { dayRange } from '../lib/time.js';

// Rappels SMS / WhatsApp : suivi par l'accueil et la coordination, réglages par la direction,
// préférence de canal et de langue par personne (dossier ou portail patient).

const statuses = ['PLANIFIE', 'EN_COURS', 'ENVOYE', 'ECHEC', 'ANNULE', 'IGNORE'] as const;

export async function reminderRoutes(app: FastifyInstance) {
  app.get('/reminders', guard(app, R.accueil), async (req) => {
    const f = parse(z.object({ status: z.string().optional(), patientId: z.string().optional(), dossierId: z.string().optional(), days: z.coerce.number().int().min(1).max(90).default(7) }), req.query);
    const wanted = f.status?.split(',').filter((s): s is (typeof statuses)[number] => (statuses as readonly string[]).includes(s));
    const since = new Date(Date.now() - f.days * 86_400_000);
    const rows = await prisma.reminder.findMany({
      where: { clinicId: req.user.clinicId, patientId: f.patientId, dossierId: f.dossierId, ...(wanted?.length ? { status: { in: wanted } } : {}), scheduledAt: { gte: since } },
      orderBy: { scheduledAt: wanted?.some((s) => s === 'PLANIFIE' || s === 'IGNORE') ? 'asc' : 'desc' }, take: 300,
    });
    const people = new Map((await prisma.patient.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.patientId))] } }, select: { id: true, firstName: true, lastName: true, phone: true } })).map((p) => [p.id, p]));
    const dossiers = new Map((await prisma.dossier.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.dossierId!).filter(Boolean))] } }, select: { id: true, number: true } })).map((d) => [d.id, d.number]));
    return rows.map((r) => ({ ...r, patient: people.get(r.patientId) ?? null, dossierNumber: r.dossierId ? dossiers.get(r.dossierId) ?? null : null }));
  });

  app.get('/reminders/summary', guard(app, R.accueil), async (req) => {
    const clinicId = req.user.clinicId;
    const clinic = await prisma.clinic.findUniqueOrThrow({ where: { id: clinicId } });
    const today = dayRange(clinic.timezone);
    const count = (where: object) => prisma.reminder.count({ where: { clinicId, ...where } });
    const [planned, sentToday, failed, ignored] = await Promise.all([
      count({ status: 'PLANIFIE' }),
      count({ status: 'ENVOYE', sentAt: { gte: today.start, lt: today.end } }),
      count({ status: 'ECHEC', updatedAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }),
      count({ status: 'IGNORE', eventAt: { gt: new Date() } }),
    ]);
    return {
      settings: { enabled: clinic.remindersEnabled, eveHour: clinic.reminderEveHour, injectionHour: clinic.injectionHour, discreet: clinic.reminderDiscreet },
      gateway: { provider: env.SMS_PROVIDER, sms: smsConfigured(), whatsapp: whatsappConfigured() },
      counts: { planned, sentToday, failed, ignored },
      samples: sampleTexts(clinic, clinic.reminderDiscreet),
    };
  });

  /** Lance immédiatement un passage (planification + envoi) pour la clinique. */
  app.post('/reminders/run', guard(app, R.accueil), async (req) => {
    const p = await planReminders(req.user.clinicId);
    const d = await dispatchReminders(req.user.clinicId);
    await audit(req, 'RUN', 'Reminder', req.user.clinicId, { ...p, ...d });
    return { ...p, ...d };
  });

  app.post('/reminders/:id/cancel', guard(app, R.accueil), async (req) => {
    const { id } = req.params as { id: string };
    const r = await prisma.reminder.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!r) throw notFound('Rappel');
    if (r.status !== 'PLANIFIE' && r.status !== 'IGNORE') throw conflict('Rappel déjà traité');
    const u = await prisma.reminder.update({ where: { id }, data: { status: 'ANNULE', error: `Annulé par ${req.user.name}` } });
    await audit(req, 'CANCEL', 'Reminder', id, { key: r.key });
    return u;
  });

  /** Nouvelle tentative d'un rappel en échec (après correction du numéro, par exemple). */
  app.post('/reminders/:id/retry', guard(app, R.accueil), async (req) => {
    const { id } = req.params as { id: string };
    const r = await prisma.reminder.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!r) throw notFound('Rappel');
    if (r.status !== 'ECHEC') throw conflict('Seul un rappel en échec peut être renvoyé');
    if (r.eventAt < new Date()) throw badRequest('Événement passé : rappel sans objet');
    const u = await prisma.reminder.update({ where: { id }, data: { status: 'PLANIFIE', attempts: 0, scheduledAt: new Date(), error: null } });
    await audit(req, 'RETRY', 'Reminder', id, { key: r.key });
    await dispatchReminders(req.user.clinicId);
    return prisma.reminder.findUniqueOrThrow({ where: { id: u.id } });
  });

  app.patch('/reminders/settings', guard(app, R.direction), async (req) => {
    const b = parse(z.object({ enabled: z.boolean().optional(), eveHour: z.number().int().min(12).max(20).optional(), injectionHour: z.number().int().min(6).max(23).optional(), discreet: z.boolean().optional() }), req.body);
    const u = await prisma.clinic.update({ where: { id: req.user.clinicId }, data: { remindersEnabled: b.enabled, reminderEveHour: b.eveHour, injectionHour: b.injectionHour, reminderDiscreet: b.discreet } });
    await audit(req, 'UPDATE', 'ReminderSettings', req.user.clinicId, b);
    await planReminders(req.user.clinicId);
    return { enabled: u.remindersEnabled, eveHour: u.reminderEveHour, injectionHour: u.injectionHour, discreet: u.reminderDiscreet };
  });

  /** Préférence de la personne : canal (SMS, WhatsApp, aucun) et langue des messages. */
  app.patch('/patients/:id/reminder-prefs', guard(app, R.accueil), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ channel: z.enum(['SMS', 'WHATSAPP', 'AUCUN']).optional(), lang: z.enum(['fr', 'ht']).optional() }), req.body);
    const p = await prisma.patient.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!p) throw notFound('Patient');
    const u = await prisma.patient.update({ where: { id }, data: { reminderChannel: b.channel, lang: b.lang }, select: { id: true, reminderChannel: true, lang: true } });
    await audit(req, 'UPDATE', 'Patient', id, { reminders: b });
    await planReminders(req.user.clinicId);
    return u;
  });
}
