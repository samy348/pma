import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, notFound, parse } from '../lib/errors.js';
import { nextNumber } from '../lib/numbering.js';
import { clinicTz, dayRange, localYmd } from '../lib/time.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../env.js';

const dossierOf = async (clinicId: string, id: string) => {
  const d = await prisma.dossier.findFirst({ where: { id, clinicId } });
  if (!d) throw notFound('Dossier');
  return d;
};

// ───────────── Agenda ─────────────
const actType = z.enum(['CONSULTATION', 'ECHO', 'PONCTION', 'TRANSFERT', 'IIU', 'STAFF', 'AUTRE']);
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format attendu : AAAA-MM-JJ');

async function roomOverlap(clinicId: string, room: string, startsAt: Date, endsAt: Date, exceptId?: string) {
  return prisma.appointment.findFirst({ where: { clinicId, room, status: { notIn: ['ANNULE'] }, startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
}

export async function appointmentRoutes(app: FastifyInstance) {
  /** Rendez-vous d'une journée (fuseau de la clinique). ?day=AAAA-MM-JJ */
  app.get('/appointments', guard(app, R.tous), async (req) => {
    const { day } = parse(z.object({ day: ymd.optional() }), req.query);
    const { start, end } = dayRange(await clinicTz(req.user.clinicId), day);
    return prisma.appointment.findMany({ where: { clinicId: req.user.clinicId, startsAt: { gte: start, lt: end } }, include: { dossier: { select: { id: true, number: true, woman: { select: { firstName: true, lastName: true } }, partner: { select: { firstName: true } } } }, staff: { select: { id: true, name: true } } }, orderBy: { startsAt: 'asc' } });
  });

  app.post('/appointments', guard(app, R.accueil), async (req, reply) => {
    const b = parse(z.object({ dossierId: z.string().optional(), type: actType, startsAt: z.coerce.date(), endsAt: z.coerce.date(), room: z.string().min(1), staffId: z.string().optional(), note: z.string().optional() }).refine((x) => x.endsAt > x.startsAt, { message: 'La fin doit suivre le début', path: ['endsAt'] }), req.body);
    if (b.dossierId) await dossierOf(req.user.clinicId, b.dossierId);
    const overlap = await roomOverlap(req.user.clinicId, b.room, b.startsAt, b.endsAt);
    if (overlap) throw conflict(`Salle « ${b.room} » déjà occupée sur ce créneau`);
    const a = await prisma.appointment.create({ data: { ...b, clinicId: req.user.clinicId } });
    await audit(req, 'CREATE', 'Appointment', a.id);
    return reply.code(201).send(a);
  });

  /** Changement de statut (arrivée, absence…) ou déplacement du rendez-vous. */
  app.patch('/appointments/:id', guard(app, R.tous), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ status: z.enum(['PREVU', 'EN_COURS', 'TERMINE', 'ANNULE', 'ABSENT']).optional(), startsAt: z.coerce.date().optional(), endsAt: z.coerce.date().optional(), room: z.string().min(1).optional(), staffId: z.string().nullable().optional(), note: z.string().optional() }), req.body);
    const cur = await prisma.appointment.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!cur) throw notFound('Rendez-vous');
    const moving = b.startsAt || b.endsAt || b.room;
    if (moving) {
      if (!['ACCUEIL', 'COORDINATRICE', 'DIRECTION', 'MEDECIN', 'ADMIN'].includes(req.user.role)) throw badRequest('Déplacement réservé à l’accueil et à la coordination');
      const startsAt = b.startsAt ?? cur.startsAt, endsAt = b.endsAt ?? cur.endsAt, room = b.room ?? cur.room;
      if (endsAt <= startsAt) throw badRequest('La fin doit suivre le début');
      const overlap = await roomOverlap(req.user.clinicId, room, startsAt, endsAt, id);
      if (overlap) throw conflict(`Salle « ${room} » déjà occupée sur ce créneau`);
    }
    const a = await prisma.appointment.update({ where: { id }, data: b });
    await audit(req, 'UPDATE', 'Appointment', id, b);
    return a;
  });
}

