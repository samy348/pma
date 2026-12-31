import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, LayoutDashboard, Stethoscope, Play } from 'lucide-react';
import { api, type ApiCycle, type ApiRole, type ApiStage, type ApiReminder, type ReminderChannel, type ApiConsultation, type ApiCycleDetail, type ApiDossier, type ApiStaffDecision, type ApiVitals, type ApiPgtBiopsy } from '../../lib/api';
import { PgtBadge } from '../../components/pgt';
import { decisionLabel } from './StaffApi';
import { ReminderTable, channelLabel } from './RappelsApi';
import { stageFromApi, toCouple } from '../../lib/adapters';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { STAGES, partnerLabel, projectLabel, type Couple } from '../../data/mock';
import { Alert, Badge, Button, Card, Field, Metric, Modal, Tabs, inputCls, cx } from '../../components/ui';
import { CycleStepper, PatientBanner } from '../../components/patient';
import { FollicleChart } from '../../components/charts';
import { ConsultationsView, type Consult, type Vitals } from '../Consultations';

// Mêmes groupes que le serveur (server/src/lib/auth.ts) : R.soignants lit le détail d'un cycle, R.clinique en démarre un. ADMIN a tous les droits.
const CYCLE_READERS: ApiRole[] = ['MEDECIN', 'COORDINATRICE', 'EMBRYOLOGISTE', 'DIRECTION', 'ADMIN'];
const CYCLE_STARTERS: ApiRole[] = ['MEDECIN', 'COORDINATRICE', 'DIRECTION', 'ADMIN'];

const consentLabel: Record<string, string> = { PRISE_EN_CHARGE: 'Prise en charge', ICSI: 'ICSI', CONSERVATION: 'Conservation (annuel)', DEVENIR_EMBRYONS: 'Devenir des embryons', DON: 'Don de gamètes', PGT: 'Diagnostic préimplantatoire' };

export default function DossierApi() {
  const { id = '' } = useParams();
  const { me } = useAuth();
  const canReadCycle = !!me && CYCLE_READERS.includes(me.role);
  const canStartCycle = !!me && CYCLE_STARTERS.includes(me.role);
  const [tab, setTab] = useState<'synthese' | 'consultations'>('synthese');
  const { data: d, error, loading, reload } = useAsync(() => api.get<ApiDossier>(`/dossiers/${id}`), [id]);
  const openCycle = d?.cycles?.find((c) => !c.closedAt);
  // L'accueil n'a pas accès au détail clinique du cycle (échographies, hormones, embryons) : pas de requête, carte neutre.
  const cycle = useAsync(() => (openCycle && canReadCycle ? api.get<ApiCycleDetail>(`/cycles/${openCycle.id}`) : Promise.resolve(null)), [openCycle?.id, canReadCycle]);

  if (loading && !d) return <div className="py-20 text-center text-muted">Chargement du dossier…</div>;
  if (error || !d) return <div className="py-20 text-center text-muted">{error ?? 'Dossier introuvable'} · <Link className="text-brand-600 underline" to="/patients">Retour à la liste</Link></div>;
  const c = toCouple(d, cycle.data?.scans);

  return (
    <div className="space-y-4">
      <Link to="/patients" className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"><ArrowLeft size={13} />Patients & couples</Link>
      <PatientBanner c={c} />
      {openCycle && <Card bodyClass="py-3"><CycleStepper c={c} /></Card>}
      <Tabs value={tab} onChange={setTab} items={[
        { id: 'synthese', label: <span className="flex items-center gap-1"><LayoutDashboard size={13} />Synthèse</span> },
        { id: 'consultations', label: <span className="flex items-center gap-1"><Stethoscope size={13} />Consultations</span> },
      ]} />
      {tab === 'synthese' && <Synthese d={d} c={c} cycle={cycle.data ?? null} openCycle={openCycle ?? null} cycleLoading={cycle.loading} canStartCycle={canStartCycle} onChanged={() => void reload()} />}
      {tab === 'consultations' && <ConsultationsApi d={d} c={c} />}
    </div>
  );
}

