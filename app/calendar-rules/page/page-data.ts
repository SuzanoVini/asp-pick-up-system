import { getCalendarRules } from '@/lib/supabase/calendar-rules';
import { getSchoolNames } from '@/lib/supabase/schools';
import { createClient } from '@/lib/supabase/server';
import { getStudentNames } from '@/lib/supabase/students';

export async function loadCalendarRules() {
  const supabase = await createClient();
  const [rules, schools, students] = await Promise.all([
    getCalendarRules(supabase),
    getSchoolNames(supabase, 'active'),
    getStudentNames(supabase, 'active'),
  ]);
  return { rules, schools, students };
}
