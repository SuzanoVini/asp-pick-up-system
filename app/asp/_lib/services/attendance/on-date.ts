import type { Row } from '@/asp/_lib/supabase/types';
import { yearOn } from '@/asp/_lib/utils/school-year';
import type { EnrollmentRow, SchoolRow, StudentRow } from './rows';

type YearRow = Row<'asp_school_years'>;
type YearSchoolRow = Row<'asp_school_year_schools'>;

/** How a child attends, as their enrollment for a period says. */
export function attendsAs({
  school_id,
  dismissal_time,
  early_dismissal_time,
  home_address,
  uses_home_drop_off,
  first_pickup_date,
}: Pick<
  EnrollmentRow,
  | 'dismissal_time'
  | 'early_dismissal_time'
  | 'home_address'
  | 'uses_home_drop_off'
  | 'first_pickup_date'
> & { school_id: string | null }) {
  return {
    school_id,
    dismissal_time,
    early_dismissal_time,
    home_address,
    uses_home_drop_off,
    first_pickup_date,
  };
}

/** A year's own times for its schools. One without any uses the times on the school. */
export function schoolsIn<S extends SchoolRow>(
  schools: readonly S[],
  yearSchools: readonly YearSchoolRow[],
  yearId: string | undefined
): S[] {
  const times = new Map(
    yearSchools.filter((row) => row.school_year_id === yearId).map((row) => [row.school_id, row])
  );
  return schools.map((school) => {
    const own = times.get(school.id);
    return own
      ? {
          ...school,
          standard_dismissal_time: own.standard_dismissal_time,
          early_dismissal_time: own.early_dismissal_time,
          weekday_dismissal_times: own.weekday_dismissal_times,
        }
      : school;
  });
}

export interface DatedRows<S extends StudentRow = StudentRow> {
  students: S[];
  /** Confirmed ones, of any year. */
  enrollments: EnrollmentRow[];
  schools: SchoolRow[];
  years: YearRow[];
  yearSchools: YearSchoolRow[];
}

/**
 * The children listed on a date and their schools, as they are on it: the enrollment running that
 * day, else the next one that year. After the last one ends a child is on no list. The database's
 * asp_children_on does the same for the sheets.
 */
export function rowsOn<S extends StudentRow>(rows: DatedRows<S>, date: string) {
  const year = yearOn(rows.years, date);
  const current = new Map<string, EnrollmentRow>();
  for (const enrollment of rows.enrollments) {
    const known = current.get(enrollment.student_id);
    if (
      enrollment.school_year_id === year?.id &&
      enrollment.end_date >= date &&
      !(known && known.start_date < enrollment.start_date)
    ) {
      current.set(enrollment.student_id, enrollment);
    }
  }
  return {
    students: rows.students.flatMap((student) => {
      const enrollment = current.get(student.id);
      return enrollment ? [{ ...student, ...attendsAs(enrollment) }] : [];
    }),
    schools: schoolsIn(rows.schools, rows.yearSchools, year?.id),
  };
}
