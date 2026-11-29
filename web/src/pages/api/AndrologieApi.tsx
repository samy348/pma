import { useEffect, useState } from 'react';
import { FlaskConical, ShieldCheck } from 'lucide-react';
import { api, type ApiDossier, type ApiSpermAnalysis, type ApiWitness } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useApp } from '../../lib/store';
import { Alert, Badge, Button, Card, Field, PageHeader, Table, Td, inputCls, cx } from '../../components/ui';
import { WitnessDialog } from '../../components/WitnessDialog';

const fmtD = (iso: string) => new Date(iso).toLocaleDateString('fr-FR');
const FIELDS = [
  { k: 'volumeMl', label: 'Volume', unit: 'mL', ref: 1.4 },
  { k: 'concentration', label: 'Concentration', unit: 'M/mL', ref: 16 },
  { k: 'progressivePct', label: 'Mobilité progressive (a+b)', unit: '%', ref: 30 },
  { k: 'totalMotilityPct', label: 'Mobilité totale', unit: '%', ref: 42 },
  { k: 'normalFormsPct', label: 'Formes typiques', unit: '%', ref: 4 },
  { k: 'vitalityPct', label: 'Vitalité', unit: '%', ref: 54 },
] as const;
type FieldKey = (typeof FIELDS)[number]['k'];

