import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, Printer, Send, Plus, Pill, Mail, Stethoscope, FlaskConical, ClipboardList, Wallet, LayoutDashboard, Trash2 } from 'lucide-react';
import { useApp } from '../lib/store';
import { coupleName, partnerLabel, projectLabel, type Couple } from '../data/mock';
import { triggerAdvice, fmt } from '../lib/clinical';
import { Alert, Badge, Button, Card, Field, Metric, Progress, Table, Td, Tabs, inputCls, cx } from '../components/ui';
import { CycleStepper, PatientBanner } from '../components/patient';
import { FollicleChart } from '../components/charts';
import ConsultationsTab from './Consultations';

type Tab = 'synthese' | 'consultations' | 'bilan' | 'examens' | 'ordonnances' | 'courriers' | 'admin';

export default function PatientRecord() {
  const { id } = useParams();
  const { getCouple } = useApp();
  const c = getCouple(id);
  const [tab, setTab] = useState<Tab>('synthese');
  if (!c) return <div className="py-20 text-center text-muted">Dossier introuvable. <Link className="text-brand-600 underline" to="/patients">Retour à la liste</Link></div>;

  return (
    <div className="space-y-4">
      <Link to="/patients" className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"><ArrowLeft size={13} />Patients & couples</Link>
      <PatientBanner c={c} />
      <Card bodyClass="py-3"><CycleStepper c={c} /></Card>
      <Tabs value={tab} onChange={setTab} items={[
        { id: 'synthese', label: <span className="flex items-center gap-1"><LayoutDashboard size={13} />Synthèse</span> },
        { id: 'consultations', label: <span className="flex items-center gap-1"><Stethoscope size={13} />Consultations</span> },
        { id: 'bilan', label: <span className="flex items-center gap-1"><ClipboardList size={13} />Bilan de fertilité</span> },
        { id: 'examens', label: <span className="flex items-center gap-1"><FlaskConical size={13} />Examens</span> },
        { id: 'ordonnances', label: <span className="flex items-center gap-1"><Pill size={13} />Ordonnances</span> },
        { id: 'courriers', label: <span className="flex items-center gap-1"><Mail size={13} />Courriers</span> },
        { id: 'admin', label: <span className="flex items-center gap-1"><Wallet size={13} />Administratif</span> },
      ]} />
      {tab === 'synthese' && <Synthese c={c} />}
      {tab === 'consultations' && <ConsultationsTab c={c} />}
      {tab === 'bilan' && <Bilan c={c} />}
      {tab === 'examens' && <Examens c={c} />}
      {tab === 'ordonnances' && <Ordonnances c={c} />}
      {tab === 'courriers' && <Courriers c={c} />}
      {tab === 'admin' && <Admin c={c} />}
    </div>
  );
}

