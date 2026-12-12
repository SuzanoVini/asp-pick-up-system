'use client';

import { format, parseISO } from 'date-fns';
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useTransition } from 'react';
import { bulkSetWeek } from '@/asp/_actions/staff-schedule';
import { addDays } from '@/asp/_lib/utils/dates';

interface WeekControlsProps {
  monday: string;
  dates: string[];
  staffIds: string[];
}

const arrowClass = 'rounded-md border border-gray-300 p-1.5 hover:bg-gray-50';

export function WeekControls({ monday, dates, staffIds }: WeekControlsProps) {
  const [isPending, startTransition] = useTransition();
  const friday = parseISO(addDays(monday, 4));
  return (
    <div className="mb-4 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <Link
          href={`/asp/staff-schedule?week=${addDays(monday, -7)}`}
          aria-label="Previous week"
          className={arrowClass}
        >
          <ChevronLeft size={16} />
        </Link>
        <span className="min-w-[200px] text-center text-sm font-medium">
          {format(parseISO(monday), 'MMM d')} - {format(friday, 'MMM d, yyyy')}
        </span>
        <Link
          href={`/asp/staff-schedule?week=${addDays(monday, 7)}`}
          aria-label="Next week"
          className={arrowClass}
        >
          <ChevronRight size={16} />
        </Link>
      </div>
      <button
        type="button"
        disabled={isPending}
        onClick={() => startTransition(() => bulkSetWeek(staffIds, dates, true))}
        className="flex items-center gap-1.5 rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
      >
        <CalendarPlus size={14} />
        Everyone works this week
      </button>
    </div>
  );
}
