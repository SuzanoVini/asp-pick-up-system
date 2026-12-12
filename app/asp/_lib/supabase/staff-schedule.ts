import type { StaffOnDate } from '@/asp/_lib/routes/management-types';
import { worksOn } from '@/asp/_lib/routes/staff-days';
import type { Db } from '@/asp/_lib/supabase/db';
import { getStaff } from './staff';

/** Every staff member, and whether they work on a date. */
export async function getStaffForDate(supabase: Db, date: string): Promise<StaffOnDate[]> {
  const [staff, exceptions] = await Promise.all([
    getStaff(supabase),
    getAvailability(supabase, [date]),
  ]);
  const byStaff = new Map(exceptions.map((row) => [row.staff_id, row.is_available]));
  return staff.map((member) => ({
    id: member.id,
    name: member.name,
    capabilities: member.capabilities,
    isWorking: worksOn(member, date, byStaff.get(member.id)),
  }));
}

/** Days when someone works or not, unlike their usual week. */
export async function getAvailability(supabase: Db, dates: string[]) {
  const { data, error } = await supabase
    .from('asp_staff_availability')
    .select('staff_id, date, is_available')
    .in('date', dates);
  if (error) {
    throw error;
  }
  return data;
}

export async function setAvailability(
  supabase: Db,
  staffIds: string[],
  dates: string[],
  isAvailable: boolean
) {
  const rows = staffIds.flatMap((staffId) =>
    dates.map((date) => ({ staff_id: staffId, date, is_available: isAvailable }))
  );
  const { error } = await supabase
    .from('asp_staff_availability')
    .upsert(rows, { onConflict: 'staff_id,date' });
  if (error) {
    throw error;
  }
}

/** Who drives or helps on which trip. */
export async function getTripStaff(supabase: Db, dates: string[]) {
  const { data, error } = await supabase
    .from('asp_routes')
    .select('date, vehicle_name_snapshot, driver_staff_id, helper_staff_id')
    .in('date', dates)
    .order('run_number');
  if (error) {
    throw error;
  }
  return data;
}
