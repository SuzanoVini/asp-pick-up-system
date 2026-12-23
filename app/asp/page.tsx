import { format } from 'date-fns';
import { AttendanceGrid } from '@/asp/_components/dashboard/AttendanceGrid';
import { GymNotices } from '@/asp/_components/dashboard/GymNotices';
import { NoAnswerYet } from '@/asp/_components/dashboard/NoAnswerYet';
import { summarizeChild } from '@/asp/_components/dashboard/rule-summary';
import { SeasonNotice } from '@/asp/_components/dashboard/SeasonNotice';
import { TodayRoutes } from '@/asp/_components/dashboard/TodayRoutes';
import { TodaySummary } from '@/asp/_components/dashboard/TodaySummary';
import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { canMarkAbsent } from '@/asp/_lib/engine/compute-attendance';
import { notComingSeats } from '@/asp/_lib/routes/not-coming';
import { liveChildren } from '@/asp/_lib/services/attendance/live-children';
import { loadAttendanceWeek } from '@/asp/_lib/services/attendance/loadAttendanceWeek';
import { loadGymNotices } from '@/asp/_lib/services/gym-notices';
import { loadSeason, loadUnanswered } from '@/asp/_lib/services/season';
import { siblingNames } from '@/asp/kids-and-schools/page/siblings';

interface PageProps {
  searchParams: Promise<{ date?: string }>;
}

export default async function DashboardPage({ searchParams }: PageProps) {
  const params = await searchParams;
  // First: a cancellation at the gym can change who is on the list below.
  const notices = await loadGymNotices();
  const week = await loadAttendanceWeek(params.date);
  const [{ messages: season, inSeason }, unanswered] = await Promise.all([
    loadSeason(week.date),
    loadUnanswered(week.date),
  ]);
  const { date: dateStr, results, students, schools, settings, seats, parents } = week;
  const absentable = new Set(
    results
      .filter((result) => result.status !== 'A' && canMarkAbsent(result.scheduledStatus))
      .map((result) => result.studentId)
  );
  const setByHand = new Map(
    results.flatMap((result) =>
      // What was set by hand, not what the day made of it (a closure cancels a hand-set extra).
      result.isManualOverride && result.savedOverride
        ? [[result.studentId, result.savedOverride.status] as const]
        : []
    )
  );
  const schoolNames = new Map(schools.map((school) => [school.id, school.name]));
  const gridKids = students
    .filter((student) => week.statuses.has(student.id))
    .map((student) => ({
      id: student.id,
      name: student.name,
      school: schoolNames.get(student.school_id) ?? '-',
      statuses: week.statuses.get(student.id) ?? [],
      canBeAbsent: absentable.has(student.id),
      notes: summarizeChild({
        child: { id: student.id, schoolId: student.school_id },
        rules: week.calendarRules,
        week: week.weekOf.get(student.id) ?? [],
        date: dateStr,
        today: week.today,
        setByHand: setByHand.get(student.id) ?? null,
      }),
    }));
  const date = new Date(`${dateStr}T00:00:00`);
  const studentMap = new Map(students.map((s) => [s.id, s]));

  const presentStudents = results.filter((r) => ['P', 'E', 'ED'].includes(r.status));

  const schoolsServed = new Set(
    presentStudents
      .map((r) => {
        const student = studentMap.get(r.studentId);
        return student?.school_id;
      })
      .filter(Boolean)
  ).size;

  const seatedIds = new Set(seats.map((seat) => seat.student_id));
  const unroutedCount = presentStudents.filter((r) => !seatedIds.has(r.studentId)).length;
  const presentCount = presentStudents.length;
  const absentCount = results.filter((r) => r.status === 'A').length;
  const dropOffCount = results.filter((r) => r.status === 'D').length;
  const totalExpected = results.filter((r) => r.status !== 'N').length;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <PageTitle title="Dashboard" scope="dashboard" />
          <p className="-mt-4 text-gray-500">{format(date, 'EEEE, MMMM d, yyyy')}</p>
        </div>
        <form className="flex items-center gap-2">
          <input
            type="date"
            name="date"
            defaultValue={dateStr}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
          >
            View
          </button>
        </form>
      </div>

      <SeasonNotice messages={season} />
      <NoAnswerYet date={dateStr} kids={unanswered} />
      <GymNotices notices={notices} today={week.today} />

      {inSeason ? (
        <>
          <TodaySummary
            schoolsServed={schoolsServed}
            presentCount={presentCount}
            absentCount={absentCount}
            dropOffCount={dropOffCount}
            totalExpected={totalExpected}
            unroutedCount={unroutedCount}
            cards={settings.dashboardCards}
          />

          <AttendanceGrid
            days={week.days}
            date={dateStr}
            kids={gridKids}
            siblings={siblingNames(parents, students)}
          />

          <TodayRoutes
            seats={seats}
            date={dateStr}
            plainTime={settings.plainTime}
            notComing={notComingSeats(
              seats.map((seat) => ({ studentId: seat.student_id, schoolId: seat.school_id })),
              liveChildren(week),
              dateStr < week.today
            )}
          />
        </>
      ) : (
        <p className="card p-6 text-sm text-[var(--muted)]">
          No pickups: this day is between two school years.
        </p>
      )}
    </div>
  );
}
