import { getGuardiansByName } from '@/asp/_lib/supabase/guardians';
import { getSeatsForDate } from '@/asp/_lib/supabase/route-stops';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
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
