import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RefreshCw, Syringe, Baby, HeartPulse, Bell, Snowflake, ArrowRight, Video, Wand2, CheckCircle2, AlertTriangle, ThermometerSun } from 'lucide-react';
import { useApp } from '../lib/store';
import { STAGES, agenda, coupleName, messages, quality, qualityMonths, tanks, type ActType } from '../data/mock';
import { buckets, triggerAdvice, fmt } from '../lib/clinical';
import { Alert, Avatar, Badge, Button, Card, Progress, Stat, Tabs, cx } from '../components/ui';
import { FollicleChart, LineChart } from '../components/charts';

const actStyle: Record<ActType, { label: string; cls: string }> = {
  ponction: { label: 'Ponction', cls: 'text-amber-700 dark:text-amber-300' },
  transfert: { label: 'Transfert', cls: 'text-coral-600' },
  echo: { label: 'Écho monitoring', cls: 'text-sky-700 dark:text-sky-300' },
  consultation: { label: 'Consultation', cls: 'text-violet-700 dark:text-violet-300' },
  staff: { label: 'Staff', cls: 'text-muted' },
  iiu: { label: 'IIU', cls: 'text-emerald-700 dark:text-emerald-300' },
};

export default function Dashboard() {
  const { couples, user, role, embryos, log, toast } = useApp();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | 'FIV' | 'IIU' | 'TEC'>('all');
  const stims = couples.filter((c) => c.monitoring?.length && (c.stage === 'stimulation' || c.stage === 'declenchement'));
  const [sel, setSel] = useState(stims[0]?.id);
  const cur = stims.find((c) => c.id === sel) ?? stims[0];
  const last = cur?.monitoring?.[cur.monitoring.length - 1];
  const advice = last ? triggerAdvice(last) : null;
  const [tasks, setTasks] = useState([
    { id: 1, tone: 'bad', title: "Risque d'hyperstimulation (HSO)", sub: 'L. Bernard · E2 4 380 pg/mL · 24 follicules · envisager freeze-all', to: '/stimulation?id=AMP-24-8912', done: false },
    { id: 2, tone: 'warn', title: 'Annoncer β-hCG positive · 312 UI/L', sub: 'N. Haddad · programmer écho 7 SA', to: '/hcg?id=AMP-24-0731', done: false },
    { id: 3, tone: 'warn', title: 'Consentement ICSI non signé', sub: 'S. Dupuis & T. Leclerc · signature conjoint manquante', to: '/patients/AMP-24-0942', done: false },
    { id: 4, tone: 'warn', title: 'Sérologies expirées avant tentative', sub: 'J. Dupont · VIH/VHB/VHC > 12 mois', to: '/patients/AMP-24-0577', done: false },
    { id: 5, tone: 'info', title: 'Prise en charge CPAM · 4ᵉ tentative', sub: 'A. Rousseau · vérifier quota ALD 31', to: '/admin/facturation', done: false },
  ]);

  const filtered = couples.filter((c) => filter === 'all' || (filter === 'FIV' ? ['FIV', 'ICSI', 'FIV-DO'].includes(c.technique) : c.technique === filter));
  const pipeline = STAGES.map((s) => ({ ...s, n: filtered.filter((c) => c.stage === s.id).length }));
  // Démo : volumes réalistes d'un centre (×n) tout en reflétant les dossiers de démonstration
  const scale = 7;
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const ponctions = agenda.filter((a) => a.type === 'ponction');
  const lowTank = tanks.find((t) => t.ln2 < 30);
  const discord = log.find((l) => !l.ok);
  const blasto = embryos.filter((e) => e.grade.match(/^\d/)).length;

  const labFirst = role === 'emb';
  const deskView = role === 'desk';

  const kpis = (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <Stat label="Cycles actifs" value={couples.filter((c) => !['bilan', 'cloture', 'grossesse'].includes(c.stage)).length * 18} icon={<RefreshCw size={15} />} hint="↑ 8 % vs mois dernier" tone="good" onClick={() => navigate('/patients')} />
      <Stat label="Ponctions aujourd'hui" value={ponctions.length} icon={<Syringe size={15} />} hint={`${ponctions.filter((p) => p.status === 'done').length} terminées · ${ponctions.filter((p) => p.status === 'live').length} en cours`} onClick={() => navigate('/agenda')} />
      <Stat label="Transferts (frais / TEC)" value={agenda.filter((a) => a.type === 'transfert').length} icon={<Baby size={15} />} hint="1 frais · 1 décongelé" onClick={() => navigate('/bloc')} />
      <Stat label="Grossesse clinique / transfert" value="42,3" unit="%" icon={<HeartPulse size={15} />} hint="↑ 2,1 pts · moy. nationale 33,8 %" tone="good" onClick={() => navigate('/admin/registre')} />
      <Stat label="β-hCG à communiquer" value={couples.filter((c) => c.stage === 'attente_hcg').length + 1} icon={<Bell size={15} />} hint="Résultats reçus du laboratoire ce matin" tone="hero" onClick={() => navigate('/hcg')} />
    </div>
  );

  const pipelineCard = (
    <Card title="Parcours des cycles en cours" subtitle="FIV, ICSI, IIU/IAD, TEC et préservation de la fertilité — cliquez une étape pour ouvrir la liste"
      actions={<Tabs value={filter} onChange={setFilter} items={[{ id: 'all', label: 'Tous' }, { id: 'FIV', label: 'FIV/ICSI' }, { id: 'IIU', label: 'IIU/IAD' }, { id: 'TEC', label: 'TEC' }]} />}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        {pipeline.map((s, i) => (
          <button key={s.id} onClick={() => navigate(`/patients?stage=${s.id}`)} className="rounded-md border border-line bg-canvas p-3 text-left transition hover:border-brand-300 hover:shadow-pop">
            <div className="truncate text-[11px] font-medium text-muted">{s.label}</div>
            <div className="num mt-1 text-xl font-bold">{s.n * scale + (i % 3)}</div>
            <Progress value={s.n * scale + 3} max={45} className="mt-2" tone={i >= 5 ? 'coral' : i === 4 ? 'violet' : 'brand'} />
          </button>
        ))}
      </div>
    </Card>
  );

  const agendaCard = (
    <Card title="Planning du jour" subtitle="Bloc · échographie · labo" actions={<Link to="/agenda" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">Voir tout</Link>}>
      <ol className="space-y-2">
        {agenda.slice(0, 7).map((a, i) => {
          const c = couples.find((x) => x.id === a.coupleId);
          return (
            <li key={i} className="flex gap-3">
              <span className="num w-11 shrink-0 pt-2 text-xs text-muted">{a.time}</span>
              <button onClick={() => c && navigate(`/patients/${c.id}`)}
                className={cx('min-w-0 flex-1 rounded-md border px-3 py-2 text-left transition hover:shadow-pop', a.status === 'live' ? 'border-violet-300 bg-violet-50 dark:border-violet-800 dark:bg-violet-950/30' : 'border-line', a.status === 'done' && 'opacity-60')}>
                <div className="flex items-center justify-between gap-2">
                  <span className={cx('text-[11px] font-bold uppercase tracking-wide', actStyle[a.type].cls)}>{a.title.split('·')[0]}</span>
                  {a.status === 'live' && <Badge tone="violet">En cours</Badge>}
                  {a.status === 'done' && <CheckCircle2 size={14} className="text-emerald-600" />}
                  {a.room === 'Téléconsultation' && <Video size={14} className="text-muted" />}
                </div>
                <div className="truncate font-semibold">{c ? coupleName(c) : a.title.split('·')[1] ?? a.title}</div>
                <div className="truncate text-[11px] text-muted">{a.room} · {a.note ?? a.staff}</div>
              </button>
            </li>
          );
        })}
      </ol>
    </Card>
  );

  const monitoringCard = cur && last && advice && (
    <Card title="Monitoring de stimulation" subtitle="Croissance folliculaire & œstradiol · aide à la décision de déclenchement"
      actions={<Link to={`/stimulation?id=${cur.id}`} className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">Ouvrir le monitoring</Link>}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {stims.map((c) => (
          <button key={c.id} onClick={() => setSel(c.id)} className={cx('flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-semibold', c.id === cur.id ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-900/50 dark:text-brand-200' : 'border-line text-muted hover:text-ink')}>
            <Avatar name={`${c.woman.first} ${c.woman.last}`} size={18} tone="coral" />{c.woman.first[0]}. {c.woman.last}
          </button>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_240px]">
        <FollicleChart data={cur.monitoring!} height={220} />
        <div className="space-y-3">
          <div className="rounded-md bg-sunken p-3 text-xs">
            <div className="label mb-1">Protocole</div>
            <div className="font-semibold">{cur.protocol} · {cur.technique}</div>
            <dl className="mt-2 grid grid-cols-2 gap-2">
              <div><dt className="text-muted">Âge / AMH</dt><dd className="num font-semibold">{cur.woman.age} ans · {cur.amh}</dd></div>
              <div><dt className="text-muted">Jour stim</dt><dd className="num font-semibold">J{last.day}</dd></div>
              <div><dt className="text-muted">FSH-r</dt><dd className="num font-semibold">{last.dose} UI/j</dd></div>
              <div><dt className="text-muted">≥ 17 mm</dt><dd className="num font-semibold">{buckets(last).b17}</dd></div>
            </dl>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
            {[['E2', fmt(last.e2), 'pg/mL'], ['LH', last.lh, 'UI/L'], ['P4', last.p4, 'ng/mL']].map(([k, v, u]) => (
              <div key={k as string} className="rounded-md border border-line p-1.5"><div className="text-muted">{k} <span className="opacity-70">{u}</span></div><div className="num text-sm font-bold">{v}</div></div>
            ))}
          </div>
          <div className={cx('rounded-md border p-3 text-xs', advice.risk === 'élevé' ? 'border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30' : 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30')}>
            <div className="flex items-center gap-1.5 font-semibold"><Wand2 size={13} />Aide à la décision</div>
            <p className="mt-1 font-semibold">{advice.title}</p>
            <p className="mt-0.5 opacity-80">{advice.detail}</p>
            {advice.ready && <Button variant="primary" size="sm" className="mt-2 w-full" onClick={() => toast(`Déclenchement validé · ${coupleName(cur)} notifiée sur son portail`)}>Valider & notifier la patiente</Button>}
          </div>
        </div>
      </div>
    </Card>
  );

  const labCard = (
    <Card title={<span className="flex items-center gap-2">Laboratoire d'embryologie <Badge tone="violet">Time-lapse connecté</Badge></span>}
      subtitle="Cohorte J5 · S. Dupuis & T. Leclerc · EmbryoScope+ #2"
      actions={<Link to="/labo/embryologie" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">Ouvrir le labo →</Link>}>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {[['COC', 13], ['MII', 11], ['2PN', 9], ['J3 ≥ 7 cell.', 7], ['Blastocystes', blasto]].map(([k, v]) => (
          <div key={k as string} className="rounded-md bg-sunken px-3 py-2"><div className="text-[11px] text-muted">{k}</div><div className="num text-lg font-bold">{v}</div></div>
        ))}
        <div className="rounded-md bg-violet-600 px-3 py-2 text-white"><div className="text-[11px] opacity-80">Taux blasto</div><div className="num text-lg font-bold">{fmt((blasto / 9) * 100, 1)} %</div></div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {embryos.slice(0, 5).map((e) => (
          <div key={e.id} className={cx('rounded-md border p-2 text-center', e.fate === 'transfert' ? 'border-coral-400 bg-coral-50 dark:bg-coral-500/10' : 'border-line')}>
            <div className="mx-auto mb-1 h-12 w-12 rounded-full bg-[radial-gradient(circle_at_40%_40%,#f5efe6,#d8cbb6_60%,#a8957a)] shadow-inner" />
            <div className="flex justify-between text-[11px]"><b>{e.id}</b><span className="num font-bold text-brand-600 dark:text-brand-300">{e.grade}</span></div>
            <div className="text-[10px] text-muted">Score IA <span className="num">{e.score}</span></div>
          </div>
        ))}
      </div>
    </Card>
  );

  const witnessCard = (
    <Card title="Témoin électronique" subtitle="Contrôles RFID / code-barres en temps réel" actions={<Badge tone="good">● Live</Badge>}>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className="rounded-md bg-emerald-50 px-3 py-2 dark:bg-emerald-950/30"><div className="text-[11px] text-muted">Contrôles du jour</div><div className="num text-lg font-bold">186</div></div>
        <div className="rounded-md bg-rose-50 px-3 py-2 dark:bg-rose-950/30"><div className="text-[11px] text-muted">Discordances bloquées</div><div className="num text-lg font-bold text-rose-600">{log.filter((l) => !l.ok).length}</div></div>
      </div>
      <ul className="space-y-2">
        {log.slice(0, 4).map((l, i) => (
          <li key={i} className="flex gap-2 text-xs">
            {l.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" /> : <AlertTriangle size={14} className="mt-0.5 shrink-0 text-rose-600" />}
            <div className="min-w-0"><div className={cx('font-semibold', !l.ok && 'text-rose-700 dark:text-rose-300')}>{l.step}</div><div className="truncate text-muted">{l.detail}</div><div className="num text-[10px] text-muted">{l.time} · {l.operator}</div></div>
          </li>
        ))}
      </ul>
    </Card>
  );

  const cryoCard = (
    <Card title="Cryoconservation" subtitle={`${fmt(tanks.reduce((a, t) => a + t.used, 0))} paillettes · ${tanks.length} cuves · capteurs connectés`} actions={<Snowflake size={16} className="text-accent-600" />}>
      <ul className="space-y-2.5">
        {tanks.slice(0, 4).map((t) => (
          <li key={t.id}>
            <div className="flex justify-between text-xs"><span><b>{t.id}</b> · {t.content.split('·')[0]}</span><span className={cx('num', t.ln2 < 30 ? 'font-bold text-rose-600' : 'text-muted')}>{t.ln2 < 30 && '⚠ '}Azote {t.ln2} %</span></div>
            <Progress value={t.ln2} tone={t.ln2 < 30 ? 'bad' : 'brand'} className="mt-1" />
          </li>
        ))}
      </ul>
      <Link to="/admin/consentements" className="mt-3 block rounded-md bg-sunken p-2.5 text-xs hover:bg-line/50">
        <div className="flex justify-between font-semibold"><span>Relances annuelles de conservation</span><Badge tone="warn">2 échues</Badge></div>
        <div className="mt-0.5 text-muted">Garnier · Blanchard — consentement écrit requis (art. L2141-4 CSP)</div>
      </Link>
    </Card>
  );

  const qualityCard = (
    <Card title="Indicateurs qualité labo" subtitle="KPI Vienne / ESHRE · 6 derniers mois" actions={<Link to="/admin/registre" className="text-xs font-semibold text-brand-600 dark:text-brand-300">Export ABM</Link>}>
      <LineChart labels={qualityMonths} min={0} max={100} unit="%" series={[
        { name: 'Fécondation ICSI', color: '#0d5c75', values: quality.fecondation },
        { name: 'Blastulation', color: '#7c3aed', values: quality.blastulation },
        { name: 'Grossesse clinique', color: '#ec6a4c', values: quality.grossesse },
      ]} height={180} />
    </Card>
  );

  const tasksCard = (
    <Card title="Tâches & alertes cliniques" subtitle="Priorisées automatiquement" actions={<Badge>{tasks.filter((t) => !t.done).length}</Badge>}>
      <ul className="space-y-2">
        {tasks.map((t) => (
          <li key={t.id} className={cx('rounded-md border p-2.5', t.tone === 'bad' && !t.done ? 'border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30' : 'border-line')}>
            <div className="flex items-start gap-2">
              <input type="checkbox" checked={t.done} onChange={() => setTasks((ts) => ts.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))} className="mt-0.5 h-4 w-4 accent-brand-600" aria-label={`Marquer « ${t.title} » comme fait`} />
              <Link to={t.to} className="min-w-0 flex-1">
                <div className={cx('text-[13px] font-semibold', t.done && 'text-muted line-through')}>{t.title}</div>
                <div className="text-[11px] text-muted">{t.sub}</div>
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );

  const portalCard = (
    <Card title="Portail patients" actions={<Badge tone="bad">12</Badge>}>
      <ul className="space-y-3">
        {messages.map((m, i) => {
          const c = couples.find((x) => x.id === m.coupleId)!;
          return (
            <li key={i} className="flex gap-2.5">
              <Avatar name={`${c.woman.first} ${c.woman.last}`} size={30} tone="coral" />
              <div className="min-w-0"><div className="flex gap-2 text-xs"><b>{c.woman.first} {c.woman.last}</b><span className="text-muted">{m.when}</span></div><p className="truncate text-xs text-muted">{m.text}</p></div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-md bg-emerald-50 p-2 dark:bg-emerald-950/30"><div className="num text-lg font-bold">94 %</div><div className="text-[11px] text-muted">Observance traitement</div></div>
        <div className="rounded-md bg-coral-50 p-2 dark:bg-coral-500/10"><div className="num text-lg font-bold text-coral-600">38</div><div className="text-[11px] text-muted">Plannings envoyés</div></div>
      </div>
    </Card>
  );

  const greeting = useMemo(() => {
    const first = user.name.replace(/^(Dr|Pr) /, '').split(' ')[0];
    if (role === 'emb') return <>Bonjour {first}, <span className="text-violet-600 dark:text-violet-300">{embryos.length} embryons</span> en culture</>;
    if (role === 'desk') return <>Bonjour {first}, <span className="text-coral-600">{agenda.length} rendez-vous</span> aujourd'hui</>;
    if (role === 'dir') return <>Bonjour {first}, activité du centre</>;
    return <>Bonjour {first}, <span className="text-coral-600">{ponctions.length} ponctions</span> au programme</>;
  }, [role, user, embryos.length, ponctions.length]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs capitalize text-muted">{today}</div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-[28px]">{greeting}</h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="good">● Labo opérationnel</Badge>
          <Badge tone="neutral"><ThermometerSun size={12} />Incubateurs 37,0 °C · CO₂ 6,0 %</Badge>
          <Badge tone="bad">{tasks.filter((t) => t.tone === 'bad' && !t.done).length + 2} alertes cliniques</Badge>
        </div>
      </div>

      {(discord || lowTank) && (
        <div className="grid gap-2 md:grid-cols-2">
          {discord && role !== 'desk' && <Alert tone="bad" title={`Témoin électronique · ${discord.step}`} action={<Button size="sm" onClick={() => navigate('/labo/temoin')}>Traiter <ArrowRight size={13} /></Button>}>{discord.detail} — manipulation bloquée</Alert>}
          {lowTank && role !== 'desk' && <Alert tone="warn" title={`${lowTank.name} (${lowTank.id}) · azote ${lowTank.ln2} %`} action={<Button size="sm" onClick={() => navigate('/labo/cryobanque')}>Voir <ArrowRight size={13} /></Button>}>Remplissage programmé 14:00 · capteur connecté actif</Alert>}
        </div>
      )}

      {kpis}
      {pipelineCard}

      {deskView ? (
        <div className="grid gap-4 xl:grid-cols-3">{agendaCard}{tasksCard}{portalCard}</div>
      ) : labFirst ? (
        <>
          <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">{labCard}{witnessCard}</div>
          <div className="grid gap-4 xl:grid-cols-3">{cryoCard}{qualityCard}{agendaCard}</div>
        </>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-[minmax(280px,1fr)_2fr]">{agendaCard}{monitoringCard}</div>
          <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">{labCard}{witnessCard}</div>
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">{cryoCard}{qualityCard}{tasksCard}{portalCard}</div>
        </>
      )}
    </div>
  );
}
