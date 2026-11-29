import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Snowflake, ScanLine, Search, Thermometer, Timer, Dna } from 'lucide-react';
import { useApp } from '../lib/store';
import { coupleName, straws, tanks, type EmbryoFate } from '../data/mock';
import { fmt } from '../lib/clinical';
import { Alert, Badge, Button, Card, Field, Metric, PageHeader, Progress, Table, Td, Tabs, cx } from '../components/ui';
import { PatientBanner } from '../components/patient';

const fateMeta: Record<Exclude<EmbryoFate, null>, { label: string; tone: 'good' | 'info' | 'warn' | 'neutral' | 'violet' }> = {
  transfert: { label: 'Transfert', tone: 'good' }, vitrifier: { label: 'Vitrifier', tone: 'info' }, culture: { label: 'Culture J6', tone: 'warn' }, arret: { label: 'Arrêt', tone: 'neutral' }, biopsie: { label: 'Biopsie PGT', tone: 'violet' },
};

// ===================== EMBRYOLOGIE =====================
export function Embryology() {
  const { getCouple, embryos, setFate, cohort, requestWitness, toast } = useApp();
  const c = getCouple(cohort.coupleId)!;
  const [day, setDay] = useState<'J1' | 'J3' | 'J5'>('J5');
  const [sel, setSel] = useState(embryos[0].id);
  const e = embryos.find((x) => x.id === sel)!;
  const counts = { transfert: embryos.filter((x) => x.fate === 'transfert').length, vitrifier: embryos.filter((x) => x.fate === 'vitrifier').length };
  return (
    <div className="space-y-4">
      <PageHeader title="Laboratoire d'embryologie" subtitle={`Cohorte en culture · ${cohort.incubator} · time-lapse`}
        actions={<Tabs value={day} onChange={setDay} items={[{ id: 'J1', label: 'J1 · fécondation' }, { id: 'J3', label: 'J3 · clivage' }, { id: 'J5', label: 'J5 · blastocyste' }]} />} />
      <PatientBanner c={c} compact right={<Badge tone="violet">ICSI · {cohort.mii} MII injectés</Badge>} />
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {[['Ovocytes', cohort.oocytes], ['MII', cohort.mii], ['2PN', cohort.fertilized], ['J3 ≥ 7 cell.', cohort.cleaved], ['Blastocystes', cohort.blasto], ['Taux fécond.', `${fmt((cohort.fertilized / cohort.mii) * 100)} %`]].map(([k, v]) => <Metric key={k as string} label={k as string} value={v} />)}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Card title="Évaluation morphocinétique" subtitle="Classification Gardner & Schoolcraft · score IA calculé sur les cinétiques time-lapse — décision finale validée par l'embryologiste">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {embryos.map((x) => (
              <button key={x.id} onClick={() => setSel(x.id)} className={cx('rounded-md border p-2 text-center transition', x.id === sel ? 'border-brand-600 ring-2 ring-brand-200 dark:ring-brand-800' : 'border-line hover:border-brand-300', x.fate === 'arret' && 'opacity-50')}>
                <div className={cx('mx-auto mb-1.5 h-14 w-14 rounded-full shadow-inner', x.fate === 'arret' ? 'bg-zinc-400' : 'bg-[radial-gradient(circle_at_40%_40%,#f5efe6,#d8cbb6_60%,#a8957a)]')} />
                <div className="flex justify-between text-[11px]"><b>{x.id}</b><span className="num font-bold text-brand-600 dark:text-brand-300">{day === 'J5' ? x.grade : day === 'J3' ? `${Math.max(2, 8 - x.fragmentation / 10)}c` : '2PN'}</span></div>
                <div className="text-[10px] text-muted">IA <span className="num">{x.score}</span></div>
                {x.fate && <Badge tone={fateMeta[x.fate].tone} className="mt-1">{fateMeta[x.fate].label}</Badge>}
              </button>
            ))}
          </div>
        </Card>
        <Card title={`Embryon ${e.id} · ${e.stage}`}>
          <div className="grid grid-cols-3 gap-2"><Metric label="Gardner" value={e.grade} /><Metric label="Score IA" value={e.score} /><Metric label="Fragment." value={e.fragmentation} unit="%" /></div>
          <div className="mt-3 rounded-md bg-sunken p-2.5 text-xs">
            <div className="label mb-1">Cinétique (h post-ICSI)</div>
            <div className="num grid grid-cols-3 gap-1"><span>t2 {e.kinetics.t2}</span><span>t5 {e.kinetics.t5 || '—'}</span><span>tB {e.kinetics.tB ?? '—'}</span></div>
          </div>
          <div className="mt-3"><div className="label mb-1.5">Devenir</div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(fateMeta) as Exclude<EmbryoFate, null>[]).map((f) => (
                <button key={f} onClick={() => setFate(e.id, f)} className={cx('rounded border px-2 py-1 text-xs font-semibold', e.fate === f ? 'border-brand-600 bg-brand-600 text-white' : 'border-line hover:bg-sunken')}>{fateMeta[f].label}</button>
              ))}
            </div>
          </div>
          <div className="mt-4 rounded-md border border-line p-2.5 text-xs">
            <b>Décision du jour :</b> {counts.transfert} transfert(s) · {counts.vitrifier} vitrification(s)
            {counts.transfert > 1 && <p className="mt-1 font-semibold text-amber-700 dark:text-amber-300">Plus d'un embryon au transfert : justifier (politique eSET du centre).</p>}
          </div>
          <Button variant="primary" className="mt-3 w-full" onClick={() => requestWitness({ step: 'Validation décision J5', detail: `${coupleName(c)} · ${counts.transfert} transfert · ${counts.vitrifier} vitrification`, expected: [`BOITE-${c.id}`, 'INCUB-ES2-S4'], onConfirm: () => toast('Décision transmise au bloc et à la cryobanque') })}>Valider & transmettre (témoin)</Button>
        </Card>
      </div>
    </div>
  );
}

