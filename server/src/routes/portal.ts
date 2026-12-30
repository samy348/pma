import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { guard, patientOf, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, HttpError, notFound, parse } from '../lib/errors.js';
import { normalizePhone, sendSms, smsConfigured } from '../lib/sms.js';
import { hcgDueDate } from './cycles.js';

// Portail patient.
// · l'accueil ouvre l'accès d'une patiente (ou de son conjoint) avec son numéro de téléphone ;
// · connexion : code à 6 chiffres par SMS, valable 10 min, 5 essais, 3 codes par quart d'heure ;
// · la réponse à une demande de code ne révèle jamais si le numéro est connu ;
// · la patiente voit ses rendez-vous, l'étape de son parcours et les consignes, les consentements
//   à signer à la clinique et ses factures. Aucun résultat d'examen ni détail embryologique :
//   ils sont annoncés par l'équipe.

const OTP_TTL_MS = 10 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_PER_WINDOW = 3;
const OTP_WINDOW_MS = 15 * 60_000;
const hash = (code: string) => createHmac('sha256', env.JWT_SECRET).update(`portal-otp:${code}`).digest('hex');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const money = (d: Prisma.Decimal | number) => Number(d);
const round2 = (n: number) => Math.round(n * 100) / 100;

async function portalAudit(req: FastifyRequest, clinicId: string, accountId: string, action: string, data?: unknown) {
  await prisma.auditLog.create({ data: { clinicId, userId: `patient:${accountId}`, action, entity: 'PatientAccount', entityId: accountId, data: (data ?? undefined) as Prisma.InputJsonValue | undefined, ip: req.ip } });
}

/** Compte de la patiente connectée ; un accès fermé par la clinique coupe immédiatement la session. */
async function account(req: FastifyRequest) {
  const c = patientOf(req);
  const a = await prisma.patientAccount.findFirst({ where: { id: c.sub, patientId: c.patientId, clinicId: c.clinicId, active: true } });
  if (!a) throw new HttpError(401, 'Accès au portail fermé : contactez la clinique');
  return a;
}

const accountView = (a: { id: string; phone: string; active: boolean; createdAt: Date; lastLoginAt: Date | null; locale: string } | null) =>
  a && { id: a.id, phone: a.phone, active: a.active, createdAt: a.createdAt, lastLoginAt: a.lastLoginAt, locale: a.locale };

