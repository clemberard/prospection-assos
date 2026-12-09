/**
 * Graphiques du tableau de bord, en HTML/SVG, sans bibliothèque.
 * Règles : barres fines (≤ 24 px) à bout arrondi de 4 px et base carrée,
 * grille en filets discrets, couleurs par rôle (--viz-*, dans index.css),
 * texte toujours dans les encres de texte, infobulle au survol ET au clavier,
 * et une vue tableau pour chaque graphique.
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { cx } from './ui';

// ------------------------------------------------------------- infobulle

interface TipState {
  x: number;
  y: number;
  content: ReactNode;
}

function useTooltip() {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<TipState | null>(null);
  const show = (target: Element, content: ReactNode) => {
    const box = ref.current?.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    if (!box) return;
    setTip({ x: r.left + r.width / 2 - box.left, y: r.top - box.top, content });
  };
  const hide = () => setTip(null);
  const node = tip && (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 min-w-28 -translate-x-1/2 -translate-y-full rounded-lg bg-white px-3 py-2 text-sm shadow-lift ring-1 ring-slate-900/10"
      style={{ left: Math.max(56, Math.min(tip.x, (ref.current?.clientWidth ?? 0) - 56)), top: tip.y - 8 }}
    >
      {tip.content}
    </div>
  );
  return { ref, show, hide, node };
}

/** Ligne d'infobulle : la valeur d'abord, en fort ; le nom ensuite. Clé = trait de la couleur de la série. */
export function TipRow({ color, value, label }: { color?: string; value: ReactNode; label: ReactNode }) {
  return (
    <div className="flex items-center gap-2 whitespace-nowrap">
      {color && <span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: color }} />}
      <span className="font-semibold text-[var(--viz-ink)] tabular-nums">{value}</span>
      <span className="text-[var(--viz-ink-2)]">{label}</span>
    </div>
  );
}

// ------------------------------------------------------------- carte de graphique

