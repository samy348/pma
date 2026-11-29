import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, notFound, parse } from '../lib/errors.js';
import { nextNumber } from '../lib/numbering.js';

const dossierOf = async (clinicId: string, id: string) => {
  const d = await prisma.dossier.findFirst({ where: { id, clinicId } });
  if (!d) throw notFound('Dossier');
  return d;
};

// ───────────── Cryobanque ─────────────
export async function cryoRoutes(app: FastifyInstance) {
  app.get('/tanks', guard(app, R.labo), async (req) => {
    const tanks = await prisma.tank.findMany({ where: { clinicId: req.user.clinicId }, include: { readings: { orderBy: { at: 'desc' }, take: 1 }, _count: { select: { straws: { where: { status: 'STOCKEE' } } } } }, orderBy: { code: 'asc' } });
    return tanks.map((t) => {
      const r = t.readings[0];
      return { ...t, readings: undefined, used: t._count.straws, last: r ?? null, alert: r ? r.ln2Pct < 30 || Number(r.tempC) > -150 : true };
    });
  });

  /** Relevé manuel ou capteur connecté (température, niveau d'azote). */
  app.post('/tanks/:id/readings', guard(app, R.laboEcriture), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ tempC: z.number().min(-200).max(30), ln2Pct: z.number().int().min(0).max(100) }), req.body);
    if (!(await prisma.tank.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Cuve');
    const r = await prisma.tankReading.create({ data: { tankId: id, ...b } });
    return reply.code(201).send({ ...r, alert: b.ln2Pct < 30 || b.tempC > -150 });
  });

  app.get('/straws', guard(app, R.labo), async (req) => {
    const f = parse(z.object({ q: z.string().optional(), dossierId: z.string().optional(), tankId: z.string().optional(), status: z.enum(['STOCKEE', 'DECONGELEE', 'DETRUITE', 'TRANSFEREE']).optional() }), req.query);
    return prisma.straw.findMany({
      where: { clinicId: req.user.clinicId, status: f.status ?? 'STOCKEE', dossierId: f.dossierId, tankId: f.tankId, ...(f.q ? { OR: [{ code: { contains: f.q, mode: 'insensitive' } }, { dossier: { woman: { lastName: { contains: f.q, mode: 'insensitive' } } } }] } : {}) },
      include: { tank: { select: { code: true, name: true } }, dossier: { select: { number: true, woman: { select: { firstName: true, lastName: true } } } } },
      orderBy: { frozenAt: 'desc' }, take: 200,
    });
  });

  app.post('/straws', guard(app, R.laboEcriture), async (req, reply) => {
    const b = parse(z.object({ code: z.string().min(3), dossierId: z.string(), type: z.enum(['EMBRYON', 'OVOCYTE', 'SPERME', 'TISSU']), detail: z.string().optional(), frozenAt: z.coerce.date(), tankId: z.string(), canister: z.string(), cane: z.string(), position: z.number().int().min(1) }), req.body);
    await dossierOf(req.user.clinicId, b.dossierId);
    const tank = await prisma.tank.findFirst({ where: { id: b.tankId, clinicId: req.user.clinicId } });
    if (!tank) throw notFound('Cuve');
    if (tank.status === 'HORS_SERVICE') throw badRequest('Cuve hors service');
    const taken = await prisma.straw.findFirst({ where: { tankId: b.tankId, canister: b.canister, cane: b.cane, position: b.position, status: 'STOCKEE' } });
    if (taken) throw conflict(`Emplacement occupé par ${taken.code}`);
    try {
      const s = await prisma.straw.create({ data: { ...b, clinicId: req.user.clinicId } });
      await audit(req, 'CREATE', 'Straw', s.id, { code: s.code, tank: tank.code });
      return reply.code(201).send(s);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw conflict('Code de paillette déjà utilisé');
      throw e;
    }
  });

  /** Sortie de paillette : exige un contrôle témoin concordant réalisé dans les 30 dernières minutes. */
  app.post('/straws/:id/release', guard(app, R.laboEcriture), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ status: z.enum(['DECONGELEE', 'DETRUITE', 'TRANSFEREE']), witnessEventId: z.string() }), req.body);
    const s = await prisma.straw.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!s) throw notFound('Paillette');
    if (s.status !== 'STOCKEE') throw conflict('Paillette déjà sortie');
    const w = await prisma.witnessEvent.findFirst({ where: { id: b.witnessEventId, clinicId: req.user.clinicId } });
    if (!w || !w.ok || !w.scanned.includes(s.code) || Date.now() - w.at.getTime() > 30 * 60_000) throw badRequest('Contrôle témoin concordant et récent (< 30 min) requis pour cette paillette');
    const u = await prisma.straw.update({ where: { id }, data: { status: b.status } });
    await audit(req, 'RELEASE', 'Straw', id, { status: b.status, witness: w.id });
    return u;
  });
}

