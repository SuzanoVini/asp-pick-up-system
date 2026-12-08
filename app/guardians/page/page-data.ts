import { getGuardiansByName } from '@/lib/supabase/guardians';
import { createClient } from '@/lib/supabase/server';
import { getStudentNames } from '@/lib/supabase/students';
import { namesById } from '@/lib/utils/records';

export async function loadGuardians() {
  const supabase = await createClient();
  const [guardians, students] = await Promise.all([
    getGuardiansByName(supabase),
    getStudentNames(supabase),
  ]);
  return { guardians, students, studentNames: namesById(students) };
}
