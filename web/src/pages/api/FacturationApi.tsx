import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Receipt, Printer, Ban, Send, Trash2, Wallet, Smartphone, Banknote, Tags } from 'lucide-react';
import { api, type ApiCashSummary, type ApiDossier, type ApiInvoice, type ApiTariff, type Currency, type PayMethod } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { hhmm, money } from '../../lib/time';
import { Badge, Button, Card, Field, Metric, Modal, PageHeader, Table, Td, Tabs, inputCls, cx, type Tone } from '../../components/ui';
import { useT, translate, type Lang } from '../../i18n';

const statusTone: Record<ApiInvoice['status'], Tone> = { BROUILLON: 'neutral', EMISE: 'warn', PARTIELLE: 'info', PAYEE: 'good', ANNULEE: 'bad' };
const dateFmt = (iso: string) => new Date(iso).toLocaleDateString('fr-FR');
const patientOf = (i: ApiInvoice) => `${i.dossier.woman.firstName} ${i.dossier.woman.lastName}${i.dossier.partner ? ` & ${i.dossier.partner.firstName}` : ''}`;

export default function FacturationApi() {
  const { me } = useAuth();
  const { t } = useT();
  const [tab, setTab] = useState<'factures' | 'caisse' | 'tarifs'>('factures');
  const [filter, setFilter] = useState<'all' | 'IMPAYEES' | 'BROUILLON' | 'PAYEE'>('IMPAYEES');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useAsync(() => api.get<ApiInvoice[]>(`/invoices${filter === 'all' ? '' : `?status=${filter}`}`), [filter]);
  const cur = me?.clinic.currency ?? 'HTG';
  const rows = (list.data ?? []).filter((i) => !q || `${i.number ?? ''} ${patientOf(i)} ${i.dossier.number}`.toLowerCase().includes(q.toLowerCase()));
  const due = (list.data ?? []).filter((i) => i.status === 'EMISE' || i.status === 'PARTIELLE');
  if (me && !['ACCUEIL', 'DIRECTION', 'ADMIN'].includes(me.role)) {
    return <div><PageHeader title={t('bill.title')} /><Card><p className="py-10 text-center text-muted">{t('bill.restricted')}</p></Card></div>;
  }

  return (
    <div className="space-y-4">
      <PageHeader title={t('bill.title')} subtitle={t('bill.subtitle', { cur })}
        actions={<><Tabs value={tab} onChange={setTab} items={[{ id: 'factures', label: <span className="flex items-center gap-1"><Receipt size={13} />{t('bill.tabInvoices')}</span> }, { id: 'caisse', label: <span className="flex items-center gap-1"><Wallet size={13} />{t('bill.tabCash')}</span> }, { id: 'tarifs', label: <span className="flex items-center gap-1"><Tags size={13} />{t('bill.tabTariffs')}</span> }]} />
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setCreating(true)}>{t('bill.new')}</Button></>} />

      {tab === 'factures' && (
        <>
          {filter === 'IMPAYEES' && due.length > 0 && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Metric label={t('bill.toCollect')} value={due.length} tone="warn" />
              {(['HTG', 'USD'] as Currency[]).map((c) => { const n = due.filter((i) => i.currency === c).reduce((a, i) => a + i.balance, 0); return n ? <Metric key={c} label={t('bill.balanceCur', { cur: c })} value={money(n, c)} /> : null; })}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Tabs value={filter} onChange={setFilter} items={[{ id: 'IMPAYEES', label: t('bill.fUnpaid') }, { id: 'BROUILLON', label: t('bill.fDrafts') }, { id: 'PAYEE', label: t('bill.fPaid') }, { id: 'all', label: t('bill.fAll') }]} />
            <div className="flex h-8 items-center gap-2 rounded border border-line bg-panel px-2.5 md:w-72"><Search size={14} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('bill.searchPh')} className="flex-1 bg-transparent outline-none" aria-label={t('bill.searchPh')} /></div>
          </div>
          {list.error && <p role="alert" className="rounded-md bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{list.error}</p>}
          <Card bodyClass="p-0">
            <Table head={[t('bill.colInvoice'), t('common.patientCouple'), t('common.date'), t('common.total'), t('bill.colPaid'), t('bill.colBalance'), t('common.status')]}>
              {rows.map((i) => (
                <tr key={i.id} className="cursor-pointer hover:bg-sunken/60" onClick={() => setOpenId(i.id)}>
                  <Td className="num font-semibold">{i.number ?? '—'}</Td>
                  <Td>{patientOf(i)}<div className="num text-[11px] text-muted">{i.dossier.number}</div></Td>
                  <Td className="num">{dateFmt(i.issuedAt ?? i.createdAt)}</Td>
                  <Td className="num">{money(i.total, i.currency)}</Td>
                  <Td className="num">{money(i.paid, i.currency)}</Td>
                  <Td className={cx('num font-semibold', i.balance > 0 && 'text-amber-700 dark:text-amber-300')}>{money(i.balance, i.currency)}</Td>
                  <Td><Badge tone={statusTone[i.status]}>{t(`bill.st.${i.status}`)}</Badge></Td>
                </tr>
              ))}
              {!list.loading && rows.length === 0 && <tr><Td className="py-10 text-center text-muted">{t('bill.empty')}</Td></tr>}
              {list.loading && <tr><Td className="py-10 text-center text-muted">{t('common.loading')}</Td></tr>}
            </Table>
          </Card>
        </>
      )}
      {tab === 'caisse' && <Caisse />}
      {tab === 'tarifs' && <Tarifs canEdit={me?.role === 'DIRECTION' || me?.role === 'ADMIN'} />}

      {creating && <NewInvoice onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); setFilter('BROUILLON'); void list.reload(); setOpenId(id); }} />}
      {openId && <InvoiceDetail id={openId} onClose={() => setOpenId(null)} onChanged={() => void list.reload()} canCancelIssued={me?.role === 'DIRECTION' || me?.role === 'ADMIN'} />}
    </div>
  );
}