// ───────────── Témoin électronique ─────────────
export async function witnessRoutes(app: FastifyInstance) {
  app.get('/witness', guard(app, R.labo), async (req) => {
    const { onlyDiscord } = parse(z.object({ onlyDiscord: z.coerce.boolean().optional() }), req.query);
    return prisma.witnessEvent.findMany({ where: { clinicId: req.user.clinicId, ...(onlyDiscord ? { ok: false } : {}) }, include: { operator: { select: { name: true } }, witness: { select: { name: true } } }, orderBy: { at: 'desc' }, take: 200 });
  });

  /** Concordance calculée par le serveur : chaque identifiant attendu doit avoir été scanné. */
  app.post('/witness', guard(app, R.soignants), async (req, reply) => {
    const b = parse(z.object({ step: z.string().min(2), detail: z.string().optional(), expected: z.array(z.string().min(1)).min(1), scanned: z.array(z.string()), witnessId: z.string().optional() }), req.body);
    if (b.witnessId) {
      if (b.witnessId === req.user.sub) throw badRequest("Le témoin doit être une autre personne que l'opérateur");
      if (!(await prisma.user.findFirst({ where: { id: b.witnessId, clinicId: req.user.clinicId, active: true } }))) throw notFound('Témoin');
    }
    const ok = b.expected.every((e) => b.scanned.includes(e)) && b.scanned.every((s) => b.expected.includes(s));
    const w = await prisma.witnessEvent.create({ data: { ...b, ok, clinicId: req.user.clinicId, operatorId: req.user.sub } });
    return reply.code(201).send(w);
  });
}

// ───────────── Consentements ─────────────
export async function consentRoutes(app: FastifyInstance) {
  app.get('/consents', guard(app, R.tous), async (req) => {
    const { due } = parse(z.object({ due: z.coerce.number().int().optional() }), req.query);
    const limit = due !== undefined ? new Date(Date.now() + due * 86_400_000) : undefined;
    return prisma.consent.findMany({
      where: { clinicId: req.user.clinicId, status: { in: ['A_RECUEILLIR', 'ENVOYE', 'EXPIRE'] }, ...(limit ? { dueAt: { lte: limit } } : {}) },
      include: { dossier: { select: { number: true, woman: { select: { firstName: true, lastName: true } }, partner: { select: { firstName: true, lastName: true } } } } },
      orderBy: { dueAt: 'asc' },
    });
  });

  app.post('/dossiers/:id/consents', guard(app, R.tous), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ type: z.enum(['PRISE_EN_CHARGE', 'ICSI', 'CONSERVATION', 'DEVENIR_EMBRYONS', 'DON']), dueAt: z.coerce.date().optional() }), req.body);
    const d = await dossierOf(req.user.clinicId, id);
    const c = await prisma.consent.create({ data: { ...b, clinicId: d.clinicId, dossierId: d.id } });
    await audit(req, 'CREATE', 'Consent', c.id, b);
    return reply.code(201).send(c);
  });

  app.post('/consents/:id/sign', guard(app, R.tous), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ signers: z.array(z.string().min(2)).min(1), choice: z.string().optional() }), req.body);
    const c = await prisma.consent.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { dossier: true } });
    if (!c) throw notFound('Consentement');
    if (c.status === 'SIGNE') throw conflict('Déjà signé');
    const needed = c.dossier.partnerId ? 2 : 1;
    if (b.signers.length < needed) throw badRequest(`${needed} signataire(s) requis pour ce dossier`);
    const u = await prisma.$transaction(async (tx) => {
      const signed = await tx.consent.update({ where: { id }, data: { status: 'SIGNE', signers: b.signers, choice: b.choice, signedAt: new Date() } });
      // Conservation : renouvellement annuel automatiquement planifié
      if (c.type === 'CONSERVATION') await tx.consent.create({ data: { clinicId: c.clinicId, dossierId: c.dossierId, type: 'CONSERVATION', dueAt: new Date(Date.now() + 365 * 86_400_000) } });
      await audit(req, 'SIGN', 'Consent', id, { signers: b.signers.length, choice: b.choice }, tx);
      return signed;
    });
    return u;
  });
}

