import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Snowflake, Search, Thermometer, LogOut as Exit, History, Plus } from 'lucide-react';
import { api, type ApiDossier, type ApiStraw, type ApiTank, type ApiWitness, type StrawStatus, type StrawType } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useApp } from '../../lib/store';
import { Alert, Badge, Button, Card, Field, Modal, PageHeader, Progress, Table, Td, inputCls, cx } from '../../components/ui';
import { PgtBadge, pgtBlocks, pgtNeedsAck } from '../../components/pgt';
import { WitnessDialog } from '../../components/WitnessDialog';
import { statusMeta as consentMeta } from './ConsentementsApi';

const typeLabel: Record<StrawType, string> = { EMBRYON: 'Embryon', OVOCYTE: 'Ovocyte', SPERME: 'Sperme', TISSU: 'Tissu' };
const releaseLabel: Record<Exclude<StrawStatus, 'STOCKEE'>, string> = { DECONGELEE: 'Décongélation', TRANSFEREE: 'Transfert vers un autre centre', DETRUITE: 'Destruction' };
const actionLabel: Record<string, string> = { DEPOSIT: 'Dépôt en cuve', RELEASE: 'Sortie de cuve', CREATE: 'Création' };
/** Une cuve de secours vide n'est pas en alerte : elle attend un éventuel transfert d'urgence. */
const inAlert = (t: ApiTank) => t.alert && !(t.status === 'SECOURS' && t.used === 0);
const tankTone = (t: ApiTank) => (inAlert(t) ? 'bad' : t.status === 'QUARANTAINE' ? 'warn' : t.status === 'SECOURS' ? 'neutral' : 'good') as 'bad' | 'warn' | 'neutral' | 'good';
const tankStatus: Record<ApiTank['status'], string> = { ACTIVE: 'Active', QUARANTAINE: 'Quarantaine', SECOURS: 'Secours', HORS_SERVICE: 'Hors service' };

