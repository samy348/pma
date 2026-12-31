import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, CheckCircle2, Clock, Lock, Plus, Printer, Sparkles, UsersRound } from 'lucide-react';
import {
  api, type ApiDossier, type ApiRole, type ApiStaffCase, type ApiStaffMeeting, type ApiStaffMeetingRow, type ApiStaffSuggestion, type ApiUser, type StaffDecisionType,
} from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { localYmd, zonedToUtc } from '../../lib/time';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { Alert, Badge, Button, Card, Field, Modal, PageHeader, inputCls, cx, type Tone } from '../../components/ui';

export const decisionLabel: Record<StaffDecisionType, string> = {
  POURSUIVRE: 'Poursuivre la stratégie en cours', CHANGER_PROTOCOLE: 'Changer de protocole de stimulation', BILAN_COMPLEMENTAIRE: 'Bilan complémentaire',
  TRANSFERT_DEUX_EMBRYONS: 'Transfert de deux embryons', PGT: 'Diagnostic préimplantatoire (PGT)', DON_OVOCYTES: 'Orientation vers un don d’ovocytes',
  DON_SPERME: 'Orientation vers un don de spermatozoïdes', ARRET_PRISE_EN_CHARGE: 'Arrêt de la prise en charge', AUTRE: 'Autre',
};
const roleLabel: Partial<Record<ApiRole, string>> = { MEDECIN: 'Médecin', EMBRYOLOGISTE: 'Embryologiste', COORDINATRICE: 'Coordinatrice', DIRECTION: 'Direction' };
const caseTone: Record<ApiStaffCase['status'], Tone> = { A_DISCUTER: 'warn', DECIDE: 'good', REPORTE: 'neutral' };
const caseLabel: Record<ApiStaffCase['status'], string> = { A_DISCUTER: 'À discuter', DECIDE: 'Décidé', REPORTE: 'Reporté' };
const outcomeLabel: Record<string, string> = { NEGATIF: 'Négatif', GROSSESSE_EVOLUTIVE: 'Grossesse évolutive', FAUSSE_COUCHE: 'Fausse couche', GEU: 'GEU', BIOCHIMIQUE: 'Grossesse biochimique', ANNULE: 'Annulé', CLOS: 'Clos' };
const outcomeText = (o: string) => (o.startsWith('EN_COURS') ? `En cours (${o.split('· ')[1]?.toLowerCase().replace('_', ' ') ?? ''})` : outcomeLabel[o] ?? o);
// Heures affichées dans le fuseau de la clinique, quel que soit celui de l'ordinateur.
let TZ = 'America/Port-au-Prince';
const fmtDate = (iso: string) => new Date(iso).toLocaleString('fr-FR', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const STAFF_ROLES: ApiRole[] = ['MEDECIN', 'EMBRYOLOGISTE', 'COORDINATRICE', 'DIRECTION'];

export default function StaffApi() {
  const { me } = useAuth();
  if (me?.clinic.timezone) TZ = me.clinic.timezone;
  const role = me?.role;
  const canOrganize = !!role && STAFF_ROLES.includes(role);
  const meetings = useAsync(() => api.get<ApiStaffMeetingRow[]>('/staff/meetings'), []);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Par défaut : la prochaine réunion planifiée, sinon la plus récente.
  useEffect(() => {
    if (selected || !meetings.data?.length) return;
    const planned = meetings.data.filter((m) => m.status === 'PLANIFIEE').sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    setSelected((planned[0] ?? meetings.data[0]).id);
  }, [meetings.data, selected]);

  const upcoming = (meetings.data ?? []).filter((m) => m.status === 'PLANIFIEE').sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const past = (meetings.data ?? []).filter((m) => m.status === 'CLOSE');

  return (
    <div className="space-y-4">
      <PageHeader title="Staff RCP" subtitle="Réunion de concertation pluridisciplinaire : dossiers présentés, quorum médecin et embryologiste, décisions tracées et reportées dans le dossier"
        actions={canOrganize && <Button variant="primary" icon={<CalendarPlus size={15} />} onClick={() => setCreating(true)}>Planifier une réunion</Button>} />
      {meetings.error && <Alert tone="bad" title={meetings.error} />}
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="space-y-3">
          <MeetingList title="À venir" rows={upcoming} selected={selected} onSelect={setSelected} empty="Aucune réunion planifiée" />
          <MeetingList title="Archives" rows={past} selected={selected} onSelect={setSelected} empty="Aucune réunion close" />
        </div>
        <div>{selected ? <MeetingDetail key={selected} id={selected} onChanged={() => void meetings.reload()} /> : !meetings.loading && <Card><p className="py-8 text-center text-muted">Planifiez une première réunion.</p></Card>}</div>
      </div>
      {creating && <NewMeeting onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); setSelected(id); void meetings.reload(); }} />}
    </div>
  );
}

