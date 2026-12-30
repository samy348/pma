import { useCallback, useEffect, useState } from 'react';
import { Bell, CalendarDays, FileSignature, LogOut, Phone, Receipt, ShieldCheck } from 'lucide-react';
import { translate, formatLongDate, type Key, type Lang } from '../../i18n';
import { hhmm, localYmd, money } from '../../lib/time';
import { cx } from '../../components/ui';

// Portail patient : application distincte de l'espace du personnel (session et client HTTP séparés).
// Pensé pour un téléphone : connexion par code SMS, textes en kreyòl ou en français.

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';
const TOKEN = 'artis-patient-token';
const LANG = 'artis-patient-lang';
const store = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch { /* indisponible */ } },
};

class PortalError extends Error { constructor(public status: number, msg: string) { super(msg); } }
async function call<T>(method: string, path: string, body?: unknown, token?: string | null): Promise<T> {
  const r = await fetch(BASE + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new PortalError(r.status, (data as { error?: string }).error ?? `Erreur ${r.status}`);
  return data as T;
}

type Stage = 'BILAN' | 'STIMULATION' | 'DECLENCHEMENT' | 'PONCTION' | 'CULTURE' | 'TRANSFERT' | 'ATTENTE_HCG' | 'GROSSESSE';
interface Overview {
  patient: { firstName: string; lastName: string; reminderChannel?: 'SMS' | 'WHATSAPP' | 'AUCUN' };
  clinic: { name: string; phone: string | null; address: string | null; timezone: string; currency: string };
  locale: Lang;
  appointments: { id: string; type: string; startsAt: string; endsAt: string; room: string }[];
  journey: { technique: string; stage: Stage; triggerAt: string | null; triggerDrug: string | null; opuAt: string | null; transferAt: string | null; hcgDueAt: string | null } | null;
  consents: { id: string; type: string; dueAt: string | null }[];
  invoices: { id: string; number: string | null; issuedAt: string | null; currency: string; status: string; total: number; paid: number; balance: number; lines: { label: string; labelHt: string | null; qty: number; unitPrice: number }[] }[];
}
const STEPS: Stage[] = ['BILAN', 'STIMULATION', 'DECLENCHEMENT', 'PONCTION', 'CULTURE', 'TRANSFERT', 'ATTENTE_HCG', 'GROSSESSE'];

export default function PatientPortal() {
  const [lang, setLangState] = useState<Lang>(() => (store.get(LANG) as Lang) ?? 'ht');
  const [token, setToken] = useState<string | null>(() => store.get(TOKEN));
  const t = useCallback((k: Key, v?: Record<string, string | number>) => translate(lang, k, v), [lang]);
  const setLang = (l: Lang) => {
    setLangState(l); store.set(LANG, l);
    if (token) call('PATCH', '/portal/me', { locale: l }, token).catch(() => {});
  };
  const logout = () => { store.set(TOKEN, null); setToken(null); };
  useEffect(() => { document.documentElement.lang = lang === 'ht' ? 'ht' : 'fr'; document.title = `${t('portal.title')} · ARTIS PMA`; }, [lang, t]);

  return (
    <div className="min-h-screen bg-sunken text-ink">
      <header className="sticky top-0 z-10 border-b border-line bg-panel/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-4">
          <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-md bg-brand-600 text-sm font-bold text-white">A</span><span className="text-[15px] font-semibold">{t('portal.title')}</span></div>
          <div className="flex items-center gap-2">
            <div role="group" aria-label="Langue / Lang" className="flex rounded border border-line text-xs font-semibold">
              {(['ht', 'fr'] as Lang[]).map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={cx('px-2.5 py-1', lang === l ? 'bg-brand-600 text-white' : 'text-muted')}>{l === 'ht' ? 'KR' : 'FR'}</button>)}
            </div>
            {token && <button onClick={logout} aria-label={t('portal.logout')} title={t('portal.logout')} className="rounded p-1.5 text-muted hover:text-ink"><LogOut size={18} /></button>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-5">
        {token ? <Home token={token} t={t} lang={lang} onExpired={logout} onLocale={(l) => { if (!store.get(LANG)) { setLangState(l); store.set(LANG, l); } }} />
          : <Login t={t} onLogged={(tk, locale) => { store.set(TOKEN, tk); setToken(tk); if (!store.get(LANG)) setLang(locale); }} />}
      </main>
    </div>
  );
}

type T = (k: Key, v?: Record<string, string | number>) => string;
const inputCls = 'h-12 w-full rounded-lg border border-line bg-panel px-3 text-[16px] outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200';
const btnCls = 'h-12 w-full rounded-lg bg-brand-600 text-[15px] font-semibold text-white disabled:opacity-50';

function Login({ t, onLogged }: { t: T; onLogged: (token: string, locale: Lang) => void }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => { if (!wait) return; const id = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(id); }, [wait]);

  const sendCode = async () => {
    setBusy(true); setError('');
    try { await call('POST', '/portal/otp', { phone }); setStep('code'); setWait(60); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const login = async () => {
    setBusy(true); setError('');
    try { const r = await call<{ token: string; locale: Lang }>('POST', '/portal/login', { phone, code }); onLogged(r.token, r.locale); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5 pt-4">
      <div className="rounded-xl border border-line bg-panel p-5 shadow-card">
        {step === 'phone' ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void sendCode(); }}>
            <label htmlFor="pp-phone" className="block text-sm font-semibold">{t('portal.phone')}</label>
            <input id="pp-phone" type="tel" inputMode="tel" autoComplete="tel" className={inputCls} placeholder="3700 0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <p className="text-xs text-muted">{t('portal.phoneHint')}</p>
            <button type="submit" className={btnCls} disabled={busy || phone.replace(/\D/g, '').length < 8}>{t('portal.sendCode')}</button>
          </form>
        ) : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void login(); }}>
            <p role="status" className="rounded-lg bg-brand-50 p-3 text-[13px] dark:bg-brand-900/30">{t('portal.codeSent')}</p>
            <label htmlFor="pp-code" className="block text-sm font-semibold">{t('portal.code')}</label>
            <input id="pp-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className={cx(inputCls, 'num text-center text-2xl tracking-[0.5em]')} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
            <button type="submit" className={btnCls} disabled={busy || code.length !== 6}>{t('portal.login')}</button>
            <div className="flex justify-between text-[13px]">
              <button type="button" className="font-semibold text-brand-600 disabled:text-muted" disabled={wait > 0 || busy} onClick={() => void sendCode()}>{wait > 0 ? t('portal.resendIn', { s: wait }) : t('portal.resend')}</button>
              <button type="button" className="text-muted" onClick={() => { setStep('phone'); setCode(''); setError(''); }}>{t('portal.changePhone')}</button>
            </div>
          </form>
        )}
        {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-[13px] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      </div>
      <p className="text-center text-[13px] text-muted">{t('portal.noAccess')}</p>
    </div>
  );
}