export async function portalRoutes(app: FastifyInstance) {
  // ───────── Côté clinique ─────────
  app.get('/patients/:id/portal', guard(app, R.tous), async (req) => {
    const { id } = req.params as { id: string };
    const p = await prisma.patient.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!p) throw notFound('Patient');
    const a = await prisma.patientAccount.findUnique({ where: { patientId: id } });
    return { account: accountView(a), smsConfigured: smsConfigured(), suggestedPhone: p.phone ? normalizePhone(p.phone) : null };
  });

  app.post('/patients/:id/portal', guard(app, R.accueil), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ phone: z.string().min(8).max(25) }), req.body);
    const p = await prisma.patient.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { clinic: true } });
    if (!p) throw notFound('Patient');
    const phone = normalizePhone(b.phone);
    if (!phone) throw badRequest('Numéro invalide : 8 chiffres pour Haïti, ou indicatif international (+1…)');
    let a;
    try {
      a = await prisma.patientAccount.upsert({ where: { patientId: id }, create: { clinicId: req.user.clinicId, patientId: id, phone, createdBy: req.user.sub }, update: { phone, active: true } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw conflict('Ce numéro est déjà rattaché au compte d’une autre personne');
      throw e;
    }
    await audit(req, 'PORTAL_OPEN', 'PatientAccount', a.id, { patientId: id, phone });
    let smsError: string | null = null;
    if (smsConfigured()) {
      const link = env.PORTAL_URL ? ` ${env.PORTAL_URL}` : '';
      try { await sendSms(phone, `${p.clinic.name} : accès au portail patient ouvert / aksè pòtay pasyan an louvri.${link}`, req.log); } catch (e) { smsError = (e as Error).message; }
    }
    return reply.code(201).send({ account: accountView(a), smsError });
  });

  app.post('/patients/:id/portal/disable', guard(app, R.accueil), async (req) => {
    const { id } = req.params as { id: string };
    const a = await prisma.patientAccount.findFirst({ where: { patientId: id, clinicId: req.user.clinicId } });
    if (!a) throw notFound('Accès portail');
    const u = await prisma.patientAccount.update({ where: { id: a.id }, data: { active: false } });
    await prisma.patientOtp.updateMany({ where: { accountId: a.id, usedAt: null }, data: { usedAt: new Date() } });
    await audit(req, 'PORTAL_CLOSE', 'PatientAccount', a.id, { patientId: id });
    return { account: accountView(u) };
  });

  // ───────── Côté patiente ─────────
  app.post('/portal/otp', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const b = parse(z.object({ phone: z.string().min(8).max(25) }), req.body);
    if (!smsConfigured()) throw new HttpError(503, 'Connexion par SMS indisponible : contactez la clinique');
    const phone = normalizePhone(b.phone);
    if (!phone) throw badRequest('Numéro invalide');
    const accounts = await prisma.patientAccount.findMany({ where: { phone, active: true }, include: { otps: { where: { createdAt: { gt: new Date(Date.now() - OTP_WINDOW_MS) } }, select: { id: true } } } });
    for (const a of accounts) {
      if (a.otps.length >= OTP_PER_WINDOW) continue; // silencieux : pas d'indice pour un tiers
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      await prisma.patientOtp.updateMany({ where: { accountId: a.id, usedAt: null }, data: { usedAt: new Date() } });
      await prisma.patientOtp.create({ data: { accountId: a.id, codeHash: hash(code), expiresAt: new Date(Date.now() + OTP_TTL_MS) } });
      await sendSms(phone, `Kòd ou / votre code : ${code} (10 min). Pa bay pèsonn li / ne le communiquez à personne.`, req.log);
    }
    return { sent: true };
  });

  app.post('/portal/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const b = parse(z.object({ phone: z.string().min(8).max(25), code: z.string().regex(/^\d{6}$/, 'Code à 6 chiffres') }), req.body);
    const phone = normalizePhone(b.phone);
    const wrong = badRequest('Code incorrect ou expiré');
    if (!phone) throw wrong;
    const otp = await prisma.patientOtp.findFirst({
      where: { usedAt: null, expiresAt: { gt: new Date() }, account: { phone, active: true } },
      include: { account: true }, orderBy: { createdAt: 'desc' },
    });
    if (!otp) throw wrong;
    if (!same(otp.codeHash, hash(b.code))) {
      const attempts = otp.attempts + 1;
      await prisma.patientOtp.update({ where: { id: otp.id }, data: { attempts, ...(attempts >= OTP_MAX_ATTEMPTS ? { usedAt: new Date() } : {}) } });
      await portalAudit(req, otp.account.clinicId, otp.accountId, 'PORTAL_LOGIN_FAILED', { attempts });
      throw attempts >= OTP_MAX_ATTEMPTS ? badRequest('Trop d’essais : demandez un nouveau code') : wrong;
    }
    const a = otp.account;
    await prisma.patientOtp.update({ where: { id: otp.id }, data: { usedAt: new Date() } });
    await prisma.patientAccount.update({ where: { id: a.id }, data: { lastLoginAt: new Date() } });
    await portalAudit(req, a.clinicId, a.id, 'PORTAL_LOGIN');
    const token = app.jwt.sign({ kind: 'patient', sub: a.id, patientId: a.patientId, clinicId: a.clinicId } as never, { expiresIn: env.PATIENT_TOKEN_TTL });
    return { token, locale: a.locale };
  });

  app.patch('/portal/me', { preHandler: [app.authenticatePatient] }, async (req) => {
    const a = await account(req);
    const b = parse(z.object({ locale: z.enum(['fr', 'ht']).optional(), reminderChannel: z.enum(['SMS', 'WHATSAPP', 'AUCUN']).optional() }), req.body);
    if (b.locale) await prisma.patientAccount.update({ where: { id: a.id }, data: { locale: b.locale } });
    // La langue choisie sur le portail est aussi celle des rappels
    const p = await prisma.patient.update({ where: { id: a.patientId }, data: { lang: b.locale, reminderChannel: b.reminderChannel }, select: { lang: true, reminderChannel: true } });
    if (b.reminderChannel) await portalAudit(req, a.clinicId, a.id, 'PORTAL_REMINDERS', { channel: b.reminderChannel });
    return { locale: b.locale ?? a.locale, reminderChannel: p.reminderChannel };
  });

  app.get('/portal/overview', { preHandler: [app.authenticatePatient] }, async (req) => {
    const a = await account(req);
    const [patient, clinic] = await Promise.all([
      prisma.patient.findUniqueOrThrow({ where: { id: a.patientId }, select: { firstName: true, lastName: true, reminderChannel: true } }),
      prisma.clinic.findUniqueOrThrow({ where: { id: a.clinicId }, select: { name: true, phone: true, address: true, timezone: true, currency: true } }),
    ]);
    const dossiers = await prisma.dossier.findMany({ where: { clinicId: a.clinicId, status: 'ACTIF', OR: [{ womanId: a.patientId }, { partnerId: a.patientId }] }, select: { id: true } });
    const ids = dossiers.map((d) => d.id);
    const [appointments, cycle, consents, invoices] = await Promise.all([
      prisma.appointment.findMany({ where: { dossierId: { in: ids }, startsAt: { gte: new Date(Date.now() - 2 * 3600e3) }, status: { in: ['PREVU', 'EN_COURS'] } }, orderBy: { startsAt: 'asc' }, take: 10, select: { id: true, type: true, startsAt: true, endsAt: true, room: true } }),
      prisma.cycle.findFirst({ where: { dossierId: { in: ids }, closedAt: null }, orderBy: { startedAt: 'desc' }, select: { technique: true, stage: true, startedAt: true, triggerAt: true, triggerDrug: true, opuAt: true, transferAt: true, transferDetails: true } }),
      prisma.consent.findMany({ where: { dossierId: { in: ids }, status: { in: ['A_RECUEILLIR', 'ENVOYE'] } }, orderBy: { dueAt: 'asc' }, select: { id: true, type: true, dueAt: true, notBefore: true } }),
      prisma.invoice.findMany({ where: { dossierId: { in: ids }, status: { in: ['EMISE', 'PARTIELLE', 'PAYEE'] } }, orderBy: { issuedAt: 'desc' }, take: 20, include: { lines: true, payments: true } }),
    ]);
    await portalAudit(req, a.clinicId, a.id, 'PORTAL_VIEW');
    return {
      patient, clinic, locale: a.locale,
      appointments,
      journey: cycle && { technique: cycle.technique, stage: cycle.stage, startedAt: cycle.startedAt, triggerAt: cycle.triggerAt, triggerDrug: cycle.triggerDrug, opuAt: cycle.opuAt, transferAt: cycle.transferAt, hcgDueAt: hcgDueDate(cycle) },
      consents,
      invoices: invoices.map((i) => {
        const total = i.lines.reduce((s, l) => s + l.qty * money(l.unitPrice), 0);
        const paid = i.payments.reduce((s, p) => s + money(p.amount), 0);
        return { id: i.id, number: i.number, issuedAt: i.issuedAt, currency: i.currency, status: i.status, total: round2(total), paid: round2(paid), balance: round2(total - paid), lines: i.lines.map((l) => ({ label: l.label, labelHt: l.labelHt, qty: l.qty, unitPrice: money(l.unitPrice) })) };
      }),
    };
  });
}
