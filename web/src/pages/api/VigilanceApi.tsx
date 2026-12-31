import { useEffect, useState } from 'react';
import { Plus, ShieldAlert, Send, CheckCircle2 } from 'lucide-react';
import { api, type AdverseType, type ApiAdverseEvent, type ApiDossier } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { Alert, Badge, Button, Card, Field, Metric, Modal, PageHeader, Table, Td, Tabs, inputCls, cx, type Tone } from '../../components/ui';

export const typeLabel: Record<AdverseType, string> = {
  HSO: 'Hyperstimulation ovarienne', COMPLICATION_PONCTION: 'Complication de ponction', INFECTION: 'Infection', INCIDENT_CUVE: 'Incident de cuve / cryoconservation',
  ERREUR_ATTRIBUTION: 'Erreur d’attribution (gamètes, embryons)', PERTE_ECHANTILLON: 'Perte d’échantillon', AUTRE: 'Autre',
};
const sevTone: Record<ApiAdverseEvent['severity'], Tone> = { GRAVE: 'bad', MODERE: 'warn', MINEUR: 'neutral' };
const sevLabel = { GRAVE: 'Grave', MODERE: 'Modéré', MINEUR: 'Mineur' };
const stLabel = { DECLARE: 'Déclaré', EN_ANALYSE: 'En analyse', CLOS: 'Clos' };
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export default function VigilanceApi() {
  const { me } = useAuth();
  const [filter, setFilter] = useState<'OUVERTS' | 'CLOS' | 'ALL'>('OUVERTS');
  const list = useAsync(() => api.get<ApiAdverseEvent[]>(`/adverse-events${filter === 'ALL' ? '' : `?status=${filter}`}`), [filter]);
  const all = useAsync(() => api.get<ApiAdverseEvent[]>('/adverse-events'), []);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = list.data ?? [];
  const overdue = (all.data ?? []).filter((e) => e.reportOverdue);
  const reload = () => { void list.reload(); void all.reload(); };
  const canDecide = me?.role === 'MEDECIN' || me?.role === 'DIRECTION' || me?.role === 'ADMIN';

  return (
    <div className="space-y-4">
      <PageHeader title="AMP-vigilance" subtitle="Événements indésirables : déclaration interne, déclaration à l’autorité sanitaire sous 48 h pour les cas graves, analyse des causes, actions correctives"
        actions={<Button variant="danger" icon={<Plus size={15} />} onClick={() => setCreating(true)}>Déclarer un événement</Button>} />
      {overdue.map((e) => <Alert key={e.id} tone="bad" title={`${e.number} · événement grave non déclaré à l’autorité sanitaire (échéance dépassée le ${fmt(e.reportDueAt)})`} action={<Button size="sm" onClick={() => setOpenId(e.id)}>Traiter</Button>}>{typeLabel[e.type]}</Alert>)}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Ouverts" value={(all.data ?? []).filter((e) => e.status !== 'CLOS').length} />
        <Metric label="Graves (12 mois)" value={(all.data ?? []).filter((e) => e.severity === 'GRAVE' && Date.now() - new Date(e.occurredAt).getTime() < 365 * 864e5).length} />
        <Metric label="Déclarations en retard" value={overdue.length} tone={overdue.length ? 'bad' : 'good'} />
        <Metric label="Hyperstimulations (12 mois)" value={(all.data ?? []).filter((e) => e.type === 'HSO' && Date.now() - new Date(e.occurredAt).getTime() < 365 * 864e5).length} />
      </div>
      <Tabs value={filter} onChange={setFilter} items={[{ id: 'OUVERTS', label: 'Ouverts' }, { id: 'CLOS', label: 'Clos' }, { id: 'ALL', label: 'Tous' }]} />
      <Card bodyClass="p-0">
        <Table head={['N°', 'Survenue', 'Type', 'Gravité', 'Patiente', 'Statut', 'Autorité sanitaire']}>
          {rows.map((e) => (
            <tr key={e.id} className="cursor-pointer hover:bg-sunken/60" onClick={() => setOpenId(e.id)}>
              <Td className="num font-semibold">{e.number}</Td><Td className="num text-xs">{fmt(e.occurredAt)}</Td><Td>{typeLabel[e.type]}</Td>
              <Td><Badge tone={sevTone[e.severity]}>{sevLabel[e.severity]}</Badge></Td>
              <Td className="text-xs">{e.dossier ? `${e.dossier.woman.firstName} ${e.dossier.woman.lastName}` : '—'}</Td>
              <Td><Badge tone={e.status === 'CLOS' ? 'good' : 'info'}>{stLabel[e.status]}</Badge></Td>
              <Td className="text-xs">{e.severity !== 'GRAVE' ? 'non requise' : e.reportedAt ? <span className="text-emerald-700 dark:text-emerald-300">déclaré · {e.reportReference}</span> : <span className={cx(e.reportOverdue && 'font-bold text-rose-600')}>avant le {fmt(e.reportDueAt)}</span>}</Td>
            </tr>
          ))}
          {!list.loading && rows.length === 0 && <tr><Td className="py-10 text-center text-muted">Aucun événement.</Td></tr>}
        </Table>
      </Card>
      {creating && <NewEvent onClose={() => setCreating(false)} onDone={() => { setCreating(false); reload(); }} />}
      {openId && <EventDetail id={openId} rows={all.data ?? []} canDecide={canDecide} onClose={() => setOpenId(null)} onChanged={reload} />}
    </div>
  );
}

