import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, CalendarDays, Users, Activity, Syringe, HeartPulse, Baby, Microscope, FlaskConical, Dna,
  Snowflake, ThermometerSnowflake, ScanLine, FileSignature, ShieldAlert, BarChart3, Receipt, UsersRound,
  Smartphone, Search, Bell, Plus, Moon, Sun, Menu, X, CheckCircle2, AlertOctagon, Info, LogOut, Lock,
  BellRing,
} from 'lucide-react';
import { useApp, ROLES, type Role } from '../lib/store';
import { useAuth } from '../lib/auth';
import { DEMO } from '../lib/api';
import { ConnectionBanner } from './ConnectionBanner';
import { LangSwitch } from './LangSwitch';
import { useT, type Key } from '../i18n';
import { coupleName, straws, tanks } from '../data/mock';
import { Avatar, Badge, Button, Modal, cx } from './ui';

const secKey: Record<string, Key> = { Pilotage: 'sec.pilotage', 'Parcours clinique': 'sec.clinique', Laboratoire: 'sec.labo', 'Réglementaire & gestion': 'sec.gestion' };
const navKey = (to: string) => `nav.${to}` as Key;

type NavItem = { to: string; label: string; icon: ReactNode; badge?: string | number; tone?: 'bad' | 'warn'; roles?: Role[] };
const nav: { section: string; items: NavItem[] }[] = [
  { section: 'Pilotage', items: [
    { to: '/', label: 'Tableau de bord', icon: <LayoutDashboard size={16} /> },
    { to: '/agenda', label: 'Agenda & bloc', icon: <CalendarDays size={16} />, badge: 9 },
    { to: '/patients', label: 'Patients & couples', icon: <Users size={16} /> },
  ] },
  { section: 'Parcours clinique', items: [
    { to: '/stimulation', label: 'Monitoring & déclenchement', icon: <Activity size={16} />, badge: 2, tone: 'bad', roles: ['md', 'nurse', 'dir'] },
    { to: '/bloc', label: 'Bloc : ponction & transfert', icon: <Syringe size={16} />, roles: ['md', 'emb', 'nurse', 'dir'] },
    { to: '/hcg', label: 'Suivi β-hCG', icon: <HeartPulse size={16} />, roles: ['md', 'nurse', 'dir'] },
    { to: '/grossesse', label: 'Grossesse & relais', icon: <Baby size={16} />, roles: ['md', 'nurse', 'dir'] },
    { to: '/staff', label: 'Staff RCP', icon: <UsersRound size={16} />, roles: ['md', 'emb', 'nurse', 'dir'] },
  ] },
  { section: 'Laboratoire', items: [
    { to: '/labo/embryologie', label: 'Embryologie', icon: <Microscope size={16} />, roles: ['md', 'emb', 'dir'] },
    { to: '/labo/andrologie', label: 'Andrologie', icon: <FlaskConical size={16} />, roles: ['md', 'emb', 'dir'] },
    { to: '/labo/pgt', label: 'Biopsie PGT', icon: <Dna size={16} />, roles: ['md', 'emb', 'dir'] },
    { to: '/labo/cryobanque', label: 'Cryobanque', icon: <Snowflake size={16} />, badge: 1, tone: 'warn', roles: ['md', 'emb', 'dir'] },
    { to: '/labo/decongelation', label: 'Décongélation TEC', icon: <ThermometerSnowflake size={16} />, roles: ['md', 'emb', 'dir'] },
    { to: '/labo/temoin', label: 'Témoin électronique', icon: <ScanLine size={16} />, badge: 1, tone: 'bad', roles: ['md', 'emb', 'dir'] },
  ] },
  { section: 'Réglementaire & gestion', items: [
    { to: '/admin/consentements', label: 'Consentements & devenir', icon: <FileSignature size={16} />, badge: 2, tone: 'warn', roles: ['md', 'emb', 'nurse', 'desk', 'dir'] },
    { to: '/admin/vigilance', label: 'AMP-vigilance', icon: <ShieldAlert size={16} />, roles: ['md', 'emb', 'dir'] },
    { to: '/admin/registre', label: 'Registre & qualité ABM', icon: <BarChart3 size={16} />, roles: ['md', 'emb', 'dir'] },
    { to: '/admin/rappels', label: 'Rappels SMS & WhatsApp', icon: <BellRing size={16} />, roles: ['desk', 'nurse', 'dir', 'md'] },
    { to: '/admin/facturation', label: 'Facturation', icon: <Receipt size={16} />, roles: ['desk', 'dir', 'md'] },
    { to: '/portail', label: 'Portail patient', icon: <Smartphone size={16} /> },
  ] },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, role, setRole } = useApp();
  const { logout, me, changeLang } = useAuth();
  const { t } = useT();
  const navigate = useNavigate();
  const groups = nav.map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(role)) })).filter((g) => g.items.length);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 font-bold text-white">A</div>
        <div className="leading-tight"><div className="font-bold">ARTIS PMA</div><div className="truncate text-[11px] text-muted">{me?.clinic.name ?? t('shell.demoClinic')}</div></div>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-4" aria-label="Navigation principale">
        {groups.map((g) => (
          <div key={g.section} className="mt-3">
            <div className="label px-3 pb-1 text-[10px]">{t(secKey[g.section])}</div>
            {g.items.map((it) => (
              <NavLink key={it.to} to={it.to} end={it.to === '/'} onClick={onNavigate}
                className={({ isActive }) => cx('flex items-center gap-2.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition',
                  isActive ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/50 dark:text-brand-200' : 'text-muted hover:bg-sunken hover:text-ink')}>
                {it.icon}<span className="flex-1 truncate">{t(navKey(it.to))}</span>
                {DEMO && it.badge !== undefined && (
                  <span className={cx('num rounded px-1.5 text-[10px] font-semibold',
                    it.tone === 'bad' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300' : it.tone === 'warn' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300' : 'bg-sunken text-muted')}>{it.badge}</span>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="mx-3 mb-3 rounded-lg bg-brand-700 p-3 text-xs text-white">
        <div className="flex items-center gap-1.5 font-semibold"><Lock size={13} />{t('shell.protected')}</div>
        <p className="mt-1 text-white/80">{t('shell.protectedText')}</p>
      </div>
      <div className="flex items-center justify-between border-t border-line px-4 pt-2.5 text-[11px] text-muted">
        <span>{t('common.language')}</span><LangSwitch onChange={changeLang} />
      </div>
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-2">
        <Avatar name={user.name.replace(/^(Dr|Pr) /, '')} tone="coral" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate font-semibold">{user.name}</div>
          {DEMO ? (<>
            <label className="sr-only" htmlFor="role">Rôle</label>
            <select id="role" value={role} onChange={(e) => { setRole(e.target.value as Role); navigate('/'); onNavigate?.(); }}
              className="w-full cursor-pointer truncate bg-transparent text-[11px] text-muted outline-none" title="Changer de rôle (démo)">
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label} · {r.title}</option>)}
            </select>
          </>) : <div className="truncate text-[11px] text-muted">{user.title}</div>}
        </div>
        <button className="rounded p-1.5 text-muted hover:bg-sunken" aria-label={t('shell.logout')} title={t('shell.logout')} onClick={() => { logout(); navigate('/connexion'); }}><LogOut size={15} /></button>
      </div>
    </div>
  );
}

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const { couples } = useApp();
  const { t } = useT();
  useEffect(() => { if (open) setQ(''); }, [open]);
  const results = useMemo(() => {
    const s = q.toLowerCase().trim();
    const pages = nav.flatMap((g) => g.items).map((i) => ({ kind: 'Écran', label: t(navKey(i.to)), sub: g(i.to), to: i.to }));
    const pts = couples.map((c) => ({ kind: 'Dossier', label: coupleName(c), sub: `${c.id} · ${c.technique} · ${c.protocol}`, to: `/patients/${c.id}` }));
    const st = straws.map((p) => ({ kind: 'Paillette', label: p.code, sub: `${p.detail} · ${tanks.find((t) => t.id === p.tank)?.name} ${p.canister}/${p.cane}`, to: '/labo/cryobanque' }));
    const all = DEMO ? [...pts, ...pages, ...st] : pages;
    return s ? all.filter((r) => `${r.label} ${r.sub}`.toLowerCase().includes(s)).slice(0, 10) : all.slice(0, 8);
    function g(to: string) { return to; }
  }, [q, couples, t]);
  const [idx, setIdx] = useState(0);
  useEffect(() => setIdx(0), [q]);
  const go = (to: string) => { navigate(to); onClose(); };
  return (
    <Modal open={open} onClose={onClose} title={t('shell.quickSearch')} width="max-w-xl">
      <div className="flex items-center gap-2 rounded-md border border-line px-3">
        <Search size={15} className="text-muted" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={DEMO ? t('shell.search') : t('shell.goTo')}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, results.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
            if (e.key === 'Enter' && results[idx]) go(results[idx].to);
          }}
          className="h-10 flex-1 bg-transparent outline-none" />
      </div>
      <ul className="mt-3 max-h-80 overflow-y-auto">
        {results.map((r, i) => (
          <li key={r.kind + r.label}>
            <button onClick={() => go(r.to)} onMouseEnter={() => setIdx(i)}
              className={cx('flex w-full items-center gap-3 rounded-md px-3 py-2 text-left', i === idx && 'bg-sunken')}>
              <Badge tone={r.kind === 'Dossier' ? 'brand' : r.kind === 'Paillette' ? 'info' : 'neutral'}>{r.kind}</Badge>
              <span className="font-medium">{r.label}</span><span className="truncate text-xs text-muted">{r.sub}</span>
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="px-3 py-6 text-center text-muted">{t('shell.noResult')}</li>}
      </ul>
    </Modal>
  );
}

/** Double contrôle obligatoire : scan des identifiants attendus par un 2ᵉ opérateur avant toute manipulation critique. */
function WitnessModal() {
  const { witness, closeWitness, addLog, toast } = useApp();
  const [scans, setScans] = useState<string[]>([]);
  const [operator, setOperator] = useState('');
  useEffect(() => { setScans([]); setOperator(''); }, [witness]);
  if (!witness) return null;
  const allOk = witness.expected.every((e) => scans.includes(e));
  const time = () => new Date().toTimeString().slice(0, 5);
  return (
    <Modal open onClose={closeWitness} title={<span className="flex items-center gap-2"><ScanLine size={16} />Double contrôle · témoin électronique</span>}
      footer={<>
        <Button variant="ghost" onClick={closeWitness}>Annuler</Button>
        <Button variant="danger" onClick={() => { addLog({ time: time(), step: `Discordance · ${witness.step}`, detail: witness.detail, operator: operator || '—', ok: false }); toast('Discordance enregistrée · manipulation bloquée', 'bad'); closeWitness(); }}>Signaler une discordance</Button>
        <Button variant="primary" disabled={!allOk || operator.length < 2}
          onClick={() => { addLog({ time: time(), step: witness.step, detail: witness.detail, operator, ok: true }); witness.onConfirm?.(); toast(`${witness.step} · validé et tracé`); closeWitness(); }}>
          Valider (2ᵉ opérateur)
        </Button>
      </>}>
      <p className="font-semibold">{witness.step}</p>
      <p className="mt-0.5 text-xs text-muted">{witness.detail}</p>
      <div className="mt-4 space-y-2">
        {witness.expected.map((e) => {
          const ok = scans.includes(e);
          return (
            <div key={e} className={cx('flex items-center justify-between rounded-md border px-3 py-2', ok ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30' : 'border-line')}>
              <span className="num text-xs">{e}</span>
              {ok ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={14} />Concordant</span>
                : <Button size="sm" icon={<ScanLine size={13} />} onClick={() => setScans((s) => [...s, e])}>Simuler le scan</Button>}
            </div>
          );
        })}
      </div>
      <label className="mt-4 block">
        <span className="mb-1 block text-xs font-semibold text-muted">Identifiant du 2ᵉ opérateur (badge RFID)</span>
        <input value={operator} onChange={(e) => setOperator(e.target.value)} placeholder="ex. M. Petit"
          className="h-8 w-full rounded border border-line bg-panel px-2.5 outline-none focus:border-accent-600" />
      </label>
      <p className="mt-3 text-[11px] text-muted">Chaque validation est horodatée et versée au journal d'audit (règles de bonnes pratiques AMP).</p>
    </Modal>
  );
}

function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={cx('pointer-events-auto flex items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium text-white shadow-modal',
          t.tone === 'bad' ? 'bg-rose-600' : t.tone === 'info' ? 'bg-slate-800' : 'bg-emerald-600')}>
          {t.tone === 'bad' ? <AlertOctagon size={15} /> : t.tone === 'info' ? <Info size={15} /> : <CheckCircle2 size={15} />}{t.text}
        </div>
      ))}
    </div>
  );
}

/** Écrans déjà reliés à l'API. */
const CONNECTED = ['/patients', '/stimulation', '/agenda', '/admin/facturation', '/admin/consentements', '/labo/cryobanque', '/bloc', '/hcg', '/labo/embryologie', '/labo/temoin', '/grossesse', '/labo/andrologie', '/admin/vigilance', '/admin/registre', '/staff', '/labo/pgt', '/labo/decongelation', '/admin/rappels', '/portail'];

export default function Layout() {
  const { dark, setDark, requestWitness } = useApp();
  const { t } = useT();
  const [palette, setPalette] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const loc = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => { document.getElementById('main')?.scrollTo(0, 0); }, [loc.pathname]);

  return (
    <div className="flex h-full">
      <aside className="hidden w-[260px] shrink-0 border-r border-line bg-panel lg:block"><Sidebar /></aside>
      {mobileNav && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setMobileNav(false)}>
          <div className="absolute inset-0 bg-slate-950/50" />
          <aside className="absolute inset-y-0 left-0 w-[280px] bg-panel shadow-modal" onClick={(e) => e.stopPropagation()}>
            <button className="absolute right-3 top-4 rounded p-1 text-muted" onClick={() => setMobileNav(false)} aria-label={t('shell.closeMenu')}><X size={18} /></button>
            <Sidebar onNavigate={() => setMobileNav(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel/90 px-4 backdrop-blur">
          <button className="rounded p-1.5 text-muted hover:bg-sunken lg:hidden" onClick={() => setMobileNav(true)} aria-label={t('shell.openMenu')}><Menu size={18} /></button>
          <button onClick={() => setPalette(true)} className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-canvas px-3 text-left text-muted hover:border-brand-300 md:max-w-md">
            <Search size={15} /><span className="truncate">{DEMO ? t('shell.search') : t('shell.goTo')}</span>
            <kbd className="num ml-auto hidden rounded border border-line px-1.5 text-[10px] sm:block">⌘K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1.5">
            <Button className="hidden md:inline-flex" icon={<ScanLine size={15} />}
              onClick={() => requestWitness({ step: 'Contrôle ponctuel', detail: 'Vérification identité patiente ↔ échantillon', expected: ['PAT-AMP-24-0318', 'TUBE-24-0318-S1'] })}>{t('shell.witnessScan')}</Button>
            <button className="relative rounded-md p-2 text-muted hover:bg-sunken" aria-label={t('shell.alerts')} onClick={() => navigate('/')}>
              <Bell size={17} /><span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />
            </button>
            <button className="rounded-md p-2 text-muted hover:bg-sunken" onClick={() => setDark(!dark)} aria-label={t('shell.theme')}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
            <Button variant="primary" icon={<Plus size={15} />} onClick={() => navigate('/patients?new=1')}><span className="hidden sm:inline">{t('shell.newCycle')}</span></Button>
          </div>
        </header>
        <ConnectionBanner />
        <main id="main" className="flex-1 overflow-y-auto">
          {!DEMO && loc.pathname !== '/' && !CONNECTED.some((p) => loc.pathname.startsWith(p)) && (
            <div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              {t('shell.demoBanner')}
            </div>
          )}
          <div className="mx-auto max-w-[1440px] px-4 py-5 md:px-6"><Outlet /></div>
          <footer className="mx-auto flex max-w-[1440px] flex-wrap justify-between gap-2 px-6 pb-6 text-[11px] text-muted">
            <span>ARTIS PMA · {DEMO ? t('shell.footerDemo') : t('shell.footerLive')}</span>
            <span>{DEMO ? t('shell.footerRightDemo') : t('shell.footerRightLive')}</span>
          </footer>
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <WitnessModal />
      <Toasts />
    </div>
  );
}
