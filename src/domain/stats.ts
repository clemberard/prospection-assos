/** Calculs du tableau de bord. Fonctions pures, testées dans stats.test.ts. */
import { ETAPES, ETAPES_ACTIVES, type Association, type Dataset, type Etape } from '../data/schema';
import { addDays, daysBetween, parseDay, toDay } from '../lib/dates';

// ------------------------------------------------------------- période

export type PeriodKey = '30j' | '90j' | '12m' | 'tout';

export const PERIODES: { key: PeriodKey; label: string }[] = [
  { key: '30j', label: '30 derniers jours' },
  { key: '90j', label: '90 derniers jours' },
  { key: '12m', label: '12 derniers mois' },
  { key: 'tout', label: 'Depuis le début' },
];

export interface Period {
  /** Jours inclus, 'YYYY-MM-DD'. `from` absent = depuis toujours. */
  from?: string;
  to: string;
  /** Période précédente de même durée, pour les évolutions. */
  prev?: { from: string; to: string };
}

export function periodRange(key: PeriodKey, today = toDay()): Period {
  const days = key === '30j' ? 30 : key === '90j' ? 90 : key === '12m' ? 365 : 0;
  if (!days) return { to: today };
  const from = addDays(today, -(days - 1));
  return { from, to: today, prev: { from: addDays(from, -days), to: addDays(from, -1) } };
}

const inRange = (day: string | undefined, from: string | undefined, to: string) => !!day && (!from || day >= from) && day <= to;

// ------------------------------------------------------------- filtres

/** Restreint aux associations suivies par un membre (ou toutes). */
function assosOf(data: Dataset, memberId?: string): Association[] {
  return memberId ? data.associations.filter((a) => a.responsableId === memberId) : data.associations;
}

/** Première date (jour) où l'association est passée à une étape. */
export function dateEtape(a: Association, etape: Etape): string | undefined {
  return a.historiqueEtapes?.find((h) => h.etape === etape)?.date.slice(0, 10) ?? (a.etape === etape && !a.historiqueEtapes?.length ? a.updatedAt.slice(0, 10) : undefined);
}

/** Date de la dernière fermeture (client ou perdu) si l'association est fermée. */
function dateFermeture(a: Association): string | undefined {
  if (a.etape !== 'client' && a.etape !== 'perdu') return undefined;
  const h = [...(a.historiqueEtapes ?? [])].reverse().find((x) => x.etape === a.etape);
  return (h?.date ?? a.updatedAt).slice(0, 10);
}

// ------------------------------------------------------------- indicateurs

export interface Kpis {
  enCours: number;
  aContacter: number;
  /** Associations passées en « Client » sur la période. */
  signes: number;
  signesAvant?: number;
  /** Clients / (clients + perdus) parmi celles fermées sur la période. */
  tauxSignature?: number;
  fermees: number;
  echanges: number;
  echangesAvant?: number;
  /** Jours moyens entre l'ajout et la signature, pour les signatures de la période. */
  delaiSignature?: number;
  nouvelles: number;
  nouvellesAvant?: number;
}

function countSignes(assos: Association[], from: string | undefined, to: string) {
  return assos.filter((a) => inRange(dateEtape(a, 'client'), from, to)).length;
}

function countEchanges(data: Dataset, memberId: string | undefined, from: string | undefined, to: string) {
  return data.echanges.filter((e) => (!memberId || e.auteurId === memberId) && inRange(e.date.slice(0, 10), from, to)).length;
}

function countNouvelles(assos: Association[], from: string | undefined, to: string) {
  return assos.filter((a) => inRange(a.createdAt.slice(0, 10), from, to)).length;
}

export function kpis(data: Dataset, p: Period, memberId?: string): Kpis {
  const assos = assosOf(data, memberId);
  const fermees = assos.filter((a) => inRange(dateFermeture(a), p.from, p.to));
  const clients = fermees.filter((a) => a.etape === 'client').length;
  const delais = assos
    .map((a) => ({ a, d: dateEtape(a, 'client') }))
    .filter(({ d }) => inRange(d, p.from, p.to))
    .map(({ a, d }) => Math.max(0, daysBetween(a.createdAt.slice(0, 10), d!)));
  return {
    enCours: assos.filter((a) => ETAPES_ACTIVES.includes(a.etape)).length,
    aContacter: assos.filter((a) => a.etape === 'a_contacter').length,
    signes: countSignes(assos, p.from, p.to),
    signesAvant: p.prev && countSignes(assos, p.prev.from, p.prev.to),
    tauxSignature: fermees.length ? clients / fermees.length : undefined,
    fermees: fermees.length,
    echanges: countEchanges(data, memberId, p.from, p.to),
    echangesAvant: p.prev && countEchanges(data, memberId, p.prev.from, p.prev.to),
    delaiSignature: delais.length ? Math.round(delais.reduce((s, d) => s + d, 0) / delais.length) : undefined,
    nouvelles: countNouvelles(assos, p.from, p.to),
    nouvellesAvant: p.prev && countNouvelles(assos, p.prev.from, p.prev.to),
  };
}

// ------------------------------------------------------------- pipeline et entonnoir

