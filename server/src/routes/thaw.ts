import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Thaw } from '@prisma/client';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, HttpError, notFound, parse } from '../lib/errors.js';
import { releaseChecks, requireWitness } from './traceability.js';

// Poste de décongélation (TEC) : réchauffement d'un embryon vitrifié pour le cycle TEC de la patiente.
// · sortie de cuve sous double contrôle (code de la paillette), mêmes règles qu'en cryobanque
//   (décision de devenir, résultat PGT) ;
// · étapes du protocole de réchauffement horodatées, dans l'ordre ;
// · évaluation de survie sous double contrôle à la mise en culture ; un embryon dégénéré ne peut être transféré.

/** Protocole de réchauffement (vitrification type Kitazato). Durées indicatives en secondes. */
export const THAW_STEPS = [
  { key: 'SORTIE', label: 'Sortie de cuve & identification', seconds: 0 },
  { key: 'TS', label: 'Solution de réchauffement TS · 37 °C', seconds: 60 },
  { key: 'DS', label: 'Solution de dilution DS', seconds: 180 },
  { key: 'WS1', label: 'Lavage WS1', seconds: 300 },
  { key: 'WS2', label: 'Lavage WS2', seconds: 60 },
] as const;
type StepKey = (typeof THAW_STEPS)[number]['key'];
type Step = { key: StepKey; at: string; by: string };

const stepsOf = (t: Pick<Thaw, 'steps'>) => (Array.isArray(t.steps) ? (t.steps as Step[]) : []);

/** Une paillette décongelée par le poste n'est transférable qu'après une évaluation de survie favorable. */
export async function thawGate(strawIds: string[]) {
  if (!strawIds.length) return;
  const rows = await prisma.thaw.findMany({ where: { strawId: { in: strawIds } } });
  if (!rows.length) return;
  const straws = await prisma.straw.findMany({ where: { id: { in: rows.map((r) => r.strawId) } }, select: { id: true, code: true } });
  const code = (id: string) => straws.find((s) => s.id === id)?.code ?? '?';
  const pending = rows.filter((r) => r.status === 'EN_COURS');
  if (pending.length) throw badRequest(`Décongélation en cours : évaluation de survie non saisie pour ${pending.map((r) => code(r.strawId)).join(', ')}`);
  const failed = rows.filter((r) => r.status === 'ECHEC');
  if (failed.length) throw badRequest(`Embryon non survivant après réchauffement : ${failed.map((r) => code(r.strawId)).join(', ')}`);
}

