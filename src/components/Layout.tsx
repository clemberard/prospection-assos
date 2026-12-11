import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useCrm } from '../store/CrmContext';
import { bucketTasks } from '../domain/crm';
import { relativeDay } from '../lib/dates';
import { Avatar, cx } from './ui';
import { IconActivity, IconAlert, IconBell, IconBuilding, IconBulb, IconCloud, IconCloudOff, IconChart, IconColumns, IconHome, IconMore, IconRefresh, IconSettings, IconTemplate, IconUsers } from './Icons';
import type { ComponentType, ReactNode, SVGProps } from 'react';

interface NavItem {
  to: string;
  label: string;
  short?: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  end?: boolean;
  /** false : absent de la barre d'onglets du téléphone (accessible via « Plus »). */
  mobile?: boolean;
}

/** Prospection : les écrans du quotidien (barre d'onglets du téléphone). */
const NAV: NavItem[] = [
  { to: '/', label: 'Aujourd’hui', icon: IconHome, end: true },
  { to: '/associations', label: 'Associations', short: 'Assos', icon: IconBuilding },
  { to: '/pipeline', label: 'Pipeline', icon: IconColumns },
  { to: '/relances', label: 'Relances', icon: IconBell },
  { to: '/tableau-de-bord', label: 'Tableau de bord', icon: IconChart, mobile: false },
];

/** Équipe : regroupés sous « Plus » sur téléphone. */
export const NAV_EQUIPE: NavItem[] = [
  { to: '/activite', label: 'Activité', icon: IconActivity },
  { to: '/reunions', label: 'Réunions', icon: IconUsers },
  { to: '/retours', label: 'Retours produit', icon: IconBulb },
  { to: '/modeles', label: 'Modèles d’emails', icon: IconTemplate },
];

const NAV_REGLAGES: NavItem = { to: '/reglages', label: 'Réglages', icon: IconSettings };

const MORE_PATHS = [...NAV.filter((i) => i.mobile === false), ...NAV_EQUIPE, NAV_REGLAGES].map((i) => i.to);

/** Entrées de « Plus » sur téléphone. */
export const NAV_PLUS: NavItem[] = [...NAV.filter((i) => i.mobile === false), ...NAV_EQUIPE, NAV_REGLAGES];

function Pill({ n, tone = 'rose', className }: { n: number; tone?: 'rose' | 'brand'; className?: string }) {
  if (n <= 0) return null;
  return (
    <span className={cx('rounded-full px-1.5 text-xs font-semibold text-white', tone === 'rose' ? 'bg-rose-500' : 'bg-brand-600', className)}>{n > 99 ? '99+' : n}</span>
  );
}

export function SyncBadge({ compact = false }: { compact?: boolean }) {
  const { status, store } = useCrm();
  const map = {
    idle: { icon: IconCloud, text: 'Enregistré', cls: 'text-slate-500' },
    syncing: { icon: IconRefresh, text: 'Envoi…', cls: 'text-sky-600 [&_svg]:animate-spin' },
    offline: { icon: IconCloudOff, text: `Hors ligne${status.pending ? ` · ${status.pending} en attente` : ''}`, cls: 'text-amber-600' },
    error: { icon: IconAlert, text: status.locked ? 'Verrouillé' : 'Erreur de synchro', cls: 'text-rose-600' },
  } as const;
  const s = status.pending && status.state === 'idle' ? { ...map.syncing, text: `${status.pending} à envoyer` } : map[status.state];
  const Icon = s.icon;
  const title = [status.error, status.lastSync && `Dernière synchro : ${relativeDay(status.lastSync)} à ${new Date(status.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`]
    .filter(Boolean)
    .join('\n');
  return (
    <button
      type="button"
      onClick={() => void (status.pending ? store.flush() : store.refresh())}
      title={title || 'Synchroniser'}
      className={cx('inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium hover:bg-slate-200/60', s.cls)}
    >
      <Icon className="size-4" />
      {!compact && <span>{s.text}</span>}
    </button>
  );
}

