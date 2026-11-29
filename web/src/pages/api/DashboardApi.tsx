import { Link, useNavigate } from 'react-router-dom';
import { RefreshCw, CalendarDays, HeartPulse, FileSignature, Wallet, Receipt, ArrowRight, Activity, CheckCircle2, Clock, Circle } from 'lucide-react';
import { api, type ApiAppointment, type ApiDashboard, type ApiStage } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { hhmm, longDay, money } from '../../lib/time';
import { Alert, Badge, Button, Card, Progress, Stat } from '../../components/ui';
import { actMeta } from './AgendaApi';

const STAGES: { id: ApiStage; label: string; slug: string }[] = [
  { id: 'BILAN', label: 'Bilan', slug: 'bilan' }, { id: 'STIMULATION', label: 'Stimulation', slug: 'stimulation' }, { id: 'DECLENCHEMENT', label: 'Déclenchement', slug: 'declenchement' },
  { id: 'PONCTION', label: 'Ponction', slug: 'ponction' }, { id: 'CULTURE', label: 'Culture', slug: 'culture' }, { id: 'TRANSFERT', label: 'Transfert', slug: 'transfert' },
  { id: 'ATTENTE_HCG', label: 'Attente β-hCG', slug: 'attente_hcg' }, { id: 'GROSSESSE', label: 'Grossesse', slug: 'grossesse' },
];

