import { useState } from 'react';
import type { Follicle } from '../data/mock';
import { buckets, fmt } from '../lib/clinical';

const AX = 'rgb(var(--muted))';
const GRID = 'rgb(var(--line))';

/** Barres empilées par classe de diamètre + courbe d'E2 (axe droit). */
export function FollicleChart({ data, height = 240 }: { data: Follicle[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560, H = height, pl = 32, pr = 44, pt = 12, pb = 28;
  const iw = W - pl - pr, ih = H - pt - pb;
  const maxN = Math.max(10, ...data.map((d) => buckets(d).total));
  const nMax = Math.ceil(maxN / 5) * 5;
  const eMax = Math.max(1000, Math.ceil(Math.max(...data.map((d) => d.e2)) / 500) * 500);
  const bw = Math.min(42, iw / data.length - 14);
  const x = (i: number) => pl + (iw / data.length) * (i + 0.5);
  const yN = (n: number) => pt + ih - (n / nMax) * ih;
  const yE = (e: number) => pt + ih - (e / eMax) * ih;
  const seg = [
    { k: 'lt10', c: '#cbd5e1', l: '< 10 mm' },
    { k: 'b10_13', c: '#a5d8e6', l: '10–13 mm' },
    { k: 'b14_16', c: '#2f9fbf', l: '14–16 mm' },
    { k: 'b17', c: '#0a4a5f', l: '≥ 17 mm' },
  ] as const;
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${yE(d.e2)}`).join(' ');
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Croissance folliculaire et estradiol">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={pl} x2={W - pr} y1={pt + ih * (1 - t)} y2={pt + ih * (1 - t)} stroke={GRID} strokeDasharray={t ? '3 3' : undefined} />
            <text x={pl - 6} y={pt + ih * (1 - t) + 3} textAnchor="end" fontSize="10" fill={AX} className="num">{Math.round(nMax * t)}</text>
            <text x={W - pr + 6} y={pt + ih * (1 - t) + 3} fontSize="10" fill={AX} className="num">{fmt(eMax * t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const b = buckets(d); let acc = 0;
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={x(i) - iw / data.length / 2} y={pt} width={iw / data.length} height={ih} fill="transparent" />
              {seg.map((s) => {
                const n = b[s.k]; const y0 = yN(acc); acc += n; const y1 = yN(acc);
                return n ? <rect key={s.k} x={x(i) - bw / 2} y={y1} width={bw} height={Math.max(0, y0 - y1 - 1)} rx={2} fill={s.c} opacity={hover === null || hover === i ? 1 : 0.5} /> : null;
              })}
              <text x={x(i)} y={H - 10} textAnchor="middle" fontSize="10" fill={AX} className="num">J{d.day}</text>
            </g>
          );
        })}
        <path d={path} fill="none" stroke="#ec6a4c" strokeWidth={2} />
        {data.map((d, i) => <circle key={i} cx={x(i)} cy={yE(d.e2)} r={hover === i ? 5 : 3.5} fill="rgb(var(--panel))" stroke="#ec6a4c" strokeWidth={2} />)}
        {hover !== null && (() => {
          const d = data[hover], b = buckets(d); const tx = Math.min(x(hover) + 10, W - pr - 130);
          return (
            <g pointerEvents="none">
              <rect x={tx} y={pt + 4} width={128} height={70} rx={6} fill="rgb(var(--panel))" stroke={GRID} />
              <text x={tx + 8} y={pt + 20} fontSize="11" fontWeight="600" fill="rgb(var(--ink))">J{d.day} · {d.date}</text>
              <text x={tx + 8} y={pt + 36} fontSize="10" fill={AX}>E2 <tspan className="num" fill="rgb(var(--ink))">{fmt(d.e2)} pg/mL</tspan></text>
              <text x={tx + 8} y={pt + 50} fontSize="10" fill={AX}>Follicules <tspan className="num" fill="rgb(var(--ink))">{b.total}</tspan> · ≥17 <tspan className="num" fill="rgb(var(--ink))">{b.b17}</tspan></text>
              <text x={tx + 8} y={pt + 64} fontSize="10" fill={AX}>FSH <tspan className="num" fill="rgb(var(--ink))">{d.dose} UI/j</tspan></text>
            </g>
          );
        })()}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
        {seg.map((s) => <span key={s.k} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: s.c }} />{s.l}</span>)}
        <span className="inline-flex items-center gap-1.5"><i className="h-0.5 w-4 bg-coral-500" />E2 (pg/mL)</span>
      </div>
    </div>
  );
}

export interface Series { name: string; color: string; values: number[]; dashed?: boolean }
export function LineChart({ labels, series, height = 200, min = 0, max, unit = '' , area }: { labels: string[]; series: Series[]; height?: number; min?: number; max?: number; unit?: string; area?: boolean }) {
  const W = 520, H = height, pl = 36, pr = 12, pt = 10, pb = 24;
  const iw = W - pl - pr, ih = H - pt - pb;
  const hi = max ?? Math.ceil(Math.max(...series.flatMap((s) => s.values)) / 10) * 10;
  const x = (i: number) => pl + (labels.length === 1 ? iw / 2 : (iw * i) / (labels.length - 1));
  const y = (v: number) => pt + ih - ((v - min) / (hi - min)) * ih;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const v = min + (hi - min) * t;
          return <g key={t}><line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} stroke={GRID} strokeDasharray={t ? '3 3' : undefined} /><text x={pl - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill={AX} className="num">{Math.round(v)}{unit}</text></g>;
        })}
        {labels.map((l, i) => <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill={AX}>{l}</text>)}
        {series.map((s) => {
          const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
          return (
            <g key={s.name}>
              {area && <path d={`${d} L${x(s.values.length - 1)},${y(min)} L${x(0)},${y(min)} Z`} fill={s.color} opacity={0.08} />}
              <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '4 4' : undefined} />
              {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={3} fill="rgb(var(--panel))" stroke={s.color} strokeWidth={2}><title>{`${s.name} · ${labels[i]} : ${v}${unit}`}</title></circle>)}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
        {series.map((s) => <span key={s.name} className="inline-flex items-center gap-1.5"><i className="h-0.5 w-4" style={{ background: s.color }} />{s.name}</span>)}
      </div>
    </div>
  );
}

export function GroupedBars({ data, height = 220 }: { data: { label: string; a: number; b: number }[]; height?: number }) {
  const W = 520, H = height, pl = 32, pr = 8, pt = 16, pb = 26;
  const iw = W - pl - pr, ih = H - pt - pb;
  const hi = Math.ceil(Math.max(...data.flatMap((d) => [d.a, d.b])) / 20) * 20;
  const gw = iw / data.length, bw = Math.min(22, gw / 3);
  const y = (v: number) => pt + ih - (v / hi) * ih;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
      {[0, 0.5, 1].map((t) => <g key={t}><line x1={pl} x2={W - pr} y1={y(hi * t)} y2={y(hi * t)} stroke={GRID} strokeDasharray={t ? '3 3' : undefined} /><text x={pl - 6} y={y(hi * t) + 3} textAnchor="end" fontSize="10" fill={AX} className="num">{hi * t}%</text></g>)}
      {data.map((d, i) => {
        const cx = pl + gw * i + gw / 2;
        return (
          <g key={d.label}>
            <rect x={cx - bw - 1} y={y(d.a)} width={bw} height={y(0) - y(d.a)} rx={2} fill="#0d5c75"><title>{`Centre ${d.a} %`}</title></rect>
            <rect x={cx + 1} y={y(d.b)} width={bw} height={y(0) - y(d.b)} rx={2} fill="#f5b5a3"><title>{`National ${d.b} %`}</title></rect>
            <text x={cx - bw / 2} y={y(d.a) - 4} textAnchor="middle" fontSize="9" fill={AX} className="num">{d.a}</text>
            <text x={cx} y={H - 8} textAnchor="middle" fontSize="10" fill={AX}>{d.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Cinétique β-hCG en échelle semi-logarithmique avec seuil échographique. */
export function HcgChart({ points, height = 220 }: { points: { day: string; value: number }[]; height?: number }) {
  const W = 520, H = height, pl = 46, pr = 12, pt = 12, pb = 26;
  const iw = W - pl - pr, ih = H - pt - pb;
  const lo = Math.log10(10), hi = Math.log10(10000);
  const y = (v: number) => pt + ih - ((Math.log10(Math.max(v, 10)) - lo) / (hi - lo)) * ih;
  const n = Math.max(points.length, 2);
  const x = (i: number) => pl + (iw * i) / (n - 1 || 1);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Cinétique des beta-hCG">
      {[10, 100, 1000, 10000].map((v) => <g key={v}><line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} stroke={GRID} strokeDasharray="3 3" /><text x={pl - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill={AX} className="num">{fmt(v)}</text></g>)}
      <rect x={pl} y={y(10000)} width={iw} height={y(1000) - y(10000)} fill="#10b981" opacity={0.06} />
      <line x1={pl} x2={W - pr} y1={y(1000)} y2={y(1000)} stroke="#10b981" strokeDasharray="6 3" />
      <text x={W - pr - 4} y={y(1000) - 5} textAnchor="end" fontSize="10" fill="#059669">Seuil sac intra-utérin · 1 000 UI/L</text>
      <path d={d} fill="none" stroke="#0d5c75" strokeWidth={2.5} />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.value)} r={5} fill="rgb(var(--panel))" stroke="#0d5c75" strokeWidth={2.5} />
          <text x={x(i)} y={y(p.value) - 10} textAnchor="middle" fontSize="11" fontWeight="600" fill="rgb(var(--ink))" className="num">{fmt(p.value)}</text>
          <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill={AX}>{p.day}</text>
        </g>
      ))}
    </svg>
  );
}

export function Donut({ value, size = 56, color = '#0d5c75' }: { value: number; size?: number; color?: string }) {
  const r = size / 2 - 5, c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={GRID} strokeWidth={6} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={6} strokeDasharray={`${(value / 100) * c} ${c}`} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="54%" textAnchor="middle" dominantBaseline="middle" fontSize={size * 0.24} fontWeight="700" fill="rgb(var(--ink))" className="num">{Math.round(value)}%</text>
    </svg>
  );
}
