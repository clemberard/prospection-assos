/**
 * Fil d'activité de l'équipe, reconstitué à partir des données (pas de
 * journal séparé à tenir à jour) : créations, changements d'étape, échanges,
 * relances faites ou confiées, commentaires, retours produit, réunions.
 */
import { ETAPE_LABEL, TYPE_ECHANGE_ICONE, TYPE_ECHANGE_LABEL, type Dataset } from '../data/schema';

export type ActivityKind = 'association' | 'etape' | 'echange' | 'relance' | 'assignation' | 'contact' | 'commentaire' | 'retour' | 'reunion';

export interface Activity {
  id: string;
  /** ISO (ou 'YYYY-MM-DDTHH:mm' pour un échange). */
  date: string;
  auteurId?: string;
  kind: ActivityKind;
  icon: string;
  /** Ce qui a été fait, sans l'auteur : « a ajouté l'association ». */
  text: string;
  associationId?: string;
  nomAssociation?: string;
  /** Suite de la phrase, après le nom de l'association. */
  apres?: string;
  /** Lien interne (HashRouter). */
  to?: string;
  /** Texte d'accompagnement (extrait d'un échange, d'un commentaire…). */
  extrait?: string;
  /** Membres directement concernés (mentionnés, à qui on a confié une relance). */
  pour?: string[];
}

const short = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Date comparable : les échanges sont en heure locale sans fuseau. */
export const activityTime = (a: Activity) => (a.date.length === 16 ? new Date(a.date).toISOString() : a.date);

export function buildActivity(data: Dataset): Activity[] {
  const out: Activity[] = [];
  const asso = new Map(data.associations.map((a) => [a.id, a]));
  const nom = (id?: string) => (id && asso.get(id)?.nom) || 'une association supprimée';
  const lien = (id?: string) => (id && asso.has(id) ? `/associations/${id}` : undefined);

  for (const a of data.associations) {
    out.push({ id: `a-${a.id}`, date: a.createdAt, auteurId: a.createdBy, kind: 'association', icon: '🏢', text: 'a ajouté', associationId: a.id, to: lien(a.id) });
    (a.historiqueEtapes ?? []).slice(1).forEach((h, i) => {
      out.push({
        id: `e-${a.id}-${i}`,
        date: h.date,
        auteurId: h.par,
        kind: 'etape',
        icon: h.etape === 'client' ? '🎉' : h.etape === 'perdu' ? '🥀' : '➡️',
        text: 'a fait passer',
        apres: `en « ${ETAPE_LABEL[h.etape]} »`,
        associationId: a.id,
        to: lien(a.id),
        extrait: h.etape === 'perdu' && i === (a.historiqueEtapes?.length ?? 0) - 2 ? a.motifPerte : undefined,
      });
    });
  }
  for (const e of data.echanges) {
    out.push({
      id: `x-${e.id}`,
      date: e.createdAt,
      auteurId: e.auteurId,
      kind: 'echange',
      icon: TYPE_ECHANGE_ICONE[e.type],
      text: `a noté un échange (${TYPE_ECHANGE_LABEL[e.type].toLowerCase()}) avec`,
      associationId: e.associationId,
      to: lien(e.associationId),
      extrait: short(e.resume),
    });
  }
  for (const c of data.contacts) {
    if (!c.createdBy) continue; // contacts V1 : auteur inconnu
    out.push({ id: `c-${c.id}`, date: c.createdAt, auteurId: c.createdBy, kind: 'contact', icon: '👤', text: `a ajouté le contact ${c.nom} à`, associationId: c.associationId, to: lien(c.associationId) });
  }
  for (const t of data.taches) {
    const to = t.associationId ? lien(t.associationId) : t.reunionId ? `/reunions/${t.reunionId}` : undefined;
    if (t.faite && t.faitePar) {
      out.push({
        id: `t-${t.id}`,
        date: t.updatedAt,
        auteurId: t.faitePar,
        kind: 'relance',
        icon: '✅',
        text: t.associationId ? `a fait « ${t.titre} » pour` : `a fait « ${t.titre} »`,
        associationId: t.associationId,
        to,
      });
    }
    if (t.createdBy && t.assigneId && t.assigneId !== t.createdBy) {
      out.push({
        id: `t2-${t.id}`,
        date: t.createdAt,
        auteurId: t.createdBy,
        kind: 'assignation',
        icon: '📌',
        text: t.associationId ? `a confié « ${t.titre} » (échéance ${t.echeance.split('-').reverse().slice(0, 2).join('/')}) pour` : `a confié « ${t.titre} »`,
        associationId: t.associationId,
        to,
        pour: [t.assigneId],
      });
    }
  }
  for (const c of data.commentaires) {
    out.push({
      id: `m-${c.id}`,
      date: c.createdAt,
      auteurId: c.auteurId,
      kind: 'commentaire',
      icon: '💬',
      text: 'a commenté',
      associationId: c.associationId,
      to: lien(c.associationId),
      extrait: short(c.texte),
      pour: c.mentions,
    });
  }
  for (const r of data.retours) {
    out.push({ id: `r-${r.id}`, date: r.createdAt, auteurId: r.auteurId, kind: 'retour', icon: '💡', text: 'a noté un retour produit', to: '/retours', extrait: r.titre });
  }
  for (const r of data.reunions) {
    out.push({ id: `u-${r.id}`, date: r.createdAt, auteurId: r.createdBy, kind: 'reunion', icon: '🗓️', text: 'a créé la réunion', to: `/reunions/${r.id}`, extrait: r.titre });
  }

  return out
    .map((a) => ({ a, t: activityTime(a) }))
    .sort((x, y) => y.t.localeCompare(x.t))
    .map(({ a }) => ({ ...a, nomAssociation: a.associationId ? nom(a.associationId) : undefined }));
}

export type ActivityWithName = Activity;

/** Nouveautés des autres depuis la dernière visite. */
export function unseen(activities: Activity[], meId: string | undefined, lastSeen: string | undefined): Activity[] {
  return activities.filter((a) => a.auteurId !== meId && (!lastSeen || activityTime(a) > lastSeen));
}
