/** Fabrique les opérations de modification. Aucune écriture ici : le store les applique. */
import { addTo, del, patch, put, removeFrom, type Op } from '../data/ops';
import type { Association, Commentaire, Contact, Dataset, Echange, Etape, Member, Modele, Retour, Reunion, Tache } from '../data/schema';
import { parseMentions } from './templates';
import { ETAPE_LABEL, TYPE_ECHANGE_LABEL } from '../data/schema';
import { toDay } from '../lib/dates';

export const newId = () => crypto.randomUUID();
const now = () => new Date().toISOString();

type Draft<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>;

export function createAssociation(draft: Draft<Association>, by?: string): { id: string; ops: Op[] } {
  const id = newId();
  const t = now();
  const rec: Association = {
    ...draft,
    id,
    createdAt: t,
    createdBy: by,
    updatedAt: t,
    historiqueEtapes: [{ etape: draft.etape, date: t, par: by }],
  };
  return { id, ops: [put('associations', rec)] };
}

/** Met à jour une association ; un changement d'étape est ajouté à l'historique. */
export function updateAssociation(current: Association, fields: Partial<Draft<Association>>, by?: string): Op[] {
  const changes: Partial<Association> = { ...fields, updatedAt: now() };
  if (fields.etape && fields.etape !== current.etape) {
    changes.historiqueEtapes = [...(current.historiqueEtapes ?? []), { etape: fields.etape, date: now(), par: by }];
    if (fields.etape !== 'perdu' && !('motifPerte' in fields)) changes.motifPerte = undefined;
  }
  return [patch('associations', current.id, changes)];
}

export const changeEtape = (current: Association, etape: Etape, by?: string, motifPerte?: string): Op[] =>
  updateAssociation(current, etape === 'perdu' ? { etape, motifPerte } : { etape }, by);

/** Supprime une association et tout ce qui la concerne. */
export function deleteAssociation(data: Dataset, id: string): Op[] {
  return [
    ...data.contacts.filter((c) => c.associationId === id).map((c) => del('contacts', c.id)),
    ...data.echanges.filter((e) => e.associationId === id).map((e) => del('echanges', e.id)),
    ...data.taches.filter((t) => t.associationId === id).map((t) => del('taches', t.id)),
    ...data.commentaires.filter((c) => c.associationId === id).map((c) => del('commentaires', c.id)),
    ...data.retours.filter((r) => r.associationIds.includes(id)).map((r) => removeFrom('retours', r.id, 'associationIds', id)),
    ...data.reunions.filter((r) => r.associationIds?.includes(id)).map((r) => removeFrom('reunions', r.id, 'associationIds', id)),
    del('associations', id),
  ];
}

const touch = (associationId: string): Op => patch('associations', associationId, { updatedAt: now() });

// ------------------------------------------------------------- contacts

export function saveContact(draft: Draft<Contact>, existing?: Contact, by?: string): Op[] {
  const t = now();
  const rec: Contact = existing ? { ...existing, ...draft, updatedAt: t } : { ...draft, id: newId(), createdAt: t, createdBy: by, updatedAt: t };
  return [put('contacts', rec), touch(draft.associationId)];
}

/**
 * Suppression RGPD : le contact disparaît, et son nom est retiré des échanges
 * qui le mentionnaient (le contenu de l'échange reste pour l'association).
 */
export function deleteContact(data: Dataset, contact: Contact): Op[] {
  return [
    ...data.echanges.filter((e) => e.contactId === contact.id).map((e) => patch('echanges', e.id, { contactId: undefined })),
    del('contacts', contact.id),
  ];
}

/** Toutes les données détenues sur une personne (droit d'accès RGPD), en texte lisible. */
export function exportContactData(data: Dataset, contact: Contact): string {
  const asso = data.associations.find((a) => a.id === contact.associationId);
  const lines = [
    `Données détenues sur ${contact.nom}`,
    `Association : ${asso?.nom ?? '—'}`,
    contact.role && `Rôle : ${contact.role}`,
    contact.email && `Email : ${contact.email}`,
    contact.telephone && `Téléphone : ${contact.telephone}`,
    contact.notes && `Notes : ${contact.notes}`,
    contact.nePasContacter && 'Opposition à être recontacté·e : oui',
    `Ajouté le : ${contact.createdAt.slice(0, 10)}`,
  ].filter(Boolean) as string[];
  const echanges = data.echanges.filter((e) => e.contactId === contact.id).sort((a, b) => a.date.localeCompare(b.date));
  if (echanges.length) {
    lines.push('', 'Échanges :');
    for (const e of echanges) lines.push(`- ${e.date.replace('T', ' ')} · ${TYPE_ECHANGE_LABEL[e.type]} : ${e.resume}`);
  }
  return lines.join('\n');
}

// ------------------------------------------------------------- échanges

export interface EchangeDraft extends Draft<Echange> {
  /** Si renseigné, crée aussi une relance à cette date. */
  relance?: { echeance: string; titre: string; assigneId?: string };
  /** Si renseigné, fait passer l'association à cette étape. */
  nouvelleEtape?: Etape;
}

