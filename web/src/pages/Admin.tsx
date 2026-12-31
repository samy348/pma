import { useState } from 'react';
import { Download, FileSignature, Send, ShieldAlert, Plus, CreditCard, Syringe, CalendarDays, MessageCircle, FileText, Bell } from 'lucide-react';
import { useApp } from '../lib/store';
import { billingLines, coupleName, pregnancyByAge, quality, qualityMonths, vigilances, type Vigilance } from '../data/mock';
import { fmt } from '../lib/clinical';
import { Alert, Badge, Button, Card, Field, Metric, Modal, PageHeader, Progress, Stat, Table, Td, Tabs, inputCls, cx } from '../components/ui';
import { GroupedBars, LineChart } from '../components/charts';

// ===================== CONSENTEMENTS & DEVENIR =====================
const CHOICES = ['Maintien du projet parental', 'Accueil par un autre couple', 'Don à la recherche', 'Arrêt de la conservation'];
export function Consents() {
  const { couples, consents, setConsent, toast } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const [choice, setChoice] = useState(CHOICES[0]);
  const cur = consents.find((c) => c.coupleId === open);
  const cc = couples.find((c) => c.id === open);
  return (
    <div className="space-y-4">
      <PageHeader title="Consentements & devenir des embryons" subtitle="Relance annuelle obligatoire des couples ayant des embryons conservés (art. L2141-4 CSP)"
        actions={<Button variant="primary" icon={<Send size={15} />} onClick={() => { consents.filter((c) => c.status === 'échu' || c.status === 'à relancer').forEach((c) => setConsent(c.coupleId, { status: 'envoyé' })); toast('Relances envoyées par portail + courrier recommandé électronique'); }}>Relancer tous les échus</Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(['échu', 'à relancer', 'envoyé', 'signé'] as const).map((s) => <Metric key={s} label={s[0].toUpperCase() + s.slice(1)} value={consents.filter((c) => c.status === s).length} tone={s === 'échu' ? 'bad' : s === 'à relancer' ? 'warn' : s === 'signé' ? 'good' : undefined} />)}
      </div>
      <Card title="Registre de conservation" bodyClass="p-0">
        <Table head={['Couple', 'Embryons', 'Congelés depuis', 'Échéance', 'Statut', 'Choix exprimé', '']}>
          {consents.map((c) => { const x = couples.find((y) => y.id === c.coupleId)!; return (
            <tr key={c.coupleId}><Td className="font-semibold">{coupleName(x)}</Td><Td className="num">{c.embryos}</Td><Td className="num">{c.frozenSince}</Td><Td className="num">{c.due}</Td>
              <Td><Badge tone={c.status === 'échu' ? 'bad' : c.status === 'à relancer' ? 'warn' : c.status === 'signé' ? 'good' : 'info'}>{c.status}</Badge></Td><Td className="text-muted">{c.choice ?? '—'}</Td>
              <Td><Button size="sm" icon={<FileSignature size={13} />} onClick={() => setOpen(c.coupleId)}>Recueillir</Button></Td></tr>
          ); })}
        </Table>
      </Card>
      <Modal open={!!cur} onClose={() => setOpen(null)} title="Attestation de consentement conjoint · Cerfa n° 15722*02" width="max-w-xl"
        footer={<><Button variant="ghost" onClick={() => setOpen(null)}>Annuler</Button><Button variant="primary" onClick={() => { setConsent(open!, { status: 'signé', choice }); setOpen(null); toast('Consentement signé électroniquement par les deux membres du couple'); }}>Signature électronique (2 signataires)</Button></>}>
        {cc && cur && <>
          <p className="text-[13px]">{coupleName(cc)} · <span className="num">{cur.embryos}</span> embryon(s) conservé(s) depuis le {cur.frozenSince}.</p>
          <div className="mt-3 space-y-2">
            {CHOICES.map((o) => <label key={o} className={cx('flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-[13px]', choice === o ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30' : 'border-line')}><input type="radio" checked={choice === o} onChange={() => setChoice(o)} className="accent-brand-600" />{o}</label>)}
          </div>
          {choice !== CHOICES[0] && <p className="mt-3 rounded bg-amber-50 p-2 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">Ce choix doit être confirmé par écrit après un délai de réflexion de 3 mois.</p>}
        </>}
      </Modal>
    </div>
  );
}

// ===================== AMP-VIGILANCE =====================
export function VigilancePage() {
  const { couples, toast } = useApp();
  const [items, setItems] = useState<Vigilance[]>(vigilances);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ type: 'HSO sévère', severity: 'grave' as Vigilance['severity'], summary: '' });
  return (
    <div className="space-y-4">
      <PageHeader title="AMP-vigilance · événements indésirables" subtitle="Déclaration à l'ABM et à l'ARS (art. R2142-41 et s. CSP)" actions={<Button variant="danger" icon={<Plus size={15} />} onClick={() => setOpen(true)}>Déclarer un événement</Button>} />
      <Alert tone="warn" title="Obligation de transmission sous 48 h">Tout événement indésirable grave (menace vitale, hospitalisation non programmée) doit faire l'objet d'une déclaration initiale télétransmise. Délai moyen du centre : 14 h.</Alert>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Signalements 2025" value={items.length + 4} /><Metric label="HSO sévère" value="0,24" unit="%" tone="good" /><Metric label="Incidents cryo" value="1" /><Metric label="Délai moyen ARS" value="14" unit="h" tone="good" />
      </div>
      <Card title="Déclarations" bodyClass="p-0">
        <Table head={['N°', 'Date', 'Type', 'Gravité', 'Patiente', 'Résumé', 'Statut']}>
          {items.map((v) => { const c = couples.find((x) => x.id === v.coupleId); return (
            <tr key={v.id}><Td className="num">{v.id}</Td><Td className="num">{v.date}</Td><Td className="font-medium">{v.type}</Td><Td><Badge tone={v.severity === 'grave' ? 'bad' : v.severity === 'modéré' ? 'warn' : 'neutral'}>{v.severity}</Badge></Td><Td>{c ? `${c.woman.first[0]}. ${c.woman.last}` : '—'}</Td><Td className="max-w-xs text-muted">{v.summary}</Td><Td><Badge tone={v.status === 'clos' ? 'good' : 'info'}>{v.status}</Badge></Td></tr>
          ); })}
        </Table>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title={<span className="flex items-center gap-2"><ShieldAlert size={16} />Déclaration initiale (volet 1)</span>}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Brouillon</Button><Button variant="danger" disabled={f.summary.length < 10} onClick={() => { setItems([{ id: `AMPA-2025-${String(items.length + 8).padStart(3, '0')}`, date: new Date().toLocaleDateString('fr-FR'), type: f.type, severity: f.severity, summary: f.summary, status: 'transmis ARS' }, ...items]); setOpen(false); toast('Déclaration télétransmise à l\'ABM / ARS · récépissé reçu'); }}>Télétransmettre</Button></>}>
        <div className="space-y-3">
          <Field label="Type d'événement"><select className={inputCls} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{['HSO sévère', 'Complication de ponction', 'Incident cuve LN2', 'Erreur d\'attribution', 'Perte de gamètes / embryons'].map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Gravité" group><Tabs value={f.severity} onChange={(v) => setF({ ...f, severity: v })} items={[{ id: 'grave', label: 'Grave' }, { id: 'modéré', label: 'Modéré' }, { id: 'mineur', label: 'Mineur' }]} /></Field>
          <Field label="Description"><textarea className={cx(inputCls, 'h-24 py-2')} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} placeholder="Circonstances, prise en charge, conséquences…" /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ===================== REGISTRE ABM =====================
export function Registry() {
  const { toast } = useApp();
  return (
    <div className="space-y-4">
      <PageHeader title="Registre & qualité · Agence de la biomédecine" subtitle="Indicateurs d'activité et de résultats · export annuel du registre national"
        actions={<Button variant="primary" icon={<Download size={15} />} onClick={() => toast('Fichier d\'export ABM généré (format registre national)')}>Générer l'export ABM</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Tentatives 2025" value="1 248" hint="↑ 6 % vs 2024" tone="good" />
        <Stat label="Grossesse clinique / transfert" value="42,3" unit="%" hint="National 33,8 %" tone="good" />
        <Stat label="Taux de naissance / ponction" value="31,8" unit="%" />
        <Stat label="Grossesses multiples" value="3,1" unit="%" hint="Objectif < 8 %" tone="good" />
        <Stat label="Survie post-décongélation" value="97" unit="%" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Grossesse clinique par tranche d'âge" subtitle="Centre vs moyenne nationale · 12 derniers mois">
          <GroupedBars data={pregnancyByAge.map((p) => ({ label: p.band, a: p.centre, b: p.national }))} />
          <div className="mt-1 flex gap-4 text-[11px] text-muted"><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-brand-600" />Centre</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#f5b5a3]" />National</span></div>
        </Card>
        <Card title="KPI laboratoire (consensus de Vienne)">
          <LineChart labels={qualityMonths} min={0} max={100} unit="%" area series={[{ name: 'Fécondation ICSI', color: '#0d5c75', values: quality.fecondation }, { name: 'Blastulation', color: '#7c3aed', values: quality.blastulation }, { name: 'Grossesse clinique', color: '#ec6a4c', values: quality.grossesse }]} />
        </Card>
      </div>
      <Card title="Activité par technique" bodyClass="p-0">
        <Table head={['Technique', 'Tentatives', 'Transferts', 'Grossesses', 'Taux / transfert', 'Objectif']}>
          {[['ICSI', 612, 498, 214], ['FIV', 238, 196, 81], ['TEC', 342, 342, 132], ['IIU', 410, 410, 52], ['Don d\'ovocytes', 46, 41, 21]].map(([t, a, tr, g]) => (
            <tr key={t as string}><Td className="font-semibold">{t}</Td><Td className="num">{a}</Td><Td className="num">{tr}</Td><Td className="num">{g}</Td><Td className="num font-bold">{fmt(((g as number) / (tr as number)) * 100, 1)} %</Td><Td><Progress value={((g as number) / (tr as number)) * 100} max={60} className="w-28" /></Td></tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

// ===================== FACTURATION =====================
export function Billing() {
  const { couples, toast } = useApp();
  const [sel, setSel] = useState('AMP-24-0942');
  const c = couples.find((x) => x.id === sel)!;
  const [lines, setLines] = useState(billingLines);
  const total = lines.reduce((a, l) => a + l.base, 0);
  return (
    <div className="space-y-4">
      <PageHeader title="Facturation & quotas ALD 31" subtitle="Cotation CCAM, télétransmission SESAM-Vitale, suivi des droits par projet parental"
        actions={<select className={cx(inputCls, 'w-64')} value={sel} onChange={(e) => setSel(e.target.value)} aria-label="Dossier">{couples.map((x) => <option key={x.id} value={x.id}>{coupleName(x)}</option>)}</select>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Droits Assurance Maladie" subtitle={`ALD 31 · validité ${c.ald.validTo}`}>
          <div className="space-y-4">
            <div><div className="flex justify-between text-xs"><span>Tentatives FIV / ICSI</span><b className="num">{c.ald.used} / {c.ald.max}</b></div><Progress value={c.ald.used} max={c.ald.max} tone={c.ald.used >= 3 ? 'warn' : 'brand'} className="mt-1" /></div>
            <div><div className="flex justify-between text-xs"><span>Inséminations</span><b className="num">{c.ald.iiuUsed} / {c.ald.iiuMax}</b></div><Progress value={c.ald.iiuUsed} max={c.ald.iiuMax} className="mt-1" /></div>
            <div className="rounded-md bg-sunken p-2.5 text-xs"><b>TEC :</b> hors quota principal (rattachés à la tentative d'origine).</div>
            {c.woman.age >= 43 && <Alert tone="bad" title="Âge ≥ 43 ans : prise en charge non accordée" />}
          </div>
        </Card>
        <Card title="Actes de la tentative" className="lg:col-span-2" actions={<Button size="sm" icon={<CreditCard size={13} />}>Lire carte Vitale</Button>} bodyClass="p-0">
          <Table head={['Date', 'CCAM', 'Libellé', 'Base', 'Part CPAM', 'Reste', 'Statut']}>
            {lines.map((l, i) => (
              <tr key={i}><Td className="num">{l.date}</Td><Td className="num font-semibold">{l.ccam}</Td><Td>{l.label}</Td><Td className="num">{fmt(l.base, 2)} €</Td><Td className="num">{fmt(l.base, 2)} €</Td><Td className="num">0,00 €</Td>
                <Td>{l.status === 'Validé' ? <Badge tone="good">Validé</Badge> : <Button size="sm" onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, status: 'Validé' } : x)))}>Valider</Button>}</Td></tr>
            ))}
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
            <span className="text-[13px]">Total : <b className="num">{fmt(total, 2)} €</b> · pris en charge à 100 %</span>
            <Button variant="primary" disabled={lines.some((l) => l.status !== 'Validé')} onClick={() => toast('Feuille de soins électronique télétransmise (FSE)')}>Télétransmettre la FSE</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ===================== PORTAIL PATIENT (aperçu mobile) =====================
export function Portal() {
  const { getCouple, toast } = useApp();
  const c = getCouple('AMP-24-0318')!;
  const [done, setDone] = useState<number[]>([0]);
  const inj = [{ t: '20:00', d: 'Gonal-F', dose: '200 UI', icon: <Syringe size={15} /> }, { t: '08:00', d: 'Fyremadel', dose: '0,25 mg', icon: <Syringe size={15} /> }, { t: '22:00', d: 'Ovitrelle (déclenchement)', dose: '250 µg', icon: <Bell size={15} /> }];
  return (
    <div className="space-y-4">
      <PageHeader title="Aperçu du portail patient" subtitle="Ce que voit la patiente sur son téléphone : calendrier d'injections, résultats, messages, documents" />
      <div className="flex flex-wrap justify-center gap-8">
        <div className="w-[340px] rounded-[2.2rem] border-[10px] border-slate-900 bg-canvas shadow-modal">
          <div className="max-h-[680px] overflow-y-auto rounded-[1.6rem]">
            <div className="bg-gradient-to-br from-brand-600 to-brand-800 px-5 pb-6 pt-8 text-white">
              <div className="text-xs opacity-80">Bonjour</div><div className="text-xl font-bold">{c.woman.first} 👋</div>
              <div className="mt-3 rounded-lg bg-white/15 p-3 text-xs"><div className="opacity-80">Votre parcours</div><div className="mt-0.5 font-semibold">Stimulation · jour 9</div><div className="mt-2 h-1.5 rounded bg-white/20"><div className="h-full w-2/5 rounded bg-white" /></div></div>
            </div>
            <div className="space-y-3 p-4">
              <div className="rounded-lg border border-coral-400 bg-coral-50 p-3 text-xs dark:bg-coral-500/10"><b className="text-coral-600">Ce soir 22:00 · déclenchement</b><p className="mt-0.5 text-muted">Injection d'Ovitrelle. Ponction prévue après-demain à 10:00 — à jeun.</p></div>
              <div className="text-xs font-bold">Mes injections du jour</div>
              {inj.map((x, i) => (
                <button key={i} onClick={() => { setDone(done.includes(i) ? done.filter((d) => d !== i) : [...done, i]); if (!done.includes(i)) toast('Injection confirmée · merci !'); }} className={cx('flex w-full items-center gap-3 rounded-lg border p-3 text-left', done.includes(i) ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30' : 'border-line bg-panel')}>
                  <span className="rounded-full bg-brand-50 p-2 text-brand-600 dark:bg-brand-900/40">{x.icon}</span>
                  <span className="flex-1"><span className="block text-[13px] font-semibold">{x.d}</span><span className="num text-[11px] text-muted">{x.t} · {x.dose}</span></span>
                  <span className={cx('h-5 w-5 rounded-full border-2', done.includes(i) ? 'border-emerald-500 bg-emerald-500' : 'border-line')} />
                </button>
              ))}
              <div className="grid grid-cols-4 gap-2 pt-2 text-center text-[10px] text-muted">
                {[[<CalendarDays key="a" size={17} />, 'Agenda'], [<FileText key="b" size={17} />, 'Résultats'], [<MessageCircle key="c" size={17} />, 'Messages'], [<FileSignature key="d" size={17} />, 'Documents']].map(([i, l]) => <div key={l as string} className="flex flex-col items-center gap-1 rounded-lg border border-line bg-panel py-2">{i}{l}</div>)}
              </div>
            </div>
          </div>
        </div>
        <Card title="Fonctions du portail" className="max-w-sm self-start">
          <ul className="list-disc space-y-1.5 pl-5 text-[13px]">
            <li>Calendrier d'injections synchronisé avec les ordonnances</li>
            <li>Rappels push / SMS et confirmation d'observance</li>
            <li>Résultats publiés après validation médicale</li>
            <li>Messagerie sécurisée avec l'équipe (photo jointe)</li>
            <li>Signature électronique des consentements</li>
            <li>Vidéos tutoriels d'injection, téléconsultation</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

// ===================== RAPPELS (démonstration) =====================
export function RappelsDemo() {
  const rows = [
    { when: 'Veille · 18:00', who: 'Fabienne Charles', kind: 'Rendez-vous', ch: 'WhatsApp', text: 'Nou raple w randevou ou (ponksyon) demen a 08:00. Vini san manje.' },
    { when: "Aujourd'hui · 19:00", who: 'Marie-Ange Pierre', kind: 'Injection', ch: 'SMS', text: 'Pa bliye piki 225 UI ou a 20:00.' },
    { when: "Aujourd'hui · 21:30", who: 'Fabienne Charles', kind: 'Déclenchement', ch: 'WhatsApp', text: 'Piki deklanchman (Ovitrelle) jodi a a 22:30 jis.' },
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Rappels SMS & WhatsApp" subtitle="Rendez-vous, injections, déclenchement et β-hCG : générés automatiquement depuis l'agenda et les cycles" />
      <Alert tone="info" title="Version de démonstration">Avec le serveur, les rappels partent réellement par SMS ou WhatsApp (passerelle Twilio).</Alert>
      <Card title="À venir" bodyClass="p-0">
        <Table head={['Envoi', 'Personne', 'Rappel', 'Canal', 'Message']}>
          {rows.map((r) => <tr key={r.text}><Td className="num">{r.when}</Td><Td>{r.who}</Td><Td>{r.kind}</Td><Td><Badge tone={r.ch === 'SMS' ? 'info' : 'good'}>{r.ch}</Badge></Td><Td className="text-[12px]">{r.text}</Td></tr>)}
        </Table>
      </Card>
    </div>
  );
}
