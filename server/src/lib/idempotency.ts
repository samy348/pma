import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';

// Anti-doublon pour les réseaux instables : l'interface envoie un en-tête Idempotency-Key
// sur chaque écriture et le rejoue à l'identique si la réponse s'est perdue.
// Le serveur renvoie alors la réponse d'origine au lieu d'enregistrer une seconde fois.

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const TTL_MS = 48 * 3_600_000;
const KEY_RE = /^[A-Za-z0-9_-]{16,80}$/;

declare module 'fastify' {
  interface FastifyRequest { idemKey?: string; idemReplayed?: boolean }
}

const keyOf = (req: FastifyRequest) => {
  const k = req.headers['idempotency-key'];
  return typeof k === 'string' && KEY_RE.test(k) && MUTATING.has(req.method) ? k : undefined;
};

export const idempotencyPlugin = fp(async (app: FastifyInstance) => {
  app.addHook('preHandler', async (req, reply) => {
    const key = keyOf(req);
    if (!key) return;
    try { await req.jwtVerify(); } catch { return; } // non authentifié : la route renverra 401
    req.idemKey = key;
    const prev = await prisma.idempotencyRecord.findUnique({ where: { userId_key: { userId: req.user.sub, key } } });
    if (!prev) return;
    if (prev.method !== req.method || prev.url !== req.url) {
      return reply.code(422).send({ error: 'Clé anti-doublon déjà utilisée pour une autre requête' });
    }
    req.idemReplayed = true;
    return reply.code(prev.statusCode).header('idempotent-replayed', 'true').type('application/json').send(prev.body);
  });

  app.addHook('onSend', async (req, reply, payload) => {
    if (!req.idemKey || req.idemReplayed || reply.statusCode >= 500 || !req.user) return payload;
    try {
      await prisma.idempotencyRecord.create({ data: { userId: req.user.sub, key: req.idemKey, method: req.method, url: req.url, statusCode: reply.statusCode, body: typeof payload === 'string' ? payload : '' } });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) req.log.warn(e, 'idempotency store failed');
    }
    return payload;
  });

  // Purge des clés expirées (toutes les heures)
  const purge = () => prisma.idempotencyRecord.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - TTL_MS) } } }).catch(() => {});
  const timer = setInterval(purge, 3_600_000);
  timer.unref();
  app.addHook('onClose', async () => clearInterval(timer));
});
