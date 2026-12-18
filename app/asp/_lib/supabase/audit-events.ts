import type { Db } from '@/asp/_lib/supabase/db';
import type { Json, Row } from './types';

export async function insertAuditEvent(
  supabase: Db,
  input: {
    entity_type: string;
    entity_id: string;
    action: 'create' | 'update' | 'delete';
    changes: Json | null;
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
  action?: Row<'asp_audit_events'>['action'];
  dateFrom?: string;
  dateTo?: string;
}

/** One page of the audit events that match the filters, newest first, and how many match. */
export async function getAuditEvents(
  supabase: Db,
  filters: AuditFilters,
  { page, perPage }: { page: number; perPage: number }
) {
  let query = supabase
    .from('asp_audit_events')
    .select('*', { count: 'exact' })
    .order('performed_at', { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);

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
