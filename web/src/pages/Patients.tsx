import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, LayoutGrid, List } from 'lucide-react';
import { useApp } from '../lib/store';
import { STAGES, projectLabel, type Couple, type Stage, type Technique, type Project } from '../data/mock';
import { Badge, Button, Card, Field, Modal, PageHeader, Table, Td, Tabs, inputCls, cx } from '../components/ui';
import { CoupleCell, StageBadge } from '../components/patient';

export default function Patients() {
  const { couples, addCouple, toast } = useApp();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [view, setView] = useState<'list' | 'kanban'>('list');
  const stage = (params.get('stage') as Stage | null) ?? 'all';
  const [creating, setCreating] = useState(params.get('new') === '1');
  useEffect(() => { if (params.get('new') === '1') setCreating(true); }, [params]);

  const list = couples.filter((c) =>
    (stage === 'all' || c.stage === stage) &&
    `${c.woman.first} ${c.woman.last} ${c.partner?.first ?? ''} ${c.partner?.last ?? ''} ${c.id} ${c.technique} ${c.doctor}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader title="Patients & couples" subtitle={`${couples.length} dossiers actifs · couples, couples de femmes, femmes seules, préservation`}
        actions={<>
          <Tabs value={view} onChange={setView} items={[{ id: 'list', label: <span className="flex items-center gap-1"><List size={13} />Liste</span> }, { id: 'kanban', label: <span className="flex items-center gap-1"><LayoutGrid size={13} />Kanban</span> }]} />
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setCreating(true)}>Nouveau dossier</Button>
        </>} />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex h-8 items-center gap-2 rounded border border-line bg-panel px-2.5 md:w-80">
          <Search size={14} className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, IPP, technique, médecin…" className="flex-1 bg-transparent outline-none" aria-label="Filtrer" />
        </div>
        <div className="flex flex-wrap gap-1">
          {[{ id: 'all', label: 'Toutes étapes' }, ...STAGES].map((s) => (
            <button key={s.id} onClick={() => { const p = new URLSearchParams(params); if (s.id === 'all') p.delete('stage'); else p.set('stage', s.id); setParams(p); }}
              className={cx('rounded-full border px-2.5 py-1 text-xs font-semibold', stage === s.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-line text-muted hover:text-ink')}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {view === 'list' ? (
        <Card bodyClass="p-0">
          <Table head={['Patiente / couple', 'Projet', 'Technique', 'Étape', 'Prochaine action', 'Référent', 'Alertes']}>
            {list.map((c) => (
              <tr key={c.id} className="cursor-pointer hover:bg-sunken/60" onClick={() => navigate(`/patients/${c.id}`)}>
                <Td><CoupleCell c={c} /></Td>
                <Td className="text-xs text-muted">{projectLabel(c)}</Td>
                <Td><span className="font-medium">{c.technique}</span><div className="text-[11px] text-muted">{c.protocol}</div></Td>
                <Td><StageBadge stage={c.stage} /></Td>
                <Td>{c.nextAction}</Td>
                <Td className="text-muted">{c.doctor}</Td>
                <Td><div className="flex flex-wrap gap-1">
                  {!c.consentOk && <Badge tone="bad">Consentement</Badge>}
                  {!c.serologyOk && <Badge tone="warn">Sérologies</Badge>}
                  {c.alerts?.some((a) => a.includes('HSO')) && <Badge tone="bad">HSO</Badge>}
                </div></Td>
              </tr>
            ))}
            {list.length === 0 && <tr><Td className="py-10 text-center text-muted">Aucun dossier ne correspond.</Td></tr>}
          </Table>
        </Card>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {STAGES.map((s) => {
            const col = list.filter((c) => c.stage === s.id);
            return (
              <div key={s.id} className="w-64 shrink-0 rounded-lg border border-line bg-sunken/50 p-2">
                <div className="mb-2 flex items-center justify-between px-1"><span className="text-xs font-bold">{s.label}</span><Badge>{col.length}</Badge></div>
                <div className="space-y-2">
                  {col.map((c) => (
                    <button key={c.id} onClick={() => navigate(`/patients/${c.id}`)} className="w-full rounded-md border border-line bg-panel p-2.5 text-left shadow-card hover:shadow-pop">
                      <CoupleCellStatic c={c} />
                      <div className="mt-2 text-[11px] text-muted">{c.technique} · {c.protocol}</div>
                      <div className="mt-1 text-xs font-medium">{c.nextAction}</div>
                    </button>
                  ))}
                  {col.length === 0 && <div className="rounded-md border border-dashed border-line p-4 text-center text-[11px] text-muted">—</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <NewFile open={creating} onClose={() => { setCreating(false); const p = new URLSearchParams(params); p.delete('new'); setParams(p); }}
        onCreate={(c) => { addCouple(c); toast(`Dossier ${c.id} créé`); navigate(`/patients/${c.id}`); }} />
    </div>
  );
}

function CoupleCellStatic({ c }: { c: Couple }) {
  return <div className="leading-tight"><div className="font-semibold">{c.woman.first} {c.woman.last}{c.partner && <span className="font-normal text-muted"> & {c.partner.first}</span>}</div><div className="num text-[11px] text-muted">{c.woman.age} ans · {c.id}</div></div>;
}

function NewFile({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (c: Couple) => void }) {
  const [f, setF] = useState({ project: 'couple' as Project, first: '', last: '', age: '', pFirst: '', pLast: '', pAge: '', technique: 'ICSI' as Technique, protocol: 'Antagoniste', doctor: 'Dr Morel', indication: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const hasPartner = f.project !== 'solo';
  const valid = f.first && f.last && Number(f.age) > 17 && (!hasPartner || (f.pFirst && f.pLast));
  return (
    <Modal open={open} onClose={onClose} title="Nouveau dossier AMP" width="max-w-2xl"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!valid} onClick={() => {
        const id = `AMP-25-${String(Math.floor(Math.random() * 9000) + 1000)}`;
        onCreate({
          id, project: f.project, woman: { first: f.first, last: f.last, age: Number(f.age), birth: '—', blood: '—' },
          partner: hasPartner ? { first: f.pFirst, last: f.pLast || f.last, age: Number(f.pAge) || 0, birth: '—', blood: '—' } : undefined,
          technique: f.technique, protocol: f.protocol, stage: 'bilan', attempt: 1, doctor: f.doctor, amh: 0, bmi: 0, cfa: 0,
          indication: f.indication || 'Bilan en cours', nextAction: '1ʳᵉ consultation à planifier', nextAt: '—',
          consentOk: false, serologyOk: false, ald: { used: 0, max: 4, iiuUsed: 0, iiuMax: 6, validTo: '—' },
        });
        onClose();
      }}>Créer le dossier</Button></>}>
      <div className="space-y-4">
        <Field label="Type de projet parental" group>
          <Tabs value={f.project} onChange={(v) => setF({ ...f, project: v })} items={[{ id: 'couple', label: 'Couple' }, { id: 'couple-femmes', label: 'Couple de femmes' }, { id: 'solo', label: 'Femme seule' }]} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Prénom (patiente)"><input className={inputCls} value={f.first} onChange={set('first')} /></Field>
          <Field label="Nom"><input className={inputCls} value={f.last} onChange={set('last')} /></Field>
          <Field label="Âge"><input className={inputCls} type="number" min={18} max={45} value={f.age} onChange={set('age')} /></Field>
        </div>
        {hasPartner && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={f.project === 'couple-femmes' ? 'Prénom (conjointe)' : 'Prénom (conjoint)'}><input className={inputCls} value={f.pFirst} onChange={set('pFirst')} /></Field>
            <Field label="Nom"><input className={inputCls} value={f.pLast} onChange={set('pLast')} /></Field>
            <Field label="Âge"><input className={inputCls} type="number" value={f.pAge} onChange={set('pAge')} /></Field>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Technique envisagée">
            <select className={inputCls} value={f.technique} onChange={set('technique')}>{(['ICSI', 'FIV', 'IIU', 'TEC', 'FIV-DO', 'Préservation'] as Technique[]).map((t) => <option key={t}>{t}</option>)}</select>
          </Field>
          <Field label="Protocole"><select className={inputCls} value={f.protocol} onChange={set('protocol')}>{['Antagoniste', 'Agoniste long', 'Agoniste court', 'Cycle naturel', 'Cycle substitué', 'Stimulation pauci-folliculaire'].map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Médecin référent"><select className={inputCls} value={f.doctor} onChange={set('doctor')}>{['Dr Morel', 'Dr Benali', 'Dr Moreau'].map((t) => <option key={t}>{t}</option>)}</select></Field>
        </div>
        <Field label="Indication / motif" hint="Ex. infertilité tubaire, OATS, SOPK, préservation…"><input className={inputCls} value={f.indication} onChange={set('indication')} /></Field>
        {f.project === 'solo' && <p className="rounded-md bg-sky-50 p-2.5 text-xs text-sky-900 dark:bg-sky-950/30 dark:text-sky-200">Projet femme seule : recours au don de spermatozoïdes. Un entretien avec l'équipe et le consentement devant notaire sont requis (loi de bioéthique du 2 août 2021).</p>}
      </div>
    </Modal>
  );
}
