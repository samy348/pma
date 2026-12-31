import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Prisma, type Consent, type ConsentDecision } from '@prisma/client';
import { prisma } from '../db.js';
import { guard, R } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, notFound, parse } from '../lib/errors.js';
import { pgtGate } from './pgt.js';

// Règles de traçabilité des gamètes et embryons :
// · toute entrée ou sortie de cuve exige un double contrôle (témoin authentifié, < 30 min, code scanné)
// · une destruction exige une décision d'arrêt signée par tous les membres du dossier, confirmée après le délai de réflexion
// · une décongélation est refusée si le dernier choix signé n'est plus le projet parental

const WITNESS_MAX_AGE_MS = 30 * 60_000;
const DAY = 86_400_000;

const dossierOf = async (clinicId: string, id: string) => {
  const d = await prisma.dossier.findFirst({ where: { id, clinicId }, include: { woman: true, partner: true } });
  if (!d) throw notFound('Dossier');
  return d;
};

/** Statut affiché : un consentement non signé dont l'échéance est passée est « échu ». */
const effective = (c: Pick<Consent, 'status' | 'dueAt'>) =>
  c.status !== 'SIGNE' && c.status !== 'REFUSE' && c.dueAt && c.dueAt.getTime() < Date.now() ? 'ECHU' : c.status;

/** Contrôle témoin valide pour un code donné : concordant, authentifié, récent, même clinique. */
/**
 * Contrôles communs à toute sortie de cuve : paillette encore stockée, décision de devenir compatible,
 * contrôle PGT (sauf destruction), double contrôle authentifié incluant le code. Renvoie le contrôle témoin.
 */
export async function releaseChecks(clinicId: string, s: { id: string; code: string; dossierId: string; status: string }, status: 'DECONGELEE' | 'DETRUITE' | 'TRANSFEREE', b: { witnessEventId?: string; pgtAck?: boolean }) {
  if (s.status !== 'STOCKEE') throw conflict('Paillette déjà sortie');
  const last = await lastDecision(s.dossierId);
  if (status === 'DETRUITE') {
    const confirmed = await prisma.consent.findFirst({ where: { dossierId: s.dossierId, status: 'SIGNE', decision: 'ARRET_CONSERVATION', confirmsId: { not: null } } });
    if (!confirmed || last?.decision !== 'ARRET_CONSERVATION') throw badRequest("Destruction impossible : il faut une décision d'arrêt de conservation signée puis confirmée après le délai de réflexion");
  } else if (last && last.decision !== 'MAINTIEN_PROJET') {
    throw badRequest(`Sortie refusée : la dernière décision signée pour ce dossier est « ${decisionLabel[last.decision!]} »`);
  }
  if (status !== 'DETRUITE') await pgtGate([s.id], { ack: b.pgtAck });
  return requireWitness(clinicId, b.witnessEventId, s.code);
}

export async function requireWitness(clinicId: string, witnessEventId: string | undefined, code: string) {
  if (!witnessEventId) throw badRequest('Double contrôle (témoin) requis');
  const w = await prisma.witnessEvent.findFirst({ where: { id: witnessEventId, clinicId } });
  if (!w || !w.ok || !w.witnessVerified || !w.scanned.includes(code) || Date.now() - w.at.getTime() > WITNESS_MAX_AGE_MS) {
    throw badRequest(`Contrôle témoin concordant, authentifié et récent (< 30 min) requis pour ${code}`);
  }
  return w;
}

/** Dernière décision signée sur le devenir des gamètes / embryons d'un dossier. */
async function lastDecision(dossierId: string) {
  return prisma.consent.findFirst({ where: { dossierId, status: 'SIGNE', decision: { not: null } }, orderBy: { signedAt: 'desc' } });
}

