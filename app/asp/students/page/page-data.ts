import { defaultStartDate } from '@/asp/_lib/schemas/add-child';
import { attendsAs } from '@/asp/_lib/services/attendance/on-date';
import { enrollmentIn, loadYear } from '@/asp/_lib/services/school-year';
import { getEnrollments } from '@/asp/_lib/supabase/enrollments';
import { getGuardiansByName } from '@/asp/_lib/supabase/guardians';
import { getGymMemberNames } from '@/asp/_lib/supabase/gym';
import { getSchoolNames } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';
import { getStudents, refreshStatuses } from '@/asp/_lib/supabase/students';
import { groupByStudent } from '@/asp/_lib/utils/records';
import { yearName } from '@/asp/_lib/utils/school-year';

/**
 * The children of a school year, each with the school and times they have in it. The year being
 * worked in lists everyone, by their standing now; another year only who has an enrollment in it.
 */
export async function loadStudents(asked?: string) {
  const supabase = await createClient();
  await refreshStatuses(supabase);
  const [{ settings, ...choice }, students, schools, guardians, enrollments, members] =
    await Promise.all([
      loadYear(supabase, asked),
      getStudents(supabase),
      getSchoolNames(supabase, 'active'),
      getGuardiansByName(supabase),
      getEnrollments(supabase),
      getGymMemberNames(supabase),
    ]);
  const { year, current, years, today, isPast } = choice;
  const isCurrent = year.id === current.id;
  const byStudent = groupByStudent(enrollments);
  const after = years.find((item) => item.starts_on > year.ends_on);

  const listed = students.flatMap((student) => {
    const theirs = byStudent[student.id] ?? [];
    const own = enrollmentIn(theirs, year.id, today);
    if (!(own || isCurrent)) {
      return [];
    }
    const following = after && enrollmentIn(theirs, after.id, today);
    const attends = own ? attendsAs(own) : attendsAs(student);
    // The first pickup day belongs to one year only.
    const same = (following: object) =>
      Object.entries(following).every(
        ([key, value]) =>
          key === 'first_pickup_date' || value === attends[key as keyof typeof attends]
      );
    return [
      {
        ...student,
        ...attends,
        status: isCurrent ? student.status : (own?.status ?? student.status),
        /** The next year's enrollment, when there is one, and whether it is the same as this one. */
        next:
          after && following && following.status !== 'cancelled'
            ? { name: yearName(after), matches: same(attendsAs(following)) }
            : null,
      },
    ];
  });

  return {
    choice,
    students: listed,
    isCurrent,
    isPast,
    /** The year after, to ask a child who leaves about. */
    nextYear: after ? yearName(after) : null,
    yearId: year.id,
    schools,
    members,
    boosterAge: settings.boosterAge,
    newChild: {
      start_date: defaultStartDate(today, year.starts_on),
      end_date: year.ends_on,
      contract_days: settings.usualDays,
      required: settings.requiredChildFields,
    },
    guardiansByStudent: groupByStudent(guardians),
    enrollmentsByStudent: byStudent,
  };
}

export type ListedStudent = Awaited<ReturnType<typeof loadStudents>>['students'][number];
