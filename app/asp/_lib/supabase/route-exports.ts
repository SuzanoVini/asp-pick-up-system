import type { RouteDocument } from '@/asp/_lib/routes/route-document';
import type { Db } from '@/asp/_lib/supabase/db';
import type { Json } from './types';

/** Each trip's exports, newest first. */
export async function getExports(supabase: Db, routeIds: string[]) {
  const { data, error } = await supabase
    .from('asp_route_exports')
    .select('id, route_id, version, fingerprint, filename, created_at')
    .in('route_id', routeIds)
    .order('version', { ascending: false });
  if (error) {
    throw error;
  }
  return data;
}

export async function getExport(supabase: Db, id: string) {
  const { data, error } = await supabase
    .from('asp_route_exports')
    .select('filename, document')
    .eq('id', id)
    .single();
  if (error) {
    throw error;
  }
  return { filename: data.filename, document: data.document as unknown as RouteDocument };
}

/** Saves an export, or returns the trip's latest when nothing changed. */
export async function saveExport(
  supabase: Db,
  routeId: string,
  saved: {
    fingerprint: string;
    filename: string;
    document: RouteDocument;
    reason: string | null;
    /** The staff and seats that were checked, which must still be the trip's. */
    checked: Json;
  }
) {
  const { data, error } = await supabase.rpc('asp_save_export', {
    p_route_id: routeId,
    p_fingerprint: saved.fingerprint,
    p_filename: saved.filename,
    p_document: saved.document as unknown as Json,
    p_override_reason: saved.reason,
    p_checked: saved.checked,
  });
  if (error) {
    throw error;
  }
  return { filename: data.filename, document: data.document as unknown as RouteDocument };
}
