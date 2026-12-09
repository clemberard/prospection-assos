import { ETAPES, ETAPES_ACTIVES, type Association, type Commentaire, type Contact, type Dataset, type Echange, type Etape, type Retour, type Tache } from '../data/schema';
import { addDays, daysBetween, toDay } from '../lib/dates';

/** Minuscules, sans accents : pour la recherche. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export interface Index {
  contacts: Map<string, Contact[]>;
  /** Du plus récent au plus ancien. */
  echanges: Map<string, Echange[]>;
  /** Tâches non faites, de la plus proche à la plus lointaine. */
  tachesOuvertes: Map<string, Tache[]>;
  /** Jour du dernier échange, par association. */
  dernierEchange: Map<string, string>;
  members: Map<string, string>;
  /** Discussion interne, du plus ancien au plus récent. */
  commentaires: Map<string, Commentaire[]>;
  retours: Map<string, Retour[]>;
}

function group<T extends { associationId: string }>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const list = map.get(item.associationId);
    if (list) list.push(item);
    else map.set(item.associationId, [item]);
  }
  return map;
}

export const byEchangeDesc = (a: Echange, b: Echange) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
export const byEcheance = (a: Tache, b: Tache) => a.echeance.localeCompare(b.echeance) || a.createdAt.localeCompare(b.createdAt);

export function buildIndex(data: Dataset): Index {
  const contacts = group(data.contacts);
  for (const list of contacts.values()) {
    list.sort((a, b) => Number(!!b.principal) - Number(!!a.principal) || a.nom.localeCompare(b.nom, 'fr'));
  }
  const echanges = group([...data.echanges].sort(byEchangeDesc));
  const tachesOuvertes = group(data.taches.filter((t): t is Tache & { associationId: string } => !t.faite && !!t.associationId).sort(byEcheance));
  const dernierEchange = new Map<string, string>();
  for (const [id, list] of echanges) dernierEchange.set(id, list[0]!.date.slice(0, 10));
  const members = new Map(data.team.map((m) => [m.id, m.nom]));
  const commentaires = group([...data.commentaires].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  const retours = new Map<string, Retour[]>();
  for (const r of data.retours) for (const id of r.associationIds) retours.set(id, [...(retours.get(id) ?? []), r]);
  return { contacts, echanges, tachesOuvertes, dernierEchange, members, commentaires, retours };
}

// ------------------------------------------------------------- filtres

export type SortKey = 'recent' | 'nom' | 'dernierEchange' | 'relance';

export interface AssoFilters {
  q: string;
  etapes: Etape[];
  secteur?: string;
  responsable?: string; // id, ou 'aucun'
  /** Sans échange depuis N jours (associations en cours seulement). */
  silencieuses?: number;
  sort: SortKey;
}

export const defaultFilters: AssoFilters = { q: '', etapes: [], sort: 'recent' };

export function filtersFromParams(p: URLSearchParams): AssoFilters {
  const etapes = (p.get('etapes') ?? '').split(',').filter((e): e is Etape => (ETAPES as readonly string[]).includes(e));
  const sort = p.get('tri') as SortKey | null;
  const silence = Number(p.get('silence'));
  return {
    q: p.get('q') ?? '',
    etapes,
    secteur: p.get('secteur') || undefined,
    responsable: p.get('resp') || undefined,
    silencieuses: silence > 0 ? silence : undefined,
    sort: sort && ['recent', 'nom', 'dernierEchange', 'relance'].includes(sort) ? sort : 'recent',
  };
}

export function filtersToParams(f: AssoFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.etapes.length) p.set('etapes', f.etapes.join(','));
  if (f.secteur) p.set('secteur', f.secteur);
  if (f.responsable) p.set('resp', f.responsable);
  if (f.silencieuses) p.set('silence', String(f.silencieuses));
  if (f.sort !== 'recent') p.set('tri', f.sort);
  return p;
}

/** Une association « en cours » sans échange depuis `jours` jours. */
export function estSilencieuse(a: Association, idx: Index, jours: number, today = toDay()): boolean {
  if (!ETAPES_ACTIVES.includes(a.etape) || a.nePasContacter) return false;
  const dernier = idx.dernierEchange.get(a.id) ?? a.createdAt.slice(0, 10);
  return daysBetween(dernier, today) >= jours;
}

function searchText(a: Association, idx: Index): string {
  const contacts = (idx.contacts.get(a.id) ?? []).map((c) => `${c.nom} ${c.email ?? ''} ${c.telephone ?? ''}`);
  return normalize([a.nom, a.sigle, a.ville, a.codePostal, a.rna, a.siret, a.secteur, a.outilActuel, ...contacts].filter(Boolean).join(' '));
}

export function filterAssociations(data: Dataset, idx: Index, f: AssoFilters, today = toDay()): Association[] {
  const words = normalize(f.q).split(/\s+/).filter(Boolean);
  const list = data.associations.filter((a) => {
    if (f.etapes.length && !f.etapes.includes(a.etape)) return false;
    if (f.secteur && a.secteur !== f.secteur) return false;
    if (f.responsable === 'aucun' ? !!a.responsableId : f.responsable && a.responsableId !== f.responsable) return false;
    if (f.silencieuses && !estSilencieuse(a, idx, f.silencieuses, today)) return false;
    if (words.length) {
      const text = searchText(a, idx);
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });
  const far = '9999-12-31';
  const sorters: Record<SortKey, (a: Association, b: Association) => number> = {
    recent: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    nom: (a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }),
    dernierEchange: (a, b) => (idx.dernierEchange.get(b.id) ?? '').localeCompare(idx.dernierEchange.get(a.id) ?? ''),
    relance: (a, b) =>
      (idx.tachesOuvertes.get(a.id)?.[0]?.echeance ?? far).localeCompare(idx.tachesOuvertes.get(b.id)?.[0]?.echeance ?? far),
  };
  return list.sort((a, b) => sorters[f.sort](a, b) || a.nom.localeCompare(b.nom, 'fr'));
}

export function countByEtape(associations: Association[]): Record<Etape, number> {
  const counts = Object.fromEntries(ETAPES.map((e) => [e, 0])) as Record<Etape, number>;
  for (const a of associations) counts[a.etape]++;
  return counts;
}

// ------------------------------------------------------------- relances

export interface TaskBuckets {
  enRetard: Tache[];
  aujourdhui: Tache[];
  semaine: Tache[];
  plusTard: Tache[];
}

export function bucketTasks(taches: Tache[], today = toDay()): TaskBuckets {
  const inAWeek = addDays(today, 7);
  const buckets: TaskBuckets = { enRetard: [], aujourdhui: [], semaine: [], plusTard: [] };
  for (const t of [...taches].filter((t) => !t.faite).sort(byEcheance)) {
    if (t.echeance < today) buckets.enRetard.push(t);
    else if (t.echeance === today) buckets.aujourdhui.push(t);
    else if (t.echeance <= inAWeek) buckets.semaine.push(t);
    else buckets.plusTard.push(t);
  }
  return buckets;
}

/** Initiales pour les pastilles (« Clément Bérard » → « CB »). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : (parts[0]?.[1] ?? ''))).toUpperCase();
}

/** Lien cliquable pour un site saisi sans « https:// ». */
export function toUrl(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

export const telHref = (tel: string) => `tel:${tel.replace(/[^\d+]/g, '')}`;
