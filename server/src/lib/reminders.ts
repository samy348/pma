import type { FastifyInstance } from 'fastify';
import type { ActType, Prisma, ReminderChannel, ReminderKind } from '@prisma/client';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { hcgDueDate } from '../routes/cycles.js';
import { normalizePhone, sendMessage, type Channel } from './sms.js';
import { addYmd, localHour, localYmd, zonedTime } from './time.js';

// Rappels automatiques aux patientes, générés à partir de l'agenda et des cycles :
// · RDV           : la veille à l'heure réglée par la clinique (18 h par défaut) ;
// · INJECTION     : pendant la stimulation, 1 h avant l'injection du soir, avec la dose du dernier monitoring ;
// · DECLENCHEMENT : 1 h avant l'heure de l'injection de déclenchement (envoyé même la nuit) ;
// · HCG           : le matin du jour prévu pour la prise de sang.
// La planification est une réconciliation : à chaque passage, les rappels attendus dans les 48 h sont créés
// ou mis à jour ; ceux dont l'événement a changé ou disparu sont annulés. La clé (type, source, horaire)
// évite tout doublon. Rien n'est envoyé entre 21 h et 7 h, sauf le déclenchement.

const HOUR = 3_600_000;
const HORIZON = 48 * HOUR;
const QUIET_START = 21;
const QUIET_END = 7;
const MAX_ATTEMPTS = 3;

type Lang = 'fr' | 'ht';
type Ctx = { clinic: string; phone: string; tz: string; discreet: boolean; lang: Lang; sendAt: Date };
type Desired = {
  key: string; kind: ReminderKind; patientId: string; dossierId: string; sourceId: string;
  eventAt: Date; scheduledAt: Date; critical: boolean; text: (c: Ctx) => string;
};

// ───────── Textes ─────────
const DAYS: Record<Lang, string[]> = {
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  ht: ['dimanch', 'lendi', 'madi', 'mèkredi', 'jedi', 'vandredi', 'samdi'],
};
const MONTHS: Record<Lang, string[]> = {
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  ht: ['janvye', 'fevriye', 'mas', 'avril', 'me', 'jen', 'jiyè', 'out', 'septanm', 'oktòb', 'novanm', 'desanm'],
};
const ACT: Record<Lang, Partial<Record<ActType, string>>> = {
  fr: { CONSULTATION: 'consultation', ECHO: 'échographie', PONCTION: 'ponction', TRANSFERT: 'transfert', IIU: 'insémination' },
  ht: { CONSULTATION: 'konsiltasyon', ECHO: 'ekografi', PONCTION: 'ponksyon', TRANSFERT: 'transfè', IIU: 'ensemenasyon' },
};
const hm = (at: Date, tz: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(at);

/** « aujourd'hui », « demain » ou « lundi 5 janvier », relativement au moment de l'envoi. */
export function dayWord(at: Date, c: Pick<Ctx, 'tz' | 'lang' | 'sendAt'>) {
  const ymd = localYmd(at, c.tz);
  const today = localYmd(c.sendAt, c.tz);
  if (ymd === today) return c.lang === 'fr' ? "aujourd'hui" : 'jodi a';
  if (ymd === addYmd(today, 1)) return c.lang === 'fr' ? 'demain' : 'demen';
  const [y, m, d] = ymd.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[c.lang][wd]} ${d} ${MONTHS[c.lang][m - 1]}`;
}
const sign = (c: Ctx) => (c.discreet ? '' : `${c.clinic} : `);
const call = (c: Ctx) => (c.phone ? (c.lang === 'fr' ? ` Contact : ${c.phone}.` : ` Kontak : ${c.phone}.`) : '');

const texts = {
  rdv: (type: ActType, at: Date) => (c: Ctx) => {
    const when = `${dayWord(at, c)} ${c.lang === 'fr' ? 'à' : 'a'} ${hm(at, c.tz)}`;
    const act = ACT[c.lang][type];
    if (c.discreet) return c.lang === 'fr' ? `Rappel : rendez-vous ${when}.${call(c)}` : `Rapèl : randevou ${when}.${call(c)}`;
    const fast = type === 'PONCTION' ? (c.lang === 'fr' ? ' Venez à jeun.' : ' Vini san manje.') : '';
    return c.lang === 'fr'
      ? `${sign(c)}rappel de votre rendez-vous${act ? ` (${act})` : ''} ${when}.${fast} En cas d'empêchement, prévenez-nous.${call(c)}`
      : `${sign(c)}nou raple w randevou ou${act ? ` (${act})` : ''} ${when}.${fast} Si w pa ka vini, fè nou konnen.${call(c)}`;
  },
  injection: (dose: number, at: Date) => (c: Ctx) => {
    const when = hm(at, c.tz);
    if (c.discreet) return c.lang === 'fr' ? `Rappel : soin prévu à ${when}.` : `Rapèl : swen an prevwa a ${when}.`;
    return c.lang === 'fr'
      ? `${sign(c)}n'oubliez pas votre injection de ${dose} UI à ${when}. Gardez le traitement au frais.`
      : `${sign(c)}pa bliye piki ${dose} UI ou a ${when}. Kenbe medikaman an nan frijidè.`;
  },
  trigger: (drug: string | null, at: Date, opuAt: Date | null) => (c: Ctx) => {
    const when = `${dayWord(at, c)} ${c.lang === 'fr' ? 'à' : 'a'} ${hm(at, c.tz)}`;
    if (c.discreet) return c.lang === 'fr' ? `Rappel important : soin ${when} précises.${call(c)}` : `Rapèl enpòtan : swen an ${when} jis.${call(c)}`;
    const opu = opuAt ? `${dayWord(opuAt, c)} ${c.lang === 'fr' ? 'à' : 'a'} ${hm(opuAt, c.tz)}` : null;
    return c.lang === 'fr'
      ? `${sign(c)}injection de déclenchement${drug ? ` (${drug})` : ''} ${when} précises.${opu ? ` Ponction ${opu}, venez à jeun.` : ''}${call(c)}`
      : `${sign(c)}piki deklanchman${drug ? ` (${drug})` : ''} ${when} jis.${opu ? ` Ponksyon ${opu}, vini san manje.` : ''}${call(c)}`;
  },
  hcg: () => (c: Ctx) => {
    if (c.discreet) return c.lang === 'fr' ? `Rappel : prise de sang prévue aujourd'hui.${call(c)}` : `Rapèl : tès san an prevwa jodi a.${call(c)}`;
    return c.lang === 'fr'
      ? `${sign(c)}votre prise de sang β-hCG est prévue aujourd'hui. L'équipe vous communiquera le résultat.${call(c)}`
      : `${sign(c)}jodi a se jou tès san β-hCG ou. Ekip la ap ba w rezilta a.${call(c)}`;
  },
};

