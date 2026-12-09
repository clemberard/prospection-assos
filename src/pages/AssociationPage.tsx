import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ETAPES, ETAPE_LABEL, MOTIFS_PERTE, PREFERENCE_LABEL, type Contact, type Echange, type Etape, type Tache } from '../data/schema';
import { changeEtape, updateAssociation } from '../domain/actions';
import { telHref, toUrl } from '../domain/crm';
import { formatDateTime, formatDay } from '../lib/dates';
import { useCrm } from '../store/CrmContext';
import { Banner, Button, Card, EmptyState, ETAPE_STYLE, Field, Modal, PageHeader, SectionTitle, buttonClass, cx } from '../components/ui';
import { ContactModal, EchangeModal, TacheModal } from '../components/forms';
import { Discussion, RetourBadge, RetourModal, TemplateModal } from '../components/v2';
import { EchangeItem, TaskRow } from '../components/items';
import { IconBan, IconEdit, IconGlobe, IconMail, IconPhone, IconPlus, IconStar, IconTemplate } from '../components/Icons';
import type { Retour } from '../data/schema';

export function AssociationPage() {
  const { id = '' } = useParams();
  const { data, idx, me, commit, memberName } = useCrm();
  const asso = data.associations.find((a) => a.id === id);

  const [echange, setEchange] = useState<{ existing?: Echange } | null>(null);
  const [tache, setTache] = useState<{ existing?: Tache } | null>(null);
  const [contact, setContact] = useState<{ existing?: Contact } | null>(null);
  const [perdu, setPerdu] = useState(false);
  const [motif, setMotif] = useState<string>(MOTIFS_PERTE[0]);
  const [showDone, setShowDone] = useState(false);
  const [onglet, setOnglet] = useState<'journal' | 'discussion'>('journal');
  const [modele, setModele] = useState<{ contactId?: string } | null>(null);
  const [retour, setRetour] = useState<{ existing?: Retour } | null>(null);

  if (!asso)
    return (
      <EmptyState title="Association introuvable" action={<Link to="/associations" className={buttonClass()}>Retour à la liste</Link>}>
        Elle a peut-être été supprimée par un membre de l’équipe.
      </EmptyState>
    );

  const contacts = idx.contacts.get(asso.id) ?? [];
  const echanges = idx.echanges.get(asso.id) ?? [];
  const ouvertes = idx.tachesOuvertes.get(asso.id) ?? [];
  const faites = data.taches.filter((t) => t.associationId === asso.id && t.faite).sort((a, b) => (b.faiteLe ?? '').localeCompare(a.faiteLe ?? ''));

  const setEtape = (e: Etape) => {
    if (e === asso.etape) return;
    if (e === 'perdu') return setPerdu(true);
    commit(changeEtape(asso, e, me?.id));
  };

  // ------------------------------------------------------------- blocs

  const etapeBar = (
    <div className="mb-5">
      {/* Ordinateur : frise cliquable */}
      <div className="hidden gap-1 sm:flex">
        {ETAPES.map((e) => {
          const current = e === asso.etape;
          return (
            <button
              key={e}
              type="button"
              onClick={() => setEtape(e)}
              className={cx(
                'flex-1 rounded-lg px-2 py-2 text-sm font-medium ring-1 transition',
                current ? cx(ETAPE_STYLE[e].badge, 'ring-2') : 'bg-white text-slate-500 ring-slate-200 hover:bg-slate-50 hover:text-slate-800',
              )}
            >
              <span className={cx('mr-1.5 inline-block size-2 rounded-full', ETAPE_STYLE[e].dot)} />
              {ETAPE_LABEL[e]}
            </button>
          );
        })}
      </div>
      {/* Téléphone : liste déroulante */}
      <label className="flex items-center gap-2 sm:hidden">
        <span className="text-sm font-medium text-slate-600">Étape</span>
        <select className={cx('field', ETAPE_STYLE[asso.etape].badge)} value={asso.etape} onChange={(e) => setEtape(e.target.value as Etape)}>
          {ETAPES.map((e) => (
            <option key={e} value={e}>
              {ETAPE_LABEL[e]}
            </option>
          ))}
        </select>
      </label>
      {asso.etape === 'perdu' && asso.motifPerte && <p className="mt-1.5 text-sm text-rose-700">Motif : {asso.motifPerte}</p>}
    </div>
  );

  const contactsBlock = (
    <section>
      <SectionTitle
        count={contacts.length}
        action={
          <Button size="sm" variant="ghost" onClick={() => setContact({})}>
            <IconPlus className="size-4" /> Contact
          </Button>
        }
      >
        Contacts
      </SectionTitle>
      {contacts.length ? (
        <Card className="divide-y divide-slate-100">
          {contacts.map((c) => (
            <div key={c.id} className="px-3 py-2.5">
              <div className="flex items-start gap-2">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setContact({ existing: c })}>
                  <div className="flex items-center gap-1.5 font-medium text-slate-900">
                    {c.principal && <IconStar className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Contact principal" />}
                    <span className="truncate">{c.nom}</span>
                    {c.nePasContacter && <IconBan className="size-4 shrink-0 text-rose-500" aria-label="Ne pas contacter" />}
                  </div>
                  <div className="text-sm text-slate-500">
                    {[c.role, c.preference && `préfère : ${PREFERENCE_LABEL[c.preference].toLowerCase()}`].filter(Boolean).join(' · ') || '—'}
                  </div>
                </button>
                {!c.nePasContacter && (
                  <div className="flex shrink-0 gap-1">
                    {c.telephone && (
                      <a href={telHref(c.telephone)} className="rounded-lg p-2 text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50" title={c.telephone} aria-label={`Appeler ${c.nom}`}>
                        <IconPhone className="size-4" />
                      </a>
                    )}
                    {c.email && (
                      <>
                        <button
                          type="button"
                          onClick={() => setModele({ contactId: c.id })}
                          className="rounded-lg p-2 text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50"
                          title="Écrire avec un modèle"
                          aria-label={`Écrire à ${c.nom} avec un modèle`}
                        >
                          <IconTemplate className="size-4" />
                        </button>
                        <a href={`mailto:${c.email}`} className="rounded-lg p-2 text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50" title={c.email} aria-label={`Écrire à ${c.nom}`}>
                          <IconMail className="size-4" />
                        </a>
                      </>
                    )}
                  </div>
                )}
              </div>
              {(c.email || c.telephone) && (
                <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-slate-600 select-all">
                  {c.email && <span className="break-all">{c.email}</span>}
                  {c.telephone && <span>{c.telephone}</span>}
                </div>
              )}
              {c.notes && <p className="mt-1 text-sm whitespace-pre-wrap text-slate-500">{c.notes}</p>}
            </div>
          ))}
        </Card>
      ) : (
        <EmptyState title="Aucun contact">Ajoute la ou les personnes avec qui vous échangez.</EmptyState>
      )}
    </section>
  );

  const relancesBlock = (
    <section>
      <SectionTitle
        count={ouvertes.length}
        action={
          <Button size="sm" variant="ghost" onClick={() => setTache({})}>
            <IconPlus className="size-4" /> Relance
          </Button>
        }
      >
        Relances
      </SectionTitle>
      {ouvertes.length ? (
        <Card className="divide-y divide-slate-100">
          {ouvertes.map((t) => (
            <TaskRow key={t.id} tache={t} showAsso={false} onEdit={(x) => setTache({ existing: x })} />
          ))}
        </Card>
      ) : (
        <p className="text-sm text-slate-500">Aucune relance prévue.</p>
      )}
      {faites.length > 0 && (
        <div className="mt-2">
          <button type="button" className="text-sm font-medium text-slate-500 hover:text-slate-800" onClick={() => setShowDone(!showDone)}>
            {showDone ? 'Masquer' : 'Voir'} les {faites.length} relance(s) faite(s)
          </button>
          {showDone && (
            <Card className="mt-2 divide-y divide-slate-100">
              {faites.map((t) => (
                <TaskRow key={t.id} tache={t} showAsso={false} onEdit={(x) => setTache({ existing: x })} />
              ))}
            </Card>
          )}
        </div>
      )}
    </section>
  );

  const commentaires = idx.commentaires.get(asso.id) ?? [];
  const retours = idx.retours.get(asso.id) ?? [];

  const journalBlock = (
    <section>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-sm font-medium" role="tablist">
          {(
            [
              ['journal', 'Échanges', echanges.length],
              ['discussion', 'Discussion interne', commentaires.length],
            ] as const
          ).map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={onglet === key}
              onClick={() => setOnglet(key)}
              className={cx('rounded-md px-3 py-1.5', onglet === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600')}
            >
              {label}
              {n > 0 && <span className="ml-1.5 text-slate-400">{n}</span>}
            </button>
          ))}
        </div>
        {onglet === 'journal' && (
          <Button size="sm" variant="primary" onClick={() => setEchange({})}>
            <IconPlus className="size-4" /> Échange
          </Button>
        )}
      </div>
      {onglet === 'discussion' ? (
        <Card className="p-4">
          <Discussion associationId={asso.id} />
        </Card>
      ) : echanges.length ? (
        <Card className="space-y-5 p-4">
          {echanges.map((e) => (
            <EchangeItem key={e.id} echange={e} onEdit={(x) => setEchange({ existing: x })} />
          ))}
        </Card>
      ) : (
        <EmptyState title="Aucun échange" action={<Button variant="primary" onClick={() => setEchange({})}>Noter le premier échange</Button>}>
          Appels, emails, rendez-vous, démos : tout ce qui s’est dit, pour que l’équipe reprenne le fil.
        </EmptyState>
      )}
    </section>
  );

  const retoursBlock = (
    <section>
      <SectionTitle
        count={retours.length}
        action={
          <Button size="sm" variant="ghost" onClick={() => setRetour({})}>
            <IconPlus className="size-4" /> Retour
          </Button>
        }
      >
        Retours produit
      </SectionTitle>
      {retours.length ? (
        <Card className="divide-y divide-slate-100">
          {retours.map((r) => (
            <button key={r.id} type="button" onClick={() => setRetour({ existing: r })} className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-slate-50">
              <RetourBadge type={r.type} />
              <span className="min-w-0 flex-1 text-[15px] text-slate-800">{r.titre}</span>
              {r.associationIds.length > 1 && (
                <span className="shrink-0 text-xs text-slate-500" title="Associations qui le demandent">
                  {r.associationIds.length} assos
                </span>
              )}
            </button>
          ))}
        </Card>
      ) : (
        <p className="text-sm text-slate-500">Besoins, objections ou idées exprimés par cette association.</p>
      )}
    </section>
  );

  const infoRows: [string, ReactNode][] = [
    ['Sigle', asso.sigle],
    ['Secteur', asso.secteur],
    ['Taille', asso.taille && `${asso.taille} adhérents`],
    ['Ville', [asso.codePostal, asso.ville].filter(Boolean).join(' ')],
    ['N° RNA', asso.rna],
    ['SIRET', asso.siret],
    ['Outil actuel', asso.outilActuel],
    ['Source', asso.source],
    [
      'Site web',
      asso.siteWeb && (
        <a href={toUrl(asso.siteWeb)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-brand-700 underline">
          <IconGlobe className="size-3.5 shrink-0" />
          {asso.siteWeb.replace(/^https?:\/\//, '')}
        </a>
      ),
    ],
    ['Email', asso.email && <a href={`mailto:${asso.email}`} className="break-all text-brand-700 underline">{asso.email}</a>],
    ['Téléphone', asso.telephone && <a href={telHref(asso.telephone)} className="text-brand-700 underline">{asso.telephone}</a>],
  ];

  const infosBlock = (
    <section>
      <SectionTitle
        action={
          <Link to={`/associations/${asso.id}/modifier`} className={buttonClass('ghost', 'sm')}>
            <IconEdit className="size-4" /> Modifier
          </Link>
        }
      >
        Informations
      </SectionTitle>
      <Card className="p-4">
        <Field label="Responsable">
          <select className="field" value={asso.responsableId ?? ''} onChange={(e) => commit(updateAssociation(asso, { responsableId: e.target.value || undefined }, me?.id))}>
            <option value="">Personne</option>
            {data.team.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nom}
              </option>
            ))}
          </select>
        </Field>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {infoRows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-slate-500">{k}</dt>
                <dd className="min-w-0 text-slate-800">{v}</dd>
              </div>
            ))}
        </dl>
        {asso.notes && <p className="mt-3 border-t border-slate-100 pt-3 text-sm whitespace-pre-wrap text-slate-700">{asso.notes}</p>}
        {!!asso.historiqueEtapes?.length && (
          <details className="mt-3 border-t border-slate-100 pt-3 text-sm">
            <summary className="cursor-pointer font-medium text-slate-600">Historique des étapes</summary>
            <ol className="mt-2 space-y-1">
              {[...asso.historiqueEtapes].reverse().map((h, i) => (
                <li key={i} className="flex gap-2 text-slate-600">
                  <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', ETAPE_STYLE[h.etape].dot)} />
                  <span>
                    <b className="font-medium text-slate-800">{ETAPE_LABEL[h.etape]}</b> · {formatDateTime(h.date.slice(0, 16))}
                    {h.par && ` · ${memberName(h.par)}`}
                  </span>
                </li>
              ))}
            </ol>
          </details>
        )}
        <p className="mt-3 text-xs text-slate-400">
          Ajoutée le {formatDay(asso.createdAt.slice(0, 10))}
          {asso.createdBy && ` par ${memberName(asso.createdBy)}`}
        </p>
      </Card>
    </section>
  );

  return (
    <>
      <PageHeader
        back="/associations"
        title={
          <span className="flex flex-wrap items-center gap-2">
            {asso.nom}
            {asso.sigle && <span className="text-lg font-medium text-slate-400">{asso.sigle}</span>}
          </span>
        }
        subtitle={[asso.ville, asso.secteur, asso.responsableId && `suivie par ${memberName(asso.responsableId)}`].filter(Boolean).join(' · ')}
        actions={
          <>
            <Link to={`/associations/${asso.id}/modifier`} className={buttonClass('secondary')}>
              <IconEdit className="size-4" /> <span className="hidden sm:inline">Modifier</span>
            </Link>
            <Button variant="primary" onClick={() => setEchange({})}>
              <IconPlus className="size-4" /> Échange
            </Button>
          </>
        }
      />

      {asso.nePasContacter && (
        <div className="mb-4">
          <Banner tone="error">
            <b>Ne plus solliciter.</b> Cette association a demandé à ne plus être contactée.
          </Banner>
        </div>
      )}

      {!asso.responsableId && !asso.nePasContacter && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
          <span className="flex-1">Personne ne suit cette association pour l’instant.</span>
          <Button size="sm" variant="primary" onClick={() => commit(updateAssociation(asso, { responsableId: me?.id }, me?.id))}>
            Je m’en occupe
          </Button>
        </div>
      )}

      {etapeBar}

      {/* Téléphone : une colonne, contacts et relances d'abord */}
      <div className="space-y-6 lg:hidden">
        {contactsBlock}
        {relancesBlock}
        {journalBlock}
        {retoursBlock}
        {infosBlock}
      </div>

      {/* Ordinateur : infos à gauche, journal à droite */}
      <div className="hidden gap-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-6">
          {contactsBlock}
          {relancesBlock}
          {retoursBlock}
          {infosBlock}
        </div>
        <div>{journalBlock}</div>
      </div>

      <EchangeModal open={!!echange} onClose={() => setEchange(null)} associationId={asso.id} existing={echange?.existing} />
      <TacheModal open={!!tache} onClose={() => setTache(null)} associationId={asso.id} existing={tache?.existing} />
      <TemplateModal open={!!modele} onClose={() => setModele(null)} associationId={asso.id} contactId={modele?.contactId} />
      <RetourModal open={!!retour} onClose={() => setRetour(null)} associationId={asso.id} existing={retour?.existing} />
      <ContactModal open={!!contact} onClose={() => setContact(null)} associationId={asso.id} existing={contact?.existing} />
      <Modal
        open={perdu}
        onClose={() => setPerdu(false)}
        title="Passer en « Perdu »"
        footer={
          <>
            <Button onClick={() => setPerdu(false)}>Annuler</Button>
            <Button
              variant="primary"
              onClick={() => {
                commit(changeEtape(asso, 'perdu', me?.id, motif));
                setPerdu(false);
              }}
            >
              Confirmer
            </Button>
          </>
        }
      >
        <Field label="Pourquoi ?">
          <select className="field" value={motif} onChange={(e) => setMotif(e.target.value)}>
            {MOTIFS_PERTE.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
        <p className="mt-3 text-sm text-slate-500">Les motifs de perte serviront à comprendre ce qui bloque, et à améliorer le produit.</p>
      </Modal>
    </>
  );
}
