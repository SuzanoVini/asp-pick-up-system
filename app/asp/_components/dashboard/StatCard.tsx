import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: number;
  icon: LucideIcon;
  color?: string;
}

/** A figure set as type on a flat panel, as in the gym app. The colour goes on the figure. */
export function StatCard({
  label,
  value,
  icon: Icon,
  color = 'text-[var(--text)]',
}: StatCardProps) {
  return (
    <div className="card p-4">
      <p className="flex items-center gap-1.5 text-sm text-[var(--muted)]">
        <Icon size={14} aria-hidden />
        {label}
      </p>
      <p className={`num mt-1 text-2xl font-semibold ${color}`}>{value}</p>
    </div>
  );
}
