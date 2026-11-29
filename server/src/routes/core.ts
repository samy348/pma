import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { HttpError, conflict, notFound, parse } from '../lib/errors.js';
import { nextNumber } from '../lib/numbering.js';
import { ageAt } from '../domain/clinical.js';

const password = z.string().min(10, 'Au moins 10 caractères');
const date = z.coerce.date();

// ───────────── Auth ─────────────
export async function authRoutes(app: FastifyInstance) {
  app.post('/auth/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const { email, password: pwd } = parse(z.object({ email: z.string().email(), password: z.string() }), req.body);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    // Message identique que l'email existe ou non (pas d'énumération de comptes)
    if (!user || !user.active || !(await bcrypt.compare(pwd, user.passwordHash))) throw new HttpError(401, 'Email ou mot de passe incorrect');
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const token = app.jwt.sign({ sub: user.id, clinicId: user.clinicId, role: user.role, name: user.name });
    await prisma.auditLog.create({ data: { clinicId: user.clinicId, userId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, ip: req.ip } });
    return { token, user: { id: user.id, name: user.name, role: user.role, clinicId: user.clinicId } };
  });

  app.get('/auth/me', { preHandler: [app.authenticate] }, async (req) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: req.user.sub }, include: { clinic: true } });
    return { id: u.id, name: u.name, email: u.email, role: u.role, locale: u.locale, clinic: { id: u.clinic.id, name: u.clinic.name, currency: u.clinic.currency, timezone: u.clinic.timezone, locale: u.clinic.locale } };
  });

  /** Préférences de l'utilisateur connecté (langue de l'interface). */
  app.patch('/auth/me', { preHandler: [app.authenticate] }, async (req) => {
    const b = parse(z.object({ locale: z.enum(['fr', 'ht']) }), req.body);
    await prisma.user.update({ where: { id: req.user.sub }, data: { locale: b.locale } });
    return { locale: b.locale };
  });

  app.post('/auth/password', { preHandler: [app.authenticate] }, async (req) => {
    const b = parse(z.object({ current: z.string(), next: password }), req.body);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: req.user.sub } });
    if (!(await bcrypt.compare(b.current, u.passwordHash))) throw new HttpError(400, 'Mot de passe actuel incorrect');
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(b.next, 12) } });
    await audit(req, 'PASSWORD_CHANGE', 'User', u.id);
    return { ok: true };
  });
}

// ───────────── Utilisateurs (administration) ─────────────
export async function userRoutes(app: FastifyInstance) {
  const admin = guard(app, []); // ADMIN uniquement
  const roles = z.enum(['ADMIN', 'MEDECIN', 'EMBRYOLOGISTE', 'COORDINATRICE', 'ACCUEIL', 'DIRECTION']);

  app.get('/users', guard(app, R.tous), async (req) =>
    prisma.user.findMany({ where: { clinicId: req.user.clinicId }, select: { id: true, name: true, email: true, role: true, active: true, lastLoginAt: true }, orderBy: { name: 'asc' } }));

  app.post('/users', admin, async (req, reply) => {
    const b = parse(z.object({ email: z.string().email(), name: z.string().min(2), role: roles, password }), req.body);
    if (await prisma.user.findUnique({ where: { email: b.email.toLowerCase() } })) throw conflict('Cet email est déjà utilisé');
    const u = await prisma.user.create({ data: { clinicId: req.user.clinicId, email: b.email.toLowerCase(), name: b.name, role: b.role, passwordHash: await bcrypt.hash(b.password, 12) } });
    await audit(req, 'CREATE', 'User', u.id, { role: u.role });
    return reply.code(201).send({ id: u.id, name: u.name, email: u.email, role: u.role });
  });

  app.patch('/users/:id', admin, async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ role: roles.optional(), active: z.boolean().optional(), name: z.string().min(2).optional() }), req.body);
    const u = await prisma.user.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!u) throw notFound('Utilisateur');
    const updated = await prisma.user.update({ where: { id }, data: b, select: { id: true, name: true, role: true, active: true } });
    await audit(req, 'UPDATE', 'User', id, b);
    return updated;
  });
}

// ───────────── Patients ─────────────
const patientBody = z.object({
  firstName: z.string().min(1), lastName: z.string().min(1), birthDate: date, sex: z.enum(['F', 'M']),
  bloodGroup: z.string().max(4).optional(), phone: z.string().max(30).optional(), email: z.string().email().optional(),
  idDocType: z.string().max(20).optional(), idDocNo: z.string().max(40).optional(), address: z.string().max(300).optional(),
});

export async function patientRoutes(app: FastifyInstance) {
  app.get('/patients', guard(app, R.tous), async (req) => {
    const { q } = parse(z.object({ q: z.string().optional() }), req.query);
    return prisma.patient.findMany({
      where: { clinicId: req.user.clinicId, ...(q ? { OR: [{ lastName: { contains: q, mode: 'insensitive' } }, { firstName: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }, { idDocNo: { contains: q } }] } : {}) },
      orderBy: { lastName: 'asc' }, take: 50,
    });
  });

  app.post('/patients', guard(app, R.accueil), async (req, reply) => {
    const b = parse(patientBody, req.body);
    const p = await prisma.patient.create({ data: { ...b, clinicId: req.user.clinicId } });
    await audit(req, 'CREATE', 'Patient', p.id);
    return reply.code(201).send(p);
  });

  app.get('/patients/:id', guard(app, R.tous), async (req) => {
    const { id } = req.params as { id: string };
    const p = await prisma.patient.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { asWoman: { select: { id: true, number: true, status: true } }, asPartner: { select: { id: true, number: true, status: true } } } });
    if (!p) throw notFound('Patient');
    await audit(req, 'READ', 'Patient', id);
    return { ...p, age: ageAt(p.birthDate) };
  });

  app.patch('/patients/:id', guard(app, R.accueil), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(patientBody.partial(), req.body);
    if (!(await prisma.patient.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Patient');
    const p = await prisma.patient.update({ where: { id }, data: b });
    await audit(req, 'UPDATE', 'Patient', id, Object.keys(b));
    return p;
  });
}

