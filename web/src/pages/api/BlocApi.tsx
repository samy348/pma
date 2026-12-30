import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Syringe, Baby, ShieldCheck, CalendarClock } from 'lucide-react';
import { api, type ApiCycleRow, type ApiStraw, type ApiWitness } from '../../lib/api';
import { toCouple } from '../../lib/adapters';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { hhmm } from '../../lib/time';
import { Alert, Badge, Button, Card, Field, PageHeader, Tabs, Toggle, inputCls, cx } from '../../components/ui';
import { PatientBanner } from '../../components/patient';
import { ThawBadge } from './DecongelationApi';
import { PgtBadge, pgtNeedsAck } from '../../components/pgt';
import { WitnessDialog } from '../../components/WitnessDialog';

const CHECKS = [
  ['identite', 'Identité vérifiée (bracelet + déclaration de la patiente)'],
  ['jeune', 'À jeun depuis 6 heures'],
  ['consentements', 'Consentements signés présents au dossier'],
  ['declenchement', 'Heure du déclenchement confirmée (H+36)'],
  ['anesthesie', 'Visite pré-anesthésique validée'],
] as const;
type Check = (typeof CHECKS)[number][0];
const name = (c: ApiCycleRow) => `${c.dossier.woman.firstName} ${c.dossier.woman.lastName}`;

export default function BlocApi() {
  const [tab, setTab] = useState<'ponction' | 'transfert'>('ponction');
  return (
    <div className="space-y-4">
      <PageHeader title="Bloc : ponction & transfert" subtitle="Check-list de sécurité, identité contrôlée par témoin, traçabilité des embryons transférés"
        actions={<Tabs value={tab} onChange={setTab} items={[{ id: 'ponction', label: <span className="flex items-center gap-1"><Syringe size={13} />Ponction</span> }, { id: 'transfert', label: <span className="flex items-center gap-1"><Baby size={13} />Transfert</span> }]} />} />
      {tab === 'ponction' ? <Ponction /> : <Transfert />}
    </div>
  );
}

function CycleList({ rows, sel, onSel, empty, sub }: { rows: ApiCycleRow[]; sel?: string; onSel: (id: string) => void; empty: string; sub: (c: ApiCycleRow) => React.ReactNode }) {
  return (
    <Card title="Patientes" bodyClass="p-2">
      {rows.length === 0 && <p className="p-4 text-center text-xs text-muted">{empty}</p>}
      {rows.map((c) => (
        <button key={c.id} onClick={() => onSel(c.id)} className={cx('w-full rounded-md px-3 py-2 text-left', c.id === sel ? 'bg-brand-50 dark:bg-brand-900/40' : 'hover:bg-sunken')}>
          <div className="text-[13px] font-semibold">{name(c)}{c.dossier.partner && <span className="font-normal text-muted"> & {c.dossier.partner.firstName}</span>}</div>
          <div className="text-[11px] text-muted">{sub(c)}</div>
        </button>
      ))}
    </Card>
  );
}

