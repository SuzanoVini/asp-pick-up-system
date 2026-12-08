import { getAuthorizedUser, requireOwner } from '@/lib/security/authorization';
import { type AuditFilters, getAuditEvents } from '@/lib/supabase/audit-events';
import { createClient } from '@/lib/supabase/server';

export async function loadAuditLog(filters: AuditFilters) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const { data, count } = await getAuditEvents(supabase, filters);
  return { events: data, count };
}
