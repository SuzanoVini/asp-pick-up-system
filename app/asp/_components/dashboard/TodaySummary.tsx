import { AlertCircle, School, Truck, UserCheck, Users, UserX } from 'lucide-react';
import type { Settings } from '@/asp/_lib/settings/definitions';
import { StatCard } from './StatCard';

interface TodaySummaryProps {
  cards: Settings['dashboardCards'];
  schoolsServed: number;
  presentCount: number;
  absentCount: number;
  dropOffCount: number;
  totalExpected: number;
  unroutedCount: number;
}

export function TodaySummary({ cards, ...counts }: TodaySummaryProps) {
  const all = {
    'Schools served': { value: counts.schoolsServed, icon: School },
    Present: { value: counts.presentCount, icon: UserCheck },
    Absent: { value: counts.absentCount, icon: UserX },
    'Drop-off': { value: counts.dropOffCount, icon: Truck },
    'Total expected': {
      value: counts.totalExpected,
      icon: Users,
    },
    'To seat': {
      value: counts.unroutedCount,
      icon: AlertCircle,
      // The one red figure: children still without a seat.
      color: counts.unroutedCount > 0 ? 'text-[var(--accent)]' : 'text-[var(--text)]',
    },
  };
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
      {cards.map((label) => (
        <StatCard key={label} label={label} {...all[label]} />
      ))}
    </div>
  );
}
