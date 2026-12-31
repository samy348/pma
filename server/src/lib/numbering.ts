import type { Prisma } from '@prisma/client';

/** Numéro séquentiel par clinique, sans trou, dans une transaction (ex. AMP-26-0001, FAC-26-00012). */
export async function nextNumber(tx: Prisma.TransactionClient, clinicId: string, prefix: 'AMP' | 'FAC' | 'EI' | 'ENV', width = 4) {
  const yy = String(new Date().getFullYear()).slice(2);
  const key = `${prefix}-${yy}`;
  const c = await tx.counter.upsert({
    where: { clinicId_key: { clinicId, key } },
    create: { clinicId, key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${key}-${String(c.value).padStart(width, '0')}`;
}
