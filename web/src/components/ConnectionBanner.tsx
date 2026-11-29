import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { connection, DEMO } from '../lib/api';

/** Bandeau affiché tant que le serveur de la clinique ne répond pas ; vérifie toutes les 10 s. */
export function ConnectionBanner() {
  const [state, setState] = useState(connection.state);
  useEffect(() => connection.subscribe(setState), []);
  useEffect(() => {
    if (DEMO) return;
    const onOff = () => void connection.ping();
    window.addEventListener('online', onOff);
    window.addEventListener('offline', onOff);
    const t = setInterval(() => { if (connection.state === 'offline' || !navigator.onLine) void connection.ping(); }, 10_000);
    return () => { window.removeEventListener('online', onOff); window.removeEventListener('offline', onOff); clearInterval(t); };
  }, []);
  if (DEMO || state === 'online') return null;
  return (
    <div role="alert" className="flex items-center justify-center gap-2 border-b border-rose-300 bg-rose-600 px-4 py-2 text-center text-xs font-semibold text-white">
      <WifiOff size={14} />Connexion au serveur de la clinique perdue. Nouvelle tentative automatique… Les saisies en cours restent à l'écran : ne fermez pas la page.
    </div>
  );
}
