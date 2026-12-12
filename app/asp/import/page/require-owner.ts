import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { createClient } from '@/asp/_lib/supabase/server';

export async function requireOwnerPage() {
  requireOwner(await getAuthorizedUser(await createClient()));
}
