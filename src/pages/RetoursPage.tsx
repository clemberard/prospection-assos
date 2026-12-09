import { useMemo, useState } from 'react';
import { STATUTS_RETOUR, STATUT_RETOUR_LABEL, TYPES_RETOUR, TYPE_RETOUR_LABEL, type Retour, type StatutRetour, type TypeRetour } from '../data/schema';
import { saveRetour } from '../domain/actions';
import { useCrm } from '../store/CrmContext';
import { Button, Card, EmptyState, PageHeader, SectionTitle, cx } from '../components/ui';
import { RetourBadge, RetourModal, STATUT_RETOUR_STYLE } from '../components/v2';
import { IconPlus } from '../components/Icons';

type Vue = 'ouverts' | StatutRetour | 'tous';

/** Tri par demande : nombre d'associations, puis importance, puis récence. */
export const byDemande = (a: Retour, b: Retour) =>
  b.associationIds.length - a.associationIds.length || (b.importance ?? 2) - (a.importance ?? 2) || b.updatedAt.localeCompare(a.updatedAt);

export function RetoursPage() {
  const { data, me, commit } = useCrm();
  const [vue, setVue] = useState<Vue>('ouverts');
  const [type, setType] = useState<TypeRetour | ''>('');
  const [module, setModule] = useState('');
  const [modal, setModal] = useState<{ existing?: Retour } | null>(null);

  const modules = useMemo(() => [...new Set(data.retours.map((r) => r.module).filter((m): m is string => !!m))].sort(), [data.retours]);
  const list = data.retours
    .filter((r) => (vue === 'tous' ? true : vue === 'ouverts' ? r.statut === 'nouveau' || r.statut === 'prevu' : r.statut === vue))
    .filter((r) => !type || r.type === type)
    .filter((r) => !module || r.module === module)
    .sort(byDemande);

  // Synthèse : les modules les plus demandés (retours ouverts).
  const parModule = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const r of data.retours) {
      if (r.statut === 'fait' || r.statut === 'ecarte' || r.type === 'bug') continue;
      const key = r.module ?? 'Sans module';
      const set = map.get(key) ?? new Set();
      r.associationIds.forEach((id) => set.add(id));
      map.set(key, set);
    }
    return [...map].map(([m, s]) => ({ module: m, n: s.size })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 6);
  }, [data.retours]);
  const max = parModule[0]?.n ?? 1;

  return (
    <>
      <PageHeader
        title="Retours produit"
        subtitle="Besoins, objections et idées remontés par les associations : de quoi prioriser l’ERP."
        actions={
          <Button variant="primary" onClick={() => setModal({})}>
            <IconPlus className="size-4" /> Retour
          </Button>
        }
      />

      {parModule.length > 0 && (
        <Card className="mb-6 p-4">
          <SectionTitle>Les plus demandés (nombre d’associations)</SectionTitle>
          <ul className="space-y-1.5">
            {parModule.map((m) => (
              <li key={m.module}>
                <button type="button" className="flex w-full items-center gap-3 text-left text-sm" onClick={() => setModule(m.module === 'Sans module' ? '' : m.module)}>
                  <span className="w-44 shrink-0 truncate text-slate-700">{m.module}</span>
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <span className="block h-full rounded-full bg-brand-500" style={{ width: `${(m.n / max) * 100}%` }} />
                  </span>
                  <span className="w-6 text-right font-semibold text-slate-900 tabular-nums">{m.n}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <select className="field w-auto" value={vue} onChange={(e) => setVue(e.target.value as Vue)} aria-label="Statut">
          <option value="ouverts">Ouverts (à étudier + prévus)</option>
          {STATUTS_RETOUR.map((s) => (
            <option key={s} value={s}>
              {STATUT_RETOUR_LABEL[s]}
            </option>
          ))}
          <option value="tous">Tous</option>
        </select>
        <select className="field w-auto" value={type} onChange={(e) => setType(e.target.value as TypeRetour | '')} aria-label="Type">
          <option value="">Tous types</option>
          {TYPES_RETOUR.map((t) => (
            <option key={t} value={t}>
              {TYPE_RETOUR_LABEL[t]}
            </option>
          ))}
        </select>
        {modules.length > 0 && (
          <select className="field w-auto" value={module} onChange={(e) => setModule(e.target.value)} aria-label="Module">
            <option value="">Tous modules</option>
            {modules.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        )}
      </div>

      {!list.length ? (
        <EmptyState title={data.retours.length ? 'Aucun retour avec ces filtres' : 'Aucun retour produit'}>
          Après une démo ou un appel, note ce que l’association attend ou ce qui la freine. Depuis sa fiche, on peut aussi l’ajouter à un retour déjà noté.
        </EmptyState>
      ) : (
        <Card className="divide-y divide-slate-100">
          {list.map((r) => (
            <div key={r.id} className="flex items-start gap-3 px-4 py-3">
              <div className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-slate-50 py-1 ring-1 ring-slate-200" title="Associations qui le demandent">
                <span className="text-lg leading-tight font-bold text-slate-900 tabular-nums">{r.associationIds.length}</span>
                <span className="text-[10px] text-slate-500">asso{r.associationIds.length > 1 ? 's' : ''}</span>
              </div>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setModal({ existing: r })}>
                <div className="flex flex-wrap items-center gap-2">
                  <RetourBadge type={r.type} />
                  {r.importance === 3 && <span className="text-xs font-semibold text-rose-600">Bloquant</span>}
                  {r.module && <span className="text-xs text-slate-500">{r.module}</span>}
                </div>
                <div className={cx('mt-1 font-medium text-slate-900', r.statut === 'ecarte' && 'text-slate-400 line-through')}>{r.titre}</div>
                {r.details && <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{r.details}</p>}
                <div className="mt-1 truncate text-xs text-slate-500">
                  {r.associationIds
                    .map((id) => data.associations.find((a) => a.id === id)?.nom)
                    .filter(Boolean)
                    .join(', ')}
                </div>
              </button>
              <select
                className={cx('field w-auto py-1 text-sm', STATUT_RETOUR_STYLE[r.statut])}
                value={r.statut}
                onChange={(e) => commit(saveRetour({ ...r, statut: e.target.value as StatutRetour }, me?.id, r).ops)}
                aria-label="Statut"
              >
                {STATUTS_RETOUR.map((s) => (
                  <option key={s} value={s}>
                    {STATUT_RETOUR_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </Card>
      )}
      <RetourModal open={!!modal} onClose={() => setModal(null)} existing={modal?.existing} />
    </>
  );
}
