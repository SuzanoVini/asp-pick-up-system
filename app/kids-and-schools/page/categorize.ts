import type { AttendanceResult } from '@/lib/engine/types';
import type { AttendanceDay } from '@/lib/services/attendance/loadAttendanceDay';
import type { SchoolRow, StudentRow } from '@/lib/services/attendance/rows';

export interface SectionedStudent {
  studentId: string;
  studentName: string;
  schoolName: string;
  schoolId: string;
  status: string;
  dismissalTime: string | null;
  needsBooster: boolean;
  isOnRoute: boolean;
  isDropOffOnly: boolean;
  standardDismissalTime: string;
}

function toItem(
  result: AttendanceResult,
  student: StudentRow,
  school: SchoolRow | undefined
): SectionedStudent {
  const schoolTime = school?.standard_dismissal_time ?? null;
  return {
    studentId: result.studentId,
    studentName: student.name,
    schoolName: school?.name ?? 'Unknown',
    schoolId: student.school_id ?? '',
    status: result.status,
    dismissalTime: result.effectiveDismissalTime ?? student.dismissal_time ?? schoolTime,
    needsBooster: result.needsBooster,
    isOnRoute: false,
    isDropOffOnly: student.drop_off_only ?? false,
    standardDismissalTime: schoolTime ?? '15:00',
  };
}

function sectionFor(item: SectionedStudent) {
  if (item.isDropOffOnly && ['P', 'E', 'ED', 'D'].includes(item.status)) {
    return 'dropOff';
  }
  if (item.status === 'A') {
    return 'absent';
  }
  if (item.status === 'N') {
    return 'notScheduled';
  }
  return ['P', 'E', 'ED'].includes(item.status) ? 'present' : null;
}

export function categorizeStudents({ results, students, schools }: AttendanceDay) {
  const studentMap = new Map(students.map((student) => [student.id, student]));
  const schoolMap = new Map(schools.map((school) => [school.id, school]));
  const sections: Record<'present' | 'dropOff' | 'absent' | 'notScheduled', SectionedStudent[]> = {
    present: [],
    dropOff: [],
    absent: [],
    notScheduled: [],
  };

  for (const result of results) {
    const student = studentMap.get(result.studentId);
    if (!student) {
      continue;
    }
    const item = toItem(result, student, schoolMap.get(student.school_id ?? ''));
    const section = sectionFor(item);
    if (section) {
      sections[section].push(item);
    }
  }

  return sections;
}
