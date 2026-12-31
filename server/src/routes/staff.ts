import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, forbidden, notFound, parse } from '../lib/errors.js';
import { ageAt } from '../domain/clinical.js';

// Staff RCP : une décision n'est valable qu'avec un quorum pluridisciplinaire
// (au moins un médecin et un biologiste / embryologiste présents), prise par un médecin.
// À la clôture de la réunion, les décisions sont figées et les cas reportés passent à la réunion suivante.

const DECISIONS = ['POURSUIVRE', 'CHANGER_PROTOCOLE', 'BILAN_COMPLEMENTAIRE', 'TRANSFERT_DEUX_EMBRYONS', 'PGT', 'DON_OVOCYTES', 'DON_SPERME', 'ARRET_PRISE_EN_CHARGE', 'AUTRE'] as const;
type Tx = Prisma.TransactionClient | typeof prisma;

/** Fiche de synthèse d'un dossier, présentée en réunion. */
export async function caseSummary(dossierId: string, db: Tx = prisma) {
  const d = await db.dossier.findUniqueOrThrow({
    where: { id: dossierId },
    include: {
      woman: true, partner: true,
      cycles: { orderBy: { attempt: 'asc' }, include: { embryos: { select: { fate: true, grade: true, day: true } }, pregnancyEchos: { select: { heartbeat: true, embryos: true } } } },
      straws: { where: { status: 'STOCKEE' }, select: { type: true } },
    },
  });
  const sperm = d.partner ? await db.spermAnalysis.findFirst({ where: { dossierId, patientId: d.partner.id }, orderBy: { collectedAt: 'desc' } }) : null;
  const events = await db.adverseEvent.findMany({ where: { dossierId }, select: { number: true, type: true, severity: true } });
  const transfers = d.cycles.filter((c) => c.transferAt);
  const failedTransfers = transfers.filter((c) => c.outcome === 'NEGATIF').length;
  return {
    dossier: { id: d.id, number: d.number, projectType: d.projectType, indication: d.indication },
    woman: { name: `${d.woman.firstName} ${d.woman.lastName}`, age: ageAt(d.woman.birthDate) },
    partner: d.partner ? { name: `${d.partner.firstName} ${d.partner.lastName}`, age: ageAt(d.partner.birthDate) } : null,
    amh: d.amh != null ? Number(d.amh) : null, cfa: d.cfa, bmi: d.bmi != null ? Number(d.bmi) : null,
    attempts: d.cycles.map((c) => ({
      attempt: c.attempt, technique: c.technique, protocol: c.protocol, oocytes: c.oocytes, mii: c.mii, fertilized: c.fertilized,
      blastocysts: c.embryos.filter((e) => e.day >= 5 && /^\d/.test(e.grade ?? '')).length, embryosTransferred: c.embryosTransferred,
      outcome: c.outcome ?? (c.closedAt ? 'CLOS' : `EN_COURS · ${c.stage}`),
    })),
    failedTransfers, frozen: { embryos: d.straws.filter((s) => s.type === 'EMBRYON').length, oocytes: d.straws.filter((s) => s.type === 'OVOCYTE').length },
    sperm: sperm ? { conclusion: sperm.conclusion, tms: sperm.tmsMillions != null ? Number(sperm.tmsMillions) : null } : null,
    adverseEvents: events,
  };
}

const quorum = async (attendeeIds: string[], clinicId: string) => {
  const users = await prisma.user.findMany({ where: { id: { in: attendeeIds }, clinicId }, select: { role: true } });
  return { ok: users.some((u) => u.role === 'MEDECIN') && users.some((u) => u.role === 'EMBRYOLOGISTE'), count: users.length };
};

