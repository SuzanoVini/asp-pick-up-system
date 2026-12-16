export type AttendanceStatus = 'P' | 'A' | 'N' | 'E' | 'ED' | 'D';

export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri';

export type RuleType =
  | 'District-Wide Break'
  | 'District Pro-D Day'
  | 'School-Specific Holiday'
  | 'School Pro-D Day'
  | 'Early Dismissal'
  | 'Student Temporary Absence'
  | 'Student Recurring Schedule'
  | 'Attends Every Other Week'
  | 'Temporary Day Switch'
  | 'Extra Pickup Day';

export type TargetType = 'all' | 'school' | 'student';

export interface Student {
  id: string;
  name: string;
  schoolId: string;
  dateOfBirth: string | null;
  dismissalTime: string | null;
  earlyDismissalTime: string | null;
  firstPickupDate: string | null;
  status: 'active' | 'pending' | 'former';
}

export interface Enrollment {
  id: string;
  studentId: string;
  startDate: string;
  endDate: string | null;
  /** Every day the child comes. */
  contractDays: DayOfWeek[];
  /** The contract days with no school pickup, only a drive home. */
  dropOffDays: DayOfWeek[];
  status: 'pending' | 'active' | 'cancelled';
}

export interface CalendarRule {
  id: string;
  ruleType: RuleType;
  targetType: TargetType;
  targetStudentId: string | null;
  targetSchoolId: string | null;
  startDate: string;
  endDate: string;
  daysOfWeek: DayOfWeek[] | null;
  switchFromTo: string | null;
  startWeek: 'Absent' | 'Present' | null;
  earlyDismissalTime: string | null;
  isActive: boolean;
}

export interface School {
  id: string;
  name: string;
  standardDismissalTime: string | null;
  earlyDismissalTime: string | null;
  /** Days this school always finishes at a different time. */
  weekdayDismissalTimes: Partial<Record<DayOfWeek, string>>;
}

export interface AttendanceSettings {
  defaultDismissalTime: string;
  defaultEarlyDismissalTime: string;
  /** Children younger than this need a booster. */
  boosterAge: number;
  /** Which time applies when a school's special weekday time and a child's own time differ. */
  specialTimeWins: 'school' | 'student';
}

export interface ManualOverride {
  studentId: string;
  status: AttendanceStatus;
  dismissalTime: string | null;
}

export interface AttendanceInput {
  /** YYYY-MM-DD */
  date: string;
  students: Student[];
  enrollments: Enrollment[];
  rules: CalendarRule[];
  schools: School[];
  settings: AttendanceSettings;
  overrides: ManualOverride[];
}

export interface AttendanceResult {
  studentId: string;
  status: AttendanceStatus;
  /** HH:MM, or null when the child is not coming. */
  dismissalTime: string | null;
  needsBooster: boolean;
  appliedRules: string[];
  /** Why the child is not scheduled, when the normal week does not explain it. */
  reason: string | null;
  warnings: string[];
  isManualOverride: boolean;
  /** What was set by hand and saved, even when the day no longer allows it (then it is ignored). */
  savedOverride: ManualOverride | null;
  /** The week with switched and extra days, before absences, closures, early dismissals and hand changes. */
  scheduledStatus: AttendanceStatus;
  /** The pickup time set by hand, if any. */
  manualTime: string | null;
}