// ===================== ANDROLOGIE =====================
export function Andrology() {
  const { getCouple, toast } = useApp();
  const c = getCouple('AMP-24-0942')!;
  const [vol, setVol] = useState(3.2); const [conc, setConc] = useState(11.2); const [motA, setMotA] = useState(12); const [motB, setMotB] = useState(14);
  const total = vol * conc; const tms = (total * (motA + motB)) / 100;
  const tech = tms >= 5 ? 'FIV classique possible' : tms >= 1 ? 'ICSI recommandée' : 'ICSI · envisager IMSI / biopsie testiculaire';
  const ref = (v: number, lo: number) => (v < lo ? 'text-rose-600 font-bold' : '');
  return (
    <div className="space-y-4">
      <PageHeader title="Andrologie · spermiologie" subtitle="Spermogramme OMS 2021, préparation par gradient de densité et TMS" />
      <PatientBanner c={c} compact right={<Badge tone="info">Recueil 07:40 · délai 35 min</Badge>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Analyse initiale" subtitle="Seuils de référence OMS 2021">
          <div className="space-y-3">
            <Field label={`Volume : ${vol} mL (réf. ≥ 1,4)`}><input type="range" min={0.5} max={6} step={0.1} value={vol} onChange={(e) => setVol(+e.target.value)} className="w-full accent-brand-600" /></Field>
            <Field label={`Concentration : ${conc} M/mL (réf. ≥ 16)`}><input type="range" min={0.1} max={80} step={0.1} value={conc} onChange={(e) => setConc(+e.target.value)} className="w-full accent-brand-600" /></Field>
            <Field label={`Mobilité progressive rapide (a) : ${motA} %`}><input type="range" min={0} max={60} value={motA} onChange={(e) => setMotA(+e.target.value)} className="w-full accent-brand-600" /></Field>
            <Field label={`Mobilité progressive lente (b) : ${motB} %`}><input type="range" min={0} max={60} value={motB} onChange={(e) => setMotB(+e.target.value)} className="w-full accent-brand-600" /></Field>
          </div>
        </Card>
        <Card title="Résultats calculés">
          <Table head={['Paramètre', 'Valeur', 'Réf.']}>
            <tr><Td>Numération totale</Td><Td className={cx('num', ref(total, 39))}>{fmt(total, 1)} M</Td><Td className="num text-muted">≥ 39</Td></tr>
            <tr><Td>Concentration</Td><Td className={cx('num', ref(conc, 16))}>{conc} M/mL</Td><Td className="num text-muted">≥ 16</Td></tr>
            <tr><Td>Mobilité progressive</Td><Td className={cx('num', ref(motA + motB, 30))}>{motA + motB} %</Td><Td className="num text-muted">≥ 30</Td></tr>
            <tr><Td>Formes typiques</Td><Td className="num font-bold text-rose-600">3 %</Td><Td className="num text-muted">≥ 4</Td></tr>
          </Table>
          <div className="mt-3 rounded-md bg-brand-50 p-3 dark:bg-brand-900/30"><div className="text-xs text-muted">TMS (test de migration-survie)</div><div className="num text-2xl font-bold">{fmt(tms, 2)} M</div><div className="mt-1 text-[13px] font-semibold">{tech}</div></div>
        </Card>
        <Card title="Préparation">
          <ol className="space-y-2 text-[13px]">
            {['Liquéfaction 30 min à 37 °C', 'Gradient 45/90 % · centrifugation 300 g 15 min', 'Lavage · resuspension 0,5 mL', 'Contrôle post-préparation'].map((s, i) => <li key={s} className="flex gap-2"><CheckCircle2 size={15} className={i < 3 ? 'text-emerald-600' : 'text-muted'} />{s}</li>)}
          </ol>
          <Button variant="primary" className="mt-4 w-full" onClick={() => toast('Compte rendu de spermiologie validé · transmis au poste ICSI')}>Valider le compte rendu</Button>
        </Card>
      </div>
    </div>
  );
}

// ===================== PGT =====================
export function Pgt() {
  const { toast } = useApp();
  const [samples, setSamples] = useState([
    { emb: 'E1', grade: '4AA', cells: 6, tube: 'PGT-0942-01', status: 'Envoyé' }, { emb: 'E2', grade: '4AB', cells: 5, tube: 'PGT-0942-02', status: 'Biopsié' }, { emb: 'E3', grade: '3BB', cells: 0, tube: 'PGT-0942-03', status: 'À biopsier' },
  ]);
  return (
    <div className="space-y-4">
      <PageHeader title="Poste de biopsie PGT · DPI" subtitle="Biopsie du trophectoderme J5/J6 · laser · vitrification post-biopsie" actions={<Badge tone="violet"><Dna size={12} />Indication PGT-A · âge maternel</Badge>} />
      <Alert tone="info" title="Diagnostic préimplantatoire">Activité soumise à autorisation (art. L2131-4 CSP). Analyse réalisée par le centre pluridisciplinaire de DPN partenaire.</Alert>
      <Card title="Biopsies de la cohorte" bodyClass="p-0">
        <Table head={['Embryon', 'Grade', 'Cellules TE', 'Tube', 'Statut', '']}>
          {samples.map((s, i) => (
            <tr key={s.emb}><Td className="font-semibold">{s.emb}</Td><Td className="num">{s.grade}</Td><Td className="num">{s.cells || '—'}</Td><Td className="num">{s.tube}</Td><Td><Badge tone={s.status === 'Envoyé' ? 'good' : s.status === 'Biopsié' ? 'info' : 'warn'}>{s.status}</Badge></Td>
              <Td>{s.status === 'À biopsier' && <Button size="sm" onClick={() => { setSamples(samples.map((x, j) => (j === i ? { ...x, cells: 5, status: 'Biopsié' } : x))); toast(`${s.emb} biopsié · vitrification sous 30 min`); }}>Biopsier</Button>}
                {s.status === 'Biopsié' && <Button size="sm" onClick={() => { setSamples(samples.map((x, j) => (j === i ? { ...x, status: 'Envoyé' } : x))); toast('Tube envoyé au laboratoire de génétique'); }}>Envoyer</Button>}</Td></tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

// ===================== CRYOBANQUE =====================
export function Cryobank() {
  const { couples, toast } = useApp();
  const [tankId, setTankId] = useState('C1');
  const [q, setQ] = useState('');
  const t = tanks.find((x) => x.id === tankId)!;
  const found = straws.filter((s) => !q || `${s.code} ${couples.find((c) => c.id === s.coupleId)?.woman.last}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-4">
      <PageHeader title="Cryobanque · cuves LN2" subtitle="Cartographie, capteurs connectés et inventaire des paillettes"
        actions={<><Button icon={<Snowflake size={15} />}>Déposer une paillette</Button><Button onClick={() => toast('Export inventaire ABM généré')}>Audit récolement</Button></>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tanks.map((x) => (
          <button key={x.id} onClick={() => setTankId(x.id)} className={cx('rounded-lg border bg-panel p-3 text-left shadow-card transition', x.id === tankId ? 'border-brand-600 ring-2 ring-brand-200 dark:ring-brand-800' : 'border-line hover:shadow-pop')}>
            <div className="flex items-center justify-between"><b>{x.name}</b><Badge tone={x.status === 'alerte' ? 'bad' : x.status === 'quarantaine' ? 'warn' : x.status === 'secours' ? 'neutral' : 'good'}>{x.status}</Badge></div>
            <div className="mt-0.5 truncate text-[11px] text-muted">{x.content}</div>
            <div className="mt-2 flex justify-between text-[11px]"><span className="num">{x.temp} °C</span><span className={cx('num', x.ln2 < 30 && 'font-bold text-rose-600')}>LN2 {x.ln2} %</span></div>
            <Progress value={x.ln2} tone={x.ln2 < 30 ? 'bad' : 'brand'} className="mt-1" />
            <div className="num mt-1.5 text-[11px] text-muted">{x.used}/{x.capacity} paillettes</div>
          </button>
        ))}
      </div>
      {t.ln2 < 30 && <Alert tone="bad" title={`${t.name} · niveau d'azote critique (${t.ln2} %)`}>Remplissage d'urgence requis. Cuve de secours Zêta disponible pour transfert.</Alert>}
      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <Card title={`${t.name} · plan radial`} subtitle={`${t.model} · 6 canisters`}>
          <svg viewBox="0 0 200 200" className="mx-auto w-full max-w-[280px]" role="img" aria-label="Plan des canisters">
            <circle cx="100" cy="100" r="92" fill="none" stroke="rgb(var(--line))" strokeWidth="3" />
            {Array.from({ length: 6 }).map((_, i) => {
              const a = (i / 6) * Math.PI * 2 - Math.PI / 2; const x = 100 + Math.cos(a) * 55, y = 100 + Math.sin(a) * 55; const fill = [92, 80, 60, 75, 40, 88][i];
              return <g key={i}><circle cx={x} cy={y} r="24" fill={i === 2 ? '#0d5c75' : 'rgb(var(--sunken))'} stroke="#0d5c75" strokeWidth="1.5" /><text x={x} y={y - 2} textAnchor="middle" fontSize="11" fontWeight="700" fill={i === 2 ? '#fff' : 'rgb(var(--ink))'}>{t.id[1] === '1' ? 'A' : 'B'}{i + 1}</text><text x={x} y={y + 11} textAnchor="middle" fontSize="8" fill={i === 2 ? '#cde' : 'rgb(var(--muted))'}>{fill}%</text></g>;
            })}
            <circle cx="100" cy="100" r="12" fill="rgb(var(--line))" />
          </svg>
          <div className="mt-2 flex items-center justify-center gap-4 text-[11px] text-muted"><span className="flex items-center gap-1"><Thermometer size={12} />Sonde PT100 OK</span><span>O₂ salle 20,9 %</span></div>
        </Card>
        <Card title="Inventaire des paillettes" actions={<div className="flex h-8 items-center gap-2 rounded border border-line px-2"><Search size={13} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code ou nom…" className="w-40 bg-transparent outline-none" aria-label="Rechercher une paillette" /></div>} bodyClass="p-0">
          <Table head={['Code', 'Titulaire', 'Type', 'Détail', 'Emplacement', 'Depuis']}>
            {found.map((s) => { const c = couples.find((x) => x.id === s.coupleId); return (
              <tr key={s.code}><Td className="num font-semibold">{s.code}</Td><Td>{c ? coupleName(c) : '—'}</Td><Td><Badge tone={s.type === 'Embryon' ? 'violet' : s.type === 'Ovocyte' ? 'info' : 'neutral'}>{s.type}</Badge></Td><Td>{s.detail}</Td><Td className="num">{s.tank} / {s.canister} / cane {s.cane} / #{s.position}</Td><Td className="num">{s.date}</Td></tr>
            ); })}
          </Table>
        </Card>
      </div>
    </div>
  );
}

// ===================== DÉCONGÉLATION =====================
export function Thaw() {
  const { getCouple, requestWitness } = useApp();
  const c = getCouple('AMP-23-1102')!;
  const steps = [
    { label: 'Sortie de cuve & identification', dur: '1 min', witness: true }, { label: 'Bain de réchauffement TS 37 °C', dur: '1 min' }, { label: 'Solution de dilution DS', dur: '3 min' },
    { label: 'Lavage WS1', dur: '5 min' }, { label: 'Lavage WS2', dur: '1 min' }, { label: 'Mise en culture · contrôle ré-expansion', dur: '2 h', witness: true },
  ];
  const [done, setDone] = useState(0);
  return (
    <div className="space-y-4">
      <PageHeader title="Décongélation embryonnaire (TEC)" subtitle="Protocole de réchauffement Kitazato · double contrôle aux étapes critiques" />
      <PatientBanner c={c} compact right={<Badge tone="info">CRY-24-4841 · Blasto J5 4AA</Badge>} />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card title="Étapes du protocole">
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={s.label} className={cx('flex items-center gap-3 rounded-md border px-3 py-2.5', i < done ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30' : i === done ? 'border-brand-400' : 'border-line opacity-60')}>
                {i < done ? <CheckCircle2 size={18} className="text-emerald-600" /> : <span className="num flex h-[18px] w-[18px] items-center justify-center rounded-full border border-line text-[10px]">{i + 1}</span>}
                <span className="flex-1 font-medium">{s.label}</span>
                <span className="num flex items-center gap-1 text-xs text-muted"><Timer size={12} />{s.dur}</span>
                {s.witness && <Badge tone="violet"><ScanLine size={11} />Témoin</Badge>}
                {i === done && <Button size="sm" variant="primary" onClick={() => s.witness ? requestWitness({ step: s.label, detail: `${c.woman.last} · CRY-24-4841`, expected: [`PAT-${c.id}`, 'CRY-24-4841'], onConfirm: () => setDone(i + 1) }) : setDone(i + 1)}>Valider</Button>}
              </li>
            ))}
          </ol>
        </Card>
        <Card title="Suivi">
          <Progress value={done} max={steps.length} tone={done === steps.length ? 'good' : 'brand'} />
          <p className="mt-2 text-[13px]">{done}/{steps.length} étapes</p>
          {done === steps.length && <Alert tone="good" title="Survie 100 % · ré-expansion complète">Embryon prêt pour le transfert de 10:15 (Salle 2).</Alert>}
        </Card>
      </div>
    </div>
  );
}

// ===================== TÉMOIN =====================
export function Witness() {
  const { log, requestWitness } = useApp();
  const bad = log.filter((l) => !l.ok);
  return (
    <div className="space-y-4">
      <PageHeader title="Témoin électronique & traçabilité" subtitle="Journal horodaté de chaque manipulation de gamètes et d'embryons (RFID / Datamatrix)"
        actions={<Button variant="primary" icon={<ScanLine size={15} />} onClick={() => requestWitness({ step: 'Contrôle ponctuel', detail: 'Hotte H-1 · vérification boîte ↔ patiente', expected: ['BOITE-AMP-24-0291', 'PAT-AMP-24-0291'] })}>Nouveau contrôle</Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Contrôles aujourd'hui" value={186 + log.length - 5} /><Metric label="Discordances" value={bad.length} tone={bad.length ? 'bad' : 'good'} /><Metric label="Couverture RFID" value="100" unit="%" tone="good" /><Metric label="Postes connectés" value="8/8" />
      </div>
      {bad.map((b, i) => <Alert key={i} tone="bad" title={`${b.time} · ${b.step}`} action={<Button size="sm">Ouvrir un EI</Button>}>{b.detail} · opérateur {b.operator} — manipulation bloquée jusqu'à résolution.</Alert>)}
      <Card title="Journal d'audit" bodyClass="p-0">
        <Table head={['Heure', 'Étape', 'Détail', 'Opérateur', 'Statut']}>
          {log.map((l, i) => <tr key={i}><Td className="num">{l.time}</Td><Td className="font-medium">{l.step}</Td><Td className="text-muted">{l.detail}</Td><Td>{l.operator}</Td><Td>{l.ok ? <Badge tone="good"><CheckCircle2 size={11} />Concordant</Badge> : <Badge tone="bad"><AlertTriangle size={11} />Discordance</Badge>}</Td></tr>)}
        </Table>
      </Card>
    </div>
  );
}
