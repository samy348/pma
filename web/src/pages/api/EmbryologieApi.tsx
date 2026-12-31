import { useEffect, useState } from 'react';
import { Plus, Snowflake } from 'lucide-react';
import { api, type ApiCycleFull, type ApiCycleRow, type ApiDossier, type ApiEmbryo, type ApiTank } from '../../lib/api';
import { toCouple } from '../../lib/adapters';
import { useAsync } from '../../lib/useAsync';
import { useApp } from '../../lib/store';
import { useAuth } from '../../lib/auth';
import { fmt } from '../../lib/clinical';
import { Badge, Button, Card, Field, Metric, PageHeader, inputCls, cx, type Tone } from '../../components/ui';
import { PatientBanner } from '../../components/patient';
import { DepositDialog } from './CryobanqueApi';

const FATES: { id: ApiEmbryo['fate']; label: string; tone: Tone }[] = [
  { id: 'CULTURE', label: 'En culture', tone: 'warn' }, { id: 'TRANSFERT', label: 'Transfert', tone: 'good' }, { id: 'VITRIFIER', label: 'Vitrifier', tone: 'info' },
  { id: 'BIOPSIE', label: 'Biopsie PGT', tone: 'violet' }, { id: 'ARRET', label: 'Arrêt', tone: 'neutral' },
];
const fateMeta = Object.fromEntries(FATES.map((f) => [f.id, f])) as Record<ApiEmbryo['fate'], (typeof FATES)[number]>;
const GRADES = ['6AA', '5AA', '4AA', '4AB', '4BA', '4BB', '3AA', '3AB', '3BB', '3BC', '2BB', '2BC', '1', 'Morula', '8c', '6c', '4c', 'Arrêt'];

