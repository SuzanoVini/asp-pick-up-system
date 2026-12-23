import { defaultStartDate } from '@/asp/_lib/schemas/add-child';
import { getEnrollments } from '@/asp/_lib/supabase/enrollments';
import { getGuardiansByName } from '@/asp/_lib/supabase/guardians';
import { getGymMemberNames } from '@/asp/_lib/supabase/gym';
import { getSchoolNames } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { getStudents } from '@/asp/_lib/supabase/students';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { groupByStudent } from '@/asp/_lib/utils/records';

export async function loadStudents() {
  const supabase = await createClient();
  const [students, schools, guardians, enrollments, settings, members] = await Promise.all([
    getStudents(supabase),
    getSchoolNames(supabase, 'active'),
    getGuardiansByName(supabase),
    getEnrollments(supabase),
    getSystemSettings(supabase),
    getGymMemberNames(supabase),
  ]);
  return {
    students,
    schools,
    members,
    boosterAge: settings.boosterAge,
    newChild: {
      start_date: defaultStartDate(todayInTimeZone(settings.timezone), settings.programStart),
      end_date: settings.programEnd,
      contract_days: settings.usualDays,
      required: settings.requiredChildFields,
    },
    guardiansByStudent: groupByStudent(guardians),
    enrollmentsByStudent: groupByStudent(enrollments),
  };
}
