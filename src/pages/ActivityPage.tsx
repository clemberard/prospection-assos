import { useEffect, useMemo, useRef, useState } from 'react';
import { activityTime } from '../domain/activity';
import { useCrm } from '../store/CrmContext';
import { Button, Card, EmptyState, PageHeader, SectionTitle, cx } from '../components/ui';
import { ActivityRow } from '../components/v2';
import { formatLongDay, toDay } from '../lib/dates';

const PAGE = 60;

export function ActivityPage() {
  const { activity, data, me, lastSeen, markSeen } = useCrm();
  const [who, setWho] = useState<string>('autres');
  const [kind, setKind] = useState<'tout' | 'pourMoi'>('tout');
  const [limit, setLimit] = useState(PAGE);
  // On garde la date de dernière visite d'avant l'ouverture de la page, pour surligner les nouveautés.
  const seenAtOpen = useRef(lastSeen);
  useEffect(() => {
    markSeen();
    return () => markSeen();
  }, [markSeen]);

  const filtered = useMemo(
    () =>
      activity.filter((a) => {
        if (kind === 'pourMoi' && !(me && a.pour?.includes(me.id))) return false;
        if (who === 'autres') return a.auteurId !== me?.id;
        if (who) return a.auteurId === who;
        return true;
      }),
    [activity, who, kind, me],
  );

  // Regroupement par jour.
  const days = useMemo(() => {
    const groups: { day: string; items: typeof filtered }[] = [];
    for (const a of filtered.slice(0, limit)) {
      const day = toDay(new Date(activityTime(a)));
      const g = groups.at(-1);
      if (g?.day === day) g.items.push(a);
      else groups.push({ day, items: [a] });
    }
    return groups;
  }, [filtered, limit]);

  return (
    <>
      <PageHeader
        title="Activité de l’équipe"
        subtitle="Tout ce qui s’est passé, au fil des modifications."
        actions={
          <>
            <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-sm font-medium">
              {(['tout', 'pourMoi'] as const).map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} className={cx('rounded-md px-3 py-1.5', kind === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600')}>
                  {k === 'tout' ? 'Tout' : 'Pour moi'}
                </button>
              ))}
            </div>
            <select className="field w-auto" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Qui">
              <option value="autres">Mes collègues</option>
              <option value="">Toute l’équipe</option>
              {data.team.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === me?.id ? 'Moi' : m.nom}
                </option>
              ))}
            </select>
          </>
        }
      />
      {!days.length ? (
        <EmptyState title="Rien pour l’instant">{kind === 'pourMoi' ? 'Ce qui te concerne apparaîtra ici : mentions et relances qu’on te confie.' : 'Les actions de l’équipe apparaîtront ici.'}</EmptyState>
      ) : (
        <div className="space-y-6 lg:max-w-3xl">
          {days.map((g) => (
            <section key={g.day}>
              <SectionTitle>
                <span className="normal-case first-letter:uppercase">{g.day === toDay() ? 'Aujourd’hui' : formatLongDay(g.day)}</span>
              </SectionTitle>
              <Card className="divide-y divide-slate-100 overflow-hidden">
                {g.items.map((a) => (
                  <ActivityRow key={a.id} a={a} isNew={a.auteurId !== me?.id && !!seenAtOpen.current && activityTime(a) > seenAtOpen.current} />
                ))}
              </Card>
            </section>
          ))}
          {filtered.length > limit && (
            <Button onClick={() => setLimit(limit + PAGE)} className="w-full">
              Voir plus
            </Button>
          )}
        </div>
      )}
    </>
  );
}
