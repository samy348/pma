import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ScanLine, ShieldCheck, Snowflake, ThermometerSnowflake, Timer, XCircle } from 'lucide-react';
import { api, type ApiThaw, type ApiThawCycle, type ApiThawStraw, type ApiThawWorklist, type ApiWitness, type Reexpansion, type ThawSurvival } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { hhmm } from '../../lib/time';
import { Alert, Badge, Button, Card, Field, Metric, PageHeader, Table, Td, Tabs, inputCls, cx } from '../../components/ui';
import { WitnessDialog } from '../../components/WitnessDialog';
import { PgtBadge, pgtBlocks, pgtNeedsAck, pgtResultLabel } from '../../components/pgt';

// Poste de décongélation (TEC) : sortie de cuve sous double contrôle, protocole de réchauffement minuté,
// évaluation de survie sous double contrôle ; seul un embryon survivant est proposé au transfert (bloc).

export const survivalLabel: Record<ThawSurvival, string> = { INTACT: 'Survie complète', PARTIEL: 'Survie partielle', DEGENERE: 'Dégénéré' };
const reexpansionLabel: Record<Reexpansion, string> = { COMPLETE: 'complète', PARTIELLE: 'partielle', ABSENTE: 'absente' };
const fmtDate = (iso: string, tz: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' });
const who = (c: ApiThawCycle) => `${c.dossier.woman.firstName} ${c.dossier.woman.lastName}`;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export function ThawBadge({ t }: { t: Pick<ApiThaw, 'status' | 'survival'> | null | undefined }) {
  if (!t) return null;
  if (t.status === 'EN_COURS') return <Badge tone="info"><Timer size={11} />Réchauffement en cours</Badge>;
  return <Badge tone={t.status === 'SURVIE' ? 'good' : 'bad'}>{t.status === 'SURVIE' ? <CheckCircle2 size={11} /> : <XCircle size={11} />}{survivalLabel[t.survival!]}</Badge>;
}

export default function DecongelationApi() {
  const { me } = useAuth();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const canWrite = me?.role === 'EMBRYOLOGISTE' || me?.role === 'MEDECIN';
  const work = useAsync(() => api.get<ApiThawWorklist>('/thaw/worklist'), []);
  const [selId, setSelId] = useState<string>();
  const cycles = work.data?.cycles ?? [];
  const c = cycles.find((x) => x.id === selId) ?? cycles[0];
  const recent = work.data?.recent ?? [];
  const assessed = recent.filter((t) => t.status !== 'EN_COURS');
  const survived = assessed.filter((t) => t.status === 'SURVIE').length;
  const running = cycles.flatMap((x) => x.straws).filter((s) => s.thaw?.status === 'EN_COURS').length;

  return (
    <div className="space-y-4">
      <PageHeader title="Décongélation embryonnaire (TEC)" subtitle="Sortie de cuve sous double contrôle, protocole de réchauffement minuté, évaluation de survie avant transfert"
        actions={<Badge tone="violet"><ThermometerSnowflake size={12} className="mr-1 inline" />Laboratoire</Badge>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Cycles TEC à préparer" value={cycles.length} />
        <Metric label="Réchauffements en cours" value={running} tone={running ? 'warn' : undefined} />
        <Metric label="Survie (30 j)" value={assessed.length ? Math.round((survived / assessed.length) * 100) : '—'} unit={assessed.length ? `% (${survived}/${assessed.length})` : undefined} tone={!assessed.length ? undefined : survived / assessed.length < 0.8 ? 'warn' : 'good'} />
        <Metric label="Embryons vitrifiés en attente" value={cycles.reduce((n, x) => n + x.straws.filter((s) => s.status === 'STOCKEE').length, 0)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card title="Patientes" bodyClass="p-2">
          {cycles.length === 0 && <p className="p-4 text-center text-xs text-muted">{work.loading ? 'Chargement…' : 'Aucun cycle TEC en attente de décongélation.'}</p>}
          {cycles.map((x) => {
            const active = x.straws.some((s) => s.thaw?.status === 'EN_COURS');
            const ok = x.straws.some((s) => s.thaw?.status === 'SURVIE');
            return (
              <button key={x.id} data-cycle={x.dossier.number} onClick={() => setSelId(x.id)} className={cx('w-full rounded-md px-3 py-2 text-left', x.id === c?.id ? 'bg-brand-50 dark:bg-brand-900/40' : 'hover:bg-sunken')}>
                <div className="flex items-center gap-1 text-[13px] font-semibold">{who(x)}{x.dossier.partner && <span className="font-normal text-muted"> & {x.dossier.partner.firstName}</span>}
                  {active && <Timer size={12} className="ml-auto text-sky-600" />}{!active && ok && <CheckCircle2 size={12} className="ml-auto text-emerald-600" />}</div>
                <div className="text-[11px] text-muted">{x.dossier.number} · tentative {x.attempt}{x.nextTransfer && <> · transfert {fmtDate(x.nextTransfer.startsAt, tz)} {hhmm(x.nextTransfer.startsAt, tz)}</>}</div>
              </button>
            );
          })}
        </Card>
        {c ? <CycleView key={c.id} c={c} steps={work.data!.steps} canWrite={canWrite} tz={tz} onChanged={() => void work.reload()} /> : <Card><p className="py-10 text-center text-muted">{work.loading ? 'Chargement…' : 'Aucun cycle TEC ouvert. Les cycles TEC créés dans le dossier apparaissent ici.'}</p></Card>}
      </div>
      <Card title="Décongélations des 30 derniers jours" bodyClass="p-0">
        {recent.length === 0 ? <p className="p-6 text-center text-sm text-muted">Aucune décongélation récente.</p> : (
          <Table head={['Date', 'Patiente', 'Paillette', 'Opérateur', 'Résultat']}>
            {recent.map((t) => (
              <tr key={t.id}>
                <Td className="num">{fmtDate(t.startedAt, tz)} {hhmm(t.startedAt, tz)}</Td>
                <Td>{t.straw ? `${t.straw.dossier.woman.firstName} ${t.straw.dossier.woman.lastName}` : '—'}<div className="text-[11px] text-muted">{t.straw?.dossier.number}</div></Td>
                <Td className="font-mono text-xs">{t.straw?.code}<div className="font-sans text-[11px] text-muted">{t.straw?.detail}</div></Td>
                <Td>{t.operator}</Td>
                <Td><ThawBadge t={t} />{t.reexpansion && <div className="text-[11px] text-muted">Ré-expansion {reexpansionLabel[t.reexpansion]}</div>}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}

// ───────── Cycle sélectionné ─────────
function CycleView({ c, steps, canWrite, tz, onChanged }: { c: ApiThawCycle; steps: ApiThawWorklist['steps']; canWrite: boolean; tz: string; onChanged: () => void }) {
  const { toast } = useApp();
  const [exit, setExit] = useState<ApiThawStraw | null>(null);
  const [acks, setAcks] = useState<string[]>([]);
  const [error, setError] = useState('');
  const stored = c.straws.filter((s) => s.status === 'STOCKEE');
  const thawed = c.straws.filter((s) => s.thaw);
  const active = thawed.find((s) => s.thaw!.status === 'EN_COURS');
  const survivors = thawed.filter((s) => s.thaw!.status === 'SURVIE');
  const failed = thawed.filter((s) => s.thaw!.status === 'ECHEC');

  const start = async (s: ApiThawStraw, w: ApiWitness) => {
    setExit(null); setError('');
    try {
      await api.post(`/cycles/${c.id}/thaws`, { strawId: s.id, witnessEventId: w.id, pgtAck: acks.includes(s.id) || undefined });
      toast(`${s.code} sortie de cuve · réchauffement démarré`);
      onChanged();
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <div><div className="text-lg font-semibold">{who(c)}{c.dossier.partner && <span className="font-normal text-muted"> & {c.dossier.partner.firstName} {c.dossier.partner.lastName}</span>}</div>
            <div className="text-xs text-muted">{c.dossier.number} · TEC tentative {c.attempt} · {c.protocol}{c.dossier.woman.bloodGroup && <> · groupe {c.dossier.woman.bloodGroup}</>}</div></div>
          <div className="ml-auto text-right text-xs">{c.nextTransfer ? <><div className="text-muted">Transfert prévu</div><div className="font-semibold">{fmtDate(c.nextTransfer.startsAt, tz)} · {hhmm(c.nextTransfer.startsAt, tz)} · {c.nextTransfer.room}</div></> : <span className="text-muted">Aucun transfert programmé à l'agenda</span>}</div>
        </div>
      </Card>
      {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}

      {survivors.length > 0 && !active && (
        <Alert tone="good" title={`${survivors.length} embryon(s) prêt(s) pour le transfert`} action={<Link to="/bloc"><Button size="sm" variant="primary">Ouvrir le bloc · transfert</Button></Link>}>
          {survivors.map((s) => `${s.code} (${survivalLabel[s.thaw!.survival!].toLowerCase()}${s.thaw!.reexpansion ? `, ré-expansion ${reexpansionLabel[s.thaw!.reexpansion]}` : ''})`).join(' · ')}
        </Alert>
      )}
      {failed.length > 0 && !survivors.length && !active && (
        <Alert tone="bad" title={`Échec de réchauffement : ${failed.map((s) => s.code).join(', ')}`}>
          {stored.length ? 'Décongeler un autre embryon vitrifié du dossier, après information de la patiente.' : 'Plus aucun embryon vitrifié dans ce dossier : informer la patiente et le médecin référent.'}
        </Alert>
      )}

      {active && <Protocol key={active.thaw!.id} straw={active} steps={steps} canWrite={canWrite} tz={tz} onChanged={onChanged} />}

      <Card title="Embryons vitrifiés du dossier" subtitle="Sortie de cuve : double contrôle du code de la paillette, décision de devenir et résultat PGT vérifiés">
        {c.straws.length === 0 ? <p className="text-sm text-muted">Aucun embryon vitrifié pour ce dossier.</p> : (
          <div className="space-y-1.5">
            {c.straws.map((s) => {
              const blocked = s.pgt ? pgtBlocks(s.pgt.result) : false;
              const needsAck = s.pgt ? pgtNeedsAck(s.pgt.result) : false;
              return (
                <div key={s.id} data-straw={s.code} className={cx('rounded-md border px-3 py-2', s.thaw ? 'border-line bg-sunken/50' : 'border-line')}>
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <Snowflake size={14} className="text-sky-600" />
                    <span className="font-mono font-semibold">{s.code}</span>
                    <span>{s.detail}</span>
                    <span className="text-[11px] text-muted">vitrifié le {fmtDate(s.frozenAt, tz)} · {s.tank.code} {s.place}</span>
                    {s.pgt && <PgtBadge pgt={s.pgt} />}
                    <span className="ml-auto flex items-center gap-2">
                      {s.thaw ? <ThawBadge t={s.thaw} /> : canWrite && (
                        <Button size="sm" variant="primary" icon={<ScanLine size={13} />} disabled={!!active || blocked || (needsAck && !acks.includes(s.id))} onClick={() => setExit(s)}
                          title={active ? 'Un réchauffement est déjà en cours pour ce dossier' : blocked ? 'Résultat PGT incompatible ou en attente' : undefined}>Décongeler</Button>
                      )}
                    </span>
                  </div>
                  {!s.thaw && blocked && <p className="mt-1 text-[11px] text-rose-700 dark:text-rose-300">{s.pgt?.result ? `Résultat PGT ${pgtResultLabel[s.pgt.result].toLowerCase()} : embryon non transférable.` : 'Résultat PGT en attente : décongélation impossible.'}</p>}
                  {!s.thaw && needsAck && canWrite && (
                    <label className="mt-1.5 flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-[12px] dark:border-amber-800 dark:bg-amber-950/30">
                      <input type="checkbox" className="mt-0.5" checked={acks.includes(s.id)} onChange={(e) => setAcks(e.target.checked ? [...acks, s.id] : acks.filter((x) => x !== s.id))} />
                      <span>Résultat PGT {pgtResultLabel[s.pgt!.result!].toLowerCase()} : la patiente a été informée et accepte la décongélation de cet embryon.</span>
                    </label>
                  )}
                  {s.thaw && s.thaw.status !== 'EN_COURS' && (
                    <p className="mt-1 text-[11px] text-muted">Sorti à {hhmm(s.thaw.startedAt, tz)} par {s.thaw.operator} · évalué à {hhmm(s.thaw.assessedAt!, tz)} par {s.thaw.assessedBy}
                      {s.thaw.damage != null && <> · {s.thaw.damage} % de cellules lysées</>}{s.thaw.reexpansion && <> · ré-expansion {reexpansionLabel[s.thaw.reexpansion]}</>}{s.thaw.note && <> · {s.thaw.note}</>}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
      {exit && <WitnessDialog step="Décongélation · sortie de cuve" detail={`${who(c)} · ${exit.code} · ${exit.tank.code} ${exit.place}`} expected={[exit.code]} onClose={() => setExit(null)} onVerified={(w) => void start(exit, w)} />}
    </div>
  );
}

// ───────── Protocole de réchauffement ─────────
function Protocol({ straw, steps, canWrite, tz, onChanged }: { straw: ApiThawStraw; steps: ApiThawWorklist['steps']; canWrite: boolean; tz: string; onChanged: () => void }) {
  const { toast } = useApp();
  const t = straw.thaw!;
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [survival, setSurvival] = useState<ThawSurvival>('INTACT');
  const [damage, setDamage] = useState('');
  const [reexp, setReexp] = useState<Reexpansion | ''>('');
  const [note, setNote] = useState('');
  const [witnessing, setWitnessing] = useState(false);
  const doneCount = t.steps.length;
  const allDone = doneCount >= steps.length;
  const last = t.steps[t.steps.length - 1];
  // Durée de l'étape en cours : chronométrée depuis la validation précédente
  const current = steps[doneCount];
  const elapsed = Math.floor((now - new Date(last.at).getTime()) / 1000);
  const remaining = current ? current.seconds - elapsed : 0;

  const validate = async () => {
    if (!current) return;
    if (remaining > 0 && !window.confirm(`La durée recommandée (${mmss(current.seconds)}) n'est pas écoulée. Valider quand même ?`)) return;
    setBusy(true); setError('');
    try { await api.post(`/thaws/${t.id}/steps`, { key: current.key }); onChanged(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const assess = async (w: ApiWitness) => {
    setWitnessing(false); setError('');
    try {
      await api.post(`/thaws/${t.id}/assessment`, { survival, damage: survival === 'PARTIEL' ? Number(damage) : undefined, reexpansion: reexp || undefined, note: note.trim() || undefined, witnessEventId: w.id });
      toast(survival === 'DEGENERE' ? `${straw.code} : échec de réchauffement enregistré` : `${straw.code} : survie enregistrée, embryon proposé au transfert`);
      onChanged();
    } catch (e) { setError((e as Error).message); }
  };
  const assessReady = survival !== 'PARTIEL' || (damage !== '' && Number(damage) >= 0 && Number(damage) <= 100);

  return (
    <Card title={<span className="flex items-center gap-2"><ThermometerSnowflake size={15} />Réchauffement · {straw.code}</span>} subtitle={`${straw.detail ?? ''} · sortie de cuve à ${hhmm(t.startedAt, tz)} par ${t.operator}`}>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <ol className="space-y-2" data-protocol>
          {steps.map((s, i) => {
            const rec = t.steps[i];
            const isCurrent = i === doneCount;
            return (
              <li key={s.key} data-step={s.key} className={cx('flex items-center gap-3 rounded-md border px-3 py-2.5', rec ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30' : isCurrent ? 'border-brand-400' : 'border-line opacity-60')}>
                {rec ? <CheckCircle2 size={18} className="text-emerald-600" /> : <span className="num flex h-[18px] w-[18px] items-center justify-center rounded-full border border-line text-[10px]">{i + 1}</span>}
                <span className="flex-1 font-medium">{s.label}{s.key === 'SORTIE' && <Badge tone="violet" className="ml-2"><ScanLine size={11} />Témoin</Badge>}</span>
                {rec ? <span className="num text-xs text-muted">{hhmm(rec.at, tz)} · {rec.by}</span> : <span className="num flex items-center gap-1 text-xs text-muted"><Timer size={12} />{mmss(s.seconds)}</span>}
                {isCurrent && canWrite && (
                  <>
                    <span className={cx('num rounded px-1.5 py-0.5 text-xs font-semibold', remaining > 0 ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200')}>{remaining > 0 ? `− ${mmss(remaining)}` : `+ ${mmss(-remaining)}`}</span>
                    <Button size="sm" variant="primary" disabled={busy} onClick={() => void validate()}>Valider</Button>
                  </>
                )}
              </li>
            );
          })}
        </ol>
        <div className="space-y-3">
          {!allDone ? (
            <p className="text-[13px] text-muted">Chaque étape est chronométrée depuis la précédente. L'évaluation de survie s'ouvre après le lavage WS2.</p>
          ) : canWrite ? (
            <div className="space-y-3" data-assessment>
              <p className="text-[13px] font-semibold">Mise en culture · évaluation de survie</p>
              <Field label="Survie" group><Tabs value={survival} onChange={setSurvival} items={[{ id: 'INTACT', label: 'Complète' }, { id: 'PARTIEL', label: 'Partielle' }, { id: 'DEGENERE', label: 'Dégénéré' }]} /></Field>
              {survival === 'PARTIEL' && <Field label="Cellules lysées (%)"><input id="th-damage" type="number" min={0} max={100} className={inputCls} value={damage} onChange={(e) => setDamage(e.target.value)} /></Field>}
              {survival !== 'DEGENERE' && (
                <Field label="Ré-expansion du blastocèle"><select id="th-reexp" className={inputCls} value={reexp} onChange={(e) => setReexp(e.target.value as Reexpansion | '')}>
                  <option value="">Non évaluée (à 2 h)</option><option value="COMPLETE">Complète</option><option value="PARTIELLE">Partielle</option><option value="ABSENTE">Absente</option>
                </select></Field>
              )}
              <Field label="Observation"><textarea id="th-note" className={cx(inputCls, 'h-16 py-2')} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              <Button variant="primary" className="w-full" icon={<ShieldCheck size={14} />} disabled={!assessReady} onClick={() => setWitnessing(true)}>Valider avec double contrôle</Button>
            </div>
          ) : <p className="text-[13px] text-muted">Évaluation de survie en attente (embryologiste).</p>}
          {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
        </div>
      </div>
      {witnessing && <WitnessDialog step="Décongélation · mise en culture" detail={`${straw.code} · ${survivalLabel[survival]}`} expected={[straw.code]} onClose={() => setWitnessing(false)} onVerified={(w) => void assess(w)} />}
    </Card>
  );
}
