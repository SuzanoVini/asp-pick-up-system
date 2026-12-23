import { schoolsIn } from '@/asp/_lib/services/attendance/on-date';
import { loadYear } from '@/asp/_lib/services/school-year';
import { getYearSchools } from '@/asp/_lib/supabase/school-years';
import { getSchools } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';

/** The schools with their times in a school year. */
export async function loadSchools(asked?: string) {
  const supabase = await createClient();
  const [{ settings, ...choice }, schools, yearSchools] = await Promise.all([
    loadYear(supabase, asked),
    getSchools(supabase),
    getYearSchools(supabase),
  ]);
  const confirmed = new Set(
    yearSchools
      .filter((row) => row.school_year_id === choice.year.id && row.confirmed_on)
      .map((row) => row.school_id)
  );
  return {
    choice,
    settings,
    schools: schoolsIn(schools, yearSchools, choice.year.id).map((school) => ({
      ...school,
      /** Whether these are the year's own times, or still a copy of the year before's. */
      confirmed: confirmed.has(school.id),
    })),
  };
}

export type ListedSchool = Awaited<ReturnType<typeof loadSchools>>['schools'][number];
