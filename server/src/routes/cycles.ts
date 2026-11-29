import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { HttpError, badRequest, conflict, notFound, parse } from '../lib/errors.js';
import { canTransition, hcgVerdict, triggerAdvice, buckets, type StageName } from '../domain/clinical.js';

const technique = z.enum(['FIV', 'ICSI', 'TEC', 'IIU', 'FIV_DO', 'PRESERVATION']);
const stage = z.enum(['BILAN', 'STIMULATION', 'DECLENCHEMENT', 'PONCTION', 'CULTURE', 'TRANSFERT', 'ATTENTE_HCG', 'GROSSESSE', 'CLOS']);
const mm = z.array(z.number().int().min(1).max(40)).max(40);

async function loadCycle(clinicId: string, id: string) {
  const c = await prisma.cycle.findFirst({ where: { id, clinicId } });
  if (!c) throw notFound('Cycle');
  return c;
}
const ensureOpen = (c: { closedAt: Date | null }) => { if (c.closedAt) throw new HttpError(409, 'Cycle clos'); };

export async function cycleRoutes(app: FastifyInstance) {
  app.get('/cycles', guard(app, R.soignants), async (req) => {
    const { stage: s } = parse(z.object({ stage: stage.optional() }), req.query);
    return prisma.cycle.findMany({
      where: { clinicId: req.user.clinicId, closedAt: null, ...(s ? { stage: s } : {}) },
      include: { dossier: { include: { woman: { select: { firstName: true, lastName: true, birthDate: true } } } }, scans: { orderBy: { day: 'desc' }, take: 1 } },
      orderBy: { updatedAt: 'desc' },
    });
  });

  app.post('/dossiers/:id/cycles', guard(app, R.clinique), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ technique, protocol: z.string().min(2) }), req.body);
    const d = await prisma.dossier.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { cycles: true } });
    if (!d) throw notFound('Dossier');
    if (d.cycles.some((c) => !c.closedAt)) throw conflict('Un cycle est déjà en cours pour ce dossier');
    const c = await prisma.cycle.create({ data: { clinicId: d.clinicId, dossierId: d.id, attempt: d.cycles.length + 1, technique: b.technique, protocol: b.protocol } });
    await audit(req, 'CREATE', 'Cycle', c.id, b);
    return reply.code(201).send(c);
  });

  /** Détail d'un cycle avec les aides à la décision calculées côté serveur. */
  app.get('/cycles/:id', guard(app, R.soignants), async (req) => {
    const { id } = req.params as { id: string };
    const c = await prisma.cycle.findFirst({
      where: { id, clinicId: req.user.clinicId },
      include: { scans: { orderBy: { day: 'asc' } }, hcg: { orderBy: { takenAt: 'asc' } }, embryos: { orderBy: { label: 'asc' } }, dossier: { include: { woman: true, partner: true } } },
    });
    if (!c) throw notFound('Cycle');
    const last = c.scans.at(-1);
    const advice = last ? { ...triggerAdvice({ right: last.right, left: last.left, e2: last.e2 }), buckets: buckets(last) } : null;
    const hcg = hcgVerdict(c.hcg.map((h) => ({ value: Number(h.value), takenAt: h.takenAt })));
    return { ...c, advice, hcgVerdict: hcg };
  });

  app.post('/cycles/:id/stage', guard(app, R.soignants), async (req) => {
    const { id } = req.params as { id: string };
    const { to } = parse(z.object({ to: stage }), req.body);
    const c = await loadCycle(req.user.clinicId, id);
    ensureOpen(c);
    if (!canTransition(c.stage as StageName, to, c.technique)) throw badRequest(`Passage ${c.stage} → ${to} non autorisé pour ${c.technique}`);
    const u = await prisma.cycle.update({ where: { id }, data: { stage: to, ...(to === 'CLOS' ? { closedAt: new Date() } : {}) } });
    await audit(req, 'STAGE', 'Cycle', id, { from: c.stage, to });
    return u;
  });

  // ── Monitoring ──
  app.post('/cycles/:id/scans', guard(app, R.clinique), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ day: z.number().int().min(1).max(30), right: mm, left: mm, e2: z.number().int().min(0).max(20000).optional(), lh: z.number().min(0).max(200).optional(), p4: z.number().min(0).max(100).optional(), endometrium: z.number().min(0).max(30).optional(), fshDose: z.number().int().min(0).max(600).optional(), performedAt: z.coerce.date().optional() }), req.body);
    const c = await loadCycle(req.user.clinicId, id);
    ensureOpen(c);
    if (!['STIMULATION', 'BILAN'].includes(c.stage)) throw badRequest('Saisie de monitoring possible uniquement en stimulation');
    const s = await prisma.$transaction(async (tx) => {
      const created = await tx.scan.create({ data: { ...b, cycleId: id, authorId: req.user.sub } });
      if (c.stage === 'BILAN') await tx.cycle.update({ where: { id }, data: { stage: 'STIMULATION' } });
      await audit(req, 'CREATE', 'Scan', created.id, { cycleId: id, day: b.day }, tx);
      return created;
    });
    return reply.code(201).send({ scan: s, advice: triggerAdvice(b) });
  });

  // ── Déclenchement (H+36 → ponction) ──
  app.post('/cycles/:id/trigger', guard(app, R.medecin), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ at: z.coerce.date(), drug: z.string().min(2) }), req.body);
    const c = await loadCycle(req.user.clinicId, id);
    ensureOpen(c);
    if (c.stage !== 'STIMULATION') throw badRequest('Le déclenchement suit la stimulation');
    const opuAt = new Date(b.at.getTime() + 36 * 3_600_000);
    const u = await prisma.cycle.update({ where: { id }, data: { stage: 'DECLENCHEMENT', triggerAt: b.at, triggerDrug: b.drug, opuAt } });
    await audit(req, 'TRIGGER', 'Cycle', id, { at: b.at, drug: b.drug, opuAt });
    return u;
  });

  // ── Ponction ──
  app.post('/cycles/:id/opu', guard(app, R.laboEcriture), async (req) => {
    const { id } = req.params as { id: string };
    const { oocytes } = parse(z.object({ oocytes: z.number().int().min(0).max(80) }), req.body);
    const c = await loadCycle(req.user.clinicId, id);
    ensureOpen(c);
    if (!['DECLENCHEMENT', 'PONCTION'].includes(c.stage)) throw badRequest('Ponction hors étape');
    const u = await prisma.cycle.update({ where: { id }, data: { stage: oocytes > 0 ? 'CULTURE' : 'CLOS', oocytes, opuAt: c.opuAt ?? new Date(), ...(oocytes === 0 ? { outcome: 'ANNULE', closedAt: new Date() } : {}) } });
    await audit(req, 'OPU', 'Cycle', id, { oocytes });
    return u;
  });

  // ── Transfert ──
  app.post('/cycles/:id/transfer', guard(app, R.medecin), async (req) => {
    const { id } = req.params as { id: string };
    const { at } = parse(z.object({ at: z.coerce.date().optional() }), req.body ?? {});
    const c = await loadCycle(req.user.clinicId, id);
    ensureOpen(c);
    if (!['CULTURE', 'TRANSFERT', 'BILAN'].includes(c.stage) && !(c.technique === 'TEC')) throw badRequest('Transfert hors étape');
    const u = await prisma.cycle.update({ where: { id }, data: { stage: 'ATTENTE_HCG', transferAt: at ?? new Date() } });
    await audit(req, 'TRANSFER', 'Cycle', id);
    return u;
  });

  // ── β-hCG ──
  app.post('/cycles/:id/hcg', guard(app, R.clinique), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ value: z.number().min(0).max(1_000_000), takenAt: z.coerce.date() }), req.body);
    const c = await loadCycle(req.user.clinicId, id);
    ensureOpen(c);
    await prisma.hcgResult.create({ data: { cycleId: id, value: b.value, takenAt: b.takenAt } });
    const all = await prisma.hcgResult.findMany({ where: { cycleId: id } });
    await audit(req, 'CREATE', 'HcgResult', id, b);
    return reply.code(201).send({ verdict: hcgVerdict(all.map((h) => ({ value: Number(h.value), takenAt: h.takenAt }))) });
  });

  app.post('/cycles/:id/close', guard(app, R.medecin), async (req) => {
    const { id } = req.params as { id: string };
    const { outcome } = parse(z.object({ outcome: z.enum(['GROSSESSE_EVOLUTIVE', 'FAUSSE_COUCHE', 'GEU', 'NEGATIF', 'ANNULE', 'FREEZE_ALL', 'NAISSANCE']) }), req.body);
    const c = await loadCycle(req.user.clinicId, id);
    ensureOpen(c);
    const u = await prisma.cycle.update({ where: { id }, data: { outcome, stage: outcome === 'GROSSESSE_EVOLUTIVE' ? 'GROSSESSE' : 'CLOS', closedAt: outcome === 'GROSSESSE_EVOLUTIVE' ? null : new Date() } });
    await audit(req, 'CLOSE', 'Cycle', id, { outcome });
    return u;
  });

  // ── Embryologie ──
  app.put('/cycles/:id/embryos/:label', guard(app, R.laboEcriture), async (req) => {
    const { id, label } = req.params as { id: string; label: string };
    const b = parse(z.object({ day: z.number().int().min(0).max(7), grade: z.string().max(10).optional(), score: z.number().min(0).max(10).optional(), fragmentation: z.number().int().min(0).max(100).optional(), kinetics: z.record(z.number()).optional(), fate: z.enum(['CULTURE', 'TRANSFERT', 'VITRIFIER', 'BIOPSIE', 'ARRET']).optional() }), req.body);
    const c = await loadCycle(req.user.clinicId, id);
    ensureOpen(c);
    if (!/^E\d{1,2}$/.test(label)) throw badRequest('Libellé attendu : E1, E2…');
    const e = await prisma.embryo.upsert({ where: { cycleId_label: { cycleId: id, label } }, create: { cycleId: id, label, ...b }, update: b });
    await audit(req, 'UPSERT', 'Embryo', e.id, b);
    return e;
  });
}
