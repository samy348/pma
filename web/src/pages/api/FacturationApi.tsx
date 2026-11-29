import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Receipt, Printer, Ban, Send, Trash2, Wallet, Smartphone, Banknote, Tags } from 'lucide-react';
import { api, type ApiCashSummary, type ApiDossier, type ApiInvoice, type ApiTariff, type Currency, type PayMethod } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/store';
import { hhmm, money } from '../../lib/time';
import { Badge, Button, Card, Field, Metric, Modal, PageHeader, Table, Td, Tabs, inputCls, cx, type Tone } from '../../components/ui';

const statusMeta: Record<ApiInvoice['status'], { label: string; tone: Tone }> = {
  BROUILLON: { label: 'Brouillon', tone: 'neutral' }, EMISE: { label: 'À payer', tone: 'warn' }, PARTIELLE: { label: 'Paiement partiel', tone: 'info' }, PAYEE: { label: 'Payée', tone: 'good' }, ANNULEE: { label: 'Annulée', tone: 'bad' },
};
export const methodLabel: Record<PayMethod, string> = { ESPECES: 'Espèces', MOBILE_MONEY: 'Mobile money', CARTE: 'Carte', VIREMENT: 'Virement', CHEQUE: 'Chèque', ASSURANCE: 'Assurance' };
const patientOf = (i: ApiInvoice) => `${i.dossier.woman.firstName} ${i.dossier.woman.lastName}${i.dossier.partner ? ` & ${i.dossier.partner.firstName}` : ''}`;

