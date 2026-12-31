import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { clinicTz } from '../lib/time.js';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, notFound, parse } from '../lib/errors.js';
import { nextNumber } from '../lib/numbering.js';
import { requireWitness } from './traceability.js';
import { ageAt, eddFromTransfer, gaDaysFromCrl, gaDaysFromTransfer, saLabel, spermConclusion, techniqueFromTms, WHO_2021 } from '../domain/clinical.js';

const DAY = 86_400_000;
const embryoDayOf = (details: unknown) => (details as { embryoDay?: number } | null)?.embryoDay ?? 5;

// ───────────── Grossesse ─────────────
export async function pregnancyRoutes(app: FastifyInstance) {
  async function pregnancyView(clinicId: string, cycleId: string) {
    const c = await prisma.cycle.findFirst({ where: { id: cycleId, clinicId }, include: { pregnancyEchos: { orderBy: { performedAt: 'asc' } }, hcg: { orderBy: { takenAt: 'asc' } }, dossier: { include: { woman: true, partner: true, referent: { select: { name: true } } } } } });
    if (!c) throw notFound('Cycle');
    const embryoDay = embryoDayOf(c.transferDetails);
    const tz = await clinicTz(clinicId);
    const echos = c.pregnancyEchos.map((e) => {
      const byCrl = e.crlMm != null ? gaDaysFromCrl(Number(e.crlMm)) : null;
      const byTransfer = c.transferAt ? gaDaysFromTransfer(c.transferAt, embryoDay, e.performedAt, tz) : null;
      return { ...e, gaDays: byCrl ?? byTransfer, gaLabel: (byCrl ?? byTransfer) != null ? saLabel((byCrl ?? byTransfer)!) : null, gaSource: byCrl != null ? 'LCC' : 'transfert', gapDays: byCrl != null && byTransfer != null ? byCrl - byTransfer : null };
    });
    const last = echos[echos.length - 1];
    const gaToday = c.transferAt ? gaDaysFromTransfer(c.transferAt, embryoDay, new Date(), tz) : null;
    return {
      cycle: { id: c.id, technique: c.technique, stage: c.stage, outcome: c.outcome, transferAt: c.transferAt, embryosTransferred: c.embryosTransferred, transferDetails: c.transferDetails, closedAt: c.closedAt },
      dossier: c.dossier, hcg: c.hcg, echos,
      edd: c.transferAt ? eddFromTransfer(c.transferAt, embryoDay) : null,
      gaToday, gaTodayLabel: gaToday != null ? saLabel(gaToday) : null,
      multiple: !!last && last.embryos > 1, ectopic: echos.some((e) => e.location !== 'INTRA_UTERINE'),
      viable: !!last && last.heartbeat && last.location === 'INTRA_UTERINE',
      // Relais vers l'obstétricien conseillé une fois l'activité cardiaque confirmée, vers 8–12 SA
      relayReady: !!last && last.heartbeat && (gaToday ?? 0) >= 56,
    };
  }

  app.get('/cycles/:id/pregnancy', guard(app, R.clinique), async (req) => {
    const { id } = req.params as { id: string };
    return pregnancyView(req.user.clinicId, id);
  });

  app.post('/cycles/:id/pregnancy-echos', guard(app, R.clinique), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({
      performedAt: z.coerce.date().optional(), sacs: z.number().int().min(0).max(5), embryos: z.number().int().min(0).max(5),
      heartbeat: z.boolean(), crlMm: z.number().min(0.5).max(90).optional(), bpm: z.number().int().min(40).max(220).optional(),
      location: z.enum(['INTRA_UTERINE', 'EXTRA_UTERINE', 'INDETERMINEE']).default('INTRA_UTERINE'), notes: z.string().max(2000).optional(),
    }).refine((x) => x.embryos <= Math.max(x.sacs, 1) * 2, { message: 'Nombre d’embryons incohérent avec le nombre de sacs', path: ['embryos'] })
      .refine((x) => !x.heartbeat || x.embryos > 0, { message: 'Activité cardiaque sans embryon visible', path: ['heartbeat'] }), req.body);
    const c = await prisma.cycle.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!c) throw notFound('Cycle');
    if (!['GROSSESSE', 'ATTENTE_HCG'].includes(c.stage) || (c.closedAt && c.outcome !== 'GROSSESSE_EVOLUTIVE')) throw badRequest('Échographie de grossesse possible uniquement après une β-hCG positive');
    const e = await prisma.pregnancyEcho.create({ data: { ...b, cycleId: id, authorId: req.user.sub } });
    // Première écho positive : le cycle passe en suivi de grossesse
    if (c.stage === 'ATTENTE_HCG' && b.sacs > 0 && b.location === 'INTRA_UTERINE') await prisma.cycle.update({ where: { id }, data: { stage: 'GROSSESSE', outcome: 'GROSSESSE_EVOLUTIVE' } });
    await audit(req, 'CREATE', 'PregnancyEcho', e.id, { cycleId: id, heartbeat: b.heartbeat, embryos: b.embryos });
    return reply.code(201).send(await pregnancyView(req.user.clinicId, id));
  });
}

