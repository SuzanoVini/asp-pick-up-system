'use client';

import { startPlan } from '@/asp/_actions/route-plan';
import { useEdit } from './useEdit';

export function StartPlanButton({ date }: { date: string }) {
  const { run, pending, error } = useEdit();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => startPlan({ date }))}
        className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
      >
        {pending ? 'Starting…' : 'Start this route'}
      </button>
      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
    </>
  );
}
