import { finishing } from '@/asp/renewals/page/rows';
import type { EnrolledRow } from './build';

export interface EnrollmentOfYear extends EnrolledRow {
  school_year_id: string;
  status: string;
  start_date: string;
  end_date: string;
  closed_reason: string | null;
  name: string;
}

interface Year {
  id: string;
  starts_on: string;
  ends_on: string;
  renewals_opened_on: string | null;
}

/**
 * Who has a seat in a year, answered or not. Before a coming year is started, everyone who finishes
 * the one before it counts as not having answered, so September never looks empty.
 */
export function ridersOf<E extends EnrollmentOfYear>(
  rows: readonly E[],
  year: Year,
  before: Year | undefined
): E[] {
  const own = rows.filter((row) => row.school_year_id === year.id);
  const held = own.filter((row) => row.status !== 'cancelled');
  if (year.renewals_opened_on || !before) {
    return held;
  }
  const known = new Set(own.map((row) => row.student_id));
  const finish = finishing(rows, before);
  const last = new Map<string, E>();
  for (const row of rows) {
    const newer = row.end_date > (last.get(row.student_id)?.end_date ?? '');
    const standing = row.school_year_id === before.id && row.status !== 'cancelled';
    if (standing && newer && finish.has(row.student_id) && !known.has(row.student_id)) {
      last.set(row.student_id, row);
    }
  }
  const unasked = [...last.values()].map((row) => ({
    ...row,
    status: 'pending',
    start_date: year.starts_on,
    end_date: year.ends_on,
  }));
  return [...held, ...unasked];
}
