import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Wand2, Clock, CalendarCheck, Minus } from 'lucide-react';
import { useApp } from '../lib/store';
import type { Follicle } from '../data/mock';
import { buckets, ohssRisk, triggerAdvice, fmt } from '../lib/clinical';
import { Alert, Badge, Button, Card, Field, Metric, Modal, PageHeader, Table, Td, inputCls, cx } from '../components/ui';
import { CycleStepper, PatientBanner } from '../components/patient';
import { FollicleChart, LineChart } from '../components/charts';

export default function Stimulation() {
  const { couples, updateCouple, toast, requestWitness } = useApp();
  const [params, setParams] = useSearchParams();
  const stims = couples.filter((c) => c.monitoring?.length);
  const c = stims.find((x) => x.id === params.get('id')) ?? stims[0];
  const [entry, setEntry] = useState(false);
  const [triggerHour, setTriggerHour] = useState(22);
  if (!c?.monitoring) return <div className="py-20 text-center text-muted">Aucune stimulation en cours.</div>;
  const mon = c.monitoring;
  const last = mon[mon.length - 1];
  const b = buckets(last);
  const adv = triggerAdvice(last, triggerHour);
  const risk = ohssRisk(last);
  const opuH = (triggerHour + 36) % 24;

  return (
    <div className="space-y-4">
      <PageHeader title="Monitoring de stimulation" subtitle="Folliculométrie, hormonologie et aide à la décision de déclenchement"
        actions={<>
          <select className={cx(inputCls, 'w-64')} value={c.id} onChange={(e) => setParams({ id: e.target.value })} aria-label="Patiente">
            {stims.map((s) => <option key={s.id} value={s.id}>{s.woman.first} {s.woman.last} · J{s.monitoring![s.monitoring!.length - 1].day}</option>)}
          </select>
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setEntry(true)}>Saisir une écho</Button>
        </>} />
      <PatientBanner c={c} />
      <Card bodyClass="py-3"><CycleStepper c={c} /></Card>
      {risk === 'élevé' && <Alert tone="bad" title="Risque d'hyperstimulation ovarienne élevé">E2 {fmt(last.e2)} pg/mL · {b.total} follicules. Éviter l'hCG : déclenchement par agoniste GnRH et congélation de tous les embryons (freeze-all) recommandés.</Alert>}

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title={`Croissance folliculaire · J${last.day} (${last.date})`} subtitle="Survolez les barres pour le détail">
            <FollicleChart data={mon} height={260} />
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Cartographie du jour" subtitle="Diamètres en mm · ≥ 17 mm en surbrillance">
              {(['right', 'left'] as const).map((side) => (
                <div key={side} className="mb-3">
                  <div className="mb-1.5 flex justify-between text-xs"><b>Ovaire {side === 'right' ? 'droit' : 'gauche'}</b><span className="text-muted">{last[side].length} foll.</span></div>
                  <div className="flex flex-wrap gap-1">
                    {[...last[side]].sort((a, z) => z - a).map((d, i) => (
                      <span key={i} className={cx('num flex h-7 w-8 items-center justify-center rounded text-xs font-semibold', d >= 17 ? 'bg-brand-700 text-white' : d >= 14 ? 'bg-brand-400 text-white' : d >= 10 ? 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-200' : 'bg-sunken text-muted')}>{d}</span>
                    ))}
                  </div>
                </div>
              ))}
              <div className="mt-2 grid grid-cols-4 gap-1.5 text-center text-[11px]">
                {[['< 10', b.lt10], ['10–13', b.b10_13], ['14–16', b.b14_16], ['≥ 17', b.b17]].map(([k, v]) => <div key={k as string} className="rounded bg-sunken py-1.5"><div className="text-muted">{k} mm</div><div className="num text-sm font-bold">{v}</div></div>)}
              </div>
            </Card>
            <Card title="Hormonologie & endomètre">
              <LineChart labels={mon.map((m) => `J${m.day}`)} series={[{ name: 'LH (UI/L)', color: '#0891b2', values: mon.map((m) => m.lh) }, { name: 'P4 ×10 (ng/mL)', color: '#d97706', values: mon.map((m) => m.p4 * 10) }, { name: 'Endomètre (mm)', color: '#7c3aed', values: mon.map((m) => m.endometre) }]} height={170} />
              {last.p4 > 1 && <p className="mt-2 rounded bg-amber-50 p-2 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">P4 &gt; 1 ng/mL : élévation prématurée possible — discuter la congélation embryonnaire.</p>}
            </Card>
          </div>
          <Card title="Tableau de monitoring" bodyClass="p-0">
            <Table head={['Jour', 'Date', 'FSH-r (UI)', 'E2', 'LH', 'P4', 'Endomètre', 'Foll. ≥ 14', 'Foll. ≥ 17']}>
              {mon.map((m) => { const bb = buckets(m); return (
                <tr key={m.day}><Td className="num font-semibold">J{m.day}</Td><Td className="num">{m.date}</Td><Td className="num">{m.dose}</Td><Td className="num">{fmt(m.e2)}</Td><Td className="num">{m.lh}</Td><Td className={cx('num', m.p4 > 1 && 'font-bold text-amber-600')}>{m.p4}</Td><Td className="num">{m.endometre}</Td><Td className="num">{bb.ge14}</Td><Td className="num font-bold">{bb.b17}</Td></tr>
              ); })}
            </Table>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title={<span className="flex items-center gap-2"><Wand2 size={15} />Aide à la décision</span>} className={cx(adv.ready && (risk === 'élevé' ? 'border-rose-300 dark:border-rose-900' : 'border-emerald-300 dark:border-emerald-900'))}>
            <p className="text-[15px] font-semibold">{adv.title}</p>
            <p className="mt-1 text-xs text-muted">{adv.detail}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Metric label="Risque HSO" value={risk} tone={risk === 'élevé' ? 'bad' : risk === 'modéré' ? 'warn' : 'good'} />
              <Metric label="Endomètre" value={last.endometre} unit="mm" />
            </div>
            <p className="mt-3 text-[11px] text-muted">Règle indicative : ≥ 3 follicules ≥ 17 mm. La décision reste médicale et suit le protocole du centre.</p>
          </Card>

          {adv.ready && (
            <Card title={<span className="flex items-center gap-2"><Clock size={15} />Programmation du déclenchement</span>} subtitle="Synchronisation H+36 avec le bloc">
              <Field label="Heure d'injection (ce soir)">
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => setTriggerHour((h) => (h + 23) % 24)} aria-label="Heure précédente"><Minus size={13} /></Button>
                  <span className="num w-16 text-center text-xl font-bold">{String(triggerHour).padStart(2, '0')}:00</span>
                  <Button size="sm" onClick={() => setTriggerHour((h) => (h + 1) % 24)} aria-label="Heure suivante"><Plus size={13} /></Button>
                </div>
              </Field>
              <div className="mt-3 space-y-2 text-[13px]">
                <div className="flex justify-between"><span className="text-muted">Produit</span><b className="text-right">{adv.drug}</b></div>
                <div className="flex justify-between"><span className="text-muted">Ponction</span><b className="num">J+2 · {String(opuH).padStart(2, '0')}:00</b></div>
                <div className="flex justify-between"><span className="text-muted">Créneau bloc</span><Badge tone={opuH >= 8 && opuH <= 12 ? 'good' : 'warn'}>{opuH >= 8 && opuH <= 12 ? 'Bloc 1 disponible' : 'Hors plage bloc (8h–12h)'}</Badge></div>
              </div>
              <Button variant="primary" className="mt-3 w-full" icon={<CalendarCheck size={15} />}
                onClick={() => requestWitness({
                  step: 'Validation du déclenchement', detail: `${c.woman.first} ${c.woman.last} · ${adv.drug} à ${triggerHour}:00`, expected: [`PAT-${c.id}`, 'ORDO-DECL-2025'],
                  onConfirm: () => { updateCouple(c.id, { stage: 'declenchement', nextAction: `Ponction J+2 · ${String(opuH).padStart(2, '0')}:00`, nextAt: `${opuH}:00` }); toast('Bloc réservé · SMS + portail envoyés à la patiente'); },
                })}>Valider, réserver le bloc & notifier</Button>
            </Card>
          )}

          <Card title="Traitement en cours">
            <ul className="space-y-2 text-[13px]">
              <li className="flex justify-between"><span>FSH-r (Gonal-F)</span><b className="num">{last.dose} UI/j</b></li>
              {last.day >= 6 && <li className="flex justify-between"><span>Antagoniste (ganirélix)</span><b className="num">0,25 mg/j</b></li>}
              <li className="flex justify-between"><span>Prochain contrôle</span><b>{adv.ready ? '—' : '48 h'}</b></li>
            </ul>
            <Button className="mt-3 w-full" onClick={() => { updateCouple(c.id, (x) => ({ monitoring: x.monitoring!.map((m, i, arr) => (i === arr.length - 1 ? { ...m, dose: Math.max(75, m.dose - 25) } : m)) })); toast('Dose ajustée (−25 UI) · ordonnance mise à jour'); }}>Ajuster la dose (−25 UI)</Button>
          </Card>
        </div>
      </div>

      <ScanEntry open={entry} onClose={() => setEntry(false)} last={last}
        onSave={(f) => { updateCouple(c.id, (x) => ({ monitoring: [...x.monitoring!, f] })); setEntry(false); toast(`Écho J${f.day} enregistrée · courbes et aide à la décision recalculées`); }} />
    </div>
  );
}

function ScanEntry({ open, onClose, last, onSave }: { open: boolean; onClose: () => void; last: Follicle; onSave: (f: Follicle) => void }) {
  const grow = (a: number[]) => a.map((d) => d + (d >= 10 ? 2 : 1)).join(' ');
  const [right, setRight] = useState(grow(last.right));
  const [left, setLeft] = useState(grow(last.left));
  const [e2, setE2] = useState(String(Math.round(last.e2 * 1.35)));
  const [lh, setLh] = useState(String(last.lh));
  const [p4, setP4] = useState(String(last.p4));
  const [endo, setEndo] = useState(String(+(last.endometre + 0.5).toFixed(1)));
  const parse = (s: string) => s.split(/[\s,;]+/).map(Number).filter((n) => n > 0 && n < 40);
  return (
    <Modal open={open} onClose={onClose} title={`Saisie échographique · J${last.day + 1}`} width="max-w-xl"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" onClick={() => {
        const d = new Date(); onSave({ day: last.day + 1, date: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, right: parse(right), left: parse(left), e2: Number(e2), lh: Number(lh), p4: Number(p4), endometre: Number(endo), dose: last.dose });
      }}>Enregistrer</Button></>}>
      <p className="mb-3 text-xs text-muted">Diamètres séparés par des espaces (mm). Pré-rempli avec une croissance estimée à partir de la dernière écho.</p>
      <div className="space-y-3">
        <Field label={`Ovaire droit (${parse(right).length} follicules)`}><input className={cx(inputCls, 'num')} value={right} onChange={(e) => setRight(e.target.value)} /></Field>
        <Field label={`Ovaire gauche (${parse(left).length} follicules)`}><input className={cx(inputCls, 'num')} value={left} onChange={(e) => setLeft(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="E2 (pg/mL)"><input className={cx(inputCls, 'num')} value={e2} onChange={(e) => setE2(e.target.value)} /></Field>
          <Field label="LH (UI/L)"><input className={cx(inputCls, 'num')} value={lh} onChange={(e) => setLh(e.target.value)} /></Field>
          <Field label="P4 (ng/mL)"><input className={cx(inputCls, 'num')} value={p4} onChange={(e) => setP4(e.target.value)} /></Field>
          <Field label="Endomètre (mm)"><input className={cx(inputCls, 'num')} value={endo} onChange={(e) => setEndo(e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  );
}
