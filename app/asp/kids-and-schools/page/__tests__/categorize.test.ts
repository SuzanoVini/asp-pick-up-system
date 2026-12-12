import type { AttendanceStatus } from '@/asp/_lib/engine/types';
import type { AttendanceDay } from '@/asp/_lib/services/attendance/loadAttendanceDay';
import { categorizeStudents } from '../categorize';

const statuses: AttendanceStatus[] = ['P', 'E', 'ED', 'D', 'A', 'N'];

function day(dismissalTime = '15:00'): AttendanceDay {
  return {
    results: statuses.map((status) => ({
      studentId: status,
      status,
      dismissalTime,
      needsBooster: false,
      appliedRules: [],
      reason: null,
      warnings: [],
      isManualOverride: true,
      manualTime: null,
    })),
    students: statuses.map((id) => ({ id, name: `Student ${id}`, school_id: null })),
    schools: [],
    rules: [],
    settings: { plainTime: '15:00' },
  } as unknown as AttendanceDay;
}

describe('categorizeStudents', () => {
  it('puts every child on exactly one list, decided by status alone', () => {
    const lists = categorizeStudents(day(), []);
    const ids = (list: { studentId: string }[]) => list.map((student) => student.studentId);
    expect(ids(lists.present)).toEqual(['P', 'E', 'ED']);
    expect(ids(lists.dropOff)).toEqual(['D']);
    expect(ids(lists.absent)).toEqual(['A']);
    expect(ids(lists.notScheduled)).toEqual(['N']);
    expect(Object.values(lists).flat()).toHaveLength(statuses.length);
  });

  it('highlights any time other than the usual one', () => {
    expect(categorizeStudents(day('15:00'), []).present[0]?.isUnusualTime).toBe(false);
    expect(categorizeStudents(day('14:00'), []).present[0]?.isUnusualTime).toBe(true);
  });

  it('follows the usual time setting', () => {
    const later = day('15:30');
    later.settings.plainTime = '15:30';
    expect(categorizeStudents(later, []).present[0]?.isUnusualTime).toBe(false);
  });

  it('knows who is seated, and with whom', () => {
    const seats = [
      {
        student_id: 'E',
        responsible_staff_name_snapshot: 'Driver One',
        asp_routes: { vehicle_name_snapshot: 'Van', trip_label: '2nd' },
      },
    ];
    const { present } = categorizeStudents(day(), seats);
    expect(present.map((student) => student.isOnRoute)).toEqual([false, true, false]);
    expect(present[1]?.responsible).toBe('Driver One');
    expect(present.map((student) => student.trip)).toEqual([null, 'Van 2nd', null]);
  });
});
