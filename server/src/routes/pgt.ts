import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma, type PgtIndication, type PgtResult } from '@prisma/client';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, notFound, parse } from '../lib/errors.js';
import { nextNumber } from '../lib/numbering.js';
import { ageAt } from '../domain/clinical.js';
import { requireWitness } from './traceability.js';

// Diagnostic préimplantatoire : biopsie du trophectoderme sous double contrôle, vitrification,
// envoi groupé au laboratoire de génétique partenaire (souvent à l'étranger), saisie des résultats.
// Un embryon biopsié ne peut être décongelé ni transféré sans résultat compatible.

/** Résultats admis selon l'indication. */
export const RESULTS_FOR: Record<PgtIndication, PgtResult[]> = {
  PGT_A: ['EUPLOIDE', 'ANEUPLOIDE', 'MOSAIQUE', 'NON_CONCLUANT'],
  PGT_SR: ['EUPLOIDE', 'ANEUPLOIDE', 'MOSAIQUE', 'NON_CONCLUANT'],
  PGT_M: ['INDEMNE', 'ATTEINT', 'NON_CONCLUANT'],
};
const BLOCKING: PgtResult[] = ['ANEUPLOIDE', 'ATTEINT'];
const NEEDS_ACK: PgtResult[] = ['MOSAIQUE', 'NON_CONCLUANT'];
export const resultLabel: Record<PgtResult, string> = { EUPLOIDE: 'euploïde', ANEUPLOIDE: 'aneuploïde', MOSAIQUE: 'mosaïque', INDEMNE: 'indemne', ATTEINT: 'atteint', NON_CONCLUANT: 'non concluant' };

/**
 * Contrôle PGT des paillettes avant décongélation ou transfert.
 * · résultat en attente, aneuploïde ou atteint : refus ;
 * · mosaïque ou non concluant : accord explicite (ack) requis, avec justification écrite pour un transfert.
 */
export async function pgtGate(strawIds: string[], opts: { ack?: boolean; justification?: string; transfer?: boolean }) {
  if (!strawIds.length) return [];
  const rows = await prisma.pgtBiopsy.findMany({ where: { strawId: { in: strawIds } } });
  if (!rows.length) return [];
  const straws = await prisma.straw.findMany({ where: { id: { in: rows.map((r) => r.strawId!) } }, select: { id: true, code: true } });
  const code = (id: string | null) => straws.find((s) => s.id === id)?.code ?? '?';
  const pending = rows.filter((r) => !r.result);
  if (pending.length) throw badRequest(`Résultat PGT en attente pour ${pending.map((r) => code(r.strawId)).join(', ')}`);
  const blocked = rows.filter((r) => BLOCKING.includes(r.result!));
  if (blocked.length) throw badRequest(`Embryon ${blocked.map((r) => `${code(r.strawId)} (${resultLabel[r.result!]})`).join(', ')} : non transférable`);
  const special = rows.filter((r) => NEEDS_ACK.includes(r.result!));
  if (special.length) {
    const list = special.map((r) => `${code(r.strawId)} (${resultLabel[r.result!]})`).join(', ');
    if (!opts.ack) throw badRequest(`Résultat PGT ${list} : accord explicite requis après information du couple`);
    if (opts.transfer && (opts.justification ?? '').trim().length < 10) throw badRequest(`Transfert d’un embryon ${list} : justification écrite obligatoire`);
  }
  return rows.map((r) => ({ straw: code(r.strawId), result: r.result }));
}

const biopsyInclude = {
  shipment: { select: { id: true, number: true, lab: true, sentAt: true, tracking: true, carrier: true } },
} satisfies Prisma.PgtBiopsyInclude;

async function decorate(rows: Prisma.PgtBiopsyGetPayload<{ include: typeof biopsyInclude }>[]) {
  const [embryos, straws, dossiers] = await Promise.all([
    prisma.embryo.findMany({ where: { id: { in: rows.map((r) => r.embryoId) } }, select: { id: true, label: true, day: true, grade: true } }),
    prisma.straw.findMany({ where: { id: { in: rows.map((r) => r.strawId).filter((x): x is string => !!x) } }, select: { id: true, code: true, status: true } }),
    prisma.dossier.findMany({ where: { id: { in: rows.map((r) => r.dossierId) } }, select: { id: true, number: true, woman: { select: { firstName: true, lastName: true } } } }),
  ]);
  return rows.map((r) => {
    const d = dossiers.find((x) => x.id === r.dossierId)!;
    return { ...r, embryo: embryos.find((e) => e.id === r.embryoId) ?? null, straw: straws.find((s) => s.id === r.strawId) ?? null, dossier: { id: d.id, number: d.number, patient: `${d.woman.firstName} ${d.woman.lastName}` } };
  });
}