// ───────── Planification ─────────
/** Moment d'envoi effectif : jamais dans le passé, hors heures calmes (sauf rappel critique) ; null si trop tard. */
export function sendTime(d: Pick<Desired, 'scheduledAt' | 'eventAt' | 'critical' | 'kind'>, now: Date, tz: string): Date | null {
  let at = d.scheduledAt < now ? now : d.scheduledAt;
  if (!d.critical) {
    const h = localHour(at, tz);
    if (h >= QUIET_START || h < QUIET_END) at = zonedTime(h >= QUIET_START ? addYmd(localYmd(at, tz), 1) : localYmd(at, tz), QUIET_END, 0, tz);
  }
  // Un rappel n'a de sens qu'avant l'événement (1 h de marge ; la β-hCG se rappelle le matin même)
  const margin = d.kind === 'HCG' ? 0 : HOUR;
  return at.getTime() <= d.eventAt.getTime() - margin ? at : null;
}

async function desiredFor(clinicId: string, now: Date, s: { tz: string; eveHour: number; injectionHour: number }): Promise<Desired[]> {
  const out: Desired[] = [];
  const { tz } = s;
  // Rendez-vous (hors staff), dans les 3 jours
  const appts = await prisma.appointment.findMany({
    where: { clinicId, status: 'PREVU', type: { not: 'STAFF' }, dossierId: { not: null }, startsAt: { gt: new Date(now.getTime() + HOUR), lt: new Date(now.getTime() + 72 * HOUR) } },
    include: { dossier: { select: { womanId: true } } },
  });
  for (const a of appts) {
    out.push({
      key: `RDV:${a.id}:${a.startsAt.toISOString()}`, kind: 'RDV', patientId: a.dossier!.womanId, dossierId: a.dossierId!, sourceId: a.id,
      eventAt: a.startsAt, scheduledAt: zonedTime(addYmd(localYmd(a.startsAt, tz), -1), s.eveHour, 0, tz), critical: false, text: texts.rdv(a.type, a.startsAt),
    });
  }
  const cycles = await prisma.cycle.findMany({
    where: { clinicId, closedAt: null, stage: { in: ['STIMULATION', 'DECLENCHEMENT', 'ATTENTE_HCG'] } },
    include: { dossier: { select: { womanId: true } }, scans: { orderBy: [{ day: 'desc' }, { performedAt: 'desc' }], take: 1 }, hcg: { select: { id: true }, take: 1 } },
  });
  for (const c of cycles) {
    if (c.stage === 'STIMULATION') {
      const dose = c.scans[0]?.fshDose;
      if (!dose) continue;
      for (const n of [0, 1]) {
        const ymd = addYmd(localYmd(now, tz), n);
        const at = zonedTime(ymd, s.injectionHour, 0, tz);
        out.push({ key: `INJ:${c.id}:${ymd}:${dose}`, kind: 'INJECTION', patientId: c.dossier.womanId, dossierId: c.dossierId, sourceId: c.id, eventAt: at, scheduledAt: new Date(at.getTime() - HOUR), critical: false, text: texts.injection(dose, at) });
      }
    } else if (c.stage === 'DECLENCHEMENT' && c.triggerAt && c.triggerAt > now) {
      out.push({ key: `DEC:${c.id}:${c.triggerAt.toISOString()}`, kind: 'DECLENCHEMENT', patientId: c.dossier.womanId, dossierId: c.dossierId, sourceId: c.id, eventAt: c.triggerAt, scheduledAt: new Date(c.triggerAt.getTime() - HOUR), critical: true, text: texts.trigger(c.triggerDrug, c.triggerAt, c.opuAt) });
    } else if (c.stage === 'ATTENTE_HCG' && !c.hcg.length) {
      const due = hcgDueDate(c);
      if (!due) continue;
      const ymd = localYmd(due, tz);
      out.push({ key: `HCG:${c.id}:${ymd}`, kind: 'HCG', patientId: c.dossier.womanId, dossierId: c.dossierId, sourceId: c.id, eventAt: zonedTime(ymd, 12, 0, tz), scheduledAt: zonedTime(ymd, QUIET_END, 0, tz), critical: false, text: texts.hcg() });
    }
  }
  return out;
}

