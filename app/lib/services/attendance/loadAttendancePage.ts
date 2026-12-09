import { getGuardiansByName } from '@/lib/supabase/guardians';
import { getSeatsForDate } from '@/lib/supabase/route-stops';
import { createClient } from '@/lib/supabase/server';
import { getSystemSettings } from '@/lib/supabase/settings';
import { todayInTimeZone } from '@/lib/utils/dates';
import { type AttendanceDay, loadAttendanceDay } from './loadAttendanceDay';

type Parent = Awaited<ReturnType<typeof getGuardiansByName>>[number];
type SeatRow = Awaited<ReturnType<typeof getSeatsForDate>>[number];

/** Attendance, and who is seated, for the requested date, or for today in the program's time zone. */
export async function loadAttendancePage(
  requestedDate: string | undefined
): Promise<AttendanceDay & { date: string; seats: SeatRow[]; parents: Parent[] }> {
  const supabase = await createClient();
  const settings = await getSystemSettings(supabase);
  const date = requestedDate ?? todayInTimeZone(settings.timezone);
  const [day, seats, parents] = await Promise.all([
    loadAttendanceDay(supabase, date),
    getSeatsForDate(supabase, date),
    getGuardiansByName(supabase),
  ]);
  return { date, seats, parents, ...day };
}
