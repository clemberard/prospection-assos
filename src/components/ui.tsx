import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ETAPE_LABEL, type Etape } from '../data/schema';
import { initials } from '../domain/crm';
import { IconChevronLeft, IconX } from './Icons';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ------------------------------------------------------------- boutons

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white shadow-sm hover:bg-brand-700 active:bg-brand-700',
  secondary: 'bg-white text-slate-700 ring-1 ring-slate-300 shadow-xs hover:bg-slate-50',
  ghost: 'text-slate-600 hover:bg-slate-100',
  danger: 'bg-white text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50',
};

export function buttonClass(variant: Variant = 'secondary', size: 'sm' | 'md' = 'md') {
  return cx(
    'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition select-none disabled:opacity-50 disabled:pointer-events-none',
    size === 'sm' ? 'h-8 px-2.5 text-sm' : 'h-10 px-3.5 text-[15px]',
    variants[variant],
  );
}

export function Button({ variant, size, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return <button type="button" className={cx(buttonClass(variant, size), className)} {...props} />;
}

// ------------------------------------------------------------- surfaces

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-xl bg-white shadow-card ring-1 ring-slate-900/5', className)}>{children}</div>;
}

export function SectionTitle({ children, action, count }: { children: ReactNode; action?: ReactNode; count?: number }) {
  return (
    <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
      <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
        {children}
        {count !== undefined && <span className="ml-1.5 font-normal text-slate-400">{count}</span>}
      </h2>
      {action}
    </div>
  );
}

export function PageHeader({ title, back, actions, subtitle }: { title: ReactNode; back?: string; actions?: ReactNode; subtitle?: ReactNode }) {
  return (
    <header className="mb-4 flex flex-wrap items-start gap-3 lg:mb-6">
      {back && (
        <Link to={back} className="-ml-1 mt-0.5 rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60" aria-label="Retour">
          <IconChevronLeft className="size-5" />
        </Link>
      )}
      {/* basis : sur un écran étroit, les actions passent sous le titre au lieu de l'écraser. */}
      <div className="min-w-0 flex-1 basis-60">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 lg:text-[28px]">{title}</h1>
        {subtitle && <div className="mt-0.5 text-sm text-slate-500">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center">
      <p className="font-medium text-slate-700">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ------------------------------------------------------------- formulaires

/**
 * Champ libellé. `group` : pour un ensemble de boutons (pastilles, raccourcis),
 * qui ne doit pas être enveloppé dans un <label>.
 */
export function Field({ label, hint, children, className, group }: { label: string; hint?: ReactNode; children: ReactNode; className?: string; group?: boolean }) {
  const content = (
    <>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </>
  );
  return group ? (
    <div role="group" aria-label={label} className={cx('block', className)}>
      {content}
    </div>
  ) : (
    <label className={cx('block', className)}>{content}</label>
  );
}

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-[15px] text-slate-700">
      <input type="checkbox" className="mt-0.5 size-4.5 accent-brand-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

// ------------------------------------------------------------- étapes et membres

export const ETAPE_STYLE: Record<Etape, { badge: string; dot: string }> = {
  a_contacter: { badge: 'bg-slate-100 text-slate-700 ring-slate-200', dot: 'bg-slate-400' },
  contacte: { badge: 'bg-sky-50 text-sky-700 ring-sky-200', dot: 'bg-sky-500' },
  rdv: { badge: 'bg-indigo-50 text-indigo-700 ring-indigo-200', dot: 'bg-indigo-500' },
  essai: { badge: 'bg-violet-50 text-violet-700 ring-violet-200', dot: 'bg-violet-500' },
  negociation: { badge: 'bg-amber-50 text-amber-800 ring-amber-200', dot: 'bg-amber-500' },
  client: { badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500' },
  perdu: { badge: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-400' },
};

export function EtapeBadge({ etape, className }: { etape: Etape; className?: string }) {
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1', ETAPE_STYLE[etape].badge, className)}>
      <span className={cx('size-1.5 rounded-full', ETAPE_STYLE[etape].dot)} />
      {ETAPE_LABEL[etape]}
    </span>
  );
}

const AVATAR_COLORS = ['bg-teal-600', 'bg-indigo-600', 'bg-orange-500', 'bg-pink-600', 'bg-sky-600', 'bg-lime-600'];

export function Avatar({ name, id, size = 'md' }: { name: string; id?: string; size?: 'sm' | 'md' }) {
  const hash = [...(id ?? name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return (
    <span
      title={name}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white',
        AVATAR_COLORS[hash % AVATAR_COLORS.length],
        size === 'sm' ? 'size-6 text-[10px]' : 'size-8 text-xs',
      )}
    >
      {initials(name)}
    </span>
  );
}

// ------------------------------------------------------------- fenêtre modale

/**
 * Fenêtre modale native (<dialog>) : centrée sur ordinateur, en panneau
 * remontant du bas sur téléphone. Échap ferme.
 */
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl bg-white p-0 shadow-lift sm:m-auto sm:max-h-[88dvh] sm:max-w-lg sm:rounded-2xl"
    >
      {open && (
        <div className="flex max-h-[inherit] flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            <button type="button" onClick={onClose} className="-mr-2 rounded-lg p-2 text-slate-400 hover:bg-slate-100" aria-label="Fermer">
              <IconX className="size-5" />
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="safe-bottom flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Banner({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  const tones = {
    info: 'bg-sky-50 text-sky-900 ring-sky-200',
    warn: 'bg-amber-50 text-amber-900 ring-amber-200',
    error: 'bg-rose-50 text-rose-900 ring-rose-200',
  };
  return <div className={cx('rounded-lg px-3.5 py-2.5 text-sm ring-1', tones[tone])}>{children}</div>;
}