function useOverdueCount() {
  const { data, me } = useCrm();
  if (!me) return 0;
  const b = bucketTasks(data.taches.filter((t) => t.assigneId === me.id));
  return b.enRetard.length + b.aujourdhui.length;
}

function SideLink({ item, badge }: { item: NavItem; badge?: ReactNode }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cx(
          'flex items-center gap-3 rounded-lg px-3 py-2 text-[15px] font-medium transition',
          isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
        )
      }
    >
      <item.icon className="size-5" />
      <span className="flex-1">{item.label}</span>
      {badge}
    </NavLink>
  );
}

export function Layout() {
  const { me, status, unseenCount } = useCrm();
  const due = useOverdueCount();
  const { pathname } = useLocation();
  const inMore = pathname === '/plus' || MORE_PATHS.some((p) => pathname.startsWith(p));

  return (
    <div className="min-h-dvh lg:flex">
      {/* Barre latérale (ordinateur) */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white px-3 py-5 lg:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-8" />
          <div className="leading-tight">
            <div className="font-semibold text-slate-900">Prospection</div>
            <div className="text-xs text-slate-500">Associations</div>
          </div>
        </div>
        <nav className="flex flex-col gap-0.5">
          {NAV.map((item) => (
            <SideLink key={item.to} item={item} badge={item.to === '/relances' && <Pill n={due} />} />
          ))}
          <div className="mt-5 mb-1 px-3 text-xs font-semibold tracking-wide text-slate-400 uppercase">Équipe</div>
          {NAV_EQUIPE.map((item) => (
            <SideLink key={item.to} item={item} badge={item.to === '/activite' && <Pill n={unseenCount} tone="brand" />} />
          ))}
          <div className="mt-5" />
          <SideLink item={NAV_REGLAGES} />
        </nav>
        <div className="mt-auto space-y-2 border-t border-slate-100 pt-3">
          <SyncBadge />
          {me && (
            <NavLink to="/reglages" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
              <Avatar name={me.nom} id={me.id} size="sm" />
              <span className="truncate">{me.nom}</span>
            </NavLink>
          )}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* En-tête (téléphone) */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/70 bg-page/90 px-4 py-2 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-6" />
            <span className="font-semibold text-slate-900">Prospection</span>
          </div>
          <SyncBadge compact={status.state === 'idle' && !status.pending} />
        </header>

        <main className="mx-auto max-w-6xl px-4 pt-4 pb-28 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12">
          {/* Un envoi qui échoue doit se voir : sinon on croit avoir enregistré alors que rien ne part. */}
          {status.state === 'error' && !status.locked && status.error && !pathname.startsWith('/reglages') && (
            <div role="alert" className="mb-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200">
              <p>
                <b>{status.pending ? `${status.pending} modification(s) pas encore enregistrée(s).` : 'Erreur de synchronisation.'}</b> {status.error}
              </p>
              <Link to="/reglages" className="mt-1 inline-block font-medium underline">
                Ouvrir les réglages
              </Link>
            </div>
          )}
          <Outlet />
        </main>
      </div>

      {/* Barre d'onglets (téléphone) */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        <div className="grid grid-cols-5">
          {[...NAV.filter((i) => i.mobile !== false), { to: '/plus', label: 'Plus', icon: IconMore }].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : undefined}
              className={({ isActive }) =>
                cx(
                  'relative flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium',
                  isActive || (item.to === '/plus' && inMore) ? 'text-brand-700' : 'text-slate-500',
                )
              }
            >
              <item.icon className="size-6" />
              <span>{'short' in item && item.short ? item.short : item.label}</span>
              {item.to === '/relances' && <Pill n={due} className="absolute top-1 left-1/2 ml-2 text-[10px]" />}
              {item.to === '/plus' && <Pill n={unseenCount} tone="brand" className="absolute top-1 left-1/2 ml-2 text-[10px]" />}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
