import { loadAttendancePage } from '@/lib/services/attendance/loadAttendancePage';
import { categorizeStudents } from './page/categorize';
import { KidsAndSchoolsView } from './page/KidsAndSchoolsView';

interface PageProps {
  searchParams: Promise<{ date?: string; sort?: string }>;
}

export default async function KidsAndSchoolsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const day = await loadAttendancePage(params.date);
  const { date: dateStr } = day;
  const sections = categorizeStudents(day);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Kids & Schools</h1>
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
        present={sections.present}
        dropOff={sections.dropOff}
        absent={sections.absent}
        notScheduled={sections.notScheduled}
      />
    </div>
  );
}