// ───────────── Andrologie ─────────────
const spermBody = z.object({
  patientId: z.string(), cycleId: z.string().optional(), collectedAt: z.coerce.date(), abstinenceDays: z.number().int().min(0).max(30).optional(),
  volumeMl: z.number().min(0).max(15), concentration: z.number().min(0).max(500), progressivePct: z.number().int().min(0).max(100),
  totalMotilityPct: z.number().int().min(0).max(100).optional(), normalFormsPct: z.number().int().min(0).max(100).optional(), vitalityPct: z.number().int().min(0).max(100).optional(),
  tmsMillions: z.number().min(0).max(500).optional(), preparation: z.string().max(200).optional(), witnessEventId: z.string().optional(),
}).refine((x) => x.totalMotilityPct == null || x.totalMotilityPct >= x.progressivePct, { message: 'La mobilité totale ne peut pas être inférieure à la mobilité progressive', path: ['totalMotilityPct'] });

const withInterpretation = <T extends { volumeMl: unknown; concentration: unknown; progressivePct: number; totalMotilityPct: number | null; normalFormsPct: number | null; vitalityPct: number | null; tmsMillions: unknown }>(a: T) => {
  const v = { volumeMl: Number(a.volumeMl), concentration: Number(a.concentration), progressivePct: a.progressivePct, totalMotilityPct: a.totalMotilityPct, normalFormsPct: a.normalFormsPct, vitalityPct: a.vitalityPct };
  const r = spermConclusion(v);
  return { ...a, totalCount: r.total, flags: r.flags, orientation: techniqueFromTms(a.tmsMillions == null ? null : Number(a.tmsMillions)), references: WHO_2021 };
};

export async function andrologyRoutes(app: FastifyInstance) {
  app.get('/sperm-analyses', guard(app, R.labo), async (req) => {
    const { dossierId } = parse(z.object({ dossierId: z.string().optional() }), req.query);
    const rows = await prisma.spermAnalysis.findMany({ where: { clinicId: req.user.clinicId, dossierId }, orderBy: { collectedAt: 'desc' }, take: 100 });
    const people = new Map((await prisma.patient.findMany({ where: { id: { in: rows.map((r) => r.patientId) } }, select: { id: true, firstName: true, lastName: true } })).map((p) => [p.id, p]));
    const dossiers = new Map((await prisma.dossier.findMany({ where: { id: { in: rows.map((r) => r.dossierId) } }, select: { id: true, number: true } })).map((d) => [d.id, d]));
    return rows.map((r) => ({ ...withInterpretation(r), patient: people.get(r.patientId), dossier: dossiers.get(r.dossierId) }));
  });

  /** Enregistrement d'un spermogramme. Identité de l'échantillon contrôlée par témoin (numéro de dossier scanné). */
  app.post('/dossiers/:id/sperm-analyses', guard(app, R.laboEcriture), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(spermBody, req.body);
    const d = await prisma.dossier.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { woman: true, partner: true } });
    if (!d) throw notFound('Dossier');
    const person = [d.woman, d.partner].find((p) => p?.id === b.patientId);
    if (!person) throw badRequest("Cette personne n'appartient pas au dossier");
    if (person.sex !== 'M') throw badRequest('Spermogramme : choisir le conjoint (ou enregistrer le donneur dans son propre dossier)');
    if (b.cycleId && !(await prisma.cycle.findFirst({ where: { id: b.cycleId, dossierId: id } }))) throw badRequest('Cycle étranger au dossier');
    const w = await requireWitness(req.user.clinicId, b.witnessEventId, d.number);
    const { witnessEventId: _w, ...data } = b;
    const r = spermConclusion({ ...data });
    const a = await prisma.spermAnalysis.create({ data: { ...data, clinicId: req.user.clinicId, dossierId: id, conclusion: r.conclusion, witnessEventId: w.id, authorId: req.user.sub } });
    await audit(req, 'CREATE', 'SpermAnalysis', a.id, { dossierId: id, conclusion: r.conclusion, witness: w.id });
    return reply.code(201).send(withInterpretation(a));
  });
}