export default function EmbryologieApi() {
  const { toast } = useApp();
  const { me } = useAuth();
  const list = useAsync(() => api.get<ApiCycleRow[]>('/cycles?stage=CULTURE'), []);
  const [selId, setSelId] = useState<string>();
  const cycleId = selId ?? list.data?.[0]?.id;
  const cy = useAsync(() => (cycleId ? api.get<ApiCycleFull>(`/cycles/${cycleId}`) : Promise.resolve(null)), [cycleId]);
  const tanks = useAsync(() => api.get<ApiTank[]>('/tanks'), []);
  const c = cy.data;
  const [mii, setMii] = useState(''); const [pn, setPn] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [vitrify, setVitrify] = useState<{ dossier: ApiDossier; detail: string } | null>(null);
  useEffect(() => { setMii(c?.mii != null ? String(c.mii) : ''); setPn(c?.fertilized != null ? String(c.fertilized) : ''); }, [c?.id, c?.mii, c?.fertilized]);

  const embryos = c?.embryos ?? [];
  const sel = embryos.find((e) => e.label === editing);
  const nextLabel = `E${embryos.reduce((m, e) => Math.max(m, Number(e.label.slice(1)) || 0), 0) + 1}`;
  const save = async (label: string, patch: Partial<ApiEmbryo>) => {
    const cur = embryos.find((e) => e.label === label);
    try {
      await api.put(`/cycles/${c!.id}/embryos/${label}`, { day: patch.day ?? cur?.day ?? 5, grade: patch.grade ?? cur?.grade ?? undefined, score: patch.score != null ? Number(patch.score) : cur?.score != null ? Number(cur.score) : undefined, fate: patch.fate ?? cur?.fate ?? 'CULTURE' });
      await cy.reload();
    } catch (e) { toast((e as Error).message, 'bad'); }
  };
  const counts = Object.fromEntries(FATES.map((f) => [f.id, embryos.filter((e) => e.fate === f.id).length])) as Record<ApiEmbryo['fate'], number>;
  const blasto = embryos.filter((e) => e.day >= 5 && /^\d/.test(e.grade ?? '')).length;

  return (
    <div className="space-y-4">
      <PageHeader title="Laboratoire d'embryologie" subtitle="Cohortes en culture : fécondation, évaluation morphologique (Gardner), devenir de chaque embryon" />
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <Card title="Cohortes en culture" bodyClass="p-2">
          {(list.data ?? []).length === 0 && <p className="p-4 text-center text-xs text-muted">{list.loading ? 'Chargement…' : 'Aucune cohorte en culture.'}</p>}
          {(list.data ?? []).map((x) => (
            <button key={x.id} onClick={() => { setSelId(x.id); setEditing(null); }} className={cx('w-full rounded-md px-3 py-2 text-left', x.id === cycleId ? 'bg-brand-50 dark:bg-brand-900/40' : 'hover:bg-sunken')}>
              <div className="text-[13px] font-semibold">{x.dossier.woman.firstName} {x.dossier.woman.lastName}</div>
              <div className="text-[11px] text-muted">{x.technique} · {x.oocytes ?? '?'} ovocytes · {x.embryos.length} embryon(s)</div>
            </button>
          ))}
        </Card>

        {c ? (
          <div className="space-y-4">
            <PatientBanner c={toCouple({ ...c.dossier, currentCycle: c })} compact right={<Badge tone="violet">{c.technique} · ponction {c.opuAt ? new Date(c.opuAt).toLocaleDateString('fr-FR') : '—'}</Badge>} />
            <Card title="Fécondation">
              <div className="grid items-end gap-3 sm:grid-cols-[repeat(3,1fr)_auto]">
                <Metric label="Ovocytes recueillis" value={c.oocytes ?? '—'} />
                <Field label="Ovocytes matures (MII)"><input id="lab-mii" type="number" min={0} className={cx(inputCls, 'num')} value={mii} onChange={(e) => setMii(e.target.value)} /></Field>
                <Field label="Fécondés (2PN)"><input id="lab-2pn" type="number" min={0} className={cx(inputCls, 'num')} value={pn} onChange={(e) => setPn(e.target.value)} /></Field>
                <Button onClick={async () => { try { await api.post(`/cycles/${c.id}/lab`, { mii: Number(mii), fertilized: Number(pn) }); toast('Fécondation enregistrée'); void cy.reload(); } catch (e) { toast((e as Error).message, 'bad'); } }} disabled={mii === '' || pn === ''}>Enregistrer</Button>
              </div>
              {c.mii ? <p className="mt-2 text-xs text-muted">Taux de fécondation : <b className="num">{fmt(((c.fertilized ?? 0) / c.mii) * 100)} %</b>{blasto > 0 && c.fertilized ? <> · blastulation : <b className="num">{fmt((blasto / c.fertilized) * 100)} %</b></> : null}</p> : null}
            </Card>

            <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
              <Card title="Embryons" subtitle="Cliquez sur un embryon pour l'évaluer" actions={<Button size="sm" icon={<Plus size={13} />} onClick={async () => { await save(nextLabel, { day: 1, fate: 'CULTURE' }); setEditing(nextLabel); }}>Ajouter {nextLabel}</Button>}>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
                  {embryos.map((e) => (
                    <button key={e.label} onClick={() => setEditing(e.label)} className={cx('rounded-md border p-2 text-center', e.label === editing ? 'border-brand-600 ring-2 ring-brand-200 dark:ring-brand-800' : 'border-line hover:border-brand-300', e.fate === 'ARRET' && 'opacity-50')}>
                      <div className={cx('mx-auto mb-1.5 h-12 w-12 rounded-full shadow-inner', e.fate === 'ARRET' ? 'bg-zinc-400' : 'bg-[radial-gradient(circle_at_40%_40%,#f5efe6,#d8cbb6_60%,#a8957a)]')} />
                      <div className="flex justify-between text-[11px]"><b>{e.label}</b><span className="num font-bold text-brand-600 dark:text-brand-300">{e.grade ?? '—'}</span></div>
                      <div className="text-[10px] text-muted">J{e.day}</div>
                      <Badge tone={fateMeta[e.fate].tone} className="mt-1">{fateMeta[e.fate].label}</Badge>
                    </button>
                  ))}
                  {embryos.length === 0 && <p className="col-span-full py-6 text-center text-xs text-muted">Aucun embryon saisi.</p>}
                </div>
              </Card>
              <div className="space-y-4">
                {sel ? (
                  <Card title={`Embryon ${sel.label}`}>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Jour"><select id="emb-day" className={inputCls} value={sel.day} onChange={(e) => save(sel.label, { day: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>J{d}</option>)}</select></Field>
                      <Field label="Grade"><select id="emb-grade" className={inputCls} value={sel.grade ?? ''} onChange={(e) => save(sel.label, { grade: e.target.value })}><option value="">—</option>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></Field>
                    </div>
                    <div className="label mb-1.5 mt-3">Devenir</div>
                    <div className="flex flex-wrap gap-1.5">
                      {FATES.map((f) => <button key={f.id} onClick={() => save(sel.label, { fate: f.id })} className={cx('rounded border px-2 py-1 text-xs font-semibold', sel.fate === f.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-line hover:bg-sunken')}>{f.label}</button>)}
                    </div>
                    {sel.fate === 'VITRIFIER' && (
                      <Button className="mt-3 w-full" icon={<Snowflake size={14} />} onClick={() => setVitrify({ dossier: c.dossier, detail: `Blasto J${sel.day} ${sel.grade ?? ''} (${sel.label})`.trim() })}>Déposer en cryobanque</Button>
                    )}
                  </Card>
                ) : <Card><p className="py-6 text-center text-xs text-muted">Sélectionnez un embryon.</p></Card>}
                <Card title="Décision de la cohorte">
                  <ul className="space-y-1 text-[13px]">
                    {FATES.filter((f) => counts[f.id]).map((f) => <li key={f.id} className="flex justify-between"><span>{f.label}</span><b className="num">{counts[f.id]}</b></li>)}
                  </ul>
                  {counts.TRANSFERT > 1 && <p className="mt-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Plusieurs embryons au transfert : une justification sera demandée au bloc.</p>}
                  {counts.TRANSFERT === 0 && counts.VITRIFIER > 0 && counts.CULTURE === 0 && me?.role === 'MEDECIN' && (
                    <Button variant="outline" className="mt-3 w-full" onClick={async () => { try { await api.post(`/cycles/${c.id}/close`, { outcome: 'FREEZE_ALL' }); toast('Cycle clos en « freeze-all »'); setSelId(undefined); void list.reload(); } catch (e) { toast((e as Error).message, 'bad'); } }}>Clore en freeze-all (aucun transfert frais)</Button>
                  )}
                </Card>
              </div>
            </div>
          </div>
        ) : <Card><p className="py-10 text-center text-muted">{list.loading ? 'Chargement…' : 'Aucune cohorte.'}</p></Card>}
      </div>
      {vitrify && <DepositDialog tanks={tanks.data ?? []} preset={{ dossier: vitrify.dossier, type: 'EMBRYON', detail: vitrify.detail }} onClose={() => setVitrify(null)} onDone={() => { setVitrify(null); toast('Embryon vitrifié et déposé en cuve'); }} />}
    </div>
  );
}
