import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { HttpError, badRequest, conflict, notFound, parse } from '../lib/errors.js';
import { requireWitness } from './traceability.js';
import { pgtGate } from './pgt.js';
import { thawGate } from './thaw.js';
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
    const { stage: raw } = parse(z.object({ stage: z.string().optional() }), req.query);
    const stages = raw ? raw.split(',').map((x) => parse(stage, x.trim())) : undefined;
    return prisma.cycle.findMany({
      // Les grossesses restent suivies (cycle non clos) jusqu'à l'issue
      where: { clinicId: req.user.clinicId, closedAt: null, ...(stages ? { stage: { in: stages } } : {}) },
      include: { dossier: { include: { woman: { select: { firstName: true, lastName: true, birthDate: true } }, partner: { select: { firstName: true, lastName: true, birthDate: true } } } }, scans: { orderBy: { day: 'desc' }, take: 1 }, embryos: { select: { label: true, grade: true, fate: true, day: true } }, hcg: { orderBy: { takenAt: 'desc' }, take: 1 } },
      orderBy: [{ opuAt: 'asc' }, { updatedAt: 'desc' }],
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
    return { ...c, advice, hcgVerdict: hcg, hcgDueAt: hcgDueDate(c) };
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
  /**
   * Ponction ovocytaire. Exige : check-list de sécurité complète, consentements signés,
   * contrôle témoin authentifié de l'identité (numéro de dossier scanné).
   */
  app.post('/cycles/:id/opu', guard(app, R.laboEcriture), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({
      oocytes: z.number().int().min(0).max(80),
      checklist: z.object({ identite: z.boolean(), jeune: z.boolean(), consentements: z.boolean(), declenchement: z.boolean(), anesthesie: z.boolean() }),
      witnessEventId: z.string().optional(), note: z.string().max(1000).optional(),
    }), req.body);
    const c = await prisma.cycle.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { dossier: { include: { consents: true } } } });
    if (!c) throw notFound('Cycle');
    ensureOpen(c);
    if (!['DECLENCHEMENT', 'PONCTION'].includes(c.stage)) throw badRequest('Ponction possible uniquement après le déclenchement');
    const missing = Object.entries(b.checklist).filter(([, v]) => !v).map(([k]) => k);
    if (missing.length) throw badRequest(`Check-list incomplète : ${missing.join(', ')}`);
    const unsigned = c.dossier.consents.filter((x) => x.type === 'PRISE_EN_CHARGE' && x.status !== 'SIGNE');
    if (unsigned.length) throw badRequest('Consentement de prise en charge non signé');
    if (c.technique === 'ICSI' && !c.dossier.consents.some((x) => x.type === 'ICSI' && x.status === 'SIGNE')) throw badRequest('Consentement ICSI non signé');
    const w = await requireWitness(req.user.clinicId, b.witnessEventId, c.dossier.number);
    const u = await prisma.cycle.update({ where: { id }, data: { stage: b.oocytes > 0 ? 'CULTURE' : 'CLOS', oocytes: b.oocytes, opuChecklist: b.checklist, opuAt: new Date(), ...(b.oocytes === 0 ? { outcome: 'ANNULE', closedAt: new Date() } : {}) } });
    await audit(req, 'OPU', 'Cycle', id, { oocytes: b.oocytes, witness: w.id, note: b.note });
    return u;
  });

  // ── Laboratoire : maturité et fécondation ──
  app.post('/cycles/:id/lab', guard(app, R.laboEcriture), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ mii: z.number().int().min(0).max(80), fertilized: z.number().int().min(0).max(80) }), req.body);
    const c = await loadCycle(req.user.clinicId, id);
    ensureOpen(c);
    if (c.stage !== 'CULTURE') throw badRequest('Saisie possible pendant la culture embryonnaire');
    if (c.oocytes != null && b.mii > c.oocytes) throw badRequest(`MII (${b.mii}) supérieur au nombre d'ovocytes recueillis (${c.oocytes})`);
    if (b.fertilized > b.mii) throw badRequest('Plus de fécondations que d’ovocytes matures');
    const u = await prisma.cycle.update({ where: { id }, data: b });
    await audit(req, 'LAB', 'Cycle', id, b);
    return u;
  });

  // ── Transfert ──
  /**
   * Transfert embryonnaire. Frais : embryons marqués « transfert » ; TEC : paillettes décongelées du dossier.
   * Contrôle témoin authentifié (numéro de dossier), justification écrite au-delà d'un embryon.
   */
  app.post('/cycles/:id/transfer', guard(app, R.medecin), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({
      embryoLabels: z.array(z.string()).default([]), strawIds: z.array(z.string()).default([]),
      catheter: z.string().max(60).optional(), difficulty: z.enum(['FACILE', 'DIFFICILE', 'TRES_DIFFICILE']).default('FACILE'),
      justification: z.string().max(1000).optional(), note: z.string().max(1000).optional(), witnessEventId: z.string().optional(),
      pgtAck: z.boolean().optional(),
    }), req.body);
    const c = await prisma.cycle.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { embryos: true, dossier: true } });
    if (!c) throw notFound('Cycle');
    ensureOpen(c);
    const tec = c.technique === 'TEC';
    if (tec ? !['BILAN', 'TRANSFERT'].includes(c.stage) : !['CULTURE', 'TRANSFERT'].includes(c.stage)) throw badRequest('Transfert hors étape');

    let items: string[] = [];
    let embryoDay = 5;
    if (tec) {
      if (!b.strawIds.length) throw badRequest('Indiquer la ou les paillettes décongelées');
      const straws = await prisma.straw.findMany({ where: { id: { in: b.strawIds }, clinicId: req.user.clinicId } });
      if (straws.length !== b.strawIds.length || straws.some((s) => s.dossierId !== c.dossierId)) throw badRequest('Paillette étrangère à ce dossier');
      const notThawed = straws.filter((s) => s.status !== 'DECONGELEE');
      if (notThawed.length) throw badRequest(`Paillette non décongelée : ${notThawed.map((s) => s.code).join(', ')}`);
      await thawGate(b.strawIds);
      await pgtGate(b.strawIds, { ack: b.pgtAck, justification: b.justification, transfer: true });
      items = straws.map((s) => s.code);
      embryoDay = straws.some((s) => /J3/i.test(s.detail ?? '')) ? 3 : 5;
    } else {
      if (!b.embryoLabels.length) throw badRequest('Sélectionner le ou les embryons à transférer');
      const chosen = c.embryos.filter((e) => b.embryoLabels.includes(e.label));
      if (chosen.length !== b.embryoLabels.length) throw badRequest('Embryon inconnu');
      const notMarked = chosen.filter((e) => e.fate !== 'TRANSFERT');
      if (notMarked.length) throw badRequest(`Embryon non destiné au transfert : ${notMarked.map((e) => e.label).join(', ')}`);
      items = chosen.map((e) => `${e.label}${e.grade ? ` ${e.grade}` : ''}`);
      embryoDay = Math.max(...chosen.map((e) => e.day));
    }
    if (items.length > 1 && (b.justification ?? '').trim().length < 10) throw badRequest('Transfert de plusieurs embryons : justification écrite obligatoire (10 caractères minimum)');
    const w = await requireWitness(req.user.clinicId, b.witnessEventId, c.dossier.number);
    const transferAt = new Date();
    const u = await prisma.cycle.update({
      where: { id },
      data: { stage: 'ATTENTE_HCG', transferAt, embryosTransferred: items.length, transferDetails: { items, embryoDay, catheter: b.catheter, difficulty: b.difficulty, justification: b.justification, note: b.note, witness: w.id } },
    });
    await audit(req, 'TRANSFER', 'Cycle', id, { items, witness: w.id });
    return { ...u, hcgDueAt: hcgDueDate(u) };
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

/** Date conseillée du dosage de β-hCG : J+11 après un blastocyste (J5/J6), J+14 après un embryon J2/J3. */
export function hcgDueDate(c: { transferAt: Date | null; transferDetails: unknown }) {
  if (!c.transferAt) return null;
  const day = (c.transferDetails as { embryoDay?: number } | null)?.embryoDay ?? 5;
  return new Date(c.transferAt.getTime() + (day >= 5 ? 11 : 14) * 86_400_000);
}