// ───────────── Témoin électronique ─────────────
export async function witnessRoutes(app: FastifyInstance) {
  app.get('/witness', guard(app, R.labo), async (req) => {
    const { onlyDiscord } = parse(z.object({ onlyDiscord: z.coerce.boolean().optional() }), req.query);
    return prisma.witnessEvent.findMany({ where: { clinicId: req.user.clinicId, ...(onlyDiscord ? { ok: false } : {}) }, include: { operator: { select: { name: true } }, witness: { select: { name: true } } }, orderBy: { at: 'desc' }, take: 200 });
  });

  /**
   * Concordance calculée par le serveur : chaque identifiant attendu doit avoir été scanné, et rien d'autre.
   * Le témoin s'authentifie avec son propre mot de passe (witnessCredentials) ; sans cela le contrôle est
   * enregistré mais non « vérifié » et ne permet aucun mouvement de cuve.
   */
  app.post('/witness', { ...guard(app, R.soignants), config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = parse(z.object({
      step: z.string().min(2), detail: z.string().optional(),
      expected: z.array(z.string().min(1)).min(1), scanned: z.array(z.string()),
      witnessId: z.string().optional(),
      witnessCredentials: z.object({ email: z.string().email(), password: z.string().min(1) }).optional(),
    }), req.body);
    let witnessId = b.witnessId;
    let witnessVerified = false;
    if (b.witnessCredentials) {
      const u = await prisma.user.findUnique({ where: { email: b.witnessCredentials.email.toLowerCase() } });
      if (!u || !u.active || u.clinicId !== req.user.clinicId || !(await bcrypt.compare(b.witnessCredentials.password, u.passwordHash))) throw badRequest('Identifiants du témoin incorrects'); // pas 401 : la session de l'opérateur reste valide
      witnessId = u.id;
      witnessVerified = true;
    }
    if (witnessId) {
      if (witnessId === req.user.sub) throw badRequest("Le témoin doit être une autre personne que l'opérateur");
      if (!(await prisma.user.findFirst({ where: { id: witnessId, clinicId: req.user.clinicId, active: true } }))) throw notFound('Témoin');
    }
    const ok = b.expected.every((e) => b.scanned.includes(e)) && b.scanned.every((s) => b.expected.includes(s));
    const w = await prisma.witnessEvent.create({ data: { step: b.step, detail: b.detail, expected: b.expected, scanned: b.scanned, ok, witnessId, witnessVerified, clinicId: req.user.clinicId, operatorId: req.user.sub } });
    return reply.code(201).send(w);
  });
}