/** Réconcilie les rappels des 48 h à venir avec l'agenda et les cycles. Renvoie le nombre créés / annulés. */
export async function planReminders(clinicId: string, now = new Date()) {
  const clinic = await prisma.clinic.findUniqueOrThrow({ where: { id: clinicId } });
  const tz = clinic.timezone;
  const horizon = new Date(now.getTime() + HORIZON);
  const wanted = clinic.remindersEnabled ? await desiredFor(clinicId, now, { tz, eveHour: clinic.reminderEveHour, injectionHour: clinic.injectionHour }) : [];
  const patients = new Map((await prisma.patient.findMany({ where: { id: { in: [...new Set(wanted.map((w) => w.patientId))] } }, select: { id: true, phone: true, reminderChannel: true, lang: true } })).map((p) => [p.id, p]));
  const existing = new Map((await prisma.reminder.findMany({ where: { clinicId, key: { in: wanted.map((w) => w.key) } } })).map((r) => [r.key, r]));
  const keep = new Set<string>();
  let created = 0;
  for (const w of wanted) {
    const at = sendTime(w, now, tz);
    if (!at || at > horizon) continue;
    keep.add(w.key);
    const p = patients.get(w.patientId)!;
    const lang: Lang = p.lang === 'fr' ? 'fr' : 'ht';
    const to = p.phone ? normalizePhone(p.phone) : null;
    const ignored = p.reminderChannel === 'AUCUN' ? 'Rappels refusés par la personne' : !to ? 'Numéro de téléphone absent ou invalide' : null;
    const data = {
      channel: p.reminderChannel as ReminderChannel, to, scheduledAt: at, eventAt: w.eventAt,
      body: w.text({ clinic: clinic.name, phone: clinic.phone ?? '', tz, discreet: clinic.reminderDiscreet, lang, sendAt: at }),
      status: ignored ? 'IGNORE' as const : 'PLANIFIE' as const, error: ignored,
    };
    const r = existing.get(w.key);
    if (!r) {
      await prisma.reminder.create({ data: { clinicId, key: w.key, kind: w.kind, patientId: w.patientId, dossierId: w.dossierId, sourceId: w.sourceId, ...data } }).catch(() => undefined); // course entre deux passages : la clé unique tranche
      created++;
    } else if (r.status === 'PLANIFIE' || r.status === 'IGNORE' || (r.status === 'ANNULE' && !r.error?.startsWith('Annulé par'))) {
      // une annulation automatique est levée si l'événement redevient d'actualité ; jamais celle d'un membre du personnel
      await prisma.reminder.update({ where: { id: r.id }, data });
    }
  }
  // Rappels devenus sans objet : événement déplacé, annulé, étape franchie, trop tard ou rappels désactivés
  const stale = await prisma.reminder.updateMany({
    where: { clinicId, key: { notIn: [...keep] }, scheduledAt: { lte: horizon }, OR: [{ status: 'PLANIFIE' }, { status: 'IGNORE', eventAt: { gt: now } }] },
    data: { status: 'ANNULE', error: clinic.remindersEnabled ? 'Événement modifié, annulé ou trop proche' : 'Rappels désactivés par la clinique' },
  });
  return { created, cancelled: stale.count };
}

