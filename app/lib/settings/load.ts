import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getSystemSettings } from '@/lib/supabase/settings';

/** The current settings, read once per page. */
export const loadSettings = cache(async () => getSystemSettings(await createClient()));
