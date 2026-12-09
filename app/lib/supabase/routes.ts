import type { Db } from '@/lib/supabase/db';
import type { ManagedRouteRow } from '../routes/management-types';

export async function getRoutesForPlan(supabase: Db, planId: string): Promise<ManagedRouteRow[]> {
  const { data, error } = await supabase
    .from('asp_routes')
    .select('*')
    .eq('plan_id', planId)
    .order('run_number');
  if (error) {
    throw error;
  }
  return data;
}

export async function createRouteLane(supabase: Db, planId: string) {
  const { data, error } = await supabase.rpc('create_route_lane', { p_plan_id: planId });
  if (error) {
    throw error;
  }
  return data;
}

export async function setRouteVehicle(supabase: Db, routeId: string, vehicleId: string | null) {
  const { data, error } = await supabase.rpc('set_route_vehicle', {
    p_route_id: routeId,
    p_vehicle_id: vehicleId,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function deleteRouteLane(supabase: Db, routeId: string, confirmNonempty: boolean) {
  const { data, error } = await supabase.rpc('delete_route_lane', {
    p_route_id: routeId,
    p_confirm_nonempty: confirmNonempty,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function setTripStaff(
  supabase: Db,
  routeId: string,
  role: 'driver' | 'helper',
  staffId: string | null
) {
  const { error } = await supabase.rpc('asp_set_trip_staff', {
    p_route_id: routeId,
    p_role: role,
    p_staff_id: staffId,
  });
  if (error) {
    throw error;
  }
}

export async function setTripLabel(supabase: Db, routeId: string, label: string) {
  const { error } = await supabase.rpc('asp_set_trip_label', {
    p_route_id: routeId,
    p_label: label,
  });
  if (error) {
    throw error;
  }
}

export async function getRouteById(supabase: Db, id: string) {
  const { data, error } = await supabase.from('asp_routes').select('*').eq('id', id).single();

  if (error) {
    throw error;
  }
  return data;
}

export async function updateRouteTotalDistance(
  supabase: Db,
  id: string,
  totalDistanceKm: number | null
) {
  const { data, error } = await supabase
    .from('asp_routes')
    .update({ total_distance_km: totalDistanceKm })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

/**
 * Records that a route's PDF was generated. Deliberately does NOT change
 * `status`: exporting is the commit point, not a lock. Routes stay editable so
 * a plan can be adjusted and re-exported when the day changes.
 */
export async function markRouteExported(supabase: Db, id: string, userId: string) {
  const { data, error } = await supabase
    .from('asp_routes')
    .update({
      exported_at: new Date().toISOString(),
      exported_by: userId,
    })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}