export async function staffRoutes(app: FastifyInstance) {
  const readers = R.soignants;
  const organizers = ['MEDECIN', 'COORDINATRICE', 'EMBRYOLOGISTE', 'DIRECTION'] as typeof R.soignants;

  app.get('/staff/meetings', guard(app, readers), async (req) => {
    const rows = await prisma.staffMeeting.findMany({ where: { clinicId: req.user.clinicId }, include: { cases: { select: { status: true } } }, orderBy: { scheduledAt: 'desc' }, take: 50 });
    return rows.map((m) => ({ ...m, cases: undefined, caseCount: m.cases.length, decided: m.cases.filter((c) => c.status === 'DECIDE').length }));
  });

  app.post('/staff/meetings', guard(app, organizers), async (req, reply) => {
    const b = parse(z.object({ scheduledAt: z.coerce.date(), title: z.string().min(3).default('Staff pluridisciplinaire') }), req.body);
    const m = await prisma.staffMeeting.create({ data: { ...b, clinicId: req.user.clinicId, createdBy: req.user.sub } });
    await audit(req, 'CREATE', 'StaffMeeting', m.id, b);
    return reply.code(201).send(m);
  });

  app.get('/staff/meetings/:id', guard(app, readers), async (req) => {
    const { id } = req.params as { id: string };
    const m = await prisma.staffMeeting.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { cases: { orderBy: { createdAt: 'asc' } } } });
    if (!m) throw notFound('Réunion');
    const users = await prisma.user.findMany({ where: { clinicId: req.user.clinicId, id: { in: [...m.attendeeIds, ...m.cases.map((c) => c.decidedById).filter((x): x is string => !!x)] } }, select: { id: true, name: true, role: true } });
    const byId = new Map(users.map((u) => [u.id, u]));
    const cases = await Promise.all(m.cases.map(async (c) => ({ ...c, decidedBy: c.decidedById ? byId.get(c.decidedById) ?? null : null, summary: await caseSummary(c.dossierId) })));
    return { ...m, cases, attendees: m.attendeeIds.map((u) => byId.get(u)).filter(Boolean), quorum: await quorum(m.attendeeIds, req.user.clinicId) };
  });

  /** Liste des présents (remplace la précédente). */
  app.put('/staff/meetings/:id/attendees', guard(app, organizers), async (req) => {
    const { id } = req.params as { id: string };
    const { userIds } = parse(z.object({ userIds: z.array(z.string()).max(40) }), req.body);
    const m = await prisma.staffMeeting.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!m) throw notFound('Réunion');
    if (m.status === 'CLOSE') throw conflict('Réunion close');
    const valid = await prisma.user.count({ where: { id: { in: userIds }, clinicId: req.user.clinicId, active: true } });
    if (valid !== new Set(userIds).size) throw badRequest('Participant inconnu');
    await prisma.staffMeeting.update({ where: { id }, data: { attendeeIds: [...new Set(userIds)] } });
    await audit(req, 'ATTENDEES', 'StaffMeeting', id, { count: userIds.length });
    return { quorum: await quorum(userIds, req.user.clinicId) };
  });

  app.post('/staff/meetings/:id/cases', guard(app, organizers), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ dossierId: z.string(), reason: z.string().min(5, 'Motif d’au moins 5 caractères') }), req.body);
    const m = await prisma.staffMeeting.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!m) throw notFound('Réunion');
    if (m.status === 'CLOSE') throw conflict('Réunion close');
    if (!(await prisma.dossier.findFirst({ where: { id: b.dossierId, clinicId: req.user.clinicId } }))) throw notFound('Dossier');
    if (await prisma.staffCase.findFirst({ where: { meetingId: id, dossierId: b.dossierId } })) throw conflict('Ce dossier est déjà inscrit à cette réunion');
    const c = await prisma.staffCase.create({ data: { ...b, meetingId: id, createdBy: req.user.sub } });
    await audit(req, 'CREATE', 'StaffCase', c.id, { meetingId: id, dossierId: b.dossierId });
    return reply.code(201).send({ ...c, summary: await caseSummary(b.dossierId) });
  });

  async function loadOpenCase(clinicId: string, id: string) {
    const c = await prisma.staffCase.findFirst({ where: { id, meeting: { clinicId } }, include: { meeting: true } });
    if (!c) throw notFound('Dossier inscrit');
    if (c.meeting.status === 'CLOSE') throw conflict('Réunion close : la décision est figée');
    return c;
  }

  /** Décision collégiale : prise par un médecin, quorum pluridisciplinaire requis. */
  app.post('/staff/cases/:id/decide', guard(app, R.medecin), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ decisionType: z.enum(DECISIONS), decision: z.string().min(10, 'Décision rédigée : 10 caractères minimum') }), req.body);
    const c = await loadOpenCase(req.user.clinicId, id);
    const q = await quorum(c.meeting.attendeeIds, req.user.clinicId);
    if (!q.ok) throw badRequest('Quorum non atteint : au moins un médecin et un biologiste doivent être présents');
    if (!c.meeting.attendeeIds.includes(req.user.sub)) throw forbidden('Seul un médecin présent à la réunion peut enregistrer la décision');
    const u = await prisma.staffCase.update({ where: { id }, data: { ...b, status: 'DECIDE', decidedById: req.user.sub, decidedAt: new Date() } });
    await audit(req, 'DECIDE', 'StaffCase', id, { decisionType: b.decisionType, dossierId: c.dossierId });
    return u;
  });

  app.post('/staff/cases/:id/postpone', guard(app, organizers), async (req) => {
    const { id } = req.params as { id: string };
    await loadOpenCase(req.user.clinicId, id);
    const u = await prisma.staffCase.update({ where: { id }, data: { status: 'REPORTE', decisionType: null, decision: null, decidedById: null, decidedAt: null } });
    await audit(req, 'POSTPONE', 'StaffCase', id);
    return u;
  });

  /** Clôture : plus aucun dossier « à discuter » ; les reportés sont inscrits à la prochaine réunion planifiée. */
  app.post('/staff/meetings/:id/close', guard(app, [...R.medecin, ...R.direction]), async (req) => {
    const { id } = req.params as { id: string };
    const m = await prisma.staffMeeting.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { cases: true } });
    if (!m) throw notFound('Réunion');
    if (m.status === 'CLOSE') throw conflict('Déjà close');
    const pending = m.cases.filter((c) => c.status === 'A_DISCUTER').length;
    if (pending) throw badRequest(`${pending} dossier(s) encore à discuter : décider ou reporter avant de clore`);
    const postponed = m.cases.filter((c) => c.status === 'REPORTE');
    const result = await prisma.$transaction(async (tx) => {
      await tx.staffMeeting.update({ where: { id }, data: { status: 'CLOSE', closedAt: new Date() } });
      const next = postponed.length ? await tx.staffMeeting.findFirst({ where: { clinicId: req.user.clinicId, status: 'PLANIFIEE', id: { not: id }, scheduledAt: { gt: m.scheduledAt } }, orderBy: { scheduledAt: 'asc' } }) : null;
      if (next) {
        for (const c of postponed) {
          const exists = await tx.staffCase.findFirst({ where: { meetingId: next.id, dossierId: c.dossierId } });
          if (!exists) await tx.staffCase.create({ data: { meetingId: next.id, dossierId: c.dossierId, reason: c.reason, carriedFromId: c.id, createdBy: req.user.sub } });
        }
      }
      await audit(req, 'CLOSE', 'StaffMeeting', id, { decided: m.cases.length - postponed.length, postponed: postponed.length, carriedTo: next?.id ?? null }, tx);
      return { carriedTo: next ? { id: next.id, scheduledAt: next.scheduledAt } : null, postponedWithoutMeeting: next ? 0 : postponed.length };
    });
    return { status: 'CLOSE', ...result };
  });

  /** Décisions RCP d'un dossier (affichées dans le dossier patient). */
  app.get('/dossiers/:id/staff-decisions', guard(app, readers), async (req) => {
    const { id } = req.params as { id: string };
    if (!(await prisma.dossier.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Dossier');
    const rows = await prisma.staffCase.findMany({ where: { dossierId: id }, include: { meeting: { select: { id: true, scheduledAt: true, title: true, status: true } } }, orderBy: { createdAt: 'desc' } });
    return rows;
  });

  /**
   * Dossiers à présenter : au moins 2 transferts sans grossesse (échecs répétés),
   * fausse couche ou grossesse extra-utérine, ou événement indésirable grave — sans décision RCP depuis.
   */
  app.get('/staff/suggestions', guard(app, readers), async (req) => {
    const dossiers = await prisma.dossier.findMany({
      where: { clinicId: req.user.clinicId, status: 'ACTIF' },
      include: { woman: { select: { firstName: true, lastName: true, birthDate: true } }, cycles: { select: { outcome: true, transferAt: true, closedAt: true } } },
    });
    const graves = new Set((await prisma.adverseEvent.findMany({ where: { clinicId: req.user.clinicId, severity: 'GRAVE', dossierId: { not: null } }, select: { dossierId: true } })).map((e) => e.dossierId));
    const lastDecision = new Map((await prisma.staffCase.findMany({ where: { status: 'DECIDE', meeting: { clinicId: req.user.clinicId } }, select: { dossierId: true, decidedAt: true } })).map((c) => [c.dossierId, c.decidedAt]));
    const pendingCase = new Set((await prisma.staffCase.findMany({ where: { status: { not: 'DECIDE' }, meeting: { clinicId: req.user.clinicId, status: 'PLANIFIEE' } }, select: { dossierId: true } })).map((c) => c.dossierId));
    const out: { dossierId: string; number: string; patient: string; age: number; reasons: string[] }[] = [];
    for (const d of dossiers) {
      if (pendingCase.has(d.id)) continue;
      const since = lastDecision.get(d.id);
      const recent = d.cycles.filter((c) => !since || (c.closedAt && c.closedAt > since));
      const reasons: string[] = [];
      const failed = recent.filter((c) => c.transferAt && c.outcome === 'NEGATIF').length;
      if (failed >= 2) reasons.push(`${failed} transferts sans grossesse`);
      if (recent.some((c) => c.outcome === 'FAUSSE_COUCHE')) reasons.push('fausse couche');
      if (recent.some((c) => c.outcome === 'GEU')) reasons.push('grossesse extra-utérine');
      if (graves.has(d.id) && !since) reasons.push('événement indésirable grave');
      if (reasons.length) out.push({ dossierId: d.id, number: d.number, patient: `${d.woman.firstName} ${d.woman.lastName}`, age: ageAt(d.woman.birthDate), reasons });
    }
    return out;
  });
}