// ───────────── Facturation (HTG / USD, paiement mobile) ─────────────
const money = (n: Prisma.Decimal | number) => Number(n);
const round2 = (n: number) => Math.round(n * 100) / 100;
async function invoiceTotals(invoiceId: string) {
  const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { lines: true, payments: { orderBy: { paidAt: 'asc' } }, dossier: { select: { id: true, number: true, woman: { select: { firstName: true, lastName: true } }, partner: { select: { firstName: true, lastName: true } } } } } });
  const total = inv.lines.reduce((a, l) => a + l.qty * money(l.unitPrice), 0);
  const paid = inv.payments.reduce((a, p) => a + money(p.amount), 0);
  return { ...inv, total: round2(total), paid: round2(paid), balance: inv.status === 'ANNULEE' ? 0 : round2(total - paid) };
}
const lineSchema = z.object({ code: z.string().optional(), label: z.string().min(2), labelHt: z.string().max(200).optional(), qty: z.number().int().min(1).default(1), unitPrice: z.number().min(0) });

export async function billingRoutes(app: FastifyInstance) {
  // ── Grille tarifaire ──
  app.get('/tariffs', guard(app, R.tous), async (req) => {
    const { all } = parse(z.object({ all: z.coerce.boolean().optional() }), req.query);
    return prisma.tariff.findMany({ where: { clinicId: req.user.clinicId, ...(all ? {} : { active: true }) }, orderBy: [{ category: 'asc' }, { label: 'asc' }] });
  });
  const tariffBody = z.object({ code: z.string().min(1).max(20), label: z.string().min(2), labelHt: z.string().max(200).optional(), category: z.string().default('Autre'), price: z.number().min(0), currency: z.enum(['HTG', 'USD']), active: z.boolean().optional() });
  app.post('/tariffs', guard(app, R.direction), async (req, reply) => {
    const b = parse(tariffBody, req.body);
    const t = await prisma.tariff.create({ data: { ...b, clinicId: req.user.clinicId } });
    await audit(req, 'CREATE', 'Tariff', t.id, b);
    return reply.code(201).send(t);
  });
  app.patch('/tariffs/:id', guard(app, R.direction), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(tariffBody.partial(), req.body);
    if (!(await prisma.tariff.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Tarif');
    const t = await prisma.tariff.update({ where: { id }, data: b });
    await audit(req, 'UPDATE', 'Tariff', id, b);
    return t;
  });

  // ── Factures ──
  app.get('/invoices', guard(app, R.facturation), async (req) => {
    const f = parse(z.object({ dossierId: z.string().optional(), status: z.enum(['BROUILLON', 'EMISE', 'PARTIELLE', 'PAYEE', 'ANNULEE', 'IMPAYEES']).optional() }), req.query);
    const status = f.status === 'IMPAYEES' ? { in: ['EMISE', 'PARTIELLE'] as ('EMISE' | 'PARTIELLE')[] } : f.status;
    const list = await prisma.invoice.findMany({ where: { clinicId: req.user.clinicId, dossierId: f.dossierId, status }, select: { id: true }, orderBy: { createdAt: 'desc' }, take: 100 });
    return Promise.all(list.map((i) => invoiceTotals(i.id)));
  });

  app.post('/dossiers/:id/invoices', guard(app, R.facturation), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ currency: z.enum(['HTG', 'USD']).optional(), lines: z.array(lineSchema).min(1) }), req.body);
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

  /** Modification des lignes : brouillon uniquement. */
  app.put('/invoices/:id/lines', guard(app, R.facturation), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ lines: z.array(lineSchema).min(1) }), req.body);
    const inv = await prisma.invoice.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!inv) throw notFound('Facture');
    if (inv.status !== 'BROUILLON') throw conflict('Facture émise : elle ne peut plus être modifiée');
    await prisma.$transaction([prisma.invoiceLine.deleteMany({ where: { invoiceId: id } }), prisma.invoiceLine.createMany({ data: b.lines.map((l) => ({ ...l, invoiceId: id })) })]);
    await audit(req, 'UPDATE', 'Invoice', id, { lines: b.lines.length });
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

  /** Brouillon : suppression. Facture émise sans paiement : annulation motivée (le numéro reste, rien ne disparaît). */
  app.post('/invoices/:id/cancel', guard(app, R.facturation), async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = parse(z.object({ reason: z.string().min(5, 'Motif d’au moins 5 caractères') }), req.body);
    const inv = await invoiceTotals(id).catch(() => null);
    if (!inv || inv.clinicId !== req.user.clinicId) throw notFound('Facture');
    if (inv.status === 'ANNULEE') throw conflict('Déjà annulée');
    if (inv.paid > 0) throw conflict('Des paiements existent : établir un remboursement avant annulation');
    if (inv.status !== 'BROUILLON' && req.user.role !== 'DIRECTION' && req.user.role !== 'ADMIN') throw badRequest('Annulation d’une facture émise réservée à la direction');
    await prisma.invoice.update({ where: { id }, data: { status: 'ANNULEE', cancelledAt: new Date(), cancelReason: reason } });
    await audit(req, 'CANCEL', 'Invoice', id, { reason });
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

  /** Caisse du jour : encaissements par mode de paiement et par devise (fuseau de la clinique). */
  app.get('/payments/summary', guard(app, R.facturation), async (req) => {
    const { day } = parse(z.object({ day: ymd.optional() }), req.query);
    const { start, end } = dayRange(await clinicTz(req.user.clinicId), day);
    const payments = await prisma.payment.findMany({ where: { paidAt: { gte: start, lt: end }, invoice: { clinicId: req.user.clinicId } }, include: { invoice: { select: { number: true, currency: true, dossier: { select: { woman: { select: { firstName: true, lastName: true } } } } } } }, orderBy: { paidAt: 'asc' } });
    const totals: Record<string, Record<string, number>> = {};
    for (const p of payments) {
      const cur = p.invoice.currency;
      totals[cur] ??= {};
      totals[cur][p.method] = round2((totals[cur][p.method] ?? 0) + money(p.amount));
    }
    const unpaid = await prisma.invoice.count({ where: { clinicId: req.user.clinicId, status: { in: ['EMISE', 'PARTIELLE'] } } });
    return {
      day: day ?? localYmd(new Date(), await clinicTz(req.user.clinicId)), count: payments.length, unpaidInvoices: unpaid,
      totals: Object.fromEntries(Object.entries(totals).map(([cur, byMethod]) => [cur, { ...byMethod, TOTAL: round2(Object.values(byMethod).reduce((a, n) => a + n, 0)) }])),
      payments: payments.map((p) => ({ id: p.id, paidAt: p.paidAt, amount: money(p.amount), method: p.method, provider: p.provider, reference: p.reference, currency: p.invoice.currency, invoice: p.invoice.number, patient: `${p.invoice.dossier.woman.firstName} ${p.invoice.dossier.woman.lastName}` })),
    };
  });
}

