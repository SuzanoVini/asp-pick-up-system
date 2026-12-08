import { addDays, format, startOfWeek } from 'date-fns';
import { createClient } from '@/lib/supabase/server';
import { getStaff } from '@/lib/supabase/staff';
import { getScheduleForWeek } from '@/lib/supabase/staff-schedule';

export async function loadStaffSchedule() {
  const supabase = await createClient();
  const monday = startOfWeek(new Date(), { weekStartsOn: 1 });
  const weekDates = Array.from({ length: 5 }, (_, i) => format(addDays(monday, i), 'yyyy-MM-dd'));

  const [staff, schedule] = await Promise.all([
    getStaff(supabase),
    getScheduleForWeek(supabase, weekDates),
  ]);
  return {
    staff,
    initialAvailability: schedule.availability,
    initialAssignments: schedule.assignments as unknown as {
      staff_id: string;
      date: string;
      role: string;
      asp_vehicles?: { name: string } | null;
    }[],
    initialWeekStart: format(monday, 'yyyy-MM-dd'),
  };
}
