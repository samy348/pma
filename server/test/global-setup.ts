import { execSync } from 'node:child_process';

// Base de test réinitialisée puis peuplée avec les données de démonstration
export default function setup() {
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: 'postgresql://artis:artis@localhost:5432/artis_test?schema=public' };
  execSync('npx prisma migrate reset --force --skip-seed --skip-generate', { env, stdio: 'ignore' });
  execSync('npx tsx prisma/seed.ts', { env, stdio: 'ignore' });
}
