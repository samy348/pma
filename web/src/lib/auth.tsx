import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, session, connection, DEMO, ApiError, type ApiRole, type Me } from './api';
import { useApp, type Role } from './store';

const roleMap: Record<ApiRole, Role> = { MEDECIN: 'md', EMBRYOLOGISTE: 'emb', COORDINATRICE: 'nurse', ACCUEIL: 'desk', DIRECTION: 'dir', ADMIN: 'dir' };
const roleTitle: Record<ApiRole, string> = { MEDECIN: 'Médecin', EMBRYOLOGISTE: 'Embryologiste', COORDINATRICE: 'Coordinatrice', ACCUEIL: 'Accueil', DIRECTION: 'Direction', ADMIN: 'Administrateur' };

interface AuthCtx { me: Me | null; loading: boolean; unreachable: boolean; login: (email: string, password: string) => Promise<void>; logout: () => void }
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setIdentity, toast } = useApp();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(!DEMO && !!session.token);
  const [unreachable, setUnreachable] = useState(false);

  const apply = useCallback((m: Me | null) => {
    setMe(m);
    setIdentity(m ? { name: m.name, title: `${roleTitle[m.role]} · ${m.clinic.name}`, role: roleMap[m.role] } : null);
  }, [setIdentity]);

  const logout = useCallback(() => { session.set(null); apply(null); }, [apply]);

  useEffect(() => {
    session.onUnauthorized(() => { session.set(null); apply(null); toast('Session expirée : reconnectez-vous', 'info'); });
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
  }, [apply, logout, toast]);

  const login = async (email: string, password: string) => {
    const r = await api.post<{ token: string }>('/auth/login', { email, password });
    session.set(r.token);
    apply(await api.get<Me>('/auth/me'));
  };

  return <Ctx.Provider value={{ me, loading, unreachable, login, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth hors AuthProvider');
  return c;
};

/** Protège les écrans : redirige vers la connexion hors mode démo. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading, unreachable } = useAuth();
  const loc = useLocation();
  useEffect(() => {
    if (!unreachable) return;
    const t = setInterval(() => void connection.ping(), 5000);
    return () => clearInterval(t);
  }, [unreachable]);
  if (DEMO) return <>{children}</>;
  if (loading && unreachable) return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
      <div className="text-lg font-semibold">Serveur de la clinique injoignable</div>
      <p className="max-w-md text-sm text-muted">Votre session est conservée. La connexion sera rétablie automatiquement dès que le réseau reviendra.</p>
    </div>
  );
  if (loading) return <div className="flex h-full items-center justify-center text-muted">Chargement…</div>;
  if (!me) return <Navigate to="/connexion" replace state={{ from: loc.pathname }} />;
  return <>{children}</>;
}
