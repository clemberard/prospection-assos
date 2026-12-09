import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ETAPES, ETAPE_LABEL, SECTEURS, type Etape } from '../data/schema';
import { filterAssociations, filtersFromParams, filtersToParams, type AssoFilters, type SortKey } from '../domain/crm';
import { relativeDay } from '../lib/dates';
import { useCrm } from '../store/CrmContext';
import { Avatar, Button, EmptyState, EtapeBadge, ETAPE_STYLE, PageHeader, buttonClass, cx } from '../components/ui';
import { AssoCard, dueClass } from '../components/items';
import { IconBan, IconPlus, IconSearch, IconX } from '../components/Icons';

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'recent', label: 'Modifiées récemment' },
  { value: 'nom', label: 'Nom' },
  { value: 'dernierEchange', label: 'Dernier échange' },
  { value: 'relance', label: 'Prochaine relance' },
];

export function AssociationsPage() {
  const { data, idx, memberName } = useCrm();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const f = filtersFromParams(params);
  const set = (patch: Partial<AssoFilters>) => setParams(filtersToParams({ ...f, ...patch }), { replace: true });
  const list = useMemo(() => filterAssociations(data, idx, f), [data, idx, params]);
  const secteurs = useMemo(() => [...new Set([...SECTEURS, ...data.associations.map((a) => a.secteur).filter((s): s is string => !!s)])], [data.associations]);
  const active = f.etapes.length || f.secteur || f.responsable || f.silencieuses;

  const toggleEtape = (e: Etape) => set({ etapes: f.etapes.includes(e) ? f.etapes.filter((x) => x !== e) : [...f.etapes, e] });

  return (
    <>
      <PageHeader
        title="Associations"
        subtitle={`${list.length} sur ${data.associations.length}`}
        actions={
          <Link to="/associations/nouvelle" className={buttonClass('primary')}>
            <IconPlus className="size-4" /> Ajouter
          </Link>
        }
      />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            className="field pl-9"
            placeholder="Nom, ville, contact, n° RNA…"
            value={f.q}
            onChange={(e) => set({ q: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <select className="field sm:w-44" value={f.secteur ?? ''} onChange={(e) => set({ secteur: e.target.value || undefined })} aria-label="Secteur">
            <option value="">Tous secteurs</option>
            {secteurs.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select className="field sm:w-40" value={f.responsable ?? ''} onChange={(e) => set({ responsable: e.target.value || undefined })} aria-label="Responsable">
            <option value="">Tous responsables</option>
            {data.team.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nom}
              </option>
            ))}
            <option value="aucun">Sans responsable</option>
          </select>
          <select className="field sm:w-48" value={f.silencieuses ?? ''} onChange={(e) => set({ silencieuses: Number(e.target.value) || undefined })} aria-label="Sans nouvelles">
            <option value="">Toute activité</option>
            <option value="14">Sans nouvelles 14 j</option>
            <option value="30">Sans nouvelles 30 j</option>
            <option value="60">Sans nouvelles 60 j</option>
          </select>
          <select className="field sm:w-48" value={f.sort} onChange={(e) => set({ sort: e.target.value as SortKey })} aria-label="Tri">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                Tri : {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {ETAPES.map((e) => {
          const on = f.etapes.includes(e);
          return (
            <button
              key={e}
              type="button"
              onClick={() => toggleEtape(e)}
              className={cx(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ring-1 transition',
                on ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50',
              )}
            >
              <span className={cx('size-2 rounded-full', ETAPE_STYLE[e].dot)} />
              {ETAPE_LABEL[e]}
            </button>
          );
        })}
        {active ? (
          <Button size="sm" variant="ghost" onClick={() => setParams(f.q ? { q: f.q } : {}, { replace: true })}>
            <IconX className="size-4" /> Effacer les filtres
          </Button>
        ) : null}
      </div>

      {!list.length ? (
        <EmptyState
          title={data.associations.length ? 'Aucune association ne correspond' : 'Aucune association'}
          action={
            !data.associations.length && (
              <Link to="/associations/nouvelle" className={buttonClass('primary')}>
                <IconPlus className="size-4" /> Ajouter une association
              </Link>
            )
          }
        />
      ) : (
        <>
          {/* Téléphone : cartes */}
          <div className="grid gap-2 md:hidden">
            {list.map((a) => (
              <AssoCard key={a.id} asso={a} />
            ))}
          </div>

          {/* Ordinateur : tableau */}
          <div className="hidden overflow-hidden rounded-xl bg-white shadow-card ring-1 ring-slate-900/5 md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Association</th>
                  <th className="px-3 py-2.5">Étape</th>
                  <th className="px-3 py-2.5">Contact principal</th>
                  <th className="px-3 py-2.5">Dernier échange</th>
                  <th className="px-3 py-2.5">Prochaine relance</th>
                  <th className="px-3 py-2.5">Resp.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((a) => {
                  const contact = idx.contacts.get(a.id)?.[0];
                  const last = idx.dernierEchange.get(a.id);
                  const next = idx.tachesOuvertes.get(a.id)?.[0];
                  return (
                    <tr key={a.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/associations/${a.id}`)}>
                      <td className="max-w-72 px-4 py-2.5">
                        <Link to={`/associations/${a.id}`} className="flex items-center gap-1.5 font-semibold text-slate-900 hover:underline" onClick={(e) => e.stopPropagation()}>
                          <span className="truncate">{a.nom}</span>
                          {a.nePasContacter && <IconBan className="size-4 shrink-0 text-rose-500" aria-label="Ne pas contacter" />}
                        </Link>
                        <div className="truncate text-slate-500">{[a.ville, a.secteur].filter(Boolean).join(' · ') || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <EtapeBadge etape={a.etape} />
                      </td>
                      <td className="max-w-48 px-3 py-2.5">
                        {contact ? (
                          <>
                            <div className="truncate text-slate-800">{contact.nom}</div>
                            <div className="truncate text-slate-500">{contact.role}</div>
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{last ? relativeDay(last) : <span className="text-slate-400">jamais</span>}</td>
                      <td className="max-w-48 px-3 py-2.5">
                        {next ? (
                          <>
                            <div className={cx('whitespace-nowrap', dueClass(next.echeance))}>{relativeDay(next.echeance)}</div>
                            <div className="truncate text-slate-500">{next.titre}</div>
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">{a.responsableId ? <Avatar name={memberName(a.responsableId)} id={a.responsableId} size="sm" /> : <span className="text-slate-400">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
