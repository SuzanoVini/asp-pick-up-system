import { getCalendarRules } from '@/asp/_lib/supabase/calendar-rules';
import { getSchoolNames } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';
import { getStudentNames } from '@/asp/_lib/supabase/students';

export async function loadCalendarRules() {
  const supabase = await createClient();
  const [rules, schools, students] = await Promise.all([
    getCalendarRules(supabase),
    getSchoolNames(supabase, 'active'),
    getStudentNames(supabase, 'active'),
  ]);
  return { rules, schools, students };
}
