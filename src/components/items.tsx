import { Link } from 'react-router-dom';
import { RESSENTI_LABEL, TYPE_ECHANGE_ICONE, TYPE_ECHANGE_LABEL, type Association, type Echange, type Tache } from '../data/schema';
import { toggleTache } from '../domain/actions';
import { toUrl } from '../domain/crm';
import { formatDateTime, formatDay, relativeDay, toDay } from '../lib/dates';
import { useCrm } from '../store/CrmContext';
import { Avatar, EtapeBadge, cx } from './ui';
import { IconBan, IconCalendar, IconCheck } from './Icons';

export function dueClass(echeance: string, today = toDay()) {
  if (echeance < today) return 'text-rose-600 font-semibold';
  if (echeance === today) return 'text-amber-700 font-semibold';
  return 'text-slate-500';
}

export function TaskRow({ tache, showAsso = true, onEdit }: { tache: Tache; showAsso?: boolean; onEdit?: (t: Tache) => void }) {
  const { data, me, commit, memberName } = useCrm();
  const asso = showAsso ? data.associations.find((a) => a.id === tache.associationId) : undefined;
  const reunion = showAsso && !asso && tache.reunionId ? data.reunions.find((r) => r.id === tache.reunionId) : undefined;
  return (
    <div className="flex items-start gap-3 px-3 py-2.5">
      <button
        type="button"
        onClick={() => commit(toggleTache(tache, me?.id))}
        className={cx(
          'mt-0.5 flex size-5.5 shrink-0 items-center justify-center rounded-md ring-1 transition',
          tache.faite ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white ring-slate-300 hover:ring-brand-500',
        )}
        aria-label={tache.faite ? 'Marquer à faire' : 'Marquer comme faite'}
      >
        {tache.faite && <IconCheck className="size-3.5" />}
      </button>
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onEdit?.(tache)}>
        <div className={cx('text-[15px] text-slate-900', tache.faite && 'text-slate-400 line-through')}>{tache.titre}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
          {!tache.faite && (
            <span className={cx('inline-flex items-center gap-1', dueClass(tache.echeance))}>
              <IconCalendar className="size-3.5" />
              {formatDay(tache.echeance)} · {relativeDay(tache.echeance)}
            </span>
          )}
          {tache.faite && tache.faiteLe && (
            <span className="text-slate-400">
              faite le {formatDay(tache.faiteLe)}
              {tache.faitePar && ` par ${memberName(tache.faitePar)}`}
            </span>
          )}
        </div>
      </button>
      {asso && (
        <Link to={`/associations/${asso.id}`} className="hidden max-w-48 truncate text-sm font-medium text-brand-700 hover:underline sm:block">
          {asso.nom}
        </Link>
      )}
      {reunion && (
        <Link to={`/reunions/${reunion.id}`} className="hidden max-w-48 truncate text-sm font-medium text-slate-500 hover:underline sm:block">
          🗓️ {reunion.titre}
        </Link>
      )}
      {tache.assigneId && <Avatar name={memberName(tache.assigneId)} id={tache.assigneId} size="sm" />}
    </div>
  );
}

/** Variante mobile : le nom de l'association au-dessus. */
export function TaskRowWithAsso({ tache, onEdit }: { tache: Tache; onEdit?: (t: Tache) => void }) {
  const { data } = useCrm();
  const asso = data.associations.find((a) => a.id === tache.associationId);
  const reunion = !asso && tache.reunionId ? data.reunions.find((r) => r.id === tache.reunionId) : undefined;
  return (
    <div>
      {asso && (
        <Link to={`/associations/${asso.id}`} className="block truncate px-3 pt-2 text-xs font-semibold text-brand-700 sm:hidden">
          {asso.nom}
        </Link>
      )}
      {reunion && (
        <Link to={`/reunions/${reunion.id}`} className="block truncate px-3 pt-2 text-xs font-semibold text-slate-500 sm:hidden">
          🗓️ {reunion.titre}
        </Link>
      )}
      <TaskRow tache={tache} onEdit={onEdit} />
    </div>
  );
}

export function EchangeItem({ echange, showAsso = false, onEdit }: { echange: Echange; showAsso?: boolean; onEdit?: (e: Echange) => void }) {
  const { data, memberName } = useCrm();
  const contact = echange.contactId ? data.contacts.find((c) => c.id === echange.contactId) : undefined;
  const asso = showAsso ? data.associations.find((a) => a.id === echange.associationId) : undefined;
  return (
    <div className="flex gap-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-base">{TYPE_ECHANGE_ICONE[echange.type]}</div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
          {asso && (
            <Link to={`/associations/${asso.id}`} className="font-semibold text-slate-900 hover:underline">
              {asso.nom}
            </Link>
          )}
          <span className="font-medium text-slate-700">
            {TYPE_ECHANGE_LABEL[echange.type]}
            {echange.sens === 'entrant' && ' (entrant)'}
          </span>
          {contact && <span className="text-slate-600">avec {contact.nom}</span>}
          <span className="text-slate-400">·</span>
          <span className="text-slate-500">{formatDateTime(echange.date)}</span>
          {echange.auteurId && <span className="text-slate-500">par {memberName(echange.auteurId)}</span>}
          {echange.ressenti && <span className="text-slate-500">{RESSENTI_LABEL[echange.ressenti].split(' ')[0]}</span>}
        </div>
        <p className="mt-1 text-[15px] whitespace-pre-wrap text-slate-800">{echange.resume}</p>
        {!!echange.liens?.length && (
          <ul className="mt-1 space-y-0.5">
            {echange.liens.map((l) => (
              <li key={l}>
                <a href={toUrl(l)} target="_blank" rel="noreferrer" className="text-sm break-all text-brand-700 underline">
                  {l}
                </a>
              </li>
            ))}
          </ul>
        )}
        {onEdit && (
          <button type="button" onClick={() => onEdit(echange)} className="mt-1 text-xs font-medium text-slate-500 hover:text-slate-800">
            Modifier
          </button>
        )}
      </div>
    </div>
  );
}

/** Carte d'association : liste mobile et pipeline. */
export function AssoCard({ asso, showEtape = true, compact = false }: { asso: Association; showEtape?: boolean; compact?: boolean }) {
  const { idx, memberName } = useCrm();
  const last = idx.dernierEchange.get(asso.id);
  const next = idx.tachesOuvertes.get(asso.id)?.[0];
  return (
    <Link to={`/associations/${asso.id}`} className="block rounded-xl bg-white p-3 shadow-card ring-1 ring-slate-900/5 transition hover:ring-brand-500/40">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
            <span className="truncate">{asso.nom}</span>
            {asso.nePasContacter && <IconBan className="size-4 shrink-0 text-rose-500" aria-label="Ne pas contacter" />}
          </div>
          <div className="truncate text-sm text-slate-500">{[asso.ville, asso.secteur].filter(Boolean).join(' · ') || '—'}</div>
        </div>
        {asso.responsableId && <Avatar name={memberName(asso.responsableId)} id={asso.responsableId} size="sm" />}
      </div>
      <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500', compact ? 'mt-1.5' : 'mt-2')}>
        {showEtape && <EtapeBadge etape={asso.etape} />}
        <span>{last ? `Dernier échange ${relativeDay(last)}` : 'Aucun échange'}</span>
        {next && (
          <span className={cx('inline-flex items-center gap-1', dueClass(next.echeance))}>
            <IconCalendar className="size-3.5" />
            {relativeDay(next.echeance)}
          </span>
        )}
      </div>
    </Link>
  );
}
