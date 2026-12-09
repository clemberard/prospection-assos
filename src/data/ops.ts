/**
 * Les modifications sont des opérations rejouables sur la dernière version
 * connue du fichier. Sur un conflit (un collègue a écrit entre-temps), on relit
 * le fichier distant et on rejoue nos opérations dessus : les modifications de
 * chacun sont conservées, au niveau du champ.
 */
import { COLLECTIONS, type CollectionName, type Dataset, type RecordOf } from './schema';

export type Op =
  | { t: 'put'; c: CollectionName; rec: { id: string } }
  /** Fusionne des champs ; `undefined` efface le champ. Ignoré si l'élément a été supprimé ailleurs. */
  | { t: 'patch'; c: CollectionName; id: string; fields: Record<string, unknown> }
  | { t: 'del'; c: CollectionName; id: string }
  /**
   * Ajoute / retire une valeur d'un champ liste. Deux collègues qui ajoutent
   * chacun une association au même retour produit gardent les deux ajouts.
   */
  | { t: 'addTo' | 'removeFrom'; c: CollectionName; id: string; field: string; value: string };

export const put = <C extends CollectionName>(c: C, rec: RecordOf<C>): Op => ({ t: 'put', c, rec });
export const patch = <C extends CollectionName>(c: C, id: string, fields: Partial<RecordOf<C>>): Op => ({
  t: 'patch',
  c,
  id,
  // JSON ne connaît pas `undefined` : on le code en null pour qu'il survive au stockage.
  fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v === undefined ? null : v])),
});
export const del = (c: CollectionName, id: string): Op => ({ t: 'del', c, id });
export const addTo = (c: CollectionName, id: string, field: string, value: string): Op => ({ t: 'addTo', c, id, field, value });
export const removeFrom = (c: CollectionName, id: string, field: string, value: string): Op => ({ t: 'removeFrom', c, id, field, value });

function clean<T extends object>(rec: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec)) if (v !== undefined && v !== null && v !== '') out[k] = v;
  return out as T;
}

export function applyOps(data: Dataset, ops: readonly Op[]): Dataset {
  if (!ops.length) return data;
  const next = { ...data } as Record<CollectionName, { id: string }[]> & Dataset;
  const touched = new Set<CollectionName>();
  const list = (c: CollectionName) => {
    if (!touched.has(c)) {
      next[c] = [...(data[c] as { id: string }[])] as never;
      touched.add(c);
    }
    return next[c] as { id: string }[];
  };
  for (const op of ops) {
    if (!COLLECTIONS.includes(op.c)) continue;
    const items = list(op.c);
    const i = items.findIndex((r) => r.id === (op.t === 'put' ? op.rec.id : op.id));
    if (op.t === 'put') {
      const rec = clean(op.rec);
      if (i >= 0) items[i] = rec;
      else items.push(rec);
    } else if (op.t === 'patch') {
      if (i >= 0) items[i] = clean({ ...items[i]!, ...op.fields });
    } else if (op.t === 'del') {
      if (i >= 0) items.splice(i, 1);
    } else if (i >= 0) {
      const rec = items[i] as Record<string, unknown> & { id: string };
      const current = Array.isArray(rec[op.field]) ? (rec[op.field] as string[]) : [];
      const values = op.t === 'addTo' ? (current.includes(op.value) ? current : [...current, op.value]) : current.filter((v) => v !== op.value);
      items[i] = { ...rec, [op.field]: values };
    }
  }
  return next;
}

export function serialize(data: Dataset): string {
  return JSON.stringify(data);
}