// ───────────── AMP-vigilance ─────────────
const typeEnum = z.enum(['HSO', 'COMPLICATION_PONCTION', 'INFECTION', 'INCIDENT_CUVE', 'ERREUR_ATTRIBUTION', 'PERTE_ECHANTILLON', 'AUTRE']);
const withDeadline = <T extends { severity: string; reportDueAt: Date | null; reportedAt: Date | null; status: string }>(e: T) => ({
  ...e, reportOverdue: e.severity === 'GRAVE' && !e.reportedAt && !!e.reportDueAt && e.reportDueAt.getTime() < Date.now(),
});

export async function vigilanceRoutes(app: FastifyInstance) {
  app.get('/adverse-events', guard(app, R.soignants), async (req) => {
    const { status } = parse(z.object({ status: z.enum(['DECLARE', 'EN_ANALYSE', 'CLOS', 'OUVERTS']).optional() }), req.query);
    const rows = await prisma.adverseEvent.findMany({ where: { clinicId: req.user.clinicId, ...(status === 'OUVERTS' ? { status: { not: 'CLOS' } } : status ? { status } : {}) }, orderBy: { createdAt: 'desc' }, take: 200 });
    const dossiers = new Map((await prisma.dossier.findMany({ where: { id: { in: rows.map((r) => r.dossierId).filter((x): x is string => !!x) } }, select: { id: true, number: true, woman: { select: { firstName: true, lastName: true } } } })).map((d) => [d.id, d]));
    return rows.map((r) => ({ ...withDeadline(r), dossier: r.dossierId ? dossiers.get(r.dossierId) ?? null : null }));
  });

  /** Déclaration interne. Grave : échéance de déclaration à l'autorité sanitaire fixée à 48 h. */
  app.post('/adverse-events', guard(app, R.soignants), async (req, reply) => {
    const b = parse(z.object({ type: typeEnum, severity: z.enum(['GRAVE', 'MODERE', 'MINEUR']), occurredAt: z.coerce.date(), dossierId: z.string().optional(), description: z.string().min(10, 'Description d’au moins 10 caractères'), immediateActions: z.string().optional() }), req.body);
    if (b.occurredAt.getTime() > Date.now() + 60_000) throw badRequest('La date de survenue ne peut pas être dans le futur');
    if (b.dossierId && !(await prisma.dossier.findFirst({ where: { id: b.dossierId, clinicId: req.user.clinicId } }))) throw notFound('Dossier');
    const e = await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, req.user.clinicId, 'EI', 3);
      const created = await tx.adverseEvent.create({ data: { ...b, clinicId: req.user.clinicId, number, authorId: req.user.sub, reportDueAt: b.severity === 'GRAVE' ? new Date(Date.now() + 48 * 3_600_000) : null } });
      await audit(req, 'CREATE', 'AdverseEvent', created.id, { number, type: b.type, severity: b.severity }, tx);
      return created;
    });
    return reply.code(201).send(withDeadline(e));
  });

  app.patch('/adverse-events/:id', guard(app, R.soignants), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ immediateActions: z.string().optional(), rootCause: z.string().optional(), correctiveActions: z.string().optional() }), req.body);
    const e = await prisma.adverseEvent.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!e) throw notFound('Événement');
    if (e.status === 'CLOS') throw conflict('Événement clos');
    const u = await prisma.adverseEvent.update({ where: { id }, data: { ...b, status: 'EN_ANALYSE' } });
    await audit(req, 'UPDATE', 'AdverseEvent', id, Object.keys(b));
    return withDeadline(u);
  });

  /** Déclaration transmise à l'autorité sanitaire (MSPP ou autorité compétente), avec sa référence. */
  app.post('/adverse-events/:id/report', guard(app, [...R.medecin, ...R.direction]), async (req) => {
    const { id } = req.params as { id: string };
    const { reference } = parse(z.object({ reference: z.string().min(3) }), req.body);
    const e = await prisma.adverseEvent.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!e) throw notFound('Événement');
    if (e.reportedAt) throw conflict('Déjà déclaré');
    const u = await prisma.adverseEvent.update({ where: { id }, data: { reportedAt: new Date(), reportReference: reference } });
    await audit(req, 'REPORT', 'AdverseEvent', id, { reference });
    return withDeadline(u);
  });

  /** Clôture : cause identifiée et actions correctives obligatoires ; événement grave déclaré au préalable. */
  app.post('/adverse-events/:id/close', guard(app, [...R.medecin, ...R.direction]), async (req) => {
    const { id } = req.params as { id: string };
    const e = await prisma.adverseEvent.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!e) throw notFound('Événement');
    if (e.status === 'CLOS') throw conflict('Déjà clos');
    if (!e.rootCause?.trim() || !e.correctiveActions?.trim()) throw badRequest('Renseigner la cause et les actions correctives avant de clore');
    if (e.severity === 'GRAVE' && !e.reportedAt) throw badRequest('Événement grave : déclarer d’abord à l’autorité sanitaire');
    const u = await prisma.adverseEvent.update({ where: { id }, data: { status: 'CLOS', closedAt: new Date() } });
    await audit(req, 'CLOSE', 'AdverseEvent', id);
    return withDeadline(u);
  });
}

