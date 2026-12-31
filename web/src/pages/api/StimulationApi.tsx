import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Wand2, Clock, CalendarCheck, Minus } from 'lucide-react';
import { api, type ApiCycle, type ApiCycleDetail, type ApiDossier } from '../../lib/api';
import { scanToFollicle, toCouple } from '../../lib/adapters';
import { useAsync } from '../../lib/useAsync';
import { useApp } from '../../lib/store';
import { fmt } from '../../lib/clinical';
import { Alert, Button, Card, Field, Metric, Modal, PageHeader, Table, Td, inputCls, cx } from '../../components/ui';
import { CycleStepper, PatientBanner } from '../../components/patient';
import { FollicleChart } from '../../components/charts';

type CycleRow = ApiCycle & { dossier: ApiDossier };

export default function StimulationApi() {
  const { toast } = useApp();
  const [params, setParams] = useSearchParams();
  const list = useAsync(() => Promise.all([api.get<CycleRow[]>('/cycles?stage=STIMULATION'), api.get<CycleRow[]>('/cycles?stage=BILAN')]).then(([a, b]) => [...a, ...b]), []);
  const cycleId = params.get('cycle') ?? list.data?.[0]?.id;
  const cy = useAsync(() => (cycleId ? api.get<ApiCycleDetail>(`/cycles/${cycleId}`) : Promise.resolve(null)), [cycleId]);
  const [entry, setEntry] = useState(false);
  const [triggerHour, setTriggerHour] = useState(22);
  const [busy, setBusy] = useState(false);

  if (list.loading && !list.data) return <div className="py-20 text-center text-muted">Chargement…</div>;
  if (!cycleId) return (
    <div>
      <PageHeader title="Monitoring de stimulation" />
      <Card><p className="py-10 text-center text-muted">Aucune stimulation en cours. Démarrez un cycle depuis un <Link to="/patients" className="text-brand-600 underline">dossier patient</Link>.</p></Card>
    </div>
  );
  const detail = cy.data;
  const c = detail ? toCouple({ ...detail.dossier, currentCycle: detail }, detail.scans) : null;
  const mon = detail?.scans.map(scanToFollicle) ?? [];
  const last = mon[mon.length - 1];
  const adv = detail?.advice;
  const opuH = (triggerHour + 36) % 24;

  const trigger = async () => {
    if (!detail || !adv) return;
    setBusy(true);
    try {
      const at = new Date(); at.setHours(triggerHour, 0, 0, 0);
      const r = await api.post<ApiCycle>(`/cycles/${detail.id}/trigger`, { at, drug: adv.drug ?? 'hCG-r 250 µg' });
      toast(`Déclenchement enregistré · ponction le ${new Date(r.opuAt!).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}`);
      await Promise.all([cy.reload(), list.reload()]);
    } catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Monitoring de stimulation" subtitle="Folliculométrie, hormonologie et aide à la décision (calculée par le serveur)"
        actions={<>
          <select className={cx(inputCls, 'w-72')} value={cycleId} onChange={(e) => setParams({ cycle: e.target.value })} aria-label="Cycle">
            {(list.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.dossier.woman.firstName} {x.dossier.woman.lastName} · {x.technique} #{x.attempt}</option>)}
          </select>
          <Button variant="primary" icon={<Plus size={15} />} disabled={!detail} onClick={() => setEntry(true)}>Saisir une écho</Button>
        </>} />
      {cy.error && <Alert tone="bad" title={cy.error} />}
      {c && <PatientBanner c={c} />}
      {c && <Card bodyClass="py-3"><CycleStepper c={c} /></Card>}
      {adv?.risk === 'élevé' && last && <Alert tone="bad" title="Risque d'hyperstimulation ovarienne élevé">E2 {fmt(last.e2)} pg/mL · {adv.buckets.total} follicules. Déclenchement par agoniste et freeze-all recommandés.</Alert>}

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title={last ? `Croissance folliculaire · J${last.day} (${last.date})` : 'Croissance folliculaire'}>
            {mon.length ? <FollicleChart data={mon} height={260} /> : <p className="py-10 text-center text-muted">Aucune échographie. Cliquez sur « Saisir une écho ».</p>}
          </Card>
          {mon.length > 0 && (
            <Card title="Tableau de monitoring" bodyClass="p-0">
              <Table head={['Jour', 'Date', 'FSH-r (UI)', 'E2', 'LH', 'P4', 'Endomètre', 'Follicules', '≥ 17 mm']}>
                {mon.map((m) => (
                  <tr key={m.day}><Td className="num font-semibold">J{m.day}</Td><Td className="num">{m.date}</Td><Td className="num">{m.dose || '—'}</Td><Td className="num">{fmt(m.e2)}</Td><Td className="num">{m.lh}</Td><Td className={cx('num', m.p4 > 1 && 'font-bold text-amber-600')}>{m.p4}</Td><Td className="num">{m.endometre}</Td><Td className="num">{m.right.length + m.left.length}</Td><Td className="num font-bold">{[...m.right, ...m.left].filter((x) => x >= 17).length}</Td></tr>
                ))}
              </Table>
            </Card>
          )}
        </div>
        <div className="space-y-4">
          {adv ? (
            <Card title={<span className="flex items-center gap-2"><Wand2 size={15} />Aide à la décision</span>} className={cx(adv.ready && (adv.risk === 'élevé' ? 'border-rose-300 dark:border-rose-900' : 'border-emerald-300 dark:border-emerald-900'))}>
              <p className="text-[15px] font-semibold">{adv.title}</p>
              <p className="mt-1 text-xs text-muted">{adv.detail}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Metric label="Risque HSO" value={adv.risk} tone={adv.risk === 'élevé' ? 'bad' : adv.risk === 'modéré' ? 'warn' : 'good'} />
                <Metric label="≥ 17 mm" value={adv.buckets.b17} />
              </div>
              <p className="mt-3 text-[11px] text-muted">Règle indicative (≥ 3 follicules ≥ 17 mm). La décision reste médicale.</p>
            </Card>
          ) : <Card title="Aide à la décision"><p className="text-sm text-muted">Disponible après la première échographie.</p></Card>}

          {adv?.ready && detail?.stage === 'STIMULATION' && (
            <Card title={<span className="flex items-center gap-2"><Clock size={15} />Déclenchement</span>} subtitle="La ponction est programmée à H+36">
              <Field label="Heure d'injection (aujourd'hui)">
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => setTriggerHour((h) => (h + 23) % 24)} aria-label="Heure précédente"><Minus size={13} /></Button>
                  <span className="num w-16 text-center text-xl font-bold">{String(triggerHour).padStart(2, '0')}:00</span>
                  <Button size="sm" onClick={() => setTriggerHour((h) => (h + 1) % 24)} aria-label="Heure suivante"><Plus size={13} /></Button>
                </div>
              </Field>
              <div className="mt-3 space-y-1.5 text-[13px]">
                <div className="flex justify-between gap-2"><span className="text-muted">Produit</span><b className="text-right">{adv.drug}</b></div>
                <div className="flex justify-between"><span className="text-muted">Ponction</span><b className="num">J+2 · {String(opuH).padStart(2, '0')}:00</b></div>
              </div>
              <Button variant="primary" className="mt-3 w-full" disabled={busy} icon={<CalendarCheck size={15} />} onClick={trigger}>Valider le déclenchement</Button>
              <p className="mt-2 text-[11px] text-muted">Réservé aux médecins.</p>
            </Card>
          )}
          {detail?.stage === 'DECLENCHEMENT' && detail.opuAt && (
            <Alert tone="good" title="Déclenchement enregistré">{detail.triggerDrug} · ponction prévue le {new Date(detail.opuAt).toLocaleString('fr-FR')}</Alert>
          )}
        </div>
      </div>

      {entry && detail && (
        <ScanEntry nextDay={(last?.day ?? 0) + 1} last={last} onClose={() => setEntry(false)}
          onSave={async (body) => {
            try {
              await api.post(`/cycles/${detail.id}/scans`, body);
              toast(`Écho J${body.day} enregistrée · aide à la décision recalculée`);
              setEntry(false);
              await cy.reload();
            } catch (e) { toast((e as Error).message, 'bad'); }
          }} />
      )}
    </div>
  );
}

