import { defaultStartDate } from '@/asp/_lib/schemas/add-child';
import { loadYear } from '@/asp/_lib/services/school-year';
import { getEnrollments } from '@/asp/_lib/supabase/enrollments';
import { getSchoolNames } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';
import { getStudentNames } from '@/asp/_lib/supabase/students';
import { namesById } from '@/asp/_lib/utils/records';

/** The enrollments of a school year. */
export async function loadEnrollments(asked?: string) {
  const supabase = await createClient();
  const [{ settings: _settings, ...choice }, enrollments, students, schools] = await Promise.all([
    loadYear(supabase, asked),
    getEnrollments(supabase),
    getStudentNames(supabase),
    getSchoolNames(supabase),
  ]);
  const names = namesById(students);
  return {
    choice,
    today: choice.today,
    isPast: choice.isPast,
    // The database starts from how the child attends now, so a new one asks only for the days.
    newDates: {
      start_date: defaultStartDate(choice.today, choice.year.starts_on),
      end_date: choice.year.ends_on,
    },
    enrollments: enrollments
      .filter((enrollment) => enrollment.school_year_id === choice.year.id)
      .map((enrollment) => ({ ...enrollment, name: names[enrollment.student_id] ?? '-' })),
    students,
    schools,
  };
}

export type ListedEnrollment = Awaited<ReturnType<typeof loadEnrollments>>['enrollments'][number];
