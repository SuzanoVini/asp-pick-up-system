import type { Db } from '@/lib/supabase/db';
import { getUserRole } from '@/lib/supabase/profiles';

export type UserRole = 'owner' | 'staff';

export interface AuthorizedUser {
  id: string;
  role: UserRole;
}

export async function getAuthorizedUser(supabase: Db): Promise<AuthorizedUser> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Not authenticated');
  }

  return {
    id: user.id,
    role: (await getUserRole(supabase, user.id)) ?? 'staff',
  };
}

export function requireOwner(user: AuthorizedUser): void {
  if (user.role !== 'owner') {
    throw new Error('Owner access required');
  }
}

export function requireAuthenticated(user: AuthorizedUser): void {
  if (!user.id) {
    throw new Error('Authentication required');
  }
}
