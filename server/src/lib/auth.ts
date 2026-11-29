import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import jwt from '@fastify/jwt';
import type { Role } from '@prisma/client';
import { env } from '../env.js';
import { forbidden } from './errors.js';

export interface AuthUser { sub: string; clinicId: string; role: Role; name: string }

declare module '@fastify/jwt' {
  interface FastifyJWT { payload: AuthUser; user: AuthUser }
}
declare module 'fastify' {
  interface FastifyInstance { authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void> }
}

export const authPlugin = fp(async (app: FastifyInstance) => {
  await app.register(jwt, { secret: env.JWT_SECRET, sign: { expiresIn: env.JWT_TTL } });
  app.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      await req.jwtVerify();
    } catch {
      reply.code(401).send({ error: 'Session expirée ou absente : reconnectez-vous' });
    }
  });
});

/** Groupes de rôles réutilisés par les routes. ADMIN a tous les droits. */
export const R = {
  clinique: ['MEDECIN', 'COORDINATRICE', 'DIRECTION'] as Role[],
  medecin: ['MEDECIN'] as Role[],
  labo: ['EMBRYOLOGISTE', 'MEDECIN', 'DIRECTION'] as Role[],
  laboEcriture: ['EMBRYOLOGISTE', 'MEDECIN'] as Role[],
  soignants: ['MEDECIN', 'COORDINATRICE', 'EMBRYOLOGISTE', 'DIRECTION'] as Role[],
  tous: ['MEDECIN', 'COORDINATRICE', 'EMBRYOLOGISTE', 'ACCUEIL', 'DIRECTION'] as Role[],
  accueil: ['ACCUEIL', 'COORDINATRICE', 'DIRECTION', 'MEDECIN'] as Role[],
  facturation: ['ACCUEIL', 'DIRECTION'] as Role[],
  direction: ['DIRECTION'] as Role[],
};

export const requireRole = (roles: Role[]) => async (req: FastifyRequest) => {
  if (req.user.role !== 'ADMIN' && !roles.includes(req.user.role)) throw forbidden();
};

/** Raccourci : authentification + rôle. */
export const guard = (app: FastifyInstance, roles: Role[]) => ({ preHandler: [app.authenticate, requireRole(roles)] });
