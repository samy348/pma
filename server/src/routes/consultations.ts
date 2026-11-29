import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { HttpError, badRequest, forbidden, notFound, parse } from '../lib/errors.js';

const vitals = z.object({
  poidsKg: z.number().min(20).max(300).optional(),
  tailleCm: z.number().min(100).max(230).optional(),
  taSys: z.number().int().min(50).max(260).optional(),
  taDia: z.number().int().min(30).max(160).optional(),
  pouls: z.number().int().min(20).max(250).optional(),
  tempC: z.number().min(30).max(45).optional(),
}).strict();

const body = z.object({
  patientId: z.string(),
  type: z.enum(['PREMIERE', 'SUIVI', 'ANNONCE', 'PRE_ANESTHESIE', 'PSYCHOLOGUE', 'TELECONSULTATION', 'AUTRE']),
  at: z.coerce.date().optional(),
  motif: z.string().min(2).max(300),
  history: z.string().max(10_000).optional(),
  vitals: vitals.optional(),
  exam: z.string().max(10_000).optional(),
  conclusion: z.string().max(5_000).optional(),
  plan: z.string().max(5_000).optional(),
  nextVisitAt: z.coerce.date().optional(),
});

/** Calcule l'IMC à partir des constantes saisies. */
function withBmi(v?: z.infer<typeof vitals>) {
  if (!v) return undefined;
  const imc = v.poidsKg && v.tailleCm ? Math.round((v.poidsKg / (v.tailleCm / 100) ** 2) * 10) / 10 : undefined;
  return { ...v, ...(imc ? { imc } : {}) } as Prisma.InputJsonValue;
}

const include = { author: { select: { id: true, name: true, role: true } }, patient: { select: { id: true, firstName: true, lastName: true } }, amendments: { select: { id: true, at: true, status: true } } } as const;

export async function consultationRoutes(app: FastifyInstance) {
  /** Vérifie que le dossier appartient à la clinique et que la personne vue fait partie du dossier. */
  async function checkDossier(clinicId: string, dossierId: string, patientId?: string) {
    const d = await prisma.dossier.findFirst({ where: { id: dossierId, clinicId } });
    if (!d) throw notFound('Dossier');
    if (patientId && patientId !== d.womanId && patientId !== d.partnerId) throw badRequest("Cette personne n'appartient pas au dossier");
    return d;
  }

  // Historique des consultations d'un dossier (toutes personnes)
  app.get('/dossiers/:id/consultations', guard(app, R.soignants), async (req) => {
    const { id } = req.params as { id: string };
    await checkDossier(req.user.clinicId, id);
    return prisma.consultation.findMany({ where: { dossierId: id }, orderBy: { at: 'desc' }, include });
  });

  // Historique d'une personne, tous dossiers confondus
  app.get('/patients/:id/consultations', guard(app, R.soignants), async (req) => {
    const { id } = req.params as { id: string };
    return prisma.consultation.findMany({ where: { patientId: id, clinicId: req.user.clinicId }, orderBy: { at: 'desc' }, include });
  });

  app.get('/consultations/:id', guard(app, R.soignants), async (req) => {
    const { id } = req.params as { id: string };
    const c = await prisma.consultation.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { ...include, amends: { select: { id: true, at: true } } } });
    if (!c) throw notFound('Consultation');
    await audit(req, 'READ', 'Consultation', id);
    return c;
  });

  // Création (brouillon)
  app.post('/dossiers/:id/consultations', guard(app, R.soignants), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(body, req.body);
    await checkDossier(req.user.clinicId, id, b.patientId);
    const c = await prisma.consultation.create({
      data: { ...b, vitals: withBmi(b.vitals), clinicId: req.user.clinicId, dossierId: id, authorId: req.user.sub },
      include,
    });
    await audit(req, 'CREATE', 'Consultation', c.id, { dossierId: id, type: c.type });
    return reply.code(201).send(c);
  });

  // Modification d'un brouillon (par son auteur uniquement)
  app.patch('/consultations/:id', guard(app, R.soignants), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(body.omit({ patientId: true }).partial(), req.body);
    const c = await prisma.consultation.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!c) throw notFound('Consultation');
    if (c.status === 'SIGNEE') throw new HttpError(409, 'Consultation signée : créez un avenant pour la corriger');
    if (c.authorId !== req.user.sub) throw forbidden("Seul l'auteur peut modifier ce brouillon");
    const updated = await prisma.consultation.update({ where: { id }, data: { ...b, vitals: b.vitals ? withBmi(b.vitals) : undefined }, include });
    await audit(req, 'UPDATE', 'Consultation', id, Object.keys(b));
    return updated;
  });

  // Signature : la consultation devient définitive
  app.post('/consultations/:id/sign', guard(app, R.soignants), async (req) => {
    const { id } = req.params as { id: string };
    const c = await prisma.consultation.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!c) throw notFound('Consultation');
    if (c.status === 'SIGNEE') throw new HttpError(409, 'Déjà signée');
    if (c.authorId !== req.user.sub) throw forbidden("Seul l'auteur peut signer");
    if (!c.conclusion) throw badRequest('Une conclusion est requise avant signature');
    const signed = await prisma.consultation.update({ where: { id }, data: { status: 'SIGNEE', signedAt: new Date() }, include });
    await audit(req, 'SIGN', 'Consultation', id);
    return signed;
  });

  // Avenant : nouvelle consultation liée à l'originale signée
  app.post('/consultations/:id/amend', guard(app, R.soignants), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ motif: z.string().min(2), conclusion: z.string().optional(), plan: z.string().optional(), exam: z.string().optional() }), req.body);
    const orig = await prisma.consultation.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!orig) throw notFound('Consultation');
    if (orig.status !== 'SIGNEE') throw badRequest('Un brouillon se modifie directement, sans avenant');
    const a = await prisma.consultation.create({
      data: { clinicId: orig.clinicId, dossierId: orig.dossierId, patientId: orig.patientId, authorId: req.user.sub, type: orig.type, motif: `Avenant : ${b.motif}`, conclusion: b.conclusion, plan: b.plan, exam: b.exam, amendsId: orig.id },
      include,
    });
    await audit(req, 'AMEND', 'Consultation', a.id, { amends: orig.id });
    return reply.code(201).send(a);
  });

  // Suppression d'un brouillon uniquement
  app.delete('/consultations/:id', guard(app, R.soignants), async (req, reply) => {
    const { id } = req.params as { id: string };
    const c = await prisma.consultation.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!c) throw notFound('Consultation');
    if (c.status === 'SIGNEE') throw new HttpError(409, 'Une consultation signée ne peut pas être supprimée');
    if (c.authorId !== req.user.sub) throw forbidden();
    await prisma.consultation.delete({ where: { id } });
    await audit(req, 'DELETE', 'Consultation', id);
    return reply.code(204).send();
  });
}
