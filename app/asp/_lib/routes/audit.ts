import type { Db } from '@/asp/_lib/supabase/db';
import type { Json } from '@/asp/_lib/supabase/types';
import { insertAuditEvent } from '../supabase/audit-events';

export async function writeRouteAuditEvent(
  supabase: Db,
  params: {
    entityType: string;
    entityId: string;
    action: 'create' | 'update' | 'delete';
    changes: Json | null;
    performedBy: string;
  }
) {
  return insertAuditEvent(supabase, {
    entity_type: params.entityType,
    entity_id: params.entityId,
    action: params.action,
    changes: params.changes,
    performed_by: params.performedBy,
  });
}