interface ScanBody { day: number; right: number[]; left: number[]; e2?: number; lh?: number; p4?: number; endometrium?: number; fshDose?: number }
function ScanEntry({ nextDay, last, onClose, onSave }: { nextDay: number; last?: ReturnType<typeof scanToFollicle>; onClose: () => void; onSave: (b: ScanBody) => Promise<void> }) {
  const [day, setDay] = useState(String(nextDay));
  const [right, setRight] = useState(last ? last.right.join(' ') : '');
  const [left, setLeft] = useState(last ? last.left.join(' ') : '');
  const [e2, setE2] = useState(''); const [lh, setLh] = useState(''); const [p4, setP4] = useState(''); const [endo, setEndo] = useState(''); const [dose, setDose] = useState(last?.dose ? String(last.dose) : '');
  const [busy, setBusy] = useState(false);
  const mm = (s: string) => s.split(/[\s,;]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 40);
  const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')));
  return (
    <Modal open onClose={onClose} title="Saisie échographique" width="max-w-xl"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" disabled={busy || !Number(day)} onClick={async () => {
        setBusy(true);
        await onSave({ day: Number(day), right: mm(right), left: mm(left), e2: num(e2), lh: num(lh), p4: num(p4), endometrium: num(endo), fshDose: num(dose) });
        setBusy(false);
      }}>{busy ? 'Enregistrement…' : 'Enregistrer'}</Button></>}>
      <p className="mb-3 text-xs text-muted">Diamètres des follicules en mm, séparés par des espaces. {last && 'Pré-rempli avec la dernière écho : mettez à jour les valeurs.'}</p>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3"><Field label="Jour de stimulation"><input id="s-day" className={cx(inputCls, 'num')} value={day} onChange={(e) => setDay(e.target.value)} /></Field><Field label="Dose FSH-r (UI/j)"><input id="s-dose" className={cx(inputCls, 'num')} value={dose} onChange={(e) => setDose(e.target.value)} /></Field></div>
        <Field label={`Ovaire droit (${mm(right).length} follicules)`}><input id="s-right" className={cx(inputCls, 'num')} value={right} onChange={(e) => setRight(e.target.value)} placeholder="ex. 18 17 15 12" /></Field>
        <Field label={`Ovaire gauche (${mm(left).length} follicules)`}><input id="s-left" className={cx(inputCls, 'num')} value={left} onChange={(e) => setLeft(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="E2 (pg/mL)"><input id="s-e2" className={cx(inputCls, 'num')} value={e2} onChange={(e) => setE2(e.target.value)} /></Field>
          <Field label="LH (UI/L)"><input id="s-lh" className={cx(inputCls, 'num')} value={lh} onChange={(e) => setLh(e.target.value)} /></Field>
          <Field label="P4 (ng/mL)"><input id="s-p4" className={cx(inputCls, 'num')} value={p4} onChange={(e) => setP4(e.target.value)} /></Field>
          <Field label="Endomètre (mm)"><input id="s-endo" className={cx(inputCls, 'num')} value={endo} onChange={(e) => setEndo(e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  );
}
