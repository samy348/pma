import { useRef, useState } from 'react';
import { ScanLine, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import { api, type ApiWitness } from '../lib/api';
import { Button, Field, Modal, inputCls, cx } from './ui';

/**
 * Double contrôle avant un mouvement de cuve.
 * Les codes attendus sont scannés (un lecteur de codes-barres agit comme un clavier + Entrée) ou tapés.
 * Le second opérateur s'authentifie avec son propre compte : le serveur vérifie et horodate.
 */
export function WitnessDialog({ step, detail, expected, onClose, onVerified }: { step: string; detail?: string; expected: string[]; onClose: () => void; onVerified: (w: ApiWitness) => void }) {
  const [scanned, setScanned] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const scanRef = useRef<HTMLInputElement>(null);
  const allScanned = expected.every((e) => scanned.includes(e));
  const extra = scanned.filter((s) => !expected.includes(s));

  const addScan = () => {
    const v = input.trim();
    if (!v) return;
    if (!scanned.includes(v)) setScanned([...scanned, v]);
    setInput('');
    scanRef.current?.focus();
  };

  const submit = async () => {
    setBusy(true); setError('');
    try {
      const w = await api.post<ApiWitness>('/witness', { step, detail, expected, scanned, witnessCredentials: { email: email.trim(), password } });
      if (!w.ok) { setError('Discordance : les codes scannés ne correspondent pas. Le contrôle a été enregistré comme discordant ; aucune manipulation ne doit avoir lieu.'); return; }
      onVerified(w);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={<span className="flex items-center gap-2"><ScanLine size={16} />Double contrôle · {step}</span>} width="max-w-lg"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" icon={<ShieldCheck size={14} />} disabled={busy || scanned.length === 0 || !email || !password} onClick={submit}>{busy ? 'Vérification…' : 'Valider le contrôle'}</Button></>}>
      {detail && <p className="mb-3 text-xs text-muted">{detail}</p>}
      <div className="label mb-1.5">1. Scanner les identifiants</div>
      <ul className="mb-2 space-y-1.5">
        {expected.map((e) => {
          const ok = scanned.includes(e);
          return <li key={e} className={cx('flex items-center justify-between rounded border px-3 py-1.5', ok ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30' : 'border-line')}><span className="num text-xs">{e}</span>{ok ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={13} />Scanné</span> : <span className="text-xs text-muted">en attente</span>}</li>;
        })}
        {extra.map((e) => <li key={e} className="flex items-center justify-between rounded border border-rose-300 bg-rose-50 px-3 py-1.5 dark:border-rose-900 dark:bg-rose-950/30"><span className="num text-xs text-rose-700 dark:text-rose-300">{e} · non attendu</span><button aria-label={`Retirer ${e}`} onClick={() => setScanned(scanned.filter((s) => s !== e))}><X size={13} /></button></li>)}
      </ul>
      <div className="flex gap-2">
        <input ref={scanRef} id="w-scan" autoFocus className={cx(inputCls, 'num')} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addScan(); } }} placeholder="Scanner ou taper un code, puis Entrée" />
        <Button onClick={addScan}>Ajouter</Button>
      </div>
      <div className="label mb-1.5 mt-4">2. Le second opérateur s'authentifie {allScanned && <span className="ml-1 normal-case tracking-normal text-emerald-600">· codes concordants</span>}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="E-mail du témoin"><input id="w-email" type="email" autoComplete="off" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Mot de passe du témoin"><input id="w-password" type="password" autoComplete="off" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      </div>
      {error && <p role="alert" className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      <p className="mt-3 text-[11px] text-muted">Le contrôle est horodaté et versé au journal inaltérable. Il est valable 30 minutes pour ce mouvement.</p>
    </Modal>
  );
}
