import type { Row } from '@/lib/supabase/types';
import { weekdayOf } from '@/lib/utils/dates';

type Staff = Pick<Row<'asp_staff'>, 'is_active' | 'standing_days'>;

/** Whether someone works on a date: that date's exception, or else their usual weekdays. */
export function worksOn(staff: Staff, date: string, exception: boolean | undefined): boolean {
  const weekday = weekdayOf(date);
  const usual = weekday !== null && staff.standing_days.includes(weekday);
  return staff.is_active && (exception ?? usual);
}