export async function thawRoutes(app: FastifyInstance) {
  /**
   * Liste de travail : cycles TEC ouverts (bilan ou transfert), avec les embryons vitrifiés du dossier
   * et les décongélations rattachées au cycle ; historique récent du poste.
   */
  app.get('/thaw/worklist', guard(app, R.labo), async (req) => {
    const clinicId = req.user.clinicId;
    const cycles = await prisma.cycle.findMany({
      where: { clinicId, technique: 'TEC', stage: { in: ['BILAN', 'TRANSFERT'] }, closedAt: null },
      include: { dossier: { select: { id: true, number: true, woman: { select: { firstName: true, lastName: true, birthDate: true, bloodGroup: true } }, partner: { select: { firstName: true, lastName: true } } } } },
      orderBy: { startedAt: 'asc' },
    });
    const dossierIds = cycles.map((c) => c.dossierId);
    const thaws = await prisma.thaw.findMany({ where: { clinicId, cycleId: { in: cycles.map((c) => c.id) } }, orderBy: { startedAt: 'asc' } });
    const straws = await prisma.straw.findMany({
      where: { clinicId, dossierId: { in: dossierIds }, type: 'EMBRYON', OR: [{ status: 'STOCKEE' }, { id: { in: thaws.map((t) => t.strawId) } }] },
      include: { tank: { select: { code: true, name: true } } }, orderBy: [{ frozenAt: 'asc' }, { code: 'asc' }],
    });
    const pgt = await prisma.pgtBiopsy.findMany({ where: { strawId: { in: straws.map((s) => s.id) } }, select: { strawId: true, indication: true, status: true, result: true, resultDetail: true } });
    const appointments = await prisma.appointment.findMany({
      where: { clinicId, dossierId: { in: dossierIds }, type: 'TRANSFERT', startsAt: { gte: new Date(Date.now() - 12 * 3600e3) }, status: { notIn: ['ANNULE', 'ABSENT', 'TERMINE'] } },
      orderBy: { startsAt: 'asc' }, select: { dossierId: true, startsAt: true, room: true },
    });
    const users = new Map((await prisma.user.findMany({ where: { clinicId }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    const view = (t: Thaw) => ({ ...t, operator: users.get(t.operatorId) ?? '—', assessedBy: t.assessedById ? users.get(t.assessedById) ?? '—' : null, steps: stepsOf(t).map((s) => ({ ...s, by: users.get(s.by) ?? '—' })) });
    const recent = await prisma.thaw.findMany({ where: { clinicId, startedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, orderBy: { startedAt: 'desc' }, take: 20 });
    const recentStraws = await prisma.straw.findMany({ where: { id: { in: recent.map((t) => t.strawId) } }, select: { id: true, code: true, detail: true, dossier: { select: { number: true, woman: { select: { firstName: true, lastName: true } } } } } });
    return {
      steps: THAW_STEPS,
      cycles: cycles.map((c) => {
        return {
          id: c.id, attempt: c.attempt, stage: c.stage, protocol: c.protocol, startedAt: c.startedAt, dossier: c.dossier,
          nextTransfer: appointments.find((a) => a.dossierId === c.dossierId) ?? null,
          straws: straws.filter((s) => s.dossierId === c.dossierId).map((s) => {
            const p = pgt.find((x) => x.strawId === s.id);
            const t = thaws.find((x) => x.strawId === s.id);
            return { id: s.id, code: s.code, detail: s.detail, frozenAt: s.frozenAt, status: s.status, tank: s.tank, place: `${s.canister}/${s.cane}/${s.position}`, pgt: p ? { indication: p.indication, status: p.status, result: p.result, detail: p.resultDetail } : null, thaw: t && t.cycleId === c.id ? view(t) : null };
          }).filter((s) => s.status === 'STOCKEE' || s.thaw),
        };
      }),
      recent: recent.map((t) => ({ ...view(t), straw: recentStraws.find((s) => s.id === t.strawId) ?? null })),
    };
  });

  /** Début de décongélation : sortie de cuve sous double contrôle ; le cycle passe à l'étape « transfert ». */
  app.post('/cycles/:id/thaws', guard(app, R.laboEcriture), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ strawId: z.string(), witnessEventId: z.string().optional(), pgtAck: z.boolean().optional() }), req.body);
    const c = await prisma.cycle.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!c) throw notFound('Cycle');
    if (c.closedAt) throw new HttpError(409, 'Cycle clos');
    if (c.technique !== 'TEC') throw badRequest('Décongélation réservée aux cycles TEC');
    if (!['BILAN', 'TRANSFERT'].includes(c.stage)) throw badRequest('Décongélation hors étape : le transfert a déjà eu lieu');
    const s = await prisma.straw.findFirst({ where: { id: b.strawId, clinicId: req.user.clinicId } });
    if (!s) throw notFound('Paillette');
    if (s.dossierId !== c.dossierId) throw badRequest('Paillette étrangère à ce dossier');
    if (s.type !== 'EMBRYON') throw badRequest('Seuls les embryons vitrifiés se décongèlent pour un TEC');
    const w = await releaseChecks(req.user.clinicId, s, 'DECONGELEE', b);
    const now = new Date();
    const t = await prisma.$transaction(async (tx) => {
      const moved = await tx.straw.updateMany({ where: { id: s.id, status: 'STOCKEE' }, data: { status: 'DECONGELEE' } });
      if (!moved.count) throw conflict('Paillette déjà sortie');
      const created = await tx.thaw.create({ data: { clinicId: req.user.clinicId, cycleId: c.id, dossierId: c.dossierId, strawId: s.id, operatorId: req.user.sub, exitWitnessId: w.id, steps: [{ key: 'SORTIE', at: now.toISOString(), by: req.user.sub }], startedAt: now } });
      if (c.stage === 'BILAN') await tx.cycle.update({ where: { id: c.id }, data: { stage: 'TRANSFERT' } });
      await audit(req, 'RELEASE', 'Straw', s.id, { code: s.code, status: 'DECONGELEE', witness: w.id, thaw: created.id, cycle: c.id }, tx);
      await audit(req, 'CREATE', 'Thaw', created.id, { straw: s.code, cycle: c.id }, tx);
      return created;
    });
    return reply.code(201).send(t);
  });

  /** Validation d'une étape du protocole, dans l'ordre. */
  app.post('/thaws/:id/steps', guard(app, R.laboEcriture), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ key: z.enum(['TS', 'DS', 'WS1', 'WS2']) }), req.body);
    const t = await prisma.thaw.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!t) throw notFound('Décongélation');
    if (t.status !== 'EN_COURS') throw conflict('Décongélation déjà évaluée');
    const done = stepsOf(t);
    const expected = THAW_STEPS[done.length]?.key;
    if (b.key !== expected) throw badRequest(expected ? `Étape attendue : ${THAW_STEPS[done.length].label}` : 'Toutes les étapes sont validées');
    const steps = [...done, { key: b.key, at: new Date().toISOString(), by: req.user.sub }];
    const u = await prisma.thaw.update({ where: { id }, data: { steps } });
    await audit(req, 'STEP', 'Thaw', id, { key: b.key });
    return u;
  });

  /**
   * Évaluation de survie à la mise en culture, sous double contrôle (code de la paillette).
   * Embryon dégénéré : échec, non transférable.
   */
  app.post('/thaws/:id/assessment', guard(app, R.laboEcriture), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({
      survival: z.enum(['INTACT', 'PARTIEL', 'DEGENERE']), damage: z.number().int().min(0).max(100).optional(),
      reexpansion: z.enum(['COMPLETE', 'PARTIELLE', 'ABSENTE']).optional(), note: z.string().max(1000).optional(), witnessEventId: z.string().optional(),
    }), req.body);
    const t = await prisma.thaw.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!t) throw notFound('Décongélation');
    if (t.status !== 'EN_COURS') throw conflict('Décongélation déjà évaluée');
    if (stepsOf(t).length < THAW_STEPS.length) throw badRequest('Terminer les étapes du protocole avant l’évaluation');
    if (b.survival === 'PARTIEL' && b.damage === undefined) throw badRequest('Survie partielle : indiquer la part de cellules lysées (%)');
    const s = await prisma.straw.findUniqueOrThrow({ where: { id: t.strawId } });
    const w = await requireWitness(req.user.clinicId, b.witnessEventId, s.code);
    const u = await prisma.thaw.update({
      where: { id },
      data: { status: b.survival === 'DEGENERE' ? 'ECHEC' : 'SURVIE', survival: b.survival, damage: b.damage, reexpansion: b.reexpansion, note: b.note, assessedAt: new Date(), assessedById: req.user.sub, assessWitnessId: w.id },
    });
    await audit(req, 'ASSESS', 'Thaw', id, { straw: s.code, survival: b.survival, damage: b.damage, reexpansion: b.reexpansion, witness: w.id });
    await audit(req, 'THAW_ASSESS', 'Straw', s.id, { code: s.code, survival: b.survival, witness: w.id });
    return u;
  });
}