export default function AndrologieApi() {
  const { toast } = useApp();
  const list = useAsync(() => api.get<ApiSpermAnalysis[]>('/sperm-analyses'), []);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<ApiDossier[]>([]);
  const [dossier, setDossier] = useState<ApiDossier | null>(null);
  const [v, setV] = useState<Record<FieldKey | 'abstinenceDays' | 'tmsMillions', string>>({ volumeMl: '', concentration: '', progressivePct: '', totalMotilityPct: '', normalFormsPct: '', vitalityPct: '', abstinenceDays: '3', tmsMillions: '' });
  const [prep, setPrep] = useState('Gradient de densité 45/90 %');
  const [witnessing, setWitnessing] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ApiSpermAnalysis | null>(null);
  useEffect(() => {
    if (dossier) return;
    const timer = setTimeout(() => { api.get<ApiDossier[]>(`/dossiers${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => setResults(r.filter((d) => d.partner?.sex === 'M').slice(0, 6))).catch(() => setResults([])); }, 200);
    return () => clearTimeout(timer);
  }, [q, dossier]);
  const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')));
  const total = num(v.volumeMl) != null && num(v.concentration) != null ? Math.round(num(v.volumeMl)! * num(v.concentration)! * 10) / 10 : null;
  const ready = dossier?.partner && v.volumeMl && v.concentration && v.progressivePct;

  const save = async (w: ApiWitness) => {
    setWitnessing(false); setError('');
    try {
      const r = await api.post<ApiSpermAnalysis>(`/dossiers/${dossier!.id}/sperm-analyses`, {
        patientId: dossier!.partner!.id, collectedAt: new Date(), abstinenceDays: num(v.abstinenceDays), volumeMl: num(v.volumeMl), concentration: num(v.concentration),
        progressivePct: num(v.progressivePct), totalMotilityPct: num(v.totalMotilityPct), normalFormsPct: num(v.normalFormsPct), vitalityPct: num(v.vitalityPct),
        tmsMillions: num(v.tmsMillions), preparation: prep || undefined, witnessEventId: w.id,
      });
      setResult(r); toast('Spermogramme validé'); void list.reload();
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Andrologie · spermogramme" subtitle="Valeurs comparées aux seuils de référence OMS 2021, test de migration-survie (TMS), identité de l’échantillon contrôlée par témoin" />
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card title={<span className="flex items-center gap-2"><FlaskConical size={15} />Nouveau spermogramme</span>}>
          <div className="space-y-3">
            <Field label="Dossier (conjoint)">
              {dossier ? (
                <div className="flex items-center justify-between rounded border border-brand-300 bg-brand-50 px-3 py-1.5 text-[13px] dark:bg-brand-900/30"><span><b>{dossier.partner?.firstName} {dossier.partner?.lastName}</b> · conjoint de {dossier.woman.firstName} {dossier.woman.lastName} <span className="num text-xs text-muted">{dossier.number}</span></span><Button size="sm" variant="ghost" onClick={() => { setDossier(null); setResult(null); }}>Changer</Button></div>
              ) : (
                <div><input id="sp-dossier" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou n° de dossier…" />
                  <ul className="mt-1 rounded border border-line">{results.map((d) => <li key={d.id}><button className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-sunken" onClick={() => setDossier(d)}>{d.partner?.firstName} {d.partner?.lastName} <span className="text-muted">({d.woman.firstName} {d.woman.lastName})</span> <span className="num text-[11px] text-muted">{d.number}</span></button></li>)}</ul></div>
              )}
            </Field>
            {dossier && !dossier.partner && <Alert tone="warn" title="Ce dossier n’a pas de conjoint">Pour un don de sperme, enregistrer l’analyse dans le dossier du donneur.</Alert>}
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Abstinence (jours)"><input id="sp-abst" type="number" min={0} className={cx(inputCls, 'num')} value={v.abstinenceDays} onChange={(e) => setV({ ...v, abstinenceDays: e.target.value })} /></Field>
              {FIELDS.map((x) => {
                const val = num(v[x.k]);
                const low = val != null && val < x.ref;
                return <Field key={x.k} label={`${x.label} (${x.unit})`} hint={`Réf. OMS ≥ ${x.ref}`}><input id={`sp-${x.k}`} inputMode="decimal" className={cx(inputCls, 'num', low && 'border-rose-400 text-rose-700 dark:text-rose-300')} value={v[x.k]} onChange={(e) => setV({ ...v, [x.k]: e.target.value })} /></Field>;
              })}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-md bg-sunken px-3 py-2 text-[13px]"><div className="text-[11px] text-muted">Numération totale (réf. ≥ 39 M)</div><b className={cx('num', total != null && total < 39 && 'text-rose-600')}>{total != null ? `${total.toLocaleString('fr-FR')} M` : '—'}</b></div>
              <Field label="TMS après préparation (M)"><input id="sp-tms" inputMode="decimal" className={cx(inputCls, 'num')} value={v.tmsMillions} onChange={(e) => setV({ ...v, tmsMillions: e.target.value })} /></Field>
              <Field label="Préparation"><input id="sp-prep" className={inputCls} value={prep} onChange={(e) => setPrep(e.target.value)} /></Field>
            </div>
            <Button variant="primary" icon={<ShieldCheck size={14} />} disabled={!ready} onClick={() => setWitnessing(true)}>Valider avec contrôle d’identité de l’échantillon</Button>
            {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
          </div>
        </Card>
        <div className="space-y-4">
          {result ? (
            <Card title="Résultat">
              <div className="text-[15px] font-semibold">{result.conclusion}</div>
              <div className="mt-2 flex flex-wrap gap-1">{result.flags.length ? result.flags.map((f) => <Badge key={f} tone="bad">{f} sous la référence</Badge>) : <Badge tone="good">Tous les paramètres dans les normes</Badge>}</div>
              <dl className="mt-3 space-y-1 text-[13px]">
                <div className="flex justify-between"><dt className="text-muted">Numération totale</dt><dd className="num">{result.totalCount.toLocaleString('fr-FR')} M</dd></div>
                {result.orientation && <div className="flex justify-between gap-2"><dt className="text-muted">Orientation (TMS)</dt><dd className="text-right font-semibold">{result.orientation}</dd></div>}
              </dl>
              <p className="mt-3 text-[11px] text-muted">Orientation indicative, à interpréter avec le bilan féminin et la décision médicale.</p>
            </Card>
          ) : <Card title="Résultat"><p className="text-sm text-muted">La conclusion et l’orientation s’affichent après validation.</p></Card>}
        </div>
      </div>
      <Card title="Spermogrammes récents" bodyClass="p-0">
        <Table head={['Date', 'Patient', 'Dossier', 'Volume', 'Concentration', 'Progressifs', 'Formes typ.', 'TMS', 'Conclusion']}>
          {(list.data ?? []).map((a) => (
            <tr key={a.id}>
              <Td className="num">{fmtD(a.collectedAt)}</Td><Td>{a.patient?.firstName} {a.patient?.lastName}</Td><Td className="num text-xs">{a.dossier?.number}</Td>
              <Td className={cx('num', a.flags.includes('volume') && 'font-bold text-rose-600')}>{Number(a.volumeMl)} mL</Td>
              <Td className={cx('num', a.flags.includes('concentration') && 'font-bold text-rose-600')}>{Number(a.concentration)} M/mL</Td>
              <Td className={cx('num', a.flags.includes('mobilité') && 'font-bold text-rose-600')}>{a.progressivePct} %</Td>
              <Td className={cx('num', a.flags.includes('morphologie') && 'font-bold text-rose-600')}>{a.normalFormsPct ?? '—'}{a.normalFormsPct != null && ' %'}</Td>
              <Td className="num">{a.tmsMillions ? `${Number(a.tmsMillions)} M` : '—'}</Td>
              <Td className="text-xs">{a.conclusion}</Td>
            </tr>
          ))}
          {!list.loading && (list.data ?? []).length === 0 && <tr><Td className="py-8 text-center text-muted">Aucun spermogramme.</Td></tr>}
        </Table>
      </Card>
      {witnessing && dossier && <WitnessDialog step="Spermogramme · identité de l’échantillon" detail={`${dossier.partner?.firstName} ${dossier.partner?.lastName} · ${dossier.number}`} expected={[dossier.number]} onClose={() => setWitnessing(false)} onVerified={save} />}
    </div>
  );
}
