import type { AttendanceStatus } from '@/asp/_lib/engine/types';

const REASONS: Partial<Record<AttendanceStatus, string>> = {
  A: 'Absent',
  N: 'Not scheduled',
  D: 'Drop-off only',
};

/** A child's attendance on the day as it stands now, from the engine, and their school now. */
export interface LiveChild {
  status: AttendanceStatus;
  schoolId: string | null;
}

/** A seated child, and the school their seat collects them from. */
export interface SeatedChild {
  studentId: string;
  schoolId: string;
}

/**
 * Why a seated child should not be on this trip, or null when they should. Read from the day's
 * attendance as it stands now, not the plan's saved copy, which stops updating once trips are sent.
 * No live entry means the child is no longer an active one.
 */
export function notComingReason(live: LiveChild | undefined, seatSchoolId: string): string | null {
  if (!live) {
    return 'No longer active';
  }
  const reason = REASONS[live.status];
  if (reason) {
    return reason;
  }
  if (!live.schoolId) {
    return 'No school set';
  }
  return live.schoolId === seatSchoolId ? null : 'Now at a different school';
}

/**
 * The reason for each seated child who should not be on their trip. On a past day the attendance
 * is recalculated from today's children and schedules, so the reason says so.
 */
export function notComingSeats(
  seated: readonly SeatedChild[],
  live: ReadonlyMap<string, LiveChild>,
  isPast: boolean
): Map<string, string> {
  const flagged = new Map<string, string>();
  for (const { studentId, schoolId } of seated) {
    const reason = notComingReason(live.get(studentId), schoolId);
    if (reason) {
      flagged.set(studentId, isPast ? `${reason}, as things stand now` : reason);
    }
  }
  return flagged;
}
