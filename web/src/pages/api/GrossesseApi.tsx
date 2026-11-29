import { useEffect, useState } from 'react';
import { Baby, Printer, HeartPulse, AlertTriangle } from 'lucide-react';
import { api, type ApiCycleRow, type ApiPregnancy } from '../../lib/api';
import { toCouple } from '../../lib/adapters';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { Alert, Badge, Button, Card, Field, Metric, PageHeader, Table, Td, Toggle, inputCls, cx } from '../../components/ui';
import { PatientBanner } from '../../components/patient';

const fmtD = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '—');
const MILESTONES = [
  { from: 42, to: 55, label: 'Échographie de datation et de viabilité (6–7 SA)' },
  { from: 56, to: 69, label: 'Relais vers l’obstétricien, arrêt progressif du soutien lutéal (8–10 SA)' },
  { from: 77, to: 97, label: 'Échographie du 1er trimestre, clarté nucale (11–13 SA + 6 j)' },
];

export default function GrossesseApi() {
  const { me } = useAuth();
  const { toast } = useApp();
  const list = useAsync(() => api.get<ApiCycleRow[]>('/cycles?stage=GROSSESSE'), []);
  const [selId, setSelId] = useState<string>();
  const cycleId = selId ?? list.data?.[0]?.id;
  const pg = useAsync(() => (cycleId ? api.get<ApiPregnancy>(`/cycles/${cycleId}/pregnancy`) : Promise.resolve(null)), [cycleId]);
  const p = pg.data;
  const [f, setF] = useState({ sacs: '1', embryos: '1', heartbeat: true, crlMm: '', bpm: '', location: 'INTRA_UTERINE', notes: '' });
  const [obst, setObst] = useState('');
  useEffect(() => setF({ sacs: '1', embryos: '1', heartbeat: true, crlMm: '', bpm: '', location: 'INTRA_UTERINE', notes: '' }), [cycleId]);
  const isMd = me?.role === 'MEDECIN' || me?.role === 'ADMIN';

  const addEcho = async () => {
    try {
      await api.post(`/cycles/${cycleId}/pregnancy-echos`, { sacs: Number(f.sacs), embryos: Number(f.embryos), heartbeat: f.heartbeat, crlMm: f.crlMm ? Number(f.crlMm.replace(',', '.')) : undefined, bpm: f.bpm ? Number(f.bpm) : undefined, location: f.location, notes: f.notes || undefined });
      toast('Échographie enregistrée · terme recalculé'); void pg.reload();
    } catch (e) { toast((e as Error).message, 'bad'); }
  };
  const close = async (outcome: 'NAISSANCE' | 'FAUSSE_COUCHE' | 'GEU') => {
    try { await api.post(`/cycles/${cycleId}/close`, { outcome }); toast('Issue enregistrée · dossier clos'); setSelId(undefined); void list.reload(); }
    catch (e) { toast((e as Error).message, 'bad'); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Grossesse & relais obstétrical" subtitle="Échographies de datation, terme calculé (LCC ou transfert), date prévue d’accouchement, lettre de relais" />
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <Card title="Grossesses suivies" bodyClass="p-2">
          {(list.data ?? []).length === 0 && <p className="p-4 text-center text-xs text-muted">{list.loading ? 'Chargement…' : 'Aucune grossesse en cours.'}</p>}
          {(list.data ?? []).map((x) => (
            <button key={x.id} onClick={() => setSelId(x.id)} className={cx('w-full rounded-md px-3 py-2 text-left', x.id === cycleId ? 'bg-brand-50 dark:bg-brand-900/40' : 'hover:bg-sunken')}>
              <div className="text-[13px] font-semibold">{x.dossier.woman.firstName} {x.dossier.woman.lastName}</div>
              <div className="text-[11px] text-muted">{x.technique} · transfert du {fmtD(x.transferAt)}</div>
            </button>
          ))}
        </Card>
        {p ? (
          <div className="space-y-4">
            <PatientBanner c={toCouple({ ...p.dossier, currentCycle: { ...p.cycle, dossierId: p.dossier.id, attempt: 0, protocol: '', startedAt: '' } })} compact
              right={<>{p.multiple && <Badge tone="warn">Grossesse multiple</Badge>}{p.viable && <Badge tone="good"><HeartPulse size={11} />Évolutive</Badge>}</>} />
            {p.ectopic && <Alert tone="bad" title="Localisation extra-utérine ou indéterminée signalée">Prise en charge urgente d’une grossesse extra-utérine à envisager.</Alert>}
            {p.multiple && <Alert tone="warn" title="Grossesse multiple">Suivi obstétrical renforcé : à mentionner explicitement dans la lettre de relais.</Alert>}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Metric label="Terme aujourd’hui" value={p.gaTodayLabel ?? '—'} />
              <Metric label="Date prévue d’accouchement" value={fmtD(p.edd)} tone="good" />
              <Metric label="Transfert" value={`${fmtD(p.cycle.transferAt)} · ${p.cycle.embryosTransferred ?? '?'} emb.`} />
              <Metric label="Dernière β-hCG" value={p.hcg.length ? `${Number(p.hcg[p.hcg.length - 1].value).toLocaleString('fr-FR')} UI/L` : '—'} />
            </div>
            <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
              <div className="space-y-4">
                <Card title="Échographies" bodyClass="p-0">
                  <Table head={['Date', 'Terme', 'Sacs', 'Embryons', 'Activité cardiaque', 'LCC', 'Note']}>
                    {p.echos.map((e) => (
                      <tr key={e.id}>
                        <Td className="num">{fmtD(e.performedAt)}</Td>
                        <Td className="num">{e.gaLabel ?? '—'} <span className="text-[10px] text-muted">({e.gaSource})</span>{e.gapDays != null && Math.abs(e.gapDays) > 5 && <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300"><AlertTriangle size={11} className="mr-0.5 inline" />écart de {e.gapDays} j avec le transfert</div>}</Td>
                        <Td className="num">{e.sacs}</Td><Td className="num">{e.embryos}</Td>
                        <Td>{e.heartbeat ? <Badge tone="good">Présente{e.bpm ? ` · ${e.bpm} bpm` : ''}</Badge> : <Badge tone="bad">Absente</Badge>}</Td>
                        <Td className="num">{e.crlMm ? `${Number(e.crlMm)} mm` : '—'}</Td>
                        <Td className="max-w-xs text-xs text-muted">{e.location !== 'INTRA_UTERINE' ? `⚠ ${e.location === 'EXTRA_UTERINE' ? 'extra-utérine' : 'localisation indéterminée'} · ` : ''}{e.notes}</Td>
                      </tr>
                    ))}
                    {p.echos.length === 0 && <tr><Td className="py-8 text-center text-muted">Aucune échographie : la première est conseillée vers 6–7 SA.</Td></tr>}
                  </Table>
                </Card>
                <Card title="Calendrier du 1er trimestre">
                  <ol className="space-y-2">
                    {MILESTONES.map((m) => { const now = p.gaToday ?? 0; const st = now > m.to ? 'passé' : now >= m.from ? 'maintenant' : 'à venir'; return (
                      <li key={m.label} className="flex items-center gap-2 text-[13px]"><Badge tone={st === 'maintenant' ? 'brand' : st === 'passé' ? 'neutral' : 'info'}>{st}</Badge>{m.label}</li>
                    ); })}
                  </ol>
                </Card>
              </div>
              <div className="space-y-4">
                <Card title="Nouvelle échographie">
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Sacs"><input id="pe-sacs" type="number" min={0} className={cx(inputCls, 'num')} value={f.sacs} onChange={(e) => setF({ ...f, sacs: e.target.value })} /></Field>
                      <Field label="Embryons"><input id="pe-emb" type="number" min={0} className={cx(inputCls, 'num')} value={f.embryos} onChange={(e) => setF({ ...f, embryos: e.target.value })} /></Field>
                      <Field label="LCC (mm)"><input id="pe-crl" inputMode="decimal" className={cx(inputCls, 'num')} value={f.crlMm} onChange={(e) => setF({ ...f, crlMm: e.target.value })} /></Field>
                      <Field label="Fréquence (bpm)"><input id="pe-bpm" type="number" className={cx(inputCls, 'num')} value={f.bpm} onChange={(e) => setF({ ...f, bpm: e.target.value })} /></Field>
                    </div>
                    <Toggle checked={f.heartbeat} onChange={(v) => setF({ ...f, heartbeat: v })} label="Activité cardiaque présente" />
                    <Field label="Localisation"><select id="pe-loc" className={inputCls} value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })}><option value="INTRA_UTERINE">Intra-utérine</option><option value="EXTRA_UTERINE">Extra-utérine</option><option value="INDETERMINEE">Indéterminée</option></select></Field>
                    <Field label="Note"><input id="pe-notes" className={inputCls} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="ex. bichoriale biamniotique" /></Field>
                    <Button variant="primary" className="w-full" onClick={addEcho}>Enregistrer</Button>
                  </div>
                </Card>
                <Card title="Relais obstétrical">
                  {!p.relayReady && <p className="mb-2 text-xs text-muted">Conseillé une fois l’activité cardiaque confirmée, à partir de 8 SA.</p>}
                  <Field label="Obstétricien / maternité destinataire"><input id="relay-to" className={inputCls} value={obst} onChange={(e) => setObst(e.target.value)} placeholder="ex. Dr X, Hôpital de …" /></Field>
                  <Button className="mt-2 w-full" icon={<Printer size={14} />} disabled={!p.viable} onClick={() => printRelay(p, obst, me?.clinic.name ?? '', me?.name ?? '')}>Imprimer la lettre de relais</Button>
                </Card>
                <Card title={<span className="flex items-center gap-2"><Baby size={15} />Issue</span>}>
                  {!isMd ? <p className="text-xs text-muted">Réservé aux médecins.</p> : (
                    <div className="space-y-2">
                      <Button variant="primary" className="w-full" onClick={() => close('NAISSANCE')}>Naissance</Button>
                      <Button className="w-full" onClick={() => close('FAUSSE_COUCHE')}>Fausse couche</Button>
                      <Button className="w-full" onClick={() => close('GEU')}>Grossesse extra-utérine</Button>
                    </div>
                  )}
                </Card>
              </div>
            </div>
          </div>
        ) : <Card><p className="py-10 text-center text-muted">{list.loading || pg.loading ? 'Chargement…' : 'Aucune grossesse en cours.'}</p></Card>}
      </div>
    </div>
  );
}

