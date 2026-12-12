import { getEnrollments } from '@/asp/_lib/supabase/enrollments';
import { createClient } from '@/asp/_lib/supabase/server';
import { getStudentNames } from '@/asp/_lib/supabase/students';
import { namesById } from '@/asp/_lib/utils/records';

export async function loadEnrollments() {
  const supabase = await createClient();
  const [enrollments, students] = await Promise.all([
    getEnrollments(supabase),
    getStudentNames(supabase),
  ]);
  return { enrollments, students, studentNames: namesById(students) };
}
