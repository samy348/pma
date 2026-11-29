import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, session, DEMO, type ApiRole, type Me } from './api';
import { useApp, type Role } from './store';

const roleMap: Record<ApiRole, Role> = { MEDECIN: 'md', EMBRYOLOGISTE: 'emb', COORDINATRICE: 'nurse', ACCUEIL: 'desk', DIRECTION: 'dir', ADMIN: 'dir' };
const roleTitle: Record<ApiRole, string> = { MEDECIN: 'Médecin', EMBRYOLOGISTE: 'Embryologiste', COORDINATRICE: 'Coordinatrice', ACCUEIL: 'Accueil', DIRECTION: 'Direction', ADMIN: 'Administrateur' };

interface AuthCtx { me: Me | null; loading: boolean; login: (email: string, password: string) => Promise<void>; logout: () => void }
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setIdentity, toast } = useApp();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(!DEMO && !!session.token);

  const apply = useCallback((m: Me | null) => {
    setMe(m);
    setIdentity(m ? { name: m.name, title: `${roleTitle[m.role]} · ${m.clinic.name}`, role: roleMap[m.role] } : null);
  }, [setIdentity]);

  const logout = useCallback(() => { session.set(null); apply(null); }, [apply]);

  useEffect(() => {
    session.onUnauthorized(() => { session.set(null); apply(null); toast('Session expirée : reconnectez-vous', 'info'); });
    if (DEMO || !session.token) return;
    api.get<Me>('/auth/me').then(apply).catch(() => logout()).finally(() => setLoading(false));
  }, [apply, logout, toast]);

  const login = async (email: string, password: string) => {
    const r = await api.post<{ token: string }>('/auth/login', { email, password });
    session.set(r.token);
    apply(await api.get<Me>('/auth/me'));
  };

  return <Ctx.Provider value={{ me, loading, login, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth hors AuthProvider');
  return c;
};

/** Protège les écrans : redirige vers la connexion hors mode démo. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth();
  const loc = useLocation();
  if (DEMO) return <>{children}</>;
  if (loading) return <div className="flex h-full items-center justify-center text-muted">Chargement…</div>;
  if (!me) return <Navigate to="/connexion" replace state={{ from: loc.pathname }} />;
  return <>{children}</>;
}
