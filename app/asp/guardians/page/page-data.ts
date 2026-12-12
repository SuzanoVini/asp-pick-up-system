import { getGuardiansByName } from '@/asp/_lib/supabase/guardians';
import { createClient } from '@/asp/_lib/supabase/server';
import { getStudentNames } from '@/asp/_lib/supabase/students';
import { namesById } from '@/asp/_lib/utils/records';

export async function loadGuardians() {
  const supabase = await createClient();
  const [guardians, students] = await Promise.all([
    getGuardiansByName(supabase),
    getStudentNames(supabase),
  ]);
  return { guardians, students, studentNames: namesById(students) };
}
