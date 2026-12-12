'use client';

import { dismissChanges } from '@/asp/_actions/route-plan';
import type { PlanChange } from '@/asp/_lib/routes/management-types';
import { useEdit } from './useEdit';

const TITLES: Record<PlanChange['kind'], string> = {
  removed: 'removed',
  unseated: 'lost their seat',
  time: 'with a new pickup time',
  staff: 'staff not working',
  vehicle: 'vehicle not in use',
};

interface PlanChangesProps {
  changes: PlanChange[];
  /** Names of children without a seat. */
  toSeat: string[];
  routableCount: number;
}

function summarize(toSeat: string[], routableCount: number): string {
  if (routableCount === 0) {
    return 'No pickups today.';
  }
  return toSeat.length === 0
    ? 'All kids are on the route! :)'
    : `${toSeat.length} to seat: ${toSeat.join(', ')}`;
}

/** What is different today. For information: nothing here blocks editing or export. */
export function PlanChanges({ changes, toSeat, routableCount }: PlanChangesProps) {
  const { run, pending, error } = useEdit();
  const kinds = (Object.keys(TITLES) as PlanChange['kind'][])
    .map((kind) => ({ kind, items: changes.filter((change) => change.kind === kind) }))
    .filter(({ items }) => items.length > 0);

  return (
    <section
      aria-label="Today's changes"
      className={`rounded-lg border p-4 text-sm ${
        toSeat.length > 0 ? 'border-amber-200 bg-amber-50' : 'border-green-200 bg-green-50'
      }`}
    >
      <p className="font-semibold">{summarize(toSeat, routableCount)}</p>
      {kinds.map(({ kind, items }) => (
        <p key={kind} className="mt-1 text-gray-700">
          {items.length} {TITLES[kind]}:{' '}
          {items.map((item) => `${item.subject_name} (${item.detail})`).join(', ')}
        </p>
      ))}
      {changes.length > 0 && (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => dismissChanges({ changeIds: changes.map(({ id }) => id) }))}
          className="mt-2 rounded border border-gray-300 bg-white px-2 py-1 text-xs font-medium hover:bg-gray-50"
        >
          Got it
        </button>
      )}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </section>
  );
}
