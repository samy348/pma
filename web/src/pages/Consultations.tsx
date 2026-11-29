import { useMemo, useState } from 'react';
import { FilePlus2, Lock, PenLine, FileSignature, History, Video, Stethoscope } from 'lucide-react';
import { useApp } from '../lib/store';
import type { Couple } from '../data/mock';
import { Badge, Button, Card, Field, Metric, Modal, Tabs, inputCls, cx, type Tone } from '../components/ui';

// Mêmes règles que l'API (server/src/routes/consultations.ts) :
// brouillon modifiable par son auteur · signature figée (conclusion obligatoire) · correction par avenant.

export type CType = 'PREMIERE' | 'SUIVI' | 'ANNONCE' | 'PRE_ANESTHESIE' | 'PSYCHOLOGUE' | 'TELECONSULTATION' | 'AUTRE';
const TYPES: Record<CType, { label: string; tone: Tone }> = {
  PREMIERE: { label: '1ʳᵉ consultation', tone: 'brand' }, SUIVI: { label: 'Suivi', tone: 'neutral' }, ANNONCE: { label: 'Annonce', tone: 'violet' },
  PRE_ANESTHESIE: { label: 'Pré-anesthésie', tone: 'warn' }, PSYCHOLOGUE: { label: 'Psychologue', tone: 'info' }, TELECONSULTATION: { label: 'Téléconsultation', tone: 'info' }, AUTRE: { label: 'Autre', tone: 'neutral' },
};

export interface Vitals { poidsKg?: number; tailleCm?: number; taSys?: number; taDia?: number; pouls?: number; tempC?: number }
export interface Consult {
  id: string; personId: 'woman' | 'partner'; type: CType; at: string; author: string; authorId?: string; motif: string; history?: string; vitals?: Vitals;
  exam?: string; conclusion?: string; plan?: string; nextVisit?: string; status: 'BROUILLON' | 'SIGNEE'; signedAt?: string; amendsId?: string;
}

const bmi = (v?: Vitals) => (v?.poidsKg && v?.tailleCm ? Math.round((v.poidsKg / (v.tailleCm / 100) ** 2) * 10) / 10 : undefined);
const fmtDate = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function seed(c: Couple, author: string): Consult[] {
  const d = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const list: Consult[] = [
    { id: 'c1', personId: 'woman', type: 'PREMIERE', at: d(62), author, motif: `Prise en charge : ${c.indication}`, history: 'Cycles réguliers. Pas d’antécédent chirurgical. Pas de traitement en cours.', vitals: { poidsKg: 64, tailleCm: 166, taSys: 118, taDia: 74 }, exam: `Examen gynécologique normal. Échographie : CFA ${c.cfa}.`, conclusion: `${c.indication}. Indication ${c.technique}.`, plan: 'Bilan pré-thérapeutique, sérologies, consentements. Délai de réflexion d’un mois.', status: 'SIGNEE', signedAt: d(62) },
    { id: 'c2', personId: 'woman', type: 'PRE_ANESTHESIE', at: d(20), author: 'Dr Leroy', motif: 'Visite pré-anesthésique avant ponction', vitals: { poidsKg: 64, tailleCm: 166, taSys: 121, taDia: 76, pouls: 72 }, exam: 'ASA 1. Mallampati 1. Pas d’allergie connue.', conclusion: 'Apte à l’anesthésie générale ambulatoire.', status: 'SIGNEE', signedAt: d(20) },
  ];
  if (c.partner) list.push({ id: 'c3', personId: 'partner', type: 'PREMIERE', at: d(62), author, motif: 'Bilan du conjoint', exam: 'Spermogramme : 11,2 M/mL, mobilité progressive 26 %, formes typiques 3 %.', conclusion: 'OATS modérée.', status: 'SIGNEE', signedAt: d(62) });
  return list;
}