/** Lettre de relais vers l'obstétricien (fenêtre imprimable). */
function printRelay(p: ApiPregnancy, to: string, clinic: string, doctor: string) {
  const w = window.open('', '_blank', 'width=720,height=900');
  if (!w) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const last = p.echos[p.echos.length - 1];
  const d = p.dossier;
  const items = p.cycle.transferDetails?.items?.join(', ') ?? '';
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Lettre de relais · ${esc(d.woman.lastName)}</title><style>
    body{font:14px/1.55 Georgia,serif;margin:48px;color:#111;max-width:680px} h1{font-size:18px;margin:0 0 4px} .m{color:#555;font-size:12px;font-family:system-ui,sans-serif}
    table{border-collapse:collapse;width:100%;margin:12px 0;font-family:system-ui,sans-serif;font-size:13px} td{padding:4px 8px;border-bottom:1px solid #ddd} td:first-child{color:#555;width:45%}
    .alert{border-left:4px solid #b45309;background:#fffbeb;padding:8px 12px;font-family:system-ui,sans-serif;font-size:13px} @media print{button{display:none}}</style></head><body>
    <h1>${esc(clinic)}</h1><div class="m">Centre de procréation médicalement assistée · ${new Date().toLocaleDateString('fr-FR')}</div>
    <p style="margin-top:28px">${to ? `À l’attention de ${esc(to)},` : 'Chère consœur, cher confrère,'}</p>
    <p>Je vous adresse <b>Mme ${esc(d.woman.firstName)} ${esc(d.woman.lastName)}</b>, née le ${fmtD(d.woman.birthDate)}, pour la suite du suivi d’une grossesse obtenue par <b>${esc(p.cycle.technique)}</b> dans notre centre.</p>
    ${p.multiple ? `<p class="alert"><b>Grossesse multiple</b> (${last?.embryos} embryons) : suivi renforcé recommandé.</p>` : ''}
    <table>
      <tr><td>Date du transfert</td><td>${fmtD(p.cycle.transferAt)} · ${p.cycle.embryosTransferred ?? '?'} embryon(s) ${items ? `(${esc(items)})` : ''}</td></tr>
      <tr><td>Terme au ${new Date().toLocaleDateString('fr-FR')}</td><td>${p.gaTodayLabel ?? '—'}</td></tr>
      <tr><td>Date prévue d’accouchement</td><td><b>${fmtD(p.edd)}</b> (calculée sur la date du transfert)</td></tr>
      <tr><td>β-hCG</td><td>${p.hcg.map((h) => `${Number(h.value).toLocaleString('fr-FR')} UI/L (${fmtD(h.takenAt)})`).join(' · ') || '—'}</td></tr>
      <tr><td>Dernière échographie</td><td>${last ? `${fmtD(last.performedAt)} · ${last.sacs} sac(s), ${last.embryos} embryon(s), activité cardiaque ${last.heartbeat ? 'présente' : 'absente'}${last.crlMm ? `, LCC ${Number(last.crlMm)} mm` : ''}${last.notes ? ` · ${esc(last.notes)}` : ''}` : '—'}</td></tr>
      <tr><td>Groupe sanguin</td><td>${esc(d.woman.bloodGroup ?? 'à vérifier')}</td></tr>
    </table>
    <p>Le soutien lutéal est à poursuivre jusqu’à 10 SA, sauf avis contraire. Je reste à votre disposition pour tout renseignement.</p>
    <p>Bien confraternellement,</p><p><b>${esc(doctor)}</b></p>
    <button onclick="print()">Imprimer</button></body></html>`);
  w.document.close(); w.focus();
}
