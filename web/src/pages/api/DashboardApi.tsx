import { Link, useNavigate } from 'react-router-dom';
import { RefreshCw, CalendarDays, HeartPulse, FileSignature, Wallet, Receipt, ArrowRight, Activity, CheckCircle2, Clock, Circle } from 'lucide-react';
import { api, type ApiAppointment, type ApiDashboard, type ApiStage } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { hhmm, money } from '../../lib/time';
import { useT, formatLongDate } from '../../i18n';
import { Alert, Badge, Button, Card, Progress, Stat } from '../../components/ui';
import { actMeta } from './AgendaApi';

const STAGES: ApiStage[] = ['BILAN', 'STIMULATION', 'DECLENCHEMENT', 'PONCTION', 'CULTURE', 'TRANSFERT', 'ATTENTE_HCG', 'GROSSESSE'];

export default function DashboardApi() {
  const { me } = useAuth();
  const { t, lang } = useT();
  const navigate = useNavigate();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const dash = useAsync(() => api.get<ApiDashboard>('/dashboard'), []);
  const appts = useAsync(() => api.get<ApiAppointment[]>('/appointments'), []);
  const d = dash.data;
  const isDesk = me?.role === 'ACCUEIL';
  const showMoney = !!d?.revenueToday;
  const first = (me?.name ?? '').replace(/^(Dr|Pr)\.? /, '').split(' ')[0];
  const todayCount = Object.values(d?.today ?? {}).reduce((a, n) => a + (n ?? 0), 0);
  const maxStage = Math.max(1, ...STAGES.map((s) => d?.cyclesByStage[s] ?? 0));

  if (dash.error) return <Alert tone="bad" title={t('dash.loadError')}>{dash.error}</Alert>;
  if (!d) return <div className="py-20 text-center text-muted">{t('common.loading')}</div>;

  const agenda = (
    <Card title={t('dash.agendaTitle')} actions={<Link to="/agenda" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">{t('dash.openAgenda')}</Link>}>
      <ol className="space-y-1.5">
        {(appts.data ?? []).filter((a) => a.status !== 'ANNULE').map((a) => (
          <li key={a.id} className="flex items-center gap-2.5 rounded-md border border-line px-3 py-2">
            {a.status === 'TERMINE' ? <CheckCircle2 size={14} className="text-emerald-600" /> : a.status === 'EN_COURS' ? <Clock size={14} className="text-violet-600" /> : <Circle size={14} className="text-muted" />}
            <span className="num w-11 text-xs text-muted">{hhmm(a.startsAt, tz)}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{a.dossier ? <Link to={`/patients/${a.dossier.id}`} className="hover:underline">{a.dossier.woman.firstName} {a.dossier.woman.lastName}</Link> : a.note ?? '—'}</span>
            <Badge tone={actMeta[a.type].tone}>{t(`act.${a.type}`)}</Badge>
            <span className="hidden text-[11px] text-muted sm:inline">{a.room}</span>
          </li>
        ))}
        {!appts.loading && (appts.data ?? []).length === 0 && <li className="py-6 text-center text-xs text-muted">{t('dash.noAppointment')}</li>}
      </ol>
    </Card>
  );

  const stims = (
    <Card title={t('dash.stimTitle')} subtitle={t('dash.stimSub')} actions={<Link to="/stimulation" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">{t('dash.monitoring')}</Link>}>
      <ul className="space-y-1.5">
        {d.stimulations.map((s) => (
          <li key={s.cycleId}>
            <Link to={`/stimulation?cycle=${s.cycleId}`} className="flex items-center gap-2 rounded-md border border-line px-3 py-2 hover:bg-sunken">
              <Activity size={14} className="text-sky-600" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{s.patient}</span>
              <span className="num text-[11px] text-muted">{s.technique} · {s.day ? `J${s.day}` : t('dash.noScan')}</span>
              {s.follicles17 >= 3 ? <Badge tone="good">{s.follicles17} ≥ 17 mm</Badge> : <Badge>{s.follicles17} ≥ 17 mm</Badge>}
            </Link>
          </li>
        ))}
        {d.stimulations.length === 0 && <li className="py-6 text-center text-xs text-muted">{t('dash.noStim')}</li>}
      </ul>
    </Card>
  );

  const pipeline = (
    <Card title={t('dash.pipelineTitle')} subtitle={t('dash.pipelineSub', { n: d.activeCycles })}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2">
        {STAGES.map((s) => (
          <button key={s} onClick={() => navigate(`/patients?stage=${s.toLowerCase()}`)} className="rounded-md border border-line bg-canvas p-3 text-left hover:border-brand-300 hover:shadow-pop">
            <div className="truncate text-[11px] font-medium text-muted">{t(`stage.${s}`)}</div>
            <div className="num mt-1 text-xl font-bold">{d.cyclesByStage[s] ?? 0}</div>
            <Progress value={d.cyclesByStage[s] ?? 0} max={maxStage} className="mt-2" />
          </button>
        ))}
      </div>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs text-muted first-letter:uppercase">{formatLongDate(d.day, lang)}</div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-[28px]">{t('dash.hello', { name: first })}<span className="text-coral-600">{t('dash.appointmentsToday', { n: todayCount })}</span> {t('dash.today')}</h1>
        </div>
        <Button size="sm" icon={<RefreshCw size={13} />} onClick={() => { void dash.reload(); void appts.reload(); }}>{t('common.refresh')}</Button>
      </div>

      {d.backup && d.backup.status !== 'ok' && (
        <Alert tone="bad" title={d.backup.status === 'en_retard' ? t('dash.backupLate', { n: Math.round(d.backup.ageHours ?? 0) }) : d.backup.status === 'aucune' ? t('dash.backupNone') : t('dash.backupOff')}>
          {t('dash.backupText')}
        </Alert>
      )}
      {d.backup?.status === 'ok' && d.backup.offsite && d.backup.offsite !== 'ok' && <Alert tone="warn" title={t('dash.offsiteTitle')}>{t('dash.offsiteText', { state: d.backup.offsite })}</Alert>}
      {(d.vigilanceOverdue ?? 0) > 0 && <Alert tone="bad" title={t('dash.vigilanceAlert', { n: d.vigilanceOverdue ?? 0 })} action={<Button size="sm" onClick={() => navigate('/admin/vigilance')}>{t('dash.see')} <ArrowRight size={13} /></Button>} />}
      {d.witnessDiscordancesToday > 0 && <Alert tone="bad" title={t('dash.witnessAlert', { n: d.witnessDiscordancesToday })} action={<Button size="sm" onClick={() => navigate('/labo/temoin')}>{t('dash.see')} <ArrowRight size={13} /></Button>} />}
      {d.tankAlerts.map((tk) => <Alert key={tk.code} tone="warn" title={t('dash.tankAlert', { name: tk.name, code: tk.code, state: tk.ln2Pct === null ? t('dash.tankNoReading') : t('dash.tankLn2', { n: tk.ln2Pct }) })}>{t('dash.tankAction')}</Alert>)}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label={t('dash.kpiAppointments')} value={todayCount} icon={<CalendarDays size={15} />} hint={Object.entries(d.today).map(([k, n]) => `${n} ${t(`act.${k as keyof typeof actMeta}`).toLowerCase()}`).join(' · ') || '—'} onClick={() => navigate('/agenda')} />
        {!isDesk && <Stat label={t('dash.kpiCycles')} value={d.activeCycles} icon={<Activity size={15} />} hint={t('dash.kpiInStim', { n: d.cyclesByStage.STIMULATION ?? 0 })} onClick={() => navigate('/patients')} />}
        {!isDesk && <Stat label={t('dash.kpiHcg')} value={d.hcgWaiting} icon={<HeartPulse size={15} />} hint={t('dash.kpiHcgHint')} />}
        <Stat label={t('dash.kpiConsents')} value={d.consentsDue} icon={<FileSignature size={15} />} hint={t('dash.kpiConsentsHint')} tone={d.consentsDue ? 'warn' : undefined} />
        {showMoney && <Stat label={t('dash.kpiCash')} value={Object.entries(d.revenueToday!).map(([c, n]) => money(n, c)).join(' · ') || `0 ${me?.clinic.currency}`} icon={<Wallet size={15} />} onClick={() => navigate('/admin/facturation')} tone="hero" />}
        {showMoney && <Stat label={t('dash.kpiUnpaid')} value={d.unpaidInvoices ?? 0} icon={<Receipt size={15} />} tone={d.unpaidInvoices ? 'warn' : undefined} hint={t('dash.kpiUnpaidHint')} onClick={() => navigate('/admin/facturation')} />}
      </div>

      {isDesk ? (
        <div className="grid gap-4 xl:grid-cols-2">{agenda}{pipeline}</div>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">{agenda}{stims}</div>
          {pipeline}
        </>
      )}
    </div>
  );
}
