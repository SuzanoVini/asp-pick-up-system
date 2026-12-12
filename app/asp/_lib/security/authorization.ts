import type { Db } from '@/asp/_lib/supabase/db';
import { getUserRole } from '@/asp/_lib/supabase/profiles';
import { createClient } from '@/asp/_lib/supabase/server';

export type UserRole = 'owner' | 'staff';

export interface AuthorizedUser {
  id: string;
  role: UserRole;
}

export async function getAuthorizedUser(supabase: Db): Promise<AuthorizedUser> {
  // The token is checked against the project's public signing key here, without a trip to the
  // auth server on every request.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) {
    throw new Error('Not authenticated');
  }

  return {
    id: userId,
    role: (await getUserRole(supabase, userId)) ?? 'staff',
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

/** The signed-in person's role for a page, or null when nobody is signed in. */
export async function currentUserRole(): Promise<UserRole | null> {
  const user = await getAuthorizedUser(await createClient()).catch(() => null);
  return user?.role ?? null;
}
