import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Lock, LogIn } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Button, Field, inputCls } from '../components/ui';
import { useT, type Lang } from '../i18n';
import { LangSwitch } from '../components/LangSwitch';

export default function Login() {
  const { me, login } = useAuth();
  const { t, setLang } = useT();
  const chosen = useRef<Lang | undefined>(undefined);
  const navigate = useNavigate();
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (me) return <Navigate to={from} replace />;

  return (
    <div className="flex min-h-full items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-600 text-lg font-bold text-white">A</div>
          <div className="leading-tight"><div className="text-lg font-bold">ARTIS PMA</div><div className="text-xs text-muted">{t('login.subtitle')}</div></div>
          <LangSwitch className="ml-auto" onChange={(l) => { setLang(l); chosen.current = l; }} />
        </div>
        <form className="space-y-4 rounded-lg border border-line bg-panel p-6 shadow-card"
          onSubmit={async (e) => {
            e.preventDefault(); setError(''); setBusy(true);
            try { await login(email.trim(), password, chosen.current); navigate(from, { replace: true }); }
            catch (err) { setError((err as Error).message); }
            finally { setBusy(false); }
          }}>
          <h1 className="text-xl font-bold">{t('login.title')}</h1>
          <Field label={t('login.email')}><input id="email" type="email" autoComplete="username" required className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label={t('login.password')}><input id="password" type="password" autoComplete="current-password" required className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {error && <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
          <Button type="submit" variant="primary" className="w-full" disabled={busy} icon={<LogIn size={15} />}>{busy ? t('login.busy') : t('login.submit')}</Button>
          <p className="flex items-center gap-1.5 text-[11px] text-muted"><Lock size={11} />{t('login.footer')}</p>
        </form>
        {import.meta.env.DEV && <p className="mt-3 text-center text-[11px] text-muted">Démo : medecin@demo.ht · Demo-Artis-2026</p>}
      </div>
    </div>
  );
}