// ───────────── Statistiques ─────────────
const AGE_BANDS = [{ id: '<35', max: 34 }, { id: '35-37', max: 37 }, { id: '38-40', max: 40 }, { id: '>40', max: 200 }];
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);

async function computeStats(clinicId: string, from: Date, to: Date) {
  const cycles = await prisma.cycle.findMany({
    where: { clinicId, startedAt: { gte: from, lt: to } },
    include: { embryos: true, pregnancyEchos: true, dossier: { select: { woman: { select: { birthDate: true } } } } },
  });
  const ohss = await prisma.adverseEvent.count({ where: { clinicId, type: 'HSO', occurredAt: { gte: from, lt: to } } });
  const fresh = cycles.filter((c) => c.technique !== 'TEC' && c.technique !== 'IIU');
  const opu = fresh.filter((c) => c.oocytes != null);
  const sum = (xs: (number | null | undefined)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);
  const withLab = opu.filter((c) => c.mii != null && c.fertilized != null);
  const blasto = withLab.reduce((a, c) => a + c.embryos.filter((e) => e.day >= 5 && /^\d/.test(e.grade ?? '')).length, 0);
  const transfers = cycles.filter((c) => c.transferAt);
  const clinical = (c: (typeof cycles)[number]) => c.pregnancyEchos.some((e) => e.heartbeat && e.location === 'INTRA_UTERINE');
  const pregnancies = transfers.filter(clinical);
  const multiples = pregnancies.filter((c) => Math.max(...c.pregnancyEchos.map((e) => e.embryos)) > 1);

  const byAge = AGE_BANDS.map((band, i) => {
    const inBand = (c: (typeof cycles)[number]) => { const a = ageAt(c.dossier.woman.birthDate, c.startedAt); return a <= band.max && (i === 0 || a > AGE_BANDS[i - 1].max); };
    const tr = transfers.filter(inBand);
    const pg = tr.filter(clinical);
    return { band: band.id, cycles: cycles.filter(inBand).length, transfers: tr.length, pregnancies: pg.length, ratePerTransfer: pct(pg.length, tr.length) };
  });
  const byTechnique = ['ICSI', 'FIV', 'TEC', 'IIU', 'FIV_DO', 'PRESERVATION'].map((t) => {
    const cs = cycles.filter((c) => c.technique === t);
    const tr = cs.filter((c) => c.transferAt);
    return { technique: t, cycles: cs.length, transfers: tr.length, pregnancies: tr.filter(clinical).length, ratePerTransfer: pct(tr.filter(clinical).length, tr.length) };
  }).filter((x) => x.cycles > 0);

  return {
    period: { from, to },
    cyclesStarted: cycles.length,
    opu: opu.length, oocytesMean: opu.length ? Math.round((sum(opu.map((c) => c.oocytes)) / opu.length) * 10) / 10 : null,
    fertilizationRate: pct(sum(withLab.map((c) => c.fertilized)), sum(withLab.map((c) => c.mii))),
    blastulationRate: pct(blasto, sum(withLab.map((c) => c.fertilized))),
    transfers: transfers.length, embryosPerTransfer: transfers.length ? Math.round((sum(transfers.map((c) => c.embryosTransferred)) / transfers.length) * 100) / 100 : null,
    clinicalPregnancies: pregnancies.length, pregnancyRatePerTransfer: pct(pregnancies.length, transfers.length), pregnancyRatePerOpu: pct(pregnancies.filter((c) => c.technique !== 'TEC').length, opu.length),
    multiplePregnancyRate: pct(multiples.length, pregnancies.length),
    cancelled: cycles.filter((c) => c.outcome === 'ANNULE').length, cancellationRate: pct(cycles.filter((c) => c.outcome === 'ANNULE').length, cycles.length),
    freezeAll: cycles.filter((c) => c.outcome === 'FREEZE_ALL').length, ohssEvents: ohss,
    byAge, byTechnique,
  };
}

