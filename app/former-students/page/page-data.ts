import { getSchoolNames } from '@/lib/supabase/schools';
import { createClient } from '@/lib/supabase/server';
import { getFormerStudents } from '@/lib/supabase/students';
import { namesById } from '@/lib/utils/records';

export async function loadFormerStudents() {
  const supabase = await createClient();
  const [students, schools] = await Promise.all([
    getFormerStudents(supabase),
    getSchoolNames(supabase),
  ]);
  return { students, schoolNames: namesById(schools) };
}
