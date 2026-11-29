// Création de la clinique et de son premier administrateur, à l'installation.
//
//   node dist/src/cli/create-admin.js --clinique "Centre de Fertilité X" --email admin@clinique.ht --nom "Prénom Nom"
//
// Mot de passe : variable ADMIN_PASSWORD (12 caractères minimum), sinon un mot de passe aléatoire est généré et affiché une seule fois.
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };

async function main() {
  const clinicName = arg('clinique'), email = arg('email')?.toLowerCase(), name = arg('nom');
  if (!clinicName || !email || !name) throw new Error('Usage : --clinique "Nom" --email adresse --nom "Prénom Nom"');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Adresse e-mail invalide');
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD ?? randomBytes(12).toString('base64url');
  if (password.length < 12) throw new Error('ADMIN_PASSWORD : 12 caractères minimum');
  if (await prisma.user.findUnique({ where: { email } })) throw new Error(`Un compte ${email} existe déjà`);

  const clinic = (await prisma.clinic.findFirst({ where: { name: clinicName } })) ?? (await prisma.clinic.create({ data: { name: clinicName } }));
  const user = await prisma.user.create({ data: { clinicId: clinic.id, email, name, role: 'ADMIN', passwordHash: await bcrypt.hash(password, 12) } });
  await prisma.auditLog.create({ data: { clinicId: clinic.id, userId: user.id, action: 'CREATE', entity: 'User', entityId: user.id, data: { role: 'ADMIN', via: 'create-admin' } } });

  console.log(`Clinique : ${clinic.name} (fuseau ${clinic.timezone}, devise ${clinic.currency})`);
  console.log(`Administrateur créé : ${email}`);
  if (generated) console.log(`Mot de passe (affiché une seule fois, à changer à la première connexion) : ${password}`);
}

main().catch((e) => { console.error(`Erreur : ${(e as Error).message}`); process.exitCode = 1; }).finally(() => prisma.$disconnect());
