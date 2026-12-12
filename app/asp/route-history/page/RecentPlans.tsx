import { format } from 'date-fns';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import type { RoutePlanRow } from '@/asp/_lib/routes/management-types';

interface RecentPlansProps {
  plans: RoutePlanRow[];
  selectedDate: string | null;
}

export function RecentPlans({ plans, selectedDate }: RecentPlansProps) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white">
      <div className="border-b border-gray-100 px-4 py-3">
        <h2 className="font-semibold text-gray-950">Recent Plans</h2>
      </div>
      <div className="divide-y divide-gray-100">
        {plans.length === 0 && <p className="px-4 py-3 text-sm text-gray-500">No plans yet.</p>}
        {plans.map((recent) => (
          <Link
            key={recent.id}
            href={`/asp/route-history?date=${recent.plan_date}`}
            className={`flex items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-gray-50 ${
              recent.plan_date === selectedDate ? 'bg-gray-50 font-medium' : ''
            }`}
          >
            <span>{format(new Date(`${recent.plan_date}T00:00:00`), 'MMM d, yyyy')}</span>
            <CheckCircle2 size={15} className="text-green-600" />
          </Link>
        ))}
      </div>
    </div>
  );
}