function Synthese({ c }: { c: Couple }) {
  const last = c.monitoring?.[c.monitoring.length - 1];
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        {c.alerts?.map((a) => <Alert key={a} tone={a.includes('HSO') ? 'bad' : 'warn'} title={a} />)}
        {c.monitoring && last ? (
          <Card title={`Stimulation en cours · J${last.day}`} subtitle={`${c.protocol} · FSH-r ${last.dose} UI/j`} actions={<Link to={`/stimulation?id=${c.id}`}><Button size="sm" variant="primary">Ouvrir le monitoring</Button></Link>}>
            <FollicleChart data={c.monitoring} height={210} />
            <p className="mt-3 rounded-md bg-sunken p-2.5 text-xs"><b>Aide à la décision :</b> {triggerAdvice(last).title}. {triggerAdvice(last).detail}</p>
          </Card>
        ) : (
          <Card title="Cycle actuel">
            <div className="grid gap-3 sm:grid-cols-3">
              <Metric label="Technique" value={c.technique} />
              <Metric label="Protocole" value={c.protocol} />
              <Metric label="Tentative" value={`#${c.attempt}`} />
            </div>
            <p className="mt-3 text-sm"><b>Prochaine action :</b> {c.nextAction}</p>
          </Card>
        )}
        <Card title="Historique des tentatives">
          <Table head={['Date', 'Technique', 'Ovocytes', 'Embryons', 'Transfert', 'Issue']}>
            {Array.from({ length: Math.max(0, c.attempt - 1) }).map((_, i) => (
              <tr key={i}><Td className="num">{['03/2024', '09/2024', '01/2025'][i] ?? '—'}</Td><Td>{i === 0 && c.technique === 'TEC' ? 'ICSI' : c.technique}</Td><Td className="num">{[11, 8, 9][i]}</Td><Td className="num">{[4, 2, 3][i]}</Td><Td>J5 · 1 blasto</Td><Td><Badge tone="bad">Échec d'implantation</Badge></Td></tr>
            ))}
            <tr><Td className="num">En cours</Td><Td>{c.technique}</Td><Td>—</Td><Td>—</Td><Td>—</Td><Td><Badge tone="info">En cours</Badge></Td></tr>
          </Table>
        </Card>
      </div>
      <div className="space-y-4">
        <Card title="Identité & projet">
          <dl className="space-y-2 text-[13px]">
            <Row k="Projet" v={projectLabel(c)} />
            <Row k="Patiente" v={`${c.woman.first} ${c.woman.last} · née le ${c.woman.birth}`} />
            {c.partner && <Row k={partnerLabel(c)} v={`${c.partner.first} ${c.partner.last} · ${c.partner.age} ans`} />}
            <Row k="Indication" v={c.indication} />
            <Row k="Médecin référent" v={c.doctor} />
          </dl>
        </Card>
        <Card title="Check-list réglementaire">
          <ul className="space-y-2 text-[13px]">
            <Check ok={c.consentOk} label="Consentement conjoint signé (Cerfa)" />
            <Check ok={c.serologyOk} label="Sérologies VIH / VHB / VHC / syphilis < 12 mois" />
            <Check ok label="Entretien psychologique proposé" />
            <Check ok={c.ald.used < c.ald.max} label={`Prise en charge ALD 31 · ${c.ald.used}/${c.ald.max} tentatives FIV`} />
          </ul>
        </Card>
        <Card title="Messagerie sécurisée" actions={<Badge tone="brand">Portail</Badge>}>
          <MessageBox name={c.woman.first} />
        </Card>
      </div>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>;
const Check = ({ ok, label }: { ok: boolean; label: string }) => (
  <li className="flex items-start gap-2"><span className={cx('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white', ok ? 'bg-emerald-500' : 'bg-rose-500')}>{ok ? '✓' : '!'}</span><span className={cx(!ok && 'font-semibold text-rose-700 dark:text-rose-300')}>{label}</span></li>
);

function MessageBox({ name }: { name: string }) {
  const { toast } = useApp();
  const [msgs, setMsgs] = useState([{ me: false, t: 'Bonjour, dois-je continuer le Gonal-F ce soir ?', h: '08:47' }, { me: true, t: 'Oui, même dose (200 UI). Nous vous rappelons après le bilan sanguin.', h: '09:02' }]);
  const [v, setV] = useState('');
  return (
    <div>
      <div className="max-h-48 space-y-2 overflow-y-auto">
        {msgs.map((m, i) => <div key={i} className={cx('max-w-[85%] rounded-lg px-3 py-2 text-xs', m.me ? 'ml-auto bg-brand-600 text-white' : 'bg-sunken')}>{m.t}<div className="mt-0.5 text-[10px] opacity-70">{m.h}</div></div>)}
      </div>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; setMsgs([...msgs, { me: true, t: v, h: new Date().toTimeString().slice(0, 5) }]); setV(''); toast(`Message envoyé à ${name}`); }}>
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Répondre…" className={inputCls} aria-label="Message" />
        <Button variant="primary" icon={<Send size={13} />} aria-label="Envoyer" />
      </form>
    </div>
  );
}

function Bilan({ c }: { c: Couple }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={`Bilan féminin · ${c.woman.first} ${c.woman.last}`} subtitle="Réserve ovarienne, anamnèse, examens morphologiques">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Metric label="AMH" value={c.amh} unit="ng/mL" tone={c.amh < 1.2 ? 'warn' : undefined} />
          <Metric label="CFA" value={c.cfa} unit="foll." />
          <Metric label="FSH J3" value="7,2" unit="UI/L" />
          <Metric label="IMC" value={c.bmi} unit="kg/m²" />
        </div>
        <dl className="mt-4 space-y-2 text-[13px]">
          <Row k="Indication" v={c.indication} />
          <Row k="Cycles" v="Réguliers, 28–30 j" />
          <Row k="Hystérosalpingographie" v="Trompes perméables" />
          <Row k="Échographie pelvienne" v="Utérus normal, pas de myome" />
          <Row k="Antécédents" v="G0P0 · pas d'ATCD chirurgical" />
        </dl>
      </Card>
      <Card title={c.partner ? `Bilan ${c.project === 'couple-femmes' ? 'de la conjointe' : 'masculin'} · ${c.partner.first} ${c.partner.last}` : 'Don de gamètes'} subtitle={c.project ? 'Recours au don de spermatozoïdes' : 'Spermogramme, spermocytogramme, TMS'}>
        {c.project ? (
          <p className="text-sm text-muted">Appariement donneur : groupe sanguin et caractères phénotypiques. Consentement au don recueilli devant notaire.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Metric label="Numération" value="11,2" unit="M/mL" tone="warn" />
              <Metric label="Mobilité a+b" value="26" unit="%" tone="warn" />
              <Metric label="Formes typiques" value="3" unit="%" tone="warn" />
              <Metric label="TMS" value="1,8" unit="M" />
            </div>
            <p className="mt-3 text-[13px]">Conclusion : <b>OATS modérée</b> — indication ICSI.</p>
          </>
        )}
      </Card>
    </div>
  );
}