// ───────── Envoi ─────────
type Sender = (channel: Channel, to: string, text: string) => Promise<Channel>;

/** Envoie les rappels arrivés à échéance (3 tentatives espacées de 10 min). */
export async function dispatchReminders(clinicId: string, now = new Date(), send: Sender = (c, t, x) => sendMessage(c, t, x)) {
  // Reprise après un arrêt brutal pendant un envoi
  await prisma.reminder.updateMany({ where: { clinicId, status: 'EN_COURS', updatedAt: { lt: new Date(now.getTime() - 10 * 60_000) } }, data: { status: 'PLANIFIE' } });
  const due = await prisma.reminder.findMany({ where: { clinicId, status: 'PLANIFIE', scheduledAt: { lte: now } }, orderBy: { scheduledAt: 'asc' }, take: 50 });
  let sent = 0, failed = 0;
  for (const r of due) {
    const claimed = await prisma.reminder.updateMany({ where: { id: r.id, status: 'PLANIFIE' }, data: { status: 'EN_COURS' } });
    if (!claimed.count) continue;
    try {
      const via = await send(r.channel === 'WHATSAPP' ? 'WHATSAPP' : 'SMS', r.to!, r.body);
      await prisma.reminder.update({ where: { id: r.id }, data: { status: 'ENVOYE', sentAt: new Date(), sentVia: via, attempts: { increment: 1 }, error: via !== r.channel ? 'WhatsApp non configuré : envoyé par SMS' : null } });
      sent++;
    } catch (e) {
      const attempts = r.attempts + 1;
      const data: Prisma.ReminderUpdateInput = attempts >= MAX_ATTEMPTS
        ? { status: 'ECHEC', attempts, error: (e as Error).message }
        : { status: 'PLANIFIE', attempts, error: (e as Error).message, scheduledAt: new Date(now.getTime() + 10 * 60_000) };
      await prisma.reminder.update({ where: { id: r.id }, data });
      failed++;
    }
  }
  return { sent, failed };
}

export async function runReminders(now = new Date()) {
  const clinics = await prisma.clinic.findMany({ select: { id: true } });
  const total = { created: 0, cancelled: 0, sent: 0, failed: 0 };
  for (const c of clinics) {
    const p = await planReminders(c.id, now);
    const d = await dispatchReminders(c.id, now);
    total.created += p.created; total.cancelled += p.cancelled; total.sent += d.sent; total.failed += d.failed;
  }
  return total;
}

/** Boucle d'envoi (désactivée en test, ou si REMINDER_INTERVAL_SEC=0). */
export function startReminderLoop(app: FastifyInstance) {
  if (env.NODE_ENV === 'test' || !env.REMINDER_INTERVAL_SEC) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runReminders();
      if (r.sent || r.failed) app.log.info(r, 'Rappels');
    } catch (e) { app.log.error(e, 'Rappels : échec du passage'); } finally { running = false; }
  };
  const first = setTimeout(tick, 5_000);
  const timer = setInterval(tick, env.REMINDER_INTERVAL_SEC * 1000);
  app.addHook('onClose', async () => { clearTimeout(first); clearInterval(timer); });
}

/** Exemples de messages (réglages : aperçu du mode discret et des deux langues). */
export function sampleTexts(clinic: { name: string; phone: string | null; timezone: string }, discreet: boolean, now = new Date()) {
  const tz = clinic.timezone;
  const tomorrow = addYmd(localYmd(now, tz), 1);
  const rdv = zonedTime(tomorrow, 8, 30, tz);
  const inj = zonedTime(localYmd(now, tz), 20, 0, tz);
  const trig = zonedTime(localYmd(now, tz), 22, 0, tz);
  const opu = zonedTime(addYmd(localYmd(now, tz), 2), 8, 0, tz);
  const out = {} as Record<Lang, Record<ReminderKind, string>>;
  for (const lang of ['ht', 'fr'] as Lang[]) {
    const c = (sendAt: Date): Ctx => ({ clinic: clinic.name, phone: clinic.phone ?? '', tz, discreet, lang, sendAt });
    out[lang] = {
      RDV: texts.rdv('PONCTION', rdv)(c(zonedTime(localYmd(now, tz), 18, 0, tz))),
      INJECTION: texts.injection(150, inj)(c(new Date(inj.getTime() - HOUR))),
      DECLENCHEMENT: texts.trigger('Ovitrelle', trig, opu)(c(new Date(trig.getTime() - HOUR))),
      HCG: texts.hcg()(c(now)),
    };
  }
  return out;
}
