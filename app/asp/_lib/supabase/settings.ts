import { findInvalidSettings, parseSettings } from '@/asp/_lib/settings/definitions';
import type { Db } from '@/asp/_lib/supabase/db';
import type { Json } from './types';

export async function getSystemSettings(supabase: Db) {
  const { data, error } = await supabase.from('asp_settings').select('key, value');
  if (error) {
    throw error;
  }
  const saved = new Map(data.map((row) => [row.key, row.value]));
  return {
    ...parseSettings(data),
    invalidSettings: findInvalidSettings(data),
    routeOriginAddress: (saved.get('route_origin_address') as string | null) ?? null,
    routeOriginLat: (saved.get('route_origin_lat') as number | null) ?? null,
    routeOriginLng: (saved.get('route_origin_lng') as number | null) ?? null,
  };
}

/** Saves values by key, and logs each one that changed. */
export async function saveSettings(supabase: Db, values: { [key: string]: Json }) {
  const { error } = await supabase.rpc('asp_save_settings', { p_values: values });
  if (error) {
    throw error;
  }
}

export async function resetSetting(supabase: Db, key: string) {
  const { error } = await supabase.rpc('asp_reset_setting', { p_key: key });
  if (error) {
    throw error;
  }
}
