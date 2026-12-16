import type { LiveChild } from '@/asp/_lib/routes/not-coming';
import type { AttendanceDay } from './loadAttendanceDay';

/** Each active child's attendance that day, as it stands now, and their school now. */
export function liveChildren({ results, students }: Pick<AttendanceDay, 'results' | 'students'>) {
  const schools = new Map(students.map((student) => [student.id, student.school_id]));
  return new Map<string, LiveChild>(
    results.map((result) => [
      result.studentId,
      { status: result.status, schoolId: schools.get(result.studentId) ?? null },
    ])
  );
}