// ───────── Nouvelle facture ─────────
interface Line { code?: string; label: string; labelHt?: string; qty: number; unitPrice: number }
function NewInvoice({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { me } = useAuth();
  const { toast } = useApp();
  const { t } = useT();
  const [q, setQ] = useState('');
  const [dossier, setDossier] = useState<ApiDossier | null>(null);
  const [currency, setCurrency] = useState<Currency>(me?.clinic.currency ?? 'HTG');
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const tariffs = useAsync(() => api.get<ApiTariff[]>('/tariffs'), []);
  const [results, setResults] = useState<ApiDossier[]>([]);
  useEffect(() => {
    if (dossier) return;
    const timer = setTimeout(() => { api.get<ApiDossier[]>(`/dossiers${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => setResults(r.slice(0, 6))).catch(() => setResults([])); }, 200);
    return () => clearTimeout(timer);
  }, [q, dossier]);
  const total = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
  const byCat = useMemo(() => {
    const m = new Map<string, ApiTariff[]>();
    for (const tf of tariffs.data ?? []) if (tf.currency === currency) m.set(tf.category, [...(m.get(tf.category) ?? []), tf]);
    return [...m.entries()];
  }, [tariffs.data, currency]);

  return (
    <Modal open onClose={onClose} title={t('bill.newTitle')} width="max-w-4xl"
      footer={<><span className="mr-auto self-center text-sm">{t('bill.totalLabel')} <b className="num">{money(total, currency)}</b></span><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" disabled={!dossier || !lines.length || busy || lines.some((l) => l.label.trim().length < 2)} onClick={async () => {
          setBusy(true);
          try { const inv = await api.post<ApiInvoice>(`/dossiers/${dossier!.id}/invoices`, { currency, lines }); toast(t('bill.draftCreated')); onCreated(inv.id); }
          catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(false); }
        }}>{t('bill.createDraft')}</Button></>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <Field label={t('common.dossier')}>
            {dossier ? (
              <div className="flex items-center justify-between rounded border border-brand-300 bg-brand-50 px-3 py-2 dark:bg-brand-900/30">
                <span><b>{dossier.woman.firstName} {dossier.woman.lastName}</b>{dossier.partner && ` & ${dossier.partner.firstName}`} <span className="num text-xs text-muted">{dossier.number}</span></span>
                <Button size="sm" variant="ghost" onClick={() => setDossier(null)}>{t('common.change')}</Button>
              </div>
            ) : (
              <div>
                <input id="inv-dossier" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('bill.dossierPh')} />
                <ul className="mt-1 max-h-48 overflow-y-auto rounded border border-line">
                  {results.map((d) => <li key={d.id}><button className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-sunken" onClick={() => setDossier(d)}>{d.woman.firstName} {d.woman.lastName}{d.partner && ` & ${d.partner.firstName}`} <span className="num text-[11px] text-muted">{d.number}</span></button></li>)}
                  {results.length === 0 && <li className="px-3 py-2 text-xs text-muted">{t('common.noDossierFound')}</li>}
                </ul>
              </div>
            )}
          </Field>
          <div>
            <div className="mb-1.5 flex items-center justify-between"><span className="label">{t('bill.lines')}</span><Tabs value={currency} onChange={(v) => { setCurrency(v); setLines([]); }} items={[{ id: 'HTG', label: 'HTG' }, { id: 'USD', label: 'USD' }]} /></div>
            <div className="space-y-2">
              {lines.map((l, i) => (
                <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_70px_120px_auto]">
                  <input aria-label={t('bill.lineLabel')} className={inputCls} value={l.label} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <input aria-label={t('bill.qty')} type="number" min={1} className={cx(inputCls, 'num')} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))} />
                  <input aria-label={t('bill.unitPrice')} type="number" min={0} className={cx(inputCls, 'num')} value={l.unitPrice} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unitPrice: Math.max(0, Number(e.target.value)) } : x)))} />
                  <Button variant="ghost" aria-label={t('bill.removeLine')} onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
                </div>
              ))}
              {lines.length === 0 && <p className="rounded border border-dashed border-line p-4 text-center text-xs text-muted">{t('bill.noLines')}</p>}
              <Button size="sm" icon={<Plus size={13} />} onClick={() => setLines([...lines, { label: '', qty: 1, unitPrice: 0 }])}>{t('bill.freeLine')}</Button>
            </div>
          </div>
        </div>
        <div>
          <div className="label mb-1.5">{t('bill.grid', { cur: currency })}</div>
          <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
            {byCat.map(([cat, ts]) => (
              <div key={cat}>
                <div className="mb-1 text-[11px] font-semibold text-muted">{cat}</div>
                {ts.map((tf) => (
                  <button key={tf.id} onClick={() => setLines([...lines, { code: tf.code, label: tf.label, labelHt: tf.labelHt ?? undefined, qty: 1, unitPrice: Number(tf.price) }])}
                    className="mb-1 flex w-full items-center justify-between gap-2 rounded border border-line px-2.5 py-1.5 text-left text-[12px] hover:border-brand-300 hover:bg-sunken">
                    <span>{tf.label}</span><span className="num shrink-0 text-muted">{Number(tf.price).toLocaleString('fr-FR')}</span>
                  </button>
                ))}
              </div>
            ))}
            {byCat.length === 0 && <p className="text-xs text-muted">{t('bill.noTariff', { cur: currency })}</p>}
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ───────── Détail, encaissement, reçu ─────────
function InvoiceDetail({ id, onClose, onChanged, canCancelIssued }: { id: string; onClose: () => void; onChanged: () => void; canCancelIssued: boolean }) {
  const { me } = useAuth();
  const { toast } = useApp();
  const { t } = useT();
  const { data: inv, setData } = useAsync(() => api.get<ApiInvoice>(`/invoices/${id}`), [id]);
  const [method, setMethod] = useState<PayMethod>('ESPECES');
  const [amount, setAmount] = useState('');
  const [provider, setProvider] = useState('MonCash');
  const [reference, setReference] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (inv) setAmount(String(inv.balance)); }, [inv?.balance]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<ApiInvoice>, msg: string) => {
    setBusy(true);
    try { const r = await fn(); setData(r); onChanged(); toast(msg); return r; }
    catch (e) { toast((e as Error).message, 'bad'); return null; } finally { setBusy(false); }
  };
  if (!inv) return <Modal open onClose={onClose} title={t('bill.colInvoice')}><p className="py-6 text-center text-muted">{t('common.loading')}</p></Modal>;
  const canCancel = inv.status !== 'ANNULEE' && inv.paid === 0 && (inv.status === 'BROUILLON' || canCancelIssued);

  return (
    <Modal open onClose={onClose} width="max-w-3xl" title={<span className="flex items-center gap-2">{t('bill.invoice', { n: inv.number ?? t('bill.draftParen') })} <Badge tone={statusTone[inv.status]}>{t(`bill.st.${inv.status}`)}</Badge></span>}
      footer={<>
        {canCancel && <Button variant="ghost" icon={<Ban size={14} />} onClick={() => setCancelling(true)}>{inv.status === 'BROUILLON' ? t('bill.cancelDraft') : t('bill.cancelInvoice')}</Button>}
        {inv.status !== 'BROUILLON' && <>
          <Button icon={<Printer size={14} />} onClick={() => printReceipt(inv, me?.clinic.name ?? '', me?.clinic.timezone ?? 'America/Port-au-Prince', 'fr')}>{t('bill.printFr')}</Button>
          <Button icon={<Printer size={14} />} onClick={() => printReceipt(inv, me?.clinic.name ?? '', me?.clinic.timezone ?? 'America/Port-au-Prince', 'ht')}>{t('bill.printHt')}</Button>
        </>}
        {inv.status === 'BROUILLON' && <Button variant="primary" disabled={busy} icon={<Send size={14} />} onClick={() => act(() => api.post<ApiInvoice>(`/invoices/${inv.id}/issue`), t('bill.issued'))}>{t('bill.issue')}</Button>}
      </>}>
      <div className="space-y-4">
        <div className="flex flex-wrap justify-between gap-2 text-[13px]">
          <div><div className="text-muted">{t('common.patientCouple')}</div><Link to={`/patients/${inv.dossier.id}`} className="font-semibold hover:underline">{patientOf(inv)}</Link> <span className="num text-xs text-muted">{inv.dossier.number}</span></div>
          <div className="text-right"><div className="text-muted">{t('common.date')}</div><div className="num">{dateFmt(inv.issuedAt ?? inv.createdAt)}</div></div>
        </div>
        <Table head={[t('bill.colAct'), t('bill.colQty'), t('bill.unitPrice'), t('bill.colAmount')]}>
          {inv.lines.map((l) => <tr key={l.id}><Td>{l.code && <span className="num mr-1.5 text-[11px] text-muted">{l.code}</span>}{l.label}</Td><Td className="num">{l.qty}</Td><Td className="num">{money(Number(l.unitPrice), inv.currency)}</Td><Td className="num">{money(l.qty * Number(l.unitPrice), inv.currency)}</Td></tr>)}
        </Table>
        <div className="grid grid-cols-3 gap-2"><Metric label={t('common.total')} value={money(inv.total, inv.currency)} /><Metric label={t('bill.colPaid')} value={money(inv.paid, inv.currency)} tone={inv.paid > 0 ? 'good' : undefined} /><Metric label={t('bill.colBalance')} value={money(inv.balance, inv.currency)} tone={inv.balance > 0 ? 'warn' : 'good'} /></div>
        {inv.status === 'ANNULEE' && <p className="rounded-md bg-rose-50 p-2.5 text-xs text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{t('bill.cancelledReason', { r: inv.cancelReason ?? '' })}</p>}

        {inv.payments.length > 0 && (
          <div><div className="label mb-1">{t('bill.payments')}</div>
            <ul className="divide-y divide-line rounded border border-line text-[13px]">
              {inv.payments.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 px-3 py-2"><span>{new Date(p.paidAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {t(`bill.m.${p.method}`)}{p.provider && ` (${p.provider})`}{p.reference && <span className="num ml-1 text-[11px] text-muted">{t('bill.ref', { r: p.reference })}</span>}</span><b className="num">{money(Number(p.amount), inv.currency)}</b></li>)}
            </ul>
          </div>
        )}

        {(inv.status === 'EMISE' || inv.status === 'PARTIELLE') && (
          <form className="rounded-md border border-line p-3" onSubmit={(e) => { e.preventDefault(); void act(() => api.post<ApiInvoice>(`/invoices/${inv.id}/payments`, { amount: Number(amount), method, ...(method === 'MOBILE_MONEY' ? { provider, reference } : reference ? { reference } : {}) }), t('bill.paymentSaved')); }}>
            <div className="label mb-2">{t('bill.collect')}</div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(['ESPECES', 'MOBILE_MONEY', 'CARTE', 'VIREMENT', 'CHEQUE', 'ASSURANCE'] as PayMethod[]).map((m) => (
                <button type="button" key={m} onClick={() => setMethod(m)} className={cx('flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold', method === m ? 'border-brand-600 bg-brand-600 text-white' : 'border-line hover:bg-sunken')}>
                  {m === 'MOBILE_MONEY' ? <Smartphone size={12} /> : m === 'ESPECES' ? <Banknote size={12} /> : null}{t(`bill.m.${m}`)}
                </button>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label={t('bill.amount', { cur: inv.currency })}><input id="pay-amount" type="number" step="0.01" min={0.01} max={inv.balance} className={cx(inputCls, 'num')} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
              {method === 'MOBILE_MONEY' && <Field label={t('bill.operator')}><select id="pay-provider" className={inputCls} value={provider} onChange={(e) => setProvider(e.target.value)}><option>MonCash</option><option>Natcash</option><option>Autre</option></select></Field>}
              <Field label={method === 'MOBILE_MONEY' ? t('bill.refRequired') : t('bill.refOptional')}><input id="pay-ref" className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} required={method === 'MOBILE_MONEY'} /></Field>
            </div>
            <Button type="submit" variant="primary" className="mt-3" disabled={busy || !(Number(amount) > 0)}>{t('bill.savePayment')}</Button>
          </form>
        )}
      </div>
      <Modal open={cancelling} onClose={() => setCancelling(false)} title={inv.status === 'BROUILLON' ? t('bill.cancelDraft') : t('bill.cancelInvoice')}
        footer={<><Button variant="ghost" onClick={() => setCancelling(false)}>{t('common.back')}</Button><Button variant="danger" disabled={reason.trim().length < 5 || busy} onClick={async () => { const r = await act(() => api.post<ApiInvoice>(`/invoices/${inv.id}/cancel`, { reason }), t('bill.cancelledToast')); if (r) setCancelling(false); }}>{t('common.confirm')}</Button></>}>
        <Field label={t('bill.reasonLabel')} hint={inv.number ? t('bill.reasonHint') : undefined}><input id="cancel-reason" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('bill.reasonPh')} /></Field>
      </Modal>
    </Modal>
  );
}

/** Reçu imprimable (ticket 80 mm ou A4), en français ou en kreyòl, ouvert dans une fenêtre dédiée. */
function printReceipt(inv: ApiInvoice, clinic: string, tz: string, lang: Lang) {
  const w = window.open('', '_blank', 'width=420,height=640');
  if (!w) return;
  const tr = (k: Parameters<typeof translate>[1]) => translate(lang, k);
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const label = (l: ApiInvoice['lines'][number]) => (lang === 'ht' && l.labelHt ? l.labelHt : l.label);
  const rows = inv.lines.map((l) => `<tr><td>${esc(label(l))}${l.qty > 1 ? ` ×${l.qty}` : ''}</td><td class="r">${money(l.qty * Number(l.unitPrice), inv.currency)}</td></tr>`).join('');
  const pays = inv.payments.map((p) => `<tr><td>${dateFmt(p.paidAt)} ${hhmm(p.paidAt, tz)} · ${tr(`bill.m.${p.method}`)}${p.provider ? ` ${esc(p.provider)}` : ''}${p.reference ? ` (${esc(p.reference)})` : ''}</td><td class="r">${money(Number(p.amount), inv.currency)}</td></tr>`).join('');
  w.document.write(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${tr('receipt.title')} ${esc(inv.number ?? '')}</title><style>
    body{font:13px/1.4 system-ui,sans-serif;margin:24px;color:#111} h1{font-size:16px;margin:0} .m{color:#555;font-size:12px}
    table{width:100%;border-collapse:collapse;margin:12px 0} td{padding:4px 0;border-bottom:1px dashed #ccc} .r{text-align:right;white-space:nowrap}
    .t td{border:0;font-weight:700} @media print{button{display:none}}</style></head><body>
    <h1>${esc(clinic)}</h1><div class="m">${tr('receipt.title')} · ${tr('receipt.invoice')} ${esc(inv.number ?? '')} · ${dateFmt(inv.issuedAt ?? inv.createdAt)}</div>
    <p><b>${esc(patientOf(inv))}</b><br><span class="m">${tr('receipt.dossier')} ${esc(inv.dossier.number)}</span></p>
    <table>${rows}<tr class="t"><td>${tr('receipt.total')}</td><td class="r">${money(inv.total, inv.currency)}</td></tr></table>
    ${pays ? `<div class="m">${tr('receipt.payments')}</div><table>${pays}</table>` : ''}
    <table><tr class="t"><td>${tr('receipt.balance')}</td><td class="r">${money(inv.balance, inv.currency)}</td></tr></table>
    <p class="m">${tr('receipt.thanks')}</p><button onclick="print()">${tr('receipt.print')}</button></body></html>`);
  w.document.close();
  w.focus();
}

// ───────── Caisse du jour ─────────
function Caisse() {
  const { me } = useAuth();
  const { t } = useT();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const { data, loading } = useAsync(() => api.get<ApiCashSummary>('/payments/summary'), []);
  if (loading || !data) return <p className="py-10 text-center text-muted">{t('common.loading')}</p>;
  const currencies = Object.keys(data.totals);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {currencies.length === 0 && <Metric label={t('bill.cashTodayNone')} value="0" />}
        {currencies.map((c) => <Metric key={c} label={t('bill.cashToday', { cur: c })} value={money(data.totals[c].TOTAL, c)} tone="good" />)}
        <Metric label={t('bill.paymentsCount')} value={data.count} />
        <Metric label={t('bill.pending')} value={data.unpaidInvoices} tone={data.unpaidInvoices ? 'warn' : undefined} />
      </div>
      {currencies.map((c) => (
        <Card key={c} title={t('bill.byMethod', { cur: c })}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {Object.entries(data.totals[c]).filter(([k]) => k !== 'TOTAL').map(([k, v]) => <Metric key={k} label={t(`bill.m.${k as PayMethod}`)} value={money(v, c)} />)}
          </div>
        </Card>
      ))}
      <Card title={t('bill.cashList')} bodyClass="p-0">
        <Table head={[t('common.time'), t('agenda.patient'), t('bill.colInvoice'), t('bill.colMode'), t('bill.colRef'), t('bill.colAmount')]}>
          {data.payments.map((p) => <tr key={p.id}><Td className="num">{hhmm(p.paidAt, tz)}</Td><Td>{p.patient}</Td><Td className="num">{p.invoice}</Td><Td>{t(`bill.m.${p.method}`)}{p.provider && ` · ${p.provider}`}</Td><Td className="num text-muted">{p.reference ?? '—'}</Td><Td className="num font-semibold">{money(p.amount, p.currency)}</Td></tr>)}
          {data.payments.length === 0 && <tr><Td className="py-8 text-center text-muted">{t('bill.noCash')}</Td></tr>}
        </Table>
      </Card>
    </div>
  );
}

// ───────── Grille tarifaire ─────────
function Tarifs({ canEdit }: { canEdit: boolean }) {
  const { toast } = useApp();
  const { t } = useT();
  const { data, reload } = useAsync(() => api.get<ApiTariff[]>('/tariffs?all=true'), []);
  const [f, setF] = useState({ code: '', label: '', labelHt: '', category: '', price: '', currency: 'HTG' as Currency });
  const missingHt = (data ?? []).filter((x) => x.active && !x.labelHt).length;
  const saveField = async (id: string, label: string, patch: Record<string, unknown>) => {
    try { await api.patch(`/tariffs/${id}`, patch); toast(t('bill.priceUpdated', { l: label })); void reload(); } catch (err) { toast((err as Error).message, 'bad'); }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card title={t('bill.tariffsTitle')} subtitle={canEdit ? t('bill.tariffsEdit') : t('bill.tariffsRO')} bodyClass="p-0">
        {missingHt > 0 && <p className="border-b border-line bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{t('bill.missingHt', { n: missingHt })}</p>}
        <Table head={[t('bill.colCode'), t('bill.colAct'), t('bill.labelHt'), t('bill.colCategory'), t('bill.colPrice'), t('common.status')]}>
          {(data ?? []).map((tf) => (
            <tr key={tf.id}>
              <Td className="num font-semibold">{tf.code}</Td><Td>{tf.label}</Td>
              <Td>{canEdit ? (
                <input aria-label={`${t('bill.labelHt')} · ${tf.label}`} lang="ht" defaultValue={tf.labelHt ?? ''} placeholder="—" className={cx(inputCls, 'w-48')}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v === (tf.labelHt ?? '')) return; void saveField(tf.id, tf.label, { labelHt: v || undefined }); }} />
              ) : <span lang="ht" className={cx(!tf.labelHt && 'text-muted')}>{tf.labelHt ?? '—'}</span>}</Td>
              <Td className="text-muted">{tf.category}</Td>
              <Td>{canEdit ? (
                <input aria-label={`${t('bill.colPrice')} ${tf.label}`} type="number" defaultValue={Number(tf.price)} className={cx(inputCls, 'num w-32')}
                  onBlur={(e) => { const v = Number(e.target.value); if (v === Number(tf.price)) return; void saveField(tf.id, tf.label, { price: v }); }} />
              ) : <span className="num">{money(Number(tf.price), tf.currency)}</span>}</Td>
              <Td>{canEdit ? <button className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300" onClick={async () => { await api.patch(`/tariffs/${tf.id}`, { active: !tf.active }); void reload(); }}>{tf.active ? t('bill.active') : t('bill.inactive')}</button> : <Badge tone={tf.active ? 'good' : 'neutral'}>{tf.active ? t('bill.active') : t('bill.inactive')}</Badge>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      {canEdit && (
        <Card title={t('bill.addAct')}>
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault();
            try { await api.post('/tariffs', { ...f, labelHt: f.labelHt || undefined, price: Number(f.price), category: f.category || 'Autre' }); toast(t('bill.actAdded')); setF({ code: '', label: '', labelHt: '', category: '', price: '', currency: f.currency }); void reload(); }
            catch (err) { toast((err as Error).message, 'bad'); }
          }}>
            <div className="grid grid-cols-[90px_1fr] gap-2"><Field label={t('bill.colCode')}><input id="t-code" required className={inputCls} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field><Field label={t('bill.lineLabel')}><input id="t-label" required className={inputCls} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field></div>
            <Field label={t('bill.labelHt')} hint={t('bill.labelHtHint')}><input id="t-label-ht" lang="ht" className={inputCls} value={f.labelHt} onChange={(e) => setF({ ...f, labelHt: e.target.value })} /></Field>
            <Field label={t('bill.colCategory')}><input id="t-cat" className={inputCls} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="ex. Biologie" /></Field>
            <div className="grid grid-cols-[1fr_90px] gap-2"><Field label={t('bill.colPrice')}><input id="t-price" required type="number" min={0} className={cx(inputCls, 'num')} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field><Field label={t('bill.currency')}><select id="t-cur" className={inputCls} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value as Currency })}><option>HTG</option><option>USD</option></select></Field></div>
            <Button type="submit" variant="primary" className="w-full">{t('common.add')}</Button>
          </form>
        </Card>
      )}
    </div>
  );
}
