import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Row, Update } from './types';

export async function getVehicles(supabase: Db, filters?: { isActive?: boolean }) {
  let query = supabase.from('asp_vehicles').select('*').order('sort_order').order('name');

  if (filters?.isActive !== undefined) {
    query = query.eq('is_active', filters.isActive);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

type Dated = Pick<
  Row<'asp_vehicles'>,
  | 'is_active'
  | 'in_use_from'
  | 'in_use_until'
  | 'kids_seats'
  | 'booster_seats'
  | 'seats_change_on'
  | 'next_kids_seats'
  | 'next_booster_seats'
>;

/** The vans as they are on a date: its seats, and active only while in use (asp_vehicles_on). */
export function vehiclesOn<V extends Dated>(vehicles: readonly V[], date: string): V[] {
  return vehicles.map((van) => {
    const changed = van.seats_change_on !== null && date >= van.seats_change_on;
    return {
      ...van,
      is_active:
        van.is_active && date >= (van.in_use_from ?? date) && date <= (van.in_use_until ?? date),
      kids_seats: (changed && van.next_kids_seats) || van.kids_seats,
      booster_seats: changed ? (van.next_booster_seats ?? van.booster_seats) : van.booster_seats,
    };
  });
}

export async function createVehicle(supabase: Db, input: Insert<'asp_vehicles'>) {
  const { data, error } = await supabase.from('asp_vehicles').insert(input).select().single();
  if (error) {
    throw error;
  }
  return data;
}

export async function updateVehicle(supabase: Db, id: string, input: Update<'asp_vehicles'>) {
  const { data, error } = await supabase
    .from('asp_vehicles')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function deleteVehicle(supabase: Db, id: string) {
  const { error } = await supabase.from('asp_vehicles').delete().eq('id', id);
  if (error) {
    throw error;
  }
}