// ───────────── Agenda ─────────────
export async function appointmentRoutes(app: FastifyInstance) {
  app.get('/appointments', guard(app, R.tous), async (req) => {
    const { day } = parse(z.object({ day: z.coerce.date().optional() }), req.query);
    const start = day ? new Date(day) : new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + 86_400_000);
    return prisma.appointment.findMany({ where: { clinicId: req.user.clinicId, startsAt: { gte: start, lt: end } }, include: { dossier: { select: { id: true, number: true, woman: { select: { firstName: true, lastName: true } } } }, staff: { select: { name: true } } }, orderBy: { startsAt: 'asc' } });
  });

  app.post('/appointments', guard(app, R.accueil), async (req, reply) => {
    const b = parse(z.object({ dossierId: z.string().optional(), type: z.enum(['CONSULTATION', 'ECHO', 'PONCTION', 'TRANSFERT', 'IIU', 'STAFF', 'AUTRE']), startsAt: z.coerce.date(), endsAt: z.coerce.date(), room: z.string().min(1), staffId: z.string().optional(), note: z.string().optional() }).refine((x) => x.endsAt > x.startsAt, { message: 'La fin doit suivre le début', path: ['endsAt'] }), req.body);
    if (b.dossierId) await dossierOf(req.user.clinicId, b.dossierId);
    const overlap = await prisma.appointment.findFirst({ where: { clinicId: req.user.clinicId, room: b.room, status: { notIn: ['ANNULE'] }, startsAt: { lt: b.endsAt }, endsAt: { gt: b.startsAt } } });
    if (overlap) throw conflict(`Salle « ${b.room} » déjà occupée sur ce créneau`);
    const a = await prisma.appointment.create({ data: { ...b, clinicId: req.user.clinicId } });
    await audit(req, 'CREATE', 'Appointment', a.id);
    return reply.code(201).send(a);
  });

  app.patch('/appointments/:id', guard(app, R.tous), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ status: z.enum(['PREVU', 'EN_COURS', 'TERMINE', 'ANNULE', 'ABSENT']) }), req.body);
    if (!(await prisma.appointment.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Rendez-vous');
    const a = await prisma.appointment.update({ where: { id }, data: b });
    await audit(req, 'UPDATE', 'Appointment', id, b);
    return a;
  });
}

// ───────────── Facturation (HTG / USD, paiement mobile) ─────────────
const money = (n: Prisma.Decimal | number) => Number(n);
async function invoiceTotals(invoiceId: string) {
  const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { lines: true, payments: true } });
  const total = inv.lines.reduce((a, l) => a + l.qty * money(l.unitPrice), 0);
  const paid = inv.payments.reduce((a, p) => a + money(p.amount), 0);
  return { ...inv, total: Math.round(total * 100) / 100, paid: Math.round(paid * 100) / 100, balance: Math.round((total - paid) * 100) / 100 };
}

