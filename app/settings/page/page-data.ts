import { redirect } from 'next/navigation';
import { getUserRole } from '@/lib/supabase/profiles';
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

  if ((await getUserRole(supabase, user.id)) !== 'owner') {
    redirect('/');
  }

  return getSystemSettings(supabase);
}