function Home({ token, t, lang, onExpired, onLocale }: { token: string; t: T; lang: Lang; onExpired: () => void; onLocale: (l: Lang) => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    call<Overview>('GET', '/portal/overview', undefined, token).then((d) => { setData(d); onLocale(d.locale); }).catch((e: PortalError) => { if (e.status === 401) onExpired(); else setError(e.message); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  if (error) return <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>;
  if (!data) return <p className="py-10 text-center text-muted">…</p>;
  const tz = data.clinic.timezone;
  const day = (iso: string) => formatLongDate(localYmd(new Date(iso), tz), lang);
  const when = (iso: string) => `${day(iso)} ${t('portal.at')} ${hhmm(iso, tz)}`;
  const next = data.appointments[0];
  const j = data.journey;
  const todo = j && (j.stage === 'DECLENCHEMENT'
    ? (j.triggerAt ? t('portal.do.DECLENCHEMENT', { drug: j.triggerDrug ?? '', date: day(j.triggerAt), time: hhmm(j.triggerAt, tz) }) : t('portal.do.DECLENCHEMENT_NOTIME'))
    : j.stage === 'ATTENTE_HCG' ? t('portal.do.ATTENTE_HCG', { date: j.hcgDueAt ? day(j.hcgDueAt) : '—' })
    : t(`portal.do.${j.stage}` as Key));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t('portal.hello', { name: data.patient.firstName })}</h1>

      {next && (
        <section aria-labelledby="pp-next" className="rounded-xl bg-brand-600 p-4 text-white shadow-card">
          <h2 id="pp-next" className="text-xs font-semibold uppercase tracking-wide opacity-80">{t('portal.nextAppt')}</h2>
          <p className="mt-1 text-lg font-semibold">{t(`portal.appt.${next.type}` as Key)}</p>
          <p className="text-[15px]">{when(next.startsAt)}</p>
          <p className="text-[13px] opacity-80">{t('portal.room')} : {next.room}</p>
        </section>
      )}

      <Section title={t('portal.journey')} icon={<ShieldCheck size={16} />}>
        {j ? (
          <>
            <ol className="flex flex-wrap gap-1.5" aria-label={t('portal.journey')}>
              {STEPS.filter((s) => j.technique !== 'TEC' || !['STIMULATION', 'DECLENCHEMENT', 'PONCTION', 'CULTURE'].includes(s)).map((s) => {
                const idx = STEPS.indexOf(s), cur = STEPS.indexOf(j.stage);
                return <li key={s} aria-current={s === j.stage ? 'step' : undefined} className={cx('rounded-full px-2.5 py-1 text-xs font-semibold', s === j.stage ? 'bg-brand-600 text-white' : idx < cur ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-200' : 'bg-sunken text-muted')}>{t(`portal.step.${s}` as Key)}</li>;
              })}
            </ol>
            {todo && <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[14px] dark:border-amber-800 dark:bg-amber-950/30"><b className="block text-xs uppercase tracking-wide text-amber-800 dark:text-amber-200">{t('portal.todo')}</b>{todo}</div>}
          </>
        ) : <p className="text-[14px] text-muted">{t('portal.noJourney')}</p>}
      </Section>

      <Section title={t('portal.appts')} icon={<CalendarDays size={16} />}>
        {data.appointments.length ? (
          <ul className="divide-y divide-line">{data.appointments.map((a) => (
            <li key={a.id} className="py-2.5"><div className="font-semibold">{t(`portal.appt.${a.type}` as Key)}</div><div className="text-[13px] text-muted">{when(a.startsAt)} · {a.room}</div></li>
          ))}</ul>
        ) : <p className="text-[14px] text-muted">{t('portal.noAppt')}</p>}
      </Section>

      {data.consents.length > 0 && (
        <Section title={t('portal.consents')} icon={<FileSignature size={16} />}>
          <ul className="space-y-1.5">{data.consents.map((c) => (
            <li key={c.id} className="flex flex-wrap justify-between gap-2 text-[14px]"><span>{t(`portal.consent.${c.type}` as Key)}</span>{c.dueAt && <span className="text-[13px] text-amber-700 dark:text-amber-300">{t('portal.before', { date: day(c.dueAt) })}</span>}</li>
          ))}</ul>
          <p className="mt-2 text-xs text-muted">{t('portal.consentsHelp')}</p>
        </Section>
      )}

      {data.invoices.length > 0 && (
        <Section title={t('portal.invoices')} icon={<Receipt size={16} />}>
          <ul className="space-y-3">{data.invoices.map((i) => (
            <li key={i.id} className="rounded-lg border border-line p-3">
              <div className="flex justify-between text-[13px] text-muted"><span className="num">{i.number}</span><span>{i.issuedAt && day(i.issuedAt)}</span></div>
              <ul className="mt-1 text-[13px]">{i.lines.map((l, k) => <li key={k} className="flex justify-between gap-2"><span>{lang === 'ht' && l.labelHt ? l.labelHt : l.label}</span><span className="num">{money(l.qty * l.unitPrice, i.currency)}</span></li>)}</ul>
              <dl className="mt-2 grid grid-cols-3 gap-2 border-t border-line pt-2 text-[13px]">
                <div><dt className="text-muted">{t('portal.total')}</dt><dd className="num font-semibold">{money(i.total, i.currency)}</dd></div>
                <div><dt className="text-muted">{t('portal.paid')}</dt><dd className="num">{money(i.paid, i.currency)}</dd></div>
                <div><dt className="text-muted">{t('portal.balance')}</dt><dd className={cx('num font-semibold', i.balance > 0 ? 'text-rose-600' : 'text-emerald-600')}>{i.balance > 0 ? money(i.balance, i.currency) : t('portal.settled')}</dd></div>
              </dl>
            </li>
          ))}</ul>
          <p className="mt-2 text-xs text-muted">{t('portal.payHelp')}</p>
        </Section>
      )}

      <Section title={t('portal.reminders')} icon={<Bell size={16} />}>
        <p className="mb-2 text-[13px] text-muted">{t('portal.remindersHelp')}</p>
        <div role="radiogroup" aria-label={t('portal.reminders')} className="grid grid-cols-3 gap-1.5" data-portal-reminders>
          {(['WHATSAPP', 'SMS', 'AUCUN'] as const).map((c) => (
            <button key={c} role="radio" aria-checked={data.patient.reminderChannel === c} onClick={() => {
              call<{ reminderChannel: typeof c }>('PATCH', '/portal/me', { reminderChannel: c }, token)
                .then((r) => { setData({ ...data, patient: { ...data.patient, reminderChannel: r.reminderChannel } }); setNotice(t('portal.remSaved')); })
                .catch((e: PortalError) => { if (e.status === 401) onExpired(); else setError(e.message); });
            }} className={cx('rounded-lg border px-2 py-2 text-[13px] font-semibold', data.patient.reminderChannel === c ? 'border-brand-600 bg-brand-600 text-white' : 'border-line')}>{t(`portal.rem.${c}` as Key)}</button>
          ))}
        </div>
        {notice && <p role="status" className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p>}
      </Section>

      {data.clinic.phone && (
        <a href={`tel:${data.clinic.phone.replace(/\s/g, '')}`} className="flex items-center gap-3 rounded-xl border border-line bg-panel p-4 shadow-card">
          <Phone size={20} className="text-brand-600" /><span><span className="block text-[13px] text-muted">{t('portal.contact')}</span><b>{data.clinic.name}</b> · <span className="num">{data.clinic.phone}</span></span>
        </a>
      )}
      <p className="text-center text-xs text-muted">{t('portal.privacy')}</p>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-panel p-4 shadow-card">
      <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold"><span className="text-brand-600">{icon}</span>{title}</h2>
      {children}
    </section>
  );
}
