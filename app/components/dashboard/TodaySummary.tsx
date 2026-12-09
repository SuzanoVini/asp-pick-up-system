import { AlertCircle, School, Truck, UserCheck, Users, UserX } from 'lucide-react';
import type { Settings } from '@/lib/settings/definitions';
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
    'Schools served': { value: counts.schoolsServed, icon: School, color: 'text-blue-500' },
    Present: { value: counts.presentCount, icon: UserCheck, color: 'text-green-500' },
    Absent: { value: counts.absentCount, icon: UserX, color: 'text-red-500' },
    'Drop-off': { value: counts.dropOffCount, icon: Truck, color: 'text-gray-500' },
    'Total expected': {
      value: counts.totalExpected,
      icon: Users,
      color: 'text-[var(--color-primary)]',
    },
    'To seat': {
      value: counts.unroutedCount,
      icon: AlertCircle,
      color: counts.unroutedCount > 0 ? 'text-red-500' : 'text-gray-400',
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