/** Version démo : données locales. */
export default function ConsultationsTab({ c }: { c: Couple }) {
  const { user, toast } = useApp();
  const [items, setItems] = useState<Consult[]>(() => seed(c, user.name));
  return (
    <ConsultationsView couple={c} items={items} currentAuthor={user.name}
      onSave={async (x) => { setItems((xs) => (xs.some((y) => y.id === x.id) ? xs.map((y) => (y.id === x.id ? x : y)) : [x, ...xs])); toast('Brouillon enregistré'); return x; }}
      onSign={async (x) => { setItems((xs) => xs.map((y) => (y.id === x.id ? { ...y, status: 'SIGNEE', signedAt: new Date().toISOString() } : y))); }}
      onAmend={async (orig, text) => { const a: Consult = { id: `n${Date.now()}`, personId: orig.personId, type: orig.type, at: new Date().toISOString(), author: user.name, motif: `Avenant : ${text.slice(0, 80)}`, conclusion: text, amendsId: orig.id, status: 'BROUILLON' }; setItems((xs) => [a, ...xs]); return a; }} />
  );
}

interface ViewProps {
  couple: Couple; items: Consult[]; currentAuthor: string; currentAuthorId?: string; loading?: boolean;
  onSave: (c: Consult, isNew: boolean) => Promise<Consult>;
  onSign: (c: Consult) => Promise<void>;
  onAmend: (orig: Consult, text: string) => Promise<Consult>;
}

