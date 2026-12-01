import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSignature, Send, Plus, Clock, Ban } from 'lucide-react';
import { api, type ApiConsent, type ApiDossier, type ApiRegistryRow, type ConsentDecision, type ConsentType } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useApp } from '../../lib/store';
import { Badge, Button, Card, Field, Metric, Modal, PageHeader, Table, Td, Tabs, inputCls, cx, type Tone } from '../../components/ui';
import { useT, type Key } from '../../i18n';

const sKey = (s: string) => `cons.s.${s}` as Key;

export const typeLabel: Record<ConsentType, string> = { PRISE_EN_CHARGE: 'Prise en charge', ICSI: 'ICSI', CONSERVATION: 'Conservation annuelle', DEVENIR_EMBRYONS: 'Devenir des embryons', DON: 'Don de gamètes', PGT: 'Diagnostic préimplantatoire (PGT)' };
export const statusMeta: Record<string, { label: string; tone: Tone }> = {
  A_RECUEILLIR: { label: 'À recueillir', tone: 'warn' }, ENVOYE: { label: 'Relance envoyée', tone: 'info' }, ECHU: { label: 'Échu', tone: 'bad' },
  SIGNE: { label: 'Signé', tone: 'good' }, REFUSE: { label: 'Refusé', tone: 'neutral' }, EXPIRE: { label: 'Expiré', tone: 'bad' }, AUCUN: { label: 'Aucun', tone: 'neutral' },
};
export const decisionLabel: Record<ConsentDecision, string> = { MAINTIEN_PROJET: 'Maintien du projet parental', DON_COUPLE: 'Don à un autre couple', DON_RECHERCHE: 'Don à la recherche', ARRET_CONSERVATION: 'Arrêt de la conservation' };
const CHANNELS = [['PORTAIL', 'Portail patient'], ['SMS', 'SMS'], ['WHATSAPP', 'WhatsApp'], ['COURRIER', 'Courrier'], ['EMAIL', 'E-mail'], ['EN_MAIN_PROPRE', 'En main propre']] as const;
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '—');
const people = (c: ApiConsent) => `${c.dossier.woman.firstName} ${c.dossier.woman.lastName}${c.dossier.partner ? ` & ${c.dossier.partner.firstName} ${c.dossier.partner.lastName}` : ''}`;

