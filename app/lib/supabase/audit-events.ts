import type { SupabaseClient } from '@supabase/supabase-js';

export async function insertAuditEvent(
  supabase: SupabaseClient,
  input: {
    entity_type: string;
    entity_id: string;
    action: 'create' | 'update' | 'delete';
    changes: Record<string, unknown> | null;
    performed_by: string;
  }
) {
  const { data, error } = await supabase
    .from('asp_audit_events')
    .insert({
      ...input,
      performed_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export interface AuditFilters {
  entityType?: string;
  action?: string;
  dateFrom?: string;
  dateTo?: string;
}

/** The latest 100 audit events that match the filters, and how many match in total. */
export async function getAuditEvents(supabase: SupabaseClient, filters: AuditFilters) {
  let query = supabase
    .from('asp_audit_events')
    .select('*', { count: 'exact' })
    .order('performed_at', { ascending: false })
    .limit(100);

  if (filters.entityType) {
    query = query.eq('entity_type', filters.entityType);
  }
  if (filters.action) {
    query = query.eq('action', filters.action);
  }
  if (filters.dateFrom) {
    query = query.gte('performed_at', filters.dateFrom);
  }
  if (filters.dateTo) {
    query = query.lte('performed_at', `${filters.dateTo}T23:59:59`);
  }

  const { data, error, count } = await query;
  if (error) {
    throw error;
  }
  return { data, count };
}