export async function billingRoutes(app: FastifyInstance) {
  app.get('/invoices', guard(app, R.facturation), async (req) => {
    const { dossierId } = parse(z.object({ dossierId: z.string().optional() }), req.query);
    const list = await prisma.invoice.findMany({ where: { clinicId: req.user.clinicId, dossierId }, select: { id: true }, orderBy: { createdAt: 'desc' }, take: 100 });
    return Promise.all(list.map((i) => invoiceTotals(i.id)));
  });

  app.post('/dossiers/:id/invoices', guard(app, R.facturation), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ currency: z.enum(['HTG', 'USD']).optional(), lines: z.array(z.object({ code: z.string().optional(), label: z.string().min(2), qty: z.number().int().min(1).default(1), unitPrice: z.number().min(0) })).min(1) }), req.body);
    const d = await dossierOf(req.user.clinicId, id);
    const clinic = await prisma.clinic.findUniqueOrThrow({ where: { id: d.clinicId } });
    const inv = await prisma.invoice.create({ data: { clinicId: d.clinicId, dossierId: d.id, currency: b.currency ?? clinic.currency, lines: { create: b.lines } } });
    await audit(req, 'CREATE', 'Invoice', inv.id);
    return reply.code(201).send(await invoiceTotals(inv.id));
  });

  app.get('/invoices/:id', guard(app, R.facturation), async (req) => {
    const { id } = req.params as { id: string };
    if (!(await prisma.invoice.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Facture');
    return invoiceTotals(id);
  });

  /** Émission : numéro définitif sans trou, facture figée. */
  app.post('/invoices/:id/issue', guard(app, R.facturation), async (req) => {
    const { id } = req.params as { id: string };
    const inv = await prisma.invoice.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!inv) throw notFound('Facture');
    if (inv.status !== 'BROUILLON') throw conflict('Facture déjà émise');
    await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, inv.clinicId, 'FAC', 5);
      await tx.invoice.update({ where: { id }, data: { number, status: 'EMISE', issuedAt: new Date() } });
      await audit(req, 'ISSUE', 'Invoice', id, { number }, tx);
    });
    return invoiceTotals(id);
  });

  app.post('/invoices/:id/payments', guard(app, R.facturation), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ amount: z.number().positive(), method: z.enum(['ESPECES', 'MOBILE_MONEY', 'CARTE', 'VIREMENT', 'CHEQUE', 'ASSURANCE']), provider: z.string().optional(), reference: z.string().optional() }).refine((p) => p.method !== 'MOBILE_MONEY' || (p.provider && p.reference), { message: 'Opérateur (MonCash, Natcash…) et référence de transaction requis', path: ['reference'] }), req.body);
    const inv = await prisma.invoice.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!inv) throw notFound('Facture');
    if (!['EMISE', 'PARTIELLE'].includes(inv.status)) throw badRequest('Paiement possible uniquement sur une facture émise');
    const before = await invoiceTotals(id);
    if (b.amount > before.balance + 0.001) throw badRequest(`Montant supérieur au reste dû (${before.balance} ${inv.currency})`);
    await prisma.$transaction(async (tx) => {
      await tx.payment.create({ data: { invoiceId: id, ...b } });
      await tx.invoice.update({ where: { id }, data: { status: before.balance - b.amount <= 0.001 ? 'PAYEE' : 'PARTIELLE' } });
      await audit(req, 'PAYMENT', 'Invoice', id, { amount: b.amount, method: b.method }, tx);
    });
    return reply.code(201).send(await invoiceTotals(id));
  });
}

// ───────────── Audit & tableau de bord ─────────────
export async function adminRoutes(app: FastifyInstance) {
  app.get('/audit', guard(app, R.direction), async (req) => {
    const f = parse(z.object({ entity: z.string().optional(), entityId: z.string().optional(), userId: z.string().optional() }), req.query);
    const rows = await prisma.auditLog.findMany({ where: { clinicId: req.user.clinicId, ...f }, orderBy: { at: 'desc' }, take: 500 });
    return rows.map((r) => ({ ...r, id: r.id.toString() }));
  });

  app.get('/dashboard', guard(app, R.tous), async (req) => {
    const clinicId = req.user.clinicId;
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const [byStage, appts, consentsDue, discord, tanks] = await Promise.all([
      prisma.cycle.groupBy({ by: ['stage'], where: { clinicId, closedAt: null }, _count: true }),
      prisma.appointment.groupBy({ by: ['type'], where: { clinicId, startsAt: { gte: dayStart, lt: dayEnd }, status: { not: 'ANNULE' } }, _count: true }),
      prisma.consent.count({ where: { clinicId, status: { in: ['A_RECUEILLIR', 'EXPIRE'] }, OR: [{ dueAt: null }, { dueAt: { lte: new Date(Date.now() + 30 * 86_400_000) } }] } }),
      prisma.witnessEvent.count({ where: { clinicId, ok: false, at: { gte: dayStart } } }),
      prisma.tank.findMany({ where: { clinicId, status: 'ACTIVE' }, include: { readings: { orderBy: { at: 'desc' }, take: 1 } } }),
    ]);
    return {
      cyclesByStage: Object.fromEntries(byStage.map((s) => [s.stage, s._count])),
      today: Object.fromEntries(appts.map((a) => [a.type, a._count])),
      consentsDue, witnessDiscordancesToday: discord,
      tankAlerts: tanks.filter((t) => !t.readings[0] || t.readings[0].ln2Pct < 30).map((t) => ({ code: t.code, name: t.name, ln2Pct: t.readings[0]?.ln2Pct ?? null })),
    };
  });
}

