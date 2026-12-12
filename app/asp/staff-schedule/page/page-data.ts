import { worksOn } from '@/asp/_lib/routes/staff-days';
import { isoDateSchema } from '@/asp/_lib/schemas/route-management-schemas';
import { loadSettings } from '@/asp/_lib/settings/load';
import { createClient } from '@/asp/_lib/supabase/server';
import { getStaff } from '@/asp/_lib/supabase/staff';
import { getAvailability, getTripStaff } from '@/asp/_lib/supabase/staff-schedule';
import { addDays, startOfWeek, todayInTimeZone } from '@/asp/_lib/utils/dates';

type Trip = Awaited<ReturnType<typeof getTripStaff>>[number];

function describeTrips(trips: Trip[], staffId: string): string[] {
  return trips.flatMap((trip) => {
    const vehicle = trip.vehicle_name_snapshot ?? 'No vehicle';
    return [
      ...(trip.driver_staff_id === staffId ? [`driver - ${vehicle}`] : []),
      ...(trip.helper_staff_id === staffId ? [`helper - ${vehicle}`] : []),
    ];
  });
}

/** The week containing a date, or this week. */
export async function loadStaffSchedule(week: string | undefined) {
  const [supabase, settings] = await Promise.all([createClient(), loadSettings()]);
  const today = todayInTimeZone(settings.timezone);
  const monday = startOfWeek(isoDateSchema.safeParse(week).data ?? today);
  const dates = Array.from({ length: 5 }, (_, day) => addDays(monday, day));
  const [staff, exceptions, trips] = await Promise.all([
    getStaff(supabase, { isActive: true }),
    getAvailability(supabase, dates),
    getTripStaff(supabase, dates),
  ]);
  const byDay = new Map(exceptions.map((row) => [`${row.staff_id} ${row.date}`, row.is_available]));

  return {
    monday,
    dates,
    staff: staff.map((member) => ({
      id: member.id,
      name: member.name,
      roles: member.capabilities.join('/'),
      days: dates.map((date) => ({
        date,
        isWorking: worksOn(member, date, byDay.get(`${member.id} ${date}`)),
        trips: describeTrips(
          trips.filter((trip) => trip.date === date),
          member.id
        ),
      })),
    })),
  };
}

export type StaffWeek = Awaited<ReturnType<typeof loadStaffSchedule>>;