// ───────────── Cryobanque ─────────────
export async function cryoRoutes(app: FastifyInstance) {
  app.get('/tanks', guard(app, R.labo), async (req) => {
    const tanks = await prisma.tank.findMany({ where: { clinicId: req.user.clinicId }, include: { readings: { orderBy: { at: 'desc' }, take: 1 }, _count: { select: { straws: { where: { status: 'STOCKEE' } } } } }, orderBy: { code: 'asc' } });
    return tanks.map((t) => {
      const r = t.readings[0];
      const stale = !r || Date.now() - r.at.getTime() > 7 * DAY;
      return { ...t, readings: undefined, used: t._count.straws, last: r ?? null, stale, alert: !r || r.ln2Pct < 30 || Number(r.tempC) > -150 };
    });
  });

  /** Relevé manuel ou capteur connecté (température, niveau d'azote). */
  app.post('/tanks/:id/readings', guard(app, R.laboEcriture), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ tempC: z.number().min(-200).max(30), ln2Pct: z.number().int().min(0).max(100) }), req.body);
    if (!(await prisma.tank.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Cuve');
    const r = await prisma.tankReading.create({ data: { tankId: id, ...b } });
    await audit(req, 'READING', 'Tank', id, b);
    return reply.code(201).send({ ...r, alert: b.ln2Pct < 30 || b.tempC > -150 });
  });

  app.get('/tanks/:id/readings', guard(app, R.labo), async (req) => {
    const { id } = req.params as { id: string };
    if (!(await prisma.tank.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Cuve');
    return prisma.tankReading.findMany({ where: { tankId: id }, orderBy: { at: 'desc' }, take: 30 });
  });

  /** Plan de la cuve : paillettes stockées regroupées par canister puis canne. */
  app.get('/tanks/:id/map', guard(app, R.labo), async (req) => {
    const { id } = req.params as { id: string };
    const tank = await prisma.tank.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!tank) throw notFound('Cuve');
    const straws = await prisma.straw.findMany({ where: { tankId: id, status: 'STOCKEE' }, include: { dossier: { select: { id: true, number: true, woman: { select: { firstName: true, lastName: true } } } } }, orderBy: [{ canister: 'asc' }, { cane: 'asc' }, { position: 'asc' }] });
    const canisters: Record<string, Record<string, typeof straws>> = {};
    for (const s of straws) ((canisters[s.canister] ??= {})[s.cane] ??= []).push(s);
    return { tank, canisters };
  });

  app.get('/straws', guard(app, R.labo), async (req) => {
    const f = parse(z.object({ q: z.string().optional(), dossierId: z.string().optional(), tankId: z.string().optional(), status: z.enum(['STOCKEE', 'DECONGELEE', 'DETRUITE', 'TRANSFEREE', 'TOUTES']).optional() }), req.query);
    const rows = await prisma.straw.findMany({
      where: { clinicId: req.user.clinicId, ...(f.status === 'TOUTES' ? {} : { status: f.status ?? 'STOCKEE' }), dossierId: f.dossierId, tankId: f.tankId, ...(f.q ? { OR: [{ code: { contains: f.q, mode: 'insensitive' } }, { dossier: { number: { contains: f.q, mode: 'insensitive' } } }, { dossier: { woman: { lastName: { contains: f.q, mode: 'insensitive' } } } }] } : {}) },
      include: { tank: { select: { id: true, code: true, name: true } }, dossier: { select: { id: true, number: true, woman: { select: { firstName: true, lastName: true } }, partner: { select: { firstName: true } }, consents: { where: { type: 'CONSERVATION' }, orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, dueAt: true } } } } },
      orderBy: { frozenAt: 'desc' }, take: 300,
    });
    const pgt = await prisma.pgtBiopsy.findMany({ where: { strawId: { in: rows.map((s) => s.id) } }, select: { strawId: true, tubeCode: true, indication: true, status: true, result: true, resultDetail: true } });
    const thaws = await prisma.thaw.findMany({ where: { strawId: { in: rows.map((s) => s.id) } }, select: { strawId: true, status: true, survival: true, reexpansion: true, assessedAt: true } });
    return rows.map((s) => {
      const c = s.dossier.consents[0];
      const p = pgt.find((x) => x.strawId === s.id);
      const t = thaws.find((x) => x.strawId === s.id);
      return { ...s, dossier: { ...s.dossier, consents: undefined }, conservation: c ? effective(c) : null, pgt: p ? { tubeCode: p.tubeCode, indication: p.indication, status: p.status, result: p.result, detail: p.resultDetail } : null, thaw: t ? { status: t.status, survival: t.survival, reexpansion: t.reexpansion, assessedAt: t.assessedAt } : null };
    });
  });

  /** Premier emplacement libre d'une cuve (canister / canne / position), pour guider le dépôt. */
  app.get('/tanks/:id/free-slot', guard(app, R.labo), async (req) => {
    const { id } = req.params as { id: string };
    const { canister } = parse(z.object({ canister: z.string().optional() }), req.query);
    const tank = await prisma.tank.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!tank) throw notFound('Cuve');
    const taken = new Set((await prisma.straw.findMany({ where: { tankId: id, status: 'STOCKEE' }, select: { canister: true, cane: true, position: true } })).map((s) => `${s.canister}/${s.cane}/${s.position}`));
    const prefix = tank.code.replace(/\D/g, '') || '1';
    for (const can of canister ? [canister] : Array.from({ length: 6 }, (_, i) => `${String.fromCharCode(65 + Number(prefix) - 1)}${i + 1}`)) {
      for (let cane = 1; cane <= 10; cane++) for (let pos = 1; pos <= 6; pos++) {
        const c = String(cane).padStart(2, '0');
        if (!taken.has(`${can}/${c}/${pos}`)) return { canister: can, cane: c, position: pos };
      }
    }
    throw conflict('Cuve pleine');
  });

  /** Dépôt d'une paillette : emplacement libre + double contrôle authentifié incluant le code de la paillette. */
  app.post('/straws', guard(app, R.laboEcriture), async (req, reply) => {
    const b = parse(z.object({ code: z.string().min(3), dossierId: z.string(), type: z.enum(['EMBRYON', 'OVOCYTE', 'SPERME', 'TISSU']), detail: z.string().optional(), frozenAt: z.coerce.date(), tankId: z.string(), canister: z.string().min(1), cane: z.string().min(1), position: z.number().int().min(1), witnessEventId: z.string().optional() }), req.body);
    const d = await dossierOf(req.user.clinicId, b.dossierId);
    const tank = await prisma.tank.findFirst({ where: { id: b.tankId, clinicId: req.user.clinicId } });
    if (!tank) throw notFound('Cuve');
    if (tank.status === 'HORS_SERVICE') throw badRequest('Cuve hors service');
    if (tank.status === 'QUARANTAINE' && b.type !== 'SPERME') throw badRequest('Cuve de quarantaine : réservée aux échantillons en attente de sérologies');
    const taken = await prisma.straw.findFirst({ where: { tankId: b.tankId, canister: b.canister, cane: b.cane, position: b.position, status: 'STOCKEE' } });
    if (taken) throw conflict(`Emplacement occupé par ${taken.code}`);
    const w = await requireWitness(req.user.clinicId, b.witnessEventId, b.code);
    const { witnessEventId: _w, ...data } = b;
    try {
      const s = await prisma.$transaction(async (tx) => {
        const created = await tx.straw.create({ data: { ...data, clinicId: req.user.clinicId } });
        // Première congélation du dossier : consentement de conservation annuel à recueillir
        const hasConservation = await tx.consent.count({ where: { dossierId: d.id, type: 'CONSERVATION' } });
        if (!hasConservation) await tx.consent.create({ data: { clinicId: d.clinicId, dossierId: d.id, type: 'CONSERVATION', dueAt: new Date(Date.now() + 30 * DAY) } });
        await audit(req, 'DEPOSIT', 'Straw', created.id, { code: created.code, tank: tank.code, place: `${b.canister}/${b.cane}/${b.position}`, witness: w.id }, tx);
        return created;
      });
      return reply.code(201).send(s);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw conflict('Code de paillette déjà utilisé');
      throw e;
    }
  });

  /**
   * Sortie de paillette (décongélation, transfert, destruction).
   * · double contrôle authentifié et récent incluant le code ;
   * · destruction : confirmation signée d'une décision d'arrêt de conservation ;
   * · décongélation / transfert : refusés si le dernier choix signé n'est plus le projet parental.
   */
  app.post('/straws/:id/release', guard(app, R.laboEcriture), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ status: z.enum(['DECONGELEE', 'DETRUITE', 'TRANSFEREE']), witnessEventId: z.string().optional(), reason: z.string().optional(), pgtAck: z.boolean().optional() }), req.body);
    const s = await prisma.straw.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!s) throw notFound('Paillette');
    const w = await releaseChecks(req.user.clinicId, s, b.status, b);
    const u = await prisma.straw.update({ where: { id }, data: { status: b.status } });
    await audit(req, 'RELEASE', 'Straw', id, { code: s.code, status: b.status, witness: w.id, reason: b.reason });
    return u;
  });

  /** Historique d'une paillette (journal d'audit). */
  app.get('/straws/:id/history', guard(app, R.labo), async (req) => {
    const { id } = req.params as { id: string };
    if (!(await prisma.straw.findFirst({ where: { id, clinicId: req.user.clinicId } }))) throw notFound('Paillette');
    const rows = await prisma.auditLog.findMany({ where: { clinicId: req.user.clinicId, entity: 'Straw', entityId: id }, orderBy: { at: 'asc' } });
    const users = new Map((await prisma.user.findMany({ where: { clinicId: req.user.clinicId }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return rows.map((r) => ({ id: r.id.toString(), at: r.at, action: r.action, user: r.userId ? users.get(r.userId) ?? '—' : '—', data: r.data }));
  });
}

// ───────────── Consentements ─────────────
export const decisionLabel: Record<ConsentDecision, string> = {
  MAINTIEN_PROJET: 'Maintien du projet parental', DON_COUPLE: 'Don à un autre couple', DON_RECHERCHE: 'Don à la recherche', ARRET_CONSERVATION: 'Arrêt de la conservation',
};
const consentInclude = { dossier: { select: { id: true, number: true, womanId: true, partnerId: true, woman: { select: { id: true, firstName: true, lastName: true } }, partner: { select: { id: true, firstName: true, lastName: true } } } } } as const;
const withEffective = <T extends Consent>(c: T) => ({ ...c, effectiveStatus: effective(c) });

export async function consentRoutes(app: FastifyInstance) {
  /** ?view=todo (défaut) : à recueillir, envoyés, échus · ?view=all · ?dossierId= */
  app.get('/consents', guard(app, R.tous), async (req) => {
    const f = parse(z.object({ view: z.enum(['todo', 'all']).optional(), dossierId: z.string().optional(), due: z.coerce.number().int().optional() }), req.query);
    const limit = f.due !== undefined ? new Date(Date.now() + f.due * DAY) : undefined;
    const rows = await prisma.consent.findMany({
      where: { clinicId: req.user.clinicId, dossierId: f.dossierId, ...(f.view === 'all' ? {} : { status: { in: ['A_RECUEILLIR', 'ENVOYE', 'EXPIRE'] } }), ...(limit ? { dueAt: { lte: limit } } : {}) },
      include: consentInclude, orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    });
    return rows.map(withEffective);
  });

  /** Registre de conservation : dossiers ayant des paillettes stockées, avec l'état de leur consentement annuel. */
  app.get('/conservation/registry', guard(app, R.tous), async (req) => {
    const grouped = await prisma.straw.groupBy({ by: ['dossierId', 'type'], where: { clinicId: req.user.clinicId, status: 'STOCKEE' }, _count: true, _min: { frozenAt: true } });
    const ids = [...new Set(grouped.map((g) => g.dossierId))];
    const dossiers = await prisma.dossier.findMany({ where: { id: { in: ids } }, include: { woman: { select: { firstName: true, lastName: true } }, partner: { select: { firstName: true } }, consents: { where: { type: { in: ['CONSERVATION', 'DEVENIR_EMBRYONS'] } }, orderBy: { createdAt: 'desc' } } } });
    return dossiers.map((d) => {
      const g = grouped.filter((x) => x.dossierId === d.id);
      const pending = d.consents.find((c) => c.type === 'CONSERVATION' && c.status !== 'SIGNE' && c.status !== 'REFUSE');
      const lastSigned = d.consents.filter((c) => c.status === 'SIGNE' && c.decision).sort((a, b) => (b.signedAt?.getTime() ?? 0) - (a.signedAt?.getTime() ?? 0))[0];
      return {
        dossierId: d.id, number: d.number, patient: `${d.woman.firstName} ${d.woman.lastName}${d.partner ? ` & ${d.partner.firstName}` : ''}`,
        straws: Object.fromEntries(g.map((x) => [x.type, x._count])), frozenSince: g.reduce<Date | null>((a, x) => (!a || (x._min.frozenAt && x._min.frozenAt < a) ? x._min.frozenAt : a), null),
        pendingConsentId: pending?.id ?? null, status: pending ? effective(pending) : lastSigned ? 'SIGNE' : 'AUCUN', dueAt: pending?.dueAt ?? null,
        decision: lastSigned?.decision ?? null, decisionLabel: lastSigned?.decision ? decisionLabel[lastSigned.decision] : null,
      };
    }).sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity));
  });

  app.post('/dossiers/:id/consents', guard(app, R.tous), async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ type: z.enum(['PRISE_EN_CHARGE', 'ICSI', 'CONSERVATION', 'DEVENIR_EMBRYONS', 'DON', 'PGT']), dueAt: z.coerce.date().optional() }), req.body);
    const d = await dossierOf(req.user.clinicId, id);
    const c = await prisma.consent.create({ data: { ...b, clinicId: d.clinicId, dossierId: d.id } });
    await audit(req, 'CREATE', 'Consent', c.id, b);
    return reply.code(201).send(c);
  });

  /** Relance envoyée (portail, SMS, courrier, en main propre…). */
  app.post('/consents/:id/send', guard(app, R.tous), async (req) => {
    const { id } = req.params as { id: string };
    const { channel } = parse(z.object({ channel: z.enum(['PORTAIL', 'SMS', 'WHATSAPP', 'COURRIER', 'EMAIL', 'EN_MAIN_PROPRE']) }), req.body);
    const c = await prisma.consent.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!c) throw notFound('Consentement');
    if (c.status === 'SIGNE' || c.status === 'REFUSE') throw conflict('Consentement déjà traité');
    const u = await prisma.consent.update({ where: { id }, data: { status: 'ENVOYE', sentAt: new Date(), channel }, include: consentInclude });
    await audit(req, 'SEND', 'Consent', id, { channel });
    return withEffective(u);
  });

  app.post('/consents/:id/refuse', guard(app, R.tous), async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = parse(z.object({ reason: z.string().min(5, 'Motif d’au moins 5 caractères') }), req.body);
    const c = await prisma.consent.findFirst({ where: { id, clinicId: req.user.clinicId } });
    if (!c) throw notFound('Consentement');
    if (c.status === 'SIGNE' || c.status === 'REFUSE') throw conflict('Consentement déjà traité');
    const u = await prisma.consent.update({ where: { id }, data: { status: 'REFUSE', refusedReason: reason }, include: consentInclude });
    await audit(req, 'REFUSE', 'Consent', id, { reason });
    return withEffective(u);
  });

  /**
   * Signature. Les signataires sont des personnes du dossier (identifiants) : toutes doivent signer.
   * CONSERVATION / DEVENIR_EMBRYONS : une décision est obligatoire.
   * · maintien du projet → prochaine relance annuelle planifiée ;
   * · don ou arrêt → une confirmation est créée, signable seulement après le délai de réflexion de la clinique.
   */
  app.post('/consents/:id/sign', guard(app, R.tous), async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ signerIds: z.array(z.string()).min(1), decision: z.enum(['MAINTIEN_PROJET', 'DON_COUPLE', 'DON_RECHERCHE', 'ARRET_CONSERVATION']).optional(), choice: z.string().max(500).optional() }), req.body);
    const c = await prisma.consent.findFirst({ where: { id, clinicId: req.user.clinicId }, include: { dossier: { include: { woman: true, partner: true, clinic: true } }, confirms: true } });
    if (!c) throw notFound('Consentement');
    if (c.status === 'SIGNE') throw conflict('Déjà signé');
    if (c.status === 'REFUSE') throw conflict('Consentement refusé : en créer un nouveau si besoin');
    if (c.notBefore && c.notBefore.getTime() > Date.now()) throw badRequest(`Délai de réflexion en cours : signature possible à partir du ${c.notBefore.toLocaleDateString('fr-FR')}`);

    const members = [c.dossier.woman, c.dossier.partner].filter((p): p is NonNullable<typeof p> => !!p);
    const unknown = b.signerIds.filter((s) => !members.some((m) => m.id === s));
    if (unknown.length) throw badRequest("Signataire étranger au dossier");
    const missing = members.filter((m) => !b.signerIds.includes(m.id));
    if (missing.length) throw badRequest(`Signature manquante : ${missing.map((m) => `${m.firstName} ${m.lastName}`).join(', ')}`);

    const needsDecision = c.type === 'CONSERVATION' || c.type === 'DEVENIR_EMBRYONS';
    let decision = b.decision ?? null;
    if (c.confirmsId) {
      decision = c.confirms!.decision; // une confirmation reprend la décision initiale
    } else if (needsDecision && !decision) {
      throw badRequest('Décision obligatoire pour ce consentement (maintien, don ou arrêt)');
    } else if (!needsDecision) decision = null;

    const signed = await prisma.$transaction(async (tx) => {
      const u = await tx.consent.update({
        where: { id },
        data: { status: 'SIGNE', signedAt: new Date(), signerIds: members.map((m) => m.id), signers: members.map((m) => `${m.firstName} ${m.lastName}`), decision, choice: b.choice },
        include: consentInclude,
      });
      if (needsDecision && !c.confirmsId) {
        if (decision === 'MAINTIEN_PROJET') {
          await tx.consent.create({ data: { clinicId: c.clinicId, dossierId: c.dossierId, type: 'CONSERVATION', dueAt: new Date(Date.now() + 365 * DAY) } });
        } else {
          const notBefore = new Date(Date.now() + c.dossier.clinic.reflectionDays * DAY);
          await tx.consent.create({ data: { clinicId: c.clinicId, dossierId: c.dossierId, type: 'DEVENIR_EMBRYONS', confirmsId: c.id, notBefore, dueAt: new Date(notBefore.getTime() + 90 * DAY) } });
        }
      }
      await audit(req, 'SIGN', 'Consent', id, { type: c.type, decision, signers: members.length, confirmation: !!c.confirmsId }, tx);
      return u;
    });
    return withEffective(signed);
  });
}