export default function ConsentementsApi() {
  const { t } = useT();
  const [tab, setTab] = useState<'todo' | 'registre' | 'historique'>('todo');
  const todo = useAsync(() => api.get<ApiConsent[]>('/consents'), []);
  const all = useAsync(() => (tab === 'historique' ? api.get<ApiConsent[]>('/consents?view=all') : Promise.resolve([])), [tab]);
  const registry = useAsync(() => api.get<ApiRegistryRow[]>('/conservation/registry'), []);
  const [signing, setSigning] = useState<ApiConsent | null>(null);
  const [sending, setSending] = useState<ApiConsent | null>(null);
  const [refusing, setRefusing] = useState<ApiConsent | null>(null);
  const [creating, setCreating] = useState(false);
  const reloadAll = () => { void todo.reload(); void registry.reload(); if (tab === 'historique') void all.reload(); };
  const rows = todo.data ?? [];
  const count = (s: string) => rows.filter((c) => c.effectiveStatus === s).length;

  const actions = (c: ApiConsent) => {
    const waiting = c.notBefore && new Date(c.notBefore).getTime() > Date.now();
    return (
      <div className="flex flex-wrap justify-end gap-1.5">
        {waiting ? <Badge tone="info"><Clock size={11} />{t('cons.reflectionUntil', { d: fmt(c.notBefore) })}</Badge>
          : <Button size="sm" variant="primary" icon={<FileSignature size={13} />} onClick={() => setSigning(c)}>{t('cons.collect')}</Button>}
        <Button size="sm" icon={<Send size={13} />} onClick={() => setSending(c)}>{t('cons.remind')}</Button>
        <Button size="sm" variant="ghost" aria-label={t('cons.refusal')} title={t('cons.refusal')} onClick={() => setRefusing(c)}><Ban size={13} /></Button>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader title={t('cons.title')} subtitle={t('cons.subtitle')}
        actions={<><Tabs value={tab} onChange={setTab} items={[{ id: 'todo', label: t('cons.tabTodo', { n: rows.length }) }, { id: 'registre', label: t('cons.tabRegistry') }, { id: 'historique', label: t('cons.tabHistory') }]} />
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setCreating(true)}>{t('cons.new')}</Button></>} />

      {tab === 'todo' && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Metric label={t('cons.kExpired')} value={count('ECHU')} tone={count('ECHU') ? 'bad' : undefined} />
            <Metric label={t('cons.kToCollect')} value={count('A_RECUEILLIR')} tone={count('A_RECUEILLIR') ? 'warn' : undefined} />
            <Metric label={t('cons.kSent')} value={count('ENVOYE')} />
            <Metric label={t('cons.kReflection')} value={rows.filter((c) => c.notBefore && new Date(c.notBefore).getTime() > Date.now()).length} />
          </div>
          <Card bodyClass="p-0">
            <Table head={[t('common.patientCouple'), t('cons.colType'), t('cons.colDue'), t('common.status'), t('cons.colLastReminder'), '']}>
              {rows.map((c) => (
                <tr key={c.id}>
                  <Td><Link to={`/patients/${c.dossier.id}`} className="font-semibold hover:underline">{people(c)}</Link><div className="num text-[11px] text-muted">{c.dossier.number}</div></Td>
                  <Td>{t(`cons.t.${c.type}`)}{c.confirmsId && <div className="text-[11px] text-muted">{t('cons.confirmation')}</div>}</Td>
                  <Td className={cx('num', c.effectiveStatus === 'ECHU' && 'font-bold text-rose-600')}>{fmt(c.dueAt)}</Td>
                  <Td><Badge tone={statusMeta[c.effectiveStatus]?.tone ?? 'neutral'}>{t(sKey(c.effectiveStatus))}</Badge></Td>
                  <Td className="text-xs text-muted">{c.sentAt ? `${fmt(c.sentAt)} · ${(c.channel ? t(`cons.ch.${c.channel}` as Key) : '')}` : '—'}</Td>
                  <Td>{actions(c)}</Td>
                </tr>
              ))}
              {!todo.loading && rows.length === 0 && <tr><Td className="py-10 text-center text-muted">{t('cons.empty')}</Td></tr>}
            </Table>
          </Card>
        </>
      )}

      {tab === 'registre' && (
        <Card title={t('cons.registryTitle')} subtitle={t('cons.registrySub')} bodyClass="p-0">
          <Table head={[t('common.patientCouple'), t('cons.colStored'), t('cons.colSince'), t('cons.colConsent'), t('cons.colDue'), t('cons.colDecision'), '']}>
            {(registry.data ?? []).map((r) => {
              const pending = rows.find((c) => c.id === r.pendingConsentId);
              return (
                <tr key={r.dossierId}>
                  <Td><Link to={`/patients/${r.dossierId}`} className="font-semibold hover:underline">{r.patient}</Link><div className="num text-[11px] text-muted">{r.number}</div></Td>
                  <Td className="text-xs">{Object.entries(r.straws).map(([t, n]) => `${n} ${t.toLowerCase()}${(n ?? 0) > 1 ? 's' : ''}`).join(' · ')}</Td>
                  <Td className="num">{fmt(r.frozenSince)}</Td>
                  <Td><Badge tone={statusMeta[r.status]?.tone ?? 'neutral'}>{t(sKey(r.status))}</Badge></Td>
                  <Td className={cx('num', r.status === 'ECHU' && 'font-bold text-rose-600')}>{fmt(r.dueAt)}</Td>
                  <Td className="text-xs">{r.decision ? t(`cons.d.${r.decision}`) : '—'}</Td>
                  <Td>{pending && actions(pending)}</Td>
                </tr>
              );
            })}
            {!registry.loading && (registry.data ?? []).length === 0 && <tr><Td className="py-10 text-center text-muted">{t('cons.registryEmpty')}</Td></tr>}
          </Table>
        </Card>
      )}

      {tab === 'historique' && (
        <Card bodyClass="p-0">
          <Table head={[t('common.patientCouple'), t('cons.colType'), t('common.status'), t('cons.colDecision'), t('cons.colSignedAt'), t('cons.colSigners')]}>
            {(all.data ?? []).map((c) => (
              <tr key={c.id}>
                <Td><Link to={`/patients/${c.dossier.id}`} className="font-semibold hover:underline">{people(c)}</Link></Td>
                <Td>{t(`cons.t.${c.type}`)}</Td>
                <Td><Badge tone={statusMeta[c.effectiveStatus]?.tone ?? 'neutral'}>{t(sKey(c.effectiveStatus))}</Badge>{c.refusedReason && <div className="text-[11px] text-muted">{c.refusedReason}</div>}</Td>
                <Td className="text-xs">{c.decision ? t(`cons.d.${c.decision}`) : '—'}</Td>
                <Td className="num">{fmt(c.signedAt)}</Td>
                <Td className="text-xs">{c.signers.join(', ') || '—'}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {signing && <SignDialog c={signing} onClose={() => setSigning(null)} onDone={() => { setSigning(null); reloadAll(); }} />}
      {sending && <SendDialog c={sending} onClose={() => setSending(null)} onDone={() => { setSending(null); reloadAll(); }} />}
      {refusing && <RefuseDialog c={refusing} onClose={() => setRefusing(null)} onDone={() => { setRefusing(null); reloadAll(); }} />}
      {creating && <NewConsent onClose={() => setCreating(false)} onDone={() => { setCreating(false); reloadAll(); }} />}
    </div>
  );
}

function SignDialog({ c, onClose, onDone }: { c: ApiConsent; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const { t } = useT();
  const members = [c.dossier.woman, c.dossier.partner].filter((m): m is NonNullable<typeof m> => !!m);
  const [signed, setSigned] = useState<string[]>([]);
  const needsDecision = (c.type === 'CONSERVATION' || c.type === 'DEVENIR_EMBRYONS') && !c.confirmsId;
  const [decision, setDecision] = useState<ConsentDecision | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = members.every((m) => signed.includes(m.id)) && (!needsDecision || decision);
  return (
    <Modal open onClose={onClose} title={`${t('cons.signTitle', { type: t(`cons.t.${c.type}`) })}${c.confirmsId ? ` ${t('cons.confirmationParen')}` : ''}`} width="max-w-lg"
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={!ready || busy} onClick={async () => {
        setBusy(true); setError('');
        try {
          const r = await api.post<ApiConsent>(`/consents/${c.id}/sign`, { signerIds: signed, decision: decision || undefined, choice: note || undefined });
          toast(r.decision && r.decision !== 'MAINTIEN_PROJET' && !c.confirmsId ? t('cons.signedReflectionToast') : t('cons.signedToast'));
          onDone();
        } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
      }}>{t('cons.signSave')}</Button></>}>
      <p className="text-[13px]">{t('cons.signIntro', { n: c.dossier.number })}</p>
      <div className="mt-3 space-y-1.5">
        {members.map((m) => (
          <label key={m.id} className={cx('flex cursor-pointer items-center gap-2 rounded border px-3 py-2 text-[13px]', signed.includes(m.id) ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30' : 'border-line')}>
            <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={signed.includes(m.id)} onChange={(e) => setSigned(e.target.checked ? [...signed, m.id] : signed.filter((x) => x !== m.id))} />
            {t('cons.hasSigned', { name: `${m.firstName} ${m.lastName}` })}
          </label>
        ))}
      </div>
      {needsDecision && (
        <div className="mt-4">
          <div className="label mb-1.5">{t('cons.decisionLabel')}</div>
          <div className="space-y-1.5">
            {(Object.keys(decisionLabel) as ConsentDecision[]).map((d) => (
              <label key={d} className={cx('flex cursor-pointer items-center gap-2 rounded border px-3 py-2 text-[13px]', decision === d ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30' : 'border-line')}>
                <input type="radio" name="decision" className="accent-brand-600" checked={decision === d} onChange={() => setDecision(d)} />{t(`cons.d.${d}`)}
              </label>
            ))}
          </div>
          {decision && decision !== 'MAINTIEN_PROJET' && <p className="mt-2 rounded bg-amber-50 p-2 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{t('cons.decisionWarn')}</p>}
        </div>
      )}
      {c.confirmsId && <p className="mt-3 rounded bg-sky-50 p-2 text-[12px] text-sky-900 dark:bg-sky-950/30 dark:text-sky-200">{t('cons.confirmInfo')}</p>}
      <Field label={t('cons.comment')}><input id="consent-note" className={cx(inputCls, 'mt-3')} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {error && <p role="alert" className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
    </Modal>
  );
}

function SendDialog({ c, onClose, onDone }: { c: ApiConsent; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const { t } = useT();
  const [channel, setChannel] = useState<string>('WHATSAPP');
  return (
    <Modal open onClose={onClose} title={t('cons.remindTitle')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={async () => { try { await api.post(`/consents/${c.id}/send`, { channel }); toast(t('cons.remindSaved')); onDone(); } catch (e) { toast((e as Error).message, 'bad'); } }}>{t('common.save')}</Button></>}>
      <p className="mb-3 text-[13px]">{people(c)} · {t(`cons.t.${c.type}`)}</p>
      <div className="flex flex-wrap gap-1.5">
        {CHANNELS.map(([k]) => <button key={k} onClick={() => setChannel(k)} className={cx('rounded border px-2.5 py-1 text-xs font-semibold', channel === k ? 'border-brand-600 bg-brand-600 text-white' : 'border-line hover:bg-sunken')}>{t(`cons.ch.${k}`)}</button>)}
      </div>
      <p className="mt-3 text-[11px] text-muted">{t('cons.remindNote')}</p>
    </Modal>
  );
}

function RefuseDialog({ c, onClose, onDone }: { c: ApiConsent; onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const { t } = useT();
  const [reason, setReason] = useState('');
  return (
    <Modal open onClose={onClose} title={t('cons.refuseTitle')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" disabled={reason.trim().length < 5} onClick={async () => { try { await api.post(`/consents/${c.id}/refuse`, { reason }); toast(t('cons.refusedToast')); onDone(); } catch (e) { toast((e as Error).message, 'bad'); } }}>{t('cons.refuseBtn')}</Button></>}>
      <Field label={t('cons.refuseLabel')}><input id="refuse-reason" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('cons.refusePh')} /></Field>
    </Modal>
  );
}

function NewConsent({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const { t } = useT();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<ApiDossier[]>([]);
  const [dossier, setDossier] = useState<ApiDossier | null>(null);
  const [type, setType] = useState<ConsentType>('ICSI');
  const [due, setDue] = useState('');
  useEffect(() => {
    if (dossier) return;
    const timer = setTimeout(() => { api.get<ApiDossier[]>(`/dossiers${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => setResults(r.slice(0, 5))).catch(() => setResults([])); }, 200);
    return () => clearTimeout(timer);
  }, [q, dossier]);
  return (
    <Modal open onClose={onClose} title={t('cons.newTitle')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={!dossier} onClick={async () => { try { await api.post(`/dossiers/${dossier!.id}/consents`, { type, dueAt: due || undefined }); toast(t('cons.addedToast')); onDone(); } catch (e) { toast((e as Error).message, 'bad'); } }}>{t('common.add')}</Button></>}>
      <div className="space-y-3">
        <Field label={t('common.dossier')}>
          {dossier ? <div className="flex items-center justify-between rounded border border-brand-300 bg-brand-50 px-3 py-1.5 text-[13px] dark:bg-brand-900/30"><b>{dossier.woman.firstName} {dossier.woman.lastName}</b><Button size="sm" variant="ghost" onClick={() => setDossier(null)}>{t('common.change')}</Button></div> : (
            <div><input id="nc-dossier" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('common.searchDossier')} />
              <ul className="mt-1 rounded border border-line">{results.map((d) => <li key={d.id}><button className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-sunken" onClick={() => setDossier(d)}>{d.woman.firstName} {d.woman.lastName}{d.partner && ` & ${d.partner.firstName}`} <span className="num text-[11px] text-muted">{d.number}</span></button></li>)}</ul></div>
          )}
        </Field>
        <Field label={t('cons.colType')}><select id="nc-type" className={inputCls} value={type} onChange={(e) => setType(e.target.value as ConsentType)}>{(Object.keys(typeLabel) as ConsentType[]).map((k) => <option key={k} value={k}>{t(`cons.t.${k}`)}</option>)}</select></Field>
        <Field label={t('cons.dueOptional')}><input id="nc-due" type="date" className={inputCls} value={due} onChange={(e) => setDue(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