/** Affichage commun (démo et API). Règles : brouillon modifiable par son auteur, signature figée, avenant. */
export function ConsultationsView({ couple: c, items, currentAuthor, currentAuthorId, loading, onSave, onSign, onAmend }: ViewProps) {
  const { toast } = useApp();
  const [who, setWho] = useState<'all' | 'woman' | 'partner'>('all');
  const [selId, setSelId] = useState<string | undefined>();
  const [editing, setEditing] = useState<Consult | null>(null);
  const [amending, setAmending] = useState<Consult | null>(null);
  const [busy, setBusy] = useState(false);

  const people = { woman: `${c.woman.first} ${c.woman.last}`, partner: c.partner ? `${c.partner.first} ${c.partner.last}` : '' };
  const list = useMemo(() => items.filter((x) => who === 'all' || x.personId === who).sort((a, b) => b.at.localeCompare(a.at)), [items, who]);
  const sel = items.find((x) => x.id === selId) ?? list[0];
  const mine = (x: Consult) => (currentAuthorId ? x.authorId === currentAuthorId : x.author === currentAuthor);
  const run = async <T,>(fn: () => Promise<T>) => { setBusy(true); try { return await fn(); } catch (e) { toast((e as Error).message, 'bad'); return undefined; } finally { setBusy(false); } };

  const save = async (x: Consult) => {
    const isNew = !items.some((y) => y.id === x.id);
    const saved = await run(() => onSave(x, isNew));
    if (saved) { setSelId(saved.id); setEditing(null); }
  };
  const sign = async (x: Consult) => {
    if (!x.conclusion?.trim()) { toast('Une conclusion est requise avant signature', 'bad'); return; }
    const ok = await run(async () => { await onSign(x); return true; });
    if (ok) toast('Consultation signée · elle ne peut plus être modifiée');
  };
  const blank = (): Consult => ({ id: `n${Date.now()}`, personId: 'woman', type: 'SUIVI', at: new Date().toISOString(), author: currentAuthor, authorId: currentAuthorId, motif: '', status: 'BROUILLON' });

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
      <Card title="Historique des consultations" subtitle={`${items.length} consultation(s) · ${items.filter((x) => x.status === 'BROUILLON').length} brouillon(s)`}
        actions={<Button size="sm" variant="primary" icon={<FilePlus2 size={13} />} onClick={() => setEditing(blank())}>Nouvelle</Button>} bodyClass="p-2">
        {c.partner && (
          <div className="px-2 pb-2"><Tabs value={who} onChange={setWho} items={[{ id: 'all', label: 'Toutes' }, { id: 'woman', label: c.woman.first }, { id: 'partner', label: c.partner.first }]} /></div>
        )}
        <ol className="space-y-1">
          {list.map((x) => (
            <li key={x.id}>
              <button onClick={() => setSelId(x.id)} className={cx('w-full rounded-md px-2.5 py-2 text-left', sel?.id === x.id ? 'bg-brand-50 dark:bg-brand-900/40' : 'hover:bg-sunken')}>
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={TYPES[x.type].tone}>{TYPES[x.type].label}</Badge>
                  {x.status === 'SIGNEE' ? <Lock size={12} className="text-muted" aria-label="Signée" /> : <Badge tone="warn">Brouillon</Badge>}
                </div>
                <div className="mt-1 truncate text-[13px] font-semibold">{x.amendsId && <span className="text-violet-600">↳ </span>}{x.motif || 'Sans motif'}</div>
                <div className="text-[11px] text-muted">{fmtDate(x.at)} · {people[x.personId]} · {x.author}</div>
              </button>
            </li>
          ))}
          {loading && <li className="p-6 text-center text-xs text-muted">Chargement…</li>}
          {!loading && list.length === 0 && <li className="p-6 text-center text-xs text-muted">Aucune consultation. Cliquez sur « Nouvelle » pour en créer une.</li>}
        </ol>
      </Card>

      {sel ? (
        <Card
          title={<span className="flex flex-wrap items-center gap-2">{sel.type === 'TELECONSULTATION' ? <Video size={15} /> : <Stethoscope size={15} />}{TYPES[sel.type].label} · {people[sel.personId]}</span>}
          subtitle={`${fmtDate(sel.at)} · ${sel.author}${sel.signedAt && sel.status === 'SIGNEE' ? ` · signée le ${fmtDate(sel.signedAt)}` : ''}`}
          actions={sel.status === 'BROUILLON' ? (mine(sel) ? (
            <><Button size="sm" disabled={busy} icon={<PenLine size={13} />} onClick={() => setEditing(sel)}>Modifier</Button><Button size="sm" variant="primary" disabled={busy} icon={<FileSignature size={13} />} onClick={() => sign(sel)}>Signer</Button></>
          ) : <Badge tone="warn">Brouillon de {sel.author}</Badge>) : (
            <Button size="sm" icon={<History size={13} />} onClick={() => setAmending(sel)}>Rédiger un avenant</Button>
          )}>
          {sel.amendsId && <p className="mb-3 rounded-md bg-violet-50 p-2 text-xs text-violet-900 dark:bg-violet-950/30 dark:text-violet-200">Avenant à la consultation du {fmtDate(items.find((y) => y.id === sel.amendsId)?.at ?? sel.at)}.</p>}
          <Section label="Motif">{sel.motif}</Section>
          {sel.vitals && (
            <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {sel.vitals.poidsKg && <Metric label="Poids" value={sel.vitals.poidsKg} unit="kg" />}
              {sel.vitals.tailleCm && <Metric label="Taille" value={sel.vitals.tailleCm} unit="cm" />}
              {bmi(sel.vitals) && <Metric label="IMC" value={bmi(sel.vitals)} unit="kg/m²" />}
              {sel.vitals.taSys && <Metric label="TA" value={`${sel.vitals.taSys}/${sel.vitals.taDia ?? '–'}`} unit="mmHg" tone={sel.vitals.taSys >= 140 ? 'warn' : undefined} />}
              {sel.vitals.pouls && <Metric label="Pouls" value={sel.vitals.pouls} unit="bpm" />}
              {sel.vitals.tempC && <Metric label="Temp." value={sel.vitals.tempC} unit="°C" />}
            </div>
          )}
          {sel.history && <Section label="Anamnèse & antécédents">{sel.history}</Section>}
          {sel.exam && <Section label="Examen clinique">{sel.exam}</Section>}
          <Section label="Conclusion">{sel.conclusion || <span className="text-muted">À compléter avant signature</span>}</Section>
          {sel.plan && <Section label="Conduite à tenir">{sel.plan}</Section>}
          {sel.nextVisit && <Section label="Prochain rendez-vous">{new Date(sel.nextVisit).toLocaleDateString('fr-FR')}</Section>}
          {sel.status === 'SIGNEE' && <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted"><Lock size={11} />Document signé : toute correction passe par un avenant horodaté.</p>}
        </Card>
      ) : <Card><p className="py-10 text-center text-muted">Sélectionnez une consultation.</p></Card>}

      {editing && <Editor initial={editing} couple={c} busy={busy} onClose={() => setEditing(null)} onSave={save} />}
      <Modal open={!!amending} onClose={() => setAmending(null)} title="Avenant à une consultation signée"
        footer={<><Button variant="ghost" onClick={() => setAmending(null)}>Annuler</Button><Button variant="primary" onClick={() => {
          const f = document.getElementById('amend-text') as HTMLTextAreaElement;
          if (!amending || !f.value.trim()) return;
          const orig = amending;
          void run(() => onAmend(orig, f.value)).then((a) => { if (a) { setSelId(a.id); setAmending(null); toast('Avenant créé en brouillon · à signer'); } });
        }}>Créer l'avenant</Button></>}>
        <Field label="Correction ou complément"><textarea id="amend-text" className={cx(inputCls, 'h-28 py-2')} placeholder="ex. Erreur de saisie : dose FSH 175 UI et non 200 UI." /></Field>
      </Modal>
    </div>
  );
}

const Section = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="mb-4"><div className="label mb-1">{label}</div><div className="whitespace-pre-line text-[13px] leading-relaxed">{children}</div></div>
);