function MeetingList({ title, rows, selected, onSelect, empty }: { title: string; rows: ApiStaffMeetingRow[]; selected: string | null; onSelect: (id: string) => void; empty: string }) {
  return (
    <Card title={title} bodyClass="p-0">
      <ul className="divide-y divide-line">
        {rows.map((m) => (
          <li key={m.id}>
            <button onClick={() => onSelect(m.id)} aria-current={selected === m.id}
              className={cx('w-full px-3 py-2 text-left hover:bg-sunken/60', selected === m.id && 'bg-brand-50 dark:bg-brand-900/30')}>
              <div className="text-[13px] font-semibold">{m.title}</div>
              <div className="flex items-center justify-between text-[11px] text-muted"><span>{fmtDate(m.scheduledAt)}</span><span className="num">{m.decided}/{m.caseCount} décidé{m.decided > 1 ? 's' : ''}</span></div>
            </button>
          </li>
        ))}
        {rows.length === 0 && <li className="px-3 py-4 text-center text-xs text-muted">{empty}</li>}
      </ul>
    </Card>
  );
}

function MeetingDetail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const { me } = useAuth();
  const { toast } = useApp();
  const m = useAsync(() => api.get<ApiStaffMeeting>(`/staff/meetings/${id}`), [id]);
  const [adding, setAdding] = useState(false);
  const [editingAttendees, setEditingAttendees] = useState(false);
  const role = me?.role;
  const canOrganize = !!role && STAFF_ROLES.includes(role);
  const canClose = role === 'MEDECIN' || role === 'DIRECTION';
  const reload = () => { void m.reload(); onChanged(); };

  if (m.error) return <Alert tone="bad" title={m.error} />;
  if (!m.data) return <Card><p className="py-8 text-center text-muted">Chargement…</p></Card>;
  const meeting = m.data;
  const open = meeting.status === 'PLANIFIEE';
  const pending = meeting.cases.filter((c) => c.status === 'A_DISCUTER').length;
  const iAmPresent = !!me && meeting.attendeeIds.includes(me.id);

  const close = async () => {
    try {
      const r = await api.post<{ carriedTo: { id: string; scheduledAt: string } | null; postponedWithoutMeeting: number }>(`/staff/meetings/${id}/close`);
      toast(r.carriedTo ? `Réunion close. Dossiers reportés inscrits au staff du ${fmtDate(r.carriedTo.scheduledAt)}.` : r.postponedWithoutMeeting ? `Réunion close. ${r.postponedWithoutMeeting} dossier(s) reporté(s) sans réunion suivante : planifiez-en une.` : 'Réunion close.');
      reload();
    } catch (e) { toast((e as Error).message, 'bad'); }
  };

  return (
    <div className="space-y-3">
      <Card title={<span className="flex items-center gap-2">{meeting.title} {open ? <Badge tone="info">Planifiée</Badge> : <Badge tone="neutral"><Lock size={11} className="mr-1 inline" />Close</Badge>}</span>}
        subtitle={fmtDate(meeting.scheduledAt)}
        actions={<>
          <Button size="sm" icon={<Printer size={14} />} onClick={() => printReport(meeting, me?.clinic.name ?? '')}>Compte rendu</Button>
          {open && canClose && <Button size="sm" variant="primary" icon={<CheckCircle2 size={14} />} disabled={pending > 0} title={pending ? 'Décidez ou reportez chaque dossier avant de clore' : undefined} onClick={close}>Clore la réunion</Button>}
        </>}>
        <div className="flex flex-wrap items-center gap-2">
          <UsersRound size={15} className="text-muted" />
          <span className="text-xs font-semibold text-muted">Présents</span>
          {meeting.attendees.map((a) => <Badge key={a.id} tone={a.role === 'MEDECIN' ? 'brand' : a.role === 'EMBRYOLOGISTE' ? 'violet' : 'neutral'}>{a.name} · {roleLabel[a.role] ?? a.role}</Badge>)}
          {meeting.attendees.length === 0 && <span className="text-xs text-muted">aucun présent enregistré</span>}
          <Badge tone={meeting.quorum.ok ? 'good' : 'bad'}>{meeting.quorum.ok ? 'Quorum atteint' : 'Quorum non atteint (médecin + embryologiste)'}</Badge>
          {open && canOrganize && <Button size="sm" variant="ghost" onClick={() => setEditingAttendees(true)}>Modifier la présence</Button>}
        </div>
        {open && pending > 0 && <p className="mt-2 text-xs text-muted">{pending} dossier{pending > 1 ? 's' : ''} à discuter. La réunion ne peut être close qu’une fois chaque dossier décidé ou reporté.</p>}
      </Card>

      {open && role === 'MEDECIN' && !iAmPresent && meeting.cases.some((c) => c.status === 'A_DISCUTER') && (
        <Alert tone="info" title="Vous n’êtes pas inscrit(e) parmi les présents">Seul un médecin présent peut enregistrer une décision.</Alert>
      )}

      {meeting.cases.map((c, i) => <CaseCard key={c.id} n={i + 1} c={c} open={open} quorum={meeting.quorum.ok} canDecide={role === 'MEDECIN' && iAmPresent} canOrganize={canOrganize} onChanged={() => void m.reload()} />)}
      {meeting.cases.length === 0 && <Card><p className="py-6 text-center text-muted">Aucun dossier inscrit.</p></Card>}
      {open && canOrganize && <Button icon={<Plus size={15} />} onClick={() => setAdding(true)}>Inscrire un dossier</Button>}

      {editingAttendees && <AttendeesDialog meeting={meeting} onClose={() => setEditingAttendees(false)} onDone={() => { setEditingAttendees(false); void m.reload(); }} />}
      {adding && <AddCaseDialog meetingId={id} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
    </div>
  );
}

