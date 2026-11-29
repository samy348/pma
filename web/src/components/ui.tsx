import { type ReactNode, type ButtonHTMLAttributes, useEffect, useId } from 'react';
import { AlertTriangle, Info, ShieldAlert, CheckCircle2, X } from 'lucide-react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export type Tone = 'neutral' | 'brand' | 'good' | 'warn' | 'bad' | 'info' | 'violet';
const toneCls: Record<Tone, string> = {
  neutral: 'bg-sunken text-muted border-line',
  brand: 'bg-brand-50 text-brand-700 border-brand-200 dark:bg-brand-900/40 dark:text-brand-200 dark:border-brand-800',
  good: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800',
  warn: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800',
  bad: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800',
  info: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-900/30 dark:text-sky-300 dark:border-sky-800',
  violet: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-900/30 dark:text-violet-300 dark:border-violet-800',
};

export function Badge({ tone = 'neutral', children, mono, className }: { tone?: Tone; children: ReactNode; mono?: boolean; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-semibold', mono && 'num uppercase tracking-wide', toneCls[tone], className)}>
      {children}
    </span>
  );
}

export function Card({ title, subtitle, actions, children, className, bodyClass, id }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; id?: string }) {
  return (
    <section id={id} className={cx('rounded-lg border border-line bg-panel shadow-card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold leading-5">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('p-4', bodyClass)}>{children}</div>
    </section>
  );
}

type BtnVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'accent';
export function Button({ variant = 'outline', size = 'md', icon, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md'; icon?: ReactNode }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 border-transparent',
    accent: 'bg-coral-500 text-white hover:bg-coral-600 border-transparent',
    outline: 'bg-panel text-ink border-line hover:bg-sunken',
    ghost: 'bg-transparent text-muted border-transparent hover:bg-sunken hover:text-ink',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 border-transparent',
  };
  return (
    <button {...rest} className={cx('inline-flex items-center justify-center gap-1.5 rounded border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
      size === 'sm' ? 'h-7 px-2 text-xs' : 'h-8 px-3 text-[13px]', v[variant], className)}>
      {icon}{children}
    </button>
  );
}

export function Stat({ label, value, unit, hint, tone, icon, onClick }: { label: string; value: ReactNode; unit?: string; hint?: ReactNode; tone?: 'good' | 'bad' | 'warn' | 'hero'; icon?: ReactNode; onClick?: () => void }) {
  const hero = tone === 'hero';
  return (
    <button onClick={onClick} disabled={!onClick}
      className={cx('group flex flex-col rounded-lg border p-4 text-left shadow-card transition', onClick && 'hover:-translate-y-px hover:shadow-pop',
        hero ? 'border-transparent bg-gradient-to-br from-coral-400 to-coral-600 text-white' : 'border-line bg-panel')}>
      <div className="flex items-start justify-between gap-2">
        <span className={cx('text-xs font-medium', hero ? 'text-white/90' : 'text-muted')}>{label}</span>
        {icon && <span className={cx('rounded-md p-1.5', hero ? 'bg-white/20' : 'bg-sunken text-brand-600 dark:text-brand-300')}>{icon}</span>}
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="text-[28px] font-bold leading-none tracking-tight">{value}</span>
        {unit && <span className={cx('text-xs', hero ? 'text-white/80' : 'text-muted')}>{unit}</span>}
      </div>
      {hint && <div className={cx('mt-2 text-xs', hero ? 'text-white/90' : tone === 'good' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'bad' ? 'text-rose-600' : tone === 'warn' ? 'text-amber-600' : 'text-muted')}>{hint}</div>}
    </button>
  );
}

export function Metric({ label, value, unit, tone }: { label: string; value: ReactNode; unit?: string; tone?: Tone }) {
  return (
    <div className={cx('rounded-md border px-3 py-2', tone ? toneCls[tone] : 'border-line bg-panel')}>
      <div className="text-[11px] font-medium opacity-80">{label}</div>
      <div className="mt-0.5 flex items-baseline gap-1"><span className="num text-base font-semibold">{value}</span>{unit && <span className="text-[11px] opacity-70">{unit}</span>}</div>
    </div>
  );
}

export function Alert({ tone = 'warn', title, children, action }: { tone?: 'bad' | 'warn' | 'info' | 'good'; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const map = {
    bad: ['border-l-rose-600 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200', <ShieldAlert key="i" size={16} />],
    warn: ['border-l-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200', <AlertTriangle key="i" size={16} />],
    info: ['border-l-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200', <Info key="i" size={16} />],
    good: ['border-l-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200', <CheckCircle2 key="i" size={16} />],
  } as const;
  const [cls, icon] = map[tone];
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('flex items-start gap-3 rounded-md border border-line border-l-4 px-3 py-2.5', cls)}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1"><div className="font-semibold">{title}</div>{children && <div className="mt-0.5 text-xs opacity-90">{children}</div>}</div>
      {action}
    </div>
  );
}

export function Progress({ value, max = 100, tone = 'brand', className }: { value: number; max?: number; tone?: 'brand' | 'good' | 'warn' | 'bad' | 'violet' | 'coral'; className?: string }) {
  const c = { brand: 'bg-brand-500', good: 'bg-emerald-500', warn: 'bg-amber-500', bad: 'bg-rose-500', violet: 'bg-violet-500', coral: 'bg-coral-500' }[tone];
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-sunken', className)} role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <div className={cx('h-full rounded-full transition-all', c)} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[]; className?: string }) {
  return (
    <div role="tablist" className={cx('inline-flex flex-wrap gap-0.5 rounded-md border border-line bg-sunken p-0.5', className)}>
      {items.map((it) => (
        <button key={it.id} role="tab" aria-selected={value === it.id} onClick={() => onChange(it.id)}
          className={cx('rounded px-2.5 py-1 text-xs font-semibold transition', value === it.id ? 'bg-panel text-ink shadow-card' : 'text-muted hover:text-ink')}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 pt-[8vh]" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" className={cx('w-full rounded-lg border border-line bg-panel shadow-modal', width)} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded p-1 text-muted hover:bg-sunken" aria-label="Fermer"><X size={16} /></button>
        </div>
        <div className="p-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs text-muted">{eyebrow}</div>}
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto', className)}>
      <table className="w-full text-left text-[13px]">
        <thead><tr className="border-b border-line">{head.map((h, i) => <th key={i} className="label whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cx('px-3 py-2.5 align-middle', className)}>{children}</td>;

export function Avatar({ name, size = 32, tone = 'brand' }: { name: string; size?: number; tone?: 'brand' | 'coral' | 'violet' }) {
  const ini = name.split(/[\s&]+/).filter(Boolean).map((s) => s[0]).slice(0, 2).join('').toUpperCase();
  const c = { brand: 'bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200', coral: 'bg-coral-100 text-coral-600', violet: 'bg-violet-100 text-violet-700' }[tone];
  return <span className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', c)} style={{ width: size, height: size, fontSize: size * 0.38 }}>{ini}</span>;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-[13px]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
      <span className={cx(checked && 'text-muted line-through')}>{label}</span>
    </label>
  );
}

/**
 * Champ de formulaire. Pour un groupe de boutons (onglets, choix multiples), passer `group` :
 * une balise <label> rattacherait sinon son texte au premier bouton (mauvaise annonce par les lecteurs d'écran).
 */
export function Field({ label, children, hint, group }: { label: string; children: ReactNode; hint?: string; group?: boolean }) {
  const id = useId();
  if (group) {
    return (
      <div role="group" aria-labelledby={id} className="block">
        <span id={id} className="mb-1 block text-xs font-semibold text-muted">{label}</span>
        {children}
        {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
      </div>
    );
  }
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}
export const inputCls = 'h-8 w-full rounded border border-line bg-panel px-2.5 text-[13px] outline-none focus:border-accent-600 focus:ring-1 focus:ring-accent-600';
