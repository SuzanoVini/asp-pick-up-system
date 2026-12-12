import { format } from 'date-fns';
import { TodayRoutes } from '@/asp/_components/dashboard/TodayRoutes';
import { TodaySummary } from '@/asp/_components/dashboard/TodaySummary';
import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadAttendancePage } from '@/asp/_lib/services/attendance/loadAttendancePage';

interface PageProps {
  searchParams: Promise<{ date?: string }>;
}

export default async function DashboardPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const {
    date: dateStr,
    results,
    students,
    seats,
    settings,
  } = await loadAttendancePage(params.date);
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
      <div className="mb-6 flex items-center justify-between">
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

      <TodaySummary
        schoolsServed={schoolsServed}
        presentCount={presentCount}
        absentCount={absentCount}
        dropOffCount={dropOffCount}
        totalExpected={totalExpected}
        unroutedCount={unroutedCount}
        cards={settings.dashboardCards}
      />

      <TodayRoutes seats={seats} date={dateStr} plainTime={settings.plainTime} />
    </div>
  );
}