export default function FacturationApi() {
  const { me } = useAuth();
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
    return <div><PageHeader title="Facturation" /><Card><p className="py-10 text-center text-muted">Accès réservé à l'accueil et à la direction.</p></Card></div>;
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Facturation" subtitle={`Factures en ${cur} ou USD · espèces, mobile money (MonCash, Natcash), carte, virement, assurance`}
        actions={<><Tabs value={tab} onChange={setTab} items={[{ id: 'factures', label: <span className="flex items-center gap-1"><Receipt size={13} />Factures</span> }, { id: 'caisse', label: <span className="flex items-center gap-1"><Wallet size={13} />Caisse du jour</span> }, { id: 'tarifs', label: <span className="flex items-center gap-1"><Tags size={13} />Tarifs</span> }]} />
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setCreating(true)}>Nouvelle facture</Button></>} />

      {tab === 'factures' && (
        <>
          {filter === 'IMPAYEES' && due.length > 0 && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Metric label="Factures à encaisser" value={due.length} tone="warn" />
              {(['HTG', 'USD'] as Currency[]).map((c) => { const n = due.filter((i) => i.currency === c).reduce((a, i) => a + i.balance, 0); return n ? <Metric key={c} label={`Reste dû (${c})`} value={money(n, c)} /> : null; })}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Tabs value={filter} onChange={setFilter} items={[{ id: 'IMPAYEES', label: 'À encaisser' }, { id: 'BROUILLON', label: 'Brouillons' }, { id: 'PAYEE', label: 'Payées' }, { id: 'all', label: 'Toutes' }]} />
            <div className="flex h-8 items-center gap-2 rounded border border-line bg-panel px-2.5 md:w-72"><Search size={14} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N° de facture ou patiente…" className="flex-1 bg-transparent outline-none" aria-label="Rechercher une facture" /></div>
          </div>
          {list.error && <p role="alert" className="rounded-md bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{list.error}</p>}
          <Card bodyClass="p-0">
            <Table head={['Facture', 'Patiente / couple', 'Date', 'Total', 'Payé', 'Reste dû', 'Statut']}>
              {rows.map((i) => (
                <tr key={i.id} className="cursor-pointer hover:bg-sunken/60" onClick={() => setOpenId(i.id)}>
                  <Td className="num font-semibold">{i.number ?? '—'}</Td>
                  <Td>{patientOf(i)}<div className="num text-[11px] text-muted">{i.dossier.number}</div></Td>
                  <Td className="num">{new Date(i.issuedAt ?? i.createdAt).toLocaleDateString('fr-FR')}</Td>
                  <Td className="num">{money(i.total, i.currency)}</Td>
                  <Td className="num">{money(i.paid, i.currency)}</Td>
                  <Td className={cx('num font-semibold', i.balance > 0 && 'text-amber-700 dark:text-amber-300')}>{money(i.balance, i.currency)}</Td>
                  <Td><Badge tone={statusMeta[i.status].tone}>{statusMeta[i.status].label}</Badge></Td>
                </tr>
              ))}
              {!list.loading && rows.length === 0 && <tr><Td className="py-10 text-center text-muted">Aucune facture dans cette liste.</Td></tr>}
              {list.loading && <tr><Td className="py-10 text-center text-muted">Chargement…</Td></tr>}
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
interface Line { code?: string; label: string; qty: number; unitPrice: number }
function NewInvoice({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { me } = useAuth();
  const { toast } = useApp();
  const [q, setQ] = useState('');
  const [dossier, setDossier] = useState<ApiDossier | null>(null);
  const [currency, setCurrency] = useState<Currency>(me?.clinic.currency ?? 'HTG');
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const tariffs = useAsync(() => api.get<ApiTariff[]>('/tariffs'), []);
  const [results, setResults] = useState<ApiDossier[]>([]);
  useEffect(() => {
    if (dossier) return;
    const t = setTimeout(() => { api.get<ApiDossier[]>(`/dossiers${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => setResults(r.slice(0, 6))).catch(() => setResults([])); }, 200);
    return () => clearTimeout(t);
  }, [q, dossier]);
  const total = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
  const byCat = useMemo(() => {
    const m = new Map<string, ApiTariff[]>();
    for (const t of tariffs.data ?? []) if (t.currency === currency) m.set(t.category, [...(m.get(t.category) ?? []), t]);
    return [...m.entries()];
  }, [tariffs.data, currency]);

  return (
    <Modal open onClose={onClose} title="Nouvelle facture" width="max-w-4xl"
      footer={<><span className="mr-auto self-center text-sm">Total : <b className="num">{money(total, currency)}</b></span><Button variant="ghost" onClick={onClose}>Annuler</Button>
        <Button variant="primary" disabled={!dossier || !lines.length || busy || lines.some((l) => l.label.trim().length < 2)} onClick={async () => {
          setBusy(true);
          try { const inv = await api.post<ApiInvoice>(`/dossiers/${dossier!.id}/invoices`, { currency, lines }); toast('Facture créée en brouillon'); onCreated(inv.id); }
          catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(false); }
        }}>Créer le brouillon</Button></>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <Field label="Dossier">
            {dossier ? (
              <div className="flex items-center justify-between rounded border border-brand-300 bg-brand-50 px-3 py-2 dark:bg-brand-900/30">
                <span><b>{dossier.woman.firstName} {dossier.woman.lastName}</b>{dossier.partner && ` & ${dossier.partner.firstName}`} <span className="num text-xs text-muted">{dossier.number}</span></span>
                <Button size="sm" variant="ghost" onClick={() => setDossier(null)}>Changer</Button>
              </div>
            ) : (
              <div>
                <input id="inv-dossier" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom de la patiente ou n° de dossier…" />
                <ul className="mt-1 max-h-48 overflow-y-auto rounded border border-line">
                  {results.map((d) => <li key={d.id}><button className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-sunken" onClick={() => setDossier(d)}>{d.woman.firstName} {d.woman.lastName}{d.partner && ` & ${d.partner.firstName}`} <span className="num text-[11px] text-muted">{d.number}</span></button></li>)}
                  {results.length === 0 && <li className="px-3 py-2 text-xs text-muted">Aucun dossier trouvé</li>}
                </ul>
              </div>
            )}
          </Field>
          <div>
            <div className="mb-1.5 flex items-center justify-between"><span className="label">Lignes</span><Tabs value={currency} onChange={(v) => { setCurrency(v); setLines([]); }} items={[{ id: 'HTG', label: 'HTG' }, { id: 'USD', label: 'USD' }]} /></div>
            <div className="space-y-2">
              {lines.map((l, i) => (
                <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_70px_120px_auto]">
                  <input aria-label="Libellé" className={inputCls} value={l.label} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <input aria-label="Quantité" type="number" min={1} className={cx(inputCls, 'num')} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))} />
                  <input aria-label="Prix unitaire" type="number" min={0} className={cx(inputCls, 'num')} value={l.unitPrice} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unitPrice: Math.max(0, Number(e.target.value)) } : x)))} />
                  <Button variant="ghost" aria-label="Retirer la ligne" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
                </div>
              ))}
              {lines.length === 0 && <p className="rounded border border-dashed border-line p-4 text-center text-xs text-muted">Choisissez des actes dans la grille tarifaire, ou ajoutez une ligne libre.</p>}
              <Button size="sm" icon={<Plus size={13} />} onClick={() => setLines([...lines, { label: '', qty: 1, unitPrice: 0 }])}>Ligne libre</Button>
            </div>
          </div>
        </div>
        <div>
          <div className="label mb-1.5">Grille tarifaire ({currency})</div>
          <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
            {byCat.map(([cat, ts]) => (
              <div key={cat}>
                <div className="mb-1 text-[11px] font-semibold text-muted">{cat}</div>
                {ts.map((t) => (
                  <button key={t.id} onClick={() => setLines([...lines, { code: t.code, label: t.label, qty: 1, unitPrice: Number(t.price) }])}
                    className="mb-1 flex w-full items-center justify-between gap-2 rounded border border-line px-2.5 py-1.5 text-left text-[12px] hover:border-brand-300 hover:bg-sunken">
                    <span>{t.label}</span><span className="num shrink-0 text-muted">{Number(t.price).toLocaleString('fr-FR')}</span>
                  </button>
                ))}
              </div>
            ))}
            {byCat.length === 0 && <p className="text-xs text-muted">Aucun tarif en {currency}. La direction peut en ajouter dans l'onglet Tarifs.</p>}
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
  if (!inv) return <Modal open onClose={onClose} title="Facture"><p className="py-6 text-center text-muted">Chargement…</p></Modal>;
  const canCancel = inv.status !== 'ANNULEE' && inv.paid === 0 && (inv.status === 'BROUILLON' || canCancelIssued);

  return (
    <Modal open onClose={onClose} width="max-w-3xl" title={<span className="flex items-center gap-2">Facture {inv.number ?? '(brouillon)'} <Badge tone={statusMeta[inv.status].tone}>{statusMeta[inv.status].label}</Badge></span>}
      footer={<>
        {canCancel && <Button variant="ghost" icon={<Ban size={14} />} onClick={() => setCancelling(true)}>{inv.status === 'BROUILLON' ? 'Annuler le brouillon' : 'Annuler la facture'}</Button>}
        {inv.status !== 'BROUILLON' && <Button icon={<Printer size={14} />} onClick={() => printReceipt(inv, me?.clinic.name ?? '', me?.clinic.timezone ?? 'America/Port-au-Prince')}>Imprimer le reçu</Button>}
        {inv.status === 'BROUILLON' && <Button variant="primary" disabled={busy} icon={<Send size={14} />} onClick={() => act(() => api.post<ApiInvoice>(`/invoices/${inv.id}/issue`), 'Facture émise : numéro définitif attribué')}>Émettre la facture</Button>}
      </>}>
      <div className="space-y-4">
        <div className="flex flex-wrap justify-between gap-2 text-[13px]">
          <div><div className="text-muted">Patiente / couple</div><Link to={`/patients/${inv.dossier.id}`} className="font-semibold hover:underline">{patientOf(inv)}</Link> <span className="num text-xs text-muted">{inv.dossier.number}</span></div>
          <div className="text-right"><div className="text-muted">Date</div><div className="num">{new Date(inv.issuedAt ?? inv.createdAt).toLocaleDateString('fr-FR')}</div></div>
        </div>
        <Table head={['Acte', 'Qté', 'Prix unitaire', 'Montant']}>
          {inv.lines.map((l) => <tr key={l.id}><Td>{l.code && <span className="num mr-1.5 text-[11px] text-muted">{l.code}</span>}{l.label}</Td><Td className="num">{l.qty}</Td><Td className="num">{money(Number(l.unitPrice), inv.currency)}</Td><Td className="num">{money(l.qty * Number(l.unitPrice), inv.currency)}</Td></tr>)}
        </Table>
        <div className="grid grid-cols-3 gap-2"><Metric label="Total" value={money(inv.total, inv.currency)} /><Metric label="Payé" value={money(inv.paid, inv.currency)} tone={inv.paid > 0 ? 'good' : undefined} /><Metric label="Reste dû" value={money(inv.balance, inv.currency)} tone={inv.balance > 0 ? 'warn' : 'good'} /></div>
        {inv.status === 'ANNULEE' && <p className="rounded-md bg-rose-50 p-2.5 text-xs text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">Annulée · motif : {inv.cancelReason}</p>}

        {inv.payments.length > 0 && (
          <div><div className="label mb-1">Paiements</div>
            <ul className="divide-y divide-line rounded border border-line text-[13px]">
              {inv.payments.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 px-3 py-2"><span>{new Date(p.paidAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {methodLabel[p.method]}{p.provider && ` (${p.provider})`}{p.reference && <span className="num ml-1 text-[11px] text-muted">réf. {p.reference}</span>}</span><b className="num">{money(Number(p.amount), inv.currency)}</b></li>)}
            </ul>
          </div>
        )}

        {(inv.status === 'EMISE' || inv.status === 'PARTIELLE') && (
          <form className="rounded-md border border-line p-3" onSubmit={(e) => { e.preventDefault(); void act(() => api.post<ApiInvoice>(`/invoices/${inv.id}/payments`, { amount: Number(amount), method, ...(method === 'MOBILE_MONEY' ? { provider, reference } : reference ? { reference } : {}) }), 'Paiement enregistré'); }}>
            <div className="label mb-2">Encaisser</div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(['ESPECES', 'MOBILE_MONEY', 'CARTE', 'VIREMENT', 'CHEQUE', 'ASSURANCE'] as PayMethod[]).map((m) => (
                <button type="button" key={m} onClick={() => setMethod(m)} className={cx('flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold', method === m ? 'border-brand-600 bg-brand-600 text-white' : 'border-line hover:bg-sunken')}>
                  {m === 'MOBILE_MONEY' ? <Smartphone size={12} /> : m === 'ESPECES' ? <Banknote size={12} /> : null}{methodLabel[m]}
                </button>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label={`Montant (${inv.currency})`}><input id="pay-amount" type="number" step="0.01" min={0.01} max={inv.balance} className={cx(inputCls, 'num')} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
              {method === 'MOBILE_MONEY' && <Field label="Opérateur"><select id="pay-provider" className={inputCls} value={provider} onChange={(e) => setProvider(e.target.value)}><option>MonCash</option><option>Natcash</option><option>Autre</option></select></Field>}
              <Field label={method === 'MOBILE_MONEY' ? 'Référence de transaction (obligatoire)' : 'Référence (facultatif)'}><input id="pay-ref" className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} required={method === 'MOBILE_MONEY'} /></Field>
            </div>
            <Button type="submit" variant="primary" className="mt-3" disabled={busy || !(Number(amount) > 0)}>Enregistrer le paiement</Button>
          </form>
        )}
      </div>
      <Modal open={cancelling} onClose={() => setCancelling(false)} title={inv.status === 'BROUILLON' ? 'Annuler le brouillon' : 'Annuler la facture'}
        footer={<><Button variant="ghost" onClick={() => setCancelling(false)}>Retour</Button><Button variant="danger" disabled={reason.trim().length < 5 || busy} onClick={async () => { const r = await act(() => api.post<ApiInvoice>(`/invoices/${inv.id}/cancel`, { reason }), 'Facture annulée'); if (r) setCancelling(false); }}>Confirmer</Button></>}>
        <Field label="Motif (obligatoire, conservé dans le journal)" hint={inv.number ? 'Le numéro de facture est conservé : rien n’est effacé.' : undefined}><input id="cancel-reason" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ex. Doublon de saisie" /></Field>
      </Modal>
    </Modal>
  );
}

/** Reçu imprimable (format ticket 80 mm ou A4), ouvert dans une fenêtre dédiée. */
function printReceipt(inv: ApiInvoice, clinic: string, tz: string) {
  const w = window.open('', '_blank', 'width=420,height=640');
  if (!w) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const rows = inv.lines.map((l) => `<tr><td>${esc(l.label)}${l.qty > 1 ? ` ×${l.qty}` : ''}</td><td class="r">${money(l.qty * Number(l.unitPrice), inv.currency)}</td></tr>`).join('');
  const pays = inv.payments.map((p) => `<tr><td>${new Date(p.paidAt).toLocaleDateString('fr-FR')} ${hhmm(p.paidAt, tz)} · ${methodLabel[p.method]}${p.provider ? ` ${esc(p.provider)}` : ''}${p.reference ? ` (${esc(p.reference)})` : ''}</td><td class="r">${money(Number(p.amount), inv.currency)}</td></tr>`).join('');
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Reçu ${esc(inv.number ?? '')}</title><style>
    body{font:13px/1.4 system-ui,sans-serif;margin:24px;color:#111} h1{font-size:16px;margin:0} .m{color:#555;font-size:12px}
    table{width:100%;border-collapse:collapse;margin:12px 0} td{padding:4px 0;border-bottom:1px dashed #ccc} .r{text-align:right;white-space:nowrap}
    .t td{border:0;font-weight:700} @media print{button{display:none}}</style></head><body>
    <h1>${esc(clinic)}</h1><div class="m">Reçu de paiement · Facture ${esc(inv.number ?? '')} · ${new Date(inv.issuedAt ?? inv.createdAt).toLocaleDateString('fr-FR')}</div>
    <p><b>${esc(patientOf(inv))}</b><br><span class="m">Dossier ${esc(inv.dossier.number)}</span></p>
    <table>${rows}<tr class="t"><td>Total</td><td class="r">${money(inv.total, inv.currency)}</td></tr></table>
    ${pays ? `<div class="m">Paiements</div><table>${pays}</table>` : ''}
    <table><tr class="t"><td>Reste dû</td><td class="r">${money(inv.balance, inv.currency)}</td></tr></table>
    <p class="m">Merci de votre confiance.</p><button onclick="print()">Imprimer</button></body></html>`);
  w.document.close();
  w.focus();
}

// ───────── Caisse du jour ─────────
function Caisse() {
  const { me } = useAuth();
  const tz = me?.clinic.timezone ?? 'America/Port-au-Prince';
  const { data, loading } = useAsync(() => api.get<ApiCashSummary>('/payments/summary'), []);
  if (loading || !data) return <p className="py-10 text-center text-muted">Chargement…</p>;
  const currencies = Object.keys(data.totals);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {currencies.length === 0 && <Metric label="Encaissé aujourd'hui" value="0" />}
        {currencies.map((c) => <Metric key={c} label={`Encaissé aujourd'hui (${c})`} value={money(data.totals[c].TOTAL, c)} tone="good" />)}
        <Metric label="Paiements" value={data.count} />
        <Metric label="Factures en attente" value={data.unpaidInvoices} tone={data.unpaidInvoices ? 'warn' : undefined} />
      </div>
      {currencies.map((c) => (
        <Card key={c} title={`Répartition par mode de paiement (${c})`}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {Object.entries(data.totals[c]).filter(([k]) => k !== 'TOTAL').map(([k, v]) => <Metric key={k} label={methodLabel[k as PayMethod]} value={money(v, c)} />)}
          </div>
        </Card>
      ))}
      <Card title="Encaissements du jour" bodyClass="p-0">
        <Table head={['Heure', 'Patiente', 'Facture', 'Mode', 'Référence', 'Montant']}>
          {data.payments.map((p) => <tr key={p.id}><Td className="num">{hhmm(p.paidAt, tz)}</Td><Td>{p.patient}</Td><Td className="num">{p.invoice}</Td><Td>{methodLabel[p.method]}{p.provider && ` · ${p.provider}`}</Td><Td className="num text-muted">{p.reference ?? '—'}</Td><Td className="num font-semibold">{money(p.amount, p.currency)}</Td></tr>)}
          {data.payments.length === 0 && <tr><Td className="py-8 text-center text-muted">Aucun encaissement aujourd'hui.</Td></tr>}
        </Table>
      </Card>
    </div>
  );
}

// ───────── Grille tarifaire ─────────
function Tarifs({ canEdit }: { canEdit: boolean }) {
  const { toast } = useApp();
  const { data, reload } = useAsync(() => api.get<ApiTariff[]>('/tariffs?all=true'), []);
  const [f, setF] = useState({ code: '', label: '', category: '', price: '', currency: 'HTG' as Currency });
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card title="Grille tarifaire de la clinique" subtitle={canEdit ? 'Cliquez sur un prix pour le modifier' : 'Modifiable par la direction'} bodyClass="p-0">
        <Table head={['Code', 'Acte', 'Catégorie', 'Prix', 'Statut']}>
          {(data ?? []).map((t) => (
            <tr key={t.id}>
              <Td className="num font-semibold">{t.code}</Td><Td>{t.label}</Td><Td className="text-muted">{t.category}</Td>
              <Td>{canEdit ? (
                <input aria-label={`Prix ${t.label}`} type="number" defaultValue={Number(t.price)} className={cx(inputCls, 'num w-32')}
                  onBlur={async (e) => { const v = Number(e.target.value); if (v === Number(t.price)) return; try { await api.patch(`/tariffs/${t.id}`, { price: v }); toast(`Tarif « ${t.label} » mis à jour`); void reload(); } catch (err) { toast((err as Error).message, 'bad'); } }} />
              ) : <span className="num">{money(Number(t.price), t.currency)}</span>}</Td>
              <Td>{canEdit ? <button className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300" onClick={async () => { await api.patch(`/tariffs/${t.id}`, { active: !t.active }); void reload(); }}>{t.active ? 'Actif' : 'Inactif'}</button> : <Badge tone={t.active ? 'good' : 'neutral'}>{t.active ? 'Actif' : 'Inactif'}</Badge>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      {canEdit && (
        <Card title="Ajouter un acte">
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault();
            try { await api.post('/tariffs', { ...f, price: Number(f.price), category: f.category || 'Autre' }); toast('Acte ajouté'); setF({ code: '', label: '', category: '', price: '', currency: f.currency }); void reload(); }
            catch (err) { toast((err as Error).message, 'bad'); }
          }}>
            <div className="grid grid-cols-[90px_1fr] gap-2"><Field label="Code"><input id="t-code" required className={inputCls} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field><Field label="Libellé"><input id="t-label" required className={inputCls} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field></div>
            <Field label="Catégorie"><input id="t-cat" className={inputCls} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="ex. Biologie" /></Field>
            <div className="grid grid-cols-[1fr_90px] gap-2"><Field label="Prix"><input id="t-price" required type="number" min={0} className={cx(inputCls, 'num')} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field><Field label="Devise"><select id="t-cur" className={inputCls} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value as Currency })}><option>HTG</option><option>USD</option></select></Field></div>
            <Button type="submit" variant="primary" className="w-full">Ajouter</Button>
          </form>
        </Card>
      )}
    </div>
  );
}
