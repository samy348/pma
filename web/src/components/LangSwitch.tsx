import { useT, type Lang } from '../i18n';
import { cx } from './ui';

/** Sélecteur de langue FR | KR. onChange permet d'enregistrer la préférence sur le compte. */
export function LangSwitch({ onChange, className }: { onChange?: (l: Lang) => void; className?: string }) {
  const { lang, setLang, t } = useT();
  const pick = (l: Lang) => (onChange ? onChange(l) : setLang(l));
  return (
    <div role="group" aria-label={t('common.language')} className={cx('inline-flex rounded border border-line bg-sunken p-0.5 text-[11px] font-bold', className)}>
      {(['fr', 'ht'] as Lang[]).map((l) => (
        <button key={l} onClick={() => pick(l)} aria-pressed={lang === l} lang={l} title={l === 'fr' ? 'Français' : 'Kreyòl ayisyen'}
          className={cx('rounded px-2 py-0.5', lang === l ? 'bg-panel text-ink shadow-card' : 'text-muted hover:text-ink')}>
          {l === 'fr' ? 'FR' : 'KR'}
        </button>
      ))}
    </div>
  );
}
