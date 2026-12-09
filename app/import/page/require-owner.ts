import { getAuthorizedUser, requireOwner } from '@/lib/security/authorization';
import { createClient } from '@/lib/supabase/server';

export async function requireOwnerPage() {
  requireOwner(await getAuthorizedUser(await createClient()));
}
