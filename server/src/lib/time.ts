import { prisma } from '../db.js';

// Les journées (agenda, caisse) sont calculées dans le fuseau de la clinique, pas celui du serveur.

/** Décalage (ms) entre le fuseau `tz` et UTC à l'instant `at`. */
function tzOffset(at: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(at).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - at.getTime();
}

/** Date locale « AAAA-MM-JJ » dans le fuseau donné. */
export function localYmd(at: Date, tz: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Début et fin (UTC) de la journée locale `ymd` (défaut : aujourd'hui) dans le fuseau `tz`. */
export function dayRange(tz: string, ymd?: string) {
  const [y, m, d] = (ymd ?? localYmd(new Date(), tz)).split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let start = guess - tzOffset(new Date(guess), tz);
  start = guess - tzOffset(new Date(start), tz); // correction en cas de changement d'heure
  const nextGuess = Date.UTC(y, m - 1, d + 1);
  let end = nextGuess - tzOffset(new Date(nextGuess), tz);
  end = nextGuess - tzOffset(new Date(end), tz);
  return { start: new Date(start), end: new Date(end) };
}

const cache = new Map<string, string>();
export async function clinicTz(clinicId: string) {
  if (!cache.has(clinicId)) {
    const c = await prisma.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { timezone: true } });
    cache.set(clinicId, c.timezone);
  }
  return cache.get(clinicId)!;
}

/** Instant UTC correspondant à l'heure locale `hour:minute` du jour `ymd` dans le fuseau `tz`. */
export function zonedTime(ymd: string, hour: number, minute: number, tz: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  let t = guess - tzOffset(new Date(guess), tz);
  t = guess - tzOffset(new Date(t), tz);
  return new Date(t);
}

/** Heure locale (0–23) d'un instant dans le fuseau donné. */
export function localHour(at: Date, tz: string) {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: '2-digit' }).format(at));
}

/** Ajoute `n` jours à une date locale « AAAA-MM-JJ ». */
export function addYmd(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
