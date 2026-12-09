import { useMemo, useState } from 'react';
import type { Tache } from '../data/schema';
import { bucketTasks } from '../domain/crm';
import { useCrm } from '../store/CrmContext';
import { Button, Card, EmptyState, PageHeader, SectionTitle } from '../components/ui';
import { TaskRowWithAsso } from '../components/items';
import { TacheModal } from '../components/forms';
import { IconPlus } from '../components/Icons';

export function TasksPage() {
  const { data, me } = useCrm();
  const [who, setWho] = useState<string>(me?.id ?? '');
  const [modal, setModal] = useState<{ existing?: Tache } | null>(null);
  const [showDone, setShowDone] = useState(false);

  const mine = useMemo(() => data.taches.filter((t) => !who || (who === 'aucun' ? !t.assigneId : t.assigneId === who)), [data.taches, who]);
  const b = bucketTasks(mine);
  const faites = mine.filter((t) => t.faite).sort((x, y) => (y.faiteLe ?? '').localeCompare(x.faiteLe ?? '')).slice(0, 30);
  const groups: [string, Tache[], string?][] = [
    ['En retard', b.enRetard, 'text-rose-600'],
    ['Aujourd’hui', b.aujourdhui, 'text-amber-700'],
    ['7 prochains jours', b.semaine],
    ['Plus tard', b.plusTard],
  ];
  const total = groups.reduce((n, [, l]) => n + l.length, 0);

  return (
    <>
      <PageHeader
        title="Relances"
        subtitle={`${total} à faire`}
        actions={
          <>
            <select className="field w-auto" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Pour qui">
              {data.team.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === me?.id ? `Les miennes` : m.nom}
                </option>
              ))}
              <option value="">Toute l’équipe</option>
              <option value="aucun">Non attribuées</option>
            </select>
            <Button variant="primary" onClick={() => setModal({})} disabled={!data.associations.length}>
              <IconPlus className="size-4" /> Relance
            </Button>
          </>
        }
      />

      {total === 0 && <EmptyState title="Aucune relance à faire">Programme une relance depuis une fiche, ou en notant un échange.</EmptyState>}

      <div className="space-y-6 lg:max-w-3xl">
        {groups
          .filter(([, list]) => list.length)
          .map(([title, list, cls]) => (
            <section key={title}>
              <SectionTitle count={list.length}>
                <span className={cls}>{title}</span>
              </SectionTitle>
              <Card className="divide-y divide-slate-100">
                {list.map((t) => (
                  <TaskRowWithAsso key={t.id} tache={t} onEdit={(x) => setModal({ existing: x })} />
                ))}
              </Card>
            </section>
          ))}

        {faites.length > 0 && (
          <section>
            <button type="button" className="text-sm font-medium text-slate-500 hover:text-slate-800" onClick={() => setShowDone(!showDone)}>
              {showDone ? 'Masquer les relances faites' : 'Voir les dernières relances faites'}
            </button>
            {showDone && (
              <Card className="mt-2 divide-y divide-slate-100">
                {faites.map((t) => (
                  <TaskRowWithAsso key={t.id} tache={t} onEdit={(x) => setModal({ existing: x })} />
                ))}
              </Card>
            )}
          </section>
        )}
      </div>

      <TacheModal open={!!modal} onClose={() => setModal(null)} existing={modal?.existing} />
    </>
  );
}
