import type { AttendanceResult, AttendanceStatus } from '@/lib/engine/types';
import type { AttendanceDay } from '@/lib/services/attendance/loadAttendanceDay';
import type { SchoolRow, StudentRow } from '@/lib/services/attendance/rows';

export interface DailyStudent {
  studentId: string;
  studentName: string;
  schoolName: string;
  status: AttendanceStatus;
  dismissalTime: string | null;
  isUnusualTime: boolean;
  needsBooster: boolean;
  usesHomeDropOff: boolean;
  isOnRoute: boolean;
  reason: string | null;
}

type Section = 'present' | 'dropOff' | 'absent' | 'notScheduled';

// The status alone decides, so every child is on exactly one list.
const SECTION_BY_STATUS: Record<AttendanceStatus, Section> = {
  P: 'present',
  E: 'present',
  ED: 'present',
  D: 'dropOff',
  A: 'absent',
  N: 'notScheduled',
};

function toDailyStudent(
  result: AttendanceResult,
  student: StudentRow | undefined,
  school: SchoolRow | undefined,
  plainTime: string
): DailyStudent {
  return {
    studentId: result.studentId,
    studentName: student?.name ?? 'Unknown',
    schoolName: school?.name ?? 'No school',
    status: result.status,
    dismissalTime: result.dismissalTime,
    isUnusualTime: result.dismissalTime !== null && result.dismissalTime !== plainTime,
    needsBooster: result.needsBooster,
    usesHomeDropOff: student?.uses_home_drop_off ?? false,
    isOnRoute: false,
    reason: result.reason,
  };
}

export function categorizeStudents({ results, students, schools, settings }: AttendanceDay) {
  const studentMap = new Map(students.map((student) => [student.id, student]));
  const schoolMap = new Map(schools.map((school) => [school.id, school]));
  const sections: Record<Section, DailyStudent[]> = {
    present: [],
    dropOff: [],
    absent: [],
    notScheduled: [],
  };
  for (const result of results) {
    const student = studentMap.get(result.studentId);
    const school = schoolMap.get(student?.school_id ?? '');
    const item = toDailyStudent(result, student, school, settings.plainTime);
    sections[SECTION_BY_STATUS[result.status]].push(item);
  }
  return sections;
}
