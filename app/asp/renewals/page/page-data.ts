import { enrollmentIn, loadYear } from '@/asp/_lib/services/school-year';
import { getCalendarRules } from '@/asp/_lib/supabase/calendar-rules';
import { getEnrollments } from '@/asp/_lib/supabase/enrollments';
import { getGuardiansByName } from '@/asp/_lib/supabase/guardians';
import { getYearSchools } from '@/asp/_lib/supabase/school-years';
import { getSchools } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';
import { getStudents, refreshStatuses } from '@/asp/_lib/supabase/students';
import { getWaitlist } from '@/asp/_lib/supabase/waitlist';
import { groupByStudent, namesById } from '@/asp/_lib/utils/records';
import { yearName } from '@/asp/_lib/utils/school-year';
import { siblingNames } from '@/asp/kids-and-schools/page/siblings';
import { type Answer, answerOf, emailsOf, finishing, mayStartHighSchool } from './rows';

const ORDER: Answer[] = ['overdue', 'waiting', 'coming', 'not_coming'];

/** The days on the waitlist, and the school when it is another one. */
const asksFor = (
  request: { intended_days: string[] | null; school_id: string | null },
  schoolId: string,
  names: Record<string, string>
) => ({
  days: request.intended_days ?? [],
  school: request.school_id === schoolId ? null : (names[request.school_id ?? ''] ?? null),
});

/** The families asked about a school year: the next one, unless another is chosen. */
export async function loadRenewals(asked?: string) {
  const supabase = await createClient();
  await refreshStatuses(supabase);
  const [choice, enrollments, students, schools, yearSchools, guardians, waitlist, rules] =
    await Promise.all([
      loadYear(supabase, asked),
      getEnrollments(supabase),
      getStudents(supabase),
      getSchools(supabase),
      getYearSchools(supabase),
      getGuardiansByName(supabase),
      getWaitlist(supabase),
      getCalendarRules(supabase),
    ]);
  const { years, today, settings } = choice;
  const year = asked ? choice.year : (years.find((item) => item.starts_on > today) ?? choice.year);
  const before = years.filter((item) => item.ends_on < year.starts_on).at(-1);
  const schoolNames = namesById(schools);
  const siblings = siblingNames(guardians, students);
  const requests = groupByStudent(
    waitlist.flatMap(({ student_id, wanted_days, ...entry }) =>
      student_id && wanted_days && entry.school_year_id === year.id && entry.status !== 'enrolled'
        ? [{ student_id, wanted_days, ...entry }]
        : []
    )
  );
  const byStudent = groupByStudent(enrollments);
  const rows = students.flatMap((student) => {
    const own = enrollmentIn(byStudent[student.id] ?? [], year.id, today);
    // A family who joined for this year was never asked: they said yes by signing up.
    if (!(own && (own.renewed_from || own.status === 'pending'))) {
      return [];
    }
    const request = requests[student.id]?.find((entry) => entry.status !== 'declined');
    return [
      {
        id: own.id,
        student_id: student.id,
        name: student.name,
        school_id: own.school_id,
        school: schoolNames[own.school_id] ?? '-',
        days: own.contract_days,
        answer: answerOf(own, today),
        closed_reason: own.closed_reason,
        asked_on: own.asked_on,
        reply_by: own.reply_by,
        paperwork_done_on: own.paperwork_done_on,
        siblings: (siblings[student.id] ?? []).map(({ name }) => name),
        highSchool: mayStartHighSchool(
          student.date_of_birth,
          year.starts_on,
          settings.highSchoolAge
        ),
        request: request ? asksFor(request, own.school_id, schoolNames) : null,
      },
    ];
  });
  rows.sort(
    (a, b) => ORDER.indexOf(a.answer) - ORDER.indexOf(b.answer) || a.name.localeCompare(b.name)
  );
  const unanswered = rows.filter((row) => row.answer === 'overdue' || row.answer === 'waiting');
  const confirmed = new Set(
    yearSchools
      .filter((item) => item.school_year_id === year.id && item.confirmed_on)
      .map((item) => item.school_id)
  );
  const { settings: _settings, ...shown } = choice;
  return {
    choice: { ...shown, year, isPast: year.ends_on < today },
    year: { ...year, name: yearName(year) },
    today,
    /** Who would be asked. Nobody when the year before can't be renewed from. */
    toAsk: before ? finishing(enrollments, before).size : 0,
    rows,
    emails: emailsOf(unanswered, guardians),
    /** Whose family those emails reach: only they can be marked asked. */
    emailed: unanswered.filter((row) => emailsOf([row], guardians).length > 0).map(({ id }) => id),
    schools: schools
      .filter((school) => school.status === 'active')
      .map(({ id, name }) => ({ id, name })),
    unconfirmedSchools: [...new Set(rows.map((row) => row.school_id))]
      .filter((id) => !confirmed.has(id))
      .map((id) => schoolNames[id] ?? '-')
      .sort(),
    schedules: rules
      .filter((rule) => rule.to_confirm && rule.start_date >= year.starts_on)
      .filter((rule) => rule.start_date <= year.ends_on)
      .map((rule) => ({
        id: rule.id,
        type: rule.rule_type,
        days: rule.days_of_week ?? [],
        start_week: rule.start_week,
        name: students.find(({ id }) => id === rule.target_student_id)?.name ?? '-',
      })),
  };
}

export type RenewalsData = Awaited<ReturnType<typeof loadRenewals>>;
export type RenewalRow = RenewalsData['rows'][number];