export function saveEchange(data: Dataset, draft: EchangeDraft, by?: string, existing?: Echange): Op[] {
  const { relance, nouvelleEtape, ...fields } = draft;
  const t = now();
  const rec: Echange = existing ? { ...existing, ...fields, updatedAt: t } : { ...fields, id: newId(), createdAt: t, updatedAt: t };
  const ops: Op[] = [put('echanges', rec)];
  const asso = data.associations.find((a) => a.id === draft.associationId);
  if (asso && nouvelleEtape && nouvelleEtape !== asso.etape) ops.push(...changeEtape(asso, nouvelleEtape, by));
  else ops.push(touch(draft.associationId));
  if (relance) {
    ops.push(...saveTache({ associationId: draft.associationId, titre: relance.titre, echeance: relance.echeance, assigneId: relance.assigneId }, by));
  }
  return ops;
}

export const deleteEchange = (e: Echange): Op[] => [del('echanges', e.id)];

// ------------------------------------------------------------- relances

export function saveTache(draft: Draft<Tache>, by?: string, existing?: Tache): Op[] {
  const t = now();
  const rec: Tache = existing
    ? { ...existing, ...draft, updatedAt: t }
    : { ...draft, id: newId(), createdAt: t, createdBy: by, updatedAt: t };
  return [put('taches', rec)];
}

export function toggleTache(t: Tache, by?: string): Op[] {
  const faite = !t.faite;
  return [patch('taches', t.id, { faite, faiteLe: faite ? toDay() : undefined, faitePar: faite ? by : undefined, updatedAt: now() })];
}

export const deleteTache = (t: Tache): Op[] => [del('taches', t.id)];

// ------------------------------------------------------------- équipe

export function saveMember(nom: string, existing?: Member): Op[] {
  return [put('team', existing ? { ...existing, nom } : { id: newId(), nom })];
}

export const deleteMember = (m: Member): Op[] => [del('team', m.id)];

// ------------------------------------------------------------- discussion interne

export function saveCommentaire(data: Dataset, associationId: string, texte: string, by?: string, existing?: Commentaire): Op[] {
  const t = now();
  const mentions = parseMentions(texte, data.team).filter((id) => id !== by);
  const base = { associationId, texte, mentions: mentions.length ? mentions : undefined, auteurId: existing?.auteurId ?? by };
  const rec: Commentaire = existing ? { ...existing, ...base, updatedAt: t } : { ...base, id: newId(), createdAt: t, updatedAt: t };
  return [put('commentaires', rec)];
}

export const deleteCommentaire = (c: Commentaire): Op[] => [del('commentaires', c.id)];

// ------------------------------------------------------------- modèles d'emails

export function saveModele(draft: Draft<Modele>, existing?: Modele): Op[] {
  const t = now();
  return [put('modeles', existing ? { ...existing, ...draft, updatedAt: t } : { ...draft, id: newId(), createdAt: t, updatedAt: t })];
}

export const deleteModele = (m: Modele): Op[] => [del('modeles', m.id)];

// ------------------------------------------------------------- retours produit

export function saveRetour(draft: Omit<Draft<Retour>, 'associationIds'> & { associationIds?: string[] }, by?: string, existing?: Retour): { id: string; ops: Op[] } {
  const t = now();
  if (existing) {
    // La liste des associations se modifie par ajout / retrait (fusion sans perte).
    const { associationIds: _ignored, ...fields } = draft;
    return { id: existing.id, ops: [patch('retours', existing.id, { ...fields, updatedAt: t })] };
  }
  const id = newId();
  return { id, ops: [put('retours', { ...draft, associationIds: draft.associationIds ?? [], id, auteurId: by, createdAt: t, updatedAt: t })] };
}

export const linkRetour = (retourId: string, associationId: string): Op[] => [
  addTo('retours', retourId, 'associationIds', associationId),
  patch('retours', retourId, { updatedAt: now() }),
];
export const unlinkRetour = (retourId: string, associationId: string): Op[] => [removeFrom('retours', retourId, 'associationIds', associationId)];
export const deleteRetour = (r: Retour): Op[] => [del('retours', r.id)];

// ------------------------------------------------------------- réunions

export function createReunion(draft: Draft<Reunion>, by?: string): { id: string; ops: Op[] } {
  const id = newId();
  const t = now();
  return { id, ops: [put('reunions', { ...draft, id, createdAt: t, createdBy: by, updatedAt: t })] };
}

export const updateReunion = (r: Reunion, fields: Partial<Draft<Reunion>>): Op[] => [patch('reunions', r.id, { ...fields, updatedAt: now() })];
export const linkReunion = (reunionId: string, associationId: string): Op[] => [addTo('reunions', reunionId, 'associationIds', associationId)];
export const unlinkReunion = (reunionId: string, associationId: string): Op[] => [removeFrom('reunions', reunionId, 'associationIds', associationId)];

/** Supprime la réunion et ses actions. */
export function deleteReunion(data: Dataset, r: Reunion): Op[] {
  return [...data.taches.filter((t) => t.reunionId === r.id).map((t) => del('taches', t.id)), del('reunions', r.id)];
}

/** Texte court décrivant un changement d'étape, pour le journal. */
export const etapeLabel = (e: Etape) => ETAPE_LABEL[e];
