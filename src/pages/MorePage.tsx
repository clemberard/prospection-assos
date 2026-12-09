import { Link } from 'react-router-dom';
import { useCrm } from '../store/CrmContext';
import { Card, PageHeader } from '../components/ui';
import { NAV_EQUIPE } from '../components/Layout';
import { IconChevronRight, IconSettings } from '../components/Icons';

/** Téléphone : les écrans qui ne tiennent pas dans la barre d'onglets. */
export function MorePage() {
  const { unseenCount, data } = useCrm();
  const counts: Record<string, string | undefined> = {
    '/activite': unseenCount ? `${unseenCount} nouveau(x)` : undefined,
    '/reunions': data.reunions.length ? String(data.reunions.length) : undefined,
    '/retours': data.retours.filter((r) => r.statut === 'nouveau').length ? `${data.retours.filter((r) => r.statut === 'nouveau').length} à étudier` : undefined,
    '/modeles': data.modeles.length ? String(data.modeles.length) : undefined,
  };
  const items = [...NAV_EQUIPE, { to: '/reglages', label: 'Réglages', icon: IconSettings }];
  return (
    <>
      <PageHeader title="Plus" />
      <Card className="divide-y divide-slate-100">
        {items.map((item) => (
          <Link key={item.to} to={item.to} className="flex items-center gap-3 px-4 py-3.5 text-[15px] font-medium text-slate-800 active:bg-slate-50">
            <item.icon className="size-5 text-slate-500" />
            <span className="flex-1">{item.label}</span>
            {counts[item.to] && <span className={item.to === '/activite' ? 'text-sm font-semibold text-brand-700' : 'text-sm text-slate-400'}>{counts[item.to]}</span>}
            <IconChevronRight className="size-4 text-slate-400" />
          </Link>
        ))}
      </Card>
    </>
  );
}