function Synthese({ d, c, cycle, openCycle, cycleLoading, canStartCycle, onChanged }: { d: ApiDossier; c: Couple; cycle: ApiCycleDetail | null; openCycle: ApiCycle | null; cycleLoading: boolean; canStartCycle: boolean; onChanged: () => void }) {
  const [starting, setStarting] = useState(false);
  const pending = (d.consents ?? []).filter((x) => x.status !== 'SIGNE');
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        {pending.map((x) => <Alert key={x.id ?? x.type} tone="warn" title={`Consentement à recueillir : ${consentLabel[x.type] ?? x.type}`} />)}
        {cycle ? (
          <Card title={`Cycle ${cycle.technique} #${cycle.attempt} · ${cycle.protocol}`} subtitle={`Démarré le ${new Date(cycle.startedAt).toLocaleDateString('fr-FR')}`}
            actions={cycle.stage === 'STIMULATION' || cycle.stage === 'BILAN' ? <Link to={`/stimulation?cycle=${cycle.id}`}><Button size="sm" variant="primary">Ouvrir le monitoring</Button></Link> : undefined}>
            {c.monitoring?.length ? <FollicleChart data={c.monitoring} height={210} /> : <p className="py-6 text-center text-sm text-muted">Aucune échographie saisie pour ce cycle.</p>}
            {cycle.advice && <p className="mt-3 rounded-md bg-sunken p-2.5 text-xs"><b>Aide à la décision :</b> {cycle.advice.title}. {cycle.advice.detail}</p>}
            {cycle.hcg.length > 0 && <p className="mt-2 text-xs"><b>β-hCG :</b> {cycle.hcgVerdict.label}{cycle.hcgVerdict.doublingH ? ` · doublement ${cycle.hcgVerdict.doublingH} h` : ''}</p>}
          </Card>
        ) : openCycle ? (
          // Cycle en cours sans détail clinique (rôle non soignant, ou détail en cours de chargement / indisponible)
          <Card title={`Cycle en cours : ${stageLabel(openCycle.stage)}`} subtitle={`${openCycle.technique.replace('_', '-')} #${openCycle.attempt} · ${openCycle.protocol} · démarré le ${new Date(openCycle.startedAt).toLocaleDateString('fr-FR')}`}>
            <p className="text-sm text-muted">{cycleLoading ? 'Chargement du cycle…' : 'Le suivi clinique du cycle est réservé à l’équipe soignante.'}</p>
          </Card>
        ) : (
          <Card title="Aucun cycle en cours">
            {canStartCycle ? <>
              <p className="text-sm text-muted">Démarrez un cycle pour saisir le monitoring, la ponction et le transfert.</p>
              <Button variant="primary" className="mt-3" icon={<Play size={14} />} onClick={() => setStarting(true)}>Démarrer un cycle</Button>
            </> : <p className="text-sm text-muted">Le démarrage d’un cycle est fait par l’équipe clinique.</p>}
          </Card>
        )}
        <Card title="Historique des cycles">
          {(d.cycles ?? []).length === 0 ? <p className="text-sm text-muted">Aucun cycle.</p> : (
            <ul className="divide-y divide-line text-[13px]">
              {d.cycles!.map((x) => (
                <li key={x.id} className="flex items-center justify-between py-2">
                  <span><b>#{x.attempt}</b> · {x.technique} · {x.protocol}</span>
                  <span className="flex items-center gap-2 text-xs text-muted">{new Date(x.startedAt).toLocaleDateString('fr-FR')}<Badge tone={x.closedAt ? 'neutral' : 'info'}>{x.closedAt ? (x.outcome ?? 'Clos') : x.stage}</Badge></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <StaffDecisions dossierId={d.id} />
        <PgtCard dossierId={d.id} />
      </div>
      <div className="space-y-4">
        <Card title="Identité & projet">
          <dl className="space-y-2 text-[13px]">
            <Row k="Dossier" v={<span className="num">{d.number}</span>} />
            <Row k="Projet" v={projectLabel(c)} />
            <Row k="Patiente" v={`${d.woman.firstName} ${d.woman.lastName} · ${c.woman.age} ans`} />
            {d.woman.phone && <Row k="Téléphone" v={d.woman.phone} />}
            {d.woman.idDocNo && <Row k={d.woman.idDocType ?? 'Pièce'} v={<span className="num">{d.woman.idDocNo}</span>} />}
            {d.partner && <Row k={partnerLabel(c)} v={`${d.partner.firstName} ${d.partner.lastName} · ${c.partner?.age} ans`} />}
            <Row k="Indication" v={d.indication ?? '—'} />
            <Row k="Référent" v={d.referent?.name ?? '—'} />
          </dl>
        </Card>
        <PortalAccess d={d} />
        <RemindersCard d={d} />
        <Card title="Bilan">
          <div className="grid grid-cols-3 gap-2"><Metric label="AMH" value={d.amh ?? '—'} unit="ng/mL" /><Metric label="CFA" value={d.cfa ?? '—'} /><Metric label="IMC" value={d.bmi ?? '—'} /></div>
        </Card>
        <Card title="Consentements" actions={<Link to="/admin/consentements" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">Gérer</Link>}>
          <ul className="space-y-1.5 text-[13px]">
            {(d.consents ?? []).map((x) => <li key={x.id ?? x.type} className="flex justify-between"><span>{consentLabel[x.type] ?? x.type}</span><Badge tone={x.status === 'SIGNE' ? 'good' : 'warn'}>{x.status === 'SIGNE' ? 'Signé' : 'À recueillir'}</Badge></li>)}
          </ul>
        </Card>
      </div>
      {starting && canStartCycle && <StartCycle dossierId={d.id} onClose={() => setStarting(false)} onDone={() => { setStarting(false); onChanged(); }} />}
    </div>
  );
}
function RemindersCard({ d }: { d: ApiDossier }) {
  const { me } = useAuth();
  const { toast } = useApp();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const allowed = !!me && ['ACCUEIL', 'COORDINATRICE', 'DIRECTION', 'MEDECIN'].includes(me.role);
  const rows = useAsync(() => (allowed ? api.get<ApiReminder[]>(`/reminders?dossierId=${d.id}&days=30`) : Promise.resolve([] as ApiReminder[])), [d.id, allowed]);
  const people = [d.woman, d.partner].filter((p): p is NonNullable<typeof p> => !!p);
  const [prefs, setPrefs] = useState<Record<string, { channel: ReminderChannel; lang: 'fr' | 'ht' }>>(() => Object.fromEntries(people.map((p) => [p.id, { channel: p.reminderChannel ?? 'SMS', lang: p.lang ?? 'ht' }])));
  if (!allowed) return null;
  const save = async (id: string, patch: Partial<{ channel: ReminderChannel; lang: 'fr' | 'ht' }>) => {
    const next = { ...prefs[id], ...patch };
    setPrefs({ ...prefs, [id]: next });
    try { await api.patch(`/patients/${id}/reminder-prefs`, patch); toast('Préférence de rappel enregistrée'); void rows.reload(); } catch (e) { toast((e as Error).message, 'bad'); }
  };
  const upcoming = (rows.data ?? []).slice(0, 8);
  return (
    <Card title="Rappels SMS & WhatsApp" actions={<Link to="/admin/rappels" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">Tous les rappels</Link>} bodyClass="p-0">
      <div className="space-y-3 px-4 py-3" data-reminder-prefs>
        {people.map((p) => (
          <div key={p.id} className="grid grid-cols-2 items-center gap-x-2 gap-y-1 text-[13px]">
            <span className="font-medium">{p.firstName} {p.lastName}</span>
            <span className="num text-right text-xs text-muted">{p.phone || 'pas de numéro'}</span>
            <select aria-label={`Canal de ${p.firstName}`} className={cx(inputCls, 'h-8 py-0 text-xs')} value={prefs[p.id]?.channel} onChange={(e) => void save(p.id, { channel: e.target.value as ReminderChannel })}>
              {(['SMS', 'WHATSAPP', 'AUCUN'] as ReminderChannel[]).map((c) => <option key={c} value={c}>{channelLabel[c]}</option>)}
            </select>
            <select aria-label={`Langue de ${p.firstName}`} className={cx(inputCls, 'h-8 py-0 text-xs')} value={prefs[p.id]?.lang} onChange={(e) => void save(p.id, { lang: e.target.value as 'fr' | 'ht' })}>
              <option value="ht">Kreyòl</option><option value="fr">Français</option>
            </select>
          </div>
        ))}
      </div>
      {upcoming.length > 0 && <div className="border-t border-line"><ReminderTable rows={upcoming} tz={tz} canAct onChanged={() => void rows.reload()} showPatient={false} /></div>}
    </Card>
  );
}

function PortalAccess({ d }: { d: ApiDossier }) {
  const people = [d.woman, d.partner].filter((p): p is NonNullable<typeof p> => !!p);
  return (
    <Card title="Portail patient" actions={<Link to="/portail" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">Aide</Link>}>
      <div className="space-y-3">{people.map((p) => <PortalPerson key={p.id} id={p.id} name={`${p.firstName} ${p.lastName}`} />)}</div>
    </Card>
  );
}

interface PortalState { account: { id: string; phone: string; active: boolean; lastLoginAt: string | null } | null; smsConfigured: boolean; suggestedPhone: string | null }
function PortalPerson({ id, name }: { id: string; name: string }) {
  const { me } = useAuth();
  const { toast } = useApp();
  const { data, reload } = useAsync(() => api.get<PortalState>(`/patients/${id}/portal`), [id]);
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState('');
  const canManage = !!me && ['ACCUEIL', 'COORDINATRICE', 'DIRECTION', 'MEDECIN', 'ADMIN'].includes(me.role);
  if (!data) return null;
  const a = data.account;
  const open = async () => {
    try {
      const r = await api.post<{ smsError: string | null }>(`/patients/${id}/portal`, { phone });
      toast(r.smsError ? `Accès ouvert, mais SMS non envoyé : ${r.smsError}` : `Accès au portail ouvert pour ${name}`, r.smsError ? 'bad' : undefined);
      setEditing(false); void reload();
    } catch (e) { toast((e as Error).message, 'bad'); }
  };
  const close = async () => {
    try { await api.post(`/patients/${id}/portal/disable`); toast(`Accès au portail fermé pour ${name}`); void reload(); } catch (e) { toast((e as Error).message, 'bad'); }
  };
  return (
    <div className="text-[13px]" data-portal={id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{name}</span>
        {a?.active ? <Badge tone="good">Actif</Badge> : a ? <Badge tone="neutral">Fermé</Badge> : <Badge tone="neutral">Aucun accès</Badge>}
      </div>
      {a && <p className="text-xs text-muted"><span className="num">{a.phone}</span> · {a.lastLoginAt ? `dernière connexion le ${new Date(a.lastLoginAt).toLocaleDateString('fr-FR')}` : 'jamais connecté(e)'}</p>}
      {canManage && !editing && (
        <div className="mt-1 flex gap-2">
          {(!a || !a.active) && <Button size="sm" onClick={() => { setPhone(a?.phone ?? data.suggestedPhone ?? ''); setEditing(true); }}>Ouvrir l’accès</Button>}
          {a?.active && <><Button size="sm" variant="ghost" onClick={() => { setPhone(a.phone); setEditing(true); }}>Changer de numéro</Button><Button size="sm" variant="ghost" onClick={close}>Fermer l’accès</Button></>}
        </div>
      )}
      {editing && (
        <div className="mt-2 space-y-2 rounded border border-line p-2">
          <Field label="Téléphone (reçoit le code de connexion)"><input id={`portal-phone-${id}`} className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="3700 0000" /></Field>
          {!data.smsConfigured && <p className="text-xs text-amber-700 dark:text-amber-300">Envoi de SMS non configuré sur le serveur : la patiente ne pourra pas recevoir de code.</p>}
          <div className="flex gap-2"><Button size="sm" variant="primary" disabled={phone.replace(/\D/g, '').length < 8} onClick={open}>Enregistrer</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Annuler</Button></div>
        </div>
      )}
    </div>
  );
}

function PgtCard({ dossierId }: { dossierId: string }) {
  const { me } = useAuth();
  const allowed = !!me && ['MEDECIN', 'EMBRYOLOGISTE', 'COORDINATRICE', 'DIRECTION'].includes(me.role);
  const { data } = useAsync(() => (allowed ? api.get<ApiPgtBiopsy[]>(`/dossiers/${dossierId}/pgt`) : Promise.resolve([])), [dossierId, allowed]);
  if (!allowed || !data?.length) return null;
  return (
    <Card title="Diagnostic préimplantatoire" actions={<Link to="/labo/pgt" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">PGT</Link>} bodyClass="p-0">
      <ul className="divide-y divide-line text-[13px]">
        {data.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
            <span><b>{b.embryo?.label}</b> · {b.embryo?.grade} <span className="num text-[11px] text-muted">{b.straw?.code ?? b.tubeCode}</span>{b.resultDetail && <span className="text-xs text-muted"> · {b.resultDetail}</span>}</span>
            <PgtBadge pgt={b} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function StaffDecisions({ dossierId }: { dossierId: string }) {
  const { me } = useAuth();
  const allowed = !!me && ['MEDECIN', 'EMBRYOLOGISTE', 'COORDINATRICE', 'DIRECTION'].includes(me.role);
  const { data } = useAsync(() => (allowed ? api.get<ApiStaffDecision[]>(`/dossiers/${dossierId}/staff-decisions`) : Promise.resolve([])), [dossierId, allowed]);
  if (!allowed || !data?.length) return null;
  return (
    <Card title="Décisions du staff RCP" actions={<Link to="/staff" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">Staff</Link>}>
      <ul className="space-y-2 text-[13px]">
        {data.map((x) => (
          <li key={x.id} className="rounded border border-line p-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted"><span>{new Date(x.meeting.scheduledAt).toLocaleDateString('fr-FR')} · {x.meeting.title}</span>
              <Badge tone={x.status === 'DECIDE' ? 'good' : x.status === 'REPORTE' ? 'neutral' : 'warn'}>{x.status === 'DECIDE' ? 'Décidé' : x.status === 'REPORTE' ? 'Reporté' : 'Inscrit, à discuter'}</Badge></div>
            {x.status === 'DECIDE' ? <><div className="mt-1 font-semibold">{x.decisionType && decisionLabel[x.decisionType]}</div><p className="whitespace-pre-wrap">{x.decision}</p></> : <p className="mt-1 text-muted">Motif : {x.reason}</p>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
const stageLabel = (s: ApiStage) => STAGES.find((x) => x.id === stageFromApi[s])?.label ?? s;
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>;

function StartCycle({ dossierId, onClose, onDone }: { dossierId: string; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const [technique, setTechnique] = useState('ICSI');
  const [protocol, setProtocol] = useState('Antagoniste');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Démarrer un cycle"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await api.post(`/dossiers/${dossierId}/cycles`, { technique, protocol }); toast('Cycle démarré'); onDone(); }
        catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(false); }
      }}>Démarrer</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Technique"><select id="cy-tech" className={inputCls} value={technique} onChange={(e) => setTechnique(e.target.value)}>{['ICSI', 'FIV', 'TEC', 'IIU', 'FIV_DO', 'PRESERVATION'].map((t) => <option key={t} value={t}>{t.replace('_', '-')}</option>)}</select></Field>
        <Field label="Protocole"><select id="cy-proto" className={inputCls} value={protocol} onChange={(e) => setProtocol(e.target.value)}>{['Antagoniste', 'Agoniste long', 'Agoniste court', 'Cycle naturel', 'Cycle substitué', 'Stimulation pauci-folliculaire'].map((t) => <option key={t}>{t}</option>)}</select></Field>
      </div>
    </Modal>
  );
}

// ───────── Consultations via l'API ─────────
function fromApi(x: ApiConsultation, d: ApiDossier): Consult {
  return {
    id: x.id, personId: x.patientId === d.woman.id ? 'woman' : 'partner', type: x.type, at: x.at, author: x.author.name, authorId: x.author.id,
    motif: x.motif, history: x.history ?? undefined, vitals: (x.vitals ?? undefined) as Vitals | undefined, exam: x.exam ?? undefined,
    conclusion: x.conclusion ?? undefined, plan: x.plan ?? undefined, nextVisit: x.nextVisitAt ?? undefined, status: x.status, signedAt: x.signedAt ?? undefined, amendsId: x.amendsId ?? undefined,
  };
}
const clean = (v?: Vitals): ApiVitals | undefined => {
  if (!v) return undefined;
  const o = Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === 'number' && !Number.isNaN(n)));
  return Object.keys(o).length ? (o as ApiVitals) : undefined;
};
const opt = (s?: string) => (s && s.trim() ? s : undefined);

function ConsultationsApi({ d, c }: { d: ApiDossier; c: Couple }) {
  const { me } = useAuth();
  const { toast } = useApp();
  const { data, loading, setData } = useAsync(() => api.get<ApiConsultation[]>(`/dossiers/${d.id}/consultations`), [d.id]);
  const items = (data ?? []).map((x) => fromApi(x, d));
  const upsert = (x: ApiConsultation) => { setData([x, ...(data ?? []).filter((y) => y.id !== x.id)]); return fromApi(x, d); };

  return (
    <div className={cx(loading && 'opacity-70')}>
      <ConsultationsView couple={c} items={items} loading={loading} currentAuthor={me?.name ?? ''} currentAuthorId={me?.id}
        onSave={async (x, isNew) => {
          const body = { type: x.type, motif: x.motif, history: opt(x.history), vitals: clean(x.vitals), exam: opt(x.exam), conclusion: opt(x.conclusion), plan: opt(x.plan), nextVisitAt: x.nextVisit || undefined };
          const saved = isNew
            ? await api.post<ApiConsultation>(`/dossiers/${d.id}/consultations`, { ...body, patientId: x.personId === 'partner' ? d.partner!.id : d.woman.id })
            : await api.patch<ApiConsultation>(`/consultations/${x.id}`, body);
          toast(isNew ? 'Consultation enregistrée en brouillon' : 'Brouillon mis à jour');
          return upsert(saved);
        }}
        onSign={async (x) => { upsert(await api.post<ApiConsultation>(`/consultations/${x.id}/sign`)); }}
        onAmend={async (orig, text) => upsert(await api.post<ApiConsultation>(`/consultations/${orig.id}/amend`, { motif: text.slice(0, 120), conclusion: text }))} />
    </div>
  );
}
