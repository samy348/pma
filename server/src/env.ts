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
  /** Envoi des SMS du portail patient : console (développement : le code apparaît dans les journaux) ou twilio */
  SMS_PROVIDER: z.enum(['console', 'twilio']).default('console'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  /** Numéro WhatsApp Business enregistré chez Twilio (ex. +50937000000) ; sans lui, les rappels WhatsApp partent par SMS */
  TWILIO_WHATSAPP_FROM: z.string().optional(),
  /** Rappels automatiques : période de la boucle d'envoi (secondes) ; 0 désactive la boucle */
  REMINDER_INTERVAL_SEC: z.coerce.number().int().min(0).default(60),
  /** Adresse du portail communiquée aux patientes par SMS (ex. https://clinique.example.ht/#/p) */
  PORTAL_URL: z.string().optional(),
  PATIENT_TOKEN_TTL: z.string().default('12h'),
});

export const env = schema.parse(process.env);
