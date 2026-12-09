import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ETAPES, ETAPE_LABEL, ETAPES_ACTIVES, type Tache } from '../data/schema';
import { bucketTasks, countByEtape, estSilencieuse, filtersToParams, defaultFilters } from '../domain/crm';
import { formatLongDay, toDay } from '../lib/dates';
import { useCrm } from '../store/CrmContext';
import { Button, Card, EmptyState, ETAPE_STYLE, PageHeader, SectionTitle, cx } from '../components/ui';
import { AssoCard, EchangeItem, TaskRowWithAsso } from '../components/items';
import { EchangeModal, TacheModal } from '../components/forms';
import { IconPlus } from '../components/Icons';
import { ActivityRow } from '../components/v2';
import { activityTime } from '../domain/activity';
import { addDays } from '../lib/dates';

const SILENCE_JOURS = 21;

export function HomePage() {
  const { data, idx, me, activity, lastSeen } = useCrm();
  const [scope, setScope] = useState<'moi' | 'equipe'>('moi');
  const [echangeOpen, setEchangeOpen] = useState(false);
  const [editTache, setEditTache] = useState<Tache>();
  const today = toDay();

  const tasks = useMemo(() => data.taches.filter((t) => scope === 'equipe' || t.assigneId === me?.id), [data.taches, scope, me]);
  const b = bucketTasks(tasks, today);
  const urgent = [...b.enRetard, ...b.aujourdhui];
  const counts = countByEtape(data.associations);
  const silencieuses = data.associations
    .filter((a) => (scope === 'equipe' || a.responsableId === me?.id) && estSilencieuse(a, idx, SILENCE_JOURS, today))
    .filter((a) => !idx.tachesOuvertes.get(a.id)?.length)
    .slice(0, 6);
  const depuis = addDays(today, -14);
  const pourMoi = activity.filter((a) => me && a.auteurId !== me.id && a.pour?.includes(me.id) && a.date.slice(0, 10) >= depuis).slice(0, 5);
  const recent = useMemo(() => [...data.echanges].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 8), [data.echanges]);

  return (
    <>
      <PageHeader
        title={`Bonjour ${me?.nom ?? ''}`}
        subtitle={<span className="first-letter:uppercase">{formatLongDay(today)}</span>}
        actions={
          <Button variant="primary" onClick={() => setEchangeOpen(true)} disabled={!data.associations.length}>
            <IconPlus className="size-4" /> Noter un échange
          </Button>
        }
      />

      {!data.associations.length ? (
        <EmptyState
          title="Aucune association pour l’instant"
          action={
            <Link to="/associations/nouvelle">
              <Button variant="primary">
                <IconPlus className="size-4" /> Ajouter la première
              </Button>
            </Link>
          }
        >
          Ajoute les associations que vous prospectez, puis notez chaque échange avec elles. Tout est partagé avec l’équipe.
        </EmptyState>
      ) : (
        <>
          {/* Compteurs par étape */}
          <div className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0 lg:grid-cols-7">
            {ETAPES.map((e) => (
              <Link
                key={e}
                to={`/associations?${filtersToParams({ ...defaultFilters, etapes: [e] })}`}
                className="min-w-28 shrink-0 rounded-xl bg-white px-3 py-2.5 shadow-card ring-1 ring-slate-900/5 hover:ring-brand-500/40"
              >
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <span className={cx('size-2 rounded-full', ETAPE_STYLE[e].dot)} />
                  {ETAPE_LABEL[e]}
                </div>
                <div className="mt-0.5 text-2xl font-bold text-slate-900 tabular-nums">{counts[e]}</div>
              </Link>
            ))}
          </div>

          <div className="mb-4 inline-flex rounded-lg bg-slate-200/70 p-0.5 text-sm font-medium">
            {(['moi', 'equipe'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScope(s)}
                className={cx('rounded-md px-3 py-1.5', scope === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600')}
              >
                {s === 'moi' ? 'Mes relances' : 'Toute l’équipe'}
              </button>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section>
              {pourMoi.length > 0 && (
                <div className="mb-6">
                  <SectionTitle action={<Link to="/activite" className="text-sm font-medium text-brand-700 hover:underline">Activité</Link>}>Pour toi</SectionTitle>
                  <Card className="divide-y divide-slate-100 overflow-hidden">
                    {pourMoi.map((a) => (
                      <ActivityRow key={a.id} a={a} isNew={!!lastSeen && activityTime(a) > lastSeen} />
                    ))}
                  </Card>
                </div>
              )}
              <SectionTitle count={urgent.length} action={<Link to="/relances" className="text-sm font-medium text-brand-700 hover:underline">Tout voir</Link>}>
                À faire aujourd’hui
              </SectionTitle>
              {urgent.length ? (
                <Card className="divide-y divide-slate-100">
                  {urgent.map((t) => (
                    <TaskRowWithAsso key={t.id} tache={t} onEdit={setEditTache} />
                  ))}
                </Card>
              ) : (
                <EmptyState title="Rien d’urgent 🎉">{b.semaine.length ? `${b.semaine.length} relance(s) prévue(s) cette semaine.` : 'Aucune relance en retard.'}</EmptyState>
              )}

              {b.semaine.length > 0 && (
                <div className="mt-6">
                  <SectionTitle count={b.semaine.length}>Cette semaine</SectionTitle>
                  <Card className="divide-y divide-slate-100">
                    {b.semaine.map((t) => (
                      <TaskRowWithAsso key={t.id} tache={t} onEdit={setEditTache} />
                    ))}
                  </Card>
                </div>
              )}

              {silencieuses.length > 0 && (
                <div className="mt-6">
                  <SectionTitle
                    action={
                      <Link to={`/associations?${filtersToParams({ ...defaultFilters, silencieuses: SILENCE_JOURS, sort: 'dernierEchange' })}`} className="text-sm font-medium text-brand-700 hover:underline">
                        Tout voir
                      </Link>
                    }
                  >
                    Sans nouvelles depuis {SILENCE_JOURS} j
                  </SectionTitle>
                  <p className="-mt-1 mb-2 text-sm text-slate-500">
                    En cours ({ETAPES_ACTIVES.map((e) => ETAPE_LABEL[e]).join(', ')}) et sans relance prévue.
                  </p>
                  <div className="grid gap-2">
                    {silencieuses.map((a) => (
                      <AssoCard key={a.id} asso={a} compact />
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section>
              <SectionTitle>Derniers échanges de l’équipe</SectionTitle>
              {recent.length ? (
                <Card className="space-y-4 p-4">
                  {recent.map((e) => (
                    <EchangeItem key={e.id} echange={e} showAsso />
                  ))}
                </Card>
              ) : (
                <EmptyState title="Aucun échange noté">Utilise « Noter un échange » après chaque appel, email ou rendez-vous.</EmptyState>
              )}
            </section>
          </div>
        </>
      )}

      <EchangeModal open={echangeOpen} onClose={() => setEchangeOpen(false)} />
      <TacheModal open={!!editTache} existing={editTache} onClose={() => setEditTache(undefined)} />
    </>
  );
}
