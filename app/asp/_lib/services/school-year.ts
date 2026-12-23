import type { Db } from '@/asp/_lib/supabase/db';
import { getSchoolYears } from '@/asp/_lib/supabase/school-years';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import type { Row } from '@/asp/_lib/supabase/types';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { chooseYear } from '@/asp/_lib/utils/school-year';

/** The school year a planning screen is about, and the others to switch to. */
export async function loadYear(supabase: Db, asked?: string) {
  const [years, settings] = await Promise.all([
    getSchoolYears(supabase),
    getSystemSettings(supabase),
  ]);
  const today = todayInTimeZone(settings.timezone);
  return { years, settings, today, ...chooseYear(years, today, asked) };
}

export type YearChoice = Omit<Awaited<ReturnType<typeof loadYear>>, 'settings'>;

/**
 * The enrollment that says how a child attends in a year: the one running now, else the next, else
 * the last. One marked Not coming only when there is nothing else.
 */
export function enrollmentIn<
  E extends Pick<Row<'asp_enrollments'>, 'status' | 'start_date' | 'end_date' | 'school_year_id'>,
>(enrollments: readonly E[], yearId: string, today: string): E | undefined {
  const theirs = enrollments
    .filter((enrollment) => enrollment.school_year_id === yearId)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const standing = theirs.filter((enrollment) => enrollment.status !== 'cancelled');
  return standing.find((item) => item.end_date >= today) ?? standing.at(-1) ?? theirs.at(-1);
}