function Examens({ c }: { c: Couple }) {
  const { toast } = useApp();
  const [rows, setRows] = useState([
    { date: '02/09/2025', test: 'Sérologie VIH 1/2', who: c.woman.first, value: 'Négatif', ok: true },
    { date: '02/09/2025', test: 'AgHBs / Ac anti-HBc', who: c.woman.first, value: 'Négatif', ok: true },
    { date: '02/09/2025', test: 'Ac anti-VHC', who: c.woman.first, value: 'Négatif', ok: true },
    { date: '02/09/2025', test: 'TPHA-VDRL', who: c.woman.first, value: 'Négatif', ok: true },
    { date: '14/10/2025', test: 'Œstradiol', who: c.woman.first, value: '2 140 pg/mL', ok: true },
    ...(c.partner ? [{ date: c.serologyOk ? '05/09/2025' : '11/06/2024', test: 'Sérologies VIH/VHB/VHC', who: c.partner.first, value: c.serologyOk ? 'Négatif' : 'Expiré (> 12 mois)', ok: c.serologyOk }] : []),
  ]);
  const [n, setN] = useState({ test: '', value: '' });
  return (
    <Card title="Résultats d'examens" subtitle="Import HPRIM / HL7 automatique depuis le laboratoire — saisie manuelle possible">
      <Table head={['Date', 'Examen', 'Personne', 'Résultat', 'Statut']}>
        {rows.map((r, i) => <tr key={i}><Td className="num">{r.date}</Td><Td className="font-medium">{r.test}</Td><Td>{r.who}</Td><Td className="num">{r.value}</Td><Td><Badge tone={r.ok ? 'good' : 'bad'}>{r.ok ? 'Valide' : 'À refaire'}</Badge></Td></tr>)}
      </Table>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!n.test) return; setRows([{ date: new Date().toLocaleDateString('fr-FR'), test: n.test, who: c.woman.first, value: n.value, ok: true }, ...rows]); setN({ test: '', value: '' }); toast('Résultat ajouté'); }}>
        <Field label="Examen"><input className={inputCls} value={n.test} onChange={(e) => setN({ ...n, test: e.target.value })} placeholder="ex. Progestérone" /></Field>
        <Field label="Résultat"><input className={inputCls} value={n.value} onChange={(e) => setN({ ...n, value: e.target.value })} placeholder="ex. 0,8 ng/mL" /></Field>
        <Button variant="primary" icon={<Plus size={14} />}>Ajouter</Button>
      </form>
    </Card>
  );
}

const DRUGS = ['Gonal-F (follitropine alfa) 300 UI stylo', 'Menopur 75 UI', 'Fyremadel (ganirélix) 0,25 mg', 'Ovitrelle 250 µg', 'Décapeptyl 0,1 mg', 'Utrogestan 200 mg', 'Progynova 2 mg', 'Prednisolone 20 mg', 'Intralipides 20 %'];
function Ordonnances({ c }: { c: Couple }) {
  const { toast } = useApp();
  const [lines, setLines] = useState([
    { drug: DRUGS[0], dose: '200 UI/j SC le soir', duration: '10 jours' },
    { drug: DRUGS[2], dose: '1 inj./j SC à partir de J6', duration: "jusqu'au déclenchement" },
  ]);
  return (
    <Card title="Ordonnance sécurisée" subtitle={`${c.woman.first} ${c.woman.last} · ordonnance bizone ALD 31`} actions={<><Button icon={<Printer size={14} />}>Aperçu</Button><Button variant="primary" icon={<Send size={14} />} onClick={() => toast('Ordonnance signée et envoyée sur le portail + pharmacie')}>Signer & envoyer</Button></>}>
      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="grid items-end gap-2 rounded-md border border-line p-2.5 sm:grid-cols-[2fr_1.5fr_1fr_auto]">
            <Field label="Médicament"><select className={inputCls} value={l.drug} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, drug: e.target.value } : x)))}>{DRUGS.map((d) => <option key={d}>{d}</option>)}</select></Field>
            <Field label="Posologie"><input className={inputCls} value={l.dose} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, dose: e.target.value } : x)))} /></Field>
            <Field label="Durée"><input className={inputCls} value={l.duration} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, duration: e.target.value } : x)))} /></Field>
            <Button variant="ghost" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Supprimer la ligne"><Trash2 size={14} /></Button>
          </div>
        ))}
      </div>
      <Button className="mt-2" icon={<Plus size={14} />} onClick={() => setLines([...lines, { drug: DRUGS[3], dose: '1 inj. SC', duration: 'dose unique' }])}>Ajouter une ligne</Button>
      <p className="mt-3 text-[11px] text-muted">Vérification automatique des interactions et des doses maximales · calendrier d'injection généré sur le portail patient.</p>
    </Card>
  );
}

