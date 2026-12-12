import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { type AuditFilters, getAuditEvents } from '@/asp/_lib/supabase/audit-events';
import { createClient } from '@/asp/_lib/supabase/server';

export async function loadAuditLog(filters: AuditFilters) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const { data, count } = await getAuditEvents(supabase, filters);
  return { events: data, count };
}
