import { createClient } from '@/lib/supabase/server';
import { getSystemSettings } from '@/lib/supabase/settings';
import { todayInTimeZone } from '@/lib/utils/dates';
import { type AttendanceDay, loadAttendanceDay } from './loadAttendanceDay';

/** Attendance for the requested date, or for today in the program's time zone. */
export async function loadAttendancePage(
  requestedDate: string | undefined
): Promise<AttendanceDay & { date: string }> {
  const supabase = await createClient();
  const settings = await getSystemSettings(supabase);
  const date = requestedDate ?? todayInTimeZone(settings.timezone);
  return { date, ...(await loadAttendanceDay(supabase, date)) };
}