export function pipelineActuel(data: Dataset, memberId?: string): { etape: Etape; n: number }[] {
  const assos = assosOf(data, memberId);
  return ETAPES.map((etape) => ({ etape, n: assos.filter((a) => a.etape === etape).length }));
}

const LADDER: Etape[] = ['a_contacter', 'contacte', 'rdv', 'essai', 'negociation', 'client'];

/**
 * Entonnoir : combien d'associations ont atteint au moins chaque étape (d'après
 * l'historique ; une association perdue compte pour les étapes franchies avant).
 */
export function entonnoir(data: Dataset, memberId?: string): { etape: Etape; n: number; part: number }[] {
  const assos = assosOf(data, memberId);
  const max = assos.map((a) => {
    const steps = [...(a.historiqueEtapes ?? []).map((h) => h.etape), a.etape].map((e) => LADDER.indexOf(e)).filter((i) => i >= 0);
    return steps.length ? Math.max(...steps) : 0;
  });
  const total = assos.length;
  return LADDER.map((etape, i) => {
    const n = max.filter((m) => m >= i).length;
    return { etape, n, part: total ? n / total : 0 };
  });
}

// ------------------------------------------------------------- échanges par semaine

/** Lundi de la semaine d'un jour. */
export function weekStart(day: string): string {
  const d = parseDay(day);
  const dow = (d.getDay() + 6) % 7; // lundi = 0
  return addDays(day, -dow);
}

export interface WeekBucket {
  week: string;
  /** Nombre d'échanges par membre (clé = id, '' = sans auteur). */
  parMembre: Record<string, number>;
  total: number;
}

export function echangesParSemaine(data: Dataset, weeks: number, today = toDay(), memberId?: string): WeekBucket[] {
  const last = weekStart(today);
  const buckets: WeekBucket[] = Array.from({ length: weeks }, (_, i) => ({ week: addDays(last, -7 * (weeks - 1 - i)), parMembre: {}, total: 0 }));
  const first = buckets[0]!.week;
  for (const e of data.echanges) {
    if (memberId && e.auteurId !== memberId) continue;
    const day = e.date.slice(0, 10);
    if (day < first || day > addDays(last, 6)) continue;
    const b = buckets[Math.floor(daysBetween(first, weekStart(day)) / 7)];
    if (!b) continue;
    const k = e.auteurId ?? '';
    b.parMembre[k] = (b.parMembre[k] ?? 0) + 1;
    b.total++;
  }
  return buckets;
}

// ------------------------------------------------------------- équipe

export interface MembreStats {
  id: string;
  nom: string;
  suivies: number;
  echanges: number;
  nouvelles: number;
  relancesFaites: number;
  relancesEnRetard: number;
  signes: number;
}

export function statsEquipe(data: Dataset, p: Period, today = toDay()): MembreStats[] {
  return data.team.map((m) => {
    const assos = data.associations.filter((a) => a.responsableId === m.id);
    return {
      id: m.id,
      nom: m.nom,
      suivies: assos.filter((a) => ETAPES_ACTIVES.includes(a.etape)).length,
      echanges: countEchanges(data, m.id, p.from, p.to),
      nouvelles: data.associations.filter((a) => a.createdBy === m.id && inRange(a.createdAt.slice(0, 10), p.from, p.to)).length,
      relancesFaites: data.taches.filter((t) => t.faite && (t.faitePar ?? t.assigneId) === m.id && inRange(t.faiteLe, p.from, p.to)).length,
      relancesEnRetard: data.taches.filter((t) => !t.faite && t.assigneId === m.id && t.echeance < today).length,
      signes: countSignes(assos, p.from, p.to),
    };
  });
}

// ------------------------------------------------------------- pertes et origines

export function motifsPerte(data: Dataset, p: Period, memberId?: string): { motif: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const a of assosOf(data, memberId)) {
    if (a.etape !== 'perdu' || !inRange(dateFermeture(a), p.from, p.to)) continue;
    const k = a.motifPerte ?? 'Non précisé';
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].map(([motif, n]) => ({ motif, n })).sort((a, b) => b.n - a.n || a.motif.localeCompare(b.motif, 'fr'));
}

/** Associations ajoutées sur la période par origine, et combien sont devenues clientes. */
export function origines(data: Dataset, p: Period, memberId?: string): { source: string; n: number; clients: number }[] {
  const map = new Map<string, { n: number; clients: number }>();
  for (const a of assosOf(data, memberId)) {
    if (!inRange(a.createdAt.slice(0, 10), p.from, p.to)) continue;
    const k = a.source ?? 'Non précisée';
    const v = map.get(k) ?? { n: 0, clients: 0 };
    v.n++;
    if (a.etape === 'client') v.clients++;
    map.set(k, v);
  }
  return [...map].map(([source, v]) => ({ source, ...v })).sort((a, b) => b.n - a.n || a.source.localeCompare(b.source, 'fr'));
}

/** Évolution en % (arrondie) ; undefined si la période précédente est vide. */
export function evolution(now: number, before?: number): number | undefined {
  if (before === undefined || before === 0) return undefined;
  return Math.round(((now - before) / before) * 100);
}
