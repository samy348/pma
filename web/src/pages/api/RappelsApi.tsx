import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, MessageCircle, MessageSquare, Play, RotateCcw, X } from 'lucide-react';
import { api, type ApiReminder, type ApiReminderSummary, type ReminderChannel, type ReminderKind, type ReminderStatus } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { hhmm } from '../../lib/time';
import { Alert, Badge, Button, Card, Field, Metric, PageHeader, Table, Td, Tabs, Toggle, inputCls, type Tone } from '../../components/ui';

// Rappels SMS / WhatsApp : générés automatiquement depuis l'agenda et les cycles, envoyés par la passerelle.
// L'accueil suit les envois et corrige les numéros ; la direction règle les heures et le mode discret.

export const kindLabel: Record<ReminderKind, string> = { RDV: 'Rendez-vous', INJECTION: 'Injection', DECLENCHEMENT: 'Déclenchement', HCG: 'β-hCG' };
export const statusLabel: Record<ReminderStatus, string> = { PLANIFIE: 'Planifié', EN_COURS: 'En cours', ENVOYE: 'Envoyé', ECHEC: 'Échec', ANNULE: 'Annulé', IGNORE: 'Non envoyable' };
const statusTone: Record<ReminderStatus, Tone> = { PLANIFIE: 'info', EN_COURS: 'info', ENVOYE: 'good', ECHEC: 'bad', ANNULE: 'neutral', IGNORE: 'warn' };
export const channelLabel: Record<ReminderChannel, string> = { SMS: 'SMS', WHATSAPP: 'WhatsApp', AUCUN: 'Aucun rappel' };
const fmt = (iso: string, tz: string) => `${new Date(iso).toLocaleDateString('fr-FR', { timeZone: tz, weekday: 'short', day: '2-digit', month: '2-digit' })} ${hhmm(iso, tz)}`;

export function ChannelIcon({ c }: { c: ReminderChannel | null }) {
  return c === 'WHATSAPP' ? <MessageCircle size={13} className="text-emerald-600" /> : <MessageSquare size={13} className="text-sky-600" />;
}

/** Tableau de rappels, partagé avec la fiche dossier. */
export function ReminderTable({ rows, tz, canAct, onChanged, showPatient = true }: { rows: ApiReminder[]; tz: string; canAct: boolean; onChanged: () => void; showPatient?: boolean }) {
  const { toast } = useApp();
  const act = async (r: ApiReminder, what: 'cancel' | 'retry') => {
    try {
      const u = await api.post<ApiReminder>(`/reminders/${r.id}/${what}`);
      toast(what === 'cancel' ? 'Rappel annulé' : u.status === 'ENVOYE' ? 'Rappel renvoyé' : `Nouvel échec : ${u.error ?? ''}`, what === 'retry' && u.status !== 'ENVOYE' ? 'bad' : undefined);
      onChanged();
    } catch (e) { toast((e as Error).message, 'bad'); }
  };
  if (!rows.length) return <p className="p-6 text-center text-sm text-muted">Aucun rappel.</p>;
  return (
    <Table head={['Envoi', ...(showPatient ? ['Personne'] : []), 'Rappel', 'Message', 'Statut', '']}>
      {rows.map((r) => (
        <tr key={r.id} data-reminder={r.kind}>
          <Td className="num whitespace-nowrap">{fmt(r.sentAt ?? r.scheduledAt, tz)}</Td>
          {showPatient && (
            <Td>{r.patient ? `${r.patient.firstName} ${r.patient.lastName}` : '—'}
              <div className="text-[11px] text-muted">{r.dossierId ? <Link to={`/patients/${r.dossierId}`} className="hover:underline">{r.dossierNumber}</Link> : null}{r.to && <> · <span className="num">{r.to}</span></>}</div></Td>
          )}
          <Td className="whitespace-nowrap"><span className="flex items-center gap-1.5"><ChannelIcon c={r.sentVia ?? r.channel} />{kindLabel[r.kind]}</span><div className="text-[11px] text-muted">pour le {fmt(r.eventAt, tz)}</div></Td>
          <Td className="min-w-[300px] max-w-[460px] text-[12px]">{r.body}</Td>
          <Td><Badge tone={statusTone[r.status]}>{statusLabel[r.status]}</Badge>{r.error && <div className="mt-0.5 text-[11px] text-muted">{r.error}</div>}</Td>
          <Td className="whitespace-nowrap text-right">
            {canAct && (r.status === 'PLANIFIE' || r.status === 'IGNORE') && <Button size="sm" variant="ghost" icon={<X size={13} />} onClick={() => void act(r, 'cancel')}>Annuler</Button>}
            {canAct && r.status === 'ECHEC' && new Date(r.eventAt) > new Date() && <Button size="sm" icon={<RotateCcw size={13} />} onClick={() => void act(r, 'retry')}>Renvoyer</Button>}
          </Td>
        </tr>
      ))}
    </Table>
  );
}

