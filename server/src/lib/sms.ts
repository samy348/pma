import { env } from '../env.js';

// Envoi de SMS et de messages WhatsApp (codes du portail patient, rappels).
// · console : développement et tests ; le message est journalisé et conservé en mémoire ;
// · twilio  : passerelle internationale, joint les numéros haïtiens (+509) et de la diaspora ;
//   WhatsApp passe par le même compte (numéro WhatsApp Business : TWILIO_WHATSAPP_FROM).

export type Channel = 'SMS' | 'WHATSAPP';
export const outbox: { to: string; text: string; at: Date; channel: Channel }[] = [];
type Log = { info: (o: object, m: string) => void };

export const smsConfigured = () => env.SMS_PROVIDER === 'console' ? env.NODE_ENV !== 'production' : !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM);
export const whatsappConfigured = () => env.SMS_PROVIDER === 'console' ? env.NODE_ENV !== 'production' : !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WHATSAPP_FROM);

export async function sendSms(to: string, text: string, log?: Log) {
  return sendMessage('SMS', to, text, log);
}

/** Envoie un message ; renvoie le canal réellement utilisé (WhatsApp non configuré → SMS). */
export async function sendMessage(channel: Channel, to: string, text: string, log?: Log): Promise<Channel> {
  const via: Channel = channel === 'WHATSAPP' && !whatsappConfigured() ? 'SMS' : channel;
  if (env.SMS_PROVIDER === 'console') {
    outbox.push({ to, text, at: new Date(), channel: via });
    if (outbox.length > 200) outbox.shift();
    log?.info({ to, text, channel: via }, `${via} (mode console, non envoyé)`);
    return via;
  }
  const sid = env.TWILIO_ACCOUNT_SID!;
  const wa = via === 'WHATSAPP';
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { authorization: 'Basic ' + Buffer.from(`${sid}:${env.TWILIO_AUTH_TOKEN}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: wa ? `whatsapp:${to}` : to, From: wa ? `whatsapp:${env.TWILIO_WHATSAPP_FROM}` : env.TWILIO_FROM!, Body: text }),
  });
  if (!r.ok) throw new Error(`Envoi ${wa ? 'WhatsApp' : 'SMS'} refusé par la passerelle (${r.status})`);
  return via;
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