// ───────────── État du système ─────────────
const BACKUP_MAX_AGE_H = 26;
export async function backupStatus() {
  const dir = process.env.BACKUP_DIR ?? env.BACKUP_DIR;
  if (!dir) return { status: 'non_configure' as const, message: 'Sauvegardes non configurées sur ce serveur' };
  try {
    const raw = JSON.parse(await readFile(path.join(dir, 'last-backup.json'), 'utf8')) as { at: string; file: string; sizeBytes: number; encryption: string; offsite: string };
    const ageHours = Math.round(((Date.now() - new Date(raw.at).getTime()) / 3_600_000) * 10) / 10;
    return { status: ageHours <= BACKUP_MAX_AGE_H ? ('ok' as const) : ('en_retard' as const), ageHours, ...raw };
  } catch {
    return { status: 'aucune' as const, message: 'Aucune sauvegarde trouvée' };
  }
}

// ───────────── Audit & tableau de bord ─────────────
export async function adminRoutes(app: FastifyInstance) {
  /** État technique : base, version, dernière sauvegarde. */
  app.get('/system/status', guard(app, R.direction), async () => {
    const [{ size }] = await prisma.$queryRaw<{ size: bigint }[]>`SELECT pg_database_size(current_database()) AS size`;
    return { version: env.APP_VERSION, database: { ok: true, sizeBytes: Number(size) }, backup: await backupStatus(), serverTime: new Date().toISOString() };
  });

  app.get('/audit', guard(app, R.direction), async (req) => {
    const f = parse(z.object({ entity: z.string().optional(), entityId: z.string().optional(), userId: z.string().optional() }), req.query);
    const rows = await prisma.auditLog.findMany({ where: { clinicId: req.user.clinicId, ...f }, orderBy: { at: 'desc' }, take: 500 });
    return rows.map((r) => ({ ...r, id: r.id.toString() }));
  });

  /** Synthèse du jour, adaptée au rôle (les montants ne sont renvoyés qu'à l'accueil et à la direction). */
  app.get('/dashboard', guard(app, R.tous), async (req) => {
    const clinicId = req.user.clinicId;
    const tz = await clinicTz(clinicId);
    const { start: dayStart, end: dayEnd } = dayRange(tz);
    const [byStage, appts, consentsDue, discord, tanks, stims, hcgWaiting] = await Promise.all([
      prisma.cycle.groupBy({ by: ['stage'], where: { clinicId, closedAt: null }, _count: true }),
      prisma.appointment.groupBy({ by: ['type'], where: { clinicId, startsAt: { gte: dayStart, lt: dayEnd }, status: { not: 'ANNULE' } }, _count: true }),
      prisma.consent.count({ where: { clinicId, status: { in: ['A_RECUEILLIR', 'EXPIRE'] }, OR: [{ dueAt: null }, { dueAt: { lte: new Date(Date.now() + 30 * 86_400_000) } }] } }),
      prisma.witnessEvent.count({ where: { clinicId, ok: false, at: { gte: dayStart } } }),
      prisma.tank.findMany({ where: { clinicId, status: 'ACTIVE' }, include: { readings: { orderBy: { at: 'desc' }, take: 1 } } }),
      prisma.cycle.findMany({ where: { clinicId, closedAt: null, stage: 'STIMULATION' }, include: { dossier: { select: { id: true, woman: { select: { firstName: true, lastName: true } } } }, scans: { orderBy: { day: 'desc' }, take: 1 } } }),
      prisma.cycle.count({ where: { clinicId, closedAt: null, stage: 'ATTENTE_HCG' } }),
    ]);
    const canSeeMoney = ['ACCUEIL', 'DIRECTION', 'ADMIN'].includes(req.user.role);
    const backup = ['DIRECTION', 'ADMIN'].includes(req.user.role) ? await backupStatus() : null;
    // Événements indésirables graves non déclarés à l'autorité sanitaire dans les 48 h
    const vigilanceOverdue = ['ACCUEIL'].includes(req.user.role) ? 0 : await prisma.adverseEvent.count({ where: { clinicId, severity: 'GRAVE', reportedAt: null, reportDueAt: { lt: new Date() } } });
    let revenueToday: Record<string, number> | null = null;
    let unpaidInvoices: number | null = null;
    if (canSeeMoney) {
      const pays = await prisma.payment.findMany({ where: { paidAt: { gte: dayStart, lt: dayEnd }, invoice: { clinicId } }, include: { invoice: { select: { currency: true } } } });
      revenueToday = {};
      for (const p of pays) revenueToday[p.invoice.currency] = round2((revenueToday[p.invoice.currency] ?? 0) + money(p.amount));
      unpaidInvoices = await prisma.invoice.count({ where: { clinicId, status: { in: ['EMISE', 'PARTIELLE'] } } });
    }
    return {
      day: localYmd(new Date(), tz),
      cyclesByStage: Object.fromEntries(byStage.map((s) => [s.stage, s._count])),
      activeCycles: byStage.reduce((a, s) => a + s._count, 0),
      today: Object.fromEntries(appts.map((a) => [a.type, a._count])),
      consentsDue, witnessDiscordancesToday: discord, hcgWaiting,
      tankAlerts: tanks.filter((t) => !t.readings[0] || t.readings[0].ln2Pct < 30).map((t) => ({ code: t.code, name: t.name, ln2Pct: t.readings[0]?.ln2Pct ?? null })),
      stimulations: stims.map((c) => ({ cycleId: c.id, dossierId: c.dossier.id, patient: `${c.dossier.woman.firstName} ${c.dossier.woman.lastName}`, technique: c.technique, day: c.scans[0]?.day ?? null, e2: c.scans[0]?.e2 ?? null, follicles17: c.scans[0] ? [...c.scans[0].right, ...c.scans[0].left].filter((d) => d >= 17).length : 0 })),
      revenueToday, unpaidInvoices, backup, vigilanceOverdue,
    };
  });
}