function CaseCard({ n, c, open, quorum, canDecide, canOrganize, onChanged }: { n: number; c: ApiStaffCase; open: boolean; quorum: boolean; canDecide: boolean; canOrganize: boolean; onChanged: () => void }) {
  const { toast } = useApp();
  const s = c.summary;
  const [type, setType] = useState<StaffDecisionType>('POURSUIVRE');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const editable = open && c.status === 'A_DISCUTER';

  const decide = async () => {
    setBusy(true);
    try { await api.post(`/staff/cases/${c.id}/decide`, { decisionType: type, decision: text.trim() }); toast('Décision enregistrée'); onChanged(); }
    catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(false); }
  };
  const postpone = async () => {
    try { await api.post(`/staff/cases/${c.id}/postpone`); toast('Dossier reporté à la prochaine réunion'); onChanged(); } catch (e) { toast((e as Error).message, 'bad'); }
  };

  return (
    <Card id={`case-${c.id}`}
      title={<span className="flex flex-wrap items-center gap-2"><span className="num text-muted">{n}.</span> <a className="hover:underline" href={`#/patients/${s.dossier.id}`}>{s.woman.name}{s.partner && ` & ${s.partner.name.split(' ')[0]}`}</a> <span className="num text-[11px] font-normal text-muted">{s.dossier.number}</span> <Badge tone={caseTone[c.status]}>{caseLabel[c.status]}</Badge>{c.carriedFromId && <Badge tone="info"><Clock size={11} className="mr-1 inline" />Reporté d’un staff précédent</Badge>}</span>}
      subtitle={<span><b>Motif :</b> {c.reason}</span>}>
      <div className="grid gap-3 md:grid-cols-[1fr_1.4fr]">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
          <dt className="text-muted">Âge</dt><dd>{s.woman.age} ans{s.partner && <span className="text-muted"> · conjoint {s.partner.age} ans</span>}</dd>
          <dt className="text-muted">Indication</dt><dd>{s.dossier.indication ?? '—'}</dd>
          <dt className="text-muted">AMH · CFA</dt><dd>{s.amh ?? '—'} ng/mL · {s.cfa ?? '—'}</dd>
          <dt className="text-muted">IMC</dt><dd className="num">{s.bmi ?? '—'}</dd>
          <dt className="text-muted">Spermogramme</dt><dd>{s.sperm ? <>{s.sperm.conclusion}{s.sperm.tms != null && <span className="num text-muted"> · TMS {s.sperm.tms} M</span>}</> : '—'}</dd>
          <dt className="text-muted">Cryoconservé</dt><dd>{s.frozen.embryos} embryon(s) · {s.frozen.oocytes} ovocyte(s)</dd>
          <dt className="text-muted">Transferts négatifs</dt><dd className={cx('num', s.failedTransfers >= 2 && 'font-semibold text-rose-600')}>{s.failedTransfers}</dd>
          {s.adverseEvents.length > 0 && <><dt className="text-muted">Vigilance</dt><dd className="flex flex-wrap gap-1">{s.adverseEvents.map((e) => <Badge key={e.number} tone={e.severity === 'GRAVE' ? 'bad' : 'warn'}>{e.number}</Badge>)}</dd></>}
        </dl>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="text-left text-[11px] text-muted"><tr><th className="pr-2">Tentative</th><th className="pr-2">Ovo.</th><th className="pr-2">MII</th><th className="pr-2">Féc.</th><th className="pr-2">Blasto</th><th className="pr-2">Transf.</th><th>Issue</th></tr></thead>
            <tbody>
              {s.attempts.map((a) => (
                <tr key={a.attempt} className="border-t border-line">
                  <td className="py-1 pr-2"><b>{a.attempt}</b> · {a.technique}{a.protocol && <div className="text-[10px] text-muted">{a.protocol}</div>}</td>
                  <td className="num pr-2">{a.oocytes ?? '—'}</td><td className="num pr-2">{a.mii ?? '—'}</td><td className="num pr-2">{a.fertilized ?? '—'}</td><td className="num pr-2">{a.blastocysts || '—'}</td><td className="num pr-2">{a.embryosTransferred ?? '—'}</td>
                  <td><Badge tone={a.outcome === 'NEGATIF' || a.outcome === 'FAUSSE_COUCHE' || a.outcome === 'GEU' ? 'bad' : a.outcome === 'GROSSESSE_EVOLUTIVE' ? 'good' : 'neutral'}>{outcomeText(a.outcome)}</Badge></td>
                </tr>
              ))}
              {s.attempts.length === 0 && <tr><td colSpan={7} className="py-2 text-muted">Aucune tentative</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {c.status === 'DECIDE' && (
        <div data-decision className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-[13px] dark:border-emerald-900 dark:bg-emerald-950/30">
          <div className="font-semibold">{c.decisionType && decisionLabel[c.decisionType]}</div>
          <p className="mt-1 whitespace-pre-wrap">{c.decision}</p>
          <p className="mt-1 text-[11px] text-muted">{c.decidedBy?.name}{c.decidedAt && ` · ${fmtDate(c.decidedAt)}`}</p>
        </div>
      )}

      {editable && (
        <div className="mt-3 space-y-2 border-t border-line pt-3">
          {canDecide ? (
            <>
              <div className="grid gap-2 sm:grid-cols-[260px_1fr]">
                <Field label="Décision"><select id={`dt-${c.id}`} className={inputCls} value={type} onChange={(e) => setType(e.target.value as StaffDecisionType)}>{(Object.keys(decisionLabel) as StaffDecisionType[]).map((k) => <option key={k} value={k}>{decisionLabel[k]}</option>)}</select></Field>
                <Field label="Argumentaire et conduite à tenir" hint="10 caractères minimum, consigné au dossier"><textarea id={`dx-${c.id}`} rows={2} className={cx(inputCls, 'h-auto py-1.5')} value={text} onChange={(e) => setText(e.target.value)} /></Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="sm" disabled={busy || !quorum || text.trim().length < 10} title={!quorum ? 'Quorum non atteint' : undefined} onClick={decide}>Enregistrer la décision</Button>
                <Button size="sm" variant="ghost" onClick={postpone}>Reporter</Button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs text-muted">
              <span>La décision est saisie par un médecin présent à la réunion.</span>
              {canOrganize && <Button size="sm" variant="ghost" onClick={postpone}>Reporter</Button>}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function AttendeesDialog({ meeting, onClose, onDone }: { meeting: ApiStaffMeeting; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const users = useAsync(() => api.get<ApiUser[]>('/users'), []);
  const [ids, setIds] = useState<string[]>(meeting.attendeeIds);
  const staff = (users.data ?? []).filter((u) => u.active && STAFF_ROLES.includes(u.role));
  const chosen = staff.filter((u) => ids.includes(u.id));
  const ok = chosen.some((u) => u.role === 'MEDECIN') && chosen.some((u) => u.role === 'EMBRYOLOGISTE');
  const save = async () => {
    try { await api.put(`/staff/meetings/${meeting.id}/attendees`, { userIds: ids }); toast('Présence enregistrée'); onDone(); } catch (e) { toast((e as Error).message, 'bad'); }
  };
  return (
    <Modal open onClose={onClose} title="Présents à la réunion"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" onClick={save}>Enregistrer</Button></>}>
      <fieldset className="space-y-1.5">
        <legend className="sr-only">Membres de l’équipe</legend>
        {STAFF_ROLES.map((r) => staff.filter((u) => u.role === r).map((u) => (
          <label key={u.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-sunken">
            <input type="checkbox" checked={ids.includes(u.id)} onChange={(e) => setIds(e.target.checked ? [...ids, u.id] : ids.filter((x) => x !== u.id))} />
            <span className="text-[13px]">{u.name}</span><span className="text-[11px] text-muted">{roleLabel[u.role]}</span>
          </label>
        )))}
      </fieldset>
      <p className={cx('mt-3 text-xs font-semibold', ok ? 'text-emerald-600' : 'text-rose-600')}>{ok ? 'Quorum atteint' : 'Quorum : au moins un médecin et un embryologiste'}</p>
    </Modal>
  );
}

function AddCaseDialog({ meetingId, onClose, onDone }: { meetingId: string; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const suggestions = useAsync(() => api.get<ApiStaffSuggestion[]>('/staff/suggestions'), []);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<ApiDossier[]>([]);
  const [picked, setPicked] = useState<{ id: string; label: string } | null>(null);
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (picked || !q) { setResults([]); return; }
    const timer = setTimeout(() => { api.get<ApiDossier[]>(`/dossiers?q=${encodeURIComponent(q)}`).then((r) => setResults(r.slice(0, 5))).catch(() => setResults([])); }, 200);
    return () => clearTimeout(timer);
  }, [q, picked]);
  const submit = async () => {
    try { await api.post(`/staff/meetings/${meetingId}/cases`, { dossierId: picked!.id, reason: reason.trim() }); toast('Dossier inscrit'); onDone(); } catch (e) { toast((e as Error).message, 'bad'); }
  };
  return (
    <Modal open onClose={onClose} title="Inscrire un dossier" width="max-w-xl"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!picked || reason.trim().length < 3} onClick={submit}>Inscrire</Button></>}>
      <div className="space-y-3">
        {!picked && (suggestions.data?.length ?? 0) > 0 && (
          <div>
            <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-muted"><Sparkles size={13} /> Dossiers à présenter</div>
            <ul className="space-y-1">{suggestions.data!.map((s) => (
              <li key={s.dossierId}><button className="w-full rounded border border-line px-3 py-1.5 text-left text-[13px] hover:bg-sunken" onClick={() => { setPicked({ id: s.dossierId, label: `${s.patient} · ${s.number}` }); setReason(s.reasons.map((r, i) => (i ? r : r[0].toUpperCase() + r.slice(1))).join(', ')); }}>
                <b>{s.patient}</b> <span className="num text-[11px] text-muted">{s.number} · {s.age} ans</span>
                <div className="text-[11px] text-rose-600">{s.reasons.join(' · ')}</div>
              </button></li>
            ))}</ul>
          </div>
        )}
        <Field label="Dossier">
          {picked ? <div className="flex items-center justify-between rounded border border-brand-300 bg-brand-50 px-3 py-1.5 text-[13px] dark:bg-brand-900/30"><b>{picked.label}</b><Button size="sm" variant="ghost" onClick={() => setPicked(null)}>Changer</Button></div> : (
            <div><input id="sc-dossier" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, numéro de dossier…" />
              {results.length > 0 && <ul className="mt-1 rounded border border-line">{results.map((d) => <li key={d.id}><button className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-sunken" onClick={() => setPicked({ id: d.id, label: `${d.woman.firstName} ${d.woman.lastName} · ${d.number}` })}>{d.woman.firstName} {d.woman.lastName}{d.partner && ` & ${d.partner.firstName}`} <span className="num text-[11px] text-muted">{d.number}</span></button></li>)}</ul>}</div>
          )}
        </Field>
        <Field label="Motif de présentation"><textarea id="sc-reason" rows={2} className={cx(inputCls, 'h-auto py-1.5')} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Question posée au staff" /></Field>
      </div>
    </Modal>
  );
}

function NewMeeting({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { toast } = useApp();
  const nextWeek = useMemo(() => `${localYmd(new Date(Date.now() + 7 * 864e5), TZ)}T16:00`, []);
  const [at, setAt] = useState(nextWeek);
  const [title, setTitle] = useState('Staff pluridisciplinaire');
  const submit = async () => {
    try { const m = await api.post<{ id: string }>('/staff/meetings', { scheduledAt: zonedToUtc(at.slice(0, 10), at.slice(11, 16), TZ).toISOString(), title }); toast('Réunion planifiée'); onCreated(m.id); } catch (e) { toast((e as Error).message, 'bad'); }
  };
  return (
    <Modal open onClose={onClose} title="Planifier une réunion"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!at || title.trim().length < 3} onClick={submit}>Planifier</Button></>}>
      <div className="space-y-3">
        <Field label="Intitulé"><input id="nm-title" className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Date et heure"><input id="nm-at" type="datetime-local" className={inputCls} value={at} onChange={(e) => setAt(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

function printReport(m: ApiStaffMeeting, clinic: string) {
  const w = window.open('', '_blank');
  if (!w) return;
  const rows = m.cases.map((c, i) => `
    <section><h2>${i + 1}. ${esc(c.summary.woman.name)} <small>${esc(c.summary.dossier.number)} · ${c.summary.woman.age} ans</small></h2>
    <p><b>Motif :</b> ${esc(c.reason)}</p>
    <p class="m">${c.summary.attempts.map((a) => `T${a.attempt} ${esc(a.technique)} : ${esc(outcomeText(a.outcome))}`).join(' · ') || 'Aucune tentative'} · AMH ${c.summary.amh ?? '—'} · ${c.summary.frozen.embryos} embryon(s) congelé(s)</p>
    ${c.status === 'DECIDE' ? `<p><b>Décision :</b> ${esc(c.decisionType ? decisionLabel[c.decisionType] : '')}<br>${esc(c.decision ?? '')}<br><span class="m">${esc(c.decidedBy?.name ?? '')}</span></p>` : `<p><b>${caseLabel[c.status]}</b></p>`}
    </section>`).join('');
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Compte rendu RCP</title>
    <style>body{font:13px system-ui,sans-serif;max-width:760px;margin:24px auto;color:#111}h1{font-size:18px;margin:0}h2{font-size:14px;margin:0 0 4px}small,.m{color:#666;font-weight:400}
    section{border-top:1px solid #ccc;padding:10px 0}.s{margin-top:32px;display:flex;justify-content:space-between}@media print{button{display:none}}</style></head><body>
    <h1>${esc(clinic)} · Compte rendu de RCP</h1>
    <p class="m">${esc(m.title)} · ${esc(fmtDate(m.scheduledAt))} · ${m.status === 'CLOSE' ? 'réunion close' : 'réunion en cours (document provisoire)'}</p>
    <p><b>Présents :</b> ${m.attendees.map((a) => `${esc(a.name)} (${roleLabel[a.role] ?? a.role})`).join(', ') || '—'} · quorum ${m.quorum.ok ? 'atteint' : 'non atteint'}</p>
    ${rows}<div class="s"><span>Signature du médecin coordonnateur</span><span>Date</span></div>
    <button onclick="print()">Imprimer</button></body></html>`);
  w.document.close();
}