export async function statsRoutes(app: FastifyInstance) {
  const range = (q: unknown) => {
    const f = parse(z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }), q);
    const to = f.to ? new Date(f.to.getTime() + DAY) : new Date(Date.now() + DAY);
    const from = f.from ?? new Date(to.getTime() - 366 * DAY);
    if (from >= to) throw badRequest('Période invalide');
    return { from, to };
  };
  app.get('/stats', guard(app, R.labo), async (req) => { const { from, to } = range(req.query); return computeStats(req.user.clinicId, from, to); });

  /** Export CSV (séparateur « ; », compatible tableur en français). */
  app.get('/stats.csv', guard(app, R.labo), async (req, reply) => {
    const { from, to } = range(req.query);
    const s = await computeStats(req.user.clinicId, from, to);
    const rows: (string | number | null)[][] = [
      ['Indicateur', 'Valeur'], ['Période', `${from.toISOString().slice(0, 10)} → ${new Date(to.getTime() - DAY).toISOString().slice(0, 10)}`],
      ['Cycles débutés', s.cyclesStarted], ['Ponctions', s.opu], ['Ovocytes par ponction (moyenne)', s.oocytesMean], ['Taux de fécondation (%)', s.fertilizationRate],
      ['Taux de blastulation (%)', s.blastulationRate], ['Transferts', s.transfers], ['Embryons par transfert', s.embryosPerTransfer], ['Grossesses cliniques', s.clinicalPregnancies],
      ['Grossesse clinique / transfert (%)', s.pregnancyRatePerTransfer], ['Grossesse clinique / ponction (%)', s.pregnancyRatePerOpu], ['Grossesses multiples (%)', s.multiplePregnancyRate],
      ['Cycles annulés (%)', s.cancellationRate], ['Freeze-all', s.freezeAll], ['Hyperstimulations déclarées', s.ohssEvents], [],
      ['Tranche d’âge', 'Transferts', 'Grossesses', 'Taux / transfert (%)'], ...s.byAge.map((a) => [a.band, a.transfers, a.pregnancies, a.ratePerTransfer]),
    ];
    // Tableur en français : séparateur « ; », virgule décimale, BOM pour l'encodage UTF-8
    const cell = (x: string | number | null) => (x == null ? '' : typeof x === 'number' ? String(x).replace('.', ',') : x.replace(/;/g, ','));
    const csv = '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
    await audit(req, 'EXPORT', 'Stats', null, { from, to });
    return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="artis-indicateurs-${from.toISOString().slice(0, 10)}.csv"`).send(csv);
  });
}