export default function CryobanqueApi() {
  const tanks = useAsync(() => api.get<ApiTank[]>('/tanks'), []);
  const [tankId, setTankId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const straws = useAsync(() => api.get<ApiStraw[]>(`/straws?${new URLSearchParams({ ...(debounced ? { q: debounced } : {}), ...(tankId ? { tankId } : {}) })}`), [debounced, tankId]);
  const [reading, setReading] = useState<ApiTank | null>(null);
  const [depositing, setDepositing] = useState(false);
  const [releasing, setReleasing] = useState<ApiStraw | null>(null);
  const [history, setHistory] = useState<ApiStraw | null>(null);
  const reload = () => { void tanks.reload(); void straws.reload(); };
  const sel = tanks.data?.find((t) => t.id === tankId);

  return (
    <div className="space-y-4">
      <PageHeader title="Cryobanque" subtitle="Cuves d'azote liquide, emplacements et mouvements tracés par double contrôle"
        actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setDepositing(true)}>Déposer une paillette</Button>} />

      {(tanks.data ?? []).filter(inAlert).map((t) => (
        <Alert key={t.id} tone="bad" title={`${t.name} (${t.code}) : ${t.last ? `azote ${t.last.ln2Pct} % · ${Number(t.last.tempC)} °C` : 'aucun relevé'}`} action={<Button size="sm" onClick={() => setReading(t)}>Saisir un relevé</Button>}>Remplissage à programmer. Une cuve de secours est disponible si besoin de transfert.</Alert>
      ))}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {(tanks.data ?? []).map((t) => (
          <div key={t.id} className={cx('rounded-lg border bg-panel p-3 shadow-card', t.id === tankId ? 'border-brand-600 ring-2 ring-brand-200 dark:ring-brand-800' : 'border-line')}>
            <button className="w-full text-left" onClick={() => setTankId(t.id === tankId ? null : t.id)} aria-pressed={t.id === tankId}>
              <div className="flex items-center justify-between gap-1"><b className="truncate">{t.name}</b><Badge tone={tankTone(t)}>{inAlert(t) ? 'Alerte' : tankStatus[t.status]}</Badge></div>
              <div className="mt-0.5 truncate text-[11px] text-muted">{t.code} · {t.content ?? '—'}</div>
              <div className="mt-2 flex justify-between text-[11px]"><span className="num">{t.last ? `${Number(t.last.tempC)} °C` : '—'}</span><span className={cx('num', t.last && t.last.ln2Pct < 30 && 'font-bold text-rose-600')}>LN2 {t.last ? `${t.last.ln2Pct} %` : '—'}</span></div>
              <Progress value={t.last?.ln2Pct ?? 0} tone={!t.last || t.last.ln2Pct < 30 ? 'bad' : 'brand'} className="mt-1" />
              <div className="num mt-1.5 text-[11px] text-muted">{t.used}/{t.capacity} paillettes{t.stale && t.used > 0 && ' · relevé ancien'}</div>
            </button>
            <button className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:underline dark:text-brand-300" onClick={() => setReading(t)}><Thermometer size={11} />Relevé</button>
          </div>
        ))}
      </div>

      <div className={cx('grid gap-4', sel && 'xl:grid-cols-[360px_1fr]')}>
        {sel && <TankMap tank={sel} />}
        <Card title={sel ? `Paillettes · ${sel.name}` : 'Inventaire des paillettes stockées'} bodyClass="p-0"
          actions={<div className="flex h-8 items-center gap-2 rounded border border-line px-2"><Search size={13} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code, nom, n° de dossier…" className="w-48 bg-transparent outline-none" aria-label="Rechercher une paillette" /></div>}>
          <Table head={['Code', 'Titulaire', 'Contenu', 'Emplacement', 'Congelée le', 'Consentement', '']}>
            {(straws.data ?? []).map((s) => (
              <tr key={s.id}>
                <Td className="num font-semibold">{s.code}</Td>
                <Td><Link to={`/patients/${s.dossier.id}`} className="hover:underline">{s.dossier.woman.firstName} {s.dossier.woman.lastName}{s.dossier.partner && ` & ${s.dossier.partner.firstName}`}</Link><div className="num text-[11px] text-muted">{s.dossier.number}</div></Td>
                <Td><Badge tone={s.type === 'EMBRYON' ? 'violet' : s.type === 'OVOCYTE' ? 'info' : 'neutral'}>{typeLabel[s.type]}</Badge><div className="text-[11px] text-muted">{s.detail}</div>{s.pgt && <div className="mt-0.5"><PgtBadge pgt={s.pgt} /></div>}</Td>
                <Td className="num text-xs">{s.tank.code} / {s.canister} / canne {s.cane} / #{s.position}</Td>
                <Td className="num">{new Date(s.frozenAt).toLocaleDateString('fr-FR')}</Td>
                <Td>{s.conservation ? <Badge tone={consentMeta[s.conservation]?.tone ?? 'neutral'}>{consentMeta[s.conservation]?.label ?? s.conservation}</Badge> : <span className="text-xs text-muted">—</span>}</Td>
                <Td><div className="flex justify-end gap-1"><Button size="sm" icon={<Exit size={12} />} onClick={() => setReleasing(s)}>Sortir</Button><Button size="sm" variant="ghost" aria-label="Historique" title="Historique" onClick={() => setHistory(s)}><History size={13} /></Button></div></Td>
              </tr>
            ))}
            {!straws.loading && (straws.data ?? []).length === 0 && <tr><Td className="py-10 text-center text-muted">Aucune paillette.</Td></tr>}
          </Table>
        </Card>
      </div>

      {reading && <ReadingDialog tank={reading} onClose={() => setReading(null)} onDone={() => { setReading(null); reload(); }} />}
      {depositing && <DepositDialog tanks={tanks.data ?? []} onClose={() => setDepositing(false)} onDone={() => { setDepositing(false); reload(); }} />}
      {releasing && <ReleaseDialog straw={releasing} onClose={() => setReleasing(null)} onDone={() => { setReleasing(null); reload(); }} />}
      {history && <HistoryDialog straw={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

function TankMap({ tank }: { tank: ApiTank }) {
  const { data } = useAsync(() => api.get<{ canisters: Record<string, Record<string, ApiStraw[]>> }>(`/tanks/${tank.id}/map`), [tank.id]);
  const canisters = Object.entries(data?.canisters ?? {});
  return (
    <Card title={`Plan · ${tank.name}`} subtitle="Canisters › cannes › positions occupées">
      {canisters.length === 0 && <p className="py-6 text-center text-xs text-muted">Cuve vide.</p>}
      <div className="space-y-3">
        {canisters.map(([can, canes]) => (
          <div key={can}>
            <div className="mb-1 text-xs font-bold">Canister {can}</div>
            <div className="space-y-1">
              {Object.entries(canes).map(([cane, list]) => (
                <div key={cane} className="flex items-center gap-2">
                  <span className="num w-14 text-[11px] text-muted">canne {cane}</span>
                  <div className="flex gap-1">
                    {Array.from({ length: 6 }, (_, i) => {
                      const s = list.find((x) => x.position === i + 1);
                      return <span key={i} title={s ? `${s.code} · ${(s as unknown as { dossier: { woman: { lastName: string } } }).dossier.woman.lastName}` : 'Libre'} className={cx('num flex h-6 w-6 items-center justify-center rounded text-[10px]', s ? 'bg-brand-600 text-white' : 'border border-dashed border-line text-muted')}>{i + 1}</span>;
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ReadingDialog({ tank, onClose, onDone }: { tank: ApiTank; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const [temp, setTemp] = useState('-196');
  const [ln2, setLn2] = useState(String(tank.last?.ln2Pct ?? 80));
  return (
    <Modal open onClose={onClose} title={`Relevé · ${tank.name}`}
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" onClick={async () => {
        try { const r = await api.post<{ alert: boolean }>(`/tanks/${tank.id}/readings`, { tempC: Number(temp.replace(',', '.')), ln2Pct: Number(ln2) }); toast(r.alert ? 'Relevé enregistré · niveau critique' : 'Relevé enregistré', r.alert ? 'bad' : 'good'); onDone(); }
        catch (e) { toast((e as Error).message, 'bad'); }
      }}>Enregistrer</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Température (°C)"><input id="r-temp" className={cx(inputCls, 'num')} value={temp} onChange={(e) => setTemp(e.target.value)} /></Field>
        <Field label="Niveau d'azote (%)"><input id="r-ln2" type="number" min={0} max={100} className={cx(inputCls, 'num')} value={ln2} onChange={(e) => setLn2(e.target.value)} /></Field>
      </div>
      <p className="mt-2 text-[11px] text-muted">Alerte automatique sous 30 % d'azote ou au-dessus de −150 °C.</p>
    </Modal>
  );
}

export interface DepositPreset { dossier?: ApiDossier; type?: StrawType; detail?: string; code?: string }
export function DepositDialog({ tanks, onClose, onDone, preset }: { tanks: ApiTank[]; onClose: () => void; onDone: (straw?: ApiStraw) => void; preset?: DepositPreset }) {
  const { toast } = useApp();
  const usable = tanks.filter((t) => t.status === 'ACTIVE' || t.status === 'QUARANTAINE');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<ApiDossier[]>([]);
  const [dossier, setDossier] = useState<ApiDossier | null>(preset?.dossier ?? null);
  const [f, setF] = useState({ code: preset?.code ?? '', type: preset?.type ?? ('EMBRYON' as StrawType), detail: preset?.detail ?? '', frozenAt: new Date().toISOString().slice(0, 10), tankId: usable[0]?.id ?? '', canister: '', cane: '', position: '' });
  const [witnessing, setWitnessing] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (dossier) return;
    const t = setTimeout(() => { api.get<ApiDossier[]>(`/dossiers${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => setResults(r.slice(0, 5))).catch(() => setResults([])); }, 200);
    return () => clearTimeout(t);
  }, [q, dossier]);
  useEffect(() => {
    if (!f.tankId) return;
    api.get<{ canister: string; cane: string; position: number }>(`/tanks/${f.tankId}/free-slot`).then((s) => setF((x) => ({ ...x, canister: s.canister, cane: s.cane, position: String(s.position) }))).catch(() => {});
  }, [f.tankId]);
  const ready = dossier && f.code.trim().length >= 3 && f.tankId && f.canister && f.cane && Number(f.position) > 0;

  const deposit = async (w: ApiWitness) => {
    setWitnessing(false); setError('');
    try {
      const created = await api.post<ApiStraw>('/straws', { code: f.code.trim(), dossierId: dossier!.id, type: f.type, detail: f.detail || undefined, frozenAt: f.frozenAt, tankId: f.tankId, canister: f.canister, cane: f.cane, position: Number(f.position), witnessEventId: w.id });
      toast(`Paillette ${f.code} déposée · contrôle témoin tracé`);
      onDone(created);
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <>
      <Modal open={!witnessing} onClose={onClose} title={<span className="flex items-center gap-2"><Snowflake size={16} />Déposer une paillette</span>} width="max-w-xl"
        footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!ready} onClick={() => setWitnessing(true)}>Passer au double contrôle</Button></>}>
        <div className="space-y-3">
          <Field label="Dossier">
            {dossier ? <div className="flex items-center justify-between rounded border border-brand-300 bg-brand-50 px-3 py-1.5 text-[13px] dark:bg-brand-900/30"><b>{dossier.woman.firstName} {dossier.woman.lastName} <span className="num text-xs font-normal text-muted">{dossier.number}</span></b><Button size="sm" variant="ghost" onClick={() => setDossier(null)}>Changer</Button></div> : (
              <div><input id="dep-dossier" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un dossier…" />
                <ul className="mt-1 rounded border border-line">{results.map((d) => <li key={d.id}><button className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-sunken" onClick={() => setDossier(d)}>{d.woman.firstName} {d.woman.lastName}{d.partner && ` & ${d.partner.firstName}`} <span className="num text-[11px] text-muted">{d.number}</span></button></li>)}</ul></div>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Code de la paillette (étiquette)"><input id="dep-code" className={cx(inputCls, 'num')} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="ex. CRY-26-0042" /></Field>
            <Field label="Contenu"><select id="dep-type" className={inputCls} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as StrawType })}>{(Object.keys(typeLabel) as StrawType[]).map((t) => <option key={t} value={t}>{typeLabel[t]}</option>)}</select></Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Détail"><input id="dep-detail" className={inputCls} value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} placeholder="ex. Blasto J5 4AB" /></Field>
            <Field label="Date de congélation"><input id="dep-date" type="date" className={inputCls} value={f.frozenAt} onChange={(e) => setF({ ...f, frozenAt: e.target.value })} /></Field>
          </div>
          <Field label="Cuve"><select id="dep-tank" className={inputCls} value={f.tankId} onChange={(e) => setF({ ...f, tankId: e.target.value })}>{usable.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.code}) · {t.content ?? ''}</option>)}</select></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Canister"><input id="dep-can" className={cx(inputCls, 'num')} value={f.canister} onChange={(e) => setF({ ...f, canister: e.target.value.toUpperCase() })} /></Field>
            <Field label="Canne"><input id="dep-cane" className={cx(inputCls, 'num')} value={f.cane} onChange={(e) => setF({ ...f, cane: e.target.value })} /></Field>
            <Field label="Position"><input id="dep-pos" type="number" min={1} className={cx(inputCls, 'num')} value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field>
          </div>
          <p className="text-[11px] text-muted">Le premier emplacement libre est proposé automatiquement.</p>
          {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
        </div>
      </Modal>
      {witnessing && dossier && <WitnessDialog step="Dépôt en cuve" detail={`${dossier.woman.firstName} ${dossier.woman.lastName} · ${f.code} → ${f.canister}/${f.cane}/#${f.position}`} expected={[f.code.trim(), dossier.number]} onClose={() => setWitnessing(false)} onVerified={deposit} />}
    </>
  );
}

function ReleaseDialog({ straw, onClose, onDone }: { straw: ApiStraw; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const [status, setStatus] = useState<Exclude<StrawStatus, 'STOCKEE'>>('DECONGELEE');
  const [reason, setReason] = useState('');
  const [witnessing, setWitnessing] = useState(false);
  const [error, setError] = useState('');
  const [pgtAck, setPgtAck] = useState(false);
  const pgtStop = status === 'DECONGELEE' && !!straw.pgt && pgtBlocks(straw.pgt.result);
  const release = async (w: ApiWitness) => {
    setWitnessing(false); setError('');
    try { await api.post(`/straws/${straw.id}/release`, { status, witnessEventId: w.id, reason: reason || undefined, pgtAck: pgtAck || undefined }); toast(`${straw.code} : ${releaseLabel[status].toLowerCase()} enregistrée`); onDone(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <>
      <Modal open={!witnessing} onClose={onClose} title={`Sortie de cuve · ${straw.code}`}
        footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant={status === 'DETRUITE' ? 'danger' : 'primary'} disabled={pgtStop || (status === 'DECONGELEE' && pgtNeedsAck(straw.pgt?.result) && !pgtAck)} onClick={() => setWitnessing(true)}>Passer au double contrôle</Button></>}>
        <p className="text-[13px]">{straw.dossier.woman.firstName} {straw.dossier.woman.lastName} · {typeLabel[straw.type]} {straw.detail} · <span className="num">{straw.tank.code}/{straw.canister}/{straw.cane}/#{straw.position}</span></p>
        <div className="mt-3 space-y-1.5">
          {(Object.keys(releaseLabel) as (keyof typeof releaseLabel)[]).map((s) => (
            <label key={s} className={cx('flex cursor-pointer items-center gap-2 rounded border px-3 py-2 text-[13px]', status === s ? (s === 'DETRUITE' ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/30' : 'border-brand-600 bg-brand-50 dark:bg-brand-900/30') : 'border-line')}>
              <input type="radio" name="release" className="accent-brand-600" checked={status === s} onChange={() => setStatus(s)} />{releaseLabel[s]}
            </label>
          ))}
        </div>
        {status === 'DECONGELEE' && straw.pgt && (
          <div className="mt-3 rounded border border-line p-2 text-[12px]">
            <div className="flex items-center gap-2"><PgtBadge pgt={straw.pgt} /><span className="num text-muted">{straw.pgt.tubeCode}</span>{straw.pgt.detail && <span>· {straw.pgt.detail}</span>}</div>
            {pgtStop && <p className="mt-1 text-rose-700 dark:text-rose-300">{straw.pgt.result ? 'Embryon non transférable : décongélation impossible.' : 'Résultat du laboratoire de génétique en attente : décongélation impossible.'}</p>}
            {pgtNeedsAck(straw.pgt.result) && <label className="mt-1 flex items-start gap-2"><input type="checkbox" checked={pgtAck} onChange={(e) => setPgtAck(e.target.checked)} className="mt-0.5" /><span>Le couple a été informé du résultat et accepte la décongélation de cet embryon.</span></label>}
          </div>
        )}
        {status === 'DETRUITE' && <p className="mt-2 rounded bg-rose-50 p-2 text-[11px] text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">Possible uniquement si le couple a signé un arrêt de conservation, confirmé après le délai de réflexion.</p>}
        <Field label="Motif / commentaire"><input id="rel-reason" className={cx(inputCls, 'mt-3')} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ex. TEC du 02/12" /></Field>
        {error && <p role="alert" className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      </Modal>
      {witnessing && <WitnessDialog step={`Sortie de cuve · ${releaseLabel[status]}`} detail={`${straw.dossier.woman.firstName} ${straw.dossier.woman.lastName} · ${straw.code}`} expected={[straw.code, straw.dossier.number]} onClose={() => setWitnessing(false)} onVerified={release} />}
    </>
  );
}

function HistoryDialog({ straw, onClose }: { straw: ApiStraw; onClose: () => void }) {
  const { data } = useAsync(() => api.get<{ id: string; at: string; action: string; user: string; data: Record<string, unknown> | null }[]>(`/straws/${straw.id}/history`), [straw.id]);
  return (
    <Modal open onClose={onClose} title={`Historique · ${straw.code}`}>
      <ol className="relative space-y-3 border-l border-line pl-4">
        {(data ?? []).map((h) => (
          <li key={h.id}>
            <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-brand-600" />
            <div className="text-[13px] font-semibold">{actionLabel[h.action] ?? h.action}</div>
            <div className="text-[11px] text-muted">{new Date(h.at).toLocaleString('fr-FR')} · {h.user}{h.data?.place ? ` · ${String(h.data.place)}` : ''}{h.data?.status ? ` · ${String(h.data.status).toLowerCase()}` : ''}</div>
          </li>
        ))}
        {data && data.length === 0 && <li className="text-xs text-muted">Aucun mouvement enregistré depuis la mise en service (paillette importée).</li>}
      </ol>
    </Modal>
  );
}
