'use client';

import { useState } from 'react';
import { previewCalendarRuleAction } from '@/asp/_actions/calendar-rules';
import type { AffectedStudent } from '@/asp/_lib/services/attendance/previewRule';

interface RulePreviewProps {
  ruleId: string | undefined;
  payload: () => Record<string, unknown>;
  /** Other children getting the same rule. */
  alsoFor?: () => string[];
}

function describe({ name, firstDate, days, from, to }: AffectedStudent): string {
  const more = days > 1 ? ` and ${days - 1} more` : '';
  return `${name}: ${from} to ${to} on ${firstDate}${more}`;
}

/** Shows who a rule would change, before it is saved. */
export function RulePreview({ ruleId, payload, alsoFor }: RulePreviewProps) {
  const [affected, setAffected] = useState<AffectedStudent[] | null>(null);
  const [message, setMessage] = useState('');

  async function preview() {
    const result = await previewCalendarRuleAction(ruleId, payload(), alsoFor?.() ?? []);
    setAffected(result.affected ?? null);
    const problem = result.error && Object.values(result.error).flat()[0];
    setMessage(problem ?? (result.affected?.length === 0 ? 'This would not change anyone.' : ''));
  }

  return (
    <div className="mb-4">
      <button
        type="button"
        onClick={() => void preview()}
        className="rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
      >
        See who this affects
      </button>
      <div role="status" className="mt-2 text-sm text-gray-600">
        {message}
        <ul>
          {affected?.map((student) => (
            <li key={student.name}>{describe(student)}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
