import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Reunion, Tache } from '../data/schema';
import { createReunion, deleteReunion, linkReunion, unlinkReunion, updateReunion } from '../domain/actions';
import { byEcheance } from '../domain/crm';
import { formatDay, formatLongDay, parseDay, toDay } from '../lib/dates';
import { useCrm } from '../store/CrmContext';
import { Avatar, Button, Card, EmptyState, Field, PageHeader, SectionTitle, buttonClass, cx } from '../components/ui';
import { AssociationSelect, TacheModal } from '../components/forms';
import { TaskRow } from '../components/items';
import { IconPlus } from '../components/Icons';

const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

export function ReunionsPage() {
  const { data, me, commit } = useCrm();
  const navigate = useNavigate();
  const list = [...data.reunions].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  function create() {
    const today = toDay();
    const { id, ops } = createReunion(
      { date: today, titre: `Point d’équipe du ${shortDate.format(new Date())}`, participants: data.team.map((m) => m.id) },
      me?.id,
    );
    commit(ops);
    navigate(`/reunions/${id}?edition=1`);
  }

  return (
    <>
      <PageHeader
        title="Réunions"
        subtitle="Points d’équipe : notes, décisions et actions. Les actions apparaissent dans les relances de chacun."
        actions={
          <Button variant="primary" onClick={create}>
            <IconPlus className="size-4" /> Réunion
          </Button>
        }
      />
      {!list.length ? (
        <EmptyState title="Aucune réunion" action={<Button variant="primary" onClick={create}>Préparer le prochain point</Button>}>
          Prenez des notes pendant vos points : ce qui a été décidé, et qui fait quoi.
        </EmptyState>
      ) : (
        <Card className="divide-y divide-slate-100 lg:max-w-3xl">
          {list.map((r) => {
            const actions = data.taches.filter((t) => t.reunionId === r.id);
            const open = actions.filter((t) => !t.faite).length;
            return (
              <Link key={r.id} to={`/reunions/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                <div className="w-14 shrink-0 text-center">
                  <div className="text-xs font-medium text-slate-500 uppercase">{shortDate.format(parseDay(r.date)).split(' ')[1]}</div>
                  <div className="text-xl font-bold text-slate-900">{Number(r.date.slice(8, 10))}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-900">{r.titre}</div>
                  <div className="truncate text-sm text-slate-500">
                    {[
                      r.decisions && `${r.decisions.split('\n').filter((l) => l.trim()).length} décision(s)`,
                      actions.length && `${actions.length} action(s)${open ? `, ${open} en cours` : ''}`,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Pas encore de notes'}
                  </div>
                </div>
                <div className="flex -space-x-1.5">
                  {r.participants.map((id) => (
                    <Avatar key={id} name={data.team.find((m) => m.id === id)?.nom ?? '?'} id={id} size="sm" />
                  ))}
                </div>
              </Link>
            );
          })}
        </Card>
      )}
    </>
  );
}

export function ReunionPage() {
  const { id = '' } = useParams();
  const { data, commit } = useCrm();
  const navigate = useNavigate();
  const reunion = data.reunions.find((r) => r.id === id);
  const [params] = useSearchParams();
  const [editing, setEditing] = useState(() => params.has('edition'));
  const [modal, setModal] = useState<{ existing?: Tache } | null>(null);
  const [assoToAdd, setAssoToAdd] = useState('');

  if (!reunion)
    return (
      <EmptyState title="Réunion introuvable" action={<Link to="/reunions" className={buttonClass()}>Retour aux réunions</Link>}>
        Elle a peut-être été supprimée.
      </EmptyState>
    );

  const actions = data.taches.filter((t) => t.reunionId === reunion.id).sort((a, b) => Number(!!a.faite) - Number(!!b.faite) || byEcheance(a, b));
  const assos = (reunion.associationIds ?? []).map((aid) => data.associations.find((a) => a.id === aid)).filter((a) => !!a);
  const decisions = (reunion.decisions ?? '').split('\n').filter((l) => l.trim());

  return (
    <>
      <PageHeader
        back="/reunions"
        title={reunion.titre}
        subtitle={<span className="first-letter:uppercase">{formatLongDay(reunion.date)}</span>}
        actions={
          <Button variant={editing ? 'primary' : 'secondary'} onClick={() => setEditing(!editing)}>
            {editing ? 'Terminer' : 'Modifier'}
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="space-y-6">
          {editing ? (
            <ReunionEditor reunion={reunion} />
          ) : (
            <>
              <section>
                <SectionTitle>Notes</SectionTitle>
                <Card className="p-4">
                  {reunion.notes ? <p className="text-[15px] whitespace-pre-wrap text-slate-800">{reunion.notes}</p> : <p className="text-sm text-slate-500">Pas de notes. « Modifier » pour en ajouter.</p>}
                </Card>
              </section>
              <section>
                <SectionTitle count={decisions.length}>Décisions</SectionTitle>
                {decisions.length ? (
                  <Card className="p-4">
                    <ul className="space-y-1.5">
                      {decisions.map((d, i) => (
                        <li key={i} className="flex gap-2 text-[15px] text-slate-800">
                          <span className="text-brand-600">✔</span>
                          {d.replace(/^[-•*]\s*/, '')}
                        </li>
                      ))}
                    </ul>
                  </Card>
                ) : (
                  <p className="text-sm text-slate-500">Aucune décision notée.</p>
                )}
              </section>
            </>
          )}
        </div>

        <div className="space-y-6">
          <section>
            <SectionTitle
              count={actions.length}
              action={
                <Button size="sm" variant="ghost" onClick={() => setModal({})}>
                  <IconPlus className="size-4" /> Action
                </Button>
              }
            >
              Qui fait quoi
            </SectionTitle>
            {actions.length ? (
              <Card className="divide-y divide-slate-100">
                {actions.map((t) => (
                  <div key={t.id}>
                    {t.associationId && (
                      <Link to={`/associations/${t.associationId}`} className="block truncate px-3 pt-2 text-xs font-semibold text-brand-700">
                        {data.associations.find((a) => a.id === t.associationId)?.nom}
                      </Link>
                    )}
                    <TaskRow tache={t} showAsso={false} onEdit={(x) => setModal({ existing: x })} />
                  </div>
                ))}
              </Card>
            ) : (
              <p className="text-sm text-slate-500">Aucune action. Chaque action a un responsable et une échéance, et apparaît dans ses relances.</p>
            )}
          </section>

          <section>
            <SectionTitle count={assos.length}>Associations évoquées</SectionTitle>
            <div className="flex flex-wrap gap-1.5">
              {assos.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-white py-1 pr-1 pl-3 text-sm shadow-card ring-1 ring-slate-900/5">
                  <Link to={`/associations/${a.id}`} className="font-medium text-slate-800 hover:underline">
                    {a.nom}
                  </Link>
                  <button type="button" className="rounded-full px-1.5 text-slate-400 hover:text-rose-600" aria-label={`Retirer ${a.nom}`} onClick={() => commit(unlinkReunion(reunion.id, a.id))}>
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <AssociationSelect value={assoToAdd} onChange={setAssoToAdd} optional exclude={reunion.associationIds} />
              <Button
                disabled={!assoToAdd}
                onClick={() => {
                  commit(linkReunion(reunion.id, assoToAdd));
                  setAssoToAdd('');
                }}
              >
                Ajouter
              </Button>
            </div>
          </section>

          <section>
            <SectionTitle>Participants</SectionTitle>
            <div className="flex flex-wrap gap-1.5">
              {data.team.map((m) => {
                const on = reunion.participants.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => commit(updateReunion(reunion, { participants: on ? reunion.participants.filter((p) => p !== m.id) : [...reunion.participants, m.id] }))}
                    className={cx('inline-flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm font-medium ring-1', on ? 'bg-brand-50 text-brand-700 ring-brand-500/40' : 'bg-white text-slate-400 ring-slate-200')}
                  >
                    <Avatar name={m.nom} id={m.id} size="sm" />
                    {m.nom}
                  </button>
                );
              })}
            </div>
          </section>

          <div className="pt-2">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (confirm(`Supprimer « ${reunion.titre} » et ses ${actions.length} action(s) ?`)) {
                  commit(deleteReunion(data, reunion));
                  navigate('/reunions', { replace: true });
                }
              }}
            >
              Supprimer la réunion
            </Button>
            <p className="mt-2 text-xs text-slate-400">Créée le {formatDay(reunion.createdAt.slice(0, 10))}</p>
          </div>
        </div>
      </div>

      <TacheModal open={!!modal} onClose={() => setModal(null)} reunionId={reunion.id} existing={modal?.existing} />
    </>
  );
}

/**
 * Édition des textes. Enregistrement automatique 1,5 s après la frappe : on
 * peut prendre des notes en direct sans perdre de contenu.
 */
function ReunionEditor({ reunion }: { reunion: Reunion }) {
  const { commit } = useCrm();
  const [titre, setTitre] = useState(reunion.titre);
  const [date, setDate] = useState(reunion.date);
  const [notes, setNotes] = useState(reunion.notes ?? '');
  const [decisions, setDecisions] = useState(reunion.decisions ?? '');
  const [saved, setSaved] = useState(true);
  /** Modifications pas encore enregistrées : envoyées aussi si on quitte l'édition avant le délai. */
  const pending = useRef<Partial<Reunion> | null>(null);

  useEffect(() => {
    const changes: Partial<Reunion> = {};
    if (titre.trim() && titre !== reunion.titre) changes.titre = titre.trim();
    if (date && date !== reunion.date) changes.date = date;
    if (notes !== (reunion.notes ?? '')) changes.notes = notes || undefined;
    if (decisions !== (reunion.decisions ?? '')) changes.decisions = decisions || undefined;
    if (!Object.keys(changes).length) {
      pending.current = null;
      return setSaved(true);
    }
    pending.current = changes;
    setSaved(false);
    const t = setTimeout(() => {
      commit(updateReunion(reunion, changes));
      pending.current = null;
      setSaved(true);
    }, 1500);
    return () => clearTimeout(t);
    // `reunion` change après chaque enregistrement : ne pas relancer l'effet pour ça.
  }, [titre, date, notes, decisions]);

  useEffect(
    () => () => {
      if (pending.current) commit(updateReunion(reunion, pending.current));
    },
    [],
  );

  return (
    <Card className="space-y-4 p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field label="Titre">
          <input className="field" value={titre} onChange={(e) => setTitre(e.target.value)} />
        </Field>
        <Field label="Date">
          <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <Field label="Notes">
        <textarea className="field min-h-56" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ce qui s’est dit : point sur le pipeline, retours des démos, prochain forum…" autoFocus />
      </Field>
      <Field label="Décisions (une par ligne)">
        <textarea className="field min-h-24" value={decisions} onChange={(e) => setDecisions(e.target.value)} placeholder={'On cible les clubs sportifs en janvier\nTarif associations < 50 adhérents : gratuit'} />
      </Field>
      <p className="text-xs text-slate-400">{saved ? 'Enregistré automatiquement' : 'Enregistrement…'}</p>
    </Card>
  );
}
