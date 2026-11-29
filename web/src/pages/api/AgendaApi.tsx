import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, CheckCircle2, Clock, Circle, XCircle, UserX } from 'lucide-react';
import { api, type ActType, type ApiAppointment, type ApiDossier, type ApiUser, type ApptStatus } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { addDays, hhmm, localYmd, minutesOfDay, zonedToUtc } from '../../lib/time';
import { useT, formatLongDate } from '../../i18n';
import { Badge, Button, Card, Field, Modal, PageHeader, inputCls, cx, type Tone } from '../../components/ui';

export const actMeta: Record<ActType, { label: string; border: string; tone: Tone }> = {
  CONSULTATION: { label: 'Consultation', border: 'border-l-violet-500', tone: 'violet' }, ECHO: { label: 'Écho', border: 'border-l-sky-500', tone: 'info' },
  PONCTION: { label: 'Ponction', border: 'border-l-amber-500', tone: 'warn' }, TRANSFERT: { label: 'Transfert', border: 'border-l-coral-500', tone: 'bad' },
  IIU: { label: 'IIU', border: 'border-l-emerald-500', tone: 'good' }, STAFF: { label: 'Staff', border: 'border-l-slate-400', tone: 'neutral' }, AUTRE: { label: 'Autre', border: 'border-l-slate-400', tone: 'neutral' },
};
const statusMeta: Record<ApptStatus, { label: string; icon: React.ReactNode }> = {
  PREVU: { label: 'Prévu', icon: <Circle size={13} className="text-muted" /> }, EN_COURS: { label: 'Arrivé·e / en cours', icon: <Clock size={13} className="text-violet-600" /> },
  TERMINE: { label: 'Terminé', icon: <CheckCircle2 size={13} className="text-emerald-600" /> }, ABSENT: { label: 'Absent·e', icon: <UserX size={13} className="text-amber-600" /> }, ANNULE: { label: 'Annulé', icon: <XCircle size={13} className="text-rose-600" /> },
};
const DEFAULT_ROOMS = ['Cabinet 1', 'Cabinet 2', 'Box écho 1', 'Bloc 1', 'Salle de transfert'];
const H0 = 7, H1 = 19, PX = 56; // 7h–19h, 56 px par heure

