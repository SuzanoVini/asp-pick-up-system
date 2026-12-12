import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import type { z } from 'zod';
import { logger } from '@/asp/_lib/logger';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import type { Db } from '@/asp/_lib/supabase/db';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { refreshRouteDistances } from './refresh-distances';

export interface EditResult {
  error?: string;
}

// What the database functions raise for the owner to read.
const RAISED = 'P0001';

export function explain(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === RAISED && message) {
    return message;
  }
  // Not one written for the owner: keep the details for whoever fixes it.
  logger.error('Route edit failed', error);
  return 'That could not be saved. Please try again.';
}

async function measureTrips(supabase: Db, routeIds: string[]) {
  const { routeOriginLat: lat, routeOriginLng: lng } = await getSystemSettings(supabase);
  const origin = lat !== null && lng !== null ? { lat, lng } : null;
  for (const routeId of new Set(routeIds)) {
    await refreshRouteDistances(supabase, routeId, origin);
  }
}

/**
 * Runs one edit to the route board as an owner. The work returns the trips whose stops changed, and
 * their distances are measured afterwards. Errors are returned, since the message of one that is
 * thrown is hidden in production.
 */
export async function editRoute<T>(
  schema: z.ZodType<T>,
  input: unknown,
  work: (supabase: Db, values: T) => Promise<string[]>
): Promise<EditResult> {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { error: 'That is not a valid change.' };
  }
  try {
    const routeIds = await work(supabase, parsed.data);
    if (routeIds.length > 0) {
      // Best effort: a failed measurement must not fail the edit.
      after(() => measureTrips(supabase, routeIds).catch(() => undefined));
    }
    return {};
  } catch (error) {
    return { error: explain(error) };
  } finally {
    revalidatePath('/asp', 'layout');
  }
}
