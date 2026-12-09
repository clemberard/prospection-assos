import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { CrmStore, SyncStatus } from '../data/crmStore';
import type { Op } from '../data/ops';
import type { Dataset, Member } from '../data/schema';
import { buildIndex, type Index } from '../domain/crm';

interface CrmContextValue {
  store: CrmStore;
  data: Dataset;
  idx: Index;
  status: SyncStatus;
  me?: Member;
  setMe: (id: string) => void;
  commit: (ops: Op[]) => void;
  /** Nom d'un membre de l'équipe (ou « — »). */
  memberName: (id?: string) => string;
}

const Ctx = createContext<CrmContextValue | null>(null);

const REFRESH_EVERY_MS = 60_000;

export function CrmProvider({ store, meId, setMe, children }: { store: CrmStore; meId?: string; setMe: (id: string) => void; children: ReactNode }) {
  const data = useSyncExternalStore(store.subscribe, store.getData)!;
  const status = useSyncExternalStore(store.subscribe, store.getStatus);
  const idx = useMemo(() => buildIndex(data), [data]);
  const me = data.team.find((m) => m.id === meId);

  // Voir les modifications des collègues : au retour sur l'onglet, et toutes les minutes.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void store.refresh();
    };
    const timer = setInterval(refresh, REFRESH_EVERY_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [store]);

  // Ne pas fermer l'onglet avec des modifications non envoyées.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (store.getStatus().pending > 0) {
        void store.flush();
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [store]);

  const commit = useCallback((ops: Op[]) => void store.commit(ops), [store]);
  const memberName = useCallback((id?: string) => (id && idx.members.get(id)) || '—', [idx]);

  const value = useMemo(
    () => ({ store, data, idx, status, me, setMe, commit, memberName }),
    [store, data, idx, status, me, setMe, commit, memberName],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCrm(): CrmContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCrm hors de CrmProvider');
  return v;
}
