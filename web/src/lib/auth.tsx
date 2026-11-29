import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, session, connection, DEMO, ApiError, type ApiRole, type Me } from './api';
import { useApp, type Role } from './store';
import { useT, type Lang } from '../i18n';

const roleMap: Record<ApiRole, Role> = { MEDECIN: 'md', EMBRYOLOGISTE: 'emb', COORDINATRICE: 'nurse', ACCUEIL: 'desk', DIRECTION: 'dir', ADMIN: 'dir' };

interface AuthCtx { me: Me | null; loading: boolean; unreachable: boolean; login: (email: string, password: string, preferredLang?: Lang) => Promise<void>; logout: () => void; changeLang: (l: Lang) => void }
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setIdentity, toast } = useApp();
  const { setLang, t } = useT();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(!DEMO && !!session.token);
  const [unreachable, setUnreachable] = useState(false);

  const apply = useCallback((m: Me | null) => {
    setMe(m);
    if (m?.locale === 'fr' || m?.locale === 'ht') setLang(m.locale);
  }, [setLang]);

  // Identité affichée (rôle traduit dans la langue courante)
  useEffect(() => {
    setIdentity(me ? { name: me.name, title: `${t(`role.${me.role}`)} · ${me.clinic.name}`, role: roleMap[me.role] } : null);
  }, [me, t, setIdentity]);

  const logout = useCallback(() => { session.set(null); apply(null); }, [apply]);

  useEffect(() => {
    session.onUnauthorized(() => { session.set(null); apply(null); toast(t('login.expired'), 'info'); });
    if (DEMO || !session.token) return;
    let cancelled = false;
    const check = () => api.get<Me>('/auth/me')
      .then((m) => { if (!cancelled) { setUnreachable(false); apply(m); setLoading(false); } })
      .catch((e) => {
        if (cancelled) return;
        // Coupure réseau : on garde la session et on réessaie dès que le serveur répond. Seul un 401 déconnecte.
        if (e instanceof ApiError && e.status === 0) { setUnreachable(true); return; }
        logout(); setLoading(false);
      });
    void check();
    const unsub = connection.subscribe((s) => { if (s === 'online' && !cancelled) void check(); });
    return () => { cancelled = true; unsub(); };
  }, [apply, logout, toast, t]);

  /** preferredLang : langue choisie explicitement sur l'écran de connexion, enregistrée sur le compte. */
  const login = async (email: string, password: string, preferredLang?: Lang) => {
    const r = await api.post<{ token: string }>('/auth/login', { email, password });
    session.set(r.token);
    let m = await api.get<Me>('/auth/me');
    if (preferredLang && preferredLang !== m.locale) {
      await api.patch('/auth/me', { locale: preferredLang }).catch(() => {});
      m = { ...m, locale: preferredLang };
    }
    apply(m);
  };

  /** Langue de l'interface : appliquée tout de suite, enregistrée sur le compte (retrouvée sur tous les postes). */
  const changeLang = useCallback((l: Lang) => {
    setLang(l);
    if (me && !DEMO) { api.patch('/auth/me', { locale: l }).then(() => setMe({ ...me, locale: l })).catch(() => {}); }
  }, [me, setLang]);

  return <Ctx.Provider value={{ me, loading, unreachable, login, logout, changeLang }}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth hors AuthProvider');
  return c;
};

/** Protège les écrans : redirige vers la connexion hors mode démo. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading, unreachable } = useAuth();
  const { t } = useT();
  const loc = useLocation();
  useEffect(() => {
    if (!unreachable) return;
    const t = setInterval(() => void connection.ping(), 5000);
    return () => clearInterval(t);
  }, [unreachable]);
  if (DEMO) return <>{children}</>;
  if (loading && unreachable) return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
      <div className="text-lg font-semibold">{t('net.unreachableTitle')}</div>
      <p className="max-w-md text-sm text-muted">{t('net.unreachableText')}</p>
    </div>
  );
  if (loading) return <div className="flex h-full items-center justify-center text-muted">{t('common.loading')}</div>;
  if (!me) return <Navigate to="/connexion" replace state={{ from: loc.pathname }} />;
  return <>{children}</>;
}
