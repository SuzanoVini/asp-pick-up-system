import { loadAttendancePage } from '@/lib/services/attendance/loadAttendancePage';
import { formatTime } from '@/lib/utils/times';
import { dailyCheckRows } from './page/rows';

interface PageProps {
  searchParams: Promise<{ date?: string }>;
}

/** Every child's day on one page, to compare with the sheet line by line. */
export default async function DailyCheckPage({ searchParams }: PageProps) {
  const day = await loadAttendancePage((await searchParams).date);
  const rows = dailyCheckRows(day);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Daily Check</h1>
        <form className="flex items-center gap-2">
          <input
            type="date"
            name="date"
            aria-label="Date"
            defaultValue={day.date}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white"
          >
            View
          </button>
        </form>
      </div>
      <p className="mb-4 text-sm text-gray-600">
        The same columns as the sheet, in the same order, to check both agree.
      </p>
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left">
          <tr>
            {['Child', 'School', 'Status', 'Time', 'Trip', 'Seat', 'Responsible'].map((title) => (
              <th key={title} className="px-2 py-2 font-medium text-gray-700">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="px-2 py-1">{row.name}</td>
              <td className="px-2 py-1">{row.school}</td>
              <td className="px-2 py-1">{row.status}</td>
              <td className="px-2 py-1">{formatTime(row.time)}</td>
              <td className="px-2 py-1">{row.trip}</td>
              <td className="px-2 py-1">{row.seat}</td>
              <td className="px-2 py-1">{row.responsible}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
