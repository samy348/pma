import { useEffect, useState } from 'react';
import { Dna, FlaskConical, Send, Snowflake, Truck } from 'lucide-react';
import {
  api, type ApiDossier, type ApiPgtBiopsy, type ApiPgtShipment, type ApiPgtWorkItem, type ApiTank, type ApiWitness, type PgtIndication, type PgtResult,
} from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { Alert, Badge, Button, Card, Field, Metric, Modal, PageHeader, Table, Td, Tabs, inputCls, cx } from '../../components/ui';
import { WitnessDialog } from '../../components/WitnessDialog';
import { PGT_RESULTS, PgtBadge, pgtIndicationLabel, pgtResultLabel, pgtResultTone } from '../../components/pgt';
import { DepositDialog } from './CryobanqueApi';

const fmt = (iso: string, tz: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' });
const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
const tubeOf = (w: ApiPgtWorkItem, label: string) => `PGT-${w.number.slice(4)}-${w.attempt}-${label}`;
type Work = ApiPgtWorkItem['embryos'][number];

export default function PgtApi() {
  const { me } = useAuth();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const canWrite = me?.role === 'EMBRYOLOGISTE' || me?.role === 'MEDECIN';
  const [tab, setTab] = useState<'poste' | 'envois'>('poste');
  const work = useAsync(() => api.get<ApiPgtWorkItem[]>('/pgt/worklist'), []);
  const biopsies = useAsync(() => api.get<ApiPgtBiopsy[]>('/pgt/biopsies'), []);
  const shipments = useAsync(() => api.get<ApiPgtShipment[]>('/pgt/shipments'), []);
  const reload = () => { void work.reload(); void biopsies.reload(); void shipments.reload(); };
  const all = biopsies.data ?? [];
  const toShip = all.filter((b) => b.status === 'BIOPSIE');
  const awaiting = all.filter((b) => b.status === 'ENVOYE');
  const done = all.filter((b) => b.status === 'RESULTAT');
  const toBiopsy = (work.data ?? []).reduce((n, w) => n + w.embryos.filter((e) => !e.biopsy).length, 0);
  const conclusive = done.filter((b) => b.result !== 'NON_CONCLUANT');
  const transferable = conclusive.filter((b) => b.result === 'EUPLOIDE' || b.result === 'INDEMNE').length;

  return (
    <div className="space-y-4">
      <PageHeader title="Diagnostic préimplantatoire (PGT)" subtitle="Biopsie du trophectoderme J5–J7 sous double contrôle, vitrification, envoi au laboratoire de génétique partenaire, résultats et contrôle avant transfert"
        actions={<Badge tone="violet"><Dna size={12} className="mr-1 inline" />Laboratoire</Badge>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Embryons à biopsier" value={toBiopsy} tone={toBiopsy ? 'warn' : undefined} />
        <Metric label="Prélèvements à envoyer" value={toShip.length} tone={toShip.length ? 'warn' : undefined} />
        <Metric label="Résultats attendus" value={awaiting.length} />
        <Metric label="Euploïdes / indemnes" value={conclusive.length ? Math.round((transferable / conclusive.length) * 100) : '—'} unit={conclusive.length ? `% (${transferable}/${conclusive.length})` : undefined} />
      </div>
      {awaiting.filter((b) => b.shipment && daysSince(b.shipment.sentAt) > 21).length > 0 && (
        <Alert tone="warn" title={`${awaiting.filter((b) => b.shipment && daysSince(b.shipment.sentAt) > 21).length} résultat(s) attendu(s) depuis plus de 3 semaines`}>Relancer le laboratoire de génétique.</Alert>
      )}
      <Tabs value={tab} onChange={setTab} items={[{ id: 'poste', label: 'Poste de biopsie' }, { id: 'envois', label: `Envois et résultats${awaiting.length ? ` (${awaiting.length})` : ''}` }]} />
      {tab === 'poste'
        ? <Poste work={work.data ?? []} loading={work.loading} toShip={toShip} shipments={shipments.data ?? []} canWrite={canWrite} tz={tz} onChanged={reload} />
        : <Envois awaiting={awaiting} done={done} shipments={shipments.data ?? []} canWrite={canWrite} tz={tz} onChanged={reload} />}
    </div>
  );
}

// ───────── Poste de biopsie ─────────
function Poste({ work, loading, toShip, shipments, canWrite, tz, onChanged }: { work: ApiPgtWorkItem[]; loading: boolean; toShip: ApiPgtBiopsy[]; shipments: ApiPgtShipment[]; canWrite: boolean; tz: string; onChanged: () => void }) {
  const { toast } = useApp();
  const tanks = useAsync(() => api.get<ApiTank[]>('/tanks'), []);
  const [biopsy, setBiopsy] = useState<{ w: ApiPgtWorkItem; e: Work } | null>(null);
  const [vitrify, setVitrify] = useState<{ biopsyId: string; dossier: ApiDossier; detail: string } | null>(null);
  const [shipping, setShipping] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => { setSelected((s) => s.filter((id) => toShip.some((b) => b.id === id && b.strawId))); }, [toShip]);

  const openVitrify = async (biopsyId: string, dossierId: string, detail: string) => {
    try { setVitrify({ biopsyId, dossier: await api.get<ApiDossier>(`/dossiers/${dossierId}`), detail }); } catch (e) { toast((e as Error).message, 'bad'); }
  };
  const linkStraw = async (biopsyId: string, strawId?: string) => {
    setVitrify(null);
    if (!strawId) return;
    try { await api.post(`/pgt/biopsies/${biopsyId}/straw`, { strawId }); toast('Embryon biopsié vitrifié · paillette rattachée au prélèvement'); onChanged(); } catch (e) { toast((e as Error).message, 'bad'); }
  };

  return (
    <div className="space-y-4">
      {work.map((w) => (
        <Card key={w.cycleId} title={<span className="flex flex-wrap items-center gap-2"><a href={`#/patients/${w.dossierId}`} className="hover:underline">{w.patient}</a><span className="num text-[11px] font-normal text-muted">{w.number} · {w.age} ans · {w.technique} n°{w.attempt}</span></span>}
          actions={<Badge tone={w.consent === 'SIGNE' ? 'good' : 'bad'}>{w.consent === 'SIGNE' ? 'Consentement PGT signé' : 'Consentement PGT non signé'}</Badge>} bodyClass="p-0">
          {w.consent !== 'SIGNE' && <p className="border-b border-line bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">Biopsie impossible tant que le consentement au diagnostic préimplantatoire n’est pas signé par le couple.</p>}
          <Table head={['Embryon', 'Grade', 'Tube', 'Cellules', 'Paillette', 'Statut', '']}>
            {w.embryos.map((e) => {
              const b = e.biopsy;
              const expansionOk = /^[3-6][A-C][A-C]$/.test(e.grade ?? '');
              return (
                <tr key={e.id}>
                  <Td className="font-semibold">{e.label} <span className="text-[11px] font-normal text-muted">J{e.day}</span></Td>
                  <Td className="num">{e.grade ?? '—'}</Td>
                  <Td className="num text-xs">{b?.tubeCode ?? <span className="text-muted">{tubeOf(w, e.label)}</span>}</Td>
                  <Td className="num">{b?.cells ?? '—'}</Td>
                  <Td className="num text-xs">{b?.strawCode ?? '—'}</Td>
                  <Td>{!b ? (expansionOk ? <Badge tone="warn">À biopsier</Badge> : <Badge tone="neutral">Expansion insuffisante</Badge>) : b.status === 'BIOPSIE' ? <Badge tone="info">{b.strawId ? 'Vitrifié, à envoyer' : 'Biopsié, à vitrifier'}</Badge> : <PgtBadge pgt={b} />}</Td>
                  <Td>
                    {canWrite && !b && <Button size="sm" disabled={w.consent !== 'SIGNE' || !expansionOk} title={!expansionOk ? 'Blastocyste d’expansion 3 ou plus requis' : undefined} onClick={() => setBiopsy({ w, e })}>Biopsier</Button>}
                    {canWrite && b && !b.strawId && <Button size="sm" icon={<Snowflake size={12} />} onClick={() => void openVitrify(b.id, w.dossierId, `Blasto J${e.day} ${e.grade ?? ''} · biopsié (${b.tubeCode})`)}>Vitrifier</Button>}
                  </Td>
                </tr>
              );
            })}
          </Table>
        </Card>
      ))}
      {!loading && work.length === 0 && <Card><p className="py-6 text-center text-muted">Aucun embryon désigné pour une biopsie. La désignation se fait au laboratoire d’embryologie (devenir « Biopsie PGT »).</p></Card>}

      <Card title="Prélèvements à envoyer" subtitle="Seuls les prélèvements dont l’embryon est vitrifié peuvent partir"
        actions={canWrite && <Button size="sm" variant="primary" icon={<Send size={13} />} disabled={!selected.length} onClick={() => setShipping(true)}>Préparer l’envoi ({selected.length})</Button>} bodyClass="p-0">
        <Table head={['', 'Tube', 'Patiente', 'Embryon', 'Indication', 'Biopsié le', 'Paillette']}>
          {toShip.map((b) => (
            <tr key={b.id}>
              <Td><input type="checkbox" aria-label={`Sélectionner ${b.tubeCode}`} disabled={!b.strawId || !canWrite} checked={selected.includes(b.id)} onChange={(ev) => setSelected(ev.target.checked ? [...selected, b.id] : selected.filter((x) => x !== b.id))} /></Td>
              <Td className="num text-xs font-semibold">{b.tubeCode}</Td>
              <Td>{b.dossier.patient}<div className="num text-[11px] text-muted">{b.dossier.number}</div></Td>
              <Td>{b.embryo?.label} · {b.embryo?.grade}</Td>
              <Td className="text-xs">{b.indication.replace('_', '-')}</Td>
              <Td className="num">{fmt(b.biopsiedAt, tz)}</Td>
              <Td className="num text-xs">{b.straw?.code ?? <Badge tone="warn">à vitrifier</Badge>}</Td>
            </tr>
          ))}
          {toShip.length === 0 && <tr><Td className="py-6 text-center text-muted">Aucun prélèvement en attente d’envoi.</Td></tr>}
        </Table>
      </Card>

      {biopsy && <BiopsyDialog w={biopsy.w} e={biopsy.e} onClose={() => setBiopsy(null)} onDone={(bx) => { setBiopsy(null); onChanged(); void openVitrify(bx.id, biopsy.w.dossierId, `Blasto J${biopsy.e.day} ${biopsy.e.grade ?? ''} · biopsié (${bx.tubeCode})`); }} />}
      {vitrify && <DepositDialog tanks={tanks.data ?? []} preset={{ dossier: vitrify.dossier, type: 'EMBRYON', detail: vitrify.detail }} onClose={() => setVitrify(null)} onDone={(s) => void linkStraw(vitrify.biopsyId, s?.id)} />}
      {shipping && <ShipDialog rows={toShip.filter((b) => selected.includes(b.id))} lastLab={shipments[0]?.lab} onClose={() => setShipping(false)} onDone={() => { setShipping(false); setSelected([]); onChanged(); }} />}
    </div>
  );
}

function BiopsyDialog({ w, e, onClose, onDone }: { w: ApiPgtWorkItem; e: Work; onClose: () => void; onDone: (b: { id: string; tubeCode: string }) => void }) {
  const { toast } = useApp();
  const [indication, setIndication] = useState<PgtIndication>('PGT_A');
  const [cells, setCells] = useState('6');
  const [witnessing, setWitnessing] = useState(false);
  const [error, setError] = useState('');
  const tube = tubeOf(w, e.label);
  const n = Number(cells);
  const submit = async (wit: ApiWitness) => {
    setWitnessing(false); setError('');
    try {
      const r = await api.post<{ id: string; tubeCode: string; warning: string | null }>(`/cycles/${w.cycleId}/pgt/biopsies`, { embryoLabel: e.label, indication, cells: n, witnessEventId: wit.id });
      toast(r.warning ? `${e.label} biopsié · ${r.warning}` : `${e.label} biopsié · tube ${r.tubeCode} · vitrifier sans attendre`, r.warning ? 'info' : undefined);
      onDone(r);
    } catch (err) { setError((err as Error).message); }
  };
  return (
    <>
      <Modal open={!witnessing} onClose={onClose} title={`Biopsie · ${w.patient} · ${e.label} (${e.grade})`}
        footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!(n >= 1 && n <= 20)} onClick={() => setWitnessing(true)}>Passer au double contrôle</Button></>}>
        <div className="space-y-3">
          <Field label="Indication"><select id="bx-ind" className={inputCls} value={indication} onChange={(ev) => setIndication(ev.target.value as PgtIndication)}>{(Object.keys(pgtIndicationLabel) as PgtIndication[]).map((k) => <option key={k} value={k}>{pgtIndicationLabel[k]}</option>)}</select></Field>
          <Field label="Cellules du trophectoderme prélevées" hint="Habituellement 5 à 10"><input id="bx-cells" type="number" min={1} max={20} className={inputCls} value={cells} onChange={(ev) => setCells(ev.target.value)} /></Field>
          <p className="rounded bg-sunken p-2 text-[12px]">Étiquette du tube : <b className="num">{tube}</b>. Le témoin scanne la boîte de culture et le tube.</p>
          {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
        </div>
      </Modal>
      {witnessing && <WitnessDialog step="Biopsie PGT · embryon → tube" detail={`${w.patient} · ${e.label} → ${tube}`} expected={[tube]} onClose={() => setWitnessing(false)} onVerified={submit} />}
    </>
  );
}

