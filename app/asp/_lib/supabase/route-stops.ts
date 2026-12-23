import type { Db } from '@/asp/_lib/supabase/db';
import type { Update } from './types';

export async function getStopsForRoute(supabase: Db, routeId: string) {
  const { data, error } = await supabase
    .from('asp_route_stops')
    .select('*')
    .eq('route_id', routeId)
    .order('order_index');

  if (error) {
    throw error;
  }
  return data;
}

export async function getStopById(
  supabase: Db,
  stopId: string
): Promise<{ id: string; route_id: string }> {
  const { data, error } = await supabase
    .from('asp_route_stops')
    .select('id, route_id')
    .eq('id', stopId)
    .single();
  if (error) {
    throw error;
  }
  return data;
}

export async function getStopsForPlan(supabase: Db, planId: string) {
  const { data, error } = await supabase
    .from('asp_route_stops')
    .select('*, asp_routes!inner(plan_id, run_number)')
    .eq('asp_routes.plan_id', planId)
    .order('route_id')
    .order('order_index');
  if (error) {
    throw error;
  }
  return data;
}

export async function assignRouteStudent(
  supabase: Db,
  seat: {
    routeId: string;
    studentId: string;
    responsibleStaffId: string | null;
    seatNumber?: number | null | undefined;
  }
) {
  const { data, error } = await supabase.rpc('asp_assign_route_student', {
    p_route_id: seat.routeId,
    p_student_id: seat.studentId,
    p_responsible_staff_id: seat.responsibleStaffId,
    p_seat_number: seat.seatNumber ?? null,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function assignRouteSchoolGroup(supabase: Db, routeId: string, schoolId: string) {
  const { data, error } = await supabase.rpc('asp_assign_route_school_group', {
    p_route_id: routeId,
    p_school_id: schoolId,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function removeRouteStop(supabase: Db, stopId: string) {
  const { data, error } = await supabase.rpc('asp_remove_route_stop', { p_stop_id: stopId });
  if (error) {
    throw error;
  }
  return data;
}

export async function moveRouteStop(
  supabase: Db,
  stopId: string,
  targetRouteId: string,
  seatNumber?: number | null
) {
  const { data, error } = await supabase.rpc('asp_move_route_stop', {
    p_stop_id: stopId,
    p_target_route_id: targetRouteId,
    p_seat_number: seatNumber ?? null,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function repositionRouteStopSeat(supabase: Db, stopId: string, seatNumber: number) {
  const { data, error } = await supabase.rpc('asp_reposition_route_stop_seat', {
    p_stop_id: stopId,
    p_seat_number: seatNumber,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function setStopOrder(
  supabase: Db,
  stopId: string,
  order: string,
  wholeSchool: boolean
) {
  const { error } = await supabase.rpc('asp_set_stop_order', {
    p_stop_id: stopId,
    p_order: order,
    p_whole_school: wholeSchool,
  });
  if (error) {
    throw error;
  }
}

export async function setResponsible(
  supabase: Db,
  stopId: string,
  staffId: string | null,
  wholeSchool: boolean
) {
  const { error } = await supabase.rpc('asp_set_responsible', {
    p_stop_id: stopId,
    p_staff_id: staffId,
    p_whole_school: wholeSchool,
  });
  if (error) {
    throw error;
  }
}

/** Who is seated on a date, and who is responsible for them. */
export async function getSeatsForDate(supabase: Db, date: string) {
  const { data, error } = await supabase
    .from('asp_route_stops')
    .select(
      'student_id, school_id, seat_number, student_name_snapshot, school_name_snapshot, dismissal_time_snapshot, responsible_staff_name_snapshot, asp_routes!inner(id, date, run_number, vehicle_name_snapshot, trip_label, driver_name_snapshot, helper_name_snapshot)'
    )
    .eq('asp_routes.date', date);
  if (error) {
    throw error;
  }
  return data;
}

export async function updateStop(supabase: Db, id: string, input: Update<'asp_route_stops'>) {
  const { data, error } = await supabase
    .from('asp_route_stops')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

/** The van a child last rode from the school they go to, before a date. */
export async function getUsualVehicle(
  supabase: Db,
  child: { id: string; schoolId: string },
  date: string
) {
  const { data, error } = await supabase
    .from('asp_routes')
    .select('vehicle_id, asp_route_stops!inner(student_id, school_id)')
    .eq('asp_route_stops.student_id', child.id)
    .eq('asp_route_stops.school_id', child.schoolId)
    .lt('date', date)
    .order('date', { ascending: false })
    .limit(1);
  if (error) {
    throw error;
  }
  return data[0]?.vehicle_id ?? null;
}
