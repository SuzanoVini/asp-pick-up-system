import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getSystemSettings } from '@/lib/supabase/settings';

export async function loadSettings() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile, error } = await supabase
    .from('user_profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (profile?.role !== 'owner') {
    redirect('/');
  }

  return getSystemSettings(supabase);
}
