import { env } from '../env.js';

// Envoi de SMS (codes de connexion du portail patient).
// · console : développement et tests ; le message est journalisé et conservé en mémoire ;
// · twilio  : passerelle internationale, joint les numéros haïtiens (+509) et de la diaspora.

export const outbox: { to: string; text: string; at: Date }[] = [];

export const smsConfigured = () => env.SMS_PROVIDER === 'console' ? env.NODE_ENV !== 'production' : !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM);

export async function sendSms(to: string, text: string, log?: { info: (o: object, m: string) => void }) {
  if (env.SMS_PROVIDER === 'console') {
    outbox.push({ to, text, at: new Date() });
    if (outbox.length > 50) outbox.shift();
    log?.info({ to, text }, 'SMS (mode console, non envoyé)');
    return;
  }
  const sid = env.TWILIO_ACCOUNT_SID!;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { authorization: 'Basic ' + Buffer.from(`${sid}:${env.TWILIO_AUTH_TOKEN}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: env.TWILIO_FROM!, Body: text }),
  });
  if (!r.ok) throw new Error(`Envoi SMS refusé par la passerelle (${r.status})`);
}

/** Numéro au format international : 8 chiffres → Haïti (+509), sinon indicatif requis. */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 8) return `+509${digits}`;
  if (digits.length === 11 && digits.startsWith('509')) return `+${digits}`;
  if (trimmed.startsWith('+') && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  if (trimmed.startsWith('00') && digits.length >= 12 && digits.length <= 17) return `+${digits.slice(2)}`;
  return null;
}
