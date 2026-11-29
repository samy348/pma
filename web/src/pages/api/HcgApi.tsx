import { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { api, type ApiCycleFull, type ApiCycleRow } from '../../lib/api';
import { toCouple } from '../../lib/adapters';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { fmt } from '../../lib/clinical';
import { Alert, Badge, Button, Card, Field, Metric, PageHeader, inputCls, cx } from '../../components/ui';
import { PatientBanner } from '../../components/patient';
import { HcgChart } from '../../components/charts';

const toneMap = { favorable: 'good', surveiller: 'warn', défavorable: 'bad', neutre: 'info' } as const;
const OUTCOMES = [
  { id: 'GROSSESSE_EVOLUTIVE', label: 'Grossesse évolutive', variant: 'primary' as const },
  { id: 'NEGATIF', label: 'Négatif', variant: 'outline' as const },
  { id: 'FAUSSE_COUCHE', label: 'Fausse couche précoce', variant: 'outline' as const },
  { id: 'GEU', label: 'Grossesse extra-utérine', variant: 'outline' as const },
];

export default function HcgApi() {
  const { me } = useAuth();
  const { toast } = useApp();
  const list = useAsync(() => api.get<ApiCycleRow[]>('/cycles?stage=ATTENTE_HCG,GROSSESSE'), []);
  const [selId, setSelId] = useState<string>();
  const cycleId = selId ?? list.data?.[0]?.id;
  const cy = useAsync(() => (cycleId ? api.get<ApiCycleFull>(`/cycles/${cycleId}`) : Promise.resolve(null)), [cycleId]);
  const c = cy.data;
  const [value, setValue] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  useEffect(() => setValue(''), [cycleId]);
  const isMd = me?.role === 'MEDECIN' || me?.role === 'ADMIN';
  const points = (c?.hcg ?? []).map((h) => ({ day: c?.transferAt ? `J+${Math.round((new Date(h.takenAt).getTime() - new Date(c.transferAt).getTime()) / 86_400_000)}` : new Date(h.takenAt).toLocaleDateString('fr-FR'), value: Number(h.value) }));

  const close = async (outcome: string) => {
    try { await api.post(`/cycles/${c!.id}/close`, { outcome }); toast(outcome === 'GROSSESSE_EVOLUTIVE' ? 'Grossesse évolutive enregistrée · suivi poursuivi' : 'Issue enregistrée · cycle clos'); void list.reload(); void cy.reload(); }
    catch (e) { toast((e as Error).message, 'bad'); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Suivi β-hCG" subtitle="Dosages après transfert, temps de doublement calculé par le serveur, issue du cycle" />
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <Card title="Après transfert" bodyClass="p-2">
          {(list.data ?? []).length === 0 && <p className="p-4 text-center text-xs text-muted">{list.loading ? 'Chargement…' : 'Aucun cycle en attente.'}</p>}
          {(list.data ?? []).map((x) => (
            <button key={x.id} onClick={() => setSelId(x.id)} className={cx('w-full rounded-md px-3 py-2 text-left', x.id === cycleId ? 'bg-brand-50 dark:bg-brand-900/40' : 'hover:bg-sunken')}>
              <div className="flex items-center justify-between gap-1"><span className="text-[13px] font-semibold">{x.dossier.woman.firstName} {x.dossier.woman.lastName}</span>{x.stage === 'GROSSESSE' && <Badge tone="good">Grossesse</Badge>}</div>
              <div className="text-[11px] text-muted">{x.technique} · {x.hcg[0] ? `dernier dosage ${fmt(Number(x.hcg[0].value))} UI/L` : 'pas encore de dosage'}</div>
            </button>
          ))}
        </Card>
        {c ? (
          <div className="space-y-4">
            <PatientBanner c={toCouple({ ...c.dossier, currentCycle: c })} compact />
            <Alert tone={toneMap[c.hcgVerdict.tone as keyof typeof toneMap] ?? 'info'} title={c.hcgVerdict.label}>
              {c.hcgVerdict.doublingH ? `Temps de doublement : ${c.hcgVerdict.doublingH} h (attendu < 48–72 h). ` : ''}
              {c.hcgDueAt && !c.hcg.length ? `Premier dosage conseillé le ${new Date(c.hcgDueAt).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}.` : ''}
            </Alert>
            <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
              <Card title="Cinétique (échelle logarithmique)">
                {points.length ? <HcgChart points={points} /> : <p className="py-10 text-center text-muted">Aucun dosage saisi.</p>}
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Metric label="Transfert" value={c.transferAt ? new Date(c.transferAt).toLocaleDateString('fr-FR') : '—'} />
                  <Metric label="Embryons transférés" value={c.embryosTransferred ?? '—'} />
                  <Metric label="Dosages" value={c.hcg.length} />
                  <Metric label="Dernier" value={points.length ? fmt(points[points.length - 1].value) : '—'} unit="UI/L" />
                </div>
              </Card>
              <div className="space-y-4">
                <Card title="Nouveau dosage">
                  <form className="space-y-2" onSubmit={async (e) => {
                    e.preventDefault();
                    try { await api.post(`/cycles/${c.id}/hcg`, { value: Number(value.replace(',', '.')), takenAt: new Date(`${date}T08:00:00`) }); toast('Dosage enregistré · cinétique recalculée'); setValue(''); void cy.reload(); void list.reload(); }
                    catch (err) { toast((err as Error).message, 'bad'); }
                  }}>
                    <Field label="Date du prélèvement"><input id="hcg-date" type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
                    <Field label="β-hCG (UI/L)"><input id="hcg-value" inputMode="decimal" className={cx(inputCls, 'num')} value={value} onChange={(e) => setValue(e.target.value)} /></Field>
                    <Button type="submit" variant="primary" className="w-full" disabled={!value}>Ajouter</Button>
                  </form>
                </Card>
                <Card title={<span className="flex items-center gap-2"><HeartPulse size={15} />Issue du cycle</span>}>
                  {!isMd ? <p className="text-xs text-muted">Réservé aux médecins.</p> : (
                    <div className="space-y-2">
                      {OUTCOMES.filter((o) => c.stage !== 'GROSSESSE' || o.id !== 'GROSSESSE_EVOLUTIVE').map((o) => <Button key={o.id} variant={o.variant} className="w-full" onClick={() => close(o.id)}>{o.label}</Button>)}
                      {c.stage === 'GROSSESSE' && <Button variant="primary" className="w-full" onClick={() => close('NAISSANCE')}>Naissance (clôture)</Button>}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          </div>
        ) : <Card><p className="py-10 text-center text-muted">{list.loading ? 'Chargement…' : 'Aucun cycle en suivi.'}</p></Card>}
      </div>
    </div>
  );
}
