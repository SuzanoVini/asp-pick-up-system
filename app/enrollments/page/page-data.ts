import { getEnrollments } from '@/lib/supabase/enrollments';
import { createClient } from '@/lib/supabase/server';
import { getStudentNames } from '@/lib/supabase/students';
import { namesById } from '@/lib/utils/records';

export async function loadEnrollments() {
  const supabase = await createClient();
  const [enrollments, students] = await Promise.all([
    getEnrollments(supabase),
    getStudentNames(supabase),
  ]);
  return { enrollments, students, studentNames: namesById(students) };
}