export default function DashboardApi() {
  const { me } = useAuth();
  const navigate = useNavigate();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const dash = useAsync(() => api.get<ApiDashboard>('/dashboard'), []);
  const appts = useAsync(() => api.get<ApiAppointment[]>('/appointments'), []);
  const d = dash.data;
  const isDesk = me?.role === 'ACCUEIL';
  const showMoney = !!d?.revenueToday;
  const first = (me?.name ?? '').replace(/^(Dr|Pr)\.? /, '').split(' ')[0];
  const todayCount = Object.values(d?.today ?? {}).reduce((a, n) => a + (n ?? 0), 0);
  const maxStage = Math.max(1, ...STAGES.map((s) => d?.cyclesByStage[s.id] ?? 0));

  if (dash.error) return <Alert tone="bad" title="Impossible de charger le tableau de bord">{dash.error}</Alert>;
  if (!d) return <div className="py-20 text-center text-muted">Chargement…</div>;

  const agenda = (
    <Card title="Rendez-vous du jour" actions={<Link to="/agenda" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">Ouvrir l'agenda</Link>}>
      <ol className="space-y-1.5">
        {(appts.data ?? []).filter((a) => a.status !== 'ANNULE').map((a) => (
          <li key={a.id} className="flex items-center gap-2.5 rounded-md border border-line px-3 py-2">
            {a.status === 'TERMINE' ? <CheckCircle2 size={14} className="text-emerald-600" /> : a.status === 'EN_COURS' ? <Clock size={14} className="text-violet-600" /> : <Circle size={14} className="text-muted" />}
            <span className="num w-11 text-xs text-muted">{hhmm(a.startsAt, tz)}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{a.dossier ? <Link to={`/patients/${a.dossier.id}`} className="hover:underline">{a.dossier.woman.firstName} {a.dossier.woman.lastName}</Link> : a.note ?? '—'}</span>
            <Badge tone={actMeta[a.type].tone}>{actMeta[a.type].label}</Badge>
            <span className="hidden text-[11px] text-muted sm:inline">{a.room}</span>
          </li>
        ))}
        {!appts.loading && (appts.data ?? []).length === 0 && <li className="py-6 text-center text-xs text-muted">Aucun rendez-vous aujourd'hui.</li>}
      </ol>
    </Card>
  );

  const stims = (
    <Card title="Stimulations en cours" subtitle="Dernière écho saisie" actions={<Link to="/stimulation" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">Monitoring</Link>}>
      <ul className="space-y-1.5">
        {d.stimulations.map((s) => (
          <li key={s.cycleId}>
            <Link to={`/stimulation?cycle=${s.cycleId}`} className="flex items-center gap-2 rounded-md border border-line px-3 py-2 hover:bg-sunken">
              <Activity size={14} className="text-sky-600" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{s.patient}</span>
              <span className="num text-[11px] text-muted">{s.technique} · {s.day ? `J${s.day}` : 'pas d’écho'}</span>
              {s.follicles17 >= 3 ? <Badge tone="good">{s.follicles17} ≥ 17 mm</Badge> : <Badge>{s.follicles17} ≥ 17 mm</Badge>}
            </Link>
          </li>
        ))}
        {d.stimulations.length === 0 && <li className="py-6 text-center text-xs text-muted">Aucune stimulation en cours.</li>}
      </ul>
    </Card>
  );

  const pipeline = (
    <Card title="Cycles en cours par étape" subtitle={`${d.activeCycles} cycle(s) actif(s) · cliquez pour voir les dossiers`}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2">
        {STAGES.map((s) => (
          <button key={s.id} onClick={() => navigate(`/patients?stage=${s.slug}`)} className="rounded-md border border-line bg-canvas p-3 text-left hover:border-brand-300 hover:shadow-pop">
            <div className="truncate text-[11px] font-medium text-muted">{s.label}</div>
            <div className="num mt-1 text-xl font-bold">{d.cyclesByStage[s.id] ?? 0}</div>
            <Progress value={d.cyclesByStage[s.id] ?? 0} max={maxStage} className="mt-2" />
          </button>
        ))}
      </div>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs text-muted first-letter:uppercase">{longDay(d.day, tz)}</div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-[28px]">Bonjour {first}, <span className="text-coral-600">{todayCount} rendez-vous</span> aujourd'hui</h1>
        </div>
        <Button size="sm" icon={<RefreshCw size={13} />} onClick={() => { void dash.reload(); void appts.reload(); }}>Actualiser</Button>
      </div>

      {d.backup && d.backup.status !== 'ok' && (
        <Alert tone="bad" title={d.backup.status === 'en_retard' ? `Dernière sauvegarde il y a ${Math.round(d.backup.ageHours ?? 0)} heures` : d.backup.status === 'aucune' ? 'Aucune sauvegarde n’a encore été réalisée' : 'Sauvegardes non configurées sur ce serveur'}>
          Vérifier le service de sauvegarde (voir le guide de déploiement). Sans sauvegarde récente, une panne du serveur peut entraîner la perte des dossiers.
        </Alert>
      )}
      {d.backup?.status === 'ok' && d.backup.offsite && d.backup.offsite !== 'ok' && <Alert tone="warn" title="Copie hors site des sauvegardes non effectuée">{d.backup.offsite} · la sauvegarde locale est à jour.</Alert>}
      {d.witnessDiscordancesToday > 0 && <Alert tone="bad" title={`${d.witnessDiscordancesToday} discordance(s) au témoin électronique aujourd'hui`} action={<Button size="sm" onClick={() => navigate('/labo/temoin')}>Voir <ArrowRight size={13} /></Button>} />}
      {d.tankAlerts.map((t) => <Alert key={t.code} tone="warn" title={`${t.name} (${t.code}) : ${t.ln2Pct === null ? 'aucun relevé' : `azote ${t.ln2Pct} %`}`}>Vérifier et programmer un remplissage.</Alert>)}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Rendez-vous aujourd'hui" value={todayCount} icon={<CalendarDays size={15} />} hint={Object.entries(d.today).map(([k, n]) => `${n} ${actMeta[k as keyof typeof actMeta].label.toLowerCase()}`).join(' · ') || '—'} onClick={() => navigate('/agenda')} />
        {!isDesk && <Stat label="Cycles actifs" value={d.activeCycles} icon={<Activity size={15} />} hint={`${d.cyclesByStage.STIMULATION ?? 0} en stimulation`} onClick={() => navigate('/patients')} />}
        {!isDesk && <Stat label="β-hCG en attente" value={d.hcgWaiting} icon={<HeartPulse size={15} />} hint="Cycles après transfert" />}
        <Stat label="Consentements à recueillir" value={d.consentsDue} icon={<FileSignature size={15} />} hint="Dans les 30 jours" tone={d.consentsDue ? 'warn' : undefined} />
        {showMoney && <Stat label="Encaissé aujourd'hui" value={Object.entries(d.revenueToday!).map(([c, n]) => money(n, c)).join(' · ') || `0 ${me?.clinic.currency}`} icon={<Wallet size={15} />} onClick={() => navigate('/admin/facturation')} tone="hero" />}
        {showMoney && <Stat label="Factures à encaisser" value={d.unpaidInvoices ?? 0} icon={<Receipt size={15} />} tone={d.unpaidInvoices ? 'warn' : undefined} hint="Émises, non soldées" onClick={() => navigate('/admin/facturation')} />}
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