/** Conteneur : titre, sous-titre, et bascule graphique / tableau. */
export function ChartCard({
  title,
  subtitle,
  children,
  table,
  legend,
  className,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  table?: ReactNode;
  legend?: ReactNode;
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const id = useId();
  return (
    <figure className={cx('viz-root rounded-xl bg-[var(--viz-surface)] p-4 shadow-card ring-1 ring-slate-900/5 sm:p-5', className)} aria-labelledby={id}>
      <div className="mb-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id={id} className="font-semibold text-[var(--viz-ink)]">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-sm text-[var(--viz-ink-2)]">{subtitle}</p>}
        </div>
        {table && (
          <button
            type="button"
            onClick={() => setAsTable(!asTable)}
            className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-[var(--viz-ink-2)] ring-1 ring-slate-200 hover:bg-slate-50"
            aria-pressed={asTable}
          >
            {asTable ? 'Graphique' : 'Tableau'}
          </button>
        )}
      </div>
      {legend && !asTable && <div className="mb-3">{legend}</div>}
      {asTable ? <div className="overflow-x-auto">{table}</div> : children}
    </figure>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-left text-sm">
      <thead>
        <tr className="border-b border-[var(--viz-grid)] text-xs text-[var(--viz-ink-2)]">
          {head.map((h, i) => (
            <th key={h} className={cx('py-1.5 pr-3 font-medium', i > 0 && 'text-right')}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-[var(--viz-grid)] last:border-0">
            {r.map((c, j) => (
              <td key={j} className={cx('py-1.5 pr-3 text-[var(--viz-ink)]', j > 0 && 'text-right tabular-nums')}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ------------------------------------------------------------- légende

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--viz-ink-2)]">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: it.color }} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------- chiffres

/** Le chiffre phare de la page (un seul par vue). */
export function HeroStat({ label, value, delta, hint }: { label: string; value: ReactNode; delta?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="viz-root rounded-xl bg-[var(--viz-surface)] p-5 shadow-card ring-1 ring-slate-900/5">
      <div className="text-sm font-medium text-[var(--viz-ink-2)]">{label}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <span className="text-5xl font-semibold tracking-tight text-[var(--viz-ink)]">{value}</span>
        {delta}
      </div>
      {hint && <div className="mt-1 text-sm text-[var(--viz-ink-2)]">{hint}</div>}
    </div>
  );
}

export function StatTile({ label, value, delta, hint }: { label: string; value: ReactNode; delta?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="viz-root rounded-xl bg-[var(--viz-surface)] p-4 shadow-card ring-1 ring-slate-900/5">
      <div className="text-sm text-[var(--viz-ink-2)]">{label}</div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl font-semibold text-[var(--viz-ink)]">{value}</span>
        {delta}
      </div>
      {hint && <div className="mt-0.5 text-xs text-[var(--viz-ink-2)]">{hint}</div>}
    </div>
  );
}

/** Évolution vs période précédente : signe + flèche + couleur (jamais la couleur seule). */
export function Delta({ pct, upIsGood = true, vs }: { pct?: number; upIsGood?: boolean; vs: string }) {
  if (pct === undefined) return null;
  const flat = pct === 0;
  const good = flat ? undefined : pct > 0 === upIsGood;
  return (
    <span
      className={cx('text-sm font-medium', good === undefined ? 'text-[var(--viz-ink-2)]' : good ? 'text-[var(--viz-good-text)]' : 'text-[var(--viz-bad-text)]')}
      title={`par rapport ${vs}`}
    >
      {flat ? '=' : pct > 0 ? '▲' : '▼'} {pct > 0 ? '+' : ''}
      {pct} %<span className="sr-only"> par rapport {vs}</span>
    </span>
  );
}

// ------------------------------------------------------------- barres horizontales

export interface BarRow {
  key: string;
  label: ReactNode;
  /** Texte brut du libellé, pour l'infobulle et l'accessibilité. */
  name: string;
  value: number;
  /** Valeur affichée au bout de la barre (une seule valeur). */
  display?: string;
  /** Détails supplémentaires dans l'infobulle. */
  detail?: ReactNode;
}

/** Barres horizontales sur une même base : comparer des quantités entre catégories. */
export function HBars({ rows, max, color = 'var(--viz-seq)' }: { rows: BarRow[]; max?: number; color?: string }) {
  const tt = useTooltip();
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div ref={tt.ref} className="relative">
      <ul className="space-y-2">
        {rows.map((r) => {
          const pct = (r.value / top) * 100;
          const content = (
            <>
              <TipRow value={r.display ?? r.value} label={r.name} />
              {r.detail && <div className="mt-1 text-xs text-[var(--viz-ink-2)]">{r.detail}</div>}
            </>
          );
          return (
            <li
              key={r.key}
              tabIndex={0}
              aria-label={`${r.name} : ${r.display ?? r.value}`}
              onPointerEnter={(e) => tt.show(e.currentTarget.querySelector('[data-bar]') ?? e.currentTarget, content)}
              onPointerLeave={tt.hide}
              onFocus={(e) => tt.show(e.currentTarget.querySelector('[data-bar]') ?? e.currentTarget, content)}
              onBlur={tt.hide}
              className="group grid grid-cols-[minmax(6rem,11rem)_1fr] items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            >
              <span className="truncate text-sm text-[var(--viz-ink)]">{r.label}</span>
              <span className="flex items-center gap-2">
                <span className="relative h-4 min-w-0 flex-1">
                  {r.value > 0 && (
                    <span
                      data-bar
                      className="absolute inset-y-0 left-0 rounded-r-[4px] transition group-hover:brightness-110 group-focus-visible:brightness-110"
                      style={{ width: `max(${pct}%, 3px)`, background: color }}
                    />
                  )}
                </span>
                <span className="w-12 shrink-0 text-right text-sm font-medium text-[var(--viz-ink)] tabular-nums">{r.display ?? r.value}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {tt.node}
    </div>
  );
}

// ------------------------------------------------------------- colonnes empilées

export interface Series {
  id: string;
  label: string;
  color: string;
}

/** Repères d'axe « propres » (0, 2, 4… / 0, 5, 10…). */
export function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 100) / 100);
  if (ticks.at(-1)! < max) ticks.push(ticks.at(-1)! + step);
  return ticks;
}

/**
 * Colonnes empilées par série (ex. échanges par semaine et par membre).
 * 2 px de fond entre segments, bout arrondi seulement en haut de la pile.
 * Infobulle par colonne avec toutes les séries.
 */
/** Largeur réelle du conteneur : le SVG est dessiné à sa taille, sans mise à l'échelle des textes. */
function useWidth(ref: RefObject<HTMLElement | null>, initial = 640) {
  const [w, setW] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(240, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export function StackedColumns({
  buckets,
  series,
  xLabel,
  xTitle,
  height = 180,
}: {
  buckets: { key: string; values: Record<string, number> }[];
  series: Series[];
  xLabel: (key: string) => string;
  xTitle: (key: string) => string;
  height?: number;
}) {
  const tt = useTooltip();
  const W = useWidth(tt.ref);
  const totals = buckets.map((b) => series.reduce((s, x) => s + (b.values[x.id] ?? 0), 0));
  const ticks = niceTicks(Math.max(...totals, 1));
  const yMax = ticks.at(-1)!;
  const left = 28;
  const bottom = 22;
  const plotH = height - bottom - 6;
  const band = (W - left) / buckets.length;
  const barW = Math.min(24, band * 0.62);
  const y = (v: number) => 6 + plotH - (v / yMax) * plotH;
  const GAP = 2;
  // Une étiquette d'abscisse toutes les `step` colonnes, en partant de la plus récente.
  const step = Math.max(1, Math.ceil(56 / band));

  return (
    <div ref={tt.ref} className="relative">
      <svg width={W} height={height} viewBox={`0 0 ${W} ${height}`} className="block overflow-visible" role="img" aria-label="Graphique en colonnes ; détail dans la vue Tableau">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--viz-axis)' : 'var(--viz-grid)'} strokeWidth={1} shapeRendering="crispEdges" />
            <text x={left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-[var(--viz-ink-2)] text-[11px] tabular-nums">
              {t}
            </text>
          </g>
        ))}
        {buckets.map((b, i) => {
          const cx0 = left + band * i + band / 2;
          let acc = 0;
          const segs = series
            .map((s) => ({ s, v: b.values[s.id] ?? 0 }))
            .filter((x) => x.v > 0)
            .map((x, j, arr) => {
              const y0 = y(acc);
              acc += x.v;
              const y1 = y(acc);
              const isTop = j === arr.length - 1;
              const h = Math.max(0, y0 - y1 - (j > 0 ? GAP : 0));
              const top = y1;
              const x0 = cx0 - barW / 2;
              const r = isTop ? Math.min(4, h) : 0;
              const d = `M${x0},${top + h} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${top + h} Z`;
              return <path key={x.s.id} d={d} fill={x.s.color} />;
            });
          const content = (
            <>
              <div className="mb-1 text-xs text-[var(--viz-ink-2)]">{xTitle(b.key)}</div>
              <TipRow value={totals[i]} label="au total" />
              {series.map((s) => (
                <TipRow key={s.id} color={s.color} value={b.values[s.id] ?? 0} label={s.label} />
              ))}
            </>
          );
          const label = (buckets.length - 1 - i) % step === 0 ? xLabel(b.key) : null;
          return (
            <g
              key={b.key}
              tabIndex={0}
              className="outline-none [&:hover>path]:brightness-110 [&:focus-visible>rect]:stroke-[var(--viz-axis)]"
              aria-label={`${xTitle(b.key)} : ${totals[i]}`}
              onPointerEnter={(e) => tt.show(e.currentTarget.querySelector('rect')!, content)}
              onPointerLeave={tt.hide}
              onFocus={(e) => tt.show(e.currentTarget.querySelector('rect')!, content)}
              onBlur={tt.hide}
            >
              {/* zone de survol : toute la bande, plus large que la barre */}
              <rect x={cx0 - band / 2} y={6} width={band} height={plotH} fill="transparent" strokeWidth={1} rx={4} />
              {segs}
              {label && (
                <text x={cx0} y={height - 6} textAnchor="middle" className="fill-[var(--viz-ink-2)] text-[11px]">
                  {label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {tt.node}
    </div>
  );
}
