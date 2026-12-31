import { Link } from 'react-router-dom';
import { Check, ChevronRight } from 'lucide-react';
import { STAGES, coupleName, projectLabel, partnerLabel, type Couple, type Stage } from '../data/mock';
import { Avatar, Badge, cx, type Tone } from './ui';

export const stageTone: Record<Stage, Tone> = {
  bilan: 'neutral', stimulation: 'info', declenchement: 'warn', ponction: 'warn', culture: 'violet',
  transfert: 'good', attente_hcg: 'bad', grossesse: 'good', cloture: 'neutral',
};
export const stageLabel = (s: Stage) => STAGES.find((x) => x.id === s)?.label ?? 'Clôturé';

export function StageBadge({ stage }: { stage: Stage }) {
  return <Badge tone={stageTone[stage]}>{stageLabel(stage)}</Badge>;
}

/** Bandeau de contexte patient : identité, marqueurs clés, alertes. Toujours visible sur les écrans cliniques. */
export function PatientBanner({ c, compact, right }: { c: Couple; compact?: boolean; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-line bg-panel px-4 py-3 shadow-card">
      <div className="flex items-center gap-3">
        <div className="flex -space-x-2">
          <Avatar name={`${c.woman.first} ${c.woman.last}`} size={38} tone="coral" />
          {c.partner && <Avatar name={`${c.partner.first} ${c.partner.last}`} size={38} />}
        </div>
        <div className="leading-tight">
          <Link to={`/patients/${c.id}`} className="text-[15px] font-semibold hover:underline">
            {c.woman.first} {c.woman.last.toUpperCase()} <span className="font-normal text-muted">· {c.woman.age} ans</span>
          </Link>
          <div className="text-xs text-muted">
            {c.partner ? <>{partnerLabel(c)} : {c.partner.first} {c.partner.last}{c.partner.age ? ` (${c.partner.age} ans)` : ''}</> : projectLabel(c)} · <span className="num">{c.number ?? c.id}</span>
          </div>
        </div>
      </div>
      {!compact && (
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
          {[['Technique', `${c.technique} · ${c.protocol}`], ['Tentative', `#${c.attempt}`], ['AMH', `${c.amh} ng/mL`], ['CFA', c.cfa], ['IMC', c.bmi], ['Groupe', c.woman.blood]].map(([k, v]) => (
            <div key={k as string}><dt className="text-muted">{k}</dt><dd className="num font-semibold">{v}</dd></div>
          ))}
        </dl>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <StageBadge stage={c.stage} />
        {!c.consentOk && <Badge tone="bad">Consentement manquant</Badge>}
        {!c.serologyOk && <Badge tone="warn">Sérologies expirées</Badge>}
        {c.alerts?.filter((a) => a.includes('HSO')).map((a) => <Badge key={a} tone="bad">{a.split('·')[0]}</Badge>)}
        {right}
      </div>
    </div>
  );
}

/** Frise du parcours AMP : relie chaque étape à son écran de travail. */
const stageRoute: Partial<Record<Stage, string>> = {
  stimulation: '/stimulation', declenchement: '/stimulation', ponction: '/bloc', culture: '/labo/embryologie',
  transfert: '/bloc', attente_hcg: '/hcg', grossesse: '/grossesse',
};
export function CycleStepper({ c }: { c: Couple }) {
  const steps = STAGES.filter((s) => !(c.technique === 'TEC' && ['stimulation', 'declenchement', 'ponction', 'culture'].includes(s.id)));
  const cur = steps.findIndex((s) => s.id === c.stage);
  return (
    <ol className="flex items-center gap-1 overflow-x-auto pb-1" aria-label="Étapes du cycle">
      {steps.map((s, i) => {
        const done = i < cur, active = i === cur;
        const to = stageRoute[s.id];
        const inner = (
          <span className={cx('flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold',
            active ? 'border-brand-600 bg-brand-600 text-white' : done ? 'border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-900/40 dark:text-brand-200' : 'border-line text-muted')}>
            {done ? <Check size={12} /> : <span className="num text-[10px]">{i + 1}</span>}{s.label}
          </span>
        );
        return (
          <li key={s.id} className="flex items-center gap-1" aria-current={active ? 'step' : undefined}>
            {to ? <Link to={`${to}?id=${c.id}`}>{inner}</Link> : inner}
            {i < steps.length - 1 && <ChevronRight size={14} className="shrink-0 text-muted" />}
          </li>
        );
      })}
    </ol>
  );
}

export function CoupleCell({ c }: { c: Couple }) {
  return (
    <Link to={`/patients/${c.id}`} className="flex items-center gap-2.5 hover:underline">
      <Avatar name={`${c.woman.first} ${c.woman.last}`} size={30} tone="coral" />
      <span className="leading-tight"><span className="block font-semibold">{coupleName(c)}</span><span className="num text-[11px] text-muted">{c.woman.age} ans · {c.number ?? c.id}</span></span>
    </Link>
  );
}
