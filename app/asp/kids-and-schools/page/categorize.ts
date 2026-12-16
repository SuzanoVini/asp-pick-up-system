import type { AttendanceResult, AttendanceStatus } from '@/asp/_lib/engine/types';
import type { AttendanceDay } from '@/asp/_lib/services/attendance/loadAttendanceDay';
import type { SchoolRow, StudentRow } from '@/asp/_lib/services/attendance/rows';

export interface DailyStudent {
  studentId: string;
  studentName: string;
  schoolName: string;
  schoolAddress: string | null;
  responsible: string | null;
  /** The vehicle and trip the child rides in, if seated. */
  trip: string | null;
  isManualOverride: boolean;
  status: AttendanceStatus;
  /** Before anything set by hand; decides which statuses can be chosen. */
  scheduledStatus: AttendanceStatus;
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

export interface SeatedStudent {
  student_id: string;
  responsible_staff_name_snapshot: string | null;
  asp_routes?: { vehicle_name_snapshot: string | null; trip_label: string | null } | null;
}

function tripName(seat: SeatedStudent | undefined) {
  const route = seat?.asp_routes;
  return route ? [route.vehicle_name_snapshot, route.trip_label].filter(Boolean).join(' ') : null;
}

interface Details {
  student: StudentRow | undefined;
  school: SchoolRow | undefined;
  seat: SeatedStudent | undefined;
  plainTime: string;
}

function toDailyStudent(result: AttendanceResult, details: Details): DailyStudent {
  const { student, school, seat, plainTime } = details;
  return {
    studentId: result.studentId,
    studentName: student?.name ?? 'Unknown',
    schoolName: school?.name ?? 'No school',
    schoolAddress: school?.address ?? null,
    responsible: seat?.responsible_staff_name_snapshot ?? null,
    trip: tripName(seat),
    isManualOverride: result.isManualOverride,
    status: result.status,
    scheduledStatus: result.scheduledStatus,
    dismissalTime: result.dismissalTime,
    isUnusualTime: result.dismissalTime !== null && result.dismissalTime !== plainTime,
    needsBooster: result.needsBooster,
    usesHomeDropOff: student?.uses_home_drop_off ?? false,
    isOnRoute: seat !== undefined,
    reason: result.reason,
  };
}

export function categorizeStudents(
  { results, students, schools, settings }: AttendanceDay,
  seats: readonly SeatedStudent[]
) {
  const seatMap = new Map(seats.map((seat) => [seat.student_id, seat]));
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
    const item = toDailyStudent(result, {
      student,
      school,
      seat: seatMap.get(result.studentId),
      plainTime: settings.plainTime,
    });
    sections[SECTION_BY_STATUS[result.status]].push(item);
  }
  return sections;
}