// ───────────── Dossiers ─────────────
export async function dossierRoutes(app: FastifyInstance) {
  const create = z.object({
    projectType: z.enum(['COUPLE', 'COUPLE_FEMMES', 'FEMME_SEULE', 'PRESERVATION']),
    woman: z.union([z.object({ id: z.string() }), patientBody.extend({ sex: z.literal('F').default('F') })]),
    partner: z.union([z.object({ id: z.string() }), patientBody]).optional(),
    referentId: z.string().optional(), indication: z.string().optional(),
    amh: z.number().min(0).max(30).optional(), cfa: z.number().int().min(0).max(100).optional(), bmi: z.number().min(10).max(70).optional(),
  }).superRefine((d, ctx) => {
    const needsPartner = d.projectType === 'COUPLE' || d.projectType === 'COUPLE_FEMMES';
    if (needsPartner && !d.partner) ctx.addIssue({ code: 'custom', path: ['partner'], message: 'Conjoint(e) requis(e) pour ce type de projet' });
    if (!needsPartner && d.partner) ctx.addIssue({ code: 'custom', path: ['partner'], message: 'Pas de conjoint(e) pour ce type de projet' });
  });

  app.get('/dossiers', guard(app, R.tous), async (req) => {
    const f = parse(z.object({ q: z.string().optional(), status: z.enum(['ACTIF', 'CLOS']).optional(), stage: z.string().optional() }), req.query);
    const rows = await prisma.dossier.findMany({
      where: {
        clinicId: req.user.clinicId, status: f.status ?? 'ACTIF',
        ...(f.q ? { OR: [{ number: { contains: f.q, mode: 'insensitive' } }, { woman: { lastName: { contains: f.q, mode: 'insensitive' } } }, { partner: { lastName: { contains: f.q, mode: 'insensitive' } } }] } : {}),
        ...(f.stage ? { cycles: { some: { stage: f.stage as never, closedAt: null } } } : {}),
      },
      include: { woman: true, partner: true, referent: { select: { id: true, name: true } }, cycles: { orderBy: { attempt: 'desc' }, take: 1 }, consents: { where: { status: { in: ['A_RECUEILLIR', 'EXPIRE'] } }, select: { type: true, status: true } } },
      orderBy: { updatedAt: 'desc' }, take: 200,
    });
    return rows.map((d) => ({ ...d, currentCycle: d.cycles[0] ?? null, cycles: undefined, alerts: d.consents.length ? ['Consentement à recueillir'] : [] }));
  });

  app.post('/dossiers', guard(app, R.accueil), async (req, reply) => {
    const b = parse(create, req.body);
    const clinicId = req.user.clinicId;
    const d = await prisma.$transaction(async (tx) => {
      const resolve = async (p: { id: string } | z.infer<typeof patientBody>) => {
        if ('id' in p) {
          const found = await tx.patient.findFirst({ where: { id: p.id, clinicId } });
          if (!found) throw notFound('Patient');
          return found.id;
        }
        return (await tx.patient.create({ data: { ...p, clinicId } })).id;
      };
      const womanId = await resolve(b.woman);
      const partnerId = b.partner ? await resolve(b.partner) : null;
      const number = await nextNumber(tx, clinicId, 'AMP');
      const created = await tx.dossier.create({ data: { clinicId, number, projectType: b.projectType, womanId, partnerId, referentId: b.referentId, indication: b.indication, amh: b.amh, cfa: b.cfa, bmi: b.bmi } });
      await tx.consent.create({ data: { clinicId, dossierId: created.id, type: 'PRISE_EN_CHARGE' } });
      await audit(req, 'CREATE', 'Dossier', created.id, { number }, tx);
      return created;
    });
    return reply.code(201).send(d);
  });

  app.get('/dossiers/:id', guard(app, R.tous), async (req) => {
    const { id } = req.params as { id: string };
    const d = await prisma.dossier.findFirst({
      where: { id, clinicId: req.user.clinicId },
      include: {
        woman: true, partner: true, referent: { select: { id: true, name: true } },
        cycles: { orderBy: { attempt: 'desc' } },
        consultations: { orderBy: { at: 'desc' }, take: 20, include: { author: { select: { name: true } }, patient: { select: { firstName: true, lastName: true } } } },
        consents: { orderBy: { createdAt: 'desc' } },
        appointments: { where: { startsAt: { gte: new Date() } }, orderBy: { startsAt: 'asc' }, take: 5 },
      },
    });
    if (!d) throw notFound('Dossier');
    await audit(req, 'READ', 'Dossier', id);
    return { ...d, woman: { ...d.woman, age: ageAt(d.woman.birthDate) }, partner: d.partner ? { ...d.partner, age: ageAt(d.partner.birthDate) } : null };
  });

  app.patch('/dossiers/:id', guard(app, R.clinique), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ referentId: z.string().optional(), indication: z.string().optional(), amh: z.number().optional(), cfa: z.number().int().optional(), bmi: z.number().optional(), status: z.enum(['ACTIF', 'CLOS']).optional() }), req.body);
    if (!(await prisma.dossier.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Dossier');
    const d = await prisma.dossier.update({ where: { id }, data: b });
    await audit(req, 'UPDATE', 'Dossier', id, b);
    return d;
  });
}
