import { useState } from 'react';
import { CheckCircle2, AlertTriangle, ShieldCheck, ShieldOff } from 'lucide-react';
import { api, type ApiWitnessRow } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { hhmm } from '../../lib/time';
import { Badge, Card, Metric, PageHeader, Table, Td, Tabs } from '../../components/ui';

export default function TemoinApi() {
  const { me } = useAuth();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const [view, setView] = useState<'all' | 'discord'>('all');
  const { data, loading } = useAsync(() => api.get<ApiWitnessRow[]>(`/witness${view === 'discord' ? '?onlyDiscord=true' : ''}`), [view]);
  const rows = data ?? [];
  const today = new Date().toDateString();
  const todayRows = rows.filter((r) => new Date(r.at).toDateString() === today);
  return (
    <div className="space-y-4">
      <PageHeader title="Témoin électronique" subtitle="Journal inaltérable de chaque double contrôle : codes attendus, codes scannés, opérateur et témoin"
        actions={<Tabs value={view} onChange={setView} items={[{ id: 'all', label: 'Tous les contrôles' }, { id: 'discord', label: 'Discordances' }]} />} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Contrôles aujourd'hui" value={todayRows.length} />
        <Metric label="Discordances aujourd'hui" value={todayRows.filter((r) => !r.ok).length} tone={todayRows.some((r) => !r.ok) ? 'bad' : 'good'} />
        <Metric label="Témoin authentifié" value={rows.length ? `${Math.round((rows.filter((r) => r.witnessVerified).length / rows.length) * 100)} %` : '—'} />
        <Metric label="Contrôles affichés" value={rows.length} />
      </div>
      <Card bodyClass="p-0">
        <Table head={['Date', 'Étape', 'Codes attendus', 'Codes scannés', 'Opérateur', 'Témoin', 'Résultat']}>
          {rows.map((r) => (
            <tr key={r.id} className={r.ok ? '' : 'bg-rose-50/60 dark:bg-rose-950/20'}>
              <Td className="num whitespace-nowrap text-xs">{new Date(r.at).toLocaleDateString('fr-FR')} {hhmm(r.at, tz)}</Td>
              <Td><div className="font-medium">{r.step}</div>{r.detail && <div className="text-[11px] text-muted">{r.detail}</div>}</Td>
              <Td className="num text-[11px]">{r.expected.join(' · ')}</Td>
              <Td className="num text-[11px]">{r.scanned.map((s) => <span key={s} className={r.expected.includes(s) ? '' : 'font-bold text-rose-600'}>{s} </span>)}</Td>
              <Td className="text-xs">{r.operator.name}</Td>
              <Td className="text-xs"><span className="flex items-center gap-1">{r.witness ? <>{r.witnessVerified ? <ShieldCheck size={12} className="text-emerald-600" /> : <ShieldOff size={12} className="text-amber-600" />}{r.witness.name}</> : '—'}</span></Td>
              <Td>{r.ok ? <Badge tone="good"><CheckCircle2 size={11} />Concordant</Badge> : <Badge tone="bad"><AlertTriangle size={11} />Discordance</Badge>}</Td>
            </tr>
          ))}
          {!loading && rows.length === 0 && <tr><Td className="py-10 text-center text-muted">Aucun contrôle.</Td></tr>}
        </Table>
      </Card>
      <p className="text-[11px] text-muted"><ShieldCheck size={11} className="mr-1 inline text-emerald-600" />témoin authentifié par mot de passe · <ShieldOff size={11} className="mr-1 inline text-amber-600" />témoin déclaré sans authentification (ne permet aucun mouvement de cuve)</p>
    </div>
  );
}