const TEMPLATES = {
  medecin: { label: 'Lettre au médecin traitant', body: (c: Couple) => `Cher confrère,\n\nJe vous informe que ${c.woman.first} ${c.woman.last} (${c.woman.age} ans) est prise en charge dans notre centre pour ${c.indication.toLowerCase()}.\nUne tentative de ${c.technique} (protocole ${c.protocol}) est en cours.\n\nBien confraternellement,\nDr Hélène Morel` },
  relais: { label: 'Lettre de relais obstétrical', body: (c: Couple) => `Chère consœur, cher confrère,\n\nJe vous adresse ${c.woman.first} ${c.woman.last}, enceinte suite à une ${c.technique}. Grossesse intra-utérine évolutive confirmée à l'échographie de datation.\nMerci d'assurer le suivi de la grossesse à partir de 12 SA.\n\nDr Hélène Morel` },
  cpam: { label: "Demande d'entente préalable CPAM", body: (c: Couple) => `Madame, Monsieur,\n\nJe sollicite la prise en charge à 100 % (ALD 31) pour la tentative n°${c.attempt} de ${c.technique} de ${c.woman.first} ${c.woman.last}.\n\nDr Hélène Morel` },
};
function Courriers({ c }: { c: Couple }) {
  const { toast } = useApp();
  const [tpl, setTpl] = useState<keyof typeof TEMPLATES>('medecin');
  const [body, setBody] = useState(TEMPLATES.medecin.body(c));
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <Card title="Modèles">
        <ul className="space-y-1">
          {(Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).map((k) => (
            <li key={k}><button onClick={() => { setTpl(k); setBody(TEMPLATES[k].body(c)); }} className={cx('flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px]', tpl === k ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-900/40 dark:text-brand-200' : 'hover:bg-sunken')}><FileText size={14} />{TEMPLATES[k].label}</button></li>
          ))}
        </ul>
      </Card>
      <Card title={TEMPLATES[tpl].label} subtitle="Champs pré-remplis depuis le dossier" actions={<><Button icon={<Printer size={14} />}>PDF</Button><Button variant="primary" icon={<Send size={14} />} onClick={() => toast('Courrier envoyé via messagerie sécurisée de santé (MSSanté)')}>Envoyer (MSSanté)</Button></>}>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} className={cx(inputCls, 'h-72 py-2 font-serif text-sm leading-relaxed')} aria-label="Contenu du courrier" />
      </Card>
    </div>
  );
}

function Admin({ c }: { c: Couple }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Prise en charge ALD 31" subtitle={`Validité jusqu'au ${c.ald.validTo}`}>
        <div className="space-y-4">
          <div><div className="flex justify-between text-xs"><span>Tentatives FIV / ICSI</span><b className="num">{c.ald.used} / {c.ald.max}</b></div><Progress value={c.ald.used} max={c.ald.max} tone={c.ald.used >= 3 ? 'warn' : 'brand'} className="mt-1" /></div>
          <div><div className="flex justify-between text-xs"><span>Inséminations (IIU)</span><b className="num">{c.ald.iiuUsed} / {c.ald.iiuMax}</b></div><Progress value={c.ald.iiuUsed} max={c.ald.iiuMax} className="mt-1" /></div>
          <p className="text-[11px] text-muted">Une tentative FIV n'est décomptée qu'en cas de ponction suivie de transfert. Les TEC issus d'une même tentative ne consomment pas de quota.</p>
          <Link to="/admin/facturation"><Button className="w-full">Ouvrir la facturation</Button></Link>
        </div>
      </Card>
      <Card title="Coordonnées & assurance" className="lg:col-span-2">
        <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
          <Row k="NIR" v={<span className="num">{c.woman.nir ?? '2 •• •• •• ••• •••'}</span>} />
          <Row k="Caisse" v="CPAM du Rhône (691)" />
          <Row k="Complémentaire" v="MGEN" />
          <Row k="Médecin traitant" v="Dr Paul Girard" />
          <Row k="Consentement DMP" v="Oui" />
          <Row k="Portail patient" v="Activé" />
        </dl>
        <div className="mt-4"><ClipboardList size={14} className="mr-1 inline text-muted" /><span className="text-xs text-muted">Dossier : {coupleName(c)} · dernière modification aujourd'hui · {fmt(42)} entrées au journal d'audit</span></div>
      </Card>
    </div>
  );
}
