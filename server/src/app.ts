import Fastify, { type FastifyError } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { Prisma } from '@prisma/client';
import { env } from './env.js';
import { prisma } from './db.js';
import { authPlugin } from './lib/auth.js';
import { idempotencyPlugin } from './lib/idempotency.js';
import { HttpError } from './lib/errors.js';
import { authRoutes, dossierRoutes, patientRoutes, userRoutes } from './routes/core.js';
import { consultationRoutes } from './routes/consultations.js';
import { cycleRoutes } from './routes/cycles.js';
import { adminRoutes, appointmentRoutes, billingRoutes } from './routes/operations.js';
import { consentRoutes, cryoRoutes, witnessRoutes } from './routes/traceability.js';
import { andrologyRoutes, pregnancyRoutes, statsRoutes, vigilanceRoutes } from './routes/modules.js';
import { staffRoutes } from './routes/staff.js';
import { pgtRoutes } from './routes/pgt.js';
import { thawRoutes } from './routes/thaw.js';
import { reminderRoutes } from './routes/reminders.js';
import { startReminderLoop } from './lib/reminders.js';
import { portalRoutes } from './routes/portal.js';

export async function buildApp() {
  const app = Fastify({
    logger: env.NODE_ENV === 'test' ? false : {
      level: 'info',
      // Jamais de données de santé ni de jeton dans les journaux techniques
      redact: ['req.headers.authorization', 'req.body', 'res.body'],
      ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
    },
    trustProxy: true,
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: env.CORS_ORIGIN.split(','), credentials: true, allowedHeaders: ['content-type', 'authorization', 'idempotency-key'], exposedHeaders: ['idempotent-replayed'] });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(swagger, { openapi: { info: { title: 'ARTIS PMA API', version: '0.1.0', description: 'API du logiciel clinique de PMA' }, components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } }, security: [{ bearer: [] }] } });
  await app.register(swaggerUi, { routePrefix: '/docs' });
  await app.register(authPlugin);
  await app.register(idempotencyPlugin);

  app.setErrorHandler((err: FastifyError | HttpError | Error, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.message, details: err.details });
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') return reply.code(409).send({ error: 'Doublon : cette valeur existe déjà' });
      if (err.code === 'P2025') return reply.code(404).send({ error: 'Ressource introuvable' });
    }
    const status = (err as FastifyError).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: err.message });
    req.log.error(err);
    return reply.code(500).send({ error: 'Erreur interne' });
  });

  app.get('/health', async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  });

  await app.register(async (api) => {
    for (const r of [authRoutes, userRoutes, patientRoutes, dossierRoutes, consultationRoutes, cycleRoutes, cryoRoutes, witnessRoutes, consentRoutes, appointmentRoutes, billingRoutes, adminRoutes, pregnancyRoutes, andrologyRoutes, vigilanceRoutes, statsRoutes, staffRoutes, pgtRoutes, thawRoutes, reminderRoutes, portalRoutes]) await api.register(r);
  }, { prefix: '/api/v1' });

  startReminderLoop(app);
  return app;
}
