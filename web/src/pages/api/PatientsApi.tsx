import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, RefreshCw } from 'lucide-react';
import { api, type ApiDossier, type ApiProject } from '../../lib/api';
import { toCouple } from '../../lib/adapters';
import { useAsync } from '../../lib/useAsync';
import { useApp } from '../../lib/store';
import { STAGES, projectLabel } from '../../data/mock';
import { Badge, Button, Card, Field, Modal, PageHeader, Table, Td, Tabs, inputCls, cx } from '../../components/ui';
import { CoupleCell, StageBadge } from '../../components/patient';

const apiStage: Record<string, string> = { bilan: 'BILAN', stimulation: 'STIMULATION', declenchement: 'DECLENCHEMENT', ponction: 'PONCTION', culture: 'CULTURE', transfert: 'TRANSFERT', attente_hcg: 'ATTENTE_HCG', grossesse: 'GROSSESSE' };

export default function PatientsApi() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const stage = params.get('stage') ?? 'all';
  const [creating, setCreating] = useState(params.get('new') === '1');
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { if (params.get('new') === '1') setCreating(true); }, [params]);

  const qs = new URLSearchParams();
  if (debounced) qs.set('q', debounced);
  if (stage !== 'all' && apiStage[stage]) qs.set('stage', apiStage[stage]);
  const { data, error, loading, reload } = useAsync(() => api.get<ApiDossier[]>(`/dossiers?${qs}`), [qs.toString()]);
  const list = (data ?? []).map((d) => toCouple(d));

  return (
    <div>
      <PageHeader title="Patients & couples" subtitle={loading ? 'Chargement…' : `${list.length} dossier(s) actif(s)`}
        actions={<><Button icon={<RefreshCw size={14} />} onClick={() => void reload()}>Actualiser</Button><Button variant="primary" icon={<Plus size={15} />} onClick={() => setCreating(true)}>Nouveau dossier</Button></>} />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex h-8 items-center gap-2 rounded border border-line bg-panel px-2.5 md:w-80">
          <Search size={14} className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou n° de dossier…" className="flex-1 bg-transparent outline-none" aria-label="Rechercher" />
        </div>
        <div className="flex flex-wrap gap-1">
          {[{ id: 'all', label: 'Toutes étapes' }, ...STAGES].map((s) => (
            <button key={s.id} onClick={() => { const p = new URLSearchParams(params); if (s.id === 'all') p.delete('stage'); else p.set('stage', s.id); setParams(p); }}
              className={cx('rounded-full border px-2.5 py-1 text-xs font-semibold', stage === s.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-line text-muted hover:text-ink')}>{s.label}</button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="mb-3 rounded-md bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      <Card bodyClass="p-0">
        <Table head={['Patiente / couple', 'Projet', 'Cycle', 'Étape', 'Référent', 'Alertes']}>
          {list.map((c) => (
            <tr key={c.id} className="cursor-pointer hover:bg-sunken/60" onClick={() => navigate(`/patients/${c.id}`)}>
              <Td><CoupleCell c={c} /></Td>
              <Td className="text-xs text-muted">{projectLabel(c)}</Td>
              <Td>{c.attempt ? <><span className="font-medium">{c.technique}</span><div className="text-[11px] text-muted">{c.protocol} · tentative #{c.attempt}</div></> : <span className="text-muted">—</span>}</Td>
              <Td><StageBadge stage={c.stage} /></Td>
              <Td className="text-muted">{c.doctor}</Td>
              <Td>{c.alerts?.map((a) => <Badge key={a} tone="warn">{a}</Badge>)}</Td>
            </tr>
          ))}
          {!loading && list.length === 0 && <tr><Td className="py-10 text-center text-muted">Aucun dossier. Créez le premier avec « Nouveau dossier ».</Td></tr>}
        </Table>
      </Card>
      {creating && <NewDossier onClose={() => { setCreating(false); const p = new URLSearchParams(params); p.delete('new'); setParams(p); }} onCreated={(id) => navigate(`/patients/${id}`)} />}
    </div>
  );
}

function NewDossier({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { toast } = useApp();
  const [project, setProject] = useState<ApiProject>('COUPLE');
  const [w, setW] = useState({ firstName: '', lastName: '', birthDate: '', phone: '', idDocNo: '' });
  const [p, setP] = useState({ firstName: '', lastName: '', birthDate: '', sex: 'M' as 'M' | 'F' });
  const [indication, setIndication] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hasPartner = project === 'COUPLE' || project === 'COUPLE_FEMMES';
  const valid = w.firstName && w.lastName && w.birthDate && (!hasPartner || (p.firstName && p.lastName && p.birthDate));

  const submit = async () => {
    setBusy(true); setError('');
    try {
      const body = {
        projectType: project, indication: indication || undefined,
        woman: { firstName: w.firstName, lastName: w.lastName, birthDate: w.birthDate, sex: 'F', phone: w.phone || undefined, idDocType: w.idDocNo ? 'CIN' : undefined, idDocNo: w.idDocNo || undefined },
        partner: hasPartner ? { firstName: p.firstName, lastName: p.lastName || w.lastName, birthDate: p.birthDate, sex: project === 'COUPLE_FEMMES' ? 'F' : p.sex } : undefined,
      };
      const d = await api.post<ApiDossier>('/dossiers', body);
      toast(`Dossier ${d.number} créé`);
      onCreated(d.id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Nouveau dossier" width="max-w-2xl"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!valid || busy} onClick={submit}>{busy ? 'Création…' : 'Créer le dossier'}</Button></>}>
      <div className="space-y-4">
        <Field label="Type de projet"><Tabs value={project} onChange={setProject} items={[{ id: 'COUPLE', label: 'Couple' }, { id: 'COUPLE_FEMMES', label: 'Couple de femmes' }, { id: 'FEMME_SEULE', label: 'Femme seule' }, { id: 'PRESERVATION', label: 'Préservation' }]} /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Prénom (patiente)"><input id="w-first" className={inputCls} value={w.firstName} onChange={(e) => setW({ ...w, firstName: e.target.value })} /></Field>
          <Field label="Nom"><input id="w-last" className={inputCls} value={w.lastName} onChange={(e) => setW({ ...w, lastName: e.target.value })} /></Field>
          <Field label="Date de naissance"><input id="w-birth" type="date" className={inputCls} value={w.birthDate} onChange={(e) => setW({ ...w, birthDate: e.target.value })} /></Field>
          <Field label="Téléphone"><input id="w-phone" className={inputCls} placeholder="+509 …" value={w.phone} onChange={(e) => setW({ ...w, phone: e.target.value })} /></Field>
          <Field label="N° CIN / NIF"><input id="w-id" className={inputCls} value={w.idDocNo} onChange={(e) => setW({ ...w, idDocNo: e.target.value })} /></Field>
        </div>
        {hasPartner && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={project === 'COUPLE_FEMMES' ? 'Prénom (conjointe)' : 'Prénom (conjoint)'}><input id="p-first" className={inputCls} value={p.firstName} onChange={(e) => setP({ ...p, firstName: e.target.value })} /></Field>
            <Field label="Nom"><input id="p-last" className={inputCls} value={p.lastName} onChange={(e) => setP({ ...p, lastName: e.target.value })} /></Field>
            <Field label="Date de naissance"><input id="p-birth" type="date" className={inputCls} value={p.birthDate} onChange={(e) => setP({ ...p, birthDate: e.target.value })} /></Field>
          </div>
        )}
        <Field label="Indication / motif"><input id="indication" className={inputCls} value={indication} onChange={(e) => setIndication(e.target.value)} placeholder="ex. infertilité tubaire, SOPK…" /></Field>
        {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      </div>
    </Modal>
  );
}
