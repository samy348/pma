import type { FastifyRequest } from 'fastify';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';

type Tx = Prisma.TransactionClient | typeof prisma;

/** Écrit une entrée dans le journal d'audit (table en ajout seul). */
export async function audit(req: FastifyRequest, action: string, entity: string, entityId?: string | null, data?: unknown, tx: Tx = prisma) {
  await tx.auditLog.create({
    data: {
      clinicId: req.user.clinicId, userId: req.user.sub, action, entity, entityId: entityId ?? null,
      data: (data ?? undefined) as Prisma.InputJsonValue | undefined, ip: req.ip,
    },
  });
}