function ShipDialog({ rows, lastLab, onClose, onDone }: { rows: ApiPgtBiopsy[]; lastLab?: string; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const { me } = useAuth();
  const [lab, setLab] = useState(lastLab ?? '');
  const [carrier, setCarrier] = useState('DHL Express');
  const [tracking, setTracking] = useState('');
  const submit = async () => {
    try {
      const s = await api.post<ApiPgtShipment>('/pgt/shipments', { lab: lab.trim(), carrier: carrier || undefined, tracking: tracking || undefined, biopsyIds: rows.map((r) => r.id) });
      toast(`Envoi ${s.number} enregistré · ${s.count} tube(s)`);
      printManifest(s, rows, me?.clinic.name ?? '');
      onDone();
    } catch (e) { toast((e as Error).message, 'bad'); }
  };
  return (
    <Modal open onClose={onClose} title={`Envoi au laboratoire de génétique · ${rows.length} tube(s)`}
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" icon={<Truck size={14} />} disabled={lab.trim().length < 3} onClick={submit}>Enregistrer et imprimer le bordereau</Button></>}>
      <div className="space-y-3">
        <Field label="Laboratoire de génétique"><input id="sh-lab" className={inputCls} value={lab} onChange={(e) => setLab(e.target.value)} placeholder="Nom et ville du laboratoire" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Transporteur"><input id="sh-carrier" className={inputCls} value={carrier} onChange={(e) => setCarrier(e.target.value)} /></Field>
          <Field label="Numéro de suivi"><input id="sh-tracking" className={inputCls} value={tracking} onChange={(e) => setTracking(e.target.value)} /></Field>
        </div>
        <ul className="rounded border border-line text-[12px]">{rows.map((r) => <li key={r.id} className="flex justify-between border-b border-line px-3 py-1 last:border-0"><span className="num font-semibold">{r.tubeCode}</span><span className="text-muted">{r.indication.replace('_', '-')} · {r.cells} cellules</span></li>)}</ul>
      </div>
    </Modal>
  );
}

// ───────── Envois et résultats ─────────
function Envois({ awaiting, done, shipments, canWrite, tz, onChanged }: { awaiting: ApiPgtBiopsy[]; done: ApiPgtBiopsy[]; shipments: ApiPgtShipment[]; canWrite: boolean; tz: string; onChanged: () => void }) {
  const [entering, setEntering] = useState<ApiPgtBiopsy | null>(null);
  return (
    <div className="space-y-4">
      <Card title="Résultats attendus" bodyClass="p-0">
        <Table head={['Tube', 'Patiente', 'Embryon', 'Envoi', 'Délai', 'Paillette', '']}>
          {awaiting.map((b) => (
            <tr key={b.id}>
              <Td className="num text-xs font-semibold">{b.tubeCode}</Td>
              <Td>{b.dossier.patient}<div className="num text-[11px] text-muted">{b.dossier.number}</div></Td>
              <Td>{b.embryo?.label} · {b.embryo?.grade}<div className="text-[11px] text-muted">{b.indication.replace('_', '-')}</div></Td>
              <Td className="text-xs">{b.shipment?.number}<div className="text-[11px] text-muted">{b.shipment?.lab}</div></Td>
              <Td className={cx('num', b.shipment && daysSince(b.shipment.sentAt) > 21 && 'font-semibold text-amber-600')}>{b.shipment ? `${daysSince(b.shipment.sentAt)} j` : '—'}</Td>
              <Td className="num text-xs">{b.straw?.code}</Td>
              <Td>{canWrite && <Button size="sm" onClick={() => setEntering(b)}>Saisir le résultat</Button>}</Td>
            </tr>
          ))}
          {awaiting.length === 0 && <tr><Td className="py-6 text-center text-muted">Aucun résultat attendu.</Td></tr>}
        </Table>
      </Card>
      <Card title="Résultats reçus" bodyClass="p-0">
        <Table head={['Tube', 'Patiente', 'Embryon', 'Résultat', 'Détail', 'Reçu le', 'Paillette']}>
          {done.map((b) => (
            <tr key={b.id}>
              <Td className="num text-xs font-semibold">{b.tubeCode}</Td>
              <Td>{b.dossier.patient}</Td>
              <Td>{b.embryo?.label} · {b.embryo?.grade}</Td>
              <Td><Badge tone={pgtResultTone[b.result!]}>{pgtResultLabel[b.result!]}</Badge></Td>
              <Td className="text-xs">{b.resultDetail ?? '—'}</Td>
              <Td className="num">{b.resultAt ? fmt(b.resultAt, tz) : '—'}</Td>
              <Td className="num text-xs">{b.straw ? `${b.straw.code}${b.straw.status !== 'STOCKEE' ? ` (${b.straw.status.toLowerCase()})` : ''}` : '—'}</Td>
            </tr>
          ))}
          {done.length === 0 && <tr><Td className="py-6 text-center text-muted">Aucun résultat.</Td></tr>}
        </Table>
      </Card>
      <Card title="Envois" bodyClass="p-0">
        <Table head={['Numéro', 'Laboratoire', 'Transporteur', 'Envoyé le', 'Résultats']}>
          {shipments.map((s) => (
            <tr key={s.id}>
              <Td className="num font-semibold">{s.number}</Td><Td>{s.lab}</Td>
              <Td className="text-xs">{s.carrier ?? '—'}{s.tracking && <div className="num text-[11px] text-muted">{s.tracking}</div>}</Td>
              <Td className="num">{fmt(s.sentAt, tz)}</Td>
              <Td><Badge tone={s.results === s.count ? 'good' : 'info'}>{s.results}/{s.count}</Badge></Td>
            </tr>
          ))}
          {shipments.length === 0 && <tr><Td className="py-6 text-center text-muted">Aucun envoi.</Td></tr>}
        </Table>
      </Card>
      {entering && <ResultDialog b={entering} onClose={() => setEntering(null)} onDone={() => { setEntering(null); onChanged(); }} />}
    </div>
  );
}

function ResultDialog({ b, onClose, onDone }: { b: ApiPgtBiopsy; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const options = PGT_RESULTS[b.indication];
  const [result, setResult] = useState<PgtResult>(options[0]);
  const [detail, setDetail] = useState('');
  const submit = async () => {
    try { await api.post(`/pgt/biopsies/${b.id}/result`, { result, detail: detail.trim() || undefined }); toast(`${b.tubeCode} : ${pgtResultLabel[result].toLowerCase()}`); onDone(); } catch (e) { toast((e as Error).message, 'bad'); }
  };
  return (
    <Modal open onClose={onClose} title={`Résultat · ${b.tubeCode}`}
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" icon={<FlaskConical size={14} />} disabled={result === 'MOSAIQUE' && detail.trim().length < 3} onClick={submit}>Enregistrer</Button></>}>
      <div className="space-y-3">
        <p className="text-[13px]">{b.dossier.patient} · {b.embryo?.label} {b.embryo?.grade} · {pgtIndicationLabel[b.indication]}</p>
        <Field label="Résultat" group>
          <div role="radiogroup" className="grid grid-cols-2 gap-1.5">
            {options.map((r) => (
              <label key={r} className={cx('flex cursor-pointer items-center gap-2 rounded border px-3 py-2 text-[13px]', result === r ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30' : 'border-line')}>
                <input type="radio" name="pgt-result" checked={result === r} onChange={() => setResult(r)} />{pgtResultLabel[r]}
              </label>
            ))}
          </div>
        </Field>
        <Field label={result === 'MOSAIQUE' ? 'Chromosome(s) et taux de mosaïcisme (obligatoire)' : 'Détail du compte rendu'}><input id="res-detail" className={inputCls} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder={result === 'ANEUPLOIDE' ? 'ex. trisomie 16' : result === 'MOSAIQUE' ? 'ex. chromosome 7, 30 %' : ''} /></Field>
        {(result === 'ANEUPLOIDE' || result === 'ATTEINT') && <p className="rounded bg-rose-50 p-2 text-[11px] text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">L’embryon ne pourra être ni décongelé ni transféré. Son devenir relève du consentement du couple.</p>}
        {(result === 'MOSAIQUE' || result === 'NON_CONCLUANT') && <p className="rounded bg-amber-50 p-2 text-[11px] text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">Un transfert restera possible après information du couple, avec accord explicite et justification écrite.</p>}
      </div>
    </Modal>
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

function printManifest(s: ApiPgtShipment, rows: ApiPgtBiopsy[], clinic: string) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bordereau ${esc(s.number)}</title>
    <style>body{font:13px system-ui,sans-serif;max-width:760px;margin:24px auto;color:#111}h1{font-size:18px;margin:0 0 4px}.m{color:#666}
    table{width:100%;border-collapse:collapse;margin-top:14px}td,th{border:1px solid #bbb;padding:6px;text-align:left}th{background:#f3f3f3}.s{margin-top:36px;display:flex;justify-content:space-between}@media print{button{display:none}}</style></head><body>
    <h1>${esc(clinic)} · Bordereau d’envoi PGT ${esc(s.number)}</h1>
    <p class="m">Destinataire : ${esc(s.lab)} · ${esc(s.carrier ?? '')} ${esc(s.tracking ?? '')} · ${new Date(s.sentAt).toLocaleDateString('fr-FR')}</p>
    <table><thead><tr><th>Tube</th><th>Indication</th><th>Jour</th><th>Cellules</th><th>Date de biopsie</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><b>${esc(r.tubeCode)}</b></td><td>${esc(r.indication.replace('_', '-'))}</td><td>J${r.embryo?.day ?? ''}</td><td>${r.cells}</td><td>${new Date(r.biopsiedAt).toLocaleDateString('fr-FR')}</td></tr>`).join('')}
    </tbody></table>
    <p class="m">Les tubes sont identifiés par code ; l’identité des patients n’est pas transmise sur ce bordereau.</p>
    <div class="s"><span>Expéditeur (signature)</span><span>Transporteur (signature)</span></div>
    <button onclick="print()">Imprimer</button></body></html>`);
  w.document.close();
}

