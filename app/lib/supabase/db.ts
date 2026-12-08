import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './types';

/** The Supabase client, typed with this project's database. */
export type Db = SupabaseClient<Database>;
