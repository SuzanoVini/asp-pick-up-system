import { cache } from 'react';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';

/** The current settings, read once per page. */
export const loadSettings = cache(async () => getSystemSettings(await createClient()));
