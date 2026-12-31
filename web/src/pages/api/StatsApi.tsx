import { useState } from 'react';
import { Download } from 'lucide-react';
import { api, session, type ApiStats } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useApp } from '../../lib/store';
import { Button, Card, Field, PageHeader, Progress, Stat, Table, Td, inputCls } from '../../components/ui';
import { GroupedBars } from '../../components/charts';

const v = (n: number | null, unit = '') => (n == null ? '—' : `${n.toLocaleString('fr-FR')}${unit}`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function StatsApi() {
  const { toast } = useApp();
  const [to, setTo] = useState(iso(new Date()));
  const [from, setFrom] = useState(iso(new Date(Date.now() - 365 * 864e5)));
  const { data: s, loading, error } = useAsync(() => api.get<ApiStats>(`/stats?from=${from}&to=${to}`), [from, to]);

  const exportCsv = async () => {
    try {
      const r = await fetch(`/api/v1/stats.csv?from=${from}&to=${to}`, { headers: { authorization: `Bearer ${session.token}` } });
      if (!r.ok) throw new Error(`Export impossible (${r.status})`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = `artis-indicateurs-${from}-${to}.csv`; a.click(); URL.revokeObjectURL(url);
    } catch (e) { toast((e as Error).message, 'bad'); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Statistiques & qualité" subtitle="Indicateurs calculés à partir des cycles enregistrés : activité, laboratoire, résultats, sécurité"
        actions={<>
          <Field label="Du"><input id="st-from" type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Au"><input id="st-to" type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Button icon={<Download size={14} />} onClick={exportCsv} className="self-end">Exporter (CSV)</Button>
        </>} />
      {error && <p role="alert" className="rounded-md bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {loading && !s && <p className="py-10 text-center text-muted">Calcul…</p>}
      {s && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Cycles débutés" value={s.cyclesStarted} />
            <Stat label="Ponctions" value={s.opu} hint={`${v(s.oocytesMean)} ovocytes en moyenne`} />
            <Stat label="Transferts" value={s.transfers} hint={`${v(s.embryosPerTransfer)} embryon(s) par transfert`} />
            <Stat label="Grossesses cliniques" value={s.clinicalPregnancies} hint="Activité cardiaque à l’écho" tone="good" />
            <Stat label="Grossesse / transfert" value={v(s.pregnancyRatePerTransfer)} unit={s.pregnancyRatePerTransfer != null ? '%' : undefined} tone="hero" />
            <Stat label="Grossesses multiples" value={v(s.multiplePregnancyRate)} unit={s.multiplePregnancyRate != null ? '%' : undefined} hint="Objectif : le plus bas possible (transfert d’un seul embryon)" tone={s.multiplePregnancyRate && s.multiplePregnancyRate > 15 ? 'warn' : undefined} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Laboratoire">
              {[['Taux de fécondation', s.fertilizationRate, 'Ovocytes fécondés (2PN) / ovocytes matures (MII)'], ['Taux de blastulation', s.blastulationRate, 'Blastocystes à J5–J6 / ovocytes fécondés']].map(([l, n, h]) => (
                <div key={l as string} className="mb-3"><div className="flex justify-between text-[13px]"><span>{l}</span><b className="num">{v(n as number | null, ' %')}</b></div><Progress value={(n as number) ?? 0} className="mt-1" /><div className="mt-0.5 text-[11px] text-muted">{h}</div></div>
              ))}
            </Card>
            <Card title="Sécurité & organisation">
              <dl className="space-y-2 text-[13px]">
                <div className="flex justify-between"><dt>Cycles annulés</dt><dd className="num font-semibold">{s.cancelled} ({v(s.cancellationRate, ' %')})</dd></div>
                <div className="flex justify-between"><dt>Freeze-all (aucun transfert frais)</dt><dd className="num font-semibold">{s.freezeAll}</dd></div>
                <div className="flex justify-between"><dt>Hyperstimulations déclarées</dt><dd className="num font-semibold">{s.ohssEvents}</dd></div>
                <div className="flex justify-between"><dt>Grossesse clinique / ponction</dt><dd className="num font-semibold">{v(s.pregnancyRatePerOpu, ' %')}</dd></div>
              </dl>
            </Card>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Grossesse clinique par tranche d’âge" subtitle="Taux par transfert · âge de la patiente au début du cycle">
              {s.byAge.some((a) => a.transfers) ? <GroupedBars data={s.byAge.map((a) => ({ label: a.band, a: a.ratePerTransfer ?? 0, b: 0 }))} /> : <p className="py-6 text-center text-sm text-muted">Pas encore de transfert sur la période.</p>}
              <Table head={['Âge', 'Cycles', 'Transferts', 'Grossesses', 'Taux']}>
                {s.byAge.map((a) => <tr key={a.band}><Td>{a.band} ans</Td><Td className="num">{a.cycles}</Td><Td className="num">{a.transfers}</Td><Td className="num">{a.pregnancies}</Td><Td className="num font-semibold">{v(a.ratePerTransfer, ' %')}</Td></tr>)}
              </Table>
            </Card>
            <Card title="Par technique" bodyClass="p-0">
              <Table head={['Technique', 'Cycles', 'Transferts', 'Grossesses', 'Taux / transfert']}>
                {s.byTechnique.map((t) => <tr key={t.technique}><Td className="font-semibold">{t.technique.replace('_', '-')}</Td><Td className="num">{t.cycles}</Td><Td className="num">{t.transfers}</Td><Td className="num">{t.pregnancies}</Td><Td className="num">{v(t.ratePerTransfer, ' %')}</Td></tr>)}
              </Table>
              <p className="px-4 py-3 text-[11px] text-muted">Petits effectifs : interpréter les taux avec prudence. Les grossesses sont comptées à l’échographie (activité cardiaque intra-utérine).</p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