function NewEvent({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const [f, setF] = useState({ type: 'HSO' as AdverseType, severity: 'MODERE' as ApiAdverseEvent['severity'], occurredAt: new Date().toISOString().slice(0, 16), description: '', immediateActions: '' });
  const [q, setQ] = useState(''); const [results, setResults] = useState<ApiDossier[]>([]); const [dossier, setDossier] = useState<ApiDossier | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (dossier) return;
    const timer = setTimeout(() => { api.get<ApiDossier[]>(`/dossiers${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => setResults(r.slice(0, 5))).catch(() => setResults([])); }, 200);
    return () => clearTimeout(timer);
  }, [q, dossier]);
  return (
    <Modal open onClose={onClose} title={<span className="flex items-center gap-2"><ShieldAlert size={16} />Déclarer un événement indésirable</span>} width="max-w-xl"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="danger" disabled={f.description.trim().length < 10} onClick={async () => {
        setError('');
        try { const e = await api.post<ApiAdverseEvent>('/adverse-events', { ...f, occurredAt: new Date(f.occurredAt), dossierId: dossier?.id, immediateActions: f.immediateActions || undefined }); toast(`Événement ${e.number} déclaré${e.severity === 'GRAVE' ? ' · à déclarer à l’autorité sanitaire sous 48 h' : ''}`); onDone(); }
        catch (err) { setError((err as Error).message); }
      }}>Déclarer</Button></>}>
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Type"><select id="ev-type" className={inputCls} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as AdverseType })}>{(Object.keys(typeLabel) as AdverseType[]).map((k) => <option key={k} value={k}>{typeLabel[k]}</option>)}</select></Field>
          <Field label="Survenu le"><input id="ev-date" type="datetime-local" className={inputCls} value={f.occurredAt} onChange={(e) => setF({ ...f, occurredAt: e.target.value })} /></Field>
        </div>
        <Field label="Gravité" group><Tabs value={f.severity} onChange={(s) => setF({ ...f, severity: s })} items={[{ id: 'GRAVE', label: 'Grave' }, { id: 'MODERE', label: 'Modéré' }, { id: 'MINEUR', label: 'Mineur' }]} /></Field>
        {f.severity === 'GRAVE' && <p className="rounded bg-rose-50 p-2 text-[11px] text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">Événement grave (menace vitale, hospitalisation, perte de gamètes ou d’embryons, erreur d’attribution) : déclaration à l’autorité sanitaire dans les 48 heures.</p>}
        <Field label="Patiente concernée (facultatif)">
          {dossier ? <div className="flex items-center justify-between rounded border border-brand-300 bg-brand-50 px-3 py-1.5 text-[13px] dark:bg-brand-900/30"><b>{dossier.woman.firstName} {dossier.woman.lastName}</b><Button size="sm" variant="ghost" onClick={() => setDossier(null)}>Changer</Button></div> : (
            <div><input id="ev-dossier" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un dossier…" />
              <ul className="mt-1 rounded border border-line">{results.map((d) => <li key={d.id}><button className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-sunken" onClick={() => setDossier(d)}>{d.woman.firstName} {d.woman.lastName} <span className="num text-[11px] text-muted">{d.number}</span></button></li>)}</ul></div>
          )}
        </Field>
        <Field label="Description des faits"><textarea id="ev-desc" className={cx(inputCls, 'h-20 py-2')} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Mesures immédiates prises"><textarea id="ev-actions" className={cx(inputCls, 'h-16 py-2')} value={f.immediateActions} onChange={(e) => setF({ ...f, immediateActions: e.target.value })} /></Field>
        {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      </div>
    </Modal>
  );
}

function EventDetail({ id, rows, canDecide, onClose, onChanged }: { id: string; rows: ApiAdverseEvent[]; canDecide: boolean; onClose: () => void; onChanged: () => void }) {
  const { toast } = useApp();
  const e = rows.find((x) => x.id === id);
  const [cause, setCause] = useState(e?.rootCause ?? '');
  const [actions, setActions] = useState(e?.correctiveActions ?? '');
  const [ref, setRef] = useState('');
  if (!e) return null;
  const run = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); toast(msg); onChanged(); } catch (err) { toast((err as Error).message, 'bad'); } };
  const closed = e.status === 'CLOS';
  return (
    <Modal open onClose={onClose} width="max-w-2xl" title={<span className="flex items-center gap-2">{e.number} · {typeLabel[e.type]} <Badge tone={sevTone[e.severity]}>{sevLabel[e.severity]}</Badge></span>}
      footer={<>{!closed && <Button onClick={() => run(() => api.patch(`/adverse-events/${e.id}`, { rootCause: cause || undefined, correctiveActions: actions || undefined }), 'Analyse enregistrée')}>Enregistrer l’analyse</Button>}
        {!closed && canDecide && <Button variant="primary" icon={<CheckCircle2 size={14} />} onClick={() => run(async () => { await api.patch(`/adverse-events/${e.id}`, { rootCause: cause || undefined, correctiveActions: actions || undefined }); await api.post(`/adverse-events/${e.id}/close`); onClose(); }, 'Événement clos')}>Clore</Button>}</>}>
      <dl className="space-y-1.5 text-[13px]">
        <div className="flex justify-between gap-3"><dt className="text-muted">Survenue</dt><dd>{fmt(e.occurredAt)}</dd></div>
        {e.dossier && <div className="flex justify-between gap-3"><dt className="text-muted">Patiente</dt><dd>{e.dossier.woman.firstName} {e.dossier.woman.lastName} · <span className="num">{e.dossier.number}</span></dd></div>}
        <div className="flex justify-between gap-3"><dt className="text-muted">Statut</dt><dd>{stLabel[e.status]}{e.closedAt && ` le ${fmt(e.closedAt)}`}</dd></div>
      </dl>
      <p className="mt-3 text-[13px]"><b>Faits :</b> {e.description}</p>
      {e.immediateActions && <p className="mt-1 text-[13px]"><b>Mesures immédiates :</b> {e.immediateActions}</p>}
      {e.severity === 'GRAVE' && (
        <div className={cx('mt-3 rounded-md border p-3', e.reportedAt ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30' : 'border-rose-300 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30')}>
          <div className="text-[13px] font-semibold">Déclaration à l’autorité sanitaire</div>
          {e.reportedAt ? <p className="text-xs">Déclaré le {fmt(e.reportedAt)} · référence {e.reportReference}</p> : (
            <>
              <p className="text-xs">À faire avant le {fmt(e.reportDueAt)}{e.reportOverdue && ' · échéance dépassée'}.</p>
              {canDecide && <div className="mt-2 flex gap-2"><input id="ev-ref" className={inputCls} value={ref} onChange={(x) => setRef(x.target.value)} placeholder="Référence de la déclaration" /><Button icon={<Send size={13} />} disabled={ref.trim().length < 3} onClick={() => run(() => api.post(`/adverse-events/${e.id}/report`, { reference: ref }), 'Déclaration enregistrée')}>Enregistrer</Button></div>}
            </>
          )}
        </div>
      )}
      <div className="mt-3 space-y-2">
        <Field label="Cause identifiée"><textarea id="ev-cause" disabled={closed} className={cx(inputCls, 'h-16 py-2')} value={cause} onChange={(x) => setCause(x.target.value)} /></Field>
        <Field label="Actions correctives"><textarea id="ev-corr" disabled={closed} className={cx(inputCls, 'h-16 py-2')} value={actions} onChange={(x) => setActions(x.target.value)} /></Field>
      </div>
    </Modal>
  );
}