export default function RappelsApi() {
  const { me } = useAuth();
  const { toast } = useApp();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const canAct = !!me && ['ACCUEIL', 'COORDINATRICE', 'DIRECTION', 'MEDECIN'].includes(me.role);
  const isDirection = me?.role === 'DIRECTION';
  const [tab, setTab] = useState<'avenir' | 'envoyes' | 'problemes'>('avenir');
  const summary = useAsync(() => api.get<ApiReminderSummary>('/reminders/summary'), []);
  const query = tab === 'avenir' ? 'status=PLANIFIE,EN_COURS&days=1' : tab === 'envoyes' ? 'status=ENVOYE&days=7' : 'status=ECHEC,IGNORE&days=7';
  const rows = useAsync(() => api.get<ApiReminder[]>(`/reminders?${query}`), [tab]);
  const reload = () => { void summary.reload(); void rows.reload(); };
  const [running, setRunning] = useState(false);
  const s = summary.data;

  const run = async () => {
    setRunning(true);
    try {
      const r = await api.post<{ created: number; cancelled: number; sent: number; failed: number }>('/reminders/run');
      toast(`${r.sent} envoyé(s) · ${r.created} planifié(s) · ${r.cancelled} annulé(s)${r.failed ? ` · ${r.failed} échec(s)` : ''}`, r.failed ? 'bad' : undefined);
      reload();
    } catch (e) { toast((e as Error).message, 'bad'); } finally { setRunning(false); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Rappels SMS & WhatsApp" subtitle="Rendez-vous la veille, injections de stimulation, déclenchement, prise de sang β-hCG : générés automatiquement depuis l'agenda et les cycles"
        actions={canAct && <Button icon={<Play size={14} />} disabled={running} onClick={() => void run()}>Lancer un passage maintenant</Button>} />
      {s && !s.settings.enabled && <Alert tone="warn" title="Rappels désactivés pour la clinique">Aucun message n'est envoyé. La direction peut les réactiver ci-dessous.</Alert>}
      {s && s.gateway.provider === 'console' && <Alert tone="info" title="Passerelle en mode essai">Les messages sont inscrits dans les journaux du serveur, pas envoyés. Configurer Twilio pour l'envoi réel (voir la documentation de déploiement).</Alert>}
      {s && s.gateway.provider === 'twilio' && !s.gateway.whatsapp && <Alert tone="info" title="WhatsApp non configuré">Les personnes ayant choisi WhatsApp reçoivent leurs rappels par SMS.</Alert>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Planifiés (48 h)" value={s?.counts.planned ?? '—'} />
        <Metric label="Envoyés aujourd'hui" value={s?.counts.sentToday ?? '—'} tone="good" />
        <Metric label="Échecs (7 j)" value={s?.counts.failed ?? '—'} tone={s?.counts.failed ? 'bad' : undefined} />
        <Metric label="Personnes injoignables" value={s?.counts.ignored ?? '—'} tone={s?.counts.ignored ? 'warn' : undefined} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card bodyClass="p-0" title={<Tabs value={tab} onChange={setTab} items={[{ id: 'avenir', label: 'À venir' }, { id: 'envoyes', label: 'Envoyés (7 j)' }, { id: 'problemes', label: `À corriger${s && s.counts.failed + s.counts.ignored ? ` (${s.counts.failed + s.counts.ignored})` : ''}` }]} />}>
          {tab === 'problemes' && <p className="border-b border-line px-4 py-2 text-[12px] text-muted">« Non envoyable » : numéro absent ou invalide, ou rappels refusés. Corriger le numéro dans le dossier : le rappel est replanifié au passage suivant.</p>}
          {rows.loading && !rows.data ? <p className="p-6 text-center text-sm text-muted">Chargement…</p> : <ReminderTable rows={rows.data ?? []} tz={tz} canAct={canAct} onChanged={reload} />}
        </Card>
        <div className="space-y-4">
          {s && <Settings s={s} canEdit={isDirection} onSaved={reload} />}
          {s && (
            <Card title="Exemples de messages" subtitle={s.settings.discreet ? 'Mode discret' : 'Mode standard'}>
              <div className="space-y-2 text-[12px]">
                {(['RDV', 'INJECTION', 'DECLENCHEMENT', 'HCG'] as ReminderKind[]).map((k) => (
                  <div key={k} className="rounded-md bg-sunken p-2">
                    <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{kindLabel[k]}</div>
                    <p data-sample={k}>{s.samples.ht[k]}</p>
                    <p className="mt-1 text-muted">{s.samples.fr[k]}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Settings({ s, canEdit, onSaved }: { s: ApiReminderSummary; canEdit: boolean; onSaved: () => void }) {
  const { toast } = useApp();
  const [v, setV] = useState(s.settings);
  const dirty = JSON.stringify(v) !== JSON.stringify(s.settings);
  const save = async () => {
    try { await api.patch('/reminders/settings', v); toast('Réglages enregistrés'); onSaved(); } catch (e) { toast((e as Error).message, 'bad'); }
  };
  return (
    <Card title={<span className="flex items-center gap-2"><BellRing size={15} />Réglages</span>} subtitle={canEdit ? undefined : 'Modifiables par la direction'}>
      {!canEdit ? (
        <ul className="space-y-1 text-[13px]" data-settings-readonly>
          <li>Envoi aux patientes : <b>{s.settings.enabled ? 'activé' : 'désactivé'}</b></li>
          <li>Rappel de rendez-vous : la veille à <b>{s.settings.eveHour} h</b></li>
          <li>Injection du soir : <b>{s.settings.injectionHour} h</b></li>
          <li>Mode discret : <b>{s.settings.discreet ? 'oui' : 'non'}</b></li>
          <li className="pt-1 text-[11px] text-muted">Aucun envoi entre 21 h et 7 h, sauf le rappel du déclenchement.</li>
        </ul>
      ) : (
      <div className="space-y-3">
        <Toggle checked={v.enabled} onChange={(enabled) => setV({ ...v, enabled })} label="Envoyer les rappels aux patientes" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Rappel de rendez-vous, la veille à"><select id="rm-eve" className={inputCls} value={v.eveHour} onChange={(e) => setV({ ...v, eveHour: Number(e.target.value) })}>{[12, 14, 16, 17, 18, 19, 20].map((h) => <option key={h} value={h}>{h} h</option>)}</select></Field>
          <Field label="Heure de l'injection du soir"><select id="rm-inj" className={inputCls} value={v.injectionHour} onChange={(e) => setV({ ...v, injectionHour: Number(e.target.value) })}>{[18, 19, 20, 21, 22].map((h) => <option key={h} value={h}>{h} h</option>)}</select></Field>
        </div>
        <Toggle checked={v.discreet} onChange={(discreet) => setV({ ...v, discreet })} label="Mode discret : ni nom de clinique ni détail médical (téléphone partagé)" />
        <p className="text-[11px] text-muted">Aucun envoi entre 21 h et 7 h, sauf le rappel du déclenchement. Langue et canal se règlent par personne, dans le dossier ou par la patiente sur son portail.</p>
        <Button variant="primary" className="w-full" disabled={!dirty} onClick={() => void save()}>Enregistrer</Button>
      </div>
      )}
    </Card>
  );
}
