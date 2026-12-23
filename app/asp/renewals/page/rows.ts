import type { Row } from '@/asp/_lib/supabase/types';
import { addDays } from '@/asp/_lib/utils/dates';
import { groupByStudent } from '@/asp/_lib/utils/records';

type Enrollment = Row<'asp_enrollments'>;

/** What a renewing family's line is about, in the order an owner works through them. */
export type Answer = 'overdue' | 'waiting' | 'coming' | 'not_coming';

/** Who finished a year: enrolled to its end, or until a membership that stopped just before it. */
export function finishing(
  enrollments: readonly {
    student_id: string;
    school_year_id: string;
    status: string;
    end_date: string;
    closed_reason: string | null;
  }[],
  year: { id: string; ends_on: string }
) {
  const last = addDays(year.ends_on, -14);
  return new Set(
    enrollments
      .filter(
        (row) =>
          row.school_year_id === year.id &&
          row.status !== 'cancelled' &&
          row.closed_reason !== 'not_returning' &&
          row.end_date >= last
      )
      .map((row) => row.student_id)
  );
}

export function answerOf(
  { status, reply_by }: Pick<Enrollment, 'status' | 'reply_by'>,
  today: string
): Answer {
  if (status === 'pending') {
    return reply_by && reply_by < today ? 'overdue' : 'waiting';
  }
  return status === 'active' ? 'coming' : 'not_coming';
}

/** Each unanswered family's emails, once, separated for a To field. */
export function emailsOf(
  children: readonly { student_id: string }[],
  guardians: readonly { student_id: string; email: string | null }[]
) {
  const byStudent = groupByStudent(guardians);
  const all = children.flatMap(({ student_id }) =>
    (byStudent[student_id] ?? []).flatMap(({ email }) => (email?.trim() ? [email.trim()] : []))
  );
  return [...new Map(all.map((email) => [email.toLowerCase(), email])).values()];
}

/** Turns the high-school age in the calendar year the school year starts in. */
export const mayStartHighSchool = (
  birthDate: string | null,
  startsOn: string,
  age: number
): boolean =>
  birthDate !== null && Number(startsOn.slice(0, 4)) - Number(birthDate.slice(0, 4)) >= age;
