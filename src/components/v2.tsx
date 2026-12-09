import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  MODULES_ERP,
  STATUTS_RETOUR,
  STATUT_RETOUR_LABEL,
  TYPES_RETOUR,
  TYPE_RETOUR_LABEL,
  type Retour,
  type StatutRetour,
  type TypeRetour,
} from '../data/schema';
import { deleteCommentaire, deleteRetour, linkRetour, saveCommentaire, saveEchange, saveRetour, unlinkRetour } from '../domain/actions';
import { fillTemplate, mailtoHref, splitMentions, templateVars } from '../domain/templates';
import type { Activity } from '../domain/activity';
import { formatDateTime, relativeDay, toLocalDateTime } from '../lib/dates';
import { useCrm } from '../store/CrmContext';
import { Avatar, Banner, Button, Checkbox, Field, Modal, cx } from './ui';
import { IconCopy, IconMail, IconSend } from './Icons';

// ------------------------------------------------------------- mentions

export function MentionText({ texte, className }: { texte: string; className?: string }) {
  const { data, me } = useCrm();
  return (
    <p className={cx('whitespace-pre-wrap', className)}>
      {splitMentions(texte, data.team).map((part, i) =>
        part.memberId ? (
          <span key={i} className={cx('rounded px-0.5 font-medium', part.memberId === me?.id ? 'bg-amber-100 text-amber-900' : 'bg-brand-50 text-brand-700')}>
            {part.text}
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </p>
  );
}

// ------------------------------------------------------------- discussion interne

export function Discussion({ associationId }: { associationId: string }) {
  const { data, idx, me, commit, memberName } = useCrm();
  const [texte, setTexte] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const list = idx.commentaires.get(associationId) ?? [];
  const others = data.team.filter((m) => m.id !== me?.id);

  function mention(nom: string) {
    const el = ref.current;
    const insert = `@${nom} `;
    const pos = el?.selectionStart ?? texte.length;
    const before = texte.slice(0, pos);
    const sep = before && !/\s$/.test(before) ? ' ' : '';
    setTexte(before + sep + insert + texte.slice(pos));
    requestAnimationFrame(() => {
      el?.focus();
      const caret = (before + sep + insert).length;
      el?.setSelectionRange(caret, caret);
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!texte.trim()) return;
    commit(saveCommentaire(data, associationId, texte.trim(), me?.id));
    setTexte('');
  }

  return (
    <div>
      {list.length > 0 ? (
        <ul className="mb-4 space-y-4">
          {list.map((c) => (
            <li key={c.id} className="flex gap-3">
              <Avatar name={memberName(c.auteurId)} id={c.auteurId} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="font-semibold text-slate-800">{memberName(c.auteurId)}</span>
                  <span className="text-slate-400" title={formatDateTime(c.createdAt.slice(0, 16))}>
                    {relativeDay(c.createdAt.slice(0, 10))}
                  </span>
                  {c.auteurId === me?.id && (
                    <button
                      type="button"
                      className="ml-auto text-xs text-slate-400 hover:text-rose-600"
                      onClick={() => {
                        if (confirm('Supprimer ce message ?')) commit(deleteCommentaire(c));
                      }}
                    >
                      Supprimer
                    </button>
                  )}
                </div>
                <MentionText texte={c.texte} className="mt-0.5 text-[15px] text-slate-800" />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-3 text-sm text-slate-500">
          Notes internes à l’équipe, jamais visibles de l’association : questions, consignes, « qui s’en occupe ? ». Mentionne un collègue avec @ pour le prévenir.
        </p>
      )}
      <form onSubmit={submit} className="space-y-2">
        <textarea
          ref={ref}
          className="field min-h-20"
          placeholder={others[0] ? `Écrire à l’équipe… (ex. « @${others[0].nom} tu la connais ? »)` : 'Écrire à l’équipe…'}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e);
          }}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          {others.map((m) => (
            <button key={m.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => mention(m.nom)} className="rounded-full bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-600 hover:bg-slate-200">
              @{m.nom}
            </button>
          ))}
          <Button type="submit" size="sm" variant="primary" className="ml-auto" disabled={!texte.trim()}>
            <IconSend className="size-4" /> Envoyer
          </Button>
        </div>
      </form>
    </div>
  );
}

// ------------------------------------------------------------- modèles d'emails

export function TemplateModal({ open, onClose, associationId, contactId }: { open: boolean; onClose: () => void; associationId: string; contactId?: string }) {
  return (
    <Modal open={open} onClose={onClose} title="Écrire avec un modèle">
      {open && <TemplateForm associationId={associationId} contactId={contactId} onDone={onClose} />}
    </Modal>
  );
}

function TemplateForm({ associationId, contactId, onDone }: { associationId: string; contactId?: string; onDone: () => void }) {
  const { data, me, commit } = useCrm();
  const asso = data.associations.find((a) => a.id === associationId);
  const contact = data.contacts.find((c) => c.id === contactId);
  const email = contact?.email ?? asso?.email ?? '';
  const [modeleId, setModeleId] = useState(data.modeles[0]?.id ?? '');
  const modele = data.modeles.find((m) => m.id === modeleId);
  const vars = templateVars(asso, contact, me);
  const [sujet, setSujet] = useState(() => (modele ? fillTemplate(modele.sujet, vars) : ''));
  const [corps, setCorps] = useState(() => (modele ? fillTemplate(modele.corps, vars) : ''));
  const [noter, setNoter] = useState(true);
  const [copied, setCopied] = useState(false);
  const [done, setDone] = useState(false);

  function choose(id: string) {
    setModeleId(id);
    const m = data.modeles.find((x) => x.id === id);
    if (m) {
      setSujet(fillTemplate(m.sujet, vars));
      setCorps(fillTemplate(m.corps, vars));
    }
  }

  /** Une seule fois par fenêtre, même si on copie puis on ouvre la messagerie. */
  function log() {
    if (!noter || done || !asso) return;
    setDone(true);
    commit(
      saveEchange(
        data,
        {
          associationId,
          contactId,
          date: toLocalDateTime(),
          type: 'email',
          sens: 'sortant',
          auteurId: me?.id,
          resume: `Email « ${modele?.nom ?? sujet} » envoyé.\nObjet : ${sujet}`,
          nouvelleEtape: asso.etape === 'a_contacter' ? 'contacte' : undefined,
        },
        me?.id,
      ),
    );
  }

  if (!data.modeles.length)
    return (
      <p className="text-sm text-slate-600">
        Aucun modèle pour l’instant.{' '}
        <Link to="/modeles" className="font-medium text-brand-700 underline" onClick={onDone}>
          Créer un modèle
        </Link>
      </p>
    );

  return (
    <div className="space-y-4">
      {(contact?.nePasContacter || asso?.nePasContacter) && <Banner tone="error">Opposition RGPD : cette personne ou cette association ne veut plus être sollicitée.</Banner>}
      <Field label="Modèle">
        <select className="field" value={modeleId} onChange={(e) => choose(e.target.value)}>
          {data.modeles.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nom}
            </option>
          ))}
        </select>
      </Field>
      <Field label="À">
        <input className="field bg-slate-50" value={email || 'Pas d’email pour ce contact'} readOnly />
      </Field>
      <Field label="Objet">
        <input className="field" value={sujet} onChange={(e) => setSujet(e.target.value)} />
      </Field>
      <Field label="Message" hint="Tu peux retoucher le texte avant de l’envoyer.">
        <textarea className="field min-h-56" value={corps} onChange={(e) => setCorps(e.target.value)} />
      </Field>
      <Checkbox checked={noter} onChange={setNoter}>
        Noter l’envoi dans le journal des échanges{asso?.etape === 'a_contacter' ? ' (et passer en « Contacté »)' : ''}
      </Checkbox>
      {done && <Banner>Envoi noté dans le journal.</Banner>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          onClick={() => {
            void navigator.clipboard.writeText(`${sujet}\n\n${corps}`).then(() => {
              setCopied(true);
              log();
            });
          }}
        >
          <IconCopy className="size-4" /> {copied ? 'Copié ✓' : 'Copier'}
        </Button>
        {email && (
          <a href={mailtoHref(email, sujet, corps)} onClick={log} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 text-[15px] font-medium text-white shadow-sm hover:bg-brand-700">
            <IconMail className="size-4" /> Ouvrir dans ma messagerie
          </a>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------- retours produit

export const TYPE_RETOUR_STYLE: Record<TypeRetour, string> = {
  besoin: 'bg-sky-50 text-sky-700 ring-sky-200',
  objection: 'bg-rose-50 text-rose-700 ring-rose-200',
  idee: 'bg-amber-50 text-amber-800 ring-amber-200',
  bug: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export const STATUT_RETOUR_STYLE: Record<StatutRetour, string> = {
  nouveau: 'text-slate-600',
  prevu: 'text-indigo-700',
  fait: 'text-emerald-700',
  ecarte: 'text-slate-400 line-through',
};

export function RetourBadge({ type }: { type: TypeRetour }) {
  return <span className={cx('inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1', TYPE_RETOUR_STYLE[type])}>{TYPE_RETOUR_LABEL[type]}</span>;
}

export function RetourModal({ open, onClose, existing, associationId }: { open: boolean; onClose: () => void; existing?: Retour; associationId?: string }) {
  return (
    <Modal open={open} onClose={onClose} title={existing ? 'Retour produit' : 'Nouveau retour produit'}>
      {open && <RetourForm existing={existing} associationId={associationId} onDone={onClose} />}
    </Modal>
  );
}

function RetourForm({ existing, associationId, onDone }: { existing?: Retour; associationId?: string; onDone: () => void }) {
  const { data, me, commit } = useCrm();
  const [mode, setMode] = useState<'nouveau' | 'existant'>('nouveau');
  const [type, setType] = useState<TypeRetour>(existing?.type ?? 'besoin');
  const [titre, setTitre] = useState(existing?.titre ?? '');
  const [details, setDetails] = useState(existing?.details ?? '');
  const [module, setModule] = useState(existing?.module ?? '');
  const [importance, setImportance] = useState<number>(existing?.importance ?? 2);
  const [statut, setStatut] = useState<StatutRetour>(existing?.statut ?? 'nouveau');
  const [linkId, setLinkId] = useState('');
  const [addAsso, setAddAsso] = useState('');

  const linkable = useMemo(
    () => data.retours.filter((r) => associationId && !r.associationIds.includes(associationId) && r.statut !== 'ecarte').sort((a, b) => b.associationIds.length - a.associationIds.length),
    [data.retours, associationId],
  );
  const assos = existing ? existing.associationIds.map((id) => data.associations.find((a) => a.id === id)).filter((a) => !!a) : [];

  function submit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'existant') {
      if (linkId && associationId) commit(linkRetour(linkId, associationId));
      return onDone();
    }
    const draft = { type, titre: titre.trim(), details: details.trim() || undefined, module: module || undefined, importance, statut };
    commit(saveRetour({ ...draft, associationIds: associationId ? [associationId] : [] }, me?.id, existing).ops);
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {!existing && associationId && linkable.length > 0 && (
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-sm font-medium">
          {(['nouveau', 'existant'] as const).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={cx('rounded-md px-3 py-1.5', mode === m ? 'bg-white shadow-sm' : 'text-slate-600')}>
              {m === 'nouveau' ? 'Nouveau retour' : 'Ils demandent aussi…'}
            </button>
          ))}
        </div>
      )}

      {mode === 'existant' ? (
        <Field label="Retour déjà noté pour d’autres associations" hint="L’association sera comptée parmi celles qui le demandent.">
          <select className="field" value={linkId} onChange={(e) => setLinkId(e.target.value)} required>
            <option value="" disabled>
              Choisir…
            </option>
            {linkable.map((r) => (
              <option key={r.id} value={r.id}>
                {TYPE_RETOUR_LABEL[r.type]} · {r.titre} ({r.associationIds.length})
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <>
          <Field label="Type" group>
            <div className="flex flex-wrap gap-1.5">
              {TYPES_RETOUR.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={cx('rounded-full px-3 py-1.5 text-sm font-medium ring-1', type === t ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-700 ring-slate-300')}
                >
                  {TYPE_RETOUR_LABEL[t]}
                </button>
              ))}
            </div>
          </Field>
          <Field label="En une phrase">
            <input className="field" value={titre} onChange={(e) => setTitre(e.target.value)} required placeholder="Éditer les reçus fiscaux pour les dons" />
          </Field>
          <Field label="Détails">
            <textarea className="field min-h-20" value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Contexte, citation, outil utilisé aujourd’hui…" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Module">
              <input className="field" list="modules-erp" value={module} onChange={(e) => setModule(e.target.value)} />
              <datalist id="modules-erp">
                {MODULES_ERP.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </Field>
            <Field label="Importance">
              <select className="field" value={importance} onChange={(e) => setImportance(Number(e.target.value))}>
                <option value={1}>Faible</option>
                <option value={2}>Moyenne</option>
                <option value={3}>Bloquante</option>
              </select>
            </Field>
            <Field label="Statut">
              <select className="field" value={statut} onChange={(e) => setStatut(e.target.value as StatutRetour)}>
                {STATUTS_RETOUR.map((s) => (
                  <option key={s} value={s}>
                    {STATUT_RETOUR_LABEL[s]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {existing && (
            <div>
              <div className="mb-1 text-sm font-medium text-slate-700">Demandé par {assos.length} association(s)</div>
              <div className="flex flex-wrap gap-1.5">
                {assos.map((a) => (
                  <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pr-1 pl-2.5 text-sm">
                    <Link to={`/associations/${a.id}`} className="hover:underline" onClick={onDone}>
                      {a.nom}
                    </Link>
                    <button type="button" className="rounded-full px-1 text-slate-400 hover:text-rose-600" aria-label={`Retirer ${a.nom}`} onClick={() => commit(unlinkRetour(existing.id, a.id))}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <select className="field" value={addAsso} onChange={(e) => setAddAsso(e.target.value)} aria-label="Ajouter une association">
                  <option value="">Ajouter une association…</option>
                  {data.associations
                    .filter((a) => !existing.associationIds.includes(a.id))
                    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nom}
                      </option>
                    ))}
                </select>
                <Button
                  disabled={!addAsso}
                  onClick={() => {
                    commit(linkRetour(existing.id, addAsso));
                    setAddAsso('');
                  }}
                >
                  Ajouter
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        {existing ? (
          <Button
            variant="danger"
            onClick={() => {
              if (confirm('Supprimer ce retour produit ?')) {
                commit(deleteRetour(existing));
                onDone();
              }
            }}
          >
            Supprimer
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" disabled={mode === 'existant' ? !linkId : !titre.trim()}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------- fil d'activité

export function ActivityRow({ a, isNew }: { a: Activity; isNew?: boolean }) {
  const { memberName, me } = useCrm();
  const forMe = !!me && a.pour?.includes(me.id);
  return (
    <div className={cx('flex gap-3 px-3 py-2.5', isNew && 'bg-brand-50/60')}>
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm">{a.icon}</div>
      <div className="min-w-0 flex-1 text-sm">
        <div className="text-slate-700">
          <b className="font-semibold text-slate-900">{a.auteurId === me?.id ? 'Toi' : memberName(a.auteurId)}</b> {a.text}{' '}
          {a.nomAssociation &&
            (a.to ? (
              <Link to={a.to} className="font-medium text-brand-700 hover:underline">
                {a.nomAssociation}
              </Link>
            ) : (
              <span className="font-medium">{a.nomAssociation}</span>
            ))}
          {a.apres && ` ${a.apres}`}
          {!a.nomAssociation && a.to && a.extrait && (
            <Link to={a.to} className="font-medium text-brand-700 hover:underline">
              {a.extrait}
            </Link>
          )}
          {forMe && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">pour toi</span>}
        </div>
        {a.extrait && a.nomAssociation && (a.kind === 'commentaire' ? <MentionText texte={a.extrait} className="mt-0.5 text-slate-500" /> : <p className="mt-0.5 line-clamp-2 text-slate-500">{a.extrait}</p>)}
        <div className="mt-0.5 text-xs text-slate-400">
          {relativeDay(a.date.slice(0, 10))} · {new Date(a.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    </div>
  );
}