export default function AgendaApi() {
  const { me } = useAuth();
  const { t, lang } = useT();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const today = localYmd(new Date(), tz);
  const [day, setDay] = useState(today);
  const { data, loading, reload } = useAsync(() => api.get<ApiAppointment[]>(`/appointments?day=${day}`), [day]);
  const [editing, setEditing] = useState<ApiAppointment | 'new' | null>(null);
  const [selected, setSelected] = useState<ApiAppointment | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);

  const appts = data ?? [];
  const rooms = useMemo(() => [...new Set([...DEFAULT_ROOMS, ...appts.map((a) => a.room)])], [appts]);
  const nowMin = minutesOfDay(new Date(now), tz);
  const y = (iso: string) => ((minutesOfDay(new Date(iso), tz) - H0 * 60) / 60) * PX;
  const active = appts.filter((a) => a.status !== 'ANNULE');

  return (
    <div className="space-y-4">
      <PageHeader title={t('agenda.title')} subtitle={<span className="inline-block first-letter:uppercase">{formatLongDate(day, lang)} · {t('agenda.count', { n: active.length })}</span>}
        actions={<>
          <div className="flex items-center gap-1">
            <Button size="sm" aria-label={t('agenda.prevDay')} onClick={() => setDay(addDays(day, -1))}><ChevronLeft size={14} /></Button>
            <Button size="sm" variant={day === today ? 'primary' : 'outline'} onClick={() => setDay(today)}>{t('agenda.today')}</Button>
            <Button size="sm" aria-label={t('agenda.nextDay')} onClick={() => setDay(addDays(day, 1))}><ChevronRight size={14} /></Button>
            <input type="date" aria-label={t('agenda.pickDate')} className={cx(inputCls, 'w-36')} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </div>
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setEditing('new')}>{t('agenda.new')}</Button>
        </>} />

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card bodyClass="p-0">
          <div className="overflow-x-auto">
            <div className="grid min-w-[760px]" style={{ gridTemplateColumns: `52px repeat(${rooms.length}, minmax(120px, 1fr))` }}>
              <div className="sticky top-0 border-b border-line bg-panel" />
              {rooms.map((r) => <div key={r} className="truncate border-b border-l border-line bg-panel px-2 py-2 text-center text-[11px] font-semibold text-muted">{r}</div>)}
              <div className="relative" style={{ height: (H1 - H0) * PX }}>
                {Array.from({ length: H1 - H0 }, (_, i) => <span key={i} className="num absolute left-1 text-[10px] text-muted" style={{ top: i * PX + 2 }}>{String(H0 + i).padStart(2, '0')}:00</span>)}
              </div>
              {rooms.map((r) => (
                <div key={r} className="relative border-l border-line" style={{ height: (H1 - H0) * PX }}>
                  {Array.from({ length: H1 - H0 }, (_, i) => <div key={i} className="absolute inset-x-0 border-t border-line/70" style={{ top: i * PX }} />)}
                  {day === today && nowMin > H0 * 60 && nowMin < H1 * 60 && <div className="absolute inset-x-0 z-10 border-t-2 border-rose-500" style={{ top: ((nowMin - H0 * 60) / 60) * PX }} />}
                  {appts.filter((a) => a.room === r).map((a) => {
                    const top = y(a.startsAt), h = Math.max(26, y(a.endsAt) - top - 2);
                    return (
                      <button key={a.id} onClick={() => setSelected(a)}
                        className={cx('absolute inset-x-1 overflow-hidden rounded border border-l-4 border-line bg-panel px-1.5 py-0.5 text-left text-[11px] shadow-card hover:z-20 hover:shadow-pop', actMeta[a.type].border,
                          a.status === 'TERMINE' && 'opacity-60', (a.status === 'ANNULE' || a.status === 'ABSENT') && 'line-through opacity-40', a.status === 'EN_COURS' && 'ring-2 ring-violet-400')}
                        style={{ top: top + 1, height: h }}>
                        <div className="flex justify-between gap-1"><b className="truncate">{a.dossier ? `${a.dossier.woman.firstName} ${a.dossier.woman.lastName}` : a.note ?? t(`act.${a.type}`)}</b><span className="num shrink-0 text-muted">{hhmm(a.startsAt, tz)}</span></div>
                        <div className="truncate text-muted">{t(`act.${a.type}`)}{a.staff && ` · ${a.staff.name}`}</div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          {loading && <p className="p-3 text-center text-xs text-muted">{t('common.loading')}</p>}
        </Card>

        <Card title={t('agenda.list')} subtitle={t('agenda.listSub')}>
          <ul className="space-y-1">
            {appts.map((a) => (
              <li key={a.id}>
                <button onClick={() => setSelected(a)} className="flex w-full items-center gap-2 rounded px-1.5 py-1.5 text-left text-xs hover:bg-sunken">
                  {statusMeta[a.status].icon}<span className="num w-10 text-muted">{hhmm(a.startsAt, tz)}</span>
                  <span className="min-w-0 flex-1 truncate">{a.dossier ? `${a.dossier.woman.firstName} ${a.dossier.woman.lastName}` : a.note ?? '—'}</span>
                  <Badge tone={actMeta[a.type].tone}>{t(`act.${a.type}`)}</Badge>
                </button>
              </li>
            ))}
            {!loading && appts.length === 0 && <li className="py-6 text-center text-xs text-muted">{t('agenda.empty')}</li>}
          </ul>
        </Card>
      </div>

      {selected && <ApptActions a={selected} tz={tz} onClose={() => setSelected(null)} onEdit={() => { setEditing(selected); setSelected(null); }} onChanged={() => { setSelected(null); void reload(); }} />}
      {editing && <ApptForm initial={editing === 'new' ? null : editing} day={day} tz={tz} rooms={rooms} onClose={() => setEditing(null)} onSaved={(d) => { setEditing(null); if (d !== day) setDay(d); else void reload(); }} />}
    </div>
  );
}

function ApptActions({ a, tz, onClose, onEdit, onChanged }: { a: ApiAppointment; tz: string; onClose: () => void; onEdit: () => void; onChanged: () => void }) {
  const { toast } = useApp();
  const { t } = useT();
  const setStatus = async (status: ApptStatus) => {
    try { await api.patch(`/appointments/${a.id}`, { status }); toast(t('agenda.toastStatus', { status: t(`agenda.st.${status}`).toLowerCase() })); onChanged(); }
    catch (e) { toast((e as Error).message, 'bad'); }
  };
  return (
    <Modal open onClose={onClose} title={`${t(`act.${a.type}`)} · ${hhmm(a.startsAt, tz)}–${hhmm(a.endsAt, tz)}`}
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.close')}</Button><Button onClick={onEdit}>{t('agenda.move')}</Button></>}>
      <dl className="space-y-1.5 text-[13px]">
        <div className="flex justify-between"><dt className="text-muted">{t('agenda.patient')}</dt><dd>{a.dossier ? <Link className="font-semibold hover:underline" to={`/patients/${a.dossier.id}`}>{a.dossier.woman.firstName} {a.dossier.woman.lastName}{a.dossier.partner && ` & ${a.dossier.partner.firstName}`}</Link> : '—'}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">{t('agenda.room')}</dt><dd>{a.room}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">{t('agenda.staff')}</dt><dd>{a.staff?.name ?? '—'}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">{t('common.status')}</dt><dd className="flex items-center gap-1">{statusMeta[a.status].icon}{t(`agenda.st.${a.status}`)}</dd></div>
        {a.note && <div className="flex justify-between"><dt className="text-muted">{t('common.note')}</dt><dd>{a.note}</dd></div>}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {a.status === 'PREVU' && <Button variant="primary" onClick={() => setStatus('EN_COURS')}>{t('agenda.markArrival')}</Button>}
        {a.status === 'EN_COURS' && <Button variant="primary" onClick={() => setStatus('TERMINE')}>{t('agenda.finish')}</Button>}
        {a.status === 'PREVU' && <Button onClick={() => setStatus('ABSENT')}>{t('agenda.absent')}</Button>}
        {a.status !== 'ANNULE' && a.status !== 'TERMINE' && <Button variant="ghost" onClick={() => setStatus('ANNULE')}>{t('agenda.cancelAppt')}</Button>}
        {(a.status === 'ANNULE' || a.status === 'ABSENT') && <Button onClick={() => setStatus('PREVU')}>{t('agenda.restore')}</Button>}
      </div>
    </Modal>
  );
}

function ApptForm({ initial, day, tz, rooms, onClose, onSaved }: { initial: ApiAppointment | null; day: string; tz: string; rooms: string[]; onClose: () => void; onSaved: (day: string) => void }) {
  const { toast } = useApp();
  const { t } = useT();
  const users = useAsync(() => api.get<ApiUser[]>('/users'), []);
  const durOf = (a: ApiAppointment) => Math.round((new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime()) / 60000);
  const [f, setF] = useState({
    type: (initial?.type ?? 'CONSULTATION') as ActType, date: initial ? localYmd(new Date(initial.startsAt), tz) : day, time: initial ? hhmm(initial.startsAt, tz) : '09:00',
    duration: initial ? durOf(initial) : 30, room: initial?.room ?? rooms[0], staffId: initial?.staff?.id ?? '', note: initial?.note ?? '',
  });
  const [dossier, setDossier] = useState<{ id: string; label: string } | null>(initial?.dossier ? { id: initial.dossier.id, label: `${initial.dossier.woman.firstName} ${initial.dossier.woman.lastName}` } : null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<ApiDossier[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (dossier || initial) return;
    const timer = setTimeout(() => { api.get<ApiDossier[]>(`/dossiers${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => setResults(r.slice(0, 5))).catch(() => setResults([])); }, 200);
    return () => clearTimeout(timer);
  }, [q, dossier, initial]);

  const submit = async () => {
    setBusy(true); setError('');
    const startsAt = zonedToUtc(f.date, f.time, tz);
    const endsAt = new Date(startsAt.getTime() + f.duration * 60000);
    try {
      if (initial) await api.patch(`/appointments/${initial.id}`, { startsAt, endsAt, room: f.room, staffId: f.staffId || null, note: f.note || undefined });
      else await api.post('/appointments', { type: f.type, startsAt, endsAt, room: f.room, staffId: f.staffId || undefined, dossierId: dossier?.id, note: f.note || undefined });
      toast(initial ? t('agenda.moved') : t('agenda.created'));
      onSaved(f.date);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={initial ? t('agenda.formMove') : t('agenda.formNew')} width="max-w-xl"
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={busy} onClick={submit}>{initial ? t('common.save') : t('common.create')}</Button></>}>
      <div className="space-y-3">
        {!initial && <Field label={t('agenda.type')}><select id="a-type" className={inputCls} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as ActType })}>{(Object.keys(actMeta) as ActType[]).map((k) => <option key={k} value={k}>{t(`act.${k}`)}</option>)}</select></Field>}
        {!initial && f.type !== 'STAFF' && (
          <Field label={t('agenda.patientOptional')}>
            {dossier ? (
              <div className="flex items-center justify-between rounded border border-brand-300 bg-brand-50 px-3 py-1.5 text-[13px] dark:bg-brand-900/30"><b>{dossier.label}</b><Button size="sm" variant="ghost" onClick={() => setDossier(null)}>{t('common.change')}</Button></div>
            ) : (
              <div>
                <input id="a-dossier" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('common.searchDossier')} />
                <ul className="mt-1 rounded border border-line">{results.map((d) => <li key={d.id}><button className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-sunken" onClick={() => setDossier({ id: d.id, label: `${d.woman.firstName} ${d.woman.lastName}` })}>{d.woman.firstName} {d.woman.lastName} <span className="num text-[11px] text-muted">{d.number}</span></button></li>)}</ul>
              </div>
            )}
          </Field>
        )}
        {initial?.dossier && <p className="text-[13px]">{t('agenda.patient')} : <b>{dossier?.label}</b></p>}
        <div className="grid grid-cols-3 gap-2">
          <Field label={t('common.date')}><input id="a-date" type="date" className={inputCls} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label={t('agenda.timeClinic')}><input id="a-time" type="time" step={300} className={inputCls} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
          <Field label={t('agenda.duration')}><select id="a-dur" className={inputCls} value={f.duration} onChange={(e) => setF({ ...f, duration: Number(e.target.value) })}>{[15, 20, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('agenda.room')}><select id="a-room" className={inputCls} value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })}>{rooms.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <Field label={t('agenda.staff')}><select id="a-staff" className={inputCls} value={f.staffId} onChange={(e) => setF({ ...f, staffId: e.target.value })}><option value="">—</option>{(users.data ?? []).filter((u) => u.active && u.role !== 'ACCUEIL').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
        </div>
        <Field label={t('common.note')}><input id="a-note" className={inputCls} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <p className="text-[11px] text-muted">{t('agenda.tzNote', { tz })}</p>
        {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      </div>
    </Modal>
  );
}
