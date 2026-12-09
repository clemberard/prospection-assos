import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { CrmStore, SyncStatus } from '../data/crmStore';
import type { Op } from '../data/ops';
import type { Dataset, Member } from '../data/schema';
import { buildIndex, type Index } from '../domain/crm';
import { buildActivity, unseen, type ActivityWithName } from '../domain/activity';
import { loadLastSeen, saveLastSeen } from './session';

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
  /** Fil d'activité de l'équipe, du plus récent au plus ancien. */
  activity: ActivityWithName[];
  /** Dernière consultation du fil par moi (ISO). */
  lastSeen?: string;
  /** Nouveautés des collègues depuis ma dernière visite du fil. */
  unseenCount: number;
  markSeen: () => void;
}

const Ctx = createContext<CrmContextValue | null>(null);

const REFRESH_EVERY_MS = 60_000;

export function CrmProvider({ store, meId, setMe, children }: { store: CrmStore; meId?: string; setMe: (id: string) => void; children: ReactNode }) {
  const data = useSyncExternalStore(store.subscribe, store.getData)!;
  const status = useSyncExternalStore(store.subscribe, store.getStatus);
  const idx = useMemo(() => buildIndex(data), [data]);
  const me = data.team.find((m) => m.id === meId);
  const activity = useMemo(() => buildActivity(data), [data]);
  const [lastSeen, setLastSeen] = useState(() => (meId ? loadLastSeen(meId) : undefined));
  useEffect(() => {
    // Premier passage sur cet appareil : on ne signale pas tout l'historique comme nouveau.
    if (!meId) return;
    const stored = loadLastSeen(meId);
    if (!stored) saveLastSeen(meId);
    setLastSeen(stored ?? new Date().toISOString());
  }, [meId]);
  const unseenCount = useMemo(() => unseen(activity, meId, lastSeen).length, [activity, meId, lastSeen]);
  const markSeen = useCallback(() => {
    if (!meId) return;
    const now = new Date().toISOString();
    saveLastSeen(meId, now);
    setLastSeen(now);
  }, [meId]);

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
    () => ({ store, data, idx, status, me, setMe, commit, memberName, activity, lastSeen, unseenCount, markSeen }),
    [store, data, idx, status, me, setMe, commit, memberName, activity, lastSeen, unseenCount, markSeen],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCrm(): CrmContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCrm hors de CrmProvider');
  return v;
}
