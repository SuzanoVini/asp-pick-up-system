import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadAttendancePage } from '@/asp/_lib/services/attendance/loadAttendancePage';
import { categorizeStudents } from './page/categorize';
import { KidsAndSchoolsView } from './page/KidsAndSchoolsView';
import { findSiblings } from './page/siblings';

interface PageProps {
  searchParams: Promise<{ date?: string; sort?: string }>;
}

export default async function KidsAndSchoolsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const day = await loadAttendancePage(params.date);
  const { date: dateStr } = day;
  const sections = categorizeStudents(day, day.seats);
  const names = new Map(day.students.map((student) => [student.id, student.name]));
  const siblings = Object.fromEntries(
    [...findSiblings(day.parents)].map(([child, others]) => [
      child,
      others.flatMap((id) => (names.has(id) ? [{ id, name: names.get(id) ?? '' }] : [])),
    ])
  );

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Kids & Schools" scope="attendance" />
        <form className="flex items-center gap-2">
          <label htmlFor="date" className="text-sm font-medium text-gray-700">
            Date:
          </label>
          <input
            type="date"
            id="date"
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

      <KidsAndSchoolsView
        options={{ columns: day.settings.dailyListColumns, date: dateStr, siblings }}
        present={sections.present}
        dropOff={sections.dropOff}
        absent={sections.absent}
        notScheduled={sections.notScheduled}
      />
    </div>
  );
}
