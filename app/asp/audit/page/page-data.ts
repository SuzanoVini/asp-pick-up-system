import { pageFromParams } from '@/asp/_components/ui/page-sizes';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { type AuditFilters, getAuditEvents } from '@/asp/_lib/supabase/audit-events';
import { createClient } from '@/asp/_lib/supabase/server';

export type AuditParams = AuditFilters & { page?: string; perPage?: string };

export async function loadAuditLog({ page, perPage, ...filters }: AuditParams) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const wanted = pageFromParams({ page, perPage });
  try {
    const { data, count } = await getAuditEvents(supabase, filters, wanted);
    return { events: data, count, ...wanted };
  } catch (error) {
    // PGRST103: a page past the end (an old link, or fewer events after filtering).
    if ((error as { code?: string }).code !== 'PGRST103') {
      throw error;
    }
    const first = { ...wanted, page: 1 };
    const { data, count } = await getAuditEvents(supabase, filters, first);
    return { events: data, count, ...first };
  }
}