// ───────── Ponction ─────────
function Ponction() {
  const { me } = useAuth();
  const { toast } = useApp();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const list = useAsync(() => api.get<ApiCycleRow[]>('/cycles?stage=DECLENCHEMENT'), []);
  const [selId, setSelId] = useState<string>();
  const c = list.data?.find((x) => x.id === selId) ?? list.data?.[0];
  const [checks, setChecks] = useState<Record<Check, boolean>>({ identite: false, jeune: false, consentements: false, declenchement: false, anesthesie: false });
  const [oocytes, setOocytes] = useState('');
  const [note, setNote] = useState('');
  const [witnessing, setWitnessing] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setChecks({ identite: false, jeune: false, consentements: false, declenchement: false, anesthesie: false }); setOocytes(''); setError(''); }, [c?.id]);
  const allChecked = Object.values(checks).every(Boolean);

  const submit = async (w: ApiWitness) => {
    setWitnessing(false); setError('');
    try {
      const r = await api.post<{ stage: string }>(`/cycles/${c!.id}/opu`, { oocytes: Number(oocytes), checklist: checks, witnessEventId: w.id, note: note || undefined });
      toast(r.stage === 'CULTURE' ? `Ponction enregistrée · ${oocytes} ovocytes transmis au laboratoire` : 'Ponction blanche enregistrée · cycle clos');
      setSelId(undefined); void list.reload();
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <CycleList rows={list.data ?? []} sel={c?.id} onSel={setSelId} empty="Aucune patiente déclenchée en attente de ponction."
        sub={(x) => <>{x.technique} · ponction {x.opuAt ? `${new Date(x.opuAt).toLocaleDateString('fr-FR')} ${hhmm(x.opuAt, tz)}` : '—'}</>} />
      {c ? (
        <div className="space-y-4">
          <PatientBanner c={toCouple({ ...c.dossier, currentCycle: c })} right={c.opuAt && <Badge tone="warn"><CalendarClock size={11} />Ponction prévue {hhmm(c.opuAt, tz)}</Badge>} />
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Check-list de sécurité du bloc" subtitle="Tous les points sont obligatoires">
              <div className="space-y-2.5">
                {CHECKS.map(([k, l]) => <Toggle key={k} checked={checks[k]} onChange={(v) => setChecks({ ...checks, [k]: v })} label={l} />)}
              </div>
              {!allChecked && <p className="mt-3 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Compléter la check-list avant de commencer.</p>}
            </Card>
            <Card title="Bilan de ponction">
              <div className="space-y-3">
                <Field label="Nombre d'ovocytes recueillis"><input id="opu-oocytes" type="number" min={0} max={80} className={cx(inputCls, 'num text-lg')} value={oocytes} onChange={(e) => setOocytes(e.target.value)} disabled={!allChecked} /></Field>
                <Field label="Observations (facultatif)"><input id="opu-note" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex. ponction facile, 14 follicules ponctionnés" /></Field>
                <Button variant="primary" className="w-full" icon={<ShieldCheck size={14} />} disabled={!allChecked || oocytes === ''} onClick={() => setWitnessing(true)}>Valider avec contrôle d'identité</Button>
                {oocytes === '0' && <p className="text-[11px] text-amber-700 dark:text-amber-300">Ponction blanche : le cycle sera clos.</p>}
                {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
              </div>
            </Card>
          </div>
        </div>
      ) : <Card><p className="py-10 text-center text-muted">{list.loading ? 'Chargement…' : 'Aucune ponction programmée.'}</p></Card>}
      {witnessing && c && <WitnessDialog step="Ponction · identité patiente" detail={`${name(c)} · ${oocytes} ovocytes`} expected={[c.dossier.number]} onClose={() => setWitnessing(false)} onVerified={submit} />}
    </div>
  );
}

// ───────── Transfert ─────────
function Transfert() {
  const { toast } = useApp();
  const list = useAsync(() => Promise.all([api.get<ApiCycleRow[]>('/cycles?stage=CULTURE,TRANSFERT'), api.get<ApiCycleRow[]>('/cycles?stage=BILAN')]).then(([a, b]) => [...a, ...b.filter((x) => x.technique === 'TEC')]), []);
  const [selId, setSelId] = useState<string>();
  const c = list.data?.find((x) => x.id === selId) ?? list.data?.[0];
  const tec = c?.technique === 'TEC';
  const thawed = useAsync(() => (c && tec ? api.get<ApiStraw[]>(`/straws?dossierId=${c.dossier.id}&status=DECONGELEE`) : Promise.resolve([] as ApiStraw[])), [c?.id]);
  const candidates = tec ? (thawed.data ?? []).filter((s) => s.thaw?.status !== 'ECHEC').map((s) => ({ id: s.id, label: `${s.code} · ${s.detail ?? ''}`, pgt: s.pgt, thaw: s.thaw, pending: s.thaw?.status === 'EN_COURS' })) : (c?.embryos ?? []).filter((e) => e.fate === 'TRANSFERT').map((e) => ({ id: e.label, label: `${e.label} · ${e.grade ?? ''} (J${e.day})`, pgt: null as ApiStraw['pgt'], thaw: null as ApiStraw['thaw'], pending: false }));
  const [chosen, setChosen] = useState<string[]>([]);
  const [catheter, setCatheter] = useState('Wallace souple');
  const [difficulty, setDifficulty] = useState<'FACILE' | 'DIFFICILE' | 'TRES_DIFFICILE'>('FACILE');
  const [justification, setJustification] = useState('');
  const [witnessing, setWitnessing] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ name: string; hcgDueAt: string } | null>(null);
  useEffect(() => { setChosen([]); setJustification(''); setError(''); setPgtAck(false); }, [c?.id]);
  const [pgtAck, setPgtAck] = useState(false);
  const pgtSpecial = candidates.filter((x) => chosen.includes(x.id) && pgtNeedsAck(x.pgt?.result));
  const needsJustification = chosen.length > 1 || pgtSpecial.length > 0;
  const ready = chosen.length > 0 && (!needsJustification || justification.trim().length >= 10) && (!pgtSpecial.length || pgtAck);

  const submit = async (w: ApiWitness) => {
    setWitnessing(false); setError('');
    try {
      const r = await api.post<{ hcgDueAt: string }>(`/cycles/${c!.id}/transfer`, { ...(tec ? { strawIds: chosen } : { embryoLabels: chosen }), catheter, difficulty, justification: justification || undefined, pgtAck: pgtAck || undefined, witnessEventId: w.id });
      toast('Transfert enregistré');
      setDone({ name: name(c!), hcgDueAt: r.hcgDueAt }); setSelId(undefined); void list.reload();
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <CycleList rows={list.data ?? []} sel={c?.id} onSel={(id) => { setSelId(id); setDone(null); }} empty="Aucun transfert à réaliser."
        sub={(x) => x.technique === 'TEC' ? 'TEC · embryon congelé' : `${x.technique} · ${x.embryos.filter((e) => e.fate === 'TRANSFERT').length} embryon(s) à transférer`} />
      <div className="space-y-4">
        {done && <Alert tone="good" title={`Transfert enregistré pour ${done.name}`}>Dosage de β-hCG conseillé le <b>{new Date(done.hcgDueAt).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b>. Le cycle apparaît dans le suivi β-hCG.</Alert>}
        {c ? (
          <>
            <PatientBanner c={toCouple({ ...c.dossier, currentCycle: c })} />
            <div className="grid gap-4 xl:grid-cols-2">
              <Card title={tec ? 'Paillette décongelée' : 'Embryon(s) à transférer'} subtitle={tec ? 'Embryon décongelé au poste de décongélation, survie évaluée' : 'Embryons marqués « transfert » par le laboratoire'}>
                {candidates.length === 0 ? (
                  <p className="text-sm text-muted">{tec ? <>Aucun embryon décongelé pour ce dossier. <Link to="/labo/decongelation" className="text-brand-600 underline">Ouvrir le poste de décongélation</Link></> : <>Aucun embryon marqué pour le transfert. <Link to="/labo/embryologie" className="text-brand-600 underline">Ouvrir le laboratoire</Link></>}</p>
                ) : (
                  <div className="space-y-1.5">
                    {candidates.map((x) => (
                      <label key={x.id} className={cx('flex items-center gap-2 rounded border px-3 py-2 text-[13px]', x.pending ? 'cursor-not-allowed opacity-70' : 'cursor-pointer', chosen.includes(x.id) ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30' : 'border-line')}>
                        <input type="checkbox" className="h-4 w-4 accent-brand-600" disabled={x.pending} checked={chosen.includes(x.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, x.id] : chosen.filter((y) => y !== x.id))} />{x.label}
                        <span className="ml-auto flex items-center gap-1">{x.thaw && <ThawBadge t={x.thaw} />}{x.pgt && <PgtBadge pgt={x.pgt} />}</span>
                      </label>
                    ))}
                  </div>
                )}
                {pgtSpecial.length > 0 && (
                  <label className="mt-3 flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-[12px] dark:border-amber-800 dark:bg-amber-950/30">
                    <input type="checkbox" checked={pgtAck} onChange={(e) => setPgtAck(e.target.checked)} className="mt-0.5" />
                    <span>Résultat PGT {pgtSpecial.map((x) => x.pgt?.result === 'MOSAIQUE' ? 'mosaïque' : 'non concluant').join(', ')} : le couple a été informé et accepte le transfert. Justification écrite ci-dessous.</span>
                  </label>
                )}
                {needsJustification && (
                  <Field label={chosen.length > 1 ? 'Justification du transfert de plusieurs embryons (obligatoire)' : 'Justification (obligatoire)'}><textarea id="tr-just" className={cx(inputCls, 'mt-3 h-16 py-2')} value={justification} onChange={(e) => setJustification(e.target.value)} placeholder="ex. 3ᵉ échec, âge 41 ans, décision RCP du…" /></Field>
                )}
              </Card>
              <Card title="Geste">
                <div className="space-y-3">
                  <Field label="Cathéter"><select id="tr-cath" className={inputCls} value={catheter} onChange={(e) => setCatheter(e.target.value)}><option>Wallace souple</option><option>Guardia Access</option><option>Frydman</option></select></Field>
                  <Field label="Difficulté" group><Tabs value={difficulty} onChange={setDifficulty} items={[{ id: 'FACILE', label: 'Facile' }, { id: 'DIFFICILE', label: 'Difficile' }, { id: 'TRES_DIFFICILE', label: 'Très difficile' }]} /></Field>
                  <Button variant="primary" className="w-full" icon={<ShieldCheck size={14} />} disabled={!ready} onClick={() => setWitnessing(true)}>Valider avec contrôle d'identité</Button>
                  {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
                </div>
              </Card>
            </div>
          </>
        ) : !done && <Card><p className="py-10 text-center text-muted">{list.loading ? 'Chargement…' : 'Aucun transfert à réaliser.'}</p></Card>}
      </div>
      {witnessing && c && <WitnessDialog step="Transfert · identité patiente" detail={`${name(c)} · ${chosen.length} embryon(s)`} expected={[c.dossier.number]} onClose={() => setWitnessing(false)} onVerified={submit} />}
    </div>
  );
}
