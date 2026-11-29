import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Circle, Clock, Plus, Printer, Send, ShieldCheck, Video, HeartPulse, Users } from 'lucide-react';
import { useApp } from '../lib/store';
import { agenda, coupleName, type ActType } from '../data/mock';
import { doublingTime, hcgVerdict, pctRise, fmt } from '../lib/clinical';
import { Alert, Avatar, Badge, Button, Card, Field, Metric, PageHeader, Table, Td, Tabs, Toggle, inputCls, cx } from '../components/ui';
import { PatientBanner } from '../components/patient';
import { HcgChart, Donut } from '../components/charts';

const actTone: Record<ActType, string> = {
  ponction: 'border-l-amber-500', transfert: 'border-l-coral-500', echo: 'border-l-sky-500', consultation: 'border-l-violet-500', staff: 'border-l-slate-400', iiu: 'border-l-emerald-500',
};
const actLabel: Record<ActType, string> = { ponction: 'Ponction', transfert: 'Transfert', echo: 'Écho', consultation: 'Consultation', staff: 'Staff', iiu: 'IIU' };

// ===================== AGENDA =====================
export function Agenda() {
  const { couples } = useApp();
  const [room, setRoom] = useState<'all' | 'Bloc' | 'Salle' | 'Box'>('all');
  const items = agenda.filter((a) => room === 'all' || a.room.startsWith(room));
  const hours = Array.from({ length: 11 }, (_, i) => 8 + i);
  const pos = (t: string) => { const [h, m] = t.split(':').map(Number); return (h - 8) * 64 + (m / 60) * 64; };
  const now = new Date(); const nowPos = pos(`${now.getHours()}:${now.getMinutes()}`);
  return (
    <div>
      <PageHeader title="Agenda & bloc opératoire" subtitle={`${agenda.length} actes aujourd'hui · 2 blocs, 3 salles, 3 box écho`}
        actions={<><Tabs value={room} onChange={setRoom} items={[{ id: 'all', label: 'Tout' }, { id: 'Bloc', label: 'Bloc' }, { id: 'Salle', label: 'Salles' }, { id: 'Box', label: 'Écho' }]} /><Button variant="primary" icon={<Plus size={15} />}>Nouveau RDV</Button></>} />
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card bodyClass="p-0">
          <div className="relative overflow-x-auto">
            <div className="relative min-w-[560px]" style={{ height: hours.length * 64 }}>
              {hours.map((h) => <div key={h} className="absolute left-0 right-0 flex border-t border-line" style={{ top: (h - 8) * 64 }}><span className="num w-14 px-2 pt-1 text-[11px] text-muted">{String(h).padStart(2, '0')}:00</span></div>)}
              {nowPos > 0 && nowPos < hours.length * 64 && <div className="absolute left-14 right-0 z-10 border-t-2 border-rose-500" style={{ top: nowPos }}><span className="absolute -left-1 -top-1.5 h-3 w-3 rounded-full bg-rose-500" /></div>}
              {items.map((a, i) => {
                const c = couples.find((x) => x.id === a.coupleId);
                const col = a.room.startsWith('Bloc') ? 0 : a.room.startsWith('Salle') ? 1 : 2;
                return (
                  <Link key={i} to={c ? `/patients/${c.id}` : '#'} className={cx('absolute overflow-hidden rounded-md border border-l-4 border-line bg-panel px-2 py-1 text-xs shadow-card hover:shadow-pop', actTone[a.type], a.status === 'done' && 'opacity-60', a.status === 'live' && 'ring-2 ring-violet-400')}
                    style={{ top: pos(a.time) + 2, height: Math.max(30, pos(a.end) - pos(a.time) - 4), left: `calc(56px + ${col} * (100% - 56px) / 3 + 4px)`, width: 'calc((100% - 56px) / 3 - 8px)' }}>
                    <div className="flex items-center justify-between gap-1"><b className="truncate">{c ? coupleName(c) : a.title}</b><span className="num shrink-0 text-[10px] text-muted">{a.time}</span></div>
                    <div className="truncate text-[11px] text-muted">{actLabel[a.type]} · {a.room}</div>
                  </Link>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-[56px_1fr_1fr_1fr] border-t border-line text-center text-[11px] font-semibold text-muted"><span />{['Bloc', 'Salles', 'Écho / consult.'].map((x) => <span key={x} className="py-2">{x}</span>)}</div>
        </Card>
        <div className="space-y-4">
          <Card title="Bloc 1 · état">
            <div className="grid grid-cols-3 gap-2 text-center">
              <Metric label="Temp. salle" value="21,5" unit="°C" tone="good" />
              <Metric label="Passe-plat" value="37,0" unit="°C" tone="good" />
              <Metric label="Ovocytes J" value="23" />
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300"><ShieldCheck size={14} />SAS labo prêt · témoin RFID synchronisé</p>
          </Card>
          <Card title="Liste du jour">
            <ul className="space-y-2">
              {agenda.map((a, i) => (
                <li key={i} className="flex items-center gap-2 text-xs">
                  {a.status === 'done' ? <CheckCircle2 size={14} className="text-emerald-600" /> : a.status === 'live' ? <Clock size={14} className="text-violet-600" /> : <Circle size={14} className="text-muted" />}
                  <span className="num w-10 text-muted">{a.time}</span><span className="flex-1 truncate">{a.title}</span>{a.room === 'Téléconsultation' && <Video size={13} className="text-muted" />}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ===================== BLOC : PONCTION & TRANSFERT =====================
export function Bloc() {
  const { couples, requestWitness, toast, updateCouple } = useApp();
  const [tab, setTab] = useState<'ponction' | 'transfert'>('ponction');
  const p = couples.find((c) => c.id === 'AMP-24-0291')!;
  const t = couples.find((c) => c.id === 'AMP-23-1102')!;
  const [checks, setChecks] = useState({ id: true, jeune: true, consent: true, decl: true, anesth: false });
  const [tubes, setTubes] = useState([{ n: 1, side: 'OD', oo: 4 }, { n: 2, side: 'OD', oo: 3 }, { n: 3, side: 'OG', oo: 3 }]);
  const total = tubes.reduce((a, x) => a + x.oo, 0);
  const allChecked = Object.values(checks).every(Boolean);
  return (
    <div className="space-y-4">
      <PageHeader title="Bloc : ponction & transfert" subtitle="Check-list sécurité, comptage ovocytaire, transfert écho-guidé"
        actions={<Tabs value={tab} onChange={setTab} items={[{ id: 'ponction', label: 'Ponction ovocytaire' }, { id: 'transfert', label: 'Transfert embryonnaire' }]} />} />
      {tab === 'ponction' ? (
        <>
          <PatientBanner c={p} right={<Badge tone="violet">Bloc 1 · en cours</Badge>} />
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Check-list HAS « sécurité du patient »">
              <div className="space-y-2.5">
                <Toggle checked={checks.id} onChange={(v) => setChecks({ ...checks, id: v })} label="Identité vérifiée (bracelet + verbal)" />
                <Toggle checked={checks.jeune} onChange={(v) => setChecks({ ...checks, jeune: v })} label="À jeun depuis 6 h" />
                <Toggle checked={checks.consent} onChange={(v) => setChecks({ ...checks, consent: v })} label="Consentements signés présents" />
                <Toggle checked={checks.decl} onChange={(v) => setChecks({ ...checks, decl: v })} label="Déclenchement confirmé (H-36 · 21:30)" />
                <Toggle checked={checks.anesth} onChange={(v) => setChecks({ ...checks, anesth: v })} label="Visite pré-anesthésique validée" />
              </div>
              {!allChecked && <p className="mt-3 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Compléter la check-list avant l'incision.</p>}
            </Card>
            <Card title="Recueil folliculaire" subtitle="Tubes transmis au labo via le passe-plat">
              <Table head={['Tube', 'Côté', 'Ovocytes']}>
                {tubes.map((x) => <tr key={x.n}><Td className="num">#{x.n}</Td><Td>{x.side}</Td><Td className="num font-bold">{x.oo}</Td></tr>)}
              </Table>
              <div className="mt-3 flex gap-2">
                <Button size="sm" icon={<Plus size={13} />} disabled={!allChecked} onClick={() => requestWitness({ step: 'Tube folliculaire → labo', detail: `${p.woman.last} · tube #${tubes.length + 1}`, expected: [`PAT-${p.id}`, `TUBE-${p.id}-${tubes.length + 1}`], onConfirm: () => setTubes([...tubes, { n: tubes.length + 1, side: tubes.length % 2 ? 'OG' : 'OD', oo: 2 }]) })}>Tube suivant</Button>
              </div>
            </Card>
            <Card title="Bilan de ponction">
              <div className="flex items-center gap-4"><Donut value={(total / 14) * 100} size={72} /><div><div className="num text-3xl font-bold">{total}</div><div className="text-xs text-muted">ovocytes · 14 follicules ponctionnés</div></div></div>
              <dl className="mt-4 space-y-1.5 text-[13px]">
                <div className="flex justify-between"><dt className="text-muted">Opérateur</dt><dd>Dr Morel</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Anesthésie</dt><dd>Dr Leroy · AG</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Durée</dt><dd className="num">14 min</dd></div>
              </dl>
              <Button variant="primary" className="mt-3 w-full" onClick={() => { updateCouple(p.id, { stage: 'culture', nextAction: 'Fécondation ICSI 14:30' }); toast('Compte rendu opératoire généré · dossier passé en culture'); }}>Clôturer & compte rendu</Button>
            </Card>
          </div>
        </>
      ) : (
        <>
          <PatientBanner c={t} right={<Badge tone="good">Salle 2 · 10:15</Badge>} />
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Embryon à transférer" subtitle="Décongelé 08:15 · survie 100 %">
              <div className="flex items-center gap-3">
                <div className="h-20 w-20 rounded-full bg-[radial-gradient(circle_at_40%_40%,#f5efe6,#d8cbb6_60%,#a8957a)] shadow-inner" />
                <div><div className="num text-2xl font-bold text-brand-600 dark:text-brand-300">4AA</div><div className="text-xs text-muted">Blastocyste J5 · ré-expansion complète</div><div className="num mt-1 text-[11px]">CRY-24-4841</div></div>
              </div>
            </Card>
            <Card title="Paramètres du transfert">
              <div className="space-y-3">
                <Field label="Cathéter"><select className={inputCls}><option>Wallace souple</option><option>Guardia Access</option></select></Field>
                <Field label="Distance fond utérin (mm)"><input className={cx(inputCls, 'num')} defaultValue="15" /></Field>
                <Field label="Endomètre (mm)"><input className={cx(inputCls, 'num')} defaultValue="9,4" /></Field>
              </div>
            </Card>
            <Card title="Validation">
              <ol className="space-y-2 text-[13px]">
                <li className="flex gap-2"><CheckCircle2 size={15} className="text-emerald-600" />Identité patiente ↔ paillette</li>
                <li className="flex gap-2"><CheckCircle2 size={15} className="text-emerald-600" />Chargement du cathéter tracé</li>
                <li className="flex gap-2"><Circle size={15} className="text-muted" />Vérification cathéter vide post-transfert</li>
              </ol>
              <Button variant="primary" className="mt-3 w-full" onClick={() => requestWitness({ step: 'Transfert embryonnaire', detail: `${t.woman.last} · CRY-24-4841 · 4AA`, expected: [`PAT-${t.id}`, 'CRY-24-4841', 'CATH-0415'], onConfirm: () => { updateCouple(t.id, { stage: 'attente_hcg', nextAction: 'β-hCG à J+11', hcg: [] }); } })}>Valider le transfert (témoin)</Button>
              <p className="mt-2 text-[11px] text-muted">β-hCG programmée automatiquement à J+11 · ordonnance de soutien lutéal envoyée.</p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

// ===================== SUIVI β-hCG =====================
export function Hcg() {
  const { couples, updateCouple, toast } = useApp();
  const [params, setParams] = useSearchParams();
  const list = couples.filter((c) => c.hcg);
  const c = list.find((x) => x.id === params.get('id')) ?? list[0];
  const [val, setVal] = useState('');
  if (!c?.hcg) return <div className="py-20 text-center text-muted">Aucun suivi β-hCG en cours.</div>;
  const pts = c.hcg;
  const v = hcgVerdict(pts);
  const dts = pts.slice(1).map((p, i) => { const h = (parseInt(p.day.slice(2)) - parseInt(pts[i].day.slice(2))) * 24; return { rise: pctRise(pts[i].value, p.value), dt: doublingTime(pts[i].value, p.value, h) }; });
  const nextDay = pts.length ? `J+${parseInt(pts[pts.length - 1].day.slice(2)) + 2}` : 'J+11';
  return (
    <div className="space-y-4">
      <PageHeader title="Suivi post-transfert · cinétique β-hCG" subtitle="Doublement calculé automatiquement · annonce et programmation de l'écho"
        actions={<select className={cx(inputCls, 'w-64')} value={c.id} onChange={(e) => setParams({ id: e.target.value })} aria-label="Patiente">{list.map((x) => <option key={x.id} value={x.id}>{x.woman.first} {x.woman.last}</option>)}</select>} />
      <PatientBanner c={c} />
      <Alert tone={v.tone === 'good' ? 'good' : v.tone === 'bad' ? 'bad' : v.tone === 'warn' ? 'warn' : 'info'} title={v.label} />
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card title="Cinétique sérique (échelle logarithmique)">
          {pts.length ? <HcgChart points={pts} /> : <p className="py-10 text-center text-muted">Premier dosage attendu à J+11.</p>}
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {pts.map((p, i) => (
              <div key={i} className="rounded-md border border-line p-3">
                <div className="text-[11px] text-muted">{p.day} · {p.date}</div>
                <div className="num text-xl font-bold">{fmt(p.value)} <span className="text-xs font-normal text-muted">UI/L</span></div>
                {i > 0 && <div className={cx('num text-[11px]', dts[i - 1].rise >= 66 ? 'text-emerald-600' : 'text-amber-600')}>+{fmt(dts[i - 1].rise, 1)} % · doublement {fmt(dts[i - 1].dt, 1)} h</div>}
              </div>
            ))}
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="Nouveau dosage">
            <form onSubmit={(e) => { e.preventDefault(); const n = Number(val); if (!n) return; const d = new Date(); updateCouple(c.id, (x) => ({ hcg: [...(x.hcg ?? []), { day: nextDay, date: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, value: n }] })); setVal(''); toast('Dosage ajouté · cinétique recalculée'); }}>
              <Field label={`β-hCG ${nextDay} (UI/L)`}><input className={cx(inputCls, 'num')} value={val} onChange={(e) => setVal(e.target.value)} inputMode="numeric" placeholder="ex. 5200" /></Field>
              <Button variant="primary" className="mt-2 w-full">Ajouter</Button>
            </form>
          </Card>
          <Card title="Soutien lutéal">
            <div className="grid grid-cols-2 gap-2"><Metric label="Progestérone" value="22,1" unit="ng/mL" tone="good" /><Metric label="E2" value="480" unit="pg/mL" /></div>
            <p className="mt-2 text-[11px] text-muted">Utrogestan 200 mg ×3/j · maintien jusqu'à 10 SA.</p>
          </Card>
          <Card title="Actions">
            <div className="space-y-2">
              <Button className="w-full" icon={<Send size={14} />} onClick={() => toast('Résultat publié sur le portail patient avec message personnalisé')}>Annoncer le résultat</Button>
              <Link to="/grossesse"><Button variant="primary" className="mt-2 w-full" icon={<HeartPulse size={14} />}>Programmer l'écho de datation</Button></Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ===================== GROSSESSE : ÉCHO + RELAIS =====================
export function Grossesse() {
  const { getCouple, toast } = useApp();
  const c = getCouple('AMP-24-1182')!;
  const [lcc, setLcc] = useState(6.8);
  const sa = Math.floor(6 + (lcc - 4) / 5); const days = Math.round(((lcc - 4) % 5) * 1.4);
  const [declared, setDeclared] = useState(false);
  return (
    <div className="space-y-4">
      <PageHeader title="Grossesse & relais obstétrical" subtitle="Échographie de datation, calendrier du 1er trimestre, déclaration et lettre de relais" />
      <PatientBanner c={c} right={<Badge tone="good">Grossesse évolutive</Badge>} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Échographie précoce de datation" subtitle="Sonde endovaginale 6–7 SA">
          <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-slate-950">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_55%,#3f3f46_0%,#18181b_45%,#000_75%)]" />
            <div className="absolute left-1/2 top-[55%] h-[38%] w-[46%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border border-zinc-500/40 bg-black/80" />
            <div className="absolute left-[48%] top-[56%] h-[10%] w-[14%] -translate-y-1/2 rounded-full bg-zinc-300/70 blur-[1px]" />
            <div className="num absolute left-2 top-2 text-[10px] text-emerald-300">LCC {lcc.toFixed(1)} mm · AC+ 128 bpm</div>
            <div className="num absolute bottom-2 right-2 text-[10px] text-zinc-400">ARTIS PMA · {new Date().toLocaleDateString('fr-FR')}</div>
          </div>
          <Field label={`Longueur cranio-caudale : ${lcc.toFixed(1)} mm`}><input type="range" min={3} max={14} step={0.1} value={lcc} onChange={(e) => setLcc(Number(e.target.value))} className="w-full accent-brand-600" /></Field>
          <div className="mt-3 grid grid-cols-3 gap-2"><Metric label="Terme estimé" value={`${sa} SA + ${days} j`} /><Metric label="Activité cardiaque" value="128" unit="bpm" tone="good" /><Metric label="Sac" value="Unique" /></div>
        </Card>
        <Card title="Calendrier du 1er trimestre">
          <ol className="relative space-y-4 border-l border-line pl-5">
            {[['6–7 SA', 'Écho de datation & viabilité', true], ['8 SA', 'Arrêt progressif du soutien lutéal (protocole RIF à 10 SA)', false], ['10 SA', 'Consultation de relais · bilan sanguin', false], ['11–13 SA + 6 j', 'Écho T1 · clarté nucale · dépistage combiné', false], ['< 14 SA', 'Déclaration de grossesse CPAM / CAF', declared]].map(([w, l, done]) => (
              <li key={w as string}><span className={cx('absolute -left-[7px] mt-1 h-3 w-3 rounded-full border-2', done ? 'border-emerald-500 bg-emerald-500' : 'border-line bg-panel')} /><div className="num text-[11px] font-semibold text-muted">{w}</div><div className="text-[13px]">{l}</div></li>
            ))}
          </ol>
        </Card>
        <Card title="Relais & déclaration">
          <div className="space-y-2">
            <Button className="w-full" icon={<Send size={14} />} disabled={declared} onClick={() => { setDeclared(true); toast('Déclaration de grossesse télétransmise (CPAM + CAF)'); }}>{declared ? 'Déclaration transmise ✓' : 'Télétransmettre la déclaration'}</Button>
            <Button className="w-full" icon={<Printer size={14} />} onClick={() => toast('Lettre de relais générée · envoyée par MSSanté à la maternité')}>Lettre de relais obstétrical</Button>
            <Button variant="primary" className="w-full" onClick={() => toast('Issue enregistrée · déclarée au registre ABM')}>Clôturer le cycle AMP (issue : grossesse)</Button>
          </div>
          <dl className="mt-4 space-y-1.5 text-[13px]">
            <div className="flex justify-between"><dt className="text-muted">Maternité</dt><dd>HFME Lyon · niveau 3</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Suivi</dt><dd>Dr S. Dumas-Bernard</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Terme prévu</dt><dd className="num">07/09/2025</dd></div>
          </dl>
        </Card>
      </div>
    </div>
  );
}

// ===================== STAFF RCP =====================
export function Staff() {
  const { couples, toast } = useApp();
  const cases = couples.filter((c) => c.attempt >= 3 || c.alerts?.length).slice(0, 5);
  const [selId, setSelId] = useState(cases[0]?.id);
  const c = cases.find((x) => x.id === selId)!;
  const [decision, setDecision] = useState('');
  return (
    <div className="space-y-4">
      <PageHeader title="Staff pluridisciplinaire (RCP)" subtitle="Aujourd'hui 16:30 · gynécologues, biologistes, psychologue, sage-femme coordinatrice"
        actions={<Badge tone="brand"><Users size={12} />Quorum atteint · 7 participants</Badge>} />
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Card title="Dossiers à l'ordre du jour" bodyClass="p-2">
          {cases.map((x) => (
            <button key={x.id} onClick={() => { setSelId(x.id); setDecision(''); }} className={cx('flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left', x.id === selId ? 'bg-brand-50 dark:bg-brand-900/40' : 'hover:bg-sunken')}>
              <Avatar name={`${x.woman.first} ${x.woman.last}`} size={28} tone="coral" />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{coupleName(x)}</span><span className="block truncate text-[11px] text-muted">{x.indication}</span></span>
            </button>
          ))}
        </Card>
        {c && (
          <div className="space-y-4">
            <PatientBanner c={c} />
            <div className="grid gap-4 md:grid-cols-2">
              <Card title="Synthèse clinico-biologique">
                <ul className="list-disc space-y-1 pl-5 text-[13px]">
                  <li>{c.indication} · {c.attempt - 1} tentative(s) antérieure(s)</li>
                  <li>AMH {c.amh} ng/mL · CFA {c.cfa} · IMC {c.bmi}</li>
                  <li>Protocole actuel : {c.protocol}</li>
                  {c.alerts?.map((a) => <li key={a} className="text-rose-700 dark:text-rose-300">{a}</li>)}
                </ul>
              </Card>
              <Card title="Propositions">
                <div className="space-y-2">
                  {['Poursuivre la stratégie actuelle', 'Bilan immunologique / endométrial (RIF)', 'Proposer PGT-A', 'Orienter vers don d\'ovocytes', 'Freeze-all et TEC différé'].map((o) => (
                    <label key={o} className="flex items-center gap-2 text-[13px]"><input type="radio" name="dec" checked={decision === o} onChange={() => setDecision(o)} className="accent-brand-600" />{o}</label>
                  ))}
                </div>
              </Card>
            </div>
            <Card title="Décision collégiale">
              <textarea className={cx(inputCls, 'h-24 py-2')} value={decision ? `Décision RCP : ${decision}. Information du couple en consultation d'annonce.` : ''} onChange={(e) => setDecision(e.target.value)} placeholder="Sélectionnez une proposition ou rédigez la décision…" />
              <div className="mt-2 flex justify-end"><Button variant="primary" disabled={!decision} onClick={() => toast('Décision RCP signée et versée au dossier')}>Valider la décision RCP</Button></div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
