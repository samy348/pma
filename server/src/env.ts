import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET doit faire au moins 32 caractères'),
  JWT_TTL: z.string().default('8h'),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  /** Dossier où le service de sauvegarde écrit last-backup.json (lecture seule pour l'API) */
  BACKUP_DIR: z.string().optional(),
  APP_VERSION: z.string().default('0.5.0'),
});

export const env = schema.parse(process.env);
