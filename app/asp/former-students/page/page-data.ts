import { getSchoolNames } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';
import { getFormerStudents, refreshStatuses } from '@/asp/_lib/supabase/students';
import { namesById } from '@/asp/_lib/utils/records';

export async function loadFormerStudents() {
  const supabase = await createClient();
  await refreshStatuses(supabase);
  const [students, schools] = await Promise.all([
    getFormerStudents(supabase),
    getSchoolNames(supabase),
  ]);
  return { students, schoolNames: namesById(schools) };
}
