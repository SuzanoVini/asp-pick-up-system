import { getEnrollments } from '@/lib/supabase/enrollments';
import { getGuardiansByName } from '@/lib/supabase/guardians';
import { getSchoolNames } from '@/lib/supabase/schools';
import { createClient } from '@/lib/supabase/server';
import { getSystemSettings } from '@/lib/supabase/settings';
import { getStudents } from '@/lib/supabase/students';
import { groupByStudent } from '@/lib/utils/records';

export async function loadStudents() {
  const supabase = await createClient();
  const [students, schools, guardians, enrollments, settings] = await Promise.all([
    getStudents(supabase),
    getSchoolNames(supabase, 'active'),
    getGuardiansByName(supabase),
    getEnrollments(supabase),
    getSystemSettings(supabase),
  ]);
  return {
    students,
    schools,
    boosterAge: settings.boosterAge,
    guardiansByStudent: groupByStudent(guardians),
    enrollmentsByStudent: groupByStudent(enrollments),
  };
}