export async function pgtRoutes(app: FastifyInstance) {
  /** Poste de biopsie : cycles en cours avec des embryons désignés pour biopsie. */
  app.get('/pgt/worklist', guard(app, R.labo), async (req) => {
    const cycles = await prisma.cycle.findMany({
      where: { clinicId: req.user.clinicId, closedAt: null, embryos: { some: { fate: 'BIOPSIE' } } },
      include: { embryos: { orderBy: { label: 'asc' } }, dossier: { include: { woman: { select: { firstName: true, lastName: true, birthDate: true } } } } },
    });
    const biopsies = await prisma.pgtBiopsy.findMany({ where: { cycleId: { in: cycles.map((c) => c.id) } } });
    const consents = await prisma.consent.findMany({ where: { dossierId: { in: cycles.map((c) => c.dossierId) }, type: 'PGT' }, select: { dossierId: true, status: true } });
    const straws = await prisma.straw.findMany({ where: { id: { in: biopsies.map((b) => b.strawId).filter((x): x is string => !!x) } }, select: { id: true, code: true } });
    return cycles.map((c) => ({
      cycleId: c.id, dossierId: c.dossierId, number: c.dossier.number, attempt: c.attempt, technique: c.technique, stage: c.stage,
      patient: `${c.dossier.woman.firstName} ${c.dossier.woman.lastName}`, age: ageAt(c.dossier.woman.birthDate),
      consent: consents.find((x) => x.dossierId === c.dossierId && x.status === 'SIGNE') ? 'SIGNE' : consents.some((x) => x.dossierId === c.dossierId) ? 'A_RECUEILLIR' : 'ABSENT',
      embryos: c.embryos.filter((e) => e.fate === 'BIOPSIE' || biopsies.some((b) => b.embryoId === e.id)).map((e) => ({
        id: e.id, label: e.label, day: e.day, grade: e.grade,
        biopsy: ((b) => (b ? { ...b, strawCode: straws.find((s) => s.id === b.strawId)?.code ?? null } : null))(biopsies.find((b) => b.embryoId === e.id)),
      })),
    }));
  });

  app.get('/pgt/biopsies', guard(app, R.labo), async (req) => {
    const { status } = parse(z.object({ status: z.enum(['BIOPSIE', 'ENVOYE', 'RESULTAT']).optional() }), req.query);
    const rows = await prisma.pgtBiopsy.findMany({ where: { clinicId: req.user.clinicId, ...(status ? { status } : {}) }, include: biopsyInclude, orderBy: [{ biopsiedAt: 'desc' }, { tubeCode: 'asc' }], take: 300 });
    return decorate(rows);
  });

  app.get('/dossiers/:id/pgt', guard(app, R.soignants), async (req) => {
    const { id } = req.params as { id: string };
    const rows = await prisma.pgtBiopsy.findMany({ where: { dossierId: id, clinicId: req.user.clinicId }, include: biopsyInclude, orderBy: { tubeCode: 'asc' } });
    return decorate(rows);
  });

  /** Biopsie d'un blastocyste désigné, sous double contrôle (le témoin scanne le tube). */
  app.post('/cycles/:id/pgt/biopsies', guard(app, R.laboEcriture), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ embryoLabel: z.string(), indication: z.enum(['PGT_A', 'PGT_M', 'PGT_SR']), cells: z.number().int().min(1).max(20), witnessEventId: z.string().optional() }), req.body);
    const c = await prisma.cycle.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { dossier: true, embryos: true } });
    if (!c) throw notFound('Cycle');
    if (c.closedAt) throw conflict('Cycle clos');
    const e = c.embryos.find((x) => x.label === b.embryoLabel);
    if (!e) throw notFound('Embryon');
    if (e.fate !== 'BIOPSIE') throw badRequest(`${e.label} n’est pas désigné pour une biopsie (laboratoire d’embryologie)`);
    if (e.day < 5 || e.day > 7) throw badRequest('Biopsie du trophectoderme : blastocyste J5 à J7 uniquement');
    if (!/^[3-6][A-C][A-C]$/.test(e.grade ?? '')) throw badRequest(`Blastocyste d’expansion 3 ou plus requis (grade actuel : ${e.grade ?? 'non renseigné'})`);
    const consent = await prisma.consent.findFirst({ where: { dossierId: c.dossierId, type: 'PGT', status: 'SIGNE' } });
    if (!consent) throw badRequest('Consentement au diagnostic préimplantatoire non signé');
    const tubeCode = `PGT-${c.dossier.number.slice(4)}-${c.attempt}-${e.label}`;
    const w = await requireWitness(req.user.clinicId, b.witnessEventId, tubeCode);
    try {
      const row = await prisma.pgtBiopsy.create({ data: { clinicId: req.user.clinicId, cycleId: c.id, embryoId: e.id, dossierId: c.dossierId, tubeCode, indication: b.indication, cells: b.cells, operatorId: req.user.sub, witnessEventId: w.id } });
      await audit(req, 'PGT_BIOPSY', 'PgtBiopsy', row.id, { tubeCode, indication: b.indication, cells: b.cells, witness: w.id });
      return reply.code(201).send({ ...row, warning: b.cells < 3 ? 'Prélèvement pauvre (< 3 cellules) : risque de résultat non concluant' : b.cells > 10 ? 'Prélèvement important (> 10 cellules)' : null });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw conflict(`${e.label} déjà biopsié`);
      throw err;
    }
  });

  /** Rattache la paillette de vitrification post-biopsie. */
  app.post('/pgt/biopsies/:id/straw', guard(app, R.laboEcriture), async (req) => {
    const { id } = req.params as { id: string };
    const { strawId } = parse(z.object({ strawId: z.string() }), req.body);
    const bx = await prisma.pgtBiopsy.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!bx) throw notFound('Biopsie');
    if (bx.strawId) throw conflict('Paillette déjà rattachée');
    const s = await prisma.straw.findFirst({ where: { id: strawId, clinicId: req.user.clinicId } });
    if (!s) throw notFound('Paillette');
    if (s.type !== 'EMBRYON' || s.dossierId !== bx.dossierId || s.status !== 'STOCKEE') throw badRequest('Paillette d’embryon du même dossier, en stock, requise');
    try {
      const u = await prisma.pgtBiopsy.update({ where: { id }, data: { strawId } });
      await audit(req, 'PGT_STRAW', 'PgtBiopsy', id, { straw: s.code });
      return u;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw conflict(`Paillette ${s.code} déjà rattachée à une autre biopsie`);
      throw err;
    }
  });

  app.get('/pgt/shipments', guard(app, R.labo), async (req) => {
    const rows = await prisma.pgtShipment.findMany({ where: { clinicId: req.user.clinicId }, include: { biopsies: { select: { status: true } } }, orderBy: { sentAt: 'desc' }, take: 50 });
    return rows.map(({ biopsies, ...s }) => ({ ...s, count: biopsies.length, results: biopsies.filter((x) => x.status === 'RESULTAT').length }));
  });

  /** Envoi groupé : uniquement des prélèvements dont l'embryon est vitrifié. */
  app.post('/pgt/shipments', guard(app, R.laboEcriture), async (req, reply) => {
    const b = parse(z.object({ lab: z.string().min(3).max(120), carrier: z.string().max(60).optional(), tracking: z.string().max(60).optional(), biopsyIds: z.array(z.string()).min(1) }), req.body);
    const rows = await prisma.pgtBiopsy.findMany({ where: { id: { in: b.biopsyIds }, clinicId: req.user.clinicId } });
    if (rows.length !== b.biopsyIds.length) throw notFound('Biopsie');
    const sent = rows.filter((r) => r.status !== 'BIOPSIE');
    if (sent.length) throw conflict(`Déjà envoyé : ${sent.map((r) => r.tubeCode).join(', ')}`);
    const notFrozen = rows.filter((r) => !r.strawId);
    if (notFrozen.length) throw badRequest(`Embryon non vitrifié : ${notFrozen.map((r) => r.tubeCode).join(', ')}. Rattacher la paillette avant l’envoi.`);
    const s = await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, req.user.clinicId, 'ENV', 3);
      const created = await tx.pgtShipment.create({ data: { clinicId: req.user.clinicId, number, lab: b.lab, carrier: b.carrier, tracking: b.tracking, createdBy: req.user.sub } });
      await tx.pgtBiopsy.updateMany({ where: { id: { in: b.biopsyIds } }, data: { shipmentId: created.id, status: 'ENVOYE' } });
      await audit(req, 'PGT_SHIP', 'PgtShipment', created.id, { number, lab: b.lab, tubes: rows.map((r) => r.tubeCode) }, tx);
      return created;
    });
    return reply.code(201).send({ ...s, count: rows.length });
  });

  /** Résultat du laboratoire de génétique, cohérent avec l'indication. */
  app.post('/pgt/biopsies/:id/result', guard(app, R.laboEcriture), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ result: z.enum(['EUPLOIDE', 'ANEUPLOIDE', 'MOSAIQUE', 'INDEMNE', 'ATTEINT', 'NON_CONCLUANT']), detail: z.string().max(500).optional() }), req.body);
    const bx = await prisma.pgtBiopsy.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!bx) throw notFound('Biopsie');
    if (bx.status === 'BIOPSIE') throw badRequest('Prélèvement non encore envoyé au laboratoire');
    if (bx.status === 'RESULTAT') throw conflict('Résultat déjà enregistré');
    if (!RESULTS_FOR[bx.indication].includes(b.result)) throw badRequest(`Résultat « ${resultLabel[b.result]} » incompatible avec l’indication ${bx.indication.replace('_', '-')}`);
    if (b.result === 'MOSAIQUE' && (b.detail ?? '').trim().length < 3) throw badRequest('Mosaïque : préciser le chromosome et le taux');
    const u = await prisma.pgtBiopsy.update({ where: { id }, data: { result: b.result, resultDetail: b.detail, resultAt: new Date(), resultById: req.user.sub, status: 'RESULTAT' } });
    await audit(req, 'PGT_RESULT', 'PgtBiopsy', id, { tubeCode: bx.tubeCode, result: b.result, detail: b.detail });
    return u;
  });
}
