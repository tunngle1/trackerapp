import { useEffect, useState, type ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>;
}

export function ProgressBar({ value, max, className = '', barClass = 'bg-teal-600' }: {
  value: number; max: number; className?: string; barClass?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round((value / Math.max(1, max)) * 100)));
  return (
    <div className={`h-2.5 w-full rounded-full bg-ink/10 overflow-hidden ${className}`}>
      <div className={`h-full rounded-full transition-all duration-500 ${barClass}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function StatChip({ icon, value, label }: { icon?: string; value: string | number; label: string }) {
  return (
    <div className="flex items-center gap-1.5 rounded-full bg-white border border-ink/10 px-3 py-1.5 shadow-sm">
      {icon && <img src={icon} alt="" className="w-5 h-5 object-contain shrink-0" />}
      <span className="font-bold text-sm tabular-nums">{value}</span>
      <span className="text-xs text-ink/60">{label}</span>
    </div>
  );
}

export function PrimaryButton({ children, onClick, disabled, type = 'button', className = '' }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit'; className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`w-full min-h-12 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-bold leading-tight py-3 px-4 shadow-md shadow-teal-900/15 active:scale-[0.98] transition disabled:opacity-40 disabled:pointer-events-none ${className}`}
    >
      {children}
    </button>
  );
}

export function GhostButton({ children, onClick, disabled, type = 'button', className = '' }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit'; className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`min-h-11 rounded-2xl border border-ink/15 bg-white/85 hover:bg-white font-semibold leading-tight py-2.5 px-4 active:scale-[0.98] transition disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}

type BadgeTone = 'teal' | 'orange' | 'amber' | 'stone' | 'violet' | 'sky' | 'red' | 'neutral';

const TONE_MAP: Record<BadgeTone, string> = {
  teal: 'bg-teal-50 text-teal-800 border-teal-200',
  orange: 'bg-orange-50 text-orange-800 border-orange-200',
  amber: 'bg-amber-50 text-amber-900 border-amber-200',
  stone: 'bg-stone-100 text-stone-700 border-stone-200',
  violet: 'bg-violet-50 text-violet-800 border-violet-200',
  sky: 'bg-sky-50 text-sky-800 border-sky-200',
  red: 'bg-red-50 text-red-800 border-red-200',
  neutral: 'bg-ink/5 text-ink/75 border-ink/10',
};

export function Badge({ children, tone = 'neutral', className = '' }: {
  children: ReactNode; tone?: BadgeTone; className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_MAP[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const gridClass =
    options.length === 4
      ? 'grid-cols-2 min-[380px]:grid-cols-4'
      : options.length === 3
        ? 'grid-cols-3'
        : 'grid-cols-2';
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`grid gap-1 rounded-2xl bg-ink/5 p-1 border border-ink/10 ${gridClass} ${className}`}
    >
      {options.map(opt => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`min-h-10 rounded-xl px-2.5 py-2 text-xs min-[380px]:text-sm font-bold whitespace-nowrap transition ${
              active
                ? 'bg-teal-700 text-white shadow-sm'
                : 'text-ink/75 hover:text-ink hover:bg-white/60'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function Disclosure({
  summary,
  children,
  defaultOpen = false,
  className = '',
}: {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  return (
    <details open={defaultOpen} className={`rounded-2xl border border-ink/10 bg-white/70 ${className}`}>
      <summary className="min-h-11 px-3.5 py-2.5 cursor-pointer flex items-center justify-between gap-2 text-sm font-semibold text-ink select-none">
        <span className="min-w-0 flex-1">{summary}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="disclosure-chevron w-4 h-4 shrink-0 text-ink/50 transition-transform duration-200"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </summary>
      <div className="px-3.5 pb-3.5 pt-1 border-t border-ink/5">{children}</div>
    </details>
  );
}

export function ModalSheet({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/45 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-[480px] max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#fbf5e5] border border-ink/15 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-ink/10 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-black leading-tight text-ink">{title}</h2>
            {subtitle && <p className="text-xs text-ink/65 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="Закрыть"
            onClick={onClose}
            className="w-10 h-10 rounded-full border border-ink/15 bg-white flex items-center justify-center text-ink/70 hover:text-ink font-bold shrink-0"
          >
            ✕
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 space-y-4 pb-[max(env(safe-area-inset-bottom),16px)]">
          {children}
        </div>
      </div>
    </div>
  );
}

export function InlineConfirm({
  label,
  confirmText = 'Точно?',
  onConfirm,
  danger = false,
  className = '',
}: {
  label: string;
  confirmText?: string;
  onConfirm: () => void;
  danger?: boolean;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);

  if (!armed) {
    return (
      <GhostButton
        onClick={() => setArmed(true)}
        className={`${danger ? 'text-red-700 border-red-200 hover:bg-red-50' : ''} ${className}`}
      >
        {label}
      </GhostButton>
    );
  }

  return (
    <div className={`inline-flex flex-wrap items-center gap-2 ${className}`}>
      <span className="text-xs font-semibold text-ink/75">{confirmText}</span>
      <button
        type="button"
        onClick={() => { setArmed(false); onConfirm(); }}
        className={`min-h-10 rounded-xl px-3 py-1.5 text-sm font-bold text-white ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-teal-700 hover:bg-teal-800'}`}
      >
        Да, подтвердить
      </button>
      <button
        type="button"
        onClick={() => setArmed(false)}
        className="min-h-10 rounded-xl border border-ink/15 bg-white px-3 py-1.5 text-sm font-semibold text-ink/75"
      >
        Отмена
      </button>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <Card className="p-5 text-center space-y-2">
      <div className="font-bold text-base text-ink">{title}</div>
      <p className="text-sm text-ink/65">{description}</p>
      {action && <div className="pt-2">{action}</div>}
    </Card>
  );
}

export function StatusHelpGuide() {
  return (
    <div className="rounded-2xl border border-ink/10 bg-cream-dark/55 p-3.5 text-xs text-ink/80 space-y-2">
      <div className="font-bold text-ink">Как устроены отметки</div>
      <div className="grid grid-cols-1 gap-1.5">
        <div><span className="font-bold text-orange-700">F — полная цель:</span> выполнена обычная планка (+10 XP, +1 монета).</div>
        <div><span className="font-bold text-teal-800">M — минимум:</span> выполнена минимальная планка (+10 XP, +1 монета).</div>
        <div><span className="font-bold text-amber-800">P — попытка ниже минимума:</span> действие записано как факт, без XP.</div>
        <div><span className="font-bold text-stone-700">S — не было:</span> честная отметка, что сегодня не получилось.</div>
        <div><span className="font-bold text-ink/70">U — нет отметки:</span> срок прошёл, а записи ещё нет. Это не «ноль».</div>
      </div>
    </div>
  );
}