function Editor({ initial, couple, busy, onClose, onSave }: { initial: Consult; couple: Couple; busy?: boolean; onClose: () => void; onSave: (c: Consult) => void }) {
  const [f, setF] = useState<Consult>(initial);
  const set = <K extends keyof Consult>(k: K, v: Consult[K]) => setF({ ...f, [k]: v });
  const setV = (k: keyof Vitals, v: string) => setF({ ...f, vitals: { ...f.vitals, [k]: v === '' ? undefined : Number(v) } });
  const num = (k: keyof Vitals, label: string, step = '1') => (
    <Field label={label}><input id={`v-${k}`} type="number" step={step} className={cx(inputCls, 'num')} value={f.vitals?.[k] ?? ''} onChange={(e) => setV(k, e.target.value)} /></Field>
  );
  return (
    <Modal open onClose={onClose} title={initial.motif ? 'Modifier la consultation' : 'Nouvelle consultation'} width="max-w-3xl"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button variant="primary" disabled={busy || f.motif.trim().length < 2} onClick={() => onSave(f)}>{busy ? 'Enregistrement…' : 'Enregistrer le brouillon'}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Personne vue">
            <select id="c-person" className={inputCls} disabled={!initial.id.startsWith('n') || !!initial.motif} value={f.personId} onChange={(e) => set('personId', e.target.value as Consult['personId'])}>
              <option value="woman">{couple.woman.first} {couple.woman.last}</option>
              {couple.partner && <option value="partner">{couple.partner.first} {couple.partner.last}</option>}
            </select>
          </Field>
          <Field label="Type">
            <select id="c-type" className={inputCls} value={f.type} onChange={(e) => set('type', e.target.value as CType)}>{(Object.keys(TYPES) as CType[]).map((t) => <option key={t} value={t}>{TYPES[t].label}</option>)}</select>
          </Field>
          <Field label="Prochain rendez-vous"><input id="c-next" type="date" className={inputCls} value={f.nextVisit?.slice(0, 10) ?? ''} onChange={(e) => set('nextVisit', e.target.value || undefined)} /></Field>
        </div>
        <Field label="Motif"><input id="c-motif" className={inputCls} value={f.motif} onChange={(e) => set('motif', e.target.value)} placeholder="ex. Contrôle J9 de stimulation" /></Field>
        <div>
          <div className="label mb-1.5">Constantes {bmi(f.vitals) && <span className="ml-2 normal-case tracking-normal text-brand-600">IMC calculé : {bmi(f.vitals)} kg/m²</span>}</div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{num('poidsKg', 'Poids (kg)', '0.1')}{num('tailleCm', 'Taille (cm)')}{num('taSys', 'TA sys.')}{num('taDia', 'TA dia.')}{num('pouls', 'Pouls')}{num('tempC', 'Temp. (°C)', '0.1')}</div>
        </div>
        <Field label="Anamnèse & antécédents"><textarea id="c-history" className={cx(inputCls, 'h-20 py-2')} value={f.history ?? ''} onChange={(e) => set('history', e.target.value)} /></Field>
        <Field label="Examen clinique"><textarea id="c-exam" className={cx(inputCls, 'h-20 py-2')} value={f.exam ?? ''} onChange={(e) => set('exam', e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Conclusion (obligatoire pour signer)"><textarea id="c-conclusion" className={cx(inputCls, 'h-20 py-2')} value={f.conclusion ?? ''} onChange={(e) => set('conclusion', e.target.value)} /></Field>
          <Field label="Conduite à tenir"><textarea id="c-plan" className={cx(inputCls, 'h-20 py-2')} value={f.plan ?? ''} onChange={(e) => set('plan', e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  );
}
