import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ETAPE_LABEL } from '../data/schema';
import {
  PERIODES,
  echangesParSemaine,
  entonnoir,
  evolution,
  kpis,
  motifsPerte,
  origines,
  periodRange,
  pipelineActuel,
  statsEquipe,
  type PeriodKey,
} from '../domain/stats';
import { formatDay, parseDay } from '../lib/dates';
import { useCrm } from '../store/CrmContext';
import { EmptyState, ETAPE_STYLE, PageHeader, cx } from '../components/ui';
import { ChartCard, DataTable, Delta, HBars, HeroStat, Legend, StackedColumns, StatTile, type Series } from '../components/charts';

const SERIES_COLORS = ['var(--viz-s1)', 'var(--viz-s2)', 'var(--viz-s3)', 'var(--viz-s4)'];
const WEEKS: Record<PeriodKey, number> = { '30j': 8, '90j': 13, '12m': 26, tout: 26 };
const VS: Record<PeriodKey, string> = { '30j': 'aux 30 jours précédents', '90j': 'aux 90 jours précédents', '12m': 'aux 12 mois précédents', tout: '' };

const pct = (x?: number) => (x === undefined ? '—' : `${Math.round(x * 100)} %`);
const weekFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

export function DashboardPage() {
  const { data, me } = useCrm();
  const [params, setParams] = useSearchParams();
  const periode = (PERIODES.some((p) => p.key === params.get('periode')) ? params.get('periode') : '90j') as PeriodKey;
  const membre = params.get('membre') ?? '';
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const p = useMemo(() => periodRange(periode), [periode]);
  const m = membre || undefined;
  const k = useMemo(() => kpis(data, p, m), [data, p, m]);
  const pipeline = useMemo(() => pipelineActuel(data, m), [data, m]);
  const funnel = useMemo(() => entonnoir(data, m), [data, m]);
  const weeks = useMemo(() => echangesParSemaine(data, WEEKS[periode], undefined, m), [data, periode, m]);
  const equipe = useMemo(() => statsEquipe(data, p), [data, p]);
  const pertes = useMemo(() => motifsPerte(data, p, m), [data, p, m]);
  const sources = useMemo(() => origines(data, p, m), [data, p, m]);

  // Séries des colonnes : un membre par couleur (4 au plus), le reste dans « Autres ».
  const series: Series[] = useMemo(() => {
    const team = m ? data.team.filter((x) => x.id === m) : data.team;
    const list: Series[] = team.slice(0, 4).map((x, i) => ({ id: x.id, label: x.nom, color: SERIES_COLORS[i]! }));
    if (!m) list.push({ id: '__autres', label: 'Autres', color: 'var(--viz-other)' });
    return list;
  }, [data.team, m]);
  const buckets = weeks.map((w) => {
    const values: Record<string, number> = {};
    for (const [id, n] of Object.entries(w.parMembre)) {
      const key = series.some((s) => s.id === id) ? id : '__autres';
      values[key] = (values[key] ?? 0) + n;
    }
    return { key: w.week, values };
  });
  const hasAutres = buckets.some((b) => b.values.__autres);
  const visibleSeries = series.filter((s) => s.id !== '__autres' || hasAutres);
  const vs = VS[periode];

  if (!data.associations.length) {
    return (
      <>
        <PageHeader title="Tableau de bord" />
        <EmptyState title="Pas encore de données">Le tableau de bord se remplit au fil des associations ajoutées et des échanges notés.</EmptyState>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Tableau de bord" subtitle={p.from ? `Du ${formatDay(p.from)} au ${formatDay(p.to)}` : 'Depuis le début'} />

      {/* Filtres : une ligne, au-dessus de tout ce qu'ils filtrent. */}
      <div className="mb-5 flex flex-wrap gap-2">
        <select className="field w-auto" value={periode} onChange={(e) => set('periode', e.target.value === '90j' ? '' : e.target.value)} aria-label="Période">
          {PERIODES.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
            </option>
          ))}
        </select>
        <select className="field w-auto" value={membre} onChange={(e) => set('membre', e.target.value)} aria-label="Membre">
          <option value="">Toute l’équipe</option>
          {data.team.map((x) => (
            <option key={x.id} value={x.id}>
              {x.id === me?.id ? `Moi (${x.nom})` : x.nom}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
        <div className="sm:col-span-2 lg:row-span-2">
          <HeroStat
            label="Associations signées"
            value={k.signes}
            delta={vs && <Delta pct={evolution(k.signes, k.signesAvant)} vs={vs} />}
            hint={
              <>
                {k.delaiSignature !== undefined ? `En ${k.delaiSignature} jours en moyenne après l’ajout.` : 'Aucune signature sur la période.'}
                {vs && k.signesAvant !== undefined && ` ${k.signesAvant} sur la période précédente.`}
              </>
            }
          />
        </div>
        <StatTile label="En cours" value={k.enCours} hint={`${k.aContacter} à contacter`} />
        <StatTile label="Taux de signature" value={pct(k.tauxSignature)} hint={k.fermees ? `sur ${k.fermees} associations conclues (clientes ou perdues)` : 'aucune conclue sur la période'} />
        <StatTile label="Échanges" value={k.echanges} delta={vs && <Delta pct={evolution(k.echanges, k.echangesAvant)} vs={vs} />} />
        <StatTile label="Nouvelles associations" value={k.nouvelles} delta={vs && <Delta pct={evolution(k.nouvelles, k.nouvellesAvant)} vs={vs} />} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <ChartCard
          title="Pipeline aujourd’hui"
          subtitle="Associations par étape actuelle"
          table={<DataTable head={['Étape', 'Associations']} rows={pipeline.map((x) => [ETAPE_LABEL[x.etape], x.n])} />}
        >
          <HBars
            rows={pipeline.map((x) => ({
              key: x.etape,
              name: ETAPE_LABEL[x.etape],
              value: x.n,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <span className={cx('size-2 shrink-0 rounded-full', ETAPE_STYLE[x.etape].dot)} />
                  {ETAPE_LABEL[x.etape]}
                </span>
              ),
            }))}
          />
        </ChartCard>

        <ChartCard
          title="Entonnoir de conversion"
          subtitle="Part des associations ayant atteint au moins chaque étape (perdues comprises)"
          table={<DataTable head={['Étape atteinte', 'Associations', 'Part']} rows={funnel.map((x) => [ETAPE_LABEL[x.etape], x.n, pct(x.part)])} />}
        >
          <HBars
            max={1}
            rows={funnel.map((x) => ({
              key: x.etape,
              name: ETAPE_LABEL[x.etape],
              label: ETAPE_LABEL[x.etape],
              value: x.part,
              display: pct(x.part),
              detail: `${x.n} association${x.n > 1 ? 's' : ''}`,
            }))}
          />
        </ChartCard>
      </div>

      <ChartCard
        className="mt-5"
        title="Échanges par semaine"
        subtitle={`${WEEKS[periode]} dernières semaines${m ? '' : ', par auteur'}`}
        legend={visibleSeries.length > 1 && <Legend items={visibleSeries} />}
        table={
          <DataTable
            head={['Semaine du', ...visibleSeries.map((s) => s.label), 'Total']}
            rows={buckets.map((b) => [
              weekFmt.format(parseDay(b.key)),
              ...visibleSeries.map((s) => b.values[s.id] ?? 0),
              visibleSeries.reduce((n, s) => n + (b.values[s.id] ?? 0), 0),
            ])}
          />
        }
      >
        <StackedColumns
          buckets={buckets}
          series={visibleSeries}
          xLabel={(key) => weekFmt.format(parseDay(key))}
          xTitle={(key) => `Semaine du ${weekFmt.format(parseDay(key))}`}
        />
      </ChartCard>

      <div className="mt-5 grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <figure className="viz-root rounded-xl bg-[var(--viz-surface)] p-4 shadow-card ring-1 ring-slate-900/5 sm:p-5 lg:col-span-2">
          <h2 className="font-semibold text-[var(--viz-ink)]">L’équipe</h2>
          <p className="mt-0.5 mb-3 text-sm text-[var(--viz-ink-2)]">Sur la période ; « en cours » et « en retard » à aujourd’hui</p>
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--viz-grid)] text-xs text-[var(--viz-ink-2)]">
                  <th className="py-2 pr-3 font-medium">Membre</th>
                  <th className="py-2 pr-3 text-right font-medium">Suivies en cours</th>
                  <th className="py-2 pr-3 text-right font-medium">Ajoutées</th>
                  <th className="py-2 pr-3 text-right font-medium">Échanges</th>
                  <th className="py-2 pr-3 text-right font-medium">Relances faites</th>
                  <th className="py-2 pr-3 text-right font-medium">En retard</th>
                  <th className="py-2 text-right font-medium">Signées</th>
                </tr>
              </thead>
              <tbody>
                {equipe.map((x) => (
                  <tr key={x.id} className={cx('border-b border-[var(--viz-grid)] last:border-0', m && m !== x.id && 'opacity-50')}>
                    <td className="py-2 pr-3 font-medium text-[var(--viz-ink)]">{x.nom}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{x.suivies}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{x.nouvelles}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{x.echanges}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{x.relancesFaites}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {x.relancesEnRetard > 0 ? <span className="font-semibold text-[var(--viz-bad-text)]">⚠ {x.relancesEnRetard}</span> : 0}
                    </td>
                    <td className="py-2 text-right font-semibold tabular-nums">{x.signes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>

        <ChartCard title="Pourquoi on perd" subtitle="Motifs des associations perdues sur la période" table={pertes.length ? <DataTable head={['Motif', 'Associations']} rows={pertes.map((x) => [x.motif, x.n])} /> : undefined}>
          {pertes.length ? (
            <HBars rows={pertes.map((x) => ({ key: x.motif, name: x.motif, label: x.motif, value: x.n }))} />
          ) : (
            <p className="py-6 text-center text-sm text-[var(--viz-ink-2)]">Aucune association perdue sur la période.</p>
          )}
        </ChartCard>

        <ChartCard
          title="D’où viennent les associations"
          subtitle="Ajoutées sur la période, par origine du contact"
          table={sources.length ? <DataTable head={['Origine', 'Ajoutées', 'Devenues clientes']} rows={sources.map((x) => [x.source, x.n, x.clients])} /> : undefined}
        >
          {sources.length ? (
            <HBars
              rows={sources.map((x) => ({
                key: x.source,
                name: x.source,
                label: x.source,
                value: x.n,
                detail: `dont ${x.clients} devenue${x.clients > 1 ? 's' : ''} cliente${x.clients > 1 ? 's' : ''}`,
              }))}
            />
          ) : (
            <p className="py-6 text-center text-sm text-[var(--viz-ink-2)]">Aucune association ajoutée sur la période.</p>
          )}
        </ChartCard>
      </div>
    </>
  );
}
